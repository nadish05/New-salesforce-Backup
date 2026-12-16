/**
 * Publication recovery gating — recovery UI and deploy blocks require evidence,
 * not merge eligibility or orphaned client flags alone.
 */

export function corroboratesLegacyPublicationRecoveryFlag(state) {
    if (!state) {
        return false;
    }
    if (state.lwcRecoverySessionId) {
        return true;
    }
    if (state.lwcPersistedEnvelope) {
        return true;
    }
    if (state.lwcMergePhaseStatus === 'BLOCKED_INSPECTION') {
        return true;
    }
    if (state.mergePhaseStatus === 'BLOCKED_INSPECTION') {
        return true;
    }
    const intent =
        state.durablePublicationIntent?.activeIntent ||
        state.durablePublicationIntent?.unresolvedByMergeKind?.LWC ||
        state.durablePublicationIntent?.unresolvedByMergeKind?.APEX;
    if (intent?.mergeSessionId) {
        return true;
    }
    if (state.lwcWorkspaceEvidence?.publicationUncertainMessage) {
        return true;
    }
    if (state.lwcPublicationUncertain === true) {
        return true;
    }
    return false;
}

export function shouldEnforcePublicationRecovery(state) {
    if (state?.publicationIntentHydrationLoadFailed === true) {
        return true;
    }
    if (state?.durablePublicationIntent?.hasUnresolvedIntent === true) {
        return true;
    }
    if (state?.lwcPublicationRecoveryRequired === true) {
        return corroboratesLegacyPublicationRecoveryFlag(state);
    }
    return false;
}

export function shouldShowPublicationRecoveryPanel(state) {
    return shouldEnforcePublicationRecovery(state);
}

export function clearOrphanedPublicationRecoveryFields(state) {
    if (
        state?.lwcPublicationRecoveryRequired === true &&
        !corroboratesLegacyPublicationRecoveryFlag(state) &&
        state?.durablePublicationIntent?.hasUnresolvedIntent !== true
    ) {
        return {
            lwcPublicationRecoveryRequired: false,
            lwcRecoverySessionId: null,
            publicationIntentRecoveryMessage: ''
        };
    }
    return null;
}

export function normalizePersistedPublicationRecovery(record) {
    if (!record || record.lwcPublicationRecoveryRequired !== true) {
        return record;
    }
    const participationSkipped =
        record.lwcMergePhaseStatus === 'SKIPPED' ||
        record.mergePhaseStatus === 'SKIPPED';
    if (
        participationSkipped &&
        !record.lwcRecoverySessionId &&
        record.lwcMergePhaseStatus !== 'BLOCKED_INSPECTION' &&
        record.mergePhaseStatus !== 'BLOCKED_INSPECTION'
    ) {
        return {
            ...record,
            lwcPublicationRecoveryRequired: false,
            lwcRecoveryReason: null
        };
    }
    return record;
}