/**
 * Stage 4 participation persistence via optional Latest_Review_JSON sidecar (B4).
 * Does not alter review contract fields used by deployment review mapping.
 */

import { buildParticipationDecisionScopeKey } from './mergeParticipationModel';
import { normalizePersistedPublicationRecovery } from './publicationRecoveryModel';

export const PARTICIPATION_PERSISTENCE_VERSION = 1;
export const PARTICIPATION_REVIEW_SIDECAR_KEY = '_stage4MergeParticipation';

export function normalizeActiveMergeSessionId(value) {
    const normalized = String(value || '').trim();
    return normalized || null;
}

export function shouldPersistActiveApexMergeSessionId(mergePhaseStatus) {
    return mergePhaseStatus === 'IN_PROGRESS';
}

export function shouldPersistActiveLwcMergeSessionId(
    lwcMergePhaseStatus,
    lwcPublicationRecoveryRequired
) {
    if (lwcPublicationRecoveryRequired === true) {
        return false;
    }
    return lwcMergePhaseStatus === 'IN_PROGRESS';
}

export function buildPersistedParticipationRecord({
    comparisonId,
    deploymentPlanId,
    mergeScopeKey,
    lwcMergeScopeKey,
    mergePhaseStatus,
    lwcMergePhaseStatus,
    lwcPublicationRecoveryRequired,
    lwcRecoverySessionId,
    lwcRecoveryReason,
    activeApexMergeSessionId = null,
    activeLwcMergeSessionId = null
}) {
    const activeApex = shouldPersistActiveApexMergeSessionId(mergePhaseStatus)
        ? normalizeActiveMergeSessionId(activeApexMergeSessionId)
        : null;
    const activeLwc = shouldPersistActiveLwcMergeSessionId(
        lwcMergePhaseStatus,
        lwcPublicationRecoveryRequired
    )
        ? normalizeActiveMergeSessionId(activeLwcMergeSessionId)
        : null;
    return {
        version: PARTICIPATION_PERSISTENCE_VERSION,
        scopeKey: buildParticipationDecisionScopeKey(
            comparisonId,
            deploymentPlanId
        ),
        mergeScopeKey: mergeScopeKey || '',
        lwcMergeScopeKey: lwcMergeScopeKey || '',
        mergePhaseStatus,
        lwcMergePhaseStatus,
        capturedAt: new Date().toISOString(),
        lwcPublicationRecoveryRequired:
            normalizePersistedPublicationRecovery({
                mergePhaseStatus,
                lwcMergePhaseStatus,
                lwcPublicationRecoveryRequired,
                lwcRecoverySessionId
            })?.lwcPublicationRecoveryRequired === true,
        lwcRecoverySessionId: lwcRecoverySessionId || null,
        lwcRecoveryReason: lwcRecoveryReason || null,
        activeApexMergeSessionId: activeApex,
        activeLwcMergeSessionId: activeLwc
    };
}

/**
 * Restores in-progress active session identity only (not manifest or recovery ids).
 */
export function resolveHydratedActiveMergeSessionIdentity(
    participationRecord,
    {
        comparisonId,
        deploymentPlanId,
        mergeScopeKey,
        lwcMergeScopeKey,
        mergePhaseStatus,
        lwcMergePhaseStatus,
        apexMergeInspectionMode,
        lwcMergeInspectionMode,
        lwcPublicationRecoveryRequired
    }
) {
    const cleared = {
        activeApexMergeSessionId: null,
        activeLwcMergeSessionId: null
    };
    if (
        !isPersistedParticipationScopeValid(participationRecord, {
            comparisonId,
            deploymentPlanId,
            mergeScopeKey,
            lwcMergeScopeKey
        })
    ) {
        return cleared;
    }
    if (apexMergeInspectionMode === true || lwcMergeInspectionMode === true) {
        return cleared;
    }
    if (lwcPublicationRecoveryRequired === true) {
        return {
            ...cleared,
            activeLwcMergeSessionId: null
        };
    }

    const activeApex =
        shouldPersistActiveApexMergeSessionId(mergePhaseStatus) &&
        mergePhaseStatus === participationRecord.mergePhaseStatus
            ? normalizeActiveMergeSessionId(
                  participationRecord.activeApexMergeSessionId
              )
            : null;
    const activeLwc =
        shouldPersistActiveLwcMergeSessionId(
            lwcMergePhaseStatus,
            lwcPublicationRecoveryRequired
        ) && lwcMergePhaseStatus === participationRecord.lwcMergePhaseStatus
            ? normalizeActiveMergeSessionId(
                  participationRecord.activeLwcMergeSessionId
              )
            : null;

    return {
        activeApexMergeSessionId: activeApex,
        activeLwcMergeSessionId: activeLwc
    };
}

export function parseParticipationFromReviewJson(reviewJson) {
    if (!reviewJson) {
        return null;
    }
    try {
        const data =
            typeof reviewJson === 'string' ? JSON.parse(reviewJson) : reviewJson;
        const record = data?.[PARTICIPATION_REVIEW_SIDECAR_KEY];
        if (!record || typeof record !== 'object') {
            return null;
        }
        if (record.version !== PARTICIPATION_PERSISTENCE_VERSION) {
            return null;
        }
        return normalizePersistedPublicationRecovery(record);
    } catch {
        return null;
    }
}

export { normalizePersistedPublicationRecovery };

export function mergeParticipationIntoReviewPayload(reviewData, participationRecord) {
    const base =
        reviewData && typeof reviewData === 'object'
            ? { ...reviewData }
            : { deploymentReview: [] };
    if (!Array.isArray(base.deploymentReview)) {
        base.deploymentReview = [];
    }
    return {
        ...base,
        [PARTICIPATION_REVIEW_SIDECAR_KEY]: participationRecord
    };
}

export function isPersistedParticipationScopeValid(
    record,
    { comparisonId, deploymentPlanId, mergeScopeKey, lwcMergeScopeKey }
) {
    if (!record) {
        return false;
    }
    const expectedScope = buildParticipationDecisionScopeKey(
        comparisonId,
        deploymentPlanId
    );
    if (record.scopeKey !== expectedScope) {
        return false;
    }
    if (record.mergeScopeKey && mergeScopeKey && record.mergeScopeKey !== mergeScopeKey) {
        return false;
    }
    if (
        record.lwcMergeScopeKey &&
        lwcMergeScopeKey &&
        record.lwcMergeScopeKey !== lwcMergeScopeKey
    ) {
        return false;
    }
    return true;
}