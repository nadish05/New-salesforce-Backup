/**
 * B5-C3 durable publication intent parsing and hydration precedence (client).
 */

export const PUBLICATION_INTENT_SIDECAR_KEY = '_stage4PublicationIntent';
export const PUBLICATION_INTENT_SCHEMA_VERSION = 1;

export const INTENT_STATE = {
    INTENT_SAVED: 'INTENT_SAVED',
    BACKEND_IN_PROGRESS: 'BACKEND_IN_PROGRESS',
    PUBLICATION_CONFIRMED: 'PUBLICATION_CONFIRMED',
    REVERT_CONFIRMED: 'REVERT_CONFIRMED',
    NO_MUTATION_PROVEN: 'NO_MUTATION_PROVEN',
    OUTCOME_UNCERTAIN: 'OUTCOME_UNCERTAIN',
    SF_MANIFEST_PENDING: 'SF_MANIFEST_PENDING',
    FULLY_RECONCILED: 'FULLY_RECONCILED'
};

const UNRESOLVED_STATES = new Set([
    INTENT_STATE.INTENT_SAVED,
    INTENT_STATE.BACKEND_IN_PROGRESS,
    INTENT_STATE.PUBLICATION_CONFIRMED,
    INTENT_STATE.REVERT_CONFIRMED,
    INTENT_STATE.OUTCOME_UNCERTAIN,
    INTENT_STATE.SF_MANIFEST_PENDING
]);

export function isUnresolvedPublicationIntentState(state) {
    return typeof state === 'string' && UNRESOLVED_STATES.has(state);
}

export function parsePublicationIntentSidecar(reviewJson) {
    if (!reviewJson) {
        return null;
    }
    try {
        const data =
            typeof reviewJson === 'string' ? JSON.parse(reviewJson) : reviewJson;
        const sidecar = data?.[PUBLICATION_INTENT_SIDECAR_KEY];
        if (!sidecar || typeof sidecar !== 'object') {
            return null;
        }
        if (sidecar.schemaVersion !== PUBLICATION_INTENT_SCHEMA_VERSION) {
            return null;
        }
        return sidecar;
    } catch {
        return null;
    }
}

export function extractUnresolvedIntentsFromSidecar(sidecar) {
    if (!sidecar) {
        return [];
    }
    const active = sidecar.activeUnresolvedByMergeKind || {};
    const records = sidecar.records || {};
    const unresolved = [];
    for (const mergeKind of ['LWC', 'APEX']) {
        const intentId = active[mergeKind];
        if (!intentId) {
            continue;
        }
        const record = records[intentId];
        if (
            record &&
            isUnresolvedPublicationIntentState(record.intentState)
        ) {
            unresolved.push(record);
        }
    }
    return unresolved;
}

export function parsePublicationIntentFromReviewJson(reviewJson) {
    const sidecar = parsePublicationIntentSidecar(reviewJson);
    if (!sidecar) {
        return {
            hasSidecar: false,
            legacyPlan: true,
            unresolvedIntents: []
        };
    }
    const unresolvedIntents = extractUnresolvedIntentsFromSidecar(sidecar);
    return {
        hasSidecar: true,
        legacyPlan: false,
        unresolvedIntents,
        hasUnresolvedIntent: unresolvedIntents.length > 0,
        sidecar
    };
}

export function intentIdentityMatches(record, expected) {
    if (!record || !expected) {
        return false;
    }
    return (
        record.intentId === expected.intentId &&
        record.intentVersion === expected.intentVersion &&
        record.deploymentPlanId === expected.deploymentPlanId &&
        record.comparisonId === expected.comparisonId &&
        record.mergeKind === expected.mergeKind &&
        record.operationType === expected.operationType &&
        record.mergeSessionId === expected.mergeSessionId
    );
}

/**
 * Server hydration summary shape from readPublicationIntentHydration.
 */
/**
 * Intent-only recovery verification (B5-C5-B). Omits unavailable operation fields.
 */
export function buildRecoveryVerificationFromIntent(intent) {
    if (!intent?.intentId) {
        return { requested: true };
    }
    const verification = {
        requested: true,
        target: intent.operationType === 'REVERT' ? 'REVERT' : 'PUBLISH',
        salesforceIntentId: intent.intentId
    };
    if (intent.backendOperationId) {
        verification.backendOperationId = intent.backendOperationId;
    }
    if (
        intent.operationAttempt !== undefined &&
        intent.operationAttempt !== null
    ) {
        verification.operationAttempt = intent.operationAttempt;
    }
    if (
        intent.expectedSessionRevision !== undefined &&
        intent.expectedSessionRevision !== null
    ) {
        verification.expectedRevision = intent.expectedSessionRevision;
    }
    return verification;
}

export function normalizeServerIntentHydration(hydrationPayload) {
    if (!hydrationPayload || hydrationPayload.hasSidecar !== true) {
        return {
            hasUnresolvedIntent: false,
            legacyPlan: true,
            unresolvedByMergeKind: {}
        };
    }
    const hydration = hydrationPayload.hydration || {};
    return {
        hasUnresolvedIntent: hydration.hasUnresolvedIntent === true,
        legacyPlan: hydration.legacyPlan === true,
        unresolvedByMergeKind: hydration.unresolvedByMergeKind || {},
        activeIntent: hydration.activeIntent || null,
        deploymentReservation: hydration.deploymentReservation || null
    };
}