/**
 * Stage 4 hydration precedence after plan snapshots (B4).
 */

import { MERGE_PHASE_STATUS, STAGE4_SUBPHASE, resolveInitialStage4AfterPlanCreate } from './mergeParticipationModel';
import {
    isPersistedParticipationScopeValid,
    normalizePersistedPublicationRecovery
} from './mergeParticipationPersistence';
import { corroboratesLegacyPublicationRecoveryFlag } from './publicationRecoveryModel';

export function resolveStage4HydrationPrecedence({
    apexEligible,
    lwcEligible,
    hasApexManifest,
    hasLwcPersistedEnvelope,
    lwcHydration,
    persistedParticipation,
    comparisonId,
    deploymentPlanId,
    mergeScopeKey,
    lwcMergeScopeKey,
    lwcPublicationRecoveryRequired,
    lwcRecoverySessionId,
    durablePublicationIntent
}) {
    if (durablePublicationIntent?.hasUnresolvedIntent === true) {
        return {
            source: 'durable_publication_intent',
            mergePhaseStatus: hasApexManifest
                ? MERGE_PHASE_STATUS.COMPLETE
                : MERGE_PHASE_STATUS.NOT_REQUIRED,
            lwcMergePhaseStatus: MERGE_PHASE_STATUS.BLOCKED_INSPECTION,
            stage4SubPhase: STAGE4_SUBPHASE.MERGE,
            showDeploymentReview: false,
            applyPersistedParticipation: false,
            allowInitialSelect: false,
            blockParticipationOverride: true
        };
    }

    if (hasLwcPersistedEnvelope) {
        return {
            source: 'lwc_persisted_publication',
            applyPersistedParticipation: false,
            allowInitialSelect: false
        };
    }

    if (
        lwcHydration?.suppressAutoSessionCreate === true &&
        (lwcHydration?.historicalPublished === true ||
            lwcHydration?.reasons?.includes('publish_outcome_unknown'))
    ) {
        return {
            source: 'lwc_hydration_inspection',
            allowInitialSelect: false,
            applyPersistedParticipation: false
        };
    }

    const participationRecord = normalizePersistedPublicationRecovery(
        persistedParticipation
    );

    const participationValid = isPersistedParticipationScopeValid(
        participationRecord,
        {
            comparisonId,
            deploymentPlanId,
            mergeScopeKey,
            lwcMergeScopeKey
        }
    );

    if (participationValid) {
        if (
            participationRecord?.lwcPublicationRecoveryRequired === true &&
            corroboratesLegacyPublicationRecoveryFlag({
                lwcPublicationRecoveryRequired: true,
                lwcRecoverySessionId: participationRecord.lwcRecoverySessionId,
                lwcMergePhaseStatus: participationRecord.lwcMergePhaseStatus,
                mergePhaseStatus: participationRecord.mergePhaseStatus
            })
        ) {
            return {
                source: 'persisted_recovery_flag',
                mergePhaseStatus:
                    participationRecord.mergePhaseStatus ||
                    MERGE_PHASE_STATUS.NOT_REQUIRED,
                lwcMergePhaseStatus: MERGE_PHASE_STATUS.BLOCKED_INSPECTION,
                stage4SubPhase: STAGE4_SUBPHASE.MERGE,
                showDeploymentReview: false,
                lwcPublicationRecoveryRequired: true,
                applyPersistedParticipation: true,
                allowInitialSelect: false
            };
        }

        return {
            source: 'persisted_participation',
            mergePhaseStatus: participationRecord.mergePhaseStatus,
            lwcMergePhaseStatus: participationRecord.lwcMergePhaseStatus,
            stage4SubPhase:
                participationRecord.mergePhaseStatus ===
                    MERGE_PHASE_STATUS.IN_PROGRESS ||
                participationRecord.lwcMergePhaseStatus ===
                    MERGE_PHASE_STATUS.IN_PROGRESS ||
                participationRecord.lwcMergePhaseStatus ===
                    MERGE_PHASE_STATUS.PENDING_APEX
                    ? STAGE4_SUBPHASE.MERGE
                    : STAGE4_SUBPHASE.REVIEW,
            showDeploymentReview:
                participationRecord.mergePhaseStatus !==
                    MERGE_PHASE_STATUS.IN_PROGRESS &&
                participationRecord.lwcMergePhaseStatus !==
                    MERGE_PHASE_STATUS.IN_PROGRESS &&
                participationRecord.lwcMergePhaseStatus !==
                    MERGE_PHASE_STATUS.PENDING_APEX,
            applyPersistedParticipation: true,
            allowInitialSelect: false
        };
    }

    const inMemoryRecoveryCorroborated = corroboratesLegacyPublicationRecoveryFlag({
        lwcPublicationRecoveryRequired,
        durablePublicationIntent,
        lwcRecoverySessionId
    });

    if (lwcPublicationRecoveryRequired === true && inMemoryRecoveryCorroborated) {
        return {
            source: 'publication_recovery',
            mergePhaseStatus: hasApexManifest
                ? MERGE_PHASE_STATUS.COMPLETE
                : MERGE_PHASE_STATUS.NOT_REQUIRED,
            lwcMergePhaseStatus: MERGE_PHASE_STATUS.BLOCKED_INSPECTION,
            stage4SubPhase: STAGE4_SUBPHASE.MERGE,
            showDeploymentReview: false,
            applyPersistedParticipation: false,
            allowInitialSelect: false
        };
    }

    if (hasApexManifest) {
        return {
            source: 'apex_manifest',
            mergePhaseStatus: MERGE_PHASE_STATUS.COMPLETE,
            applyPersistedParticipation: false,
            allowInitialSelect: false
        };
    }

    const initial = resolveInitialStage4AfterPlanCreate({
        apexEligible,
        lwcEligible
    });
    return {
        source: 'initial_untouched',
        ...initial,
        applyPersistedParticipation: false,
        allowInitialSelect: true
    };
}