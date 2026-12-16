/**
 * Presentation helpers for lwcMergeStage — maps authoritative backend session shapes only.
 */

import { humanChangeClassificationLabel } from './lwcMergeLifecycleModel';

export const RESOLUTION_STATUS = {
    AUTO_RESOLVED: 'AUTO_RESOLVED',
    UNRESOLVED_CONFLICT: 'UNRESOLVED_CONFLICT',
    METHOD_MERGE_REQUIRED: 'METHOD_MERGE_REQUIRED',
    DELETION_PENDING: 'DELETION_PENDING'
};

export const STRATEGY_ACCEPT_SOURCE = 'ACCEPT_SOURCE';
export const STRATEGY_ACCEPT_DESTINATION = 'ACCEPT_DESTINATION';

export const DELETION_KIND = {
    FILE_DELETION: 'FILE_DELETION',
    BUNDLE_REMOVAL: 'BUNDLE_REMOVAL'
};

export function eligibleBundlesSignature(bundles) {
    if (!Array.isArray(bundles)) {
        return '';
    }
    return bundles
        .map(
            (bundle) =>
                `${String(bundle?.metadataName || '').trim()}::${String(
                    bundle?.bundleDirectory || ''
                ).trim()}`
        )
        .sort()
        .join('|');
}

export function parseControllerJson(raw) {
    if (raw == null || raw === '') {
        return { success: false, message: 'Empty response from server.' };
    }
    if (typeof raw === 'object') {
        return raw;
    }
    try {
        return JSON.parse(raw);
    } catch (error) {
        return {
            success: false,
            message: 'Invalid JSON response from server.'
        };
    }
}

export function extractUserMessage(payload, fallback) {
    if (!payload || typeof payload !== 'object') {
        return fallback;
    }
    return (
        payload.error ||
        payload.message ||
        (payload.code ? `Request failed (${payload.code}).` : null) ||
        fallback
    );
}

export function fileRowKey(bundleIdentity, relativePath) {
    return `${bundleIdentity}::${relativePath}`;
}

export function countBundleStats(bundle) {
    const files = bundle?.preview?.files || [];
    let unresolved = 0;
    let pendingApprovals = 0;

    for (const file of files) {
        if (
            file.resolutionStatus === RESOLUTION_STATUS.UNRESOLVED_CONFLICT ||
            file.resolutionStatus === RESOLUTION_STATUS.METHOD_MERGE_REQUIRED
        ) {
            unresolved += 1;
        }
        if (file.requiresScopeApproval && !isScopeApproved(bundle, file)) {
            pendingApprovals += 1;
        }
        if (
            file.requiresDeletionConfirmation &&
            !isFileDeletionApproved(bundle, file)
        ) {
            pendingApprovals += 1;
        }
    }

    if (
        bundle?.preview?.summary?.requiresBundleRemovalReview &&
        !isBundleRemovalApproved(bundle)
    ) {
        pendingApprovals += 1;
    }

    return {
        fileCount: files.length,
        unresolvedConflictCount: unresolved,
        pendingApprovalCount: pendingApprovals
    };
}

export function isScopeApproved(bundle, file) {
    const approvals = bundle?.scopeApprovals || [];
    return approvals.some(
        (entry) => entry.relativePath === file.relativePath
    );
}

export function isFileDeletionApproved(bundle, file) {
    const approvals = bundle?.deletionApprovals || [];
    return approvals.some(
        (entry) =>
            entry.relativePath === file.relativePath &&
            (entry.kind || DELETION_KIND.FILE_DELETION) ===
                DELETION_KIND.FILE_DELETION
    );
}

export function isBundleRemovalApproved(bundle) {
    const approvals = bundle?.deletionApprovals || [];
    return approvals.some(
        (entry) => entry.kind === DELETION_KIND.BUNDLE_REMOVAL
    );
}

const FILE_RESOLUTION_BLOCKED_KINDS = new Set([
    'METHOD_MERGE_REQUIRED',
    'UNSUPPORTED_CONTENT',
    'PATH_STRUCTURE_CONFLICT'
]);

export function fileAllowsBranchResolution(file) {
    if (file?.resolutionStatus !== RESOLUTION_STATUS.UNRESOLVED_CONFLICT) {
        return false;
    }
    if (file.requiresMethodMerge === true) {
        return false;
    }
    const kind = file?.conflict?.kind;
    if (kind && FILE_RESOLUTION_BLOCKED_KINDS.has(kind)) {
        return false;
    }
    return true;
}

