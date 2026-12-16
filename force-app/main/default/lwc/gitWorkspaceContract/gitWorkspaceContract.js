/**
 * Simplified independent merge Git workspace contract (backend v333).
 * Authoritative publication/revert success uses gitWorkspaceStatus on publish/revert responses.
 */

const GIT_COMMIT_SHA40_PATTERN = /^[a-f0-9]{40}$/i;

const PUBLISH_STATE_PUBLISHED = 'PUBLISHED';
const PUBLISH_STATE_NO_CHANGES = 'NO_CHANGES';
const REVERT_STATE_REVERTED = 'REVERTED';

export const MERGE_KIND = {
    LWC: 'LWC',
    APEX: 'APEX'
};

export const GIT_CONFIRM_OUTCOME = {
    CONFIRMED_PUBLICATION: 'CONFIRMED_PUBLICATION',
    CONFIRMED_REVERT: 'CONFIRMED_REVERT',
    UNCERTAIN: 'UNCERTAIN'
};

export function isValidGitCommitSha40(value) {
    const normalized = String(value || '').trim();
    return GIT_COMMIT_SHA40_PATTERN.test(normalized);
}

export function readGitWorkspaceStatus(payload) {
    return payload?.gitWorkspaceStatus || null;
}

export function isHistoricalGitWorkspaceResponse(payload) {
    if (payload?.historicalResponseOnly === true) {
        return true;
    }
    const status = readGitWorkspaceStatus(payload);
    return status?.historicalResponseOnly === true;
}

export function isLwcPublicationDisplaySuccess(payload) {
    if (!payload || payload.success !== true) {
        return false;
    }
    if (isHistoricalGitWorkspaceResponse(payload)) {
        return false;
    }
    const publication = payload.publication || {};
    const publishState = publication.publishState;
    if (
        publishState !== PUBLISH_STATE_PUBLISHED &&
        publishState !== PUBLISH_STATE_NO_CHANGES
    ) {
        return false;
    }
    const status = readGitWorkspaceStatus(payload);
    if (!status || status.mergeKind !== MERGE_KIND.LWC) {
        return false;
    }
    if (status.remoteVerificationSucceeded !== true) {
        return false;
    }
  if (
        publishState === PUBLISH_STATE_NO_CHANGES &&
        status.noGitChangesRequired !== true
    ) {
        return false;
    }
    if (
        publishState === PUBLISH_STATE_PUBLISHED &&
        !isValidGitCommitSha40(status.publishedCommitSha || publication.publishedCommitSha)
    ) {
        return false;
    }
    return true;
}

export function isApexPublicationDisplaySuccess(payload) {
    if (!payload || payload.success !== true) {
        return false;
    }
    if (isHistoricalGitWorkspaceResponse(payload)) {
        return false;
    }
    if (payload.publishState !== PUBLISH_STATE_PUBLISHED) {
        return false;
    }
    if (!isValidGitCommitSha40(payload.publishedCommitSha)) {
        return false;
    }
    const status = readGitWorkspaceStatus(payload);
    if (!status || status.mergeKind !== MERGE_KIND.APEX) {
        return false;
    }
    return status.remoteVerificationSucceeded === true;
}

export function isLwcRevertDisplaySuccess(payload) {
    if (!payload || payload.success !== true) {
        return false;
    }
    if (isHistoricalGitWorkspaceResponse(payload)) {
        return false;
    }
    const publication = payload.publication || {};
    if (publication.revertState !== REVERT_STATE_REVERTED) {
        return false;
    }
    const status = readGitWorkspaceStatus(payload);
    if (!status || status.mergeKind !== MERGE_KIND.LWC) {
        return false;
    }
    return status.remoteVerificationSucceeded === true;
}

export function isApexRevertDisplaySuccess(payload) {
    if (!payload || payload.success !== true) {
        return false;
    }
    if (payload.revertState !== REVERT_STATE_REVERTED) {
        return false;
    }
    const status = readGitWorkspaceStatus(payload);
    if (!status || status.mergeKind !== MERGE_KIND.APEX) {
        return false;
    }
    return (
        status.remoteVerificationSucceeded === true &&
        isValidGitCommitSha40(
            status.publishedCommitSha || payload.revertCommitSha
        )
    );
}

