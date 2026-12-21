/**
 * Restored-source deployment admission — post-confirmed Git revert workflows.
 */

import { isValidObservedRemoteHeadSha } from 'c/lwcMergePublicationModel';
import { requiresApexMergePhase } from './apexMergeEligibility';
import { requiresLwcMergePhase } from './lwcMergeEligibility';
import { mergePhaseSkipped } from './preparedSourceHandoff';
import {
    isApexManifestDeploymentEvidenceSuperseded,
    resolveHistoricalApexMergeSessionId
} from './apexPublicationLifecycle';
import { readPersistedLwcPublicationRevertState } from './restoredSourceReloadRecovery';

export const RESTORED_SOURCE_ROLE = {
    REVERTED: 'REVERTED',
    SURVIVING_PUBLICATION: 'SURVIVING_PUBLICATION',
    SKIPPED: 'SKIPPED'
};

export function resolveApexRestoredSourceRole(state) {
    if (!requiresApexMergePhase(state?.savedComparisonResults)) {
        return null;
    }
    if (mergePhaseSkipped(state?.mergePhaseStatus)) {
        return RESTORED_SOURCE_ROLE.SKIPPED;
    }
    const manifest = state?.apexMergeManifest;
    const reverted =
        state?.apexPublicationReverted === true ||
        isApexManifestDeploymentEvidenceSuperseded(manifest);
    if (reverted) {
        return RESTORED_SOURCE_ROLE.REVERTED;
    }
    if (state?.mergePhaseStatus === 'COMPLETE') {
        return RESTORED_SOURCE_ROLE.SURVIVING_PUBLICATION;
    }
    return null;
}

export function resolveLwcRestoredSourceRole(state) {
    if (!requiresLwcMergePhase(state?.savedComparisonResults)) {
        return null;
    }
    if (mergePhaseSkipped(state?.lwcMergePhaseStatus)) {
        return RESTORED_SOURCE_ROLE.SKIPPED;
    }
    const live = state?.lwcLiveCompletion;
    if (live?.deploymentEvidenceSuperseded === true) {
        if (live.restoredSourceLwcReverted === true) {
            return RESTORED_SOURCE_ROLE.REVERTED;
        }
        if (live.apexCascadeSupersededOnly === true) {
            return RESTORED_SOURCE_ROLE.SURVIVING_PUBLICATION;
        }
        return RESTORED_SOURCE_ROLE.REVERTED;
    }
    if (
        state?.lwcMergePhaseStatus === 'COMPLETE' &&
        live &&
        live.historicalPublicationOnly !== true &&
        live.deploymentEvidenceSuperseded !== true
    ) {
        return RESTORED_SOURCE_ROLE.SURVIVING_PUBLICATION;
    }
    return null;
}

export const CONFIRMED_REVERT_GUIDANCE_READY =
    'Publication was reverted. You can validate and deploy the restored source content or re-merge if required.';

export const CONFIRMED_REVERT_GUIDANCE_VERIFICATION_REQUIRED =
    'Publication was reverted. Restored source verification is required before deployment.';

export function isRevertDeploymentEligibilityEstablished(state) {
    return (
        isRestoredSourceDeploymentEligible(state) ||
        isOrdinaryCommitPinDeploymentEligible(state)
    );
}

export function buildConfirmedRevertGuidanceMessage(state) {
    return isRevertDeploymentEligibilityEstablished(state)
        ? CONFIRMED_REVERT_GUIDANCE_READY
        : CONFIRMED_REVERT_GUIDANCE_VERIFICATION_REQUIRED;
}

export function resolveConfirmedApexPublicationReverted(state) {
    if (!requiresApexMergePhase(state?.savedComparisonResults)) {
        return false;
    }
    if (mergePhaseSkipped(state?.mergePhaseStatus)) {
        return false;
    }
    if (state?.apexPublicationReverted !== true) {
        return false;
    }
    if (state?.apexRevertManifestPersistencePending === true) {
        return false;
    }
    if (state?.apexManifestPersistenceUncertain === true) {
        return false;
    }
    return true;
}

