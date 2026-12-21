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

/**
 * Verified Apex publication where resolved merge content already matched source HEAD.
 * Requires explicit backend evidence — never infer from errors or missing counts.
 */
export function isApexVerifiedNoChangePublication(payload) {
    if (!isApexPublicationDisplaySuccess(payload)) {
        return false;
    }
    if (payload.noGitCommit === true) {
        return true;
    }
    const status = readGitWorkspaceStatus(payload);
    return (
        status?.noGitChangesRequired === true && status?.gitCommitCreated === false
    );
}

export function readApexPublicationNoGitCommit(payload, gitWorkspaceStatus) {
    const status = gitWorkspaceStatus || readGitWorkspaceStatus(payload);
    if (payload?.noGitCommit === true) {
        return true;
    }
  if (status?.noGitChangesRequired === true && status?.gitCommitCreated === false) {
        return true;
    }
    const publication = payload?.publication || payload?.publish;
    return publication?.noGitCommit === true;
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

function isAuthoritativeApexRevertNoGitCommit(payload, status) {
    const workspace = status || readGitWorkspaceStatus(payload);
    if (payload?.revertNoGitCommit === true) {
        return true;
    }
    if (workspace?.revertNoGitCommit === true) {
        return true;
    }
    const revert = payload?.revert;
    if (revert?.noGitCommit === true) {
        return true;
    }
    return false;
}

function readApexRevertState(payload) {
    return String(
        payload?.revertState || payload?.revert?.revertState || ''
    )
        .trim()
        .toUpperCase();
}

function apexRevertNoOpContradictsCommitSha(payload, status) {
    const candidates = [
        payload?.revertCommitSha,
        status?.revertCommitSha,
        payload?.revert?.revertCommitSha
    ];
    return candidates.some((sha) => isValidGitCommitSha40(sha));
}

/**
 * Successful Apex revert with no compensating Git commit (source already matched pre-revert state).
 */
export function isApexRevertNoOpSuccess(payload) {
    if (!payload || payload.success !== true) {
        return false;
    }
    if (isHistoricalGitWorkspaceResponse(payload)) {
        return false;
    }
    if (readApexRevertState(payload) !== REVERT_STATE_REVERTED) {
        return false;
    }
    const status = readGitWorkspaceStatus(payload);
    if (!status || status.mergeKind !== MERGE_KIND.APEX) {
        return false;
    }
    if (status.remoteVerificationSucceeded !== true) {
        return false;
    }
    if (!isAuthoritativeApexRevertNoGitCommit(payload, status)) {
        return false;
    }
    if (apexRevertNoOpContradictsCommitSha(payload, status)) {
        return false;
    }
    if (status.deploymentEvidenceSuperseded !== true) {
        return false;
    }
    const terminal =
        status.revertTerminal === true ||
        String(status.revertOutcome || '').toUpperCase() === REVERT_STATE_REVERTED;
    return terminal;
}

export function isApexRevertDisplaySuccess(payload) {
    const status = readGitWorkspaceStatus(payload);
    if (isAuthoritativeApexRevertNoGitCommit(payload, status)) {
        return isApexRevertNoOpSuccess(payload);
    }
    if (isApexRevertNoOpSuccess(payload)) {
        return true;
    }
    if (!payload || payload.success !== true) {
        return false;
    }
    if (readApexRevertState(payload) !== REVERT_STATE_REVERTED) {
        return false;
    }
    if (!status || status.mergeKind !== MERGE_KIND.APEX) {
        return false;
    }
    return (
        status.remoteVerificationSucceeded === true &&
        isValidGitCommitSha40(readApexRevertCommitShaCandidate(payload, status))
    );
}

function readApexRevertCommitShaCandidate(payload, status) {
    const workspace = status || readGitWorkspaceStatus(payload);
    return (
        workspace?.revertCommitSha ||
        workspace?.publishedCommitSha ||
        payload?.revertCommitSha ||
        payload?.revert?.revertCommitSha
    );
}

export function resolveApexRevertReviewCommitSha(payload) {
    if (isApexRevertNoOpSuccess(payload)) {
        return null;
    }
    const status = readGitWorkspaceStatus(payload);
    const sha = readApexRevertCommitShaCandidate(payload, status);
    return isValidGitCommitSha40(sha) ? sha.trim() : null;
}

function coerceCoherentRevertVerificationBundle({
    observedRemoteHeadSha,
    freshRemoteVerification,
    idempotent,
    noGitCommit,
    revertConfirmed
}) {
    if (revertConfirmed !== true) {
        return null;
    }
    if (freshRemoteVerification !== true) {
        return null;
    }
    if (idempotent === true) {
        return null;
    }
    const sha = String(observedRemoteHeadSha || '').trim();
    if (!isValidGitCommitSha40(sha)) {
        return null;
    }
    return {
        observedRemoteHeadSha: sha,
        freshRemoteVerification: true,
        idempotent: false,
        noGitCommit: noGitCommit === true
    };
}

const FRESH_REMOTE_OBSERVATION_SCOPE = 'fresh_remote_observation';

function isAuthoritativeFreshWorkspaceObservation(status) {
    if (!status || typeof status !== 'object') {
        return false;
    }
    if (status.remoteVerificationSucceeded !== true) {
        return false;
    }
    if (status.freshRemoteVerification === true) {
        return true;
    }
    return (
        String(status.verificationScope || '').trim() ===
        FRESH_REMOTE_OBSERVATION_SCOPE
    );
}

function isLwcRevertVerificationPayload(payload, status, publication) {
    if (status?.mergeKind === MERGE_KIND.APEX) {
        return false;
    }
    if (status?.mergeKind === MERGE_KIND.LWC) {
        return true;
    }
    if (publication?.revertState === REVERT_STATE_REVERTED) {
        return true;
    }
    return false;
}

function readRevertStatusFreshRemoteVerification(status, revertConfirmed) {
    if (!status || typeof status !== 'object') {
        return false;
    }
    if (status.freshRemoteVerification === true) {
        return true;
    }
    if (revertConfirmed !== true) {
        return false;
    }
    return isAuthoritativeFreshWorkspaceObservation(status);
}

function readLwcRevertNoGitCommit(payload, status, publication, revert) {
    if (revert?.noGitCommit === true) {
        return true;
    }
    if (publication?.revertNoGitCommit === true || publication?.noGitCommit === true) {
        return true;
    }
    if (status?.revertNoGitCommit === true || payload?.revertNoGitCommit === true) {
        return true;
    }
    return false;
}

function collectDistinctAuthoritativeRevertHeadCandidates(candidates) {
    const valid = (candidates || []).filter((entry) =>
        isValidGitCommitSha40(entry?.sha)
    );
    if (valid.length === 0) {
        return { sha: null, conflict: false };
    }
    const normalized = new Set(
        valid.map((entry) => String(entry.sha).trim().toLowerCase())
    );
    if (normalized.size > 1) {
        return { sha: null, conflict: true };
    }
    return { sha: String(valid[0].sha).trim(), conflict: false };
}

function extractLwcCoherentRevertVerificationBundle({
    payload,
    status,
    publication,
    revert,
    revertConfirmed
}) {
    if (revertConfirmed !== true) {
        return null;
    }
    if (payload?.idempotent === true) {
        return null;
    }

    const candidates = [];

    if (revert && typeof revert === 'object') {
        const revertState = String(revert.revertState || '').trim().toUpperCase();
        if (
            (revertState === REVERT_STATE_REVERTED || revert.noGitCommit === true) &&
            revert.freshRemoteVerification === true &&
            revert.idempotent !== true
        ) {
            candidates.push({
                sha: revert.observedRemoteHeadSha,
                source: 'revert'
            });
        }
    }

    if (publication && typeof publication === 'object') {
        if (
            publication.revertFreshRemoteVerification === true &&
            publication.idempotent !== true
        ) {
            candidates.push({
                sha: publication.revertObservedRemoteHeadSha,
                source: 'publication.revertObservedRemoteHeadSha'
            });
        }
    }

    if (status && typeof status === 'object') {
        if (isAuthoritativeFreshWorkspaceObservation(status)) {
            candidates.push({
                sha: status.observedRemoteHeadSha,
                source: 'gitWorkspaceStatus'
            });
        }
    }

    const resolved = collectDistinctAuthoritativeRevertHeadCandidates(candidates);
    if (resolved.conflict) {
        return null;
    }
    if (!resolved.sha) {
        return null;
    }

    return {
        observedRemoteHeadSha: resolved.sha,
        freshRemoteVerification: true,
        idempotent: false,
        noGitCommit: readLwcRevertNoGitCommit(payload, status, publication, revert)
    };
}

function authoritativeRevertHeadShaCandidatesConflict(candidates) {
    const normalized = (candidates || [])
        .map((value) => String(value || '').trim())
        .filter((value) => isValidGitCommitSha40(value))
        .map((value) => value.toLowerCase());
    if (normalized.length <= 1) {
        return false;
    }
    return new Set(normalized).size > 1;
}

/**
 * Workspace-marked historical Apex revert responses may still carry fresh remote
 * observation on gitWorkspaceStatus; do not bypass top-level historical replays.
 */
function historicalApexWorkspaceMayExtractFreshRevertEvidence(
    payload,
    status,
    publication,
    revert,
    revertConfirmed
) {
    if (payload?.historicalResponseOnly === true) {
        return false;
    }
    if (status?.historicalResponseOnly !== true) {
        return false;
    }
    if (!status || status.mergeKind !== MERGE_KIND.APEX) {
        return false;
    }
    if (isLwcRevertVerificationPayload(payload, status, publication)) {
        return false;
    }
    if (revertConfirmed !== true) {
        return false;
    }
    if (payload?.idempotent === true || revert?.idempotent === true) {
        return false;
    }
    if (!isAuthoritativeFreshWorkspaceObservation(status)) {
        return false;
    }
    if (
        String(status.verificationScope || '').trim() !==
        FRESH_REMOTE_OBSERVATION_SCOPE
    ) {
        return false;
    }
    if (status.remoteVerificationSucceeded !== true) {
        return false;
    }
    const statusHead = status.observedRemoteHeadSha;
    if (!isValidGitCommitSha40(statusHead)) {
        return false;
    }
    if (
        authoritativeRevertHeadShaCandidatesConflict([
            statusHead,
            payload?.observedRemoteHeadSha,
            revert?.observedRemoteHeadSha
        ])
    ) {
        return false;
    }
    if (payload?.freshRemoteVerification === false) {
        return false;
    }
    return true;
}

function readPayloadRevertConfirmed(payload, status, publication, revert) {
    if (revert && typeof revert === 'object') {
        const revertState = String(revert.revertState || '').trim().toUpperCase();
        if (revertState === REVERT_STATE_REVERTED) {
            return true;
        }
        if (revert.noGitCommit === true) {
            return true;
        }
    }
    if (publication && typeof publication === 'object') {
        if (
            String(publication.revertState || '').trim().toUpperCase() ===
            REVERT_STATE_REVERTED
        ) {
            return true;
        }
    }
    if (
        String(payload?.revertState || '').trim().toUpperCase() ===
        REVERT_STATE_REVERTED
    ) {
        return true;
    }
    if (status && typeof status === 'object') {
        const outcome = String(
            status.revertOutcome || status.publishOutcome || ''
        )
            .trim()
            .toUpperCase();
        if (outcome === REVERT_STATE_REVERTED) {
            return true;
        }
        if (
            status.remoteVerificationSucceeded === true &&
            String(payload?.revertState || publication?.revertState || '')
                .trim()
                .toUpperCase() === REVERT_STATE_REVERTED
        ) {
            return true;
        }
    }
    return false;
}

export function extractCoherentRevertVerificationBundle(payload) {
    if (!payload || typeof payload !== 'object') {
        return null;
    }
    if (payload.success === false) {
        return null;
    }

    const status = readGitWorkspaceStatus(payload);
    const publication =
        payload.publication && typeof payload.publication === 'object'
            ? payload.publication
            : {};
    const revert =
        payload.revert && typeof payload.revert === 'object'
            ? payload.revert
            : null;

    const revertConfirmed = readPayloadRevertConfirmed(
        payload,
        status,
        publication,
        revert
    );

    if (isHistoricalGitWorkspaceResponse(payload)) {
        if (
            !historicalApexWorkspaceMayExtractFreshRevertEvidence(
                payload,
                status,
                publication,
                revert,
                revertConfirmed
            )
        ) {
            return null;
        }
    }

    if (isLwcRevertVerificationPayload(payload, status, publication)) {
        return extractLwcCoherentRevertVerificationBundle({
            payload,
            status,
            publication,
            revert,
            revertConfirmed
        });
    }

    if (revert && typeof revert === 'object') {
        const fromRevert = coerceCoherentRevertVerificationBundle({
            observedRemoteHeadSha: revert.observedRemoteHeadSha,
            freshRemoteVerification: revert.freshRemoteVerification,
            idempotent: revert.idempotent,
            noGitCommit: revert.noGitCommit,
            revertConfirmed
        });
        if (fromRevert) {
            return fromRevert;
        }
    }

    if (status && typeof status === 'object') {
        const fromStatus = coerceCoherentRevertVerificationBundle({
            observedRemoteHeadSha: status.observedRemoteHeadSha,
            freshRemoteVerification: readRevertStatusFreshRemoteVerification(
                status,
                revertConfirmed
            ),
            idempotent: payload.idempotent,
            noGitCommit:
                status.revertNoGitCommit === true || payload.revertNoGitCommit === true,
            revertConfirmed
        });
        if (fromStatus) {
            return fromStatus;
        }
    }

    const publicationRevertConfirmed =
        String(publication?.revertState || '').trim().toUpperCase() ===
        REVERT_STATE_REVERTED;
    if (
        publication &&
        Object.keys(publication).length > 0 &&
        !publicationRevertConfirmed
    ) {
        const fromPublication = coerceCoherentRevertVerificationBundle({
            observedRemoteHeadSha: publication.observedRemoteHeadSha,
            freshRemoteVerification: publication.freshRemoteVerification,
            idempotent:
                publication.idempotent === true ? true : payload.idempotent === true,
            noGitCommit: publication.noGitCommit,
            revertConfirmed
        });
        if (fromPublication) {
            return fromPublication;
        }
    }

    return coerceCoherentRevertVerificationBundle({
        observedRemoteHeadSha: payload.observedRemoteHeadSha,
        freshRemoteVerification: payload.freshRemoteVerification,
        idempotent: payload.idempotent,
        noGitCommit: payload.noGitCommit || payload.revertNoGitCommit,
        revertConfirmed
    });
}

/**
 * Fresh revert evidence for restored-source deployment (branch HEAD, not publication SHA).
 */
export function buildGitRevertVerificationEvidence(
    payload,
    { salesforcePersistenceConfirmed = false } = {}
) {
    const bundle = extractCoherentRevertVerificationBundle(payload);
    if (!bundle) {
        return {
            freshRemoteVerification: false,
            idempotent: payload?.idempotent === true,
            salesforcePersistenceConfirmed: salesforcePersistenceConfirmed === true
        };
    }
    return {
        ...bundle,
        salesforcePersistenceConfirmed: salesforcePersistenceConfirmed === true
    };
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
    if (extensions.activeWorkspace) {
        body.activeWorkspace = extensions.activeWorkspace;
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
    APEX_NO_CHANGE_PUBLICATION_MESSAGE,
    APEX_NO_OP_REVERT_MESSAGE,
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
    normalizeChangeVisualization,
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