/**
 * Active (editable) Apex merge workspace read/hydration contract.
 * Aligned to Phase 2.3.1 verified read envelope (commit 8cc01e9).
 */

import {
    CLASS_STATUS,
    FULL_MERGE_MODE,
    METHOD_MERGE_MODE
} from './apexMergeMethodInventory';
import { resolveMergeModeFromResponse } from './apexMergePublishLifecycle';
import {
    classHasUnresolvedMethodOrDeclarationConflicts,
    methodMergePreviewFullyResolved
} from './apexMergeDeclarationInventory';
import { captureApexProposedClassAiEligibilityEvidence } from 'c/gitWorkspaceContract';

export const APEX_ACTIVE_WORKSPACE_ERROR = {
    ACTIVE_WORKSPACE_NOT_AVAILABLE: 'ACTIVE_WORKSPACE_NOT_AVAILABLE',
    SESSION_NOT_FOUND: 'SESSION_NOT_FOUND',
    SESSION_NOT_EDITABLE: 'SESSION_NOT_EDITABLE',
    CORRELATION_MISMATCH: 'CORRELATION_MISMATCH',
    ORDERING_CONFLICT: 'APEX_ORDERING_CONFLICT'
};

const TERMINAL_SESSION_STATUSES = new Set(['SEALED', 'REVERTED']);

const EDITABLE_SESSION_STATUSES = new Set(['OPEN', 'PREVIEWED', 'RESOLVED']);

export function buildActiveApexWorkspaceReadExtensions() {
    return { activeWorkspace: { requested: true } };
}

export function parseActiveApexWorkspacePayload(payload) {
    if (!payload || typeof payload !== 'object') {
        return {
            ok: false,
            errorCode: null,
            message: 'Invalid active workspace response.',
            retryable: false
        };
    }
    if (payload.success === false) {
        const code = String(payload.code || payload.errorCode || '').trim();
        const retryable =
            code === 'SERVICE_UNAVAILABLE' ||
            code === 'TIMEOUT' ||
            payload.retryable === true;
        return {
            ok: false,
            errorCode: code || null,
            message: String(
                payload.error || payload.message || 'Unable to load merge workspace.'
            ).trim(),
            retryable
        };
    }

    const mergeSessionId = String(payload.mergeSessionId || '').trim();
    if (!mergeSessionId) {
        return {
            ok: false,
            errorCode: APEX_ACTIVE_WORKSPACE_ERROR.ACTIVE_WORKSPACE_NOT_AVAILABLE,
            message: 'Active workspace response did not include merge session identity.',
            retryable: false
        };
    }

    const activeWorkspace = payload.activeWorkspace;
    if (!activeWorkspace || typeof activeWorkspace !== 'object') {
        return {
            ok: false,
            errorCode: APEX_ACTIVE_WORKSPACE_ERROR.ACTIVE_WORKSPACE_NOT_AVAILABLE,
            message: 'Active workspace projection was not returned for this session.',
            retryable: false
        };
    }
    if (!Array.isArray(activeWorkspace.classes)) {
        return {
            ok: false,
            errorCode: APEX_ACTIVE_WORKSPACE_ERROR.ACTIVE_WORKSPACE_NOT_AVAILABLE,
            message: 'Active workspace class projection is invalid.',
            retryable: false
        };
    }

    const status = String(payload.status || '')
        .trim()
        .toUpperCase();
    if (TERMINAL_SESSION_STATUSES.has(status)) {
        return {
            ok: false,
            errorCode: APEX_ACTIVE_WORKSPACE_ERROR.SESSION_NOT_EDITABLE,
            message:
                'This merge session is no longer editable. Use inspection or start a new merge.',
            retryable: false,
            terminal: true
        };
    }
    if (status && !EDITABLE_SESSION_STATUSES.has(status)) {
        return {
            ok: false,
            errorCode: APEX_ACTIVE_WORKSPACE_ERROR.SESSION_NOT_EDITABLE,
            message: `Merge session status "${status}" is not editable.`,
            retryable: false
        };
    }

    return {
        ok: true,
        workspace: normalizeActiveWorkspaceSession(payload, activeWorkspace.classes)
    };
}

