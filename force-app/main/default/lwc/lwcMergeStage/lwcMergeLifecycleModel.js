/**
 * Lifecycle, publication, and inspection presentation for lwcMergeStage (UI only).
 */

import { PUBLISH_STATE, REVERT_STATE } from 'c/lwcMergePublicationModel';

export const INSPECTION_CONTENT_SCOPE = {
    ACTIVE: 'ACTIVE',
    HISTORICAL: 'HISTORICAL'
};

const HISTORICAL_SNAPSHOT_MESSAGE =
    'Original merge snapshot — this content reflects the versions used during the merge, not necessarily the current Git branches.';

export function humanSessionStatusLabel(sessionStatus, options = {}) {
    const status = String(sessionStatus || '').toUpperCase();
    const sealed = options.sealed === true;
    const readyToPublish =
        options.readyToPublish === true && options.publishBlocked !== true;

    switch (status) {
        case 'CREATED':
            return 'Session created';
        case 'RESOLVING':
            return 'Reviewing changes';
        case 'READY_TO_SEAL':
            return 'Ready to finalize';
        case 'SEALED':
            if (options.reverted === true) {
                return 'Finalized (publication reverted)';
            }
            if (options.mergeCompleted === true) {
                return 'Completed';
            }
            if (readyToPublish) {
                return 'Ready to publish';
            }
            if (options.publishBlocked === true) {
                return 'Finalized — publication blocked';
            }
            return 'Finalized — review publication options';
        case 'EXPIRED':
            return 'Session expired';
        default:
            return sessionStatus || 'Unknown';
    }
}

export function humanChangeClassificationLabel(classification) {
    switch (classification) {
        case 'BOTH_ADDED_DIFFERENTLY':
            return 'Different versions in both branches';
        case 'SOURCE_ONLY':
            return 'Only on source branch';
        case 'DESTINATION_ONLY':
            return 'Only on destination branch';
        case 'UNCHANGED':
            return 'No differences';
        case 'DELETED_IN_SOURCE':
            return 'Removed on source branch';
        case 'DELETED_IN_DESTINATION':
            return 'Removed on destination branch';
        case 'ADDED_ON_BOTH_IDENTICAL':
            return 'Same addition on both branches';
        default:
            return classification
                ? String(classification).replace(/_/g, ' ').toLowerCase()
                : '';
    }
}

export function humanPublishStateLabel(publishState, options = {}) {
    const state = publishState || PUBLISH_STATE.NOT_PUBLISHED;
    if (options.reverted === true) {
        return 'Git publication reverted';
    }
    switch (state) {
        case PUBLISH_STATE.NOT_PUBLISHED:
            return 'Not published to Git';
        case PUBLISH_STATE.PUBLISHING:
            return 'Publishing to Git…';
        case PUBLISH_STATE.PUBLISHED:
            return 'Published to Git';
        case PUBLISH_STATE.NO_CHANGES:
            return 'No Git changes required';
        case PUBLISH_STATE.PUBLISH_FAILED:
            return 'Git publication failed';
        case PUBLISH_STATE.PUBLISH_OUTCOME_UNKNOWN:
            return 'Publication outcome needs verification';
        default:
            return state;
    }
}

export function humanRevertStateLabel(revertState) {
    switch (revertState) {
        case REVERT_STATE.NOT_REVERTED:
            return 'Not reverted';
        case REVERT_STATE.REVERTING:
            return 'Reverting Git publication…';
        case REVERT_STATE.REVERTED:
            return 'Git publication reverted';
        case REVERT_STATE.REVERT_FAILED:
            return 'Git revert failed';
        case REVERT_STATE.REVERT_OUTCOME_UNKNOWN:
            return 'Revert outcome needs verification';
        default:
            return revertState || '';
    }
}

export function isHistoricalInspectionScope(inspectionScope) {
    return inspectionScope === INSPECTION_CONTENT_SCOPE.HISTORICAL;
}

export function historicalInspectionScopeMessage(inspectionScope) {
    if (!isHistoricalInspectionScope(inspectionScope)) {
        return null;
    }
    return HISTORICAL_SNAPSHOT_MESSAGE;
}

export function buildGitSucceededPersistenceFailedLine(persistError) {
    const base =
        'The Git publication succeeded, but the merge record could not be saved in Salesforce.';
    if (!persistError) {
        return base;
    }
    return `${base} ${persistError}`;
}

export function buildUncertainGitOperationLine(operationKind) {
    if (operationKind === 'revert') {
        return 'The Git revert could not be confirmed. Deployment remains blocked until the outcome is verified.';
    }
    return 'The Git operation could not be confirmed. Deployment remains blocked until the outcome is verified.';
}

