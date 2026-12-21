/**
 * Combined Apex re-merge + preserved LWC publication recovery (Git identity D over historical B).
 */

import { isValidObservedRemoteHeadSha } from 'c/lwcMergePublicationModel';
import { requiresLwcMergePhase } from './lwcMergeEligibility';

export const COMBINED_SOURCE_VERIFICATION_STATUS = {
    VERIFIED: 'VERIFIED',
    BLOCKED: 'BLOCKED'
};

export function readCombinedSourceRecoveryRecord(state) {
    if (
        state?.combinedSourceRecoveryRecord &&
        typeof state.combinedSourceRecoveryRecord === 'object'
    ) {
        return state.combinedSourceRecoveryRecord;
    }
    const fromManifest = state?.apexMergeManifest?.combinedSourceRecovery;
    if (fromManifest && typeof fromManifest === 'object') {
        return fromManifest;
    }
    return null;
}

/**
 * Recovery verification applies only when LWC stayed historical after Apex re-merge.
 */
export function requiresCombinedSourceRecoveryVerification(state) {
    if (!requiresLwcMergePhase(state?.savedComparisonResults)) {
        return false;
    }
    if (state?.mergePhaseStatus !== 'COMPLETE') {
        return false;
    }
    if (state?.lwcMergePhaseStatus !== 'COMPLETE') {
        return false;
    }
    if (state?.lwcLiveCompletion?.historicalPublicationOnly !== true) {
        return false;
    }
    if (state?.apexMergeManifest?.deploymentEvidenceSuperseded === true) {
        return false;
    }
    return true;
}

/**
 * Historical surviving LWC must ride on wire with publication binding for combined
 * verification, validation, and deploy — even under simplified git handoff.
 */
export function requiresCombinedSourceLwcPublicationTransport(state) {
    if (!requiresLwcMergePhase(state?.savedComparisonResults)) {
        return false;
    }
    const live = state?.lwcLiveCompletion;
    if (!live || live.historicalPublicationOnly !== true) {
        return false;
    }
    if (live.restoredSourceLwcReverted === true) {
        return false;
    }
    if (requiresCombinedSourceRecoveryVerification(state)) {
        return true;
    }
    const record = readCombinedSourceRecoveryRecord(state);
    return isCombinedSourceRecoveryGrantActive(state, record);
}

export function isCombinedSourceRecoveryGrantExpired(record, nowMs = Date.now()) {
    if (!record?.expiresAt) {
        return false;
    }
    const expiry = Date.parse(String(record.expiresAt));
    if (Number.isNaN(expiry)) {
        return true;
    }
    return expiry <= nowMs;
}

export function isCombinedSourceRecoveryGrantActive(state, record = null, nowMs = Date.now()) {
    const recovery = record || readCombinedSourceRecoveryRecord(state);
    if (!recovery || typeof recovery !== 'object') {
        return false;
    }
    if (recovery.status !== COMBINED_SOURCE_VERIFICATION_STATUS.VERIFIED) {
        return false;
    }
    if (!String(recovery.verificationGrantId || '').trim()) {
        return false;
    }
    const verifiedSha = String(
        recovery.verifiedDeploymentSourceCommitSha || ''
    ).trim();
    if (!isValidObservedRemoteHeadSha(verifiedSha)) {
        return false;
    }
    if (isCombinedSourceRecoveryGrantExpired(recovery, nowMs)) {
        return false;
    }
    if (
        state?.currentDeploymentPlanId &&
        recovery.deploymentPlanId &&
        recovery.deploymentPlanId !== state.currentDeploymentPlanId
    ) {
        return false;
    }
    if (
        state?.mergeSessionId &&
        recovery.apexMergeSessionId &&
        recovery.apexMergeSessionId !== state.mergeSessionId
    ) {
        return false;
    }
    const live = state?.lwcLiveCompletion;
    if (live?.lwcMergeSessionId && recovery.lwcMergeSessionId) {
        if (recovery.lwcMergeSessionId !== live.lwcMergeSessionId) {
            return false;
        }
    }
    if (live?.publicationId && recovery.lwcPublicationId) {
        if (recovery.lwcPublicationId !== live.publicationId) {
            return false;
        }
    }
    return true;
}

export function resolveEffectiveReadinessSuspension(state, nowMs = Date.now()) {
    const apexFlag = state?.apexDeploymentReadinessSuspended === true;
    const lwcFlag = state?.lwcDeploymentReadinessSuspended === true;
    if (!requiresCombinedSourceRecoveryVerification(state)) {
        return { apexSuspended: apexFlag, lwcSuspended: lwcFlag };
    }
    if (isCombinedSourceRecoveryGrantActive(state, null, nowMs)) {
        return { apexSuspended: false, lwcSuspended: false };
    }
  if (state?.combinedSourceVerificationInFlight === true) {
      return { apexSuspended: true, lwcSuspended: true };
  }
    return { apexSuspended: true, lwcSuspended: true };
}

