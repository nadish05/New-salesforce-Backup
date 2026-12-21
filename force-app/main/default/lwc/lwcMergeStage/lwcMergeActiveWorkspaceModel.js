/**
 * Active (editable) LWC merge workspace read/hydration contract.
 */

import { extractUserMessage } from './lwcMergeStageSessionModel';
import { isBoundedContentProjection } from './lwcMergeContentModel';
import {
    SESSION_STATUS_SEALED,
    isSessionSealed
} from 'c/lwcMergePublicationModel';

export const LWC_ACTIVE_WORKSPACE_ERROR = {
    ACTIVE_WORKSPACE_NOT_AVAILABLE: 'LWC_ACTIVE_WORKSPACE_NOT_AVAILABLE',
    SESSION_NOT_EDITABLE: 'LWC_SESSION_NOT_EDITABLE',
    ORDERING_CONFLICT: 'LWC_ORDERING_CONFLICT'
};

export function parseActiveLwcWorkspaceReadResponse(payload) {
    if (!payload || typeof payload !== 'object') {
        return {
            ok: false,
            errorCode: null,
            message: 'Invalid LWC workspace response.',
            retryable: false
        };
    }
    if (payload.success === false) {
        const code = String(payload.code || '').trim();
        const retryable =
            code === 'SERVICE_UNAVAILABLE' ||
            code === 'TIMEOUT' ||
            payload.retryable === true;
        return {
            ok: false,
            errorCode: code || null,
            message: extractUserMessage(
                payload,
                'Unable to load LWC merge workspace.'
            ),
            retryable
        };
    }
    if (isBoundedContentProjection(payload)) {
        return {
            ok: false,
            errorCode: LWC_ACTIVE_WORKSPACE_ERROR.ACTIVE_WORKSPACE_NOT_AVAILABLE,
            message: 'Session read returned file content only.',
            retryable: false
        };
    }

    const lwcMergeSessionId = String(
        payload.lwcMergeSessionId || payload.sessionId || ''
    ).trim();
    if (!lwcMergeSessionId) {
        return {
            ok: false,
            errorCode: LWC_ACTIVE_WORKSPACE_ERROR.ACTIVE_WORKSPACE_NOT_AVAILABLE,
            message: 'LWC merge session identity was missing from the response.',
            retryable: false
        };
    }

    const status = String(payload.status || '').trim();
    if (
        status === SESSION_STATUS_SEALED ||
        isSessionSealed(status, extractManifestFromPayloadSafe(payload))
    ) {
        return {
            ok: false,
            errorCode: LWC_ACTIVE_WORKSPACE_ERROR.SESSION_NOT_EDITABLE,
            message:
                'This LWC merge session is no longer editable. Use inspection or start a new merge.',
            retryable: false,
            terminal: true
        };
    }

    return { ok: true, session: payload };
}

function extractManifestFromPayloadSafe(payload) {
    return payload?.manifest || payload?.sealedManifest || null;
}

export function validateLwcWorkspaceCorrelation(
    payload,
    { lwcMergeSessionId }
) {
    const responseId = String(
        payload?.lwcMergeSessionId || payload?.sessionId || ''
    ).trim();
    if (
        lwcMergeSessionId &&
        responseId &&
        responseId !== lwcMergeSessionId
    ) {
        return LWC_ACTIVE_WORKSPACE_ERROR.ORDERING_CONFLICT;
    }
    return null;
}

export function humanizeActiveLwcWorkspaceError(parsed) {
    if (!parsed) {
        return 'Unable to restore LWC merge workspace.';
    }
    if (
        parsed.errorCode === 'LWC_SESSION_NOT_FOUND' ||
        parsed.errorCode === 'LWC_SESSION_EXPIRED'
    ) {
        return (
            parsed.message ||
            'The saved LWC merge session could not be found. Use Recreate session to continue.'
        );
    }
    if (parsed.errorCode === LWC_ACTIVE_WORKSPACE_ERROR.ORDERING_CONFLICT) {
        return 'Active workspace session identity did not match the saved merge session.';
    }
    if (parsed.errorCode === LWC_ACTIVE_WORKSPACE_ERROR.SESSION_NOT_EDITABLE) {
        return parsed.message;
    }
    if (parsed.retryable) {
        return `${parsed.message} Try refreshing the page.`;
    }
    return parsed.message || 'Unable to restore LWC merge workspace.';
}