export function buildStaleGitPinUserLine(serverMessage) {
    const prefix =
        'Branch changes were detected after this merge session was created.';
    if (serverMessage) {
        return `${prefix} ${serverMessage}`;
    }
    return `${prefix} Recreate the session after reviewing branch state.`;
}

export function buildMergeCompletionBullets({
    publishState,
    sourceBranch,
    bundleCount,
    changedPathCount
}) {
    const bullets = ['Merge completed successfully.', 'Merge record saved in Salesforce.'];
    if (publishState === PUBLISH_STATE.NO_CHANGES) {
        bullets.splice(1, 0, 'No Git changes were required for this merge.');
    } else {
        bullets.splice(
            1,
            0,
            `Git publication completed on source branch ${sourceBranch || '—'}.`
        );
    }
    if (bundleCount != null) {
        bullets.push(`${bundleCount} bundle(s) included in this merge.`);
    }
    if (changedPathCount != null) {
        bullets.push(`${changedPathCount} changed path(s) in the sealed manifest.`);
    }
    bullets.push(
        'Deployment review and validation are separate steps after publication.'
    );
    return bullets;
}

export function buildRevertedCompletionLines() {
    return [
        'Git publication reverted on the source branch.',
        'This session no longer represents a completed merge for deployment.',
        'Start a new merge session before continuing with deployment when required.'
    ];
}

/**
 * Derives compact lifecycle UI from existing authoritative stage signals (no new eligibility).
 */
export function buildLifecyclePresentation(input) {
    const {
        isCreatingSession,
        inspectionMode,
        inspectionSessionBlocked,
        sessionExpired,
        hasSession,
        hasPreview,
        isPublishing,
        isReverting,
        isPersisting,
        isSealing,
        reverted,
        publicationUncertainMessage,
        uncertainIsRevert,
        showMergeCompleted,
        publishState,
        persistState,
        persistError,
        showPublishPersistenceRetry,
        readyToSeal,
        sealed,
        publishBlockedMessage,
        publishActionEligible,
        unresolvedConflicts,
        pendingApprovals,
        hasReadinessBlockers,
        workspacePrimaryActionLabel,
        sourceBranch,
        bundleCount,
        changedPathCount,
        noChangesPublish
    } = input;

    const nextAction = workspacePrimaryActionLabel || null;
    let tone = 'neutral';
    let title = 'LWC bundle merge';
    let detail = '';
    let showCompletionPanel = false;
    let completionBullets = [];
    let showCompactAlerts = true;
    let hideFooterDiagnostics = false;
    let showRevertedPanel = false;
    let revertedLines = [];

    if (isCreatingSession) {
        title = 'Creating merge session';
        detail = 'Setting up a workspace for your selected bundles.';
        tone = 'info';
    } else if (inspectionSessionBlocked) {
        title = 'Historical session unavailable';
        detail =
            'The completed merge session could not be loaded. Git revert and inspection remain blocked until authoritative session data is available.';
        tone = 'error';
    } else if (sessionExpired) {
        title = 'Session expired or unavailable';
        detail =
            'Recreate the session to continue. A replacement session will not be created automatically while viewing historical evidence.';
        tone = 'warning';
    } else if (publicationUncertainMessage) {
        title = uncertainIsRevert
            ? 'Revert outcome uncertain'
            : 'Publication outcome uncertain';
        detail =
            publicationUncertainMessage || buildUncertainGitOperationLine();
        tone = 'warning';
    } else if (isReverting) {
        title = 'Revert in progress';
        detail = 'Reverting the Git publication on the source branch.';
        tone = 'info';
    } else if (isPublishing) {
        title = 'Publication in progress';
        detail = 'Publishing the finalized merge result to the source Git branch.';
        tone = 'info';
    } else if (
        isPersisting ||
        (persistState === 'pending' && !showMergeCompleted)
    ) {
        title = 'Saving merge record';
        detail =
            'Git publication step finished. Saving the authoritative manifest to the Salesforce deployment plan.';
        tone = 'info';
    } else if (reverted) {
        title = 'Git publication reverted';
        detail =
            'The merge publication was undone on the source branch. Salesforce deployment is not rolled back by this action.';
        tone = 'warning';
        showRevertedPanel = true;
        revertedLines = buildRevertedCompletionLines();
        hideFooterDiagnostics = true;
    } else if (persistState === 'failure' && showPublishPersistenceRetry) {
        title = 'Salesforce save failed';
        detail = buildGitSucceededPersistenceFailedLine(persistError);
        tone = 'error';
    } else if (inspectionMode === true && hasPreview) {
        title = 'Viewing completed merge';
        detail =
            'Read-only inspection of publication evidence and file snapshots. Resolve and publish actions are not available in this view.';
        tone = 'info';
        hideFooterDiagnostics = true;
    } else if (showMergeCompleted) {
        title = 'Successfully published to Git';
        detail = noChangesPublish
            ? `No Git changes were required on source branch ${sourceBranch || '—'}. Review merged files, revert, or continue to Deployment Review.`
            : `Source branch ${sourceBranch || '—'} was updated and the deployment plan manifest was saved. Review merged files, revert, or continue to Deployment Review.`;
        tone = 'success';
        showCompletionPanel = true;
        completionBullets = [];
        hideFooterDiagnostics = true;
    } else if (!hasSession) {
        title = 'Preparing workspace';
        detail = 'Waiting for merge session creation.';
        tone = 'neutral';
    } else if (!hasPreview) {
        title = 'Ready to generate preview';
        detail = 'Generate a bundle preview to review changes from source and destination branches.';
        tone = 'info';
    } else if ((unresolvedConflicts || 0) > 0 || hasReadinessBlockers) {
        title = 'Decisions required';
        const parts = [];
        if ((unresolvedConflicts || 0) > 0) {
            parts.push(
                `${unresolvedConflicts} file conflict(s) or method merge item(s) need attention.`
            );
        }
        if ((pendingApprovals || 0) > 0) {
            parts.push(`${pendingApprovals} approval(s) still required.`);
        }
        detail =
            parts.join(' ') ||
            'Resolve conflicts and approvals before finalizing the merge.';
        tone = 'warning';
    } else if (readyToSeal && !sealed) {
        title = 'Ready to finalize';
        detail =
            'All required decisions are complete. Finalize the merge to lock the manifest for publication.';
        tone = 'success';
    } else if (sealed && publishBlockedMessage) {
        title = 'Publication blocked';
        detail = publishBlockedMessage;
        tone = 'error';
    } else if (sealed && publishActionEligible) {
        title = 'Ready to publish';
        detail = `Finalize step complete. Publish the merged result to Git source branch ${sourceBranch || '—'} when you are ready.`;
        tone = 'success';
    } else if (sealed) {
        title = 'Finalized — review publication';
        detail =
            'The merge manifest is sealed. Review publication eligibility and recovery options below.';
        tone = 'neutral';
    } else {
        title = 'Reviewing changes';
        detail = 'Continue reviewing bundle files and resolve remaining items.';
        tone = 'neutral';
    }

    if (nextAction && !showCompletionPanel && !showRevertedPanel) {
        detail = detail ? `${detail} Next: ${nextAction}.` : `Next: ${nextAction}.`;
    }

    return {
        title,
        detail,
        tone,
        showCompletionPanel,
        completionBullets,
        showCompactAlerts,
        hideFooterDiagnostics,
        showRevertedPanel,
        revertedLines
    };
}

