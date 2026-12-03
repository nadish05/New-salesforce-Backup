/**
 * Phase 7.2 — LWC validation binding, package contract, and deploy guards (pure).
 */

import { requiresLwcMergePhase } from './lwcMergeEligibility';
import {
    PUBLISH_STATE,
    REVERT_STATE,
    VERIFICATION_SCOPE,
    isValidObservedRemoteHeadSha,
    readPublicationManifestDigest,
    shouldInvalidateLwcCompletionFromPublicationState
} from 'c/lwcMergePublicationModel';

export const DEPLOYMENT_BINDING_METADATA_KEY = 'deploymentBindingMetadata';

export function buildMetadataScopeFingerprint(selectedMetadata) {
    const rows = Array.isArray(selectedMetadata) ? selectedMetadata : [];
    const normalized = rows
        .map((row) => {
            const type = String(row?.metadataType || row?.Metadata_Type__c || '').trim();
            const name = String(
                row?.metadataName || row?.File_Name__c || row?.name || ''
            ).trim();
            return `${type}:${name}`;
        })
        .filter(Boolean)
        .sort();
    return normalized.join('|');
}

export function buildValidationStartContext(state) {
    const live = state?.lwcLiveCompletion || {};
    return {
        capturedAt: new Date().toISOString(),
        validationRequestGeneration: state?.validationRequestGeneration ?? 0,
        comparisonId: state?.comparisonId ?? null,
        deploymentPlanId: state?.deploymentPlanId ?? null,
        repoUrl: state?.repoUrl ?? null,
        sourceBranch: state?.sourceBranch ?? null,
        destinationBranch: state?.destinationBranch ?? null,
        metadataScopeFingerprint: buildMetadataScopeFingerprint(
            state?.selectedMetadata
        ),
        mergeBindingVersion: state?.mergeBindingVersion ?? 0,
        lwcMergeBindingVersion: state?.lwcMergeBindingVersion ?? 0,
        lwcMergeSessionId: live.lwcMergeSessionId || state?.lwcMergeSessionId || null,
        lwcManifestId: live.lwcManifestId || state?.lwcManifestId || null,
        publicationId: live.publicationId || null,
        manifestDigest:
            live.manifestDigest ||
            live.integrityDigest ||
            state?.lwcManifestIntegrityDigest ||
            null,
        requestedSourceCommitSha: live.observedRemoteHeadSha || null,
        apexMergeRequired: state?.apexMergeRequired === true,
        lwcMergeRequired: state?.lwcMergeRequired === true
    };
}

export function validationStartContextMatchesActivePlan(context, state) {
    if (!context || typeof context !== 'object') {
        return false;
    }
    if (context.comparisonId !== state?.comparisonId) {
        return false;
    }
    if (context.deploymentPlanId !== state?.deploymentPlanId) {
        return false;
    }
    if (context.repoUrl && state?.repoUrl && context.repoUrl !== state.repoUrl) {
        return false;
    }
    if (
        context.sourceBranch &&
        state?.sourceBranch &&
        context.sourceBranch !== state.sourceBranch
    ) {
        return false;
    }
    if (
        context.destinationBranch &&
        state?.destinationBranch &&
        context.destinationBranch !== state.destinationBranch
    ) {
        return false;
    }
    const currentScope = buildMetadataScopeFingerprint(state?.selectedMetadata);
    if (
        context.metadataScopeFingerprint &&
        currentScope &&
        context.metadataScopeFingerprint !== currentScope
    ) {
        return false;
    }
    if (context.apexMergeRequired) {
        if (context.mergeBindingVersion !== state?.mergeBindingVersion) {
            return false;
        }
    }
    if (context.lwcMergeRequired) {
        if (context.lwcMergeBindingVersion !== state?.lwcMergeBindingVersion) {
            return false;
        }
    }
    return true;
}

export function validationStartContextMatchesLivePublication(context, state) {
    if (!context?.lwcMergeRequired) {
        return true;
    }
    const live = state?.lwcLiveCompletion;
    if (!live) {
        return false;
    }
    if (
        context.lwcMergeSessionId &&
        live.lwcMergeSessionId !== context.lwcMergeSessionId
    ) {
        return false;
    }
    if (context.lwcManifestId && live.lwcManifestId !== context.lwcManifestId) {
        return false;
    }
    if (context.publicationId && live.publicationId !== context.publicationId) {
        return false;
    }
    const digest =
        live.manifestDigest || live.integrityDigest || null;
    if (context.manifestDigest && digest !== context.manifestDigest) {
        return false;
    }
    if (
        context.requestedSourceCommitSha &&
        live.observedRemoteHeadSha !== context.requestedSourceCommitSha
    ) {
        return false;
    }
    return true;
}

