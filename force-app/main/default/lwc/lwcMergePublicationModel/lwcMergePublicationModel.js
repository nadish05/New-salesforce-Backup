/**
 * Shared LWC publication / seal / completion contract (lwcMergeStage, migrationDashboard).
 */

export const SESSION_STATUS_SEALED = 'SEALED';

export const PUBLISH_STATE = {
    NOT_PUBLISHED: 'NOT_PUBLISHED',
    PUBLISHING: 'PUBLISHING',
    PUBLISHED: 'PUBLISHED',
    NO_CHANGES: 'NO_CHANGES',
    PUBLISH_FAILED: 'PUBLISH_FAILED',
    PUBLISH_OUTCOME_UNKNOWN: 'PUBLISH_OUTCOME_UNKNOWN'
};

export const REVERT_STATE = {
    NOT_REVERTED: 'NOT_REVERTED',
    REVERTING: 'REVERTING',
    REVERTED: 'REVERTED',
    REVERT_FAILED: 'REVERT_FAILED',
    REVERT_OUTCOME_UNKNOWN: 'REVERT_OUTCOME_UNKNOWN'
};

export const PUBLICATION_AUTH_CODES = new Set([
    'LWC_PUBLISH_NOT_AUTHORIZED',
    'TRUSTED_REPOSITORY_WRITE_UNAVAILABLE'
]);

export const VERIFICATION_SCOPE = {
    FRESH_REMOTE: 'fresh_remote_observation',
    HISTORICAL: 'historical_stored_evidence',
    POST_RECONCILE: 'post_attempt_reconciliation'
};

export function isSessionSealed(sessionStatus, sealedManifest) {
    return (
        sessionStatus === SESSION_STATUS_SEALED ||
        Boolean(sealedManifest && typeof sealedManifest === 'object')
    );
}

export function extractManifestFromPayload(payload) {
    return payload?.manifest || payload?.sealedManifest || null;
}

export function extractManifestIdentity(manifest) {
    if (!manifest || typeof manifest !== 'object') {
        return { lwcManifestId: null, integrityDigest: null };
    }
    return {
        lwcManifestId:
            manifest.lwcManifestId ||
            manifest.manifestId ||
            manifest.mergeManifestId ||
            null,
        integrityDigest:
            manifest.integrityDigest ||
            manifest.manifestDigest ||
            null
    };
}

export function extractPublicationFromPayload(payload) {
    if (!payload || typeof payload !== 'object') {
        return null;
    }
    return payload.publication || null;
}

export const SHA256_DIGEST_PATTERN = /^[a-f0-9]{64}$/i;

export const GIT_COMMIT_SHA40_PATTERN = /^[a-f0-9]{40}$/i;

export function isValidSha256Digest(value) {
    const normalized = String(value || '').trim();
    return SHA256_DIGEST_PATTERN.test(normalized);
}

export function extractObservedRemoteHeadSha(publication) {
    return String(publication?.observedRemoteHeadSha || '').trim();
}

export function isValidObservedRemoteHeadSha(value) {
    const normalized = String(value || '').trim();
    return GIT_COMMIT_SHA40_PATTERN.test(normalized);
}

export function extractPublicationId(publication, sessionId, manifestId) {
    const explicit = String(publication?.publicationId || '').trim();
    if (explicit) {
        return explicit;
    }
    if (sessionId && manifestId) {
        return `${sessionId}::${manifestId}`;
    }
    return null;
}

export function currentPathsVerified(publication) {
    if (!publication) {
        return false;
    }
    if (publication.currentPathsVerified === false) {
        return false;
    }
    const reconciliation = publication.reconciliation;
    if (reconciliation && reconciliation.currentPathsVerified === false) {
        return false;
    }
    if (publication.currentPathsVerified === true) {
        return true;
    }
    return reconciliation?.currentPathsVerified === true;
}

function readDestinationPinDrift(publication) {
    return (
        publication?.destinationPinDrift ||
        publication?.reconciliation?.destinationPinDrift ||
        null
    );
}

export function destinationPinDriftDetected(publication) {
    const root = publication?.destinationPinDrift;
    const nested = publication?.reconciliation?.destinationPinDrift;
    if (root?.status === 'drifted' || nested?.status === 'drifted') {
        return true;
    }
    return false;
}

