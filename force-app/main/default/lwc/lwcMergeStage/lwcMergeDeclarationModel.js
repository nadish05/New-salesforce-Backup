/**
 * Declaration-level presentation for LWC main JavaScript methodMergePreview.
 */

export const DECLARATION_STATUS = {
    AUTO_RESOLVED: 'AUTO_RESOLVED',
    CONFLICT: 'CONFLICT',
    RESOLVED: 'RESOLVED',
    DELETION_PENDING: 'DELETION_PENDING'
};

const SOURCE_GAP_KIND = 'SOURCE_GAP';

export function declarationKindLabel(kind, isGap) {
    if (isGap) {
        return 'Structural region';
    }
    const normalized = String(kind || '').toUpperCase();
    switch (normalized) {
        case 'METHOD':
        case 'INSTANCE_METHOD':
        case 'STATIC_METHOD':
            return 'Method';
        case 'PROPERTY':
        case 'INSTANCE_PROPERTY':
            return 'Property';
        case 'GETTER':
            return 'Getter';
        case 'SETTER':
            return 'Setter';
        case 'IMPORT':
            return 'Import';
        case 'CLASS':
        case 'CLASS_HEADER':
            return 'Class';
        default:
            return kind ? String(kind).replace(/_/g, ' ') : 'Declaration';
    }
}

export function declarationPresentationNeedsAttention(row) {
    if (!row) {
        return false;
    }
    if (row.deletionApprovalRequired === true) {
        return true;
    }
    if (row.status === DECLARATION_STATUS.CONFLICT) {
        return true;
    }
    if (row.status === DECLARATION_STATUS.DELETION_PENDING) {
        return true;
    }
    if (row.allowsResolve === true) {
        return true;
    }
    return false;
}

export function buildAttentionDeclarationIds(rows) {
    return (rows || [])
        .filter((row) => declarationPresentationNeedsAttention(row))
        .map((row) => row.declarationId);
}

export function buildDeclarationGroupSections(rows) {
    const needsDecision = [];
    const pendingApprovals = [];
    const autoResolved = [];
    const otherResolved = [];

    for (const row of rows || []) {
        if (
            row.deletionApprovalRequired ||
            row.status === DECLARATION_STATUS.DELETION_PENDING
        ) {
            pendingApprovals.push(row);
            continue;
        }
        if (
            row.status === DECLARATION_STATUS.CONFLICT ||
            row.allowsResolve === true
        ) {
            needsDecision.push(row);
            continue;
        }
        if (row.status === DECLARATION_STATUS.AUTO_RESOLVED) {
            autoResolved.push(row);
            continue;
        }
        otherResolved.push(row);
    }

    return [
        {
            id: 'needs_decision',
            label: 'Needs your decision',
            rows: needsDecision,
            emptyHidden: true
        },
        {
            id: 'pending_approvals',
            label: 'Pending approvals',
            rows: pendingApprovals,
            emptyHidden: true
        },
        {
            id: 'auto_resolved',
            label: 'Automatically resolved',
            rows: autoResolved,
            collapsible: true,
            emptyHidden: true
        },
        {
            id: 'other_resolved',
            label: 'Other resolved',
            rows: otherResolved,
            collapsible: true,
            emptyHidden: true
        }
    ].filter((section) => section.rows.length > 0);
}

function branchTextLabel(text, branchName, options = {}) {
    const baseAbsent =
        options.baseAbsent === true || options.baseAvailability === 'ABSENT';
    if (baseAbsent && branchName === 'base') {
        return 'Base not available';
    }
    if (text === null || text === undefined) {
        if (branchName === 'base') {
            return 'Base not available';
        }
        return `Absent in ${branchName}`;
    }
    return String(text);
}

function statusLabel(status) {
    switch (status) {
        case DECLARATION_STATUS.AUTO_RESOLVED:
            return 'Automatically resolved';
        case DECLARATION_STATUS.CONFLICT:
            return 'Conflict';
        case DECLARATION_STATUS.RESOLVED:
            return 'Resolved';
        case DECLARATION_STATUS.DELETION_PENDING:
            return 'Deletion pending';
        default:
            return status || 'Unknown';
    }
}

function statusBadgeClass(status) {
    const base = 'lwc-decl-status';
    switch (status) {
        case DECLARATION_STATUS.AUTO_RESOLVED:
        case DECLARATION_STATUS.RESOLVED:
            return `${base} lwc-decl-status_resolved`;
        case DECLARATION_STATUS.CONFLICT:
            return `${base} lwc-decl-status_conflict`;
        case DECLARATION_STATUS.DELETION_PENDING:
            return `${base} lwc-decl-status_deletion`;
        default:
            return base;
    }
}

export function declarationAllowsResolution(declaration) {
    if (!declaration) {
        return false;
    }
    return (
        declaration.status === DECLARATION_STATUS.CONFLICT ||
        declaration.status === DECLARATION_STATUS.DELETION_PENDING
    );
}

