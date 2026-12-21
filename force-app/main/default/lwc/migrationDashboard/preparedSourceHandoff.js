/**
 * Prepared source commit resolution for simplified merge workspaces.
 * Persists in Apex_Merge_Manifest_JSON__c / LWC_Merge_Manifest_JSON__c envelopes.
 */

import { isValidObservedRemoteHeadSha } from 'c/lwcMergePublicationModel';
import { requiresLwcMergePhase } from './lwcMergeEligibility';
import { requiresApexMergePhase } from './apexMergeEligibility';
import {
    buildCombinedSourceRecoveryTransport,
    isCombinedSourceRecoveryGrantActive,
    readCombinedSourceRecoveryRecord,
    requiresCombinedSourceRecoveryVerification
} from './combinedSourceRecovery';
import { resolveRestoredSourceCommitSha } from './restoredSourceAdmission';
function apexManifestBlocksDeployablePreparedSha(manifest) {
    if (!manifest || typeof manifest !== 'object') {
        return true;
    }
    if (manifest.deploymentEvidenceSuperseded === true) {
        return true;
    }
    if (manifest.revertTerminal === true) {
        return true;
    }
    const status = String(manifest.status || manifest.sessionStatus || '')
        .trim()
        .toUpperCase();
    return status === 'REVERTED';
}

export function readPreparedShaFromApexManifest(manifest) {
    if (!manifest || typeof manifest !== 'object') {
        return null;
    }
    if (apexManifestBlocksDeployablePreparedSha(manifest)) {
        return null;
    }
    const candidates = [
        manifest.preparedSourceCommitSha,
        manifest.gitWorkspaceStatus?.publishedCommitSha,
        manifest.publishedCommitSha
    ];
    return firstValidSha(candidates);
}

export function readPreparedShaFromLwcEnvelope(envelope) {
    if (!envelope || typeof envelope !== 'object') {
        return null;
    }
    if (
        envelope.deploymentEvidenceSuperseded === true ||
        envelope.historicalPublicationOnly === true
    ) {
        return null;
    }
    const pub = envelope.publicationEvidence || {};
    const workspace = envelope.gitWorkspaceStatus || {};
    const candidates = [
        envelope.preparedSourceCommitSha,
        workspace.publishedCommitSha,
        workspace.observedRemoteHeadSha,
        pub.publishedCommitSha,
        pub.observedRemoteHeadSha
    ];
    if (pub.publishState === 'NO_CHANGES') {
        candidates.unshift(workspace.observedRemoteHeadSha, pub.observedRemoteHeadSha);
    }
    return firstValidSha(candidates);
}

function firstValidSha(values) {
    for (const value of values || []) {
        const normalized = String(value || '').trim();
        if (isValidObservedRemoteHeadSha(normalized)) {
            return normalized;
        }
    }
    return null;
}

export function mergePhaseSkipped(status) {
    return status === 'SKIPPED' || status === 'NOT_REQUIRED';
}

export function requiresPreparedSourceHandoff(state) {
    const apexEligible = requiresApexMergePhase(state?.savedComparisonResults);
    const lwcEligible = requiresLwcMergePhase(state?.savedComparisonResults);
    const apexParticipated =
        apexEligible && !mergePhaseSkipped(state?.mergePhaseStatus);
    const lwcParticipated =
        lwcEligible && !mergePhaseSkipped(state?.lwcMergePhaseStatus);
    return apexParticipated || lwcParticipated;
}

/**
 * Authoritative prepared SHA for validation/deploy (post-LWC when both complete).
 */
export function resolvePreparedSourceCommitSha(state) {
    if (!requiresPreparedSourceHandoff(state)) {
        return null;
    }
    const restoredSha = resolveRestoredSourceCommitSha(state);
    if (restoredSha) {
        return restoredSha;
    }
    const recoveryRecord = readCombinedSourceRecoveryRecord(state);
    if (isCombinedSourceRecoveryGrantActive(state, recoveryRecord)) {
        return firstValidSha([recoveryRecord.verifiedDeploymentSourceCommitSha]);
    }
    const lwcComplete = state?.lwcMergePhaseStatus === 'COMPLETE';
    const apexComplete = state?.mergePhaseStatus === 'COMPLETE';
    const explicit = state?.deploymentPlanPreparedSourceSha;

    if (requiresCombinedSourceRecoveryVerification(state)) {
        return firstValidSha([explicit]);
    }

    if (
        state?.lwcDeploymentReadinessSuspended === true ||
        state?.apexDeploymentReadinessSuspended === true
    ) {
        return firstValidSha([explicit]);
    }

    if (lwcComplete) {
        if (state?.lwcLiveCompletion?.deploymentEvidenceSuperseded === true) {
            return firstValidSha([explicit]);
        }
        const fromLive = state?.lwcLiveCompletion?.preparedSourceCommitSha;
        const fromEnvelope = readPreparedShaFromLwcEnvelope(
            state?.lwcPersistedEnvelope
        );
        return firstValidSha([fromLive, fromEnvelope, explicit]);
    }
    if (apexComplete) {
        if (state?.apexMergeManifest?.deploymentEvidenceSuperseded === true) {
            return firstValidSha([explicit]);
        }
        const fromManifest = readPreparedShaFromApexManifest(
            state?.apexMergeManifest
        );
        return firstValidSha([fromManifest, explicit]);
    }
    return firstValidSha([explicit]);
}

/**
 * Post–Deployment Review transport is branch-based for ordinary workflows.
 * Only an active combined recovery grant pins verified D on the package.
 */
export function applyPreparedSourceHandoff(deploymentPackage, state) {
    if (!deploymentPackage || typeof deploymentPackage !== 'object') {
        return deploymentPackage;
    }
    if (resolveRestoredSourceCommitSha(state)) {
        return deploymentPackage;
    }
    const recovery = readCombinedSourceRecoveryRecord(state);
    if (!isCombinedSourceRecoveryGrantActive(state, recovery)) {
        return deploymentPackage;
    }
    const preparedSha = recovery.verifiedDeploymentSourceCommitSha;
    if (!isValidObservedRemoteHeadSha(preparedSha)) {
        return deploymentPackage;
    }
    const next = {
        ...deploymentPackage,
        sourceCommitSha: String(preparedSha).trim(),
        combinedSourceRecovery: buildCombinedSourceRecoveryTransport(
            state,
            preparedSha,
            { includeGrant: true }
        )
    };
    if (state?.selectedComparison) {
        next.comparisonId = state.selectedComparison;
    }
    if (state?.currentDeploymentPlanId) {
        next.deploymentPlanId = state.currentDeploymentPlanId;
    }
    return next;
}

export function isSimplifiedLwcEnvelopeComplete(envelope) {
    if (!envelope?.simplifiedGitWorkspaceHandoff) {
        return false;
    }
    return Boolean(readPreparedShaFromLwcEnvelope(envelope));
}

export function usesSimplifiedGitWorkspaceHandoff(state) {
    if (state?.lwcLiveCompletion?.simplifiedGitWorkspaceHandoff === true) {
        return true;
    }
    if (isSimplifiedLwcEnvelopeComplete(state?.lwcPersistedEnvelope)) {
        return true;
    }
    return false;
}