export function buildTechnicalDetailLines(input) {
    const lines = [];
    const push = (label, value) => {
        if (value != null && value !== '') {
            lines.push({ id: label, text: `${label}: ${value}` });
        }
    };

    push('Session ID', input.sessionId);
    push('Revision', input.revision);
    push(
        'Session status',
        input.sessionStatus
            ? `${input.sessionStatus} (${humanSessionStatusLabel(input.sessionStatus, {
                  sealed: input.sealed,
                  readyToPublish: input.publishActionEligible,
                  publishBlocked: Boolean(input.publishBlockedMessage),
                  reverted: input.reverted,
                  mergeCompleted: input.mergeCompleted
              })})`
            : null
    );
    push('Preview', input.previewIdentity);
    push('Manifest ID', input.manifestId);
    push('Manifest digest', input.integrityDigest);
    push('Publication ID', input.publicationId);
    push('Publish state', input.publishState);
    push(
        'Publish (readable)',
        humanPublishStateLabel(input.publishState, { reverted: input.reverted })
    );
    push('Published commit', input.publishedCommitSha);
    push('Revert state', input.revertState);
    push(
        'Revert (readable)',
        humanRevertStateLabel(input.revertState)
    );
    push('Revert commit', input.revertCommitSha);
    push('Verification scope', input.verificationScope);
    push(
        'Path verification',
        input.pathsVerified == null
            ? null
            : input.pathsVerified
              ? 'verified'
              : 'not verified'
    );
    push(
        'Remote verification',
        input.freshRemoteVerification === false ? 'historical evidence' : 'fresh remote'
    );
    push('Destination pin drift', input.destinationPinDriftStatus);
    push('Persistence', input.persistState);
    if (input.persistError) {
        push('Persistence error', input.persistError);
    }
    if (input.publicationUncertainMessage) {
        push('Uncertainty', input.publicationUncertainMessage);
    }
    return lines;
}