export function declarationRequiresDeletionApproval(
    declaration,
    bundle,
    fileRelativePath
) {
    if (!declaration || declaration.kind === SOURCE_GAP_KIND) {
        return false;
    }

    const meaningfulRemoval =
        declaration.status === DECLARATION_STATUS.DELETION_PENDING ||
        (declaration.status === DECLARATION_STATUS.AUTO_RESOLVED &&
            declaration.included === false) ||
        (declaration.status === DECLARATION_STATUS.RESOLVED &&
            declaration.included === false &&
            declaration.requiresDeletionApproval === true);

    if (!meaningfulRemoval) {
        return false;
    }

    return !isDeclarationDeletionApproved(
        bundle,
        fileRelativePath,
        declaration.declarationId
    );
}

export function isDeclarationDeletionApproved(
    bundle,
    fileRelativePath,
    declarationId
) {
    const approvals = bundle?.deletionApprovals || [];
    return approvals.some(
        (entry) =>
            entry.declarationId === declarationId &&
            entry.relativePath === fileRelativePath &&
            entry.kind === 'DECLARATION_DELETION'
    );
}

export function buildMethodMergeSummary(methodMergePreview) {
    if (!methodMergePreview) {
        return null;
    }

    const declarations = methodMergePreview.declarations || [];
    const autoResolved = declarations.filter(
        (d) => d.status === DECLARATION_STATUS.AUTO_RESOLVED
    ).length;

    return {
        unresolvedDeclarationCount:
            methodMergePreview.unresolvedDeclarationCount ?? 0,
        deletionPendingCount: methodMergePreview.deletionPendingCount ?? 0,
        autoResolvedCount: autoResolved,
        fullyResolved: methodMergePreview.fullyResolved === true,
        parseFailures: methodMergePreview.parseFailures || [],
        orderingConflicts: methodMergePreview.orderingConflicts || [],
        structuralVerification:
            methodMergePreview.structuralVerification || null,
        composedContent: methodMergePreview.composedContent || null,
        composedSha256: methodMergePreview.composedSha256 || null,
        composedByteLength: methodMergePreview.composedByteLength || null
    };
}

export function buildDeclarationPresentationRows(
    methodMergePreview,
    bundle,
    fileRelativePath,
    selectedDeclarationId
) {
    if (!methodMergePreview?.declarations) {
        return [];
    }

    const previewBaseAbsent =
        methodMergePreview.baseAbsent === true ||
        methodMergePreview.baseAvailability === 'ABSENT';

    return methodMergePreview.declarations.map((declaration) => {
        const key = declaration.declarationId;
        const isGap =
            declaration.isGap === true ||
            declaration.kind === SOURCE_GAP_KIND ||
            (declaration.declarationId || '').includes(':gap:');

        const gapLabel = isGap ? 'Structural region between source sections' : null;
        const kindLabel = declarationKindLabel(declaration.kind, isGap);
        const displayName = isGap
            ? kindLabel
            : declaration.name || declaration.declarationId;
        const declarationBaseAbsent =
            declaration.baseAbsent === true ||
            declaration.baseAvailability === 'ABSENT' ||
            previewBaseAbsent;

        return {
            key,
            declarationId: declaration.declarationId,
            name: declaration.name || declaration.declarationId,
            displayName,
            kind: declaration.kind,
            kindLabel,
            needsAttention: declarationPresentationNeedsAttention({
                status: declaration.status,
                allowsResolve: declarationAllowsResolution(declaration),
                deletionApprovalRequired: declarationRequiresDeletionApproval(
                    declaration,
                    bundle,
                    fileRelativePath
                )
            }),
            status: declaration.status,
            statusLabel: statusLabel(declaration.status),
            statusBadgeClass: statusBadgeClass(declaration.status),
            isGap,
            gapLabel,
            included: declaration.included,
            orderRank: declaration.orderRank,
            allowsResolve: declarationAllowsResolution(declaration),
            deletionApprovalRequired: declarationRequiresDeletionApproval(
                declaration,
                bundle,
                fileRelativePath
            ),
            requiresDeletionApprovalFlag:
                declaration.requiresDeletionApproval === true,
            selectedDeclaration: key === selectedDeclarationId,
            ariaCurrent: key === selectedDeclarationId ? 'true' : undefined,
            baseTextLabel: branchTextLabel(declaration.baseText, 'base', {
                baseAbsent: declarationBaseAbsent,
                baseAvailability: declaration.baseAvailability
            }),
            sourceTextLabel: branchTextLabel(declaration.sourceText, 'source'),
            destinationTextLabel: branchTextLabel(
                declaration.destText ?? declaration.destinationText,
                'destination'
            ),
            selectedTextLabel: branchTextLabel(
                declaration.selectedText,
                'selected'
            ),
            baseText: declaration.baseText,
            sourceText: declaration.sourceText,
            destText: declaration.destText ?? declaration.destinationText,
            selectedText: declaration.selectedText,
            selectedSide: declaration.selectedSide,
            decorators: declaration.decorators || [],
            isClassHeader: declaration.isClassHeader === true
        };
    });
}

export function buildSelectedDeclarationDetail(row) {
    if (!row) {
        return null;
    }
    return {
        ...row,
        showDeletionWarning:
            row.deletionApprovalRequired && !row.isGap,
        showGapNotice: row.isGap,
        showSelectedVersion: row.status === DECLARATION_STATUS.RESOLVED,
        resolveHint: row.isGap
            ? 'Resolve this structural region only when the server reports a supported conflict.'
            : null
    };
}