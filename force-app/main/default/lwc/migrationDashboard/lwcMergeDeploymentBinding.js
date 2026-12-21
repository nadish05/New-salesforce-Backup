/**
 * Phase 7.2 — LWC validation binding, package contract, and deploy guards (pure).
 */

import { requiresLwcMergePhase } from './lwcMergeEligibility';
import { shouldEnforcePublicationRecovery } from './publicationRecoveryModel';
import { usesSimplifiedGitWorkspaceHandoff } from './preparedSourceHandoff';
import {
    isCombinedSourceRecoveryGrantActive,
    readCombinedSourceRecoveryRecord,
    requiresCombinedSourceLwcPublicationTransport,
    requiresCombinedSourceRecoveryVerification,
    resolveEffectiveReadinessSuspension
} from './combinedSourceRecovery';
import {
    applyDeploymentPackageSourceTransport,
    isOrdinaryCommitPinDeploymentEligible,
    isRestoredSourceDeploymentEligible,
    readOrdinaryCommitPinDeployValidationId,
    readRestoredSourceDeployValidationId,
    readRestoredSourceValidationBinding,
    readVerifiedPostRevertSourceCommitSha,
    requiresRestoredSourceBinding,
    resolveRestoredSourceCommitSha,
    validationStartContextMatchesRestoredSource
} from './restoredSourceAdmission';
import {
    PUBLISH_STATE,
    REVERT_STATE,
    VERIFICATION_SCOPE,
    isValidObservedRemoteHeadSha,
    readPublicationManifestDigest,
    shouldInvalidateLwcCompletionFromPublicationState
} from 'c/lwcMergePublicationModel';

export const DEPLOYMENT_BINDING_METADATA_KEY = 'deploymentBindingMetadata';

/**
 * Apex manifest binding is required only after participatory completion.
 */
export function requiresApexManifestBinding(state) {
    if (isOrdinaryCommitPinDeploymentEligible(state)) {
        return false;
    }
    return state?.mergePhaseStatus === 'COMPLETE';
}

/**
 * Publication-risk indicators that block unbound deployment even when phase is SKIPPED.
 */
export function usesSimplifiedLwcGitHandoff(state) {
    return usesSimplifiedGitWorkspaceHandoff(state);
}

export function hasLwcPublicationSafetyBlock(state) {
    if (!requiresLwcMergePhase(state?.savedComparisonResults)) {
        return false;
    }
    if (state?.lwcGitMutationInFlight === true) {
        return true;
    }
    if (
        state?.lwcDeploymentReadinessSuspended === true &&
        state?.lwcMergePhaseStatus !== 'COMPLETE' &&
        state?.stage4SubPhase === 'MERGE'
    ) {
        return true;
    }
    if (state?.lwcMergePhaseStatus === 'BLOCKED_INSPECTION') {
        return true;
    }
    if (state?.stage4SubPhase === 'SELECT') {
        return true;
    }
    if (
        shouldEnforcePublicationRecovery(state) &&
        !usesSimplifiedLwcGitHandoff(state)
    ) {
        return true;
    }

    if (state?.lwcMergePhaseStatus === 'SKIPPED') {
        if (state?.lwcLiveCompletion) {
            return true;
        }
        if (state?.lwcPersistedEnvelope) {
            return true;
        }
        const hydration = state?.lwcPersistedHydration;
        if (hydration?.suppressAutoSessionCreate === true) {
            return true;
        }
        if (hydration?.complete === true) {
            return true;
        }
        return false;
    }

    if (
        state?.lwcMergePhaseStatus === 'COMPLETE' &&
        !state?.lwcLiveCompletion
    ) {
        if (usesSimplifiedGitWorkspaceHandoff(state)) {
            return false;
        }
        return true;
    }

    const live = state?.lwcLiveCompletion;
    if (live && state?.lwcMergePhaseStatus !== 'SKIPPED') {
        if (
            live.publishState !== PUBLISH_STATE.PUBLISHED &&
            live.publishState !== PUBLISH_STATE.NO_CHANGES
        ) {
            return true;
        }
        if (!isValidObservedRemoteHeadSha(live.observedRemoteHeadSha)) {
            return true;
        }
    }

    return false;
}

/**
 * Eligible LWC metadata declined before any session; no publication evidence.
 */