export function buildReadinessBlockers(session) {
    const requirements = session?.readiness?.requirements;
    if (!requirements) {
        return [];
    }

    const blockers = [];
    const push = (label, count) => {
        if (count > 0) {
            blockers.push(`${label}: ${count}`);
        }
    };

    push('Unresolved file conflicts', requirements.unresolvedFiles);
    push('Missing scope approvals', requirements.missingScopeApprovals);
    push('Missing deletion approvals', requirements.missingDeletionApprovals);
    push('Bundle removal reviews', requirements.bundleRemovalReviews);
    push('Structural blockers', requirements.structuralBlockers);
    push('Ordering blockers', requirements.orderingBlockers);

    return blockers;
}

export function fileTypePresentation(relativePath, fileType) {
    const path = (relativePath || '').toLowerCase();
    let kind = (fileType || '').toLowerCase();
    if (!kind || kind === 'unknown') {
        if (path.endsWith('.js')) {
            kind = 'javascript';
        } else if (path.endsWith('.html')) {
            kind = 'html';
        } else if (path.endsWith('.css')) {
            kind = 'css';
        } else if (path.endsWith('.xml')) {
            kind = 'xml';
        } else if (path.endsWith('.svg')) {
            kind = 'svg';
        } else {
            kind = 'file';
        }
    }
    const map = {
        javascript: { abbr: 'JS', label: 'JavaScript file' },
        html: { abbr: 'HTML', label: 'HTML file' },
        css: { abbr: 'CSS', label: 'CSS file' },
        xml: { abbr: 'XML', label: 'XML file' },
        svg: { abbr: 'SVG', label: 'SVG file' }
    };
    const match = map[kind] || { abbr: 'FILE', label: 'Metadata file' };
    return {
        fileTypeKind: kind,
        fileTypeAbbr: match.abbr,
        fileTypeLabel: match.label,
        fileTypeBadgeClass: `lwc-merge-file-type lwc-merge-file-type_${kind.replace(/[^a-z0-9]/g, '') || 'file'}`
    };
}

export function fileRowNeedsAttention(bundle, file) {
    const status = file.resolutionStatus;
    if (
        status === RESOLUTION_STATUS.UNRESOLVED_CONFLICT ||
        status === RESOLUTION_STATUS.METHOD_MERGE_REQUIRED ||
        status === RESOLUTION_STATUS.DELETION_PENDING
    ) {
        return true;
    }
    if (file.requiresScopeApproval && !isScopeApproved(bundle, file)) {
        return true;
    }
    if (
        file.requiresDeletionConfirmation &&
        !isFileDeletionApproved(bundle, file)
    ) {
        return true;
    }
    const preview = file.methodMergePreview;
    if (preview) {
        if (preview.fullyResolved !== true) {
            return true;
        }
        if ((preview.unresolvedDeclarationCount || 0) > 0) {
            return true;
        }
        if ((preview.deletionPendingCount || 0) > 0) {
            return true;
        }
    } else if (
        file.requiresMethodMerge === true ||
        status === RESOLUTION_STATUS.METHOD_MERGE_REQUIRED
    ) {
        return true;
    }
    return false;
}

export function bundleRowNeedsAttention(bundleRow) {
    if (
        bundleRow.summaryRequiresBundleRemoval === true &&
        bundleRow.bundleRemovalApproved !== true
    ) {
        return true;
    }
    return (bundleRow.fileRows || []).some((file) => file.needsAttention === true);
}

export function buildAttentionFileKeyOrder(bundleRows) {
    const keys = [];
    for (const bundle of bundleRows || []) {
        for (const file of bundle.fileRows || []) {
            if (file.needsAttention === true) {
                keys.push(file.key);
            }
        }
    }
    return keys;
}

export function filterBundleRowsForExplorer(bundleRows, attentionOnly) {
    if (!attentionOnly) {
        return bundleRows || [];
    }
    return (bundleRows || [])
        .map((bundle) => {
            const files = (bundle.fileRows || []).filter(
                (file) => file.needsAttention === true
            );
            const bundleAttention =
                bundle.summaryRequiresBundleRemoval === true &&
                bundle.bundleRemovalApproved !== true;
            if (!bundleAttention && files.length === 0) {
                return null;
            }
            return {
                ...bundle,
                expanded: true,
                expandIcon: 'utility:chevronright',
                fileRows: files,
                showBundleRemovalInExplorer: bundleAttention
            };
        })
        .filter(Boolean);
}

