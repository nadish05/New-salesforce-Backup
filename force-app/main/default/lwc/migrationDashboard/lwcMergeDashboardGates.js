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
import {
    hasLwcPublicationSafetyBlock,
    isLwcSafelySkippedForUnboundDeployment,
    requiresLwcPublicationBinding
} from './lwcMergeDeploymentBinding';
import { usesSimplifiedGitWorkspaceHandoff } from './preparedSourceHandoff';
import { shouldEnforcePublicationRecovery } from './publicationRecoveryModel';
import {
    readApexDeploymentEvidenceSupersededMarker,
    resolveEffectiveReadinessSuspension
} from './combinedSourceRecovery';
import {
    isOrdinaryCommitPinDeploymentEligible,
    isRestoredSourceDeploymentEligible,
    resolveApexMergeStepDisplayStatus,
    resolveLwcMergeStepDisplayStatus
} from './restoredSourceAdmission';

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
    if (state?.lwcMergePhaseStatus === 'PENDING_APEX') {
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
    return state?.lwcMergePhaseStatus === 'IN_PROGRESS';
}

export function canShowViewApexMergeAction(state) {
    if (!requiresApexMergePhase(state?.savedComparisonResults)) {
        return false;
    }
    if (state?.mergePhaseStatus === 'SKIPPED' || state?.mergePhaseStatus === 'NOT_REQUIRED') {
        return false;
    }
    const apexComplete = state?.mergePhaseStatus === 'COMPLETE';
    const apexRemergeInProgress =
        state?.apexPublicationReverted === true &&
        state?.mergePhaseStatus === 'IN_PROGRESS';
    if (!apexComplete && !apexRemergeInProgress) {
        return false;
    }
    if (shouldEnforcePublicationRecovery(state)) {
        return false;
    }
    if (state?.apexMergeInspectionMode === true) {
        return false;
    }
    const sessionId =
        state?.mergeSessionId ||
        state?.apexMergeManifest?.historicalMergeSessionId ||
        state?.apexMergeManifest?.mergeSessionId ||
        null;
    if (!sessionId) {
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

export const LWC_DEPLOYMENT_ACTION = {
    SOURCE_VALIDATION: 'source_validation',
    DEPLOYMENT_VALIDATION: 'deployment_validation',
    DEPLOY: 'deploy'
};

export const LWC_ACTION_BLOCK_REASON = {
    MERGE_GATE_ACTIVE: 'merge_gate_active',
    GIT_MUTATION: 'git_mutation',
    READINESS_SUSPENDED: 'readiness_suspended',
    BLOCKED_INSPECTION: 'blocked_inspection',
    PARTICIPATION_SELECT: 'participation_select',
    PUBLICATION_SAFETY: 'publication_safety',
    MISSING_LIVE_COMPLETION: 'missing_live_completion',
    DEPLOY_BINDING_STALE: 'deploy_binding_stale'
};

function resolveSharedLwcExecutionBlockReason(state) {
    if (!requiresLwcMergePhase(state?.savedComparisonResults)) {
        return null;
    }
    if (state?.lwcGitMutationInFlight === true) {
        return LWC_ACTION_BLOCK_REASON.GIT_MUTATION;
    }
    if (isOrdinaryCommitPinDeploymentEligible(state)) {
        return null;
    }
    if (
        !isOrdinaryCommitPinDeploymentEligible(state) &&
        !isRestoredSourceDeploymentEligible(state)
    ) {
        const readiness = resolveEffectiveReadinessSuspension(state);
        if (readiness.apexSuspended || readiness.lwcSuspended) {
            return LWC_ACTION_BLOCK_REASON.READINESS_SUSPENDED;
        }
    }
    const supersededMarker = readApexDeploymentEvidenceSupersededMarker(
        state?.apexMergeManifest
    );
    if (
        (state?.apexPublicationReverted === true &&
            state?.apexManifestPersistenceUncertain === true) ||
        (supersededMarker &&
            state?.apexMergeManifest?.deploymentEvidenceSuperseded !== true)
    ) {
        return LWC_ACTION_BLOCK_REASON.PUBLICATION_SAFETY;
    }
    if (state?.lwcMergePhaseStatus === 'BLOCKED_INSPECTION') {
        return LWC_ACTION_BLOCK_REASON.BLOCKED_INSPECTION;
    }
    if (state?.stage4SubPhase === 'SELECT') {
        return LWC_ACTION_BLOCK_REASON.PARTICIPATION_SELECT;
    }
    if (isLwcMergeGateActiveState(state)) {
        return LWC_ACTION_BLOCK_REASON.MERGE_GATE_ACTIVE;
    }
    if (isLwcSafelySkippedForUnboundDeployment(state)) {
        return null;
    }
    if (hasLwcPublicationSafetyBlock(state)) {
        return LWC_ACTION_BLOCK_REASON.PUBLICATION_SAFETY;
    }
    if (
        requiresLwcPublicationBinding(state) &&
        !state?.lwcLiveCompletion
    ) {
        if (usesSimplifiedGitWorkspaceHandoff(state)) {
            return null;
        }
        return LWC_ACTION_BLOCK_REASON.MISSING_LIVE_COMPLETION;
    }
    return null;
}

/**
 * Source or initial deployment validation — publication evidence only, not Stage 5 binding.
 */
export function resolveLwcValidationActionBlockReason(state) {
    return resolveSharedLwcExecutionBlockReason(state);
}

export function isLwcSourceValidationBlocked(state) {
    return resolveLwcValidationActionBlockReason(state) !== null;
}

export function isLwcDeploymentValidationBlocked(state) {
    return resolveLwcValidationActionBlockReason(state) !== null;
}

/**
 * Deploy confirmation / initiation — requires current deployment validation binding.
 */
export function resolveLwcDeployActionBlockReason(state) {
    const shared = resolveSharedLwcExecutionBlockReason(state);
    if (shared) {
        return shared;
    }
    if (
        requiresLwcPublicationBinding(state) &&
        state?.lwcValidationBindingStaleForDeploy === true
    ) {
        return LWC_ACTION_BLOCK_REASON.DEPLOY_BINDING_STALE;
    }
    return null;
}

export function isLwcDeployExecutionBlocked(state) {
    return resolveLwcDeployActionBlockReason(state) !== null;
}

/** @deprecated alias — deploy execution semantics (includes binding staleness). */
export function isLwcDeploymentExecutionBlocked(state) {
    return isLwcDeployExecutionBlocked(state);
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
        ? resolveApexMergeStepDisplayStatus(state)
        : 'NOT_REQUIRED';
    const lwcStatus = lwcRequired
        ? resolveLwcMergeStepDisplayStatus(state)
        : 'NOT_REQUIRED';

    return { apexRequired, lwcRequired, apexStatus, lwcStatus };
}

export { validateLwcMergeCompleteEventDetail, assessPersistedLwcManifestHydration, PUBLISH_STATE, REVERT_STATE };