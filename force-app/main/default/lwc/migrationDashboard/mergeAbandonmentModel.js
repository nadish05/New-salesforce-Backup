/**
 * Safe merge abandonment assessment and routing (B4).
 */

import {
    MERGE_PHASE_STATUS,
    STAGE4_SUBPHASE
} from './mergeParticipationModel';
import { corroboratesLegacyPublicationRecoveryFlag } from './publicationRecoveryModel';

export function assessApexAbandonmentEligibility(state) {
    if (state?.mergePhaseStatus !== MERGE_PHASE_STATUS.IN_PROGRESS) {
        return { allowed: false, reason: 'apex_not_in_progress' };
    }
    if (state?.stage4SubPhase !== STAGE4_SUBPHASE.MERGE) {
        return { allowed: false, reason: 'not_in_merge_subphase' };
    }
    if (state?.apexGitMutationInFlight === true) {
        return { allowed: false, reason: 'apex_git_mutation_in_flight' };
    }
    if (state?.apexPublishedCommitSha) {
        return { allowed: false, reason: 'apex_already_published' };
    }
    if (state?.apexSessionSealed === true && !state?.apexPublishedCommitSha) {
        return { allowed: false, reason: 'apex_session_sealed' };
    }
    if (state?.apexPublicationUncertain === true) {
        return { allowed: false, reason: 'apex_publication_uncertain' };
    }
    if (state?.durablePublicationIntent?.hasUnresolvedIntent === true) {
        return { allowed: false, reason: 'durable_publication_intent_unresolved' };
    }
    return { allowed: true, reason: null };
}

export function assessLwcAbandonmentEligibility(state) {
    if (state?.lwcMergePhaseStatus !== MERGE_PHASE_STATUS.IN_PROGRESS) {
        return { allowed: false, reason: 'lwc_not_in_progress' };
    }
    if (state?.stage4SubPhase !== STAGE4_SUBPHASE.MERGE) {
        return { allowed: false, reason: 'not_in_merge_subphase' };
    }
    if (state?.lwcGitMutationInFlight === true) {
        return { allowed: false, reason: 'lwc_git_mutation_in_flight' };
    }
    if (state?.lwcDeploymentReadinessSuspended === true) {
        return { allowed: false, reason: 'deployment_readiness_suspended' };
    }
    if (
        state?.lwcPublicationRecoveryRequired === true &&
        corroboratesLegacyPublicationRecoveryFlag(state)
    ) {
        return { allowed: false, reason: 'publication_recovery_required' };
    }
    if (state?.durablePublicationIntent?.hasUnresolvedIntent === true) {
        return { allowed: false, reason: 'durable_publication_intent_unresolved' };
    }
    if (state?.lwcLiveCompletion) {
        return { allowed: false, reason: 'lwc_live_completion_present' };
    }
    if (state?.lwcMergePhaseStatus === MERGE_PHASE_STATUS.BLOCKED_INSPECTION) {
        return { allowed: false, reason: 'blocked_inspection' };
    }
    if (state?.lwcPersistedEnvelope) {
        return { allowed: false, reason: 'persisted_publication_evidence' };
    }
    if (state?.lwcWorkspaceSealed === true && state?.lwcWorkspacePublishedHint === true) {
        return { allowed: false, reason: 'lwc_sealed_or_published' };
    }
    if (state?.lwcPublicationUncertain === true) {
        return { allowed: false, reason: 'lwc_publication_uncertain' };
    }
    if (state?.lwcPersistInFlight === true) {
        return { allowed: false, reason: 'lwc_persist_in_flight' };
    }
    return { allowed: true, reason: null };
}

export function resolvePostAbandonmentRouting({
    abandonedSide,
    mergePhaseStatus,
    lwcMergePhaseStatus,
    lwcEligible,
    apexEligible
}) {
    if (abandonedSide === 'apex') {
        const nextLwc =
            lwcEligible && lwcMergePhaseStatus === MERGE_PHASE_STATUS.PENDING_APEX
                ? MERGE_PHASE_STATUS.IN_PROGRESS
                : lwcMergePhaseStatus;

        const mountLwc =
            nextLwc === MERGE_PHASE_STATUS.IN_PROGRESS;
        return {
            mergePhaseStatus: MERGE_PHASE_STATUS.SKIPPED,
            lwcMergePhaseStatus: nextLwc,
            stage4SubPhase: mountLwc
                ? STAGE4_SUBPHASE.MERGE
                : STAGE4_SUBPHASE.REVIEW,
            showDeploymentReview: !mountLwc,
            suppressLwcAutoSessionCreate: nextLwc !== MERGE_PHASE_STATUS.IN_PROGRESS,
            clearApexSession: true,
            clearLwcSession: false
        };
    }

    if (abandonedSide === 'lwc') {
        return {
            mergePhaseStatus,
            lwcMergePhaseStatus: MERGE_PHASE_STATUS.SKIPPED,
            stage4SubPhase: STAGE4_SUBPHASE.REVIEW,
            showDeploymentReview: true,
            suppressLwcAutoSessionCreate: true,
            clearApexSession: false,
            clearLwcSession: true
        };
    }

    return null;
}

export function isStaleMergeWorkspaceEvent(detail, activeContext) {
    if (!detail || !activeContext) {
        return true;
    }
    if (
        detail.comparisonId &&
        activeContext.comparisonId &&
        detail.comparisonId !== activeContext.comparisonId
    ) {
        return true;
    }
    if (
        detail.deploymentPlanId &&
        activeContext.deploymentPlanId &&
        detail.deploymentPlanId !== activeContext.deploymentPlanId
    ) {
        return true;
    }
    if (
        detail.lwcMergeSessionId &&
        activeContext.lwcMergeSessionId &&
        detail.lwcMergeSessionId !== activeContext.lwcMergeSessionId
    ) {
        return true;
    }
    if (
        !activeContext.lwcMergeSessionId &&
        detail.lwcMergeSessionId &&
        activeContext.abandonGeneration > 0
    ) {
        return true;
    }
    if (
        detail.mergeSessionId &&
        activeContext.mergeSessionId &&
        detail.mergeSessionId !== activeContext.mergeSessionId &&
        detail.mergeSessionId !== activeContext.acceptedApexSessionId
    ) {
        return true;
    }
    if (
        detail.eventNonce &&
        activeContext.processedEventNonces?.has(detail.eventNonce)
    ) {
        return true;
    }
    return false;
}