export function isLwcSafelySkippedForUnboundDeployment(state) {
    if (!requiresLwcMergePhase(state?.savedComparisonResults)) {
        return true;
    }
    if (state?.lwcMergePhaseStatus !== 'SKIPPED') {
        return false;
    }
    return !hasLwcPublicationSafetyBlock(state);
}

/**
 * Bound deployment path required (distinct from metadata eligibility).
 */
export function requiresLwcPublicationBinding(state) {
    if (!requiresLwcMergePhase(state?.savedComparisonResults)) {
        return false;
    }
    if (isOrdinaryCommitPinDeploymentEligible(state)) {
        return false;
    }
    if (requiresRestoredSourceBinding(state)) {
        return true;
    }
    if (isLwcSafelySkippedForUnboundDeployment(state)) {
        return false;
    }
    if (requiresCombinedSourceLwcPublicationTransport(state)) {
        return true;
    }
    if (
        state?.lwcMergePhaseStatus === 'COMPLETE' &&
        usesSimplifiedGitWorkspaceHandoff(state)
    ) {
        return false;
    }
    if (state?.lwcMergePhaseStatus === 'COMPLETE') {
        return true;
    }
    if (state?.lwcLiveCompletion) {
        return true;
    }
    if (state?.lwcPersistedHydration?.complete === true) {
        return true;
    }
    if (state?.lwcPersistedEnvelope) {
        return true;
    }
    return false;
}

export function resolveValidationContextBindingFlags(state) {
    return {
        apexMergeRequired: requiresApexManifestBinding(state),
        lwcMergeRequired: requiresLwcPublicationBinding(state)
    };
}

/**
 * Authoritative surviving LWC publication binding for wire transport.
 * Fail closed when identities or digest are incomplete (combined recovery).
 */
export function buildLwcMergePublicationBindingFromLiveCompletion(
    state,
    { requireDigest = false } = {}
) {
    const live = state?.lwcLiveCompletion;
    if (!live || typeof live !== 'object') {
        return null;
    }
    const lwcMergeSessionId = String(live.lwcMergeSessionId || '').trim();
    const lwcManifestId = String(live.lwcManifestId || '').trim();
    const publicationId = String(live.publicationId || '').trim();
    if (!lwcMergeSessionId || !lwcManifestId || !publicationId) {
        return null;
    }
    if (state?.lwcMergeBindingVersion == null) {
        return null;
    }
    const manifestDigest = String(
        live.manifestDigest ||
            live.integrityDigest ||
            readPublicationManifestDigest(live) ||
            ''
    ).trim();
    if (requireDigest && !manifestDigest) {
        return null;
    }
    return {
        lwcMergeSessionId,
        lwcManifestId,
        publicationId,
        manifestDigest,
        lwcMergeBindingVersion: state.lwcMergeBindingVersion
    };
}

/**
 * Bound LWC package / validation SHA — historical B for ordinary bound publish,
 * verified D only when combined recovery grant is active.
 */
export function resolveLwcBoundTransportSourceCommitSha(state) {
    const restoredSha = resolveRestoredSourceCommitSha(state);
    if (restoredSha) {
        return restoredSha;
    }
    if (isOrdinaryCommitPinDeploymentEligible(state)) {
        return readVerifiedPostRevertSourceCommitSha(state);
    }
    const live = state?.lwcLiveCompletion || {};
    if (live.restoredSourceLwcReverted === true) {
        return null;
    }
    const recovery = readCombinedSourceRecoveryRecord(state);
    if (isCombinedSourceRecoveryGrantActive(state, recovery)) {
        return recovery.verifiedDeploymentSourceCommitSha;
    }
    return (
        live.preparedSourceCommitSha ||
        live.observedRemoteHeadSha ||
        null
    );
}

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
    const bindingFlags = resolveValidationContextBindingFlags(state);
    const restoredSourceRequired = isRestoredSourceDeploymentEligible(state);
    const commitPinRequired = isOrdinaryCommitPinDeploymentEligible(state);
    const lwcMergeRequired =
        restoredSourceRequired ||
        commitPinRequired ||
        bindingFlags.lwcMergeRequired;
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
        requestedSourceCommitSha: lwcMergeRequired
            ? resolveLwcBoundTransportSourceCommitSha(state) || null
            : null,
        restoredSourceRequired,
        commitPinRequired,
        combinedSourceVerificationGrantId: isCombinedSourceRecoveryGrantActive(
            state
        )
            ? readCombinedSourceRecoveryRecord(state)?.verificationGrantId ||
              null
            : null,
        apexMergeRequired: bindingFlags.apexMergeRequired,
        lwcMergeRequired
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
    if (context.lwcMergeRequired && context.commitPinRequired !== true) {
        if (context.lwcMergeBindingVersion !== state?.lwcMergeBindingVersion) {
            return false;
        }
    }
    return true;
}