export function destinationPinsAffirmativelyUnchanged(publication) {
    const drift = readDestinationPinDrift(publication);
    if (!drift || drift.status !== 'unchanged') {
        return false;
    }
    const nested = publication?.reconciliation?.destinationPinDrift;
    if (nested && nested.status && nested.status !== 'unchanged') {
        return false;
    }
    return true;
}

export function hasFreshRemoteVerification(publication) {
    return publication?.freshRemoteVerification === true;
}

export function readPublicationManifestDigest(publication) {
    return String(
        publication?.manifestDigest ||
            publication?.reconciliation?.manifestDigest ||
            ''
    ).trim();
}

export function manifestDigestsMatch(sealedDigest, publication) {
    const expected = String(sealedDigest || '').trim();
    const published = readPublicationManifestDigest(publication);
    if (!expected || !published) {
        return false;
    }
    return expected === published;
}

export function assessSealedManifestDigestContract(options = {}, publication) {
    const reasons = [];
    const manifestId = options.lwcManifestId;
    const sealedDigest = String(options.sealedIntegrityDigest || '').trim();
    const publishedDigest = readPublicationManifestDigest(publication);

    if (!manifestId) {
        reasons.push('missing_sealed_manifest_identity');
    }
    if (!sealedDigest) {
        reasons.push('missing_sealed_integrity_digest');
    } else if (!isValidSha256Digest(sealedDigest)) {
        reasons.push('malformed_sealed_integrity_digest');
    }

    if (!publishedDigest) {
        reasons.push('missing_publication_manifest_digest');
    } else if (!isValidSha256Digest(publishedDigest)) {
        reasons.push('malformed_publication_manifest_digest');
    }

    if (sealedDigest && publishedDigest && sealedDigest !== publishedDigest) {
        reasons.push('manifest_digest_mismatch');
    }

    const activeSessionId = String(options.activeSessionId || '').trim();
    const responseSessionId = String(
        options.responseSessionId ||
            publication?.lwcMergeSessionId ||
            options.payloadSessionId ||
            ''
    ).trim();
    if (activeSessionId && responseSessionId && activeSessionId !== responseSessionId) {
        reasons.push('session_identity_mismatch');
    }

    return reasons;
}

export function isHistoricalIdempotentEvidence(payload, publication) {
    if (payload?.idempotent !== true) {
        return false;
    }
    const scope =
        publication?.verificationScope || payload?.verificationScope || '';
    return (
        publication?.freshRemoteVerification === false &&
        scope === VERIFICATION_SCOPE.HISTORICAL
    );
}

export function isPublicationBlockedByAuth(payload) {
    if (!payload || payload.success !== false) {
        return false;
    }
    if (payload.statusCode === 403) {
        return true;
    }
    const code = payload.code || payload.errorCode;
    return PUBLICATION_AUTH_CODES.has(code);
}

export function isMutationTransportUncertain(payload) {
    if (!payload || typeof payload !== 'object') {
        return true;
    }
    if (payload.mutationOutcomeUnknown === true) {
        return true;
    }
    if (payload.transportOutcome === 'UNKNOWN') {
        return true;
    }
    const publication = extractPublicationFromPayload(payload);
    if (publication?.publishState === PUBLISH_STATE.PUBLISH_OUTCOME_UNKNOWN) {
        return true;
    }
    if (publication?.revertState === REVERT_STATE.REVERT_OUTCOME_UNKNOWN) {
        return true;
    }
  return false;
}