/**
 * Merge journey presentation from existing authoritative UI state (informational only).
 */
export function buildMergeJourneySteps(state) {
    const steps = [
        { id: 'review', label: 'Review' },
        { id: 'resolve', label: 'Resolve' },
        { id: 'finalize', label: 'Finalize' },
        { id: 'publish', label: 'Publish' }
    ];

    const hasPreview = state.hasPreview === true;
    const readyToSeal = state.readyToSeal === true;
    const sealed = state.sealed === true;
    const mergeCompleted = state.mergeCompleted === true;
    const reverted = state.reverted === true;
    const uncertain = state.uncertain === true;
    const hasPendingApprovals = (state.pendingApprovals || 0) > 0;
    const hasUnresolved = (state.unresolvedConflicts || 0) > 0;

    const reviewComplete = hasPreview;
    const resolveComplete =
        hasPreview &&
        readyToSeal &&
        !hasPendingApprovals &&
        !hasUnresolved;
    const finalizeComplete = sealed;
    const publishComplete =
        mergeCompleted && !reverted && !uncertain;

    let currentId = 'review';
    if (!reviewComplete) {
        currentId = 'review';
    } else if (!resolveComplete) {
        currentId = 'resolve';
    } else if (!finalizeComplete) {
        currentId = 'finalize';
    } else {
        currentId = 'publish';
    }

    const completionById = {
        review: reviewComplete,
        resolve: resolveComplete,
        finalize: finalizeComplete,
        publish: publishComplete
    };

    const statusHintsCurrent = {
        review: 'Review bundles',
        resolve: 'Resolve conflicts',
        finalize: 'Seal manifest',
        publish: 'Publish to Git'
    };

    return steps.map((step, index) => {
        let status = 'upcoming';
        if (completionById[step.id]) {
            status = 'complete';
        } else if (step.id === currentId) {
            status = 'current';
        }
        let statusHint = 'Pending';
        if (status === 'complete') {
            statusHint = 'Complete';
        } else if (status === 'current') {
            statusHint = statusHintsCurrent[step.id] || 'In progress';
        }
        return {
            ...step,
            status,
            ordinal: String(index + 1),
            isComplete: status === 'complete',
            statusHint,
            cssClass: `lwc-merge-journey-step lwc-merge-journey-step_${status}`,
            ariaCurrent: status === 'current' ? 'step' : undefined
        };
    });
}

export function buildBundlePresentationRows(bundles, selectedFileKey) {
    if (!Array.isArray(bundles)) {
        return [];
    }

    return bundles.map((bundle) => {
        const stats = countBundleStats(bundle);
        const expanded = Boolean(bundle._uiExpanded);

        return {
            key: bundle.bundleIdentity,
            bundleIdentity: bundle.bundleIdentity,
            metadataName: bundle.metadataName,
            bundleDirectory: bundle.bundleDirectory,
            inventorySummary: bundle.inventorySummary,
            fileCount: stats.fileCount,
            unresolvedConflictCount: stats.unresolvedConflictCount,
            pendingApprovalCount: stats.pendingApprovalCount,
            expanded,
            expandIcon: 'utility:chevronright',
            summaryRequiresBundleRemoval: Boolean(
                bundle.preview?.summary?.requiresBundleRemovalReview
            ),
            bundleRemovalApproved: isBundleRemovalApproved(bundle),
            fileRows: buildFilePresentationRows(bundle, selectedFileKey)
        };
    });
}