export function validationStartContextMatchesLivePublication(context, state) {
    if (context?.restoredSourceRequired) {
        return validationStartContextMatchesRestoredSource(context, state);
    }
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
        resolveLwcBoundTransportSourceCommitSha(state) !==
            context.requestedSourceCommitSha
    ) {
        return false;
    }
    return true;
}

export function isLwcValidationBindingStaleForDeployState(state) {
    if (isOrdinaryCommitPinDeploymentEligible(state)) {
        if (state?.lwcGitMutationInFlight === true) {
            return true;
        }
        const record = state.lwcValidationBindingRecord;
        if (!record?.validationId) {
            return true;
        }
        const transportSha = String(readVerifiedPostRevertSourceCommitSha(state) || '')
            .trim()
            .toLowerCase();
        const validatedSha = String(record.backendValidatedSourceCommitSha || '')
            .trim()
            .toLowerCase();
        if (transportSha && validatedSha && validatedSha !== transportSha) {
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

    if (!requiresLwcPublicationBinding(state)) {
        return false;
    }

    if (isRestoredSourceDeploymentEligible(state)) {
        if (state?.lwcGitMutationInFlight === true) {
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
        const transportSha = String(resolveRestoredSourceCommitSha(state) || '')
            .trim()
            .toLowerCase();
        const validatedSha = String(record.backendValidatedSourceCommitSha || '')
            .trim()
            .toLowerCase();
        if (transportSha && validatedSha && validatedSha !== transportSha) {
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

    if (state?.lwcGitMutationInFlight === true) {
        return true;
    }
    const readiness = resolveEffectiveReadinessSuspension(state);
    if (readiness.apexSuspended || readiness.lwcSuspended) {
        return true;
    }
    if (!state?.lwcLiveCompletion) {
        if (
            usesSimplifiedGitWorkspaceHandoff(state) &&
            state?.lwcValidationBindingRecord?.validationId &&
            isValidObservedRemoteHeadSha(
                state.lwcValidationBindingRecord?.backendValidatedSourceCommitSha
            )
        ) {
            return false;
        }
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
    if (requiresCombinedSourceRecoveryVerification(state)) {
        const recovery = readCombinedSourceRecoveryRecord(state);
        if (!isCombinedSourceRecoveryGrantActive(state, recovery)) {
            return true;
        }
        const transportSha = String(
            resolveLwcBoundTransportSourceCommitSha(state) || ''
        )
            .trim()
            .toLowerCase();
        const validatedSha = String(record.backendValidatedSourceCommitSha || '')
            .trim()
            .toLowerCase();
        if (transportSha && validatedSha !== transportSha) {
            return true;
        }
        if (
            record.combinedSourceVerificationGrantId &&
            recovery.verificationGrantId !== record.combinedSourceVerificationGrantId
        ) {
            return true;
        }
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
    if (isOrdinaryCommitPinDeploymentEligible(state)) {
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
        return { blocked: reasons.length > 0, reasons };
    }
    if (!requiresLwcPublicationBinding(state)) {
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
      if (
          !isRestoredSourceDeploymentEligible(state) &&
          !isOrdinaryCommitPinDeploymentEligible(state) &&
          (!usesSimplifiedGitWorkspaceHandoff(state) ||
              !state?.lwcValidationBindingRecord?.validationId)
      ) {
          reasons.push('missing_live_lwc_completion');
      }
  } else if (
      !isRestoredSourceDeploymentEligible(state) &&
      !isOrdinaryCommitPinDeploymentEligible(state)
  ) {
      const binding = state.lwcValidationBindingRecord;
      const live = state.lwcLiveCompletion;
      if (binding?.lwcMergeSessionId && live.lwcMergeSessionId !== binding.lwcMergeSessionId) {
          reasons.push('publication_session_mismatch');
      }
      if (binding?.publicationId && live.publicationId !== binding.publicationId) {
          reasons.push('publication_identity_mismatch');
      }
  }
  if (
      requiresCombinedSourceRecoveryVerification(state) &&
      !isRestoredSourceDeploymentEligible(state)
  ) {
      const recovery = readCombinedSourceRecoveryRecord(state);
      if (!isCombinedSourceRecoveryGrantActive(state, recovery)) {
          reasons.push('combined_source_recovery_inactive');
      } else if (
          record?.combinedSourceVerificationGrantId &&
          recovery.verificationGrantId !== record.combinedSourceVerificationGrantId
      ) {
          reasons.push('combined_source_grant_mismatch');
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
    if (
        isRestoredSourceDeploymentEligible(state) ||
        isOrdinaryCommitPinDeploymentEligible(state)
    ) {
        return deploymentPackage;
    }
    if (!requiresLwcPublicationBinding(state)) {
        return deploymentPackage;
    }
    const live = state?.lwcLiveCompletion;
    if (live?.restoredSourceLwcReverted === true) {
        return deploymentPackage;
    }
    const preparedSha = resolveLwcBoundTransportSourceCommitSha(state);
    if (!live || !isValidObservedRemoteHeadSha(preparedSha)) {
        return deploymentPackage;
    }
    if (
        live.publishState !== PUBLISH_STATE.PUBLISHED &&
        live.publishState !== PUBLISH_STATE.NO_CHANGES
    ) {
        return deploymentPackage;
    }

    const combinedTransport = requiresCombinedSourceLwcPublicationTransport(state);
    const next = { ...deploymentPackage };
    next.sourceCommitSha = preparedSha.trim();
    const shouldAttachPublicationBinding =
        live.simplifiedGitWorkspaceHandoff !== true || combinedTransport;
    if (shouldAttachPublicationBinding) {
        const binding = buildLwcMergePublicationBindingFromLiveCompletion(state, {
            requireDigest: combinedTransport
        });
        if (combinedTransport && !binding) {
            return deploymentPackage;
        }
        if (binding) {
            next.lwcMergePublicationBinding = binding;
        } else if (live.simplifiedGitWorkspaceHandoff !== true) {
            const manifestDigest =
                live.manifestDigest ||
                live.integrityDigest ||
                readPublicationManifestDigest(live);
            next.lwcMergePublicationBinding = {
                lwcMergeSessionId: live.lwcMergeSessionId,
                lwcManifestId: live.lwcManifestId,
                publicationId: live.publicationId,
                manifestDigest,
                lwcMergeBindingVersion: state.lwcMergeBindingVersion
            };
        }
    }

    if (deploymentMode === 'DEPLOY') {
        const validationId = state?.lwcValidationBindingRecord?.validationId;
        if (validationId) {
            next.validatedValidationId = validationId;
        }
    }

    return next;
}

/**
 * Fail-closed admission before validation/deploy transport.
 */
export function assessDeploymentPackageLwcAdmission(
    deploymentPackage,
    state,
    { deploymentMode } = {}
) {
    let pkg = applyDeploymentPackageSourceTransport(deploymentPackage, state, {
        deploymentMode
    });
    const bindingRequired = requiresLwcPublicationBinding(state);
    const restoredSource = isRestoredSourceDeploymentEligible(state);
    const commitPin = isOrdinaryCommitPinDeploymentEligible(state);
    if (!bindingRequired && !commitPin) {
        return {
            admitted: true,
            bindingRequired: false,
            reasons: [],
            package: pkg
        };
    }

    if (!commitPin) {
        pkg = applyLwcFieldsToDeploymentPackage(pkg, state, { deploymentMode });
    }
    const reasons = [];
    const simplified = usesSimplifiedGitWorkspaceHandoff(state);
    const combinedTransport = requiresCombinedSourceLwcPublicationTransport(state);
    const mustIncludePublicationBinding =
        (!restoredSource && !commitPin && !simplified) || combinedTransport;
    if (mustIncludePublicationBinding && !pkg?.lwcMergePublicationBinding) {
        reasons.push('missing_lwc_merge_publication_binding');
    }
    if (restoredSource && !pkg?.restoredSourceAdmission?.requested) {
        reasons.push('missing_restored_source_admission');
    }
    if (commitPin && pkg?.restoredSourceAdmission) {
        reasons.push('stale_restored_source_on_commit_pin_package');
    }
    if (commitPin && pkg?.lwcMergePublicationBinding) {
        reasons.push('stale_lwc_binding_on_commit_pin_package');
    }
    if (commitPin && pkg?.apexMergeManifest) {
        reasons.push('stale_apex_manifest_on_commit_pin_package');
    }
    if (!isValidObservedRemoteHeadSha(pkg?.sourceCommitSha)) {
        reasons.push('missing_or_invalid_source_commit_sha');
    }
    if (deploymentMode === 'DEPLOY') {
        if (restoredSource) {
            if (!readRestoredSourceDeployValidationId(state)) {
                reasons.push('missing_or_mismatched_restored_validation_binding');
            } else if (!pkg?.validatedValidationId) {
                reasons.push('missing_validated_validation_id');
            }
        } else if (commitPin) {
            if (!readOrdinaryCommitPinDeployValidationId(state)) {
                reasons.push('missing_or_mismatched_commit_pin_validation_binding');
            } else if (!pkg?.validatedValidationId) {
                reasons.push('missing_validated_validation_id');
            }
        } else if (!pkg?.validatedValidationId) {
            reasons.push('missing_validated_validation_id');
        }
    }

    if (reasons.length > 0) {
        return {
            admitted: false,
            bindingRequired: true,
            reasons,
            package: pkg
        };
    }

    return {
        admitted: true,
        bindingRequired: true,
        reasons: [],
        package: pkg
    };
}

export function buildDeploymentBindingMetadata({
    validationStartContext,
    validationId,
    mergeBindingVersion,
    lwcMergeBindingVersion,
    lwcValidationBindingVersion,
    requestedSourceCommitSha,
    backendValidatedSourceCommitSha,
    combinedSourceVerificationGrantId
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
        validationRequestGeneration: ctx.validationRequestGeneration ?? null,
        combinedSourceVerificationGrantId:
            combinedSourceVerificationGrantId ||
            ctx.combinedSourceVerificationGrantId ||
            null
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
    const restoredBinding = validationResult?.restoredSourceValidationBinding;
    const candidates = uniqueValidShas([
        pollEnvelope?.validatedSourceCommitSha,
        validationResult?.validatedSourceCommitSha,
        binding?.validatedSourceCommitSha,
        restoredBinding?.validatedSourceCommitSha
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
    const restoredBinding = ctx?.restoredSourceRequired
        ? readRestoredSourceValidationBinding(validationResult)
        : null;
    const binding =
        restoredBinding || validationResult?.lwcValidationBinding;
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
    if (ctx.restoredSourceRequired) {
        if (!restoredBinding || typeof restoredBinding !== 'object') {
            reasons.push('missing_restored_source_validation_binding');
        }
    } else if (ctx.commitPinRequired) {
        if (binding?.status === LWC_BACKEND_BINDING_STATUS.BLOCKED) {
            reasons.push('lwc_validation_binding_blocked');
        }
    } else if (!binding || typeof binding !== 'object') {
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
        if (!ctx.restoredSourceRequired && !ctx.commitPinRequired) {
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
        lwcMergeBindingVersionAtValidation: ctx.lwcMergeBindingVersion,
        combinedSourceVerificationGrantId:
            ctx.combinedSourceVerificationGrantId || null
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
    if (validationStartContext.restoredSourceRequired) {
        if (
            !validationStartContextMatchesRestoredSource(
                validationStartContext,
                state
            )
        ) {
            return { establish: false, reason: 'stale_restored_source_context' };
        }
        return { establish: true, reason: null };
    }
    if (validationStartContext.commitPinRequired) {
        const pinSha = readVerifiedPostRevertSourceCommitSha(state);
        if (
            !pinSha ||
            validationStartContext.requestedSourceCommitSha !== pinSha ||
            !isOrdinaryCommitPinDeploymentEligible(state)
        ) {
            return { establish: false, reason: 'stale_commit_pin_context' };
        }
        return { establish: true, reason: null };
    }
    if (
        !validationStartContextMatchesLivePublication(validationStartContext, state)
    ) {
        return { establish: false, reason: 'stale_publication_context' };
    }
    return { establish: true, reason: null };
}