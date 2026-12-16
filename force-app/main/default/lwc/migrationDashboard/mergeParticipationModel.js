/**
 * Stage 4 merge participation — eligibility vs user choice (B2).
 * Does not alter requiresApexMergePhase / requiresLwcMergePhase semantics.
 */

export const STAGE4_SUBPHASE = {
    SELECT: 'SELECT',
    MERGE: 'MERGE',
    REVIEW: 'REVIEW'
};

export const MERGE_PHASE_STATUS = {
    NOT_REQUIRED: 'NOT_REQUIRED',
    SKIPPED: 'SKIPPED',
    IN_PROGRESS: 'IN_PROGRESS',
    PENDING_APEX: 'PENDING_APEX',
    COMPLETE: 'COMPLETE',
    BLOCKED_INSPECTION: 'BLOCKED_INSPECTION'
};

/**
 * Initial dashboard state after a brand-new plan is created.
 */
export function resolveInitialStage4AfterPlanCreate({
    apexEligible,
    lwcEligible
}) {
    if (!apexEligible && !lwcEligible) {
        return {
            stage4SubPhase: STAGE4_SUBPHASE.REVIEW,
            mergePhaseStatus: MERGE_PHASE_STATUS.NOT_REQUIRED,
            lwcMergePhaseStatus: MERGE_PHASE_STATUS.NOT_REQUIRED,
            showDeploymentReview: true
        };
    }

    return {
        stage4SubPhase: STAGE4_SUBPHASE.SELECT,
        mergePhaseStatus: MERGE_PHASE_STATUS.NOT_REQUIRED,
        lwcMergePhaseStatus: MERGE_PHASE_STATUS.NOT_REQUIRED,
        showDeploymentReview: false
    };
}

/**
 * Validates checkbox choices against current eligibility.
 */
export function normalizeParticipationSelection({
    apexEligible,
    lwcEligible,
    apexSelected,
    lwcSelected
}) {
    return {
        apexSelected: apexEligible === true && apexSelected === true,
        lwcSelected: lwcEligible === true && lwcSelected === true
    };
}

/**
 * Applies confirmed participation to phase status fields.
 */
export function resolveParticipationConfirmation({
    apexEligible,
    lwcEligible,
    apexSelected,
    lwcSelected
}) {
    const selection = normalizeParticipationSelection({
        apexEligible,
        lwcEligible,
        apexSelected,
        lwcSelected
    });

    if (!apexEligible && !lwcEligible) {
        return {
            stage4SubPhase: STAGE4_SUBPHASE.REVIEW,
            mergePhaseStatus: MERGE_PHASE_STATUS.NOT_REQUIRED,
            lwcMergePhaseStatus: MERGE_PHASE_STATUS.NOT_REQUIRED,
            suppressLwcAutoSessionCreate: true
        };
    }

    const apexStatus = !apexEligible
        ? MERGE_PHASE_STATUS.NOT_REQUIRED
        : selection.apexSelected
          ? MERGE_PHASE_STATUS.IN_PROGRESS
          : MERGE_PHASE_STATUS.SKIPPED;

    let lwcStatus = MERGE_PHASE_STATUS.NOT_REQUIRED;
    if (lwcEligible) {
        if (selection.apexSelected && selection.lwcSelected) {
            lwcStatus = MERGE_PHASE_STATUS.PENDING_APEX;
        } else if (selection.lwcSelected) {
            lwcStatus = MERGE_PHASE_STATUS.IN_PROGRESS;
        } else {
            lwcStatus = MERGE_PHASE_STATUS.SKIPPED;
        }
    }

    const startsMerge =
        selection.apexSelected === true || selection.lwcSelected === true;
    const subphase = startsMerge
        ? STAGE4_SUBPHASE.MERGE
        : STAGE4_SUBPHASE.REVIEW;

    return {
        stage4SubPhase: subphase,
        mergePhaseStatus: apexStatus,
        lwcMergePhaseStatus: lwcStatus,
        suppressLwcAutoSessionCreate:
            lwcStatus !== MERGE_PHASE_STATUS.IN_PROGRESS
    };
}

export function buildParticipationDecisionScopeKey(comparisonId, deploymentPlanId) {
    return `${comparisonId || ''}::${deploymentPlanId || ''}`;
}