export function assessLivePublishCompletionEligibility(payload, options = {}) {
    const publication = extractPublicationFromPayload(payload);
    const reasons = [];
    const sealedDigest = options.sealedIntegrityDigest;

    if (!publication) {
        return { eligible: false, reasons: ['missing_publication'], publication: null };
    }

    if (isHistoricalIdempotentEvidence(payload, publication)) {
        reasons.push('historical_idempotent_not_fresh_verification');
    }

    if (!hasFreshRemoteVerification(publication)) {
        reasons.push('fresh_remote_verification_required');
    }

    const responseSessionId = String(
        payload?.lwcMergeSessionId || publication?.lwcMergeSessionId || ''
    ).trim();
    if (!responseSessionId) {
        reasons.push('missing_response_session_identity');
    }

    const scope = publication.verificationScope || '';
    if (scope !== VERIFICATION_SCOPE.FRESH_REMOTE) {
        reasons.push('non_fresh_verification_scope');
    }

    const observedHead = extractObservedRemoteHeadSha(publication);
    if (!isValidObservedRemoteHeadSha(observedHead)) {
        reasons.push('missing_or_invalid_observed_remote_head_sha');
    }

    if (!destinationPinsAffirmativelyUnchanged(publication)) {
        if (destinationPinDriftDetected(publication)) {
            reasons.push('destination_pin_drift');
        } else {
            reasons.push('destination_pin_evidence_inconclusive');
        }
    }

    reasons.push(
        ...assessSealedManifestDigestContract(
            {
                lwcManifestId: options.lwcManifestId,
                sealedIntegrityDigest: sealedDigest,
                activeSessionId: options.activeSessionId,
                responseSessionId: payload?.lwcMergeSessionId,
                payloadSessionId: payload?.lwcMergeSessionId
            },
            publication
        )
    );

    if (publication.publishState === PUBLISH_STATE.PUBLISH_OUTCOME_UNKNOWN) {
        reasons.push('publish_outcome_unknown');
    }

    if (publication.revertState === REVERT_STATE.REVERTED) {
        reasons.push('publication_reverted');
    }

    if (publication.revertState === REVERT_STATE.REVERT_OUTCOME_UNKNOWN) {
        reasons.push('revert_outcome_unknown');
    }

    const publishState = publication.publishState;
    if (
        publishState !== PUBLISH_STATE.PUBLISHED &&
        publishState !== PUBLISH_STATE.NO_CHANGES
    ) {
        reasons.push('publish_state_not_eligible');
    }

    if (!currentPathsVerified(publication)) {
        reasons.push('current_paths_unverified');
    }

    if (
        publishState === PUBLISH_STATE.PUBLISHED &&
        !String(publication.publishedCommitSha || '').trim()
    ) {
        reasons.push('missing_published_commit_sha');
    }

    if (reasons.length > 0) {
        return { eligible: false, reasons, publication };
    }

    return { eligible: true, reasons: [], publication };
}

export function isRevertEligible(publication) {
    if (!publication) {
        return false;
    }
    if (
        publication.revertState === REVERT_STATE.REVERTED ||
        publication.revertState === REVERT_STATE.REVERT_OUTCOME_UNKNOWN
    ) {
        return false;
    }
    return (
        publication.publishState === PUBLISH_STATE.PUBLISHED ||
        publication.publishState === PUBLISH_STATE.NO_CHANGES
    );
}

export function isRevertResponseConfirmed(payload) {
    if (!payload || payload.success === false) {
        return false;
    }
    const publication = extractPublicationFromPayload(payload);
    return publication?.revertState === REVERT_STATE.REVERTED;
}

export function buildPublicationConfirmLines({
    sourceBranch,
    destinationBranch,
    sealedManifest,
    bundleCount,
    changedPathCount,
    integrityDigest
}) {
    const identity = extractManifestIdentity(sealedManifest);
    return [
        `Merged result will be published to Git source branch: ${sourceBranch || '—'}.`,
        `Destination branch used for comparison: ${destinationBranch || '—'}.`,
        `Affected bundles in this merge: ${bundleCount ?? '—'}.`,
        `Changed paths in sealed manifest: ${changedPathCount ?? '—'}.`,
        `Sealed manifest: ${identity.lwcManifestId || '—'} (digest ${integrityDigest || identity.integrityDigest || '—'}).`,
        'Publication updates Git on the source branch; it does not deploy Salesforce metadata directly.'
    ];
}

export function buildRevertConfirmLines() {
    return [
        'This action reverses the LWC merge publication in Git on the source branch.',
        'It does not perform Salesforce deployment rollback.',
        'Unrelated Git changes are handled by backend revert safeguards.',
        'A successful revert invalidates any prior merge completion for this session.'
    ];
}

