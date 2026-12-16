/**
 * Merge AI summary transport, cache keys, eligibility helpers.
 */

const GIT_COMMIT_SHA40_PATTERN = /^[a-f0-9]{40}$/i;

function isValidCommitSha(value) {
    return GIT_COMMIT_SHA40_PATTERN.test(String(value || '').trim());
}

export const MERGE_AI_SCOPE = {
    OVERALL: 'OVERALL',
    CLASS: 'CLASS',
    BUNDLE: 'BUNDLE',
    FILE: 'FILE'
};

export const MERGE_AI_TARGET = {
    PROPOSED: 'PROPOSED',
    PUBLISH: 'PUBLISH'
};

export const MERGE_AI_PROVIDER = {
    GEMINI: 'gemini',
    OPENAI: 'openai'
};

export const MERGE_AI_PUBLISH_TARGET = MERGE_AI_TARGET.PUBLISH;

const APEX_CLASS_SUFFIX = '.cls';
const APEX_META_SUFFIX = '.cls-meta.xml';

export function buildMergeAiCacheKey({
    mergeKind,
    sessionId,
    target,
    identityToken,
    scope,
    individualId,
    provider
}) {
    const kind = String(mergeKind || '').trim();
    const session = String(sessionId || '').trim();
    const targetKey = String(target || MERGE_AI_TARGET.PUBLISH).trim();
    const identity = String(identityToken || '').trim();
    const scopeKey = String(scope || MERGE_AI_SCOPE.OVERALL).trim();
    const prov = String(provider || MERGE_AI_PROVIDER.GEMINI).trim();
    const unit =
        scopeKey === MERGE_AI_SCOPE.OVERALL
            ? 'overall'
            : String(individualId || '').trim();
    return `${kind}|${session}|${targetKey}|${identity}|${scopeKey}|${unit}|${prov}`;
}

export function buildMergeAiSummaryRequestJson({
    mergeKind,
    scope,
    sessionId,
    provider,
    target,
    commitSha,
    expectedRevision,
    metadataName,
    bundleIdentity,
    relativePath
}) {
    const normalizedTarget = String(
        target || MERGE_AI_TARGET.PUBLISH
    ).trim();
    const body = {
        mergeKind: String(mergeKind || '').trim(),
        scope: String(scope || MERGE_AI_SCOPE.OVERALL).trim(),
        sessionId: String(sessionId || '').trim(),
        provider: String(provider || MERGE_AI_PROVIDER.GEMINI).trim(),
        target: normalizedTarget
    };

    if (normalizedTarget === MERGE_AI_TARGET.PUBLISH) {
        body.commitSha = String(commitSha || '').trim();
    } else if (String(mergeKind || '').trim() === 'LWC') {
        if (expectedRevision != null) {
            body.expectedRevision = expectedRevision;
        }
    }

    if (body.scope === MERGE_AI_SCOPE.CLASS && metadataName) {
        body.metadataName = String(metadataName).trim();
    }
    if (
        (body.scope === MERGE_AI_SCOPE.BUNDLE ||
            body.scope === MERGE_AI_SCOPE.FILE) &&
        bundleIdentity
    ) {
        body.bundleIdentity = String(bundleIdentity).trim();
    }
    if (body.scope === MERGE_AI_SCOPE.FILE && relativePath) {
        body.relativePath = String(relativePath).trim();
    }
    return JSON.stringify(body);
}

export function parseMergeAiSummaryApexResponse(raw) {
    let payload;
    try {
        payload =
            typeof raw === 'string' ? JSON.parse(raw) : raw || {};
    } catch (_e) {
        return {
            ok: false,
            errorCode: 'INVALID_RESPONSE',
            message: 'Merge AI summary returned an invalid response.'
        };
    }

    if (payload.success === false) {
        const errorCode =
            payload.errorCode || payload.error?.code || 'AI_UNAVAILABLE';
        const rawDetail =
            (typeof payload.error === 'string' && payload.error.trim()) ||
            (typeof payload.message === 'string' && payload.message.trim()) ||
            null;
        const message = humanizeMergeAiErrorCode(errorCode, rawDetail);
        return {
            ok: false,
            errorCode,
            message
        };
    }

    const summary = payload.mergeAiSummary;
    if (!summary || summary.generated !== true) {
        return {
            ok: false,
            errorCode: 'AI_UNAVAILABLE',
            message: 'Merge AI summary was not generated.'
        };
    }

    return { ok: true, summary };
}