export function buildCombinedSourceRecoveryTransport(state, preparedSha, { includeGrant = true } = {}) {
    const record = readCombinedSourceRecoveryRecord(state);
    const candidate = String(preparedSha || '').trim();
    const transport = {
        requested: true,
        candidateSourceCommitSha: candidate
    };
    if (
        includeGrant &&
        record?.verificationGrantId &&
        isCombinedSourceRecoveryGrantActive(state, record)
    ) {
        transport.verificationGrantId = record.verificationGrantId;
    }
    return transport;
}

export function buildCombinedSourceRecoveryPersistence({
    verification,
    correlation,
    historicalLwcObservedSha
}) {
    const v = verification || {};
    return {
        status: v.status,
        verificationGrantId: v.verificationGrantId || null,
        verifiedDeploymentSourceCommitSha:
            v.verifiedDeploymentSourceCommitSha || null,
        historicalLwcPublicationCommitSha:
            v.historicalLwcPublicationCommitSha ||
            historicalLwcObservedSha ||
            null,
        combinedSourceIntegrityDigest: v.combinedSourceIntegrityDigest || null,
        expiresAt: v.expiresAt || null,
        deploymentPlanId: correlation?.deploymentPlanId || null,
        comparisonId: correlation?.comparisonId || null,
        apexMergeSessionId: correlation?.mergeSessionId || null,
        apexMergeManifestId:
            correlation?.apexMergeManifestId ||
            v?.apexMergeBinding?.mergeManifestId ||
            null,
        lwcMergeSessionId:
            correlation?.lwcMergeSessionId ||
            v?.historicalLwcPublication?.lwcMergeSessionId ||
            null,
        lwcPublicationId:
            correlation?.lwcPublicationId ||
            v?.historicalLwcPublication?.publicationId ||
            null,
        verifiedAt: new Date().toISOString()
    };
}

function normalizeSha(value) {
    const normalized = String(value || '').trim().toLowerCase();
    return isValidObservedRemoteHeadSha(normalized) ? normalized : null;
}

export function validateCombinedSourceVerificationResponse(response, correlation) {
    const reasons = [];
    if (!response || response.success !== true) {
        reasons.push('success_not_true');
        return { valid: false, reasons, verification: null };
    }
    const verification = response.combinedSourceVerification;
    if (!verification || typeof verification !== 'object') {
        reasons.push('missing_combined_source_verification');
        return { valid: false, reasons, verification: null };
    }
    if (verification.status !== COMBINED_SOURCE_VERIFICATION_STATUS.VERIFIED) {
        reasons.push('status_not_verified');
        return { valid: false, reasons, verification };
    }
    const expectedCandidate = normalizeSha(correlation?.candidateSourceCommitSha);
    const verifiedSha = normalizeSha(verification.verifiedDeploymentSourceCommitSha);
    if (!verifiedSha) {
        reasons.push('missing_verified_sha');
    } else if (expectedCandidate && verifiedSha !== expectedCandidate) {
        reasons.push('verified_sha_mismatch');
    }
    if (
        correlation?.mergeSessionId &&
        verification.apexMergeBinding?.mergeSessionId &&
        verification.apexMergeBinding.mergeSessionId !== correlation.mergeSessionId
    ) {
        reasons.push('apex_session_mismatch');
    }
    if (
        correlation?.lwcMergeSessionId &&
        verification.historicalLwcPublication?.lwcMergeSessionId &&
        verification.historicalLwcPublication.lwcMergeSessionId !==
            correlation.lwcMergeSessionId
    ) {
        reasons.push('lwc_session_mismatch');
    }
    if (
        correlation?.lwcPublicationId &&
        verification.historicalLwcPublication?.publicationId &&
        verification.historicalLwcPublication.publicationId !==
            correlation.lwcPublicationId
    ) {
        reasons.push('lwc_publication_mismatch');
    }
    if (!String(verification.verificationGrantId || '').trim()) {
        reasons.push('missing_verification_grant_id');
    }
    return {
        valid: reasons.length === 0,
        reasons,
        verification
    };
}

export function formatCombinedSourceVerificationFailureMessage(response) {
    const verification = response?.combinedSourceVerification;
    const code =
        verification?.code ||
        response?.code ||
        response?.errorCode ||
        'COMBINED_SOURCE_VERIFICATION_FAILED';
    const backendMessage =
        verification?.message || response?.message || response?.error;
    if (backendMessage) {
        return `${code}: ${backendMessage}`;
    }
    return `Combined source verification failed (${code}). Review Apex and LWC publication evidence, then retry verification from Deployment Review.`;
}

export function readHistoricalLwcPublicationCommitSha(state) {
    const live = state?.lwcLiveCompletion;
    if (!live) {
        return null;
    }
    return (
        normalizeSha(live.historicalLwcPublicationCommitSha) ||
        normalizeSha(live.observedRemoteHeadSha) ||
        null
    );
}

export function readApexDeploymentEvidenceSupersededMarker(manifest) {
    if (!manifest || typeof manifest !== 'object') {
        return null;
    }
    const marker = manifest.deploymentEvidenceSupersededMarker;
    if (!marker || typeof marker !== 'object') {
        return null;
    }
    if (marker.active !== true) {
        return null;
    }
    return marker;
}