/**
 * B5-C4 durable publication intent workflow helpers (shared).
 */

import createPublicationIntent from '@salesforce/apex/PublicationIntentPersistenceService.createPublicationIntent';
import reconcileLwcPublicationIntent from '@salesforce/apex/PublicationRecoveryService.reconcileLwcPublicationIntent';
import reconcileApexOperationIntent from '@salesforce/apex/PublicationRecoveryService.reconcileApexOperationIntent';
import reconcileApexRevertIntent from '@salesforce/apex/PublicationRecoveryService.reconcileApexRevertIntent';
import reconcileLwcRevertIntent from '@salesforce/apex/PublicationRecoveryService.reconcileLwcRevertIntent';

const GITHUB_REPO_URL = 'https://github.com/levelshift-ai/salesforce-metadata-tool';

export function buildIntentCorrelation(intentAck, context) {
    return {
        comparisonId: context.comparisonId,
        deploymentPlanId: context.deploymentPlanId,
        intentId: intentAck.intentId,
        intentVersion: intentAck.intentVersion,
        mergeKind: context.mergeKind,
        operationType: context.operationType,
        mergeSessionId: context.mergeSessionId,
        backendOperationId: context.backendOperationId || null,
        operationAttempt: context.operationAttempt || null
    };
}

export async function persistPublicationIntentBeforeMutation({
    comparisonId,
    deploymentPlanId,
    destinationOrgId,
    mergeKind,
    operationType,
    mergeSessionId,
    repoUrl,
    sourceBranch,
    destinationBranch,
    expectedSessionRevision,
    lwcManifestId,
    manifestDigest,
    publishedCommitSha,
    publicationId,
    metadataNames,
    expectedSourceHeadSha
}) {
    const request = {
        comparisonId,
        deploymentPlanId,
        destinationOrgId,
        mergeKind,
        operationType,
        mergeSessionId,
        repoUrl: repoUrl || GITHUB_REPO_URL,
        sourceBranch,
        destinationBranch,
        expectedSessionRevision,
        lwcManifestId,
        manifestDigest,
        publishedCommitSha,
        publicationId,
        metadataNames,
        expectedSourceHeadSha
    };
    const result = await createPublicationIntent({
        requestJson: JSON.stringify(request)
    });
    if (result?.success !== true) {
        const error = new Error(
            result?.message || 'Unable to save publication intent before Git mutation.'
        );
        error.code = result?.code;
        throw error;
    }
    return result;
}

export async function recordTrustedBackendOutcome(correlation, backendResponseJson) {
    if (!correlation || !backendResponseJson) {
        return null;
    }
    const payload =
        typeof backendResponseJson === 'string'
            ? safeParseJson(backendResponseJson)
            : backendResponseJson;
    if (!payload || typeof payload !== 'object') {
        return null;
    }
    const update = payload.publicationIntentUpdate;
    if (!update || update.success !== true) {
        return null;
    }
    return {
        success: true,
        intentVersion: update.intentVersion,
        intentState: update.intentState,
        backendOperationId:
            update.backendOperationId ||
            update.fields?.backendOperationId ||
            null,
        operationAttempt:
            update.operationAttempt ?? update.fields?.operationAttempt ?? null,
        code: update.code
    };
}

function safeParseJson(value) {
    try {
        return JSON.parse(value);
    } catch {
        return null;
    }
}

export async function finalizeLwcPublicationReconciliation(correlation) {
    return reconcileLwcPublicationIntent({
        correlationJson: JSON.stringify(correlation)
    });
}

export async function finalizeApexOperationReconciliation(correlation) {
    return reconcileApexOperationIntent({
        correlationJson: JSON.stringify(correlation)
    });
}

export async function finalizeApexRevertReconciliation(correlation) {
    return reconcileApexRevertIntent({
        correlationJson: JSON.stringify(correlation)
    });
}

export async function finalizeLwcRevertReconciliation(correlation) {
    return reconcileLwcRevertIntent({
        correlationJson: JSON.stringify(correlation)
    });
}

export function mergeIntentIntoMutationBody(body, intentAck) {
    const next = { ...(body || {}) };
    if (intentAck?.intentId) {
        next.salesforceIntentId = intentAck.intentId;
    }
    return next;
}

export function extractRecoveryIdentityFromPayload(payload) {
    const recovery = payload?.publicationRecovery;
    const outcome = recovery?.outcome || {};
    return {
        backendOperationId:
            recovery?.backendOperationId || outcome?.backendOperationId || null,
        operationAttempt:
            recovery?.operationAttempt ?? outcome?.operationAttempt ?? null,
        outcomeClassification:
            outcome?.classification || outcome?.outcomeClassification || null
    };
}