export function publicationEligibilityReasonText(reasons) {
    const labels = {
        missing_publication: 'Publication evidence is missing.',
        historical_idempotent_not_fresh_verification:
            'Stored idempotent publication evidence is not fresh remote verification.',
        fresh_remote_verification_required:
            'Fresh remote verification is required (explicit true).',
        non_fresh_verification_scope:
            'Verification scope does not represent fresh remote observation.',
        publish_outcome_unknown: 'Publication outcome is unknown; Git may have changed.',
        publication_reverted: 'Publication was reverted.',
        revert_outcome_unknown: 'Revert outcome is unknown.',
        publish_state_not_eligible: 'Publication state is not eligible for completion.',
        current_paths_unverified: 'Current affected paths are not verified.',
        destination_pin_drift: 'Destination pin drift blocks verification.',
        destination_pin_evidence_inconclusive:
            'Destination pin verification is missing or unknown.',
        manifest_digest_mismatch:
            'Publication manifest digest does not match sealed manifest.',
        missing_sealed_manifest_identity: 'Sealed manifest identity is required.',
        missing_sealed_integrity_digest: 'Sealed integrity digest is required.',
        missing_publication_manifest_digest:
            'Publication manifest digest is required.',
        malformed_sealed_integrity_digest: 'Sealed integrity digest is malformed.',
        malformed_publication_manifest_digest:
            'Publication manifest digest is malformed.',
        session_identity_mismatch: 'Publication session identity does not match.',
        missing_published_commit_sha: 'Published commit SHA is required for PUBLISHED.',
        missing_or_invalid_observed_remote_head_sha:
            'Observed remote HEAD SHA (40 hex) is required.',
        missing_response_session_identity:
            'Publication response session identity is required.',
        missing_publication_id: 'Publication identity is required.',
        missing_fresh_remote_verification:
            'Fresh remote verification must be explicitly true.',
        invalid_verification_scope:
            'Verification scope must be fresh remote observation.',
        destination_pin_not_unchanged:
            'Destination pin drift must be affirmatively unchanged.',
        manifest_digest_event_mismatch:
            'Event manifest digest does not match sealed integrity digest.',
        response_session_mismatch:
            'Publication response session does not match active session.'
    };
    return (reasons || []).map((code) => labels[code] || code).join(' ');
}

export function buildLwcMergeCompleteEventDetail({
    comparisonId,
    deploymentPlanId,
    lwcMergeSessionId,
    sealedManifest,
    publication,
    salesforcePersistenceConfirmed = true,
    eventNonce
}) {
    const { lwcManifestId, integrityDigest } = extractManifestIdentity(sealedManifest);
    const manifestDigest = readPublicationManifestDigest(publication);
    const observedRemoteHeadSha = extractObservedRemoteHeadSha(publication);
    const publicationId = extractPublicationId(
        publication,
        lwcMergeSessionId,
        lwcManifestId
    );
    const responseSessionId = String(
        publication?.lwcMergeSessionId || lwcMergeSessionId || ''
    ).trim();

    return {
        comparisonId,
        deploymentPlanId,
        lwcMergeSessionId,
        responseSessionId,
        lwcManifestId,
        integrityDigest: integrityDigest || manifestDigest,
        manifestDigest,
        publicationId,
        observedRemoteHeadSha,
        publishState: publication?.publishState,
        publishedCommitSha: publication?.publishedCommitSha || null,
        freshRemoteVerification: publication?.freshRemoteVerification === true,
        verificationScope: publication?.verificationScope || null,
        currentPathsVerified: currentPathsVerified(publication),
        destinationPinDrift:
            publication?.destinationPinDrift ||
            publication?.reconciliation?.destinationPinDrift ||
            null,
        salesforcePersistenceConfirmed: salesforcePersistenceConfirmed === true,
        eventNonce
    };
}

