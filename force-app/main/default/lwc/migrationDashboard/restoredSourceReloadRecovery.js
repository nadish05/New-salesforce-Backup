/**
 * Reload-time restored-source recovery using persisted manifests and session recovery reads.
 */

import { requiresApexMergePhase } from './apexMergeEligibility';
import { requiresLwcMergePhase } from './lwcMergeEligibility';
import {
    isApexManifestDeploymentEvidenceSuperseded,
    resolveHistoricalApexMergeSessionId
} from './apexPublicationLifecycle';
import { mergePhaseSkipped } from './preparedSourceHandoff';

export function buildRestoredSourceSessionRecoveryVerification() {
    return {
        requested: true,
        target: 'REVERT'
    };
}

export function readPersistedLwcPublicationRevertState(envelope) {
    if (!envelope || typeof envelope !== 'object') {
        return false;
    }
    const pub = envelope.publicationEvidence || envelope.publication || {};
    return String(pub.revertState || '').trim().toUpperCase() === 'REVERTED';
}

export function assessPersistedRestoredSourceRevertPlan(state) {
    const blockers = [];
    const apexParticipates =
        requiresApexMergePhase(state?.savedComparisonResults) &&
        !mergePhaseSkipped(state?.mergePhaseStatus);
    const lwcParticipates =
        requiresLwcMergePhase(state?.savedComparisonResults) &&
        !mergePhaseSkipped(state?.lwcMergePhaseStatus);

    const apexSuperseded = isApexManifestDeploymentEvidenceSuperseded(
        state?.apexMergeManifest
    );
    const apexReverted =
        apexParticipates &&
        (apexSuperseded === true || state?.apexPublicationReverted === true);

    const lwcEnvelopeReverted = readPersistedLwcPublicationRevertState(
        state?.lwcPersistedEnvelope
    );
    const live = state?.lwcLiveCompletion;
    const lwcLiveReverted =
        live?.restoredSourceLwcReverted === true ||
        (lwcEnvelopeReverted && live?.apexCascadeSupersededOnly !== true);
    const lwcReverted = lwcParticipates && (lwcEnvelopeReverted || lwcLiveReverted);

    if (!apexReverted && !lwcReverted) {
        return {
            eligibleForRecovery: false,
            blockers: ['no_persisted_revert_evidence'],
            salesforcePersistenceConfirmed: false
        };
    }

    if (
        apexReverted &&
        state?.apexRevertManifestPersistencePending === true
    ) {
        blockers.push('apex_revert_persist_pending');
    }
    if (apexReverted && state?.apexManifestPersistenceUncertain === true) {
        blockers.push('apex_revert_persist_uncertain');
    }
    if (state?.lwcGitMutationInFlight === true) {
        blockers.push('lwc_git_mutation_in_flight');
    }

    const apexPersistenceOk =
        !apexReverted ||
        (!state?.apexRevertManifestPersistencePending &&
            !state?.apexManifestPersistenceUncertain);
    const lwcPersistenceOk =
        !lwcReverted ||
        Boolean(
            state?.lwcPersistedEnvelope?.lwcMergeSessionId ||
                state?.lwcMergeSessionId ||
                live?.lwcMergeSessionId
        );
    const salesforcePersistenceConfirmed = apexPersistenceOk && lwcPersistenceOk;

    if (!salesforcePersistenceConfirmed) {
        blockers.push('salesforce_persistence_not_confirmed');
    }

    const apexMergeSessionId = apexReverted
        ? resolveHistoricalApexMergeSessionId(
              state?.apexMergeManifest,
              state?.mergeSessionId
          )
        : null;
    const lwcMergeSessionId = lwcReverted
        ? state?.lwcPersistedEnvelope?.lwcMergeSessionId ||
          state?.lwcMergeSessionId ||
          live?.lwcMergeSessionId ||
          null
        : null;

    let recoveryTarget = null;
    if (apexReverted && apexMergeSessionId) {
        recoveryTarget = 'APEX';
    } else if (lwcReverted && lwcMergeSessionId) {
        recoveryTarget = 'LWC';
    } else {
        blockers.push('missing_recovery_session_identity');
    }

    return {
        eligibleForRecovery:
            blockers.length === 0 &&
            recoveryTarget != null &&
            salesforcePersistenceConfirmed === true,
        recoveryTarget,
        apexReverted,
        lwcReverted,
        apexParticipates,
        lwcParticipates,
        apexMergeSessionId,
        lwcMergeSessionId,
        salesforcePersistenceConfirmed,
        blockers
    };
}

export function buildReloadParticipationMarkerPatch(state, assessment) {
    if (!assessment?.eligibleForRecovery) {
        return {};
    }
    const live = state?.lwcLiveCompletion;
    if (assessment.lwcReverted) {
        return {
            lwcLiveCompletion: {
                ...(live && typeof live === 'object' ? live : {}),
                lwcMergeSessionId:
                    assessment.lwcMergeSessionId || live?.lwcMergeSessionId || null,
                lwcManifestId:
                    live?.lwcManifestId ||
                    state?.lwcPersistedEnvelope?.lwcManifestId ||
                    state?.lwcManifestId ||
                    null,
                restoredSourceLwcReverted: true,
                deploymentEvidenceSuperseded: true,
                historicalPublicationOnly: true,
                deployable: false,
                preparedSourceCommitSha: null
            }
        };
    }
    if (assessment.apexReverted && assessment.lwcParticipates && live) {
        return {
            lwcLiveCompletion: {
                ...live,
                apexCascadeSupersededOnly: true,
                deploymentEvidenceSuperseded: true,
                historicalPublicationOnly: true,
                deployable: false,
                preparedSourceCommitSha: null
            }
        };
    }
    return {};
}