function lwcLiveCompletionRepresentsActivePublication(live) {
    if (!live || typeof live !== 'object') {
        return false;
    }
    if (live.restoredSourceLwcReverted === true) {
        return false;
    }
    if (
        live.deploymentEvidenceSuperseded === true ||
        live.historicalPublicationOnly === true ||
        live.apexCascadeSupersededOnly === true
    ) {
        return false;
    }
    return Boolean(live.lwcMergeSessionId);
}

export function resolveConfirmedLwcPublicationReverted(state) {
    if (!requiresLwcMergePhase(state?.savedComparisonResults)) {
        return false;
    }
    if (mergePhaseSkipped(state?.lwcMergePhaseStatus)) {
        return false;
    }
    const live = state?.lwcLiveCompletion;
    if (live?.restoredSourceLwcReverted === true) {
        return true;
    }
    if (lwcLiveCompletionRepresentsActivePublication(live)) {
        return false;
    }
    return readPersistedLwcPublicationRevertState(state?.lwcPersistedEnvelope);
}

export function resolveApexMergeStepDisplayStatus(state) {
    if (!requiresApexMergePhase(state?.savedComparisonResults)) {
        return 'NOT_REQUIRED';
    }
    if (mergePhaseSkipped(state?.mergePhaseStatus)) {
        return 'SKIPPED';
    }
    const phase = state?.mergePhaseStatus;
    if (
        phase === 'IN_PROGRESS' ||
        phase === 'BLOCKED_INSPECTION' ||
        phase === 'PENDING_APEX'
    ) {
        return phase;
    }
    if (resolveConfirmedApexPublicationReverted(state)) {
        return 'REVERTED';
    }
    if (phase === 'COMPLETE') {
        return 'COMPLETE';
    }
    return phase || 'IN_PROGRESS';
}

export function resolveLwcMergeStepDisplayStatus(state) {
    if (!requiresLwcMergePhase(state?.savedComparisonResults)) {
        return 'NOT_REQUIRED';
    }
    if (mergePhaseSkipped(state?.lwcMergePhaseStatus)) {
        return 'SKIPPED';
    }
    const phase = state?.lwcMergePhaseStatus;
    if (phase === 'IN_PROGRESS' || phase === 'BLOCKED_INSPECTION') {
        return phase;
    }
    if (resolveConfirmedLwcPublicationReverted(state)) {
        return 'REVERTED';
    }
    if (
        resolveLwcRestoredSourceRole(state) ===
        RESTORED_SOURCE_ROLE.SURVIVING_PUBLICATION
    ) {
        return 'COMPLETE';
    }
    if (phase === 'COMPLETE') {
        return 'COMPLETE';
    }
    return phase || 'IN_PROGRESS';
}

function wireRestoredSourceSkippedSide() {
    return { role: RESTORED_SOURCE_ROLE.SKIPPED };
}

function wireRestoredSourceApexSide(role, state) {
    if (role === RESTORED_SOURCE_ROLE.SKIPPED) {
        return wireRestoredSourceSkippedSide();
    }
    return {
        role,
        mergeSessionId:
            state?.mergeSessionId ||
            resolveHistoricalApexMergeSessionId(
                state?.apexMergeManifest,
                state?.mergeSessionId
            ) ||
            null,
        mergeManifestId:
            state?.apexMergeManifest?.mergeManifestId ||
            state?.apexMergeManifest?.manifestId ||
            null
    };
}

function wireRestoredSourceLwcSide(role, state) {
    if (role === RESTORED_SOURCE_ROLE.SKIPPED) {
        return wireRestoredSourceSkippedSide();
    }
    const live = state?.lwcLiveCompletion;
    return {
        role,
        lwcMergeSessionId:
            live?.lwcMergeSessionId || state?.lwcMergeSessionId || null,
        lwcManifestId: live?.lwcManifestId || state?.lwcManifestId || null
    };
}

