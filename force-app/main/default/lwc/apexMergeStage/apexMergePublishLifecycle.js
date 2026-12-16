import { METHOD_MERGE_MODE } from './apexMergeMethodInventory';

export const CLASS_ROW_STATUS = {
    RESOLVED: 'RESOLVED'
};

export const PUBLISH_STATE = {
    PUBLISHED: 'PUBLISHED'
};

export const SESSION_STATUS = {
    SEALED: 'SEALED',
    REVERTED: 'REVERTED'
};

export const REVERT_STATE = {
    REVERTED: 'REVERTED'
};

export function collectMethodPublishMetadataNames(classRows) {
    if (!Array.isArray(classRows)) {
        return [];
    }

    return classRows
        .filter(
            (row) =>
                row?.status === CLASS_ROW_STATUS.RESOLVED &&
                row?.mergeMode === METHOD_MERGE_MODE
        )
        .map((row) => row.metadataName)
        .filter((name) => Boolean(String(name || '').trim()));
}

import {
    isApexPublicationDisplaySuccess,
    isApexRevertDisplaySuccess,
    isHistoricalGitWorkspaceResponse
} from 'c/gitWorkspaceContract';

export function isPublishResponseConfirmed(parsed, options = {}) {
    if (options?.legacyWeakCheck === true) {
        return isPublishResponseConfirmedLegacyWeak(parsed);
    }
    return isApexPublicationDisplaySuccess(parsed);
}

function isPublishResponseConfirmedLegacyWeak(parsed) {
    if (!parsed || parsed.success === false) {
        return false;
    }
    const GIT_SHA40 = /^[a-f0-9]{40}$/i;
    const sha = String(parsed.publishedCommitSha || '').trim();
    return parsed.publishState === PUBLISH_STATE.PUBLISHED && GIT_SHA40.test(sha);
}

export function isSessionPublishConfirmed(statusPayload) {
    if (!statusPayload || statusPayload.success === false) {
        return false;
    }
    if (isHistoricalGitWorkspaceResponse(statusPayload)) {
        return false;
    }
    if (statusPayload.gitWorkspaceStatus) {
        return isApexPublicationDisplaySuccess({
            success: true,
            publishState:
                statusPayload.publishState ||
                statusPayload.publish?.publishState,
            publishedCommitSha:
                statusPayload.publishedCommitSha ||
                statusPayload.publish?.publishedCommitSha,
            gitWorkspaceStatus: statusPayload.gitWorkspaceStatus
        });
    }
    const publish =
        statusPayload.publish ||
        (statusPayload.publishState
            ? {
                  publishState: statusPayload.publishState,
                  publishedCommitSha: statusPayload.publishedCommitSha,
                  gitWorkspaceStatus: statusPayload.gitWorkspaceStatus
              }
            : null);
    if (!publish) {
        return false;
    }
    const workspace =
        publish.gitWorkspaceStatus || statusPayload.gitWorkspaceStatus;
    if (!workspace) {
        return isPublishResponseConfirmedLegacyWeak({
            success: true,
            publishState: publish.publishState,
            publishedCommitSha: publish.publishedCommitSha
        });
    }
    return isApexPublicationDisplaySuccess({
        success: true,
        publishState: publish.publishState,
        publishedCommitSha: publish.publishedCommitSha,
        gitWorkspaceStatus: workspace
    });
}

export function sessionRequiresMethodPublish(classRows) {
    return collectMethodPublishMetadataNames(classRows).length > 0;
}

export function resolveMergeModeFromResponse(parsed, fallbackMode) {
    const fromResponse = parsed?.mergeMode;
    if (fromResponse === METHOD_MERGE_MODE || fromResponse === 'FULL') {
        return fromResponse;
    }
    return fallbackMode;
}

export function isRevertResponseConfirmed(parsed, options = {}) {
    if (options?.legacyWeakCheck === true) {
        if (!parsed || parsed.success === false) {
            return false;
        }
        return parsed.revertState === REVERT_STATE.REVERTED;
    }
    return isApexRevertDisplaySuccess(parsed);
}

export function isSessionReverted(statusPayload) {
    if (!statusPayload || statusPayload.success === false) {
        return false;
    }

    if (statusPayload.status === SESSION_STATUS.REVERTED) {
        return true;
    }

    const revert = statusPayload.revert;
    return revert?.revertState === REVERT_STATE.REVERTED;
}

export function isRevertOutcomeAmbiguous(error, parsed) {
    if (isRevertResponseConfirmed(parsed)) {
        return false;
    }

    const message = String(
        error?.body?.message ||
            error?.message ||
            parsed?.error ||
            parsed?.code ||
            ''
    ).toLowerCase();

    if (
        message.includes('timeout') ||
        message.includes('uncommitted work') ||
        message.includes('network')
    ) {
        return true;
    }

    if (!parsed) {
        return true;
    }

    const parsedError = String(parsed?.error || '').toLowerCase();
    if (parsedError.includes('timeout')) {
        return true;
    }

    if (parsed.success === false && !parsed.code && !parsed.error) {
        return true;
    }

    return false;
}

export function buildApexRevertMarkerRecoveryVerification() {
    return {
        requested: true,
        target: 'REVERT'
    };
}

/**
 * When true, the durable pending revert marker must remain until authoritative recovery.
 */
export function shouldRetainPendingRevertSafetyMarker(error, parsed) {
    if (isRevertResponseConfirmed(parsed)) {
        return false;
    }
    if (isRevertOutcomeAmbiguous(error, parsed)) {
        return true;
    }
    if (!parsed) {
        return true;
    }
    return false;
}

export function isDefinitiveRevertRequestRejected(parsed) {
    if (!parsed || parsed.success !== false) {
        return false;
    }
    if (isRevertOutcomeAmbiguous(null, parsed)) {
        return false;
    }
    const code = String(parsed.code || parsed.errorCode || '').trim();
    return code.length > 0;
}

export function isPublishOutcomeAmbiguous(error, parsed) {
    if (isPublishResponseConfirmed(parsed)) {
        return false;
    }

    const message = String(
        error?.body?.message ||
            error?.message ||
            parsed?.error ||
            parsed?.code ||
            ''
    ).toLowerCase();

    if (
        message.includes('timeout') ||
        message.includes('uncommitted work') ||
        message.includes('network')
    ) {
        return true;
    }

    if (!parsed) {
        return true;
    }

    const parsedError = String(parsed?.error || '').toLowerCase();
    if (parsedError.includes('timeout')) {
        return true;
    }

    if (parsed.success === false && !parsed.code && !parsed.error) {
        return true;
    }

    return false;
}