export function validateActiveWorkspaceCorrelation(
    workspace,
    { comparisonId, deploymentPlanId, mergeSessionId }
) {
    if (
        mergeSessionId &&
        workspace.mergeSessionId &&
        workspace.mergeSessionId !== mergeSessionId
    ) {
        return APEX_ACTIVE_WORKSPACE_ERROR.ORDERING_CONFLICT;
    }
    if (
        workspace.comparisonId &&
        comparisonId &&
        String(workspace.comparisonId) !== String(comparisonId)
    ) {
        return APEX_ACTIVE_WORKSPACE_ERROR.CORRELATION_MISMATCH;
    }
    if (
        workspace.deploymentPlanId &&
        deploymentPlanId &&
        String(workspace.deploymentPlanId) !== String(deploymentPlanId)
    ) {
        return APEX_ACTIVE_WORKSPACE_ERROR.CORRELATION_MISMATCH;
    }
    return null;
}

function normalizeActiveWorkspaceSession(envelope, classRows) {
    const classes = classRows
        .map(normalizeActiveWorkspaceClass)
        .filter((entry) => entry && entry.metadataName);
    return {
        mergeSessionId: String(envelope.mergeSessionId || '').trim(),
        status: String(envelope.status || '').trim(),
        comparisonId: envelope.comparisonId || null,
        deploymentPlanId: envelope.deploymentPlanId || null,
        gitPins: envelope.gitPins || null,
        inputMergePins: envelope.inputMergePins || null,
        publish: envelope.publish || null,
        revert: envelope.revert || null,
        apexMergeManifest: envelope.apexMergeManifest || null,
        publicationRecovery: envelope.publicationRecovery || null,
        gitWorkspaceStatus: envelope.gitWorkspaceStatus || null,
        classes
    };
}

function normalizeActiveWorkspaceClass(entry) {
    if (!entry || typeof entry !== 'object') {
        return null;
    }
    const metadataName = String(
        entry.metadataName || entry.className || entry.name || ''
    ).trim();
    if (!metadataName) {
        return null;
    }
    const conflictState = String(entry.conflictState || '')
        .trim()
        .toUpperCase();
    const mergeMode = resolveClassMergeMode(entry);
    const notPreviewed = conflictState === 'PENDING';
    return {
        metadataName,
        mergeMode,
        conflictState,
        notPreviewed,
        classRow: entry
    };
}

function resolveClassMergeMode(entry) {
    const fromEntry = String(entry.mergeMode || entry.mode || '').toUpperCase();
    if (fromEntry === FULL_MERGE_MODE || fromEntry === 'FULL') {
        return FULL_MERGE_MODE;
    }
    if (fromEntry === METHOD_MERGE_MODE || fromEntry === 'METHOD') {
        return METHOD_MERGE_MODE;
    }
    return METHOD_MERGE_MODE;
}

/**
 * mapClassPreviewResponse per-class row: projection fields at top level;
 * nested preview holds artifact content { cls, metaXml } only.
 */