export function isLwcValidationBindingStaleForDeployState(state) {
    if (!requiresLwcMergePhase(state?.savedComparisonResults)) {
        return false;
    }

    if (state?.lwcGitMutationInFlight === true) {
        return true;
    }
    if (state?.lwcDeploymentReadinessSuspended === true) {
        return true;
    }
    if (!state?.lwcLiveCompletion) {
        return true;
    }

    const live = state.lwcLiveCompletion;
    if (
        live.publishState !== PUBLISH_STATE.PUBLISHED &&
        live.publishState !== PUBLISH_STATE.NO_CHANGES
    ) {
        return true;
    }
    if (!isValidObservedRemoteHeadSha(live.observedRemoteHeadSha)) {
        return true;
    }

    const invalidation = shouldInvalidateLwcCompletionFromPublicationState(
        {
            publishState: live.publishState,
            revertState: live.revertState || REVERT_STATE.NOT_REVERTED
        },
        {}
    );
    if (invalidation.invalidate) {
        return true;
    }

    if (state.lwcValidationBindingVersion == null) {
        return true;
    }
    if (state.lwcValidationBindingVersion !== state.lwcMergeBindingVersion) {
        return true;
    }

    const record = state.lwcValidationBindingRecord;
    if (!record?.validationId) {
        return true;
    }
    if (!record?.backendValidatedSourceCommitSha) {
        return true;
    }
    if (
        record.metadataScopeFingerprint &&
        state.metadataScopeFingerprint &&
        record.metadataScopeFingerprint !== state.metadataScopeFingerprint
    ) {
        return true;
    }

    return false;
}

export function isLwcActualDeployBlockedState(state) {
    if (!requiresLwcMergePhase(state?.savedComparisonResults)) {
        return { blocked: false, reasons: [] };
    }
    const reasons = [];
    if (isLwcValidationBindingStaleForDeployState(state)) {
        reasons.push('lwc_validation_binding_stale');
    }
    const record = state.lwcValidationBindingRecord;
    if (!record?.validationId) {
        reasons.push('missing_lwc_validation_identity');
    }
    if (!record?.requestedSourceCommitSha) {
        reasons.push('missing_requested_source_commit_evidence');
    }
    if (!record?.backendValidatedSourceCommitSha) {
        reasons.push('missing_backend_validated_commit_evidence');
    }
  if (!state?.lwcLiveCompletion) {
      reasons.push('missing_live_lwc_completion');
  } else {
      const binding = state.lwcValidationBindingRecord;
      const live = state.lwcLiveCompletion;
      if (binding?.lwcMergeSessionId && live.lwcMergeSessionId !== binding.lwcMergeSessionId) {
          reasons.push('publication_session_mismatch');
      }
      if (binding?.publicationId && live.publicationId !== binding.publicationId) {
          reasons.push('publication_identity_mismatch');
      }
  }
  return { blocked: reasons.length > 0, reasons };
}

export function applyLwcFieldsToDeploymentPackage(
    deploymentPackage,
    state,
    { deploymentMode } = {}
) {
    if (!deploymentPackage || typeof deploymentPackage !== 'object') {
        return deploymentPackage;
    }
    if (!requiresLwcMergePhase(state?.savedComparisonResults)) {
        return deploymentPackage;
    }
    const live = state?.lwcLiveCompletion;
    if (!live || !isValidObservedRemoteHeadSha(live.observedRemoteHeadSha)) {
        return deploymentPackage;
    }
    if (
        live.publishState !== PUBLISH_STATE.PUBLISHED &&
        live.publishState !== PUBLISH_STATE.NO_CHANGES
    ) {
        return deploymentPackage;
    }

    const manifestDigest =
        live.manifestDigest ||
        live.integrityDigest ||
        readPublicationManifestDigest(live);

    const next = { ...deploymentPackage };
    next.sourceCommitSha = live.observedRemoteHeadSha;
    next.lwcMergePublicationBinding = {
        lwcMergeSessionId: live.lwcMergeSessionId,
        lwcManifestId: live.lwcManifestId,
        publicationId: live.publicationId,
        manifestDigest,
        lwcMergeBindingVersion: state.lwcMergeBindingVersion
    };

    if (deploymentMode === 'DEPLOY') {
        const validationId = state?.lwcValidationBindingRecord?.validationId;
        if (validationId) {
            next.validatedValidationId = validationId;
        }
    }

    return next;
}

