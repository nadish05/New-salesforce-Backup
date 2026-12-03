/**
 * Pure Stage 4 merge gate helpers for migrationDashboard.
 */

import { requiresApexMergePhase } from './apexMergeEligibility';
import {
    buildEligibleLwcBundles,
    requiresLwcMergePhase
} from './lwcMergeEligibility';
import {
    PUBLISH_STATE,
    REVERT_STATE,
    assessPersistedLwcManifestHydration,
    validateLwcMergeCompleteEventDetail
} from 'c/lwcMergePublicationModel';

export function isLwcMergeGateActiveState(state) {
    const status = state?.lwcMergePhaseStatus;
    return (
        requiresLwcMergePhase(state?.savedComparisonResults) &&
        status !== 'COMPLETE' &&
        status !== 'SKIPPED' &&
        status !== 'NOT_REQUIRED'
    );
}

export function isAnyMergeGateActiveState(state) {
    const apexActive =
        requiresApexMergePhase(state?.savedComparisonResults) &&
        state?.mergePhaseStatus !== 'COMPLETE' &&
        state?.mergePhaseStatus !== 'SKIPPED' &&
        state?.mergePhaseStatus !== 'NOT_REQUIRED';

    return apexActive || isLwcMergeGateActiveState(state);
}

function apexMergePendingForLwc(state) {
    return (
        requiresApexMergePhase(state?.savedComparisonResults) &&
        state?.mergePhaseStatus !== 'COMPLETE' &&
        state?.mergePhaseStatus !== 'SKIPPED' &&
        state?.mergePhaseStatus !== 'NOT_REQUIRED'
    );
}

export function shouldShowLwcMergeWorkspace(state) {
    if (!state?.isStage4Workspace || state?.stage4SubPhase !== 'MERGE') {
        return false;
    }
    if (!requiresLwcMergePhase(state?.savedComparisonResults)) {
        return false;
    }
    if (apexMergePendingForLwc(state)) {
        return false;
    }
    if (state?.lwcMergeInspectionMode === true) {
        return Boolean(state?.lwcLiveCompletion?.lwcMergeSessionId);
    }
    if (state?.lwcGitMutationInFlight === true) {
        return true;
    }
    return isLwcMergeGateActiveState(state) || state?.lwcMergePhaseStatus === 'IN_PROGRESS';
}

export function canShowViewLwcMergeAction(state) {
    if (!requiresLwcMergePhase(state?.savedComparisonResults)) {
        return false;
    }
    if (state?.lwcMergeInspectionMode === true) {
        return false;
    }
    if (state?.lwcMergePhaseStatus !== 'COMPLETE') {
        return false;
    }
    if (!state?.lwcLiveCompletion?.lwcMergeSessionId) {
        return false;
    }
    if (state?.lwcGitMutationInFlight === true) {
        return false;
    }
    if (state?.deployCompleted === true) {
        return false;
    }
    return true;
}

export function isLwcGitMutationBlockedByLifecycle(state) {
    if (state?.deployCompleted === true) {
        return true;
    }
    if (state?.isDeploying === true) {
        return true;
    }
    if (state?.isLoadingDeploymentValidation === true) {
        return true;
    }
    if (state?.activeValidationId) {
        return true;
    }
    if (state?.activeDeploymentValidationId) {
        return true;
    }
    return false;
}

export function isLwcDeploymentExecutionBlocked(state) {
    if (!requiresLwcMergePhase(state?.savedComparisonResults)) {
        return false;
    }
    if (state?.lwcGitMutationInFlight === true) {
        return true;
    }
    if (state?.lwcDeploymentReadinessSuspended === true) {
        return true;
    }
    if (state?.lwcMergePhaseStatus === 'BLOCKED_INSPECTION') {
        return true;
    }
    if (isLwcMergeGateActiveState(state)) {
        return true;
    }
    if (!state?.lwcLiveCompletion) {
        return true;
    }
    if (state?.lwcValidationBindingStaleForDeploy === true) {
        return true;
    }
    return false;
}

export function shouldSuppressLwcAutoSession(state) {
    if (state?.lwcSuppressAutoSessionCreate === true) {
        return true;
    }
    const hydration = state?.lwcPersistedHydration;
  return hydration?.suppressAutoSessionCreate === true;
}

export function mergeStepSummaries(state) {
    const apexRequired = requiresApexMergePhase(state?.savedComparisonResults);
    const lwcRequired = requiresLwcMergePhase(state?.savedComparisonResults);

    const apexStatus = apexRequired
        ? state?.mergePhaseStatus || 'IN_PROGRESS'
        : 'NOT_REQUIRED';
    const lwcStatus = lwcRequired
        ? state?.lwcMergePhaseStatus || 'IN_PROGRESS'
        : 'NOT_REQUIRED';

    return { apexRequired, lwcRequired, apexStatus, lwcStatus };
}

export { validateLwcMergeCompleteEventDetail, assessPersistedLwcManifestHydration, PUBLISH_STATE, REVERT_STATE };