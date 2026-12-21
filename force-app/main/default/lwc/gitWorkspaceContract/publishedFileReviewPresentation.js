/**
 * Presentation-only helpers for published / restored Git file review (v333).
 */

export const PUBLISHED_FILE_ICON = {
    APEX: 'apex',
    JAVASCRIPT: 'javascript',
    HTML: 'html',
    CSS: 'css',
    XML: 'xml',
    GENERIC: 'generic'
};

export const CHANGE_STATUS_CLASS = {
    added: 'git-published-review__status_added',
    modified: 'git-published-review__status_modified',
    deleted: 'git-published-review__status_deleted',
    unchanged: 'git-published-review__status_unchanged',
    unknown: 'git-published-review__status_unknown'
};

export function formatCommitShaShort(sha) {
    const normalized = String(sha || '').trim();
    if (normalized.length >= 7) {
        return normalized.slice(0, 7);
    }
    return normalized || '—';
}

export function resolvePublishedFileDisplayName(relativePath) {
    const path = String(relativePath || '').trim();
    if (!path) {
        return '—';
    }
    const segments = path.split('/');
    return segments[segments.length - 1] || path;
}

export function resolvePublishedFileIconKind(relativePath) {
    const path = String(relativePath || '').toLowerCase();
    if (path.endsWith('.cls') || path.endsWith('.cls-meta.xml') || path.endsWith('.trigger')) {
        return PUBLISHED_FILE_ICON.APEX;
    }
    if (path.endsWith('.js') || path.endsWith('.js-meta.xml')) {
        return PUBLISHED_FILE_ICON.JAVASCRIPT;
    }
    if (path.endsWith('.html')) {
        return PUBLISHED_FILE_ICON.HTML;
    }
    if (path.endsWith('.css')) {
        return PUBLISHED_FILE_ICON.CSS;
    }
    if (path.endsWith('.xml') || path.endsWith('-meta.xml')) {
        return PUBLISHED_FILE_ICON.XML;
    }
    return PUBLISHED_FILE_ICON.GENERIC;
}

export function normalizePublishedChangeStatus(changeStatus, deleted) {
    if (deleted === true) {
        return 'deleted';
    }
    const raw = String(changeStatus || '')
        .trim()
        .toLowerCase();
    if (raw === 'added' || raw === 'add') {
        return 'added';
    }
    if (raw === 'modified' || raw === 'modify' || raw === 'changed') {
        return 'modified';
    }
    if (raw === 'deleted' || raw === 'remove' || raw === 'removed') {
        return 'deleted';
    }
    if (raw === 'unchanged' || raw === 'no_change') {
        return 'unchanged';
    }
    return raw ? 'unknown' : 'unknown';
}

export function humanPublishedChangeStatusLabel(statusKey) {
    switch (statusKey) {
        case 'added':
            return 'Added';
        case 'modified':
            return 'Modified';
        case 'deleted':
            return 'Deleted';
        case 'unchanged':
            return 'Unchanged';
        default:
            return '';
    }
}

export function decoratePublishedFileRows(files, selectedPath) {
    const rows = Array.isArray(files) ? files : [];
    const selected = String(selectedPath || '').trim();
    return rows.map((file) => {
        const relativePath = String(file?.relativePath || '').trim();
        const statusKey = normalizePublishedChangeStatus(
            file?.changeStatus,
            file?.deleted
        );
        const statusLabel = humanPublishedChangeStatusLabel(statusKey);
        const selectedRow = selected && relativePath === selected;
        return {
            relativePath,
            displayName: resolvePublishedFileDisplayName(relativePath),
            iconKind: resolvePublishedFileIconKind(relativePath),
            statusKey,
            statusLabel,
            statusClass: CHANGE_STATUS_CLASS[statusKey] || CHANGE_STATUS_CLASS.unknown,
            selected: selectedRow,
            rowClass: selectedRow
                ? 'git-published-review__file git-published-review__file_selected'
                : 'git-published-review__file'
        };
    });
}

export function buildPublishedFileLineRows(text) {
    const normalized = text == null ? '' : String(text);
    const lines = normalized.split('\n');
    return lines.map((lineText, index) => ({
        key: `line-${index + 1}`,
        lineNumber: index + 1,
        lineText
    }));
}

export const APEX_NO_CHANGE_PUBLICATION_MESSAGE =
    'Merge publication completed. The resolved content already matches the source branch. No new Git commit was required.';

export const APEX_NO_OP_REVERT_MESSAGE =
    'Merge successfully reverted. No Git changes needed to be restored.';

export function buildPublicationSuccessSummary({
    sourceBranch,
    commitSha,
    fileCount,
    target,
    noGitCommit,
    noOpRevert
}) {
    const isRevert = String(target || 'PUBLISH').toUpperCase() === 'REVERT';
    const count =
        typeof fileCount === 'number' && fileCount >= 0 ? fileCount : null;
    const hideFileCount = noGitCommit === true && !isRevert;
    let title = isRevert ? 'Git publication reverted' : 'Successfully published to Git';
    let description = isRevert
        ? 'Review restored file contents at the revert commit before starting a new merge or continuing.'
        : 'Merged metadata is on the source branch. Review published files, revert if needed, or continue to Deployment Review.';
    if (noGitCommit === true && !isRevert) {
        title = 'Merge publication completed';
        description = APEX_NO_CHANGE_PUBLICATION_MESSAGE;
    }
    if (noOpRevert === true && isRevert) {
        title = 'Merge successfully reverted';
        description = APEX_NO_OP_REVERT_MESSAGE;
    }
    const commitLabel =
        noGitCommit === true && !isRevert
            ? 'Verified source HEAD (unchanged)'
            : isRevert
              ? 'Revert commit'
              : 'Publication commit';
    return {
        title,
        description,
        sourceBranch: sourceBranch || '—',
        commitShort:
            noOpRevert === true ? '—' : formatCommitShaShort(commitSha),
        commitLabel,
        fileCount: hideFileCount ? null : fileCount,
        fileCountLabel:
            hideFileCount || count == null
                ? '—'
                : `${count} file${count === 1 ? '' : 's'}`,
        hideFileCount,
        hideCommitRow: noOpRevert === true
    };
}

export function publishedFileReviewPanelTitle(target) {
    return String(target || 'PUBLISH').toUpperCase() === 'REVERT'
        ? 'Review restored files'
        : 'Review merged files';
}

export function publishedFileReviewPanelSubtitle(target) {
    return String(target || 'PUBLISH').toUpperCase() === 'REVERT'
        ? 'Content at the revert commit on the source branch'
        : 'Content at the published commit on the source branch';
}