export function buildDeploymentBindingMetadata({
    validationStartContext,
    validationId,
    mergeBindingVersion,
    lwcMergeBindingVersion,
    lwcValidationBindingVersion,
    requestedSourceCommitSha,
    backendValidatedSourceCommitSha
}) {
    const ctx = validationStartContext || {};
    return {
        version: 1,
        validationId: validationId || null,
        mergeBindingVersionAtValidation:
            mergeBindingVersion ?? ctx.mergeBindingVersion ?? null,
        lwcMergeBindingVersionAtValidation:
            lwcMergeBindingVersion ?? ctx.lwcMergeBindingVersion ?? null,
        lwcValidationBindingVersion: lwcValidationBindingVersion ?? null,
        requestedSourceCommitSha: requestedSourceCommitSha || ctx.requestedSourceCommitSha || null,
        backendValidatedSourceCommitSha: backendValidatedSourceCommitSha || null,
        lwcMergeSessionId: ctx.lwcMergeSessionId || null,
        lwcManifestId: ctx.lwcManifestId || null,
        publicationId: ctx.publicationId || null,
        manifestDigest: ctx.manifestDigest || null,
        metadataScopeFingerprint: ctx.metadataScopeFingerprint || null,
        comparisonId: ctx.comparisonId || null,
        deploymentPlanId: ctx.deploymentPlanId || null,
        validationRequestGeneration: ctx.validationRequestGeneration ?? null
    };
}

export function embedBindingMetadataInValidationSnapshot(response, metadata) {
    if (!response || typeof response !== 'object' || !metadata) {
        return response;
    }
    return {
        ...response,
        [DEPLOYMENT_BINDING_METADATA_KEY]: metadata
    };
}

export function extractBindingMetadataFromValidationSnapshot(response) {
    if (!response || typeof response !== 'object') {
        return null;
    }
    return response[DEPLOYMENT_BINDING_METADATA_KEY] || null;
}

export const LWC_BACKEND_BINDING_STATUS = {
    COMPLETED: 'COMPLETED',
    BLOCKED: 'BLOCKED'
};

export const CHECK_ONLY_VALIDATION_MODE = 'CHECK_ONLY';

function uniqueValidShas(values) {
    const normalized = (values || [])
        .map((value) => String(value || '').trim())
        .filter((value) => isValidObservedRemoteHeadSha(value));
    return [...new Set(normalized)];
}

export function resolveAuthoritativeValidatedSourceCommitSha(
    pollEnvelope,
    validationResult
) {
    const binding = validationResult?.lwcValidationBinding;
    const candidates = uniqueValidShas([
        pollEnvelope?.validatedSourceCommitSha,
        validationResult?.validatedSourceCommitSha,
        binding?.validatedSourceCommitSha
    ]);
    if (candidates.length === 0) {
        return { sha: null, contradictory: false };
    }
    if (candidates.length > 1) {
        return { sha: null, contradictory: true };
    }
    return { sha: candidates[0], contradictory: false };
}