export function buildRestoredSourceAdmissionBlock(state) {
    const apexApplicable = requiresApexMergePhase(state?.savedComparisonResults);
    const lwcApplicable = requiresLwcMergePhase(state?.savedComparisonResults);
    if (!apexApplicable && !lwcApplicable) {
        return null;
    }

    const apexResolved = apexApplicable
        ? resolveApexRestoredSourceRole(state)
        : RESTORED_SOURCE_ROLE.SKIPPED;
    const lwcResolved = lwcApplicable
        ? resolveLwcRestoredSourceRole(state)
        : RESTORED_SOURCE_ROLE.SKIPPED;

    if (
        apexApplicable &&
        !mergePhaseSkipped(state?.mergePhaseStatus) &&
        apexResolved == null
    ) {
        return null;
    }
    if (
        lwcApplicable &&
        !mergePhaseSkipped(state?.lwcMergePhaseStatus) &&
        lwcResolved == null
    ) {
        return null;
    }

    const apexWireRole = apexApplicable
        ? apexResolved
        : RESTORED_SOURCE_ROLE.SKIPPED;
    const lwcWireRole = lwcApplicable
        ? lwcResolved
        : RESTORED_SOURCE_ROLE.SKIPPED;

    if (apexWireRole == null || lwcWireRole == null) {
        return null;
    }

    const roles = [apexWireRole, lwcWireRole];
    if (!roles.includes(RESTORED_SOURCE_ROLE.REVERTED)) {
        return null;
    }

    return {
        requested: true,
        apex: wireRestoredSourceApexSide(apexWireRole, state),
        lwc: wireRestoredSourceLwcSide(lwcWireRole, state)
    };
}

export function isFreshRestoredSourceVerificationEvidence(evidence = {}) {
    if (evidence?.freshRemoteVerification !== true) {
        return false;
    }
    if (evidence?.idempotent === true) {
        return false;
    }
    return isValidObservedRemoteHeadSha(evidence?.observedRemoteHeadSha);
}

export function buildRestoredSourceAdmissionContext(state, evidence = {}) {
    const admission = buildRestoredSourceAdmissionBlock(state);
    if (!admission) {
        return null;
    }
    if (!isFreshRestoredSourceVerificationEvidence(evidence)) {
        return null;
    }
    if (evidence?.salesforcePersistenceConfirmed !== true) {
        return null;
    }
    if (state?.apexRevertManifestPersistencePending === true) {
        return null;
    }
    if (state?.apexManifestPersistenceUncertain === true) {
        return null;
    }
    if (state?.lwcGitMutationInFlight === true) {
        return null;
    }

    return {
        requested: true,
        verifiedSourceCommitSha: String(evidence.observedRemoteHeadSha).trim(),
        freshRemoteVerification: true,
        salesforcePersistenceConfirmed: true,
        admission
    };
}

export function readRestoredSourceAdmissionContext(state) {
    return state?.restoredSourceAdmissionContext || null;
}

export function admissionRequiresRestoredSourceWireTransport(admission) {
    if (!admission || typeof admission !== 'object') {
        return false;
    }
    return (
        admission.apex?.role === RESTORED_SOURCE_ROLE.SURVIVING_PUBLICATION ||
        admission.lwc?.role === RESTORED_SOURCE_ROLE.SURVIVING_PUBLICATION
    );
}

export function isFullRevertWithoutSurvivingPublication(state) {
    const admission = buildRestoredSourceAdmissionBlock(state);
    if (!admission) {
        return false;
    }
    const roles = [admission.apex?.role, admission.lwc?.role];
    if (!roles.includes(RESTORED_SOURCE_ROLE.REVERTED)) {
        return false;
    }
    return !admissionRequiresRestoredSourceWireTransport(admission);
}

export function readVerifiedPostRevertSourceCommitSha(state) {
    const ctx = readRestoredSourceAdmissionContext(state);
    if (
        ctx?.freshRemoteVerification === true &&
        ctx?.salesforcePersistenceConfirmed === true &&
        isValidObservedRemoteHeadSha(ctx?.verifiedSourceCommitSha)
    ) {
        return String(ctx.verifiedSourceCommitSha).trim();
    }
    return null;
}

export function isOrdinaryCommitPinDeploymentEligible(state) {
    if (state?.apexRevertManifestPersistencePending === true) {
        return false;
    }
    if (state?.apexManifestPersistenceUncertain === true) {
        return false;
    }
    if (state?.lwcGitMutationInFlight === true) {
        return false;
    }
    if (!isFullRevertWithoutSurvivingPublication(state)) {
        return false;
    }
    const ctx = readRestoredSourceAdmissionContext(state);
    if (
        !ctx ||
        ctx.freshRemoteVerification !== true ||
        ctx.salesforcePersistenceConfirmed !== true
    ) {
        return false;
    }
    if (!readVerifiedPostRevertSourceCommitSha(state)) {
        return false;
    }
    return true;
}

