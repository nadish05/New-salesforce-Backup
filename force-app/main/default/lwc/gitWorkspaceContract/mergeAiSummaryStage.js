/**
 * Shared imperative merge AI summary panel logic for merge stage components.
 */

import generateMergeAiSummary from '@salesforce/apex/MergeAiSummaryController.generateMergeAiSummary';
import {
    MERGE_AI_PROVIDER,
    MERGE_AI_SCOPE,
    MERGE_AI_TARGET,
    buildMergeAiCacheKey,
    buildMergeAiIdentityToken,
    buildMergeAiSummaryRequestJson,
    humanizeMergeAiErrorCode,
    mergeAiPublicationToken,
    parseMergeAiSummaryApexResponse,
    shouldRejectStaleProposedSummary
} from './mergeAiSummaryModel';
import {
    buildMergeAiCopyText,
    buildMergeAiSummaryDisplay
} from './aiSummaryReportPresentation';

function mergeAiDisplayOptions(config, ctx) {
    return {
        mergeKind: config.mergeKind,
        analysisTarget: ctx.target,
        scopeLabel:
            typeof config.resolveScopeLabel === 'function'
                ? config.resolveScopeLabel()
                : '',
        selectionLabel:
            typeof config.resolveSelectionLabel === 'function'
                ? config.resolveSelectionLabel()
                : '',
        unitLabel:
            typeof config.resolveContextUnitLabel === 'function'
                ? config.resolveContextUnitLabel()
                : ''
    };
}

export function createInitialMergeAiPanelState() {
    return {
        mergeAiScope: MERGE_AI_SCOPE.OVERALL,
        mergeAiProvider: MERGE_AI_PROVIDER.GEMINI,
        mergeAiIndividualId: null,
        mergeAiFileBundleId: null,
        mergeAiFileRelativePath: null,
        mergeAiTarget: MERGE_AI_TARGET.PROPOSED,
        mergeAiLoading: false,
        mergeAiError: null,
        mergeAiExpanded: true,
        mergeAiDisplayedKey: null,
        mergeAiDisplay: buildMergeAiSummaryDisplay(null),
        mergeAiCache: {},
        mergeAiBoundaryToken: null,
        mergeAiProposedGenerationId: 0,
        _mergeAiRequestSeq: 0
    };
}

export function invalidateMergeAiSummaryState(host, options = {}) {
    if (!host) {
        return;
    }
    host._mergeAiRequestSeq = (host._mergeAiRequestSeq || 0) + 1;
    host.mergeAiLoading = false;
    host.mergeAiError = null;
    host.mergeAiDisplayedKey = null;
    host.mergeAiDisplay = buildMergeAiSummaryDisplay(null);
    if (options.clearCache === true) {
        host.mergeAiCache = {};
    }
    host.mergeAiBoundaryToken = null;
}

export function bumpMergeAiProposedGeneration(host) {
    if (!host) {
        return;
    }
    host.mergeAiProposedGenerationId =
        (host.mergeAiProposedGenerationId || 0) + 1;
    invalidateMergeAiSummaryState(host, { clearCache: true });
}

export function onMergeAiPublicationBoundariesChanged(host, token) {
    if (!host) {
        return;
    }
    if (host.mergeAiBoundaryToken && host.mergeAiBoundaryToken !== token) {
        invalidateMergeAiSummaryState(host, { clearCache: true });
    }
    host.mergeAiBoundaryToken = token;
}

export function onMergeAiSelectionChanged(host) {
    if (!host) {
        return;
    }
    host.mergeAiDisplayedKey = null;
    host.mergeAiDisplay = buildMergeAiSummaryDisplay(null);
    host.mergeAiError = null;
}

export function buildMergeAiPanelContext(host, config) {
    const target = config.resolveTarget();
    const sessionId = config.resolveSessionId();
    const commitSha =
        target === MERGE_AI_TARGET.PUBLISH
            ? config.resolveCommitSha()
            : null;
    const expectedRevision =
        target === MERGE_AI_TARGET.PROPOSED
            ? config.resolveExpectedRevision()
            : null;
    const identityToken = buildMergeAiIdentityToken({
        target,
        commitSha,
        sessionRevision: expectedRevision,
        proposedGenerationId: host.mergeAiProposedGenerationId
    });
    const publicationToken =
        target === MERGE_AI_TARGET.PUBLISH
            ? mergeAiPublicationToken(commitSha, sessionId)
            : `${sessionId}|proposed|${identityToken}`;
    return {
        comparisonId: config.comparisonId,
        deploymentPlanId: config.deploymentPlanId,
        mergeKind: config.mergeKind,
        sessionId,
        target,
        commitSha,
        expectedRevision,
        identityToken,
        publicationToken
    };
}