export function isGitOperationConfirmationAuthoritative(result) {
    if (!result || typeof result !== 'object') {
        return false;
    }
    if (result.authoritativeTerminalResolution !== true) {
        return false;
    }
    if (result.freshRemoteVerification !== true) {
        return false;
    }
    const classification = String(result.outcomeClassification || '');
    return (
        classification === GIT_CONFIRM_OUTCOME.CONFIRMED_PUBLICATION ||
        classification === GIT_CONFIRM_OUTCOME.CONFIRMED_REVERT
    );
}

export function buildGitOperationConfirmationRequest({
    target,
    backendOperationId,
    operationAttempt
}) {
    const normalizedTarget = String(target || '').trim().toUpperCase();
    if (normalizedTarget !== 'PUBLISH' && normalizedTarget !== 'REVERT') {
        return null;
    }
    const request = {
        requested: true,
        target: normalizedTarget
    };
    if (backendOperationId) {
        request.backendOperationId = backendOperationId;
    }
    if (operationAttempt != null) {
        request.operationAttempt = operationAttempt;
    }
    return request;
}

export function buildPublishedFileReviewListRequest(target, commitSha) {
    const normalizedTarget = String(target || 'PUBLISH').trim().toUpperCase();
    const req = {
        requested: true,
        mode: 'list',
        target: normalizedTarget
    };
    if (commitSha && isValidGitCommitSha40(commitSha)) {
        req.commitSha = commitSha.trim();
    }
    return req;
}

/**
 * v333 content mode returns git blob text at publishedFileReview.file.content.
 */
export function extractPublishedFileReviewContent(reviewResult) {
    if (!reviewResult || typeof reviewResult !== 'object') {
        return {
            content: null,
            truncated: false,
            ready: false,
            userMessage: 'No published file review data was returned.'
        };
    }

    const file = reviewResult.file;
    if (file && typeof file === 'object') {
        if (file.exists === false || file.deleted === true) {
            return {
                content: null,
                truncated: false,
                ready: false,
                userMessage: 'This file was deleted in the published revision.'
            };
        }
        if (file.content != null) {
            const text = String(file.content);
            return {
                content: text,
                rawContent: text,
                truncated: file.truncated === true,
                ready: true,
                userMessage: null
            };
        }
        if (file.exists === true) {
            return {
                content: '',
                rawContent: '',
                truncated: false,
                ready: true,
                userMessage: null
            };
        }
    }

    const legacy = reviewResult.content ?? reviewResult.text;
    if (legacy != null) {
        const text = String(legacy);
        return {
            content: text,
            rawContent: text,
            truncated: false,
            ready: true,
            userMessage: null
        };
    }

    return {
        content: null,
        truncated: false,
        ready: false,
        userMessage:
            'Published file content was not included in the server response.'
    };
}

export function buildPublishedFileReviewContentRequest({
    target,
    relativePath,
    commitSha
}) {
    const path = String(relativePath || '').trim();
    if (!path) {
        return null;
    }
    const normalizedTarget = String(target || 'PUBLISH').trim().toUpperCase();
    const req = {
        requested: true,
        mode: 'content',
        target: normalizedTarget,
        relativePath: path
    };
    if (commitSha && isValidGitCommitSha40(commitSha)) {
        req.commitSha = commitSha.trim();
    }
    return req;
}

export function buildSessionReadExtensionsJson(extensions = {}) {
    const body = {};
    if (extensions.contentRequest) {
        body.contentRequest = extensions.contentRequest;
    }
    if (extensions.publishedFileReview) {
        body.publishedFileReview = extensions.publishedFileReview;
    }
    if (extensions.gitOperationConfirmation) {
        body.gitOperationConfirmation = extensions.gitOperationConfirmation;
    }
    if (extensions.recoveryVerification) {
        body.recoveryVerification = extensions.recoveryVerification;
    }
    if (extensions.inspection) {
        body.inspection = extensions.inspection;
    }
    return Object.keys(body).length > 0 ? JSON.stringify(body) : null;
}