export function humanizeMergeAiErrorCode(errorCode, fallback) {
    const code = String(errorCode || '').trim();
    const map = {
        AI_RATE_LIMITED:
            'The AI provider rate limit was reached. Try again in a moment.',
        AI_TIMEOUT: 'AI generation timed out. Try again.',
        AI_UNAVAILABLE: 'AI summary is temporarily unavailable.',
        MERGE_AI_SUMMARY_CONTEXT_PREP_TIMEOUT:
            'Preparing merge context timed out. Try again.',
        MERGE_AI_SUMMARY_CONTEXT_UNAVAILABLE:
            'Merge context is not available for summarization.',
        COMMIT_MISMATCH:
            'The published commit no longer matches the merge session. Refresh and try again.',
        PUBLICATION_OBSOLETE:
            'Publication was replaced or is obsolete. Review the latest publication first.',
        PROPOSED_UNAVAILABLE:
            'Proposed merge content is not available for summarization yet.',
        REVISION_MISMATCH:
            'The merge session revision changed. Regenerate the summary.',
        PROPOSED_OBSOLETE:
            'Proposed merge content changed. Regenerate the summary.',
        INVALID_REQUEST: 'The merge AI summary request was invalid.',
        INVALID_RESPONSE: 'Merge AI summary returned an unexpected response.',
        HTTP_401: 'Session authorization failed. Reload the merge workspace.',
        HTTP_403: 'Session authorization failed. Reload the merge workspace.',
        HTTP_410: 'Merge session expired. Reload the merge workspace.'
    };
    if (code && map[code]) {
        return map[code];
    }
    return fallback || 'Unable to generate merge AI summary.';
}

export function mergeAiPublicationToken(commitSha, sessionId) {
    return `${String(sessionId || '').trim()}|${String(commitSha || '').trim()}`;
}

export function mergeAiProposedToken(sessionId, revision, generationId) {
    return `${String(sessionId || '').trim()}|proposed|${
        revision != null ? revision : ''
    }|${String(generationId || '0').trim()}`;
}

export function mergeAiApexProposedToken(sessionId, generationId) {
    return `${String(sessionId || '').trim()}|apex-proposed|${String(
        generationId || '0'
    ).trim()}`;
}

export function buildApexMergeAiIndividualOptions(publishedFiles, classRows) {
    const rows = Array.isArray(classRows) ? classRows : [];
    const files = Array.isArray(publishedFiles) ? publishedFiles : [];
    const byName = new Map(
        rows.map((row) => [String(row.metadataName || '').trim(), row])
    );
    const names = new Set();

    files.forEach((file) => {
        const path = String(file?.relativePath || '').trim();
        if (!path) {
            return;
        }
        const inferred = inferApexMetadataNameFromPath(path);
        if (inferred && byName.has(inferred)) {
            names.add(inferred);
            return;
        }
        rows.forEach((row) => {
            const fp = String(row.filePath || '').trim();
            if (fp && (path === fp || path.endsWith(fp) || fp.endsWith(path))) {
                names.add(String(row.metadataName).trim());
            }
        });
    });

    return [...names]
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b))
        .map((value) => ({ label: value, value }));
}

export function buildApexMergeAiProposedClassOptions(classRows) {
    const rows = Array.isArray(classRows) ? classRows : [];
    return rows
        .filter((row) => row?.proposedMergeAiEligible === true)
        .map((row) => String(row.metadataName || '').trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b))
        .map((value) => ({ label: value, value }));
}

export function buildLwcMergeAiIndividualOptions(publishedFiles, bundleRows) {
    const bundles = Array.isArray(bundleRows) ? bundleRows : [];
    const files = Array.isArray(publishedFiles) ? publishedFiles : [];
    const identities = new Set();

    bundles.forEach((bundle) => {
        const identity = String(bundle.bundleIdentity || '').trim();
        if (!identity) {
            return;
        }
        const dir = normalizeBundleDir(bundle.bundleDirectory);
        const matched = files.some((file) => {
            const path = String(file?.relativePath || '');
            return (
                path.includes(identity) ||
                (dir && path.replace(/\\/g, '/').startsWith(dir))
            );
        });
        if (matched) {
            identities.add(identity);
        }
    });

    return [...identities]
        .sort((a, b) => a.localeCompare(b))
        .map((value) => {
            const bundle = bundles.find((b) => b.bundleIdentity === value);
            const label =
                bundle?.metadataName || value.split('/').pop() || value;
            return { label, value };
        });
}