export function adaptActiveWorkspaceClassToPreviewData(classEntry) {
    if (!classEntry || classEntry.notPreviewed) {
        return null;
    }
    if (classEntry.conflictState === 'PENDING') {
        return null;
    }
    const entry = classEntry.classRow;
    if (!entry || typeof entry !== 'object') {
        return null;
    }

    const artifact =
        entry.preview && typeof entry.preview === 'object' ? entry.preview : null;
    const {
        preview: _artifact,
        metadataName: _metadataName,
        className: _className,
        name: _name,
        conflictState: _conflictState,
        ...projection
    } = entry;
    const mode = classEntry.mergeMode || METHOD_MERGE_MODE;
    const conflictState = classEntry.conflictState;

    const preview = {
        ...projection,
        mergeMode: resolveMergeModeFromResponse(projection, mode),
        mergedContent:
            projection.mergedContent != null
                ? projection.mergedContent
                : artifact?.cls != null
                  ? artifact.cls
                  : '',
        metaXml:
            projection.metaXml != null
                ? projection.metaXml
                : artifact?.metaXml != null
                  ? artifact.metaXml
                  : undefined,
        compositionReady: projection.compositionReady === true,
        resolved: projection.resolved === true,
        hasConflicts: projection.hasConflicts === true,
        conflicts: Array.isArray(projection.conflicts)
            ? projection.conflicts
            : [],
        methods: Array.isArray(projection.methods) ? projection.methods : [],
        declarationInventory: projection.declarationInventory || null,
        nestedClasses: projection.nestedClasses || null,
        conflictCount: projection.conflictCount ?? 0,
        declarationConflictCount: projection.declarationConflictCount ?? 0,
        nestedClassConflictCount: projection.nestedClassConflictCount ?? 0,
        nestedClassComposeReady: projection.nestedClassComposeReady !== false,
        drift: projection.drift || projection.driftInformation || null
    };

    if (conflictState === 'NONE') {
        preview.hasConflicts = false;
    } else if (
        conflictState &&
        conflictState !== 'NONE' &&
        conflictState !== 'PENDING'
    ) {
        if (conflictState === 'UNRESOLVED' || conflictState === 'CONFLICT') {
            preview.hasConflicts = true;
        }
    }

    return preview;
}

export function resolveRecoveredClassRowPresentation(previewData, mergeMode) {
    if (!previewData) {
        return {
            status: CLASS_STATUS.PENDING,
            mergeMode: null,
            proposedClassAiEligibility: null
        };
    }
    const effectiveMode = previewData.mergeMode || mergeMode || METHOD_MERGE_MODE;
    const methodMode = effectiveMode === METHOD_MERGE_MODE;
    const hasConflict = methodMode
        ? classHasUnresolvedMethodOrDeclarationConflicts(previewData)
        : previewData.hasConflicts === true ||
          (Array.isArray(previewData.conflicts) &&
              previewData.conflicts.length > 0);
    if (hasConflict) {
        return {
            status: CLASS_STATUS.CONFLICT,
            mergeMode: effectiveMode,
            proposedClassAiEligibility: null
        };
    }
    return {
        status: CLASS_STATUS.RESOLVED,
        mergeMode: effectiveMode,
        proposedClassAiEligibility: captureApexProposedClassAiEligibilityEvidence(
            previewData,
            effectiveMode,
            { methodMergeFullyResolved: methodMergePreviewFullyResolved }
        )
    };
}

export function humanizeActiveWorkspaceError(parsed) {
    if (!parsed) {
        return 'Unable to restore Apex merge workspace.';
    }
    if (
        parsed.errorCode === 'SESSION_NOT_FOUND' ||
        parsed.errorCode === APEX_ACTIVE_WORKSPACE_ERROR.SESSION_NOT_FOUND
    ) {
        return 'The saved Apex merge session could not be found. Use Recreate session to continue.';
    }
    if (parsed.errorCode === APEX_ACTIVE_WORKSPACE_ERROR.CORRELATION_MISMATCH) {
        return 'Recovered merge session does not match the current comparison or deployment plan.';
    }
    if (parsed.errorCode === APEX_ACTIVE_WORKSPACE_ERROR.ORDERING_CONFLICT) {
        return 'Active workspace session identity did not match the saved merge session.';
    }
    if (parsed.errorCode === APEX_ACTIVE_WORKSPACE_ERROR.SESSION_NOT_EDITABLE) {
        return parsed.message;
    }
    if (parsed.retryable) {
        return `${parsed.message} Try refreshing the page.`;
    }
    return parsed.message || 'Unable to restore Apex merge workspace.';
}