export function resolveLwcPreparedSourceCommitSha(payload, gitWorkspaceStatus) {
    const status = gitWorkspaceStatus || readGitWorkspaceStatus(payload);
    const publication = payload?.publication || {};
    if (publication.publishState === PUBLISH_STATE_NO_CHANGES) {
        const head =
            status?.observedRemoteHeadSha || publication.observedRemoteHeadSha;
        return isValidGitCommitSha40(head) ? head.trim() : null;
    }
    const sha =
        status?.publishedCommitSha ||
        publication.publishedCommitSha ||
        status?.observedRemoteHeadSha ||
        publication.observedRemoteHeadSha;
    return isValidGitCommitSha40(sha) ? sha.trim() : null;
}

export function resolveApexPreparedSourceCommitSha(payload) {
    const status = readGitWorkspaceStatus(payload);
    const sha = status?.publishedCommitSha || payload?.publishedCommitSha;
    return isValidGitCommitSha40(sha) ? sha.trim() : null;
}

export function readLwcAffectedPathCount(payload, gitWorkspaceStatus) {
    const status = gitWorkspaceStatus || readGitWorkspaceStatus(payload);
    if (typeof status?.affectedPathCount === 'number') {
        return status.affectedPathCount;
    }
    const paths = payload?.publication?.changedPaths;
    return Array.isArray(paths) ? paths.length : null;
}

export function readApexAffectedClassCount(payload) {
    const status = readGitWorkspaceStatus(payload);
    if (typeof status?.affectedClassCount === 'number') {
        return status.affectedClassCount;
    }
    const classes = payload?.publishedClasses || status?.publishedClasses;
    return Array.isArray(classes) ? classes.length : null;
}

export {
    buildPublicationSuccessSummary,
    buildPublishedFileLineRows,
    decoratePublishedFileRows,
    formatCommitShaShort,
    publishedFileReviewPanelSubtitle,
    publishedFileReviewPanelTitle,
    resolvePublishedFileDisplayName
} from './publishedFileReviewPresentation';

export {
    MERGE_AI_PROVIDER,
    MERGE_AI_SCOPE,
    MERGE_AI_TARGET,
    apexClassRowProposedMergeAiEligible,
    apexFullMergePreviewHasConflicts,
    apexResolvedClassHasMergedContent,
    captureApexProposedClassAiEligibilityEvidence,
    isApexProposedClassAnalyzableForMergeAi,
    isApexProposedClassAnalyzableFromPreviewData,
    isApexProposedClassAnalyzableFromStoredEvidence,
    buildApexMergeAiIndividualOptions,
    buildApexMergeAiProposedClassOptions,
    buildLwcMergeAiIndividualOptions,
    buildLwcMergeAiProposedBundleOptions,
    buildLwcMergeAiProposedFileOptions,
    buildLwcMergeAiPublishedFileOptions,
    buildMergeAiCacheKey,
    buildMergeAiIdentityToken,
    buildMergeAiSummaryRequestJson,
    humanizeMergeAiErrorCode,
    isApexClassProposedMergeCompositionComplete,
    isApexSessionReadyForProposedMergeAi,
    isMergeAiSummaryEligibleForApexProposed,
    isMergeAiSummaryEligibleForApexReview,
    isLwcProposedMergeSealComplete,
    isMergeAiSummaryEligibleForLwcProposed,
    isMergeAiSummaryEligibleForLwcReview,
    lwcBundleProposedMergeAiEligible,
    lwcFileProposedMergeAiEligible,
    mergeAiPublicationToken,
    parseMergeAiSummaryApexResponse
} from './mergeAiSummaryModel';

export {
    MERGE_AI_PANEL_EMPTY_HINT,
    MERGE_AI_PANEL_LOADING_DETAIL,
    MERGE_AI_PANEL_LOADING_MESSAGE,
    MERGE_AI_PANEL_LOADING_TITLE,
    MERGE_AI_PANEL_SUBTITLE,
    buildMergeAiCopyText,
    buildMergeAiStatChips,
    buildMergeAiSummaryDisplay,
    buildProseContentBlocks,
    parseMergeAiSummarySections,
    sanitizeAiPlainText
} from './aiSummaryReportPresentation';

export {
    bumpMergeAiProposedGeneration,
    copyMergeAiSummaryText,
    invalidateMergeAiSummaryState,
    onMergeAiPublicationBoundariesChanged,
    onMergeAiSelectionChanged,
    runMergeAiGeneration
} from './mergeAiSummaryStage';