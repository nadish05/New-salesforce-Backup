/**
 * Presentation-only contextual toolbar helpers for lwcMergeStage.
 */

export function formatCompactWorkspaceSummary({
    bundles = 0,
    files = 0,
    unresolved = 0,
    approvals = 0
}) {
    const bundleLabel = bundles === 1 ? 'bundle' : 'bundles';
    const fileLabel = files === 1 ? 'file' : 'files';
    return `${bundles} ${bundleLabel} · ${files} ${fileLabel} · ${unresolved} unresolved · ${approvals} pending approval${approvals === 1 ? '' : 's'}`;
}

export function buildIssueSummaryText(unresolved = 0, approvals = 0) {
    const parts = [];
    if (unresolved > 0) {
        parts.push(
            `${unresolved} unresolved conflict${unresolved === 1 ? '' : 's'}`
        );
    }
    if (approvals > 0) {
        parts.push(
            `${approvals} pending approval${approvals === 1 ? '' : 's'}`
        );
    }
    return parts.join(' · ');
}

export function buildSecondaryMenuItems(input) {
    const items = [];
    const push = (id, label, disabled) => {
        items.push({
            id,
            label,
            disabled: disabled === true
        });
    };

    if (input.showRefresh === true) {
        push(
            'refresh',
            'Refresh session state',
            input.refreshDisabled === true
        );
    }
    if (input.showRecreate === true) {
        push(
            'recreate',
            'Recreate session',
            input.recreateDisabled === true
        );
    }
    if (input.showSealInMenu === true) {
        push('seal', 'Finalize merge (seal manifest)', input.sealDisabled === true);
    }
    if (input.showPublishInMenu === true) {
        push(
            'publish',
            'Publish to source branch',
            input.publishDisabled === true
        );
    }
    if (input.showTechnicalDetails === true) {
        push(
            'technical',
            input.technicalDetailsExpanded === true
                ? 'Hide technical details'
                : 'Show technical details',
            false
        );
    }
    return items;
}

export function buildContextualToolbarPresentation(input) {
    const primaryKey = input.primaryKey || 'none';
    const showIssueSummary =
        input.hasPreview === true &&
        (input.unresolved > 0 || input.approvals > 0) &&
        primaryKey === 'next_issue';

    return {
        showPrimaryAction: input.inspectionMode !== true || primaryKey !== 'none',
        showIssueSummary,
        issueSummaryText: buildIssueSummaryText(
            input.unresolved,
            input.approvals
        ),
        showInlineRevert: input.showInlineRevert === true,
        showInlineRetryPersist:
            input.showInlineRetryPersist === true &&
            primaryKey !== 'retry_persist',
        showSecondaryMenu: input.secondaryMenuItems?.length > 0
    };
}