export function buildLwcMergeAiProposedBundleOptions(bundleRows) {
    const bundles = Array.isArray(bundleRows) ? bundleRows : [];
    return bundles
        .filter((bundle) => bundle?.proposedMergeAiEligible === true)
        .map((bundle) => ({
            label:
                bundle.metadataName ||
                String(bundle.bundleIdentity || '').split('::').shift() ||
                bundle.bundleIdentity,
            value: bundle.bundleIdentity
        }))
        .filter((entry) => entry.value);
}

export function buildLwcMergeAiPublishedFileOptions(
    publishedFiles,
    bundleIdentity
) {
    const identity = String(bundleIdentity || '').trim();
    if (!identity) {
        return [];
    }
    return (Array.isArray(publishedFiles) ? publishedFiles : [])
        .filter((file) => {
            const path = String(file?.relativePath || '');
            return path && path.includes(identity);
        })
        .map((file) => ({
            label: resolvePublishedFileDisplayName(file.relativePath),
            value: file.relativePath,
            title: file.relativePath
        }));
}

function resolvePublishedFileDisplayName(relativePath) {
    const path = String(relativePath || '');
    return path.split('/').pop() || path;
}

export function buildLwcMergeAiProposedFileOptions(bundleRows, bundleIdentity) {
    const identity = String(bundleIdentity || '').trim();
    if (!identity) {
        return [];
    }
    const bundle = (Array.isArray(bundleRows) ? bundleRows : []).find(
        (row) => row.bundleIdentity === identity
    );
    if (!bundle) {
        return [];
    }
    return (bundle.fileRows || [])
        .filter((file) => file?.proposedMergeAiEligible === true)
        .map((file) => ({
            label: file.displayName || file.relativePath?.split('/').pop(),
            value: file.relativePath,
            title: file.relativePath,
            detail: file.statusLabel || file.resolutionStatus || '',
            fileType: file.fileType || ''
        }));
}

export function inferApexMetadataNameFromPath(relativePath) {
    const path = String(relativePath || '').trim();
    if (!path) {
        return null;
    }
    const base = path.split('/').pop() || path;
    if (base.endsWith(APEX_META_SUFFIX)) {
        return base.slice(0, -APEX_META_SUFFIX.length);
    }
    if (base.endsWith(APEX_CLASS_SUFFIX)) {
        return base.slice(0, -APEX_CLASS_SUFFIX.length);
    }
    if (base.endsWith('.trigger')) {
        return base.slice(0, -'.trigger'.length);
    }
    if (base.endsWith('.trigger-meta.xml')) {
        return base.slice(0, -'.trigger-meta.xml'.length);
    }
    return null;
}

function normalizeBundleDir(dir) {
    const raw = String(dir || '')
        .trim()
        .replace(/\\/g, '/');
    if (!raw) {
        return '';
    }
    return raw.endsWith('/') ? raw : `${raw}/`;
}

export function isMergeAiSummaryEligibleForApexReview({
    publishedFileReviewActive,
    publishedFileReviewTarget,
    gitWorkspacePublicationReady,
    sessionReverted,
    commitSha
}) {
    if (!publishedFileReviewActive) {
        return false;
    }
    if (String(publishedFileReviewTarget || '').toUpperCase() !== 'PUBLISH') {
        return false;
    }
    if (sessionReverted === true || gitWorkspacePublicationReady !== true) {
        return false;
    }
    return isValidCommitSha(commitSha);
}

/**
 * Active Apex class has a valid post-resolution composed merge (not preview-only).
 */
export function isApexClassProposedMergeCompositionComplete({
    classStatus,
    mergeOperationInFlight,
    isMethodPreview,
    methodMergeCompositionValid,
    fullMergeCompositionValid
}) {
    if (mergeOperationInFlight === true) {
        return false;
    }
    if (String(classStatus || '').toUpperCase() !== 'RESOLVED') {
        return false;
    }
    if (isMethodPreview === true) {
        return methodMergeCompositionValid === true;
    }
    return fullMergeCompositionValid === true;
}

