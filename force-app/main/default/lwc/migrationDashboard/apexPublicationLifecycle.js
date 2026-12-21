/**
 * Apex publication revert, hydration, and same-plan re-entry helpers.
 */

import {
    readPreparedShaFromApexManifest,
    readPreparedShaFromLwcEnvelope
} from './preparedSourceHandoff';
import {
    isCombinedSourceRecoveryGrantActive,
    readApexDeploymentEvidenceSupersededMarker
} from './combinedSourceRecovery';

export function isApexManifestDeploymentEvidenceSuperseded(manifest) {
    if (!manifest || typeof manifest !== 'object') {
        return false;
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

export function resolveHistoricalApexMergeSessionId(manifest, mergeSessionId) {
    const fromManifest =
        manifest?.historicalMergeSessionId || manifest?.mergeSessionId || null;
    const active = mergeSessionId || null;
    if (active && fromManifest && active !== fromManifest) {
        return fromManifest;
    }
    return fromManifest || active;
}

export function readAuditApexPublicationSha(manifest) {
    if (!manifest || typeof manifest !== 'object') {
        return null;
    }
    const candidates = [
        manifest.auditApexPublicationSha,
        manifest.historicalApexPublicationSha,
        manifest.gitPins?.apexPublicationSha,
        manifest.publishedCommitSha,
        manifest.publish?.publishedCommitSha,
        manifest.gitWorkspaceStatus?.publishedCommitSha
    ];
    for (const value of candidates) {
        const normalized = String(value || '').trim();
        if (/^[a-f0-9]{40}$/i.test(normalized)) {
            return normalized.toLowerCase();
        }
    }
    return null;
}

export function buildSupersededApexManifestPatch(manifest, options = {}) {
    const base = manifest && typeof manifest === 'object' ? { ...manifest } : {};
    const sessionId =
        options.mergeSessionId ||
        base.mergeSessionId ||
        base.historicalMergeSessionId ||
        null;
    const auditSha =
        readAuditApexPublicationSha(base) ||
        readPreparedShaFromApexManifest(base);

    const marker = {
        active: true,
        reason: 'APEX_PUBLICATION_REVERT',
        markedAt: new Date().toISOString(),
        historicalMergeSessionId: sessionId
    };
    return {
        ...base,
        deploymentEvidenceSuperseded: true,
        revertTerminal: options.revertTerminal === true ? true : base.revertTerminal === true,
        historicalMergeSessionId: sessionId,
        historicalApexPublicationSha: auditSha || base.historicalApexPublicationSha || null,
        preparedSourceCommitSha: null,
        publishedCommitSha: auditSha || base.publishedCommitSha || null,
        mergeSessionId: sessionId,
        deploymentEvidenceSupersededMarker: marker,
        combinedSourceRecovery: null
    };
}

export function applyApexManifestHydration(manifest, current = {}) {
    const marker = readApexDeploymentEvidenceSupersededMarker(manifest);
    const superseded =
        isApexManifestDeploymentEvidenceSuperseded(manifest) ||
        marker != null;
    const historicalSessionId = resolveHistoricalApexMergeSessionId(
        manifest,
        current.mergeSessionId
    );
    const auditSha = readAuditApexPublicationSha(manifest);

    const patch = {
        apexMergeManifest: manifest,
        mergePhaseStatus: 'COMPLETE',
        mergeSessionId: historicalSessionId,
        apexPublicationReverted: superseded,
        apexDeploymentReadinessSuspended: superseded,
        deploymentPlanPreparedSourceSha: null
    };

    if (!superseded) {
        const apexPrepared = readPreparedShaFromApexManifest(manifest);
        if (apexPrepared) {
            patch.deploymentPlanPreparedSourceSha = apexPrepared;
        }
        patch.apexPublicationReverted = false;
        const recovery = manifest?.combinedSourceRecovery;
        const recoveryState = {
            ...current,
            apexMergeManifest: manifest,
            mergeSessionId: current.mergeSessionId,
            combinedSourceRecoveryRecord: recovery
        };
        if (isCombinedSourceRecoveryGrantActive(recoveryState, recovery)) {
            patch.deploymentPlanPreparedSourceSha =
                recovery.verifiedDeploymentSourceCommitSha;
            patch.apexDeploymentReadinessSuspended = false;
            patch.lwcDeploymentReadinessSuspended = false;
            patch.combinedSourceRecoveryRecord = recovery;
        } else if (recovery?.status === 'VERIFIED') {
            patch.apexDeploymentReadinessSuspended = true;
            patch.lwcDeploymentReadinessSuspended = true;
            patch.combinedSourceRecoveryRecord = recovery;
        } else {
            patch.apexDeploymentReadinessSuspended = false;
            patch.lwcDeploymentReadinessSuspended = false;
        }
    }

    if (superseded) {
        patch.lwcDeploymentReadinessSuspended = true;
        if (
            current.lwcMergePhaseStatus === 'COMPLETE' &&
            current.lwcPersistedEnvelope
        ) {
            patch.lwcLiveCompletion = {
                ...decorateLwcHistoricalCompletion(
                    current.lwcPersistedEnvelope,
                    current.lwcLiveCompletion
                ),
                apexCascadeSupersededOnly: true
            };
        } else if (current.lwcLiveCompletion) {
            patch.lwcLiveCompletion = {
                ...current.lwcLiveCompletion,
                deploymentEvidenceSuperseded: true,
                historicalPublicationOnly: true,
                deployable: false,
                preparedSourceCommitSha: null,
                apexCascadeSupersededOnly: true
            };
        }
    }

    if (auditSha) {
        patch.auditApexPublicationSha = auditSha;
    }

    return patch;
}

export function supersedeLwcLiveCompletionEvidence(liveCompletion) {
    if (!liveCompletion || typeof liveCompletion !== 'object') {
        return null;
    }
    return {
        ...liveCompletion,
        deploymentEvidenceSuperseded: true,
        historicalPublicationOnly: true,
        deployable: false,
        preparedSourceCommitSha: null
    };
}

export function decorateLwcHistoricalCompletion(envelope, existingLive) {
    const historicalSha = readPreparedShaFromLwcEnvelope(envelope);
    const base =
        existingLive && typeof existingLive === 'object' ? { ...existingLive } : {};
    return {
        ...base,
        simplifiedGitWorkspaceHandoff:
            base.simplifiedGitWorkspaceHandoff === true ||
            envelope?.simplifiedGitWorkspaceHandoff === true,
        historicalPublicationOnly: true,
        deploymentEvidenceSuperseded: true,
        deployable: false,
        preparedSourceCommitSha: null,
        observedRemoteHeadSha:
            base.observedRemoteHeadSha || historicalSha || null,
        lwcMergeSessionId:
            base.lwcMergeSessionId || envelope?.lwcMergeSessionId || null,
        lwcManifestId: base.lwcManifestId || envelope?.lwcManifestId || null,
        publishState:
            base.publishState || envelope?.publicationEvidence?.publishState || null,
        salesforcePersistenceConfirmed: true
    };
}

export function isApexRecreationBlockedByRevertManifestPersistence(state) {
    if (state?.apexPublicationReverted !== true) {
        return false;
    }
    return (
        state?.apexRevertManifestPersistencePending === true ||
        state?.apexManifestPersistenceUncertain === true
    );
}

export function buildApexRevertManifestPersistenceKey({
    deploymentPlanId,
    comparisonId,
    mergeBindingVersion,
    historicalMergeSessionId
}) {
    return [
        String(deploymentPlanId || '').trim(),
        String(comparisonId || '').trim(),
        String(mergeBindingVersion ?? ''),
        String(historicalMergeSessionId || '').trim()
    ].join('|');
}

export function canExecuteApexRemergeTransition(state) {
    if (!state?.apexEligible) {
        return false;
    }
    if (state?.apexPublicationReverted !== true) {
        return false;
    }
    if (isApexRecreationBlockedByRevertManifestPersistence(state)) {
        return false;
    }
    if (state?.isAnyMergeGateActive === true) {
        return false;
    }
    if (state?.deployCompleted === true) {
        return false;
    }
    if (state?.lwcGitMutationInFlight === true) {
        return false;
    }
    const phase = state?.mergePhaseStatus;
    if (phase !== 'COMPLETE' && phase !== 'IN_PROGRESS') {
        return false;
    }
    return true;
}

export function canShowRemergeApexAction(state) {
    if (!canExecuteApexRemergeTransition(state)) {
        return false;
    }
    if (state?.mergePhaseStatus !== 'COMPLETE') {
        return false;
    }
    if (state?.apexMergeInspectionMode === true) {
        return false;
    }
    return true;
}

export function buildRemergeApexTransition(state) {
    const manifest = state?.apexMergeManifest || {};
    const historicalId = resolveHistoricalApexMergeSessionId(
        manifest,
        state?.mergeSessionId
    );
    return {
        mergePhaseStatus: 'IN_PROGRESS',
        mergeSessionId: null,
        apexMergeInspectionMode: false,
        stage4SubPhase: 'MERGE',
        showDeploymentReview: false,
        apexMergeManifest: {
            ...manifest,
            historicalMergeSessionId: historicalId,
            deploymentEvidenceSuperseded: true
        },
        apexPublicationReverted: true,
        apexDeploymentReadinessSuspended: true,
        lwcDeploymentReadinessSuspended: true,
        validationBindingVersion: null,
        deploymentPlanPreparedSourceSha: null
    };
}

/**
 * Surviving LWC publication left COMPLETE after Apex-only revert cascade
 * (not an independent LWC revert).
 */
export function hasSurvivingLwcPublicationAfterApexCascade(state) {
    if (state?.lwcMergePhaseStatus !== 'COMPLETE') {
        return false;
    }
    const live = state?.lwcLiveCompletion;
    if (!live || typeof live !== 'object') {
        return false;
    }
    if (live.restoredSourceLwcReverted === true) {
        return false;
    }
    if (live.apexCascadeSupersededOnly !== true) {
        return false;
    }
    return Boolean(String(live.lwcMergeSessionId || '').trim());
}

export function isApexRemergeBindingLifecycle(state) {
    const manifest = state?.apexMergeManifest;
    if (!manifest || manifest.deploymentEvidenceSuperseded !== true) {
        return false;
    }
    if (state?.mergePhaseStatus === 'IN_PROGRESS') {
        return true;
    }
    return state?.apexPublicationReverted === true;
}

export function shouldPreserveSurvivingLwcOnApexRemergeBinding(state) {
    return (
        hasSurvivingLwcPublicationAfterApexCascade(state) &&
        isApexRemergeBindingLifecycle(state)
    );
}

export function shouldPreserveLwcOnPostApexCompletion(
    lwcLiveCompletion,
    state = {}
) {
    return hasSurvivingLwcPublicationAfterApexCascade({
        ...state,
        lwcLiveCompletion:
            lwcLiveCompletion != null ? lwcLiveCompletion : state?.lwcLiveCompletion
    });
}