export function buildFilePresentationRows(bundle, selectedFileKey) {
    const files = bundle?.preview?.files || [];

    return files.map((file) => {
        const status = file.resolutionStatus || 'UNKNOWN';
        const selectionLabel = selectionStateLabel(file);
        const statusLabel = resolutionStatusLabel(file);
        const allowsResolve = fileAllowsBranchResolution(file);
        const isMethodMerge =
            status === RESOLUTION_STATUS.METHOD_MERGE_REQUIRED ||
            file.requiresMethodMerge === true;
        const scopePending =
            file.requiresScopeApproval && !isScopeApproved(bundle, file);
        const deletionPending =
            file.requiresDeletionConfirmation &&
            !isFileDeletionApproved(bundle, file);

        const key = fileRowKey(bundle.bundleIdentity, file.relativePath);
        const needsAttention = fileRowNeedsAttention(bundle, file);
        const typePresentation = fileTypePresentation(
            file.bundleRelativePath || file.relativePath,
            file.fileType
        );

        return {
            key,
            isSelected: key === selectedFileKey,
            ariaCurrent: key === selectedFileKey ? 'true' : undefined,
            needsAttention,
            ...typePresentation,
            bundleIdentity: bundle.bundleIdentity,
            relativePath: file.relativePath,
            bundleRelativePath: file.bundleRelativePath || file.relativePath,
            fileType: file.fileType,
            changeClassification: file.changeClassification,
            changeClassificationLabel: humanChangeClassificationLabel(
                file.changeClassification
            ),
            selectedForDeployment: file.selectedForDeployment,
            selectionLabel,
            status,
            statusLabel,
            statusBadgeClass: statusBadgeClass(status),
            proposedAction: file.proposedAction,
            proposedDestinationImpact: file.proposedDestinationImpact,
            conflictKind: file.conflict?.kind || null,
            conflictMessage: file.conflict?.message || null,
            previewText: file.conflict?.previewText || null,
            contentRefs: file.conflict?.contentRefs || null,
            resultMeta: file.result || null,
            proposedExists: file.proposedExists,
            allowsResolve,
            isMethodMerge,
            methodMergePreview: file.methodMergePreview || null,
            scopePending,
            scopeApproved: isScopeApproved(bundle, file),
            deletionPending,
            deletionApproved: isFileDeletionApproved(bundle, file),
            resolveDisabledReason: resolveDisabledReason(file)
        };
    });
}

function selectionStateLabel(file) {
    if (file.selectedForDeployment === true) {
        return 'Selected for deployment';
    }
    if (file.selectedForDeployment === false) {
        return 'Affected but not selected';
    }
    return 'Selection unknown';
}

function resolutionStatusLabel(file) {
    switch (file.resolutionStatus) {
        case RESOLUTION_STATUS.AUTO_RESOLVED:
            return 'Resolved';
        case RESOLUTION_STATUS.UNRESOLVED_CONFLICT:
            return 'Decisions required';
        case RESOLUTION_STATUS.METHOD_MERGE_REQUIRED:
            return 'Method merge required';
        case RESOLUTION_STATUS.DELETION_PENDING:
            return 'Deletion pending approval';
        default:
            return file.resolutionStatus || 'Unknown';
    }
}

function statusBadgeClass(status) {
    const base = 'lwc-merge-status-badge';
    switch (status) {
        case RESOLUTION_STATUS.AUTO_RESOLVED:
            return `${base} lwc-merge-status-badge_resolved`;
        case RESOLUTION_STATUS.UNRESOLVED_CONFLICT:
            return `${base} lwc-merge-status-badge_conflict`;
        case RESOLUTION_STATUS.METHOD_MERGE_REQUIRED:
            return `${base} lwc-merge-status-badge_method`;
        case RESOLUTION_STATUS.DELETION_PENDING:
            return `${base} lwc-merge-status-badge_deletion`;
        default:
            return base;
    }
}

function resolveDisabledReason(file) {
    if (file.resolutionStatus === RESOLUTION_STATUS.METHOD_MERGE_REQUIRED) {
        return 'Resolve declarations in the panel below; file-level accept is not available.';
    }
    if (file.resolutionStatus !== RESOLUTION_STATUS.UNRESOLVED_CONFLICT) {
        return 'No file-level resolution is available for this item.';
    }
    return null;
}

export function formatContentRefSummary(contentRefs) {
    if (!contentRefs) {
        return '';
    }

    const branches = ['base', 'source', 'destination'];
    return branches
        .map((branch) => {
            const ref = contentRefs[branch];
            if (!ref || !ref.exists) {
                return `${branch}: absent`;
            }
            const kind = ref.contentKind || 'unknown';
            const len = ref.byteLength != null ? `${ref.byteLength} bytes` : 'size unknown';
            const hash = ref.sha256
                ? `${ref.sha256.substring(0, 12)}…`
                : 'hash n/a';
            return `${branch}: ${kind}, ${len}, ${hash}`;
        })
        .join(' | ');
}