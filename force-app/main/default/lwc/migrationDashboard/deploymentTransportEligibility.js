/**
 * Deployment transport — direct controller callouts vs legacy admission reservation.
 */

import { shouldEnforcePublicationRecovery } from './publicationRecoveryModel';
import { usesSimplifiedGitWorkspaceHandoff } from './preparedSourceHandoff';

export function hasUnresolvedPublicationIntentBlockingDeployment(state) {
    return state?.durablePublicationIntent?.hasUnresolvedIntent === true;
}

/**
 * Legacy publication-intent / recovery paths still use committed admission.
 * Simplified post-merge and ordinary non-merge plans use direct transport.
 */
export function shouldUseCommittedDeploymentAdmission(state) {
    if (hasUnresolvedPublicationIntentBlockingDeployment(state)) {
        return true;
    }
    if (
        state?.lwcPublicationRecoveryRequired === true &&
        !usesSimplifiedGitWorkspaceHandoff(state)
    ) {
        return true;
    }
    if (
        shouldEnforcePublicationRecovery(state) &&
        !usesSimplifiedGitWorkspaceHandoff(state)
    ) {
        return true;
    }
    return false;
}

/** Mirrors DeploymentAdmissionService.isAsyncValidationStartAccepted */
export function isAsyncValidationStartAccepted(payload) {
    if (!payload || payload.success === false) {
        return false;
    }
    const validationId = String(payload.validationId || '').trim();
    if (!validationId) {
        return false;
    }
    const status = String(payload.status || '')
        .trim()
        .toUpperCase();
    return !status || status === 'RUNNING';
}

export function formatAsyncOperationStartFailureMessage(payload, fallback) {
    if (!payload || typeof payload !== 'object') {
        return fallback;
    }
    const text = payload.error || payload.message;
    const code = payload.code;
    if (text && code) {
        return `${text} (${code})`;
    }
    if (text) {
        return text;
    }
    if (code) {
        return `${fallback} (${code})`;
    }
    return fallback;
}