export function readOrdinaryCommitPinDeployValidationId(state) {
    if (!isOrdinaryCommitPinDeploymentEligible(state)) {
        return null;
    }
    const pinSha = readVerifiedPostRevertSourceCommitSha(state);
    const record = state?.lwcValidationBindingRecord;
    if (!record?.validationId) {
        return null;
    }
    const verifiedSha = String(pinSha || '')
        .trim()
        .toLowerCase();
    const requestedSha = String(record.requestedSourceCommitSha || '')
        .trim()
        .toLowerCase();
    const validatedSha = String(record.backendValidatedSourceCommitSha || '')
        .trim()
        .toLowerCase();
    if (!validatedSha) {
        return null;
    }
    if (verifiedSha && requestedSha && requestedSha !== verifiedSha) {
        return null;
    }
    if (verifiedSha && validatedSha && validatedSha !== verifiedSha) {
        return null;
    }
    if (
        record.metadataScopeFingerprint &&
        state?.metadataScopeFingerprint &&
        record.metadataScopeFingerprint !== state.metadataScopeFingerprint
    ) {
        return null;
    }
    return record.validationId;
}

export function applyOrdinaryCommitPinnedPostRevertToDeploymentPackage(
    deploymentPackage,
    state,
    { deploymentMode } = {}
) {
    if (!deploymentPackage || typeof deploymentPackage !== 'object') {
        return deploymentPackage;
    }
    if (!isOrdinaryCommitPinDeploymentEligible(state)) {
        return deploymentPackage;
    }
    const sha = readVerifiedPostRevertSourceCommitSha(state);
    const next = { ...deploymentPackage };
    next.sourceCommitSha = sha;
    delete next.restoredSourceAdmission;
    delete next.lwcMergePublicationBinding;
    delete next.combinedSourceRecovery;
    delete next.apexMergeManifest;
    if (state?.selectedComparison) {
        next.comparisonId = state.selectedComparison;
    }
    if (state?.currentDeploymentPlanId) {
        next.deploymentPlanId = state.currentDeploymentPlanId;
    }
    if (deploymentMode === 'DEPLOY') {
        const validationId = readOrdinaryCommitPinDeployValidationId(state);
        if (validationId) {
            next.validatedValidationId = validationId;
        }
    }
    return next;
}

export function applyDeploymentPackageSourceTransport(
    deploymentPackage,
    state,
    options = {}
) {
    if (isRestoredSourceDeploymentEligible(state)) {
        return applyRestoredSourceAdmissionToDeploymentPackage(
            deploymentPackage,
            state,
            options
        );
    }
    if (isOrdinaryCommitPinDeploymentEligible(state)) {
        return applyOrdinaryCommitPinnedPostRevertToDeploymentPackage(
            deploymentPackage,
            state,
            options
        );
    }
    return deploymentPackage;
}

export function isRestoredSourceDeploymentEligible(state) {
    const ctx = readRestoredSourceAdmissionContext(state);
    if (!ctx?.requested || !ctx?.admission) {
        return false;
    }
    if (!isValidObservedRemoteHeadSha(ctx.verifiedSourceCommitSha)) {
        return false;
    }
    const apexRole = ctx.admission?.apex?.role;
    const lwcRole = ctx.admission?.lwc?.role;
    if (!apexRole || !lwcRole) {
        return false;
    }
    if (
        ![
            RESTORED_SOURCE_ROLE.REVERTED,
            RESTORED_SOURCE_ROLE.SURVIVING_PUBLICATION,
            RESTORED_SOURCE_ROLE.SKIPPED
        ].includes(apexRole) ||
        ![
            RESTORED_SOURCE_ROLE.REVERTED,
            RESTORED_SOURCE_ROLE.SURVIVING_PUBLICATION,
            RESTORED_SOURCE_ROLE.SKIPPED
        ].includes(lwcRole)
    ) {
        return false;
    }
    if (![apexRole, lwcRole].includes(RESTORED_SOURCE_ROLE.REVERTED)) {
        return false;
    }
    if (ctx.salesforcePersistenceConfirmed !== true) {
        return false;
    }
    if (!admissionRequiresRestoredSourceWireTransport(ctx.admission)) {
        return false;
    }
    return true;
}