export function evaluateAuthoritativeLwcValidationBinding({
    pollEnvelope,
    validationResult,
    validationStartContext,
    completedValidationId,
    state,
    checkOnlySuccess
}) {
    const reasons = [];
    const preflight = shouldEstablishLwcValidationBinding({
        checkOnlySuccess,
        validationStartContext,
        state,
        completedValidationId
    });
    if (!preflight.establish) {
        return { establish: false, reasons: [preflight.reason], record: null };
    }

    const ctx = validationStartContext;
    const binding = validationResult?.lwcValidationBinding;
    const readiness = validationResult?.deploymentReadiness || {};
    const checkOnly = validationResult?.checkOnlyDeployment || {};

    if (pollEnvelope?.success === false) {
        reasons.push('poll_success_false');
    }
    if (
        pollEnvelope?.validationId &&
        completedValidationId &&
        pollEnvelope.validationId !== completedValidationId
    ) {
        reasons.push('validation_id_mismatch');
    }
    if (validationResult?.success === false) {
        reasons.push('result_success_false');
    }
    if (checkOnlySuccess !== true) {
        reasons.push('check_only_not_successful');
    }
    if (checkOnly.executed !== true) {
        reasons.push('check_only_not_executed');
    }
    if (readiness.canDeploy !== true) {
        reasons.push('deployment_readiness_not_can_deploy');
    }
    if (!binding || typeof binding !== 'object') {
        reasons.push('missing_lwc_validation_binding');
    } else {
        if (binding.status === LWC_BACKEND_BINDING_STATUS.BLOCKED) {
            reasons.push('lwc_validation_binding_blocked');
        }
        if (binding.status !== LWC_BACKEND_BINDING_STATUS.COMPLETED) {
            reasons.push('lwc_validation_binding_not_completed');
        }
        if (binding.validationMode !== CHECK_ONLY_VALIDATION_MODE) {
            reasons.push('invalid_validation_mode');
        }
        if (
            ctx.lwcMergeSessionId &&
            binding.lwcMergeSessionId !== ctx.lwcMergeSessionId
        ) {
            reasons.push('binding_session_mismatch');
        }
        if (ctx.lwcManifestId && binding.lwcManifestId !== ctx.lwcManifestId) {
            reasons.push('binding_manifest_mismatch');
        }
        if (ctx.publicationId && binding.publicationId !== ctx.publicationId) {
            reasons.push('binding_publication_mismatch');
        }
        if (ctx.manifestDigest && binding.manifestDigest !== ctx.manifestDigest) {
            reasons.push('binding_digest_mismatch');
        }
        if (
            ctx.lwcMergeBindingVersion != null &&
            Number(binding.lwcMergeBindingVersion) !==
                Number(ctx.lwcMergeBindingVersion)
        ) {
            reasons.push('binding_version_mismatch');
        }
    }

    const shaResolution = resolveAuthoritativeValidatedSourceCommitSha(
        pollEnvelope,
        validationResult
    );
    if (shaResolution.contradictory) {
        reasons.push('contradictory_validated_sha');
    }
    if (!shaResolution.sha) {
        reasons.push('missing_or_malformed_validated_sha');
    } else if (
        ctx.requestedSourceCommitSha &&
        shaResolution.sha !== ctx.requestedSourceCommitSha
    ) {
        reasons.push('validated_sha_mismatch_requested');
    }

    if (reasons.length > 0) {
        return { establish: false, reasons, record: null };
    }

    const record = {
        validationId: completedValidationId,
        requestedSourceCommitSha: ctx.requestedSourceCommitSha,
        backendValidatedSourceCommitSha: shaResolution.sha,
        metadataScopeFingerprint: ctx.metadataScopeFingerprint,
        lwcMergeSessionId: ctx.lwcMergeSessionId,
        lwcManifestId: ctx.lwcManifestId,
        publicationId: ctx.publicationId,
        manifestDigest: ctx.manifestDigest,
        validationRequestGeneration: ctx.validationRequestGeneration,
        lwcMergeBindingVersionAtValidation: ctx.lwcMergeBindingVersion
    };

    return { establish: true, reasons: [], record };
}

export function shouldEstablishLwcValidationBinding({
    checkOnlySuccess,
    validationStartContext,
    state,
    completedValidationId
}) {
    if (checkOnlySuccess !== true) {
        return { establish: false, reason: 'validation_not_successful' };
    }
    if (!completedValidationId) {
        return { establish: false, reason: 'missing_validation_id' };
    }
    if (!validationStartContext) {
        return { establish: false, reason: 'missing_start_context' };
    }
    if (!validationStartContext.lwcMergeRequired) {
        return { establish: false, reason: 'lwc_not_required' };
    }
    if (!validationStartContextMatchesActivePlan(validationStartContext, state)) {
        return { establish: false, reason: 'stale_plan_context' };
    }
    if (
        !validationStartContextMatchesLivePublication(validationStartContext, state)
    ) {
        return { establish: false, reason: 'stale_publication_context' };
    }
    return { establish: true, reason: null };
}