export function validateLwcMergeCompleteEventDetail(
    detail,
    { comparisonId, deploymentPlanId, activeSessionId }
) {
    const reasons = [];
    if (!detail || typeof detail !== 'object') {
        return { valid: false, reasons: ['missing_event_detail'] };
    }
    if (detail.comparisonId !== comparisonId) {
        reasons.push('comparison_mismatch');
    }
    if (detail.deploymentPlanId !== deploymentPlanId) {
        reasons.push('deployment_plan_mismatch');
    }
    if (!detail.lwcMergeSessionId) {
        reasons.push('missing_session_id');
    }
    if (!detail.responseSessionId) {
        reasons.push('missing_response_session_identity');
    } else if (
        activeSessionId &&
        detail.responseSessionId !== activeSessionId
    ) {
        reasons.push('response_session_mismatch');
    } else if (
        detail.lwcMergeSessionId &&
        detail.responseSessionId !== detail.lwcMergeSessionId
    ) {
        reasons.push('response_session_mismatch');
    }
    if (!detail.lwcManifestId) {
        reasons.push('missing_manifest_id');
    }
    if (!detail.publicationId) {
        reasons.push('missing_publication_id');
    }
    if (!detail.integrityDigest) {
        reasons.push('missing_integrity_digest');
    } else if (!isValidSha256Digest(detail.integrityDigest)) {
        reasons.push('malformed_integrity_digest');
    }
    if (detail.manifestDigest && detail.integrityDigest !== detail.manifestDigest) {
        reasons.push('manifest_digest_event_mismatch');
    }
    if (!isValidObservedRemoteHeadSha(detail.observedRemoteHeadSha)) {
        reasons.push('missing_or_invalid_observed_remote_head_sha');
    }
    if (detail.freshRemoteVerification !== true) {
        reasons.push('missing_fresh_remote_verification');
    }
    if (detail.verificationScope !== VERIFICATION_SCOPE.FRESH_REMOTE) {
        reasons.push('invalid_verification_scope');
    }
    if (!destinationPinsAffirmativelyUnchanged(detail)) {
        reasons.push('destination_pin_not_unchanged');
    }
    if (detail.salesforcePersistenceConfirmed !== true) {
        reasons.push('persistence_not_confirmed');
    }
    if (detail.currentPathsVerified !== true) {
        reasons.push('paths_not_verified_in_event');
    }
    if (
        detail.publishState !== PUBLISH_STATE.PUBLISHED &&
        detail.publishState !== PUBLISH_STATE.NO_CHANGES
    ) {
        reasons.push('publish_state_not_eligible');
    }
    return { valid: reasons.length === 0, reasons, detail };
}

export function assessPersistedLwcManifestHydration(envelope) {
    const reasons = [];
    if (!envelope || typeof envelope !== 'object') {
        return {
            complete: false,
            suppressAutoSessionCreate: true,
            userMessage: 'Persisted LWC manifest is missing.',
            reasons: ['missing_envelope']
        };
    }

    const publication = envelope.publicationEvidence || {};
    const sealed = envelope.sealedManifest || {};
    const publishState = publication.publishState || PUBLISH_STATE.NOT_PUBLISHED;
    const revertState = publication.revertState || REVERT_STATE.NOT_REVERTED;

    if (revertState === REVERT_STATE.REVERTED) {
        reasons.push('publication_reverted');
    }
    if (revertState === REVERT_STATE.REVERT_OUTCOME_UNKNOWN) {
        reasons.push('revert_outcome_unknown');
    }
    if (publishState === PUBLISH_STATE.PUBLISH_OUTCOME_UNKNOWN) {
        reasons.push('publish_outcome_unknown');
    }

    const historicalPublished =
        publishState === PUBLISH_STATE.PUBLISHED ||
        publishState === PUBLISH_STATE.NO_CHANGES;

    let suppressAutoSessionCreate = false;
    if (historicalPublished || publishState === PUBLISH_STATE.PUBLISH_OUTCOME_UNKNOWN) {
        suppressAutoSessionCreate = true;
        reasons.push('requires_manual_inspection');
    }

    return {
        complete: false,
        suppressAutoSessionCreate,
        historicalPublished,
        userMessage:
            'Stored LWC manifest does not include fresh Git verification. Re-run LWC Merge in this session when safe.',
        reasons,
        sealedManifestId: sealed.lwcManifestId || sealed.manifestId || null,
        integrityDigest: sealed.integrityDigest || null,
        publishState,
        revertState
    };
}

export function shouldInvalidateLwcCompletionFromPublicationState(publication, options = {}) {
    const reasons = [];
    if (!publication) {
        return { invalidate: true, reasons: ['missing_publication'] };
    }
    if (publication.revertState === REVERT_STATE.REVERTED) {
        reasons.push('reverted');
    }
    if (
        publication.revertState === REVERT_STATE.REVERT_OUTCOME_UNKNOWN ||
        publication.publishState === PUBLISH_STATE.PUBLISH_OUTCOME_UNKNOWN
    ) {
        reasons.push('mutation_outcome_unknown');
    }
    if (options.transportUncertain === true) {
        reasons.push('transport_uncertain');
    }
    if (options.revertUnverified === true) {
        reasons.push('revert_unverified');
    }
    return { invalidate: reasons.length > 0, reasons };
}