export function requiresRestoredSourceBinding(state) {
    return isRestoredSourceDeploymentEligible(state);
}

export function resolveRestoredSourceCommitSha(state) {
    if (!isRestoredSourceDeploymentEligible(state)) {
        return null;
    }
    return readRestoredSourceAdmissionContext(state).verifiedSourceCommitSha;
}

export function readRestoredSourceDeployValidationId(state) {
    if (!isRestoredSourceDeploymentEligible(state)) {
        return null;
    }
    const ctx = readRestoredSourceAdmissionContext(state);
    const record = state?.lwcValidationBindingRecord;
    if (!record?.validationId) {
        return null;
    }
    const verifiedSha = String(ctx?.verifiedSourceCommitSha || '')
        .trim()
        .toLowerCase();
    const requestedSha = String(record.requestedSourceCommitSha || '')
        .trim()
        .toLowerCase();
    const validatedSha = String(record.backendValidatedSourceCommitSha || '')
        .trim()
        .toLowerCase();
    if (!validatedSha) {
        return null;
    }
    if (verifiedSha && requestedSha && requestedSha !== verifiedSha) {
        return null;
    }
    if (verifiedSha && validatedSha && validatedSha !== verifiedSha) {
        return null;
    }
    if (
        state?.lwcValidationBindingVersion != null &&
        state?.lwcMergeBindingVersion != null &&
        state.lwcValidationBindingVersion !== state.lwcMergeBindingVersion
    ) {
        return null;
    }
    if (
        record.metadataScopeFingerprint &&
        state?.metadataScopeFingerprint &&
        record.metadataScopeFingerprint !== state.metadataScopeFingerprint
    ) {
        return null;
    }
    return record.validationId;
}

export function applyRestoredSourceAdmissionToDeploymentPackage(
    deploymentPackage,
    state,
    { deploymentMode } = {}
) {
    if (!deploymentPackage || typeof deploymentPackage !== 'object') {
        return deploymentPackage;
    }
    if (!isRestoredSourceDeploymentEligible(state)) {
        return deploymentPackage;
    }
    const ctx = readRestoredSourceAdmissionContext(state);
    const next = { ...deploymentPackage };
    next.sourceCommitSha = ctx.verifiedSourceCommitSha;
    next.restoredSourceAdmission = {
        requested: true,
        apex: { ...ctx.admission.apex },
        lwc: { ...ctx.admission.lwc }
    };
    if (ctx.admission.apex?.role === RESTORED_SOURCE_ROLE.SKIPPED) {
        delete next.apexMergeManifest;
    }
    if (next.lwcMergePublicationBinding) {
        delete next.lwcMergePublicationBinding;
    }
    if (next.combinedSourceRecovery) {
        delete next.combinedSourceRecovery;
    }
    if (state?.selectedComparison) {
        next.comparisonId = state.selectedComparison;
    }
    if (state?.currentDeploymentPlanId) {
        next.deploymentPlanId = state.currentDeploymentPlanId;
    }
    if (deploymentMode === 'DEPLOY') {
        const validationId = readRestoredSourceDeployValidationId(state);
        if (validationId) {
            next.validatedValidationId = validationId;
        }
    }
    return next;
}

export function validationStartContextMatchesRestoredSource(context, state) {
    if (!context?.restoredSourceRequired) {
        return true;
    }
    const ctx = readRestoredSourceAdmissionContext(state);
    if (!ctx?.admission) {
        return false;
    }
    if (context.requestedSourceCommitSha !== ctx.verifiedSourceCommitSha) {
        return false;
    }
    return true;
}

export function readRestoredSourceValidationBinding(validationResult) {
    const binding = validationResult?.restoredSourceValidationBinding;
    if (!binding || typeof binding !== 'object') {
        return null;
    }
    return binding;
}