export function isParticipationDecisionScopeStale(
    decisionScopeKey,
    comparisonId,
    deploymentPlanId
) {
    return (
        decisionScopeKey !==
        buildParticipationDecisionScopeKey(comparisonId, deploymentPlanId)
    );
}

export function shouldShowStage4ParticipationPanel(state) {
    if (state?.isStage4Workspace !== true) {
        return false;
    }
    if (state?.stage4SubPhase !== STAGE4_SUBPHASE.SELECT) {
        return false;
    }
    if (
        state?.lwcMergePhaseStatus === MERGE_PHASE_STATUS.BLOCKED_INSPECTION ||
        state?.mergePhaseStatus === MERGE_PHASE_STATUS.BLOCKED_INSPECTION
    ) {
        return false;
    }
    return state?.apexEligible === true || state?.lwcEligible === true;
}

export function isStage4ParticipationUnresolved(state) {
    return shouldShowStage4ParticipationPanel(state);
}

export function shouldMountApexMergeWorkspace(state) {
    if (state?.isStage4Workspace !== true) {
        return false;
    }
    if (state?.stage4SubPhase !== STAGE4_SUBPHASE.MERGE) {
        return false;
    }
    if (state?.apexEligible !== true) {
        return false;
    }
    if (state?.apexMergeInspectionMode === true) {
        return Boolean(
            state?.mergeSessionId || state?.apexMergeManifest?.mergeSessionId
        );
    }
    return state?.mergePhaseStatus === MERGE_PHASE_STATUS.IN_PROGRESS;
}

export function shouldMountLwcMergeWorkspace(state) {
    if (!state?.isStage4Workspace || state?.stage4SubPhase !== STAGE4_SUBPHASE.MERGE) {
        return false;
    }
    if (state?.lwcEligible !== true) {
        return false;
    }
    if (state?.lwcMergePhaseStatus === MERGE_PHASE_STATUS.PENDING_APEX) {
        return false;
    }
    if (state?.lwcMergeInspectionMode === true) {
        return Boolean(state?.lwcLiveCompletion?.lwcMergeSessionId);
    }
    if (state?.lwcGitMutationInFlight === true) {
        return true;
    }
    return state?.lwcMergePhaseStatus === MERGE_PHASE_STATUS.IN_PROGRESS;
}

export function resolvePrimaryParticipationActionLabel({
    apexEligible,
    lwcEligible,
    apexSelected,
    lwcSelected
}) {
    const { apexSelected: a, lwcSelected: l } = normalizeParticipationSelection({
        apexEligible,
        lwcEligible,
        apexSelected,
        lwcSelected
    });

    if (!a && !l) {
        return 'Continue to Deployment Review';
    }
    if (a && !l) {
        return 'Start Apex Merge';
    }
    if (!a && l) {
        return 'Start LWC Merge';
    }
    return 'Start selected merges';
}

export function resolvePostApexMergeRouting({
    lwcMergePhaseStatus,
    lwcEligible
}) {
    if (
        lwcEligible === true &&
        lwcMergePhaseStatus === MERGE_PHASE_STATUS.PENDING_APEX
    ) {
        return {
            stage4SubPhase: STAGE4_SUBPHASE.MERGE,
            lwcMergePhaseStatus: MERGE_PHASE_STATUS.IN_PROGRESS,
            showDeploymentReview: false
        };
    }

    return {
        stage4SubPhase: STAGE4_SUBPHASE.REVIEW,
        showDeploymentReview: true
    };
}

export function formatParticipationSummaryLine({
    apexEligible,
    lwcEligible,
    mergePhaseStatus,
    lwcMergePhaseStatus,
    stage4SubPhase
}) {
    if (stage4SubPhase === STAGE4_SUBPHASE.SELECT) {
        return 'Choose whether to run Apex or LWC merge before deployment review.';
    }

    const parts = [];
    if (apexEligible) {
        parts.push(`Apex merge: ${mergePhaseStatus || MERGE_PHASE_STATUS.NOT_REQUIRED}`);
    }
    if (lwcEligible) {
        parts.push(`LWC merge: ${lwcMergePhaseStatus || MERGE_PHASE_STATUS.NOT_REQUIRED}`);
    }
    if (!parts.length) {
        return 'No merge required for this deployment plan.';
    }
    return parts.join(' · ');
}