function resolveIndividualSelection(host) {
    if (host.mergeAiScope === MERGE_AI_SCOPE.FILE) {
        const path = String(host.mergeAiFileRelativePath || '').trim();
        const bundle = String(host.mergeAiFileBundleId || '').trim();
        if (!path || !bundle) {
            return { individualId: null, bundleIdentity: null, relativePath: null };
        }
        return {
            individualId: `${bundle}|${path}`,
            bundleIdentity: bundle,
            relativePath: path
        };
    }
    if (
        host.mergeAiScope === MERGE_AI_SCOPE.CLASS ||
        host.mergeAiScope === MERGE_AI_SCOPE.BUNDLE
    ) {
        const id = String(host.mergeAiIndividualId || '').trim() || null;
        return {
            individualId: id,
            bundleIdentity:
                host.mergeAiScope === MERGE_AI_SCOPE.BUNDLE ? id : null,
            relativePath: null,
            metadataName:
                host.mergeAiScope === MERGE_AI_SCOPE.CLASS ? id : null
        };
    }
    return {
        individualId: null,
        bundleIdentity: null,
        relativePath: null,
        metadataName: null
    };
}

export function resolveActiveMergeAiCacheKey(host, config) {
    const ctx = buildMergeAiPanelContext(host, config);
    const selection = resolveIndividualSelection(host);
    return buildMergeAiCacheKey({
        mergeKind: config.mergeKind,
        sessionId: ctx.sessionId,
        target: ctx.target,
        identityToken: ctx.identityToken,
        scope: host.mergeAiScope,
        individualId: selection.individualId,
        provider: host.mergeAiProvider
    });
}

export async function runMergeAiGeneration(host, config, options = {}) {
    const regenerate = options.regenerate === true;
    if (host.mergeAiLoading) {
        return;
    }

    const ctx = buildMergeAiPanelContext(host, config);
    onMergeAiPublicationBoundariesChanged(host, ctx.publicationToken);

    const selection = resolveIndividualSelection(host);
    if (
        host.mergeAiScope !== MERGE_AI_SCOPE.OVERALL &&
        !selection.individualId
    ) {
        host.mergeAiError =
            host.mergeAiScope === MERGE_AI_SCOPE.FILE
                ? 'Select a bundle and file for an individual summary.'
                : 'Select metadata for an individual summary.';
        return;
    }

    const cacheKey = resolveActiveMergeAiCacheKey(host, config);
    if (!regenerate && host.mergeAiCache?.[cacheKey]) {
        host.mergeAiDisplayedKey = cacheKey;
        host.mergeAiDisplay = buildMergeAiSummaryDisplay(
            host.mergeAiCache[cacheKey],
            mergeAiDisplayOptions(config, ctx)
        );
        host.mergeAiError = null;
        return;
    }

    const seq = (host._mergeAiRequestSeq = (host._mergeAiRequestSeq || 0) + 1);
    host.mergeAiLoading = true;
    host.mergeAiError = null;

    try {
        const requestJson = buildMergeAiSummaryRequestJson({
            mergeKind: config.mergeKind,
            scope: host.mergeAiScope,
            sessionId: ctx.sessionId,
            provider: host.mergeAiProvider,
            target: ctx.target,
            commitSha: ctx.commitSha,
            expectedRevision: ctx.expectedRevision,
            metadataName: selection.metadataName,
            bundleIdentity: selection.bundleIdentity,
            relativePath: selection.relativePath
        });

        const raw = await generateMergeAiSummary({
            comparisonId: config.comparisonId,
            deploymentPlanId: config.deploymentPlanId,
            requestJson
        });

        if (seq !== host._mergeAiRequestSeq) {
            return;
        }

        const parsed = parseMergeAiSummaryApexResponse(raw);
        if (!parsed.ok) {
            host.mergeAiError = humanizeMergeAiErrorCode(
                parsed.errorCode,
                parsed.message
            );
            host.mergeAiDisplayedKey = null;
            host.mergeAiDisplay = buildMergeAiSummaryDisplay(null);
            return;
        }

        if (
            shouldRejectStaleProposedSummary(parsed.summary, {
                target: ctx.target,
                mergeKind: config.mergeKind,
                expectedRevision: ctx.expectedRevision
            })
        ) {
            host.mergeAiError = humanizeMergeAiErrorCode(
                'REVISION_MISMATCH',
                null
            );
            host.mergeAiDisplayedKey = null;
            host.mergeAiDisplay = buildMergeAiSummaryDisplay(null);
            return;
        }

        const cache = { ...(host.mergeAiCache || {}) };
        cache[cacheKey] = parsed.summary;
        host.mergeAiCache = cache;
        host.mergeAiDisplayedKey = cacheKey;
        host.mergeAiDisplay = buildMergeAiSummaryDisplay(
            parsed.summary,
            mergeAiDisplayOptions(config, ctx)
        );
    } catch (error) {
        if (seq !== host._mergeAiRequestSeq) {
            return;
        }
        host.mergeAiError =
            error?.body?.message ||
            error?.message ||
            humanizeMergeAiErrorCode('AI_UNAVAILABLE', null);
        host.mergeAiDisplayedKey = null;
        host.mergeAiDisplay = buildMergeAiSummaryDisplay(null);
    } finally {
        if (seq === host._mergeAiRequestSeq) {
            host.mergeAiLoading = false;
        }
    }
}

export function copyMergeAiSummaryText(host) {
    const text = buildMergeAiCopyText(host?.mergeAiDisplay);
    if (!text || !navigator?.clipboard?.writeText) {
        return;
    }
    navigator.clipboard.writeText(text).catch(() => {
        /* presentation-only */
    });
}