/**
 * Session-level gate: every eligible class resolved and active workspace shows completed composition.
 */
export function isApexSessionReadyForProposedMergeAi({
    allClassesSealed,
    activeClassCompositionComplete
}) {
    return (
        allClassesSealed === true &&
        activeClassCompositionComplete === true
    );
}

export function isMergeAiSummaryEligibleForApexProposed({
    mergeSessionId,
    sessionReverted,
    gitWorkspacePublicationReady,
    mergeCompositionComplete,
    mergeOperationInFlight
}) {
    if (!mergeSessionId || sessionReverted === true) {
        return false;
    }
    if (gitWorkspacePublicationReady === true) {
        return false;
    }
    if (mergeOperationInFlight === true) {
        return false;
    }
    return mergeCompositionComplete === true;
}

export function isMergeAiSummaryEligibleForLwcReview({
    publishedFileReviewActive,
    publishedFileReviewTarget,
    publicationEligible,
    commitSha
}) {
    if (!publishedFileReviewActive) {
        return false;
    }
    if (String(publishedFileReviewTarget || '').toUpperCase() !== 'PUBLISH') {
        return false;
    }
    if (publicationEligible !== true) {
        return false;
    }
    return isValidCommitSha(commitSha);
}

/**
 * LWC merge composition completes on successful seal (Finalize merge), before Git publish.
 * Aligns with lifecycle "Ready to publish" (sealed + publishActionEligible).
 * readyToSeal may remain true after seal when all server decisions stay complete.
 */
export function isLwcProposedMergeSealComplete({
    sessionSealed,
    hasPreview,
    mergeOperationInFlight,
    publishActionEligible
}) {
    if (mergeOperationInFlight === true) {
        return false;
    }
    if (hasPreview !== true) {
        return false;
    }
    if (sessionSealed !== true) {
        return false;
    }
    return publishActionEligible === true;
}

export function isMergeAiSummaryEligibleForLwcProposed({
    lwcMergeSessionId,
    sessionReverted,
    mergeCompleted,
    mergeSealedSuccessfully,
    mergeOperationInFlight
}) {
    if (!lwcMergeSessionId || mergeCompleted === true) {
        return false;
    }
    if (sessionReverted === true) {
        return false;
    }
    if (mergeOperationInFlight === true) {
        return false;
    }
    return mergeSealedSuccessfully === true;
}

export function apexResolvedClassHasMergedContent(previewData) {
    return Boolean(
        String(
            previewData?.mergedContent || previewData?.mergedPreview || ''
        ).trim()
    );
}

export function apexFullMergePreviewHasConflicts(previewData) {
    if (!previewData) {
        return true;
    }
    if (typeof previewData.conflictCount === 'number') {
        return previewData.conflictCount > 0;
    }
    if (previewData.hasConflicts === true) {
        return true;
    }
    const conflicts = previewData.conflicts;
    if (Array.isArray(conflicts)) {
        return conflicts.length > 0;
    }
    return false;
}

function isMethodMergePreviewData(previewData, rowMergeMode) {
    const mode = previewData?.mergeMode || rowMergeMode;
    return String(mode || '').toUpperCase() === 'METHOD';
}

/**
 * Capture lightweight PROPOSED CLASS eligibility from an authoritative preview/resolve
 * payload (no merged source text persisted).
 */
export function captureApexProposedClassAiEligibilityEvidence(
    previewData,
    mergeModeHint,
    options = {}
) {
    if (!previewData || !apexResolvedClassHasMergedContent(previewData)) {
        return null;
    }
    const methodFullyResolved =
        typeof options.methodMergeFullyResolved === 'function'
            ? options.methodMergeFullyResolved
            : () => false;
    const mergeMode = String(
        previewData.mergeMode || mergeModeHint || ''
    ).toUpperCase();
    if (mergeMode === 'METHOD') {
        if (
            previewData.compositionReady !== true ||
            !methodFullyResolved(previewData)
        ) {
            return null;
        }
        return {
            mergeMode: 'METHOD',
            methodCompositionComplete: true
        };
    }
    if (apexFullMergePreviewHasConflicts(previewData)) {
        return null;
    }
    return {
        mergeMode: 'FULL',
        fullCompositionComplete: true
    };
}

/**
 * Row-level stored evidence (session-bound), independent of preview workspace cache.
 */
export function isApexProposedClassAnalyzableFromStoredEvidence(
    row,
    evidence,
    sessionId
) {
    if (!row || String(row.status || '').toUpperCase() !== 'RESOLVED') {
        return false;
    }
    if (!evidence || typeof evidence !== 'object') {
        return false;
    }
    const boundSession = String(evidence.sessionId || '').trim();
    const activeSession = String(sessionId || '').trim();
    if (!boundSession || boundSession !== activeSession) {
        return false;
    }
    const mode = String(evidence.mergeMode || '').toUpperCase();
    if (mode === 'METHOD') {
        return evidence.methodCompositionComplete === true;
    }
    if (mode === 'FULL') {
        return evidence.fullCompositionComplete === true;
    }
    return false;
}

export function isApexProposedClassAnalyzableForMergeAi(
    row,
    context = {}
) {
    if (
        isApexProposedClassAnalyzableFromStoredEvidence(
            row,
            context.storedEvidence,
            context.sessionId
        )
    ) {
        return true;
    }
    return isApexProposedClassAnalyzableFromPreviewData(
        row,
        context.previewData,
        context
    );
}

/**
 * Whether a RESOLVED class has authoritative composed merge content suitable for
 * PROPOSED CLASS AI summary (backend session artifacts + cached preview evidence).
 */
export function isApexProposedClassAnalyzableFromPreviewData(
    row,
    previewData,
    options = {}
) {
    if (!row || String(row.status || '').toUpperCase() !== 'RESOLVED') {
        return false;
    }
    if (!previewData || !apexResolvedClassHasMergedContent(previewData)) {
        return false;
    }
    const methodFullyResolved =
        typeof options.methodMergeFullyResolved === 'function'
            ? options.methodMergeFullyResolved
            : () => false;
    if (isMethodMergePreviewData(previewData, row.mergeMode)) {
        return (
            previewData.compositionReady === true &&
            methodFullyResolved(previewData)
        );
    }
    return !apexFullMergePreviewHasConflicts(previewData);
}

export function apexClassRowProposedMergeAiEligible(row, previewContext) {
    if (!row || !previewContext?.active) {
        return false;
    }
    if (String(row.metadataName || '').trim() !== previewContext.metadataName) {
        return false;
    }
    if (previewContext.mode === 'METHOD') {
        return previewContext.compositionReady === true;
    }
    return previewContext.hasMergedContent === true;
}

export function lwcBundleProposedMergeAiEligible(bundle) {
    const files = bundle?.fileRows || [];
    return files.some((file) => lwcFileProposedMergeAiEligible(file));
}

export function lwcFileProposedMergeAiEligible(file) {
    if (!file || !file.relativePath) {
        return false;
    }
    const status = String(file.resolutionStatus || '').toUpperCase();
    if (
        status === 'UNRESOLVED_CONFLICT' ||
        status === 'METHOD_MERGE_REQUIRED'
    ) {
        return false;
    }
    if (file.deleted === true || file.proposedDeleted === true) {
        return true;
    }
    if (file.proposedAvailability === 'EMPTY') {
        return true;
    }
    return status === 'RESOLVED' || file.isResolved === true || status === '';
}

export function buildMergeAiIdentityToken({
    target,
    commitSha,
    sessionRevision,
    proposedGenerationId
}) {
    if (target === MERGE_AI_TARGET.PUBLISH) {
        return `publish:${String(commitSha || '').trim()}`;
    }
    return `proposed:r${sessionRevision != null ? sessionRevision : 'na'}:g${
        proposedGenerationId != null ? proposedGenerationId : 0
    }`;
}

export function shouldRejectStaleProposedSummary(summary, context) {
    if (!summary || context?.target !== MERGE_AI_TARGET.PROPOSED) {
        return false;
    }
    if (
        context.mergeKind === 'LWC' &&
        summary.contentRevision != null &&
        context.expectedRevision != null &&
        Number(summary.contentRevision) !== Number(context.expectedRevision)
    ) {
        return true;
    }
    if (
        context.mergeKind === 'APEX' &&
        summary.contentFingerprint &&
        context.lastAcceptedFingerprint &&
        summary.contentFingerprint !== context.lastAcceptedFingerprint
    ) {
        return false;
    }
    return false;
}