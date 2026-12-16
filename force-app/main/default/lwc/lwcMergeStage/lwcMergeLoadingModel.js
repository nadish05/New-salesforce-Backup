/**
 * Presentation-only loading state for lwcMergeStage.
 */

export const MAJOR_LOAD_MODE = {
    MERGE: 'merge',
    REVERT: 'revert'
};

export function buildMajorLoadingPresentation(state) {
    const {
        isCreatingSession,
        isPreviewing,
        hasPreview,
        isSealing,
        isPublishing,
        isReverting,
        isPersisting
    } = state;

    const active =
        isCreatingSession === true ||
        isPreviewing === true ||
        isSealing === true ||
        isPublishing === true ||
        isReverting === true ||
        isPersisting === true;

    if (!active) {
        return { active: false, message: '', mode: MAJOR_LOAD_MODE.MERGE };
    }

    let message = 'Processing merge…';
    let mode = MAJOR_LOAD_MODE.MERGE;

    if (isReverting === true) {
        message = 'Reverting Git publication…';
        mode = MAJOR_LOAD_MODE.REVERT;
    } else if (isPublishing === true) {
        message = 'Publishing merged files to Git…';
    } else if (isPersisting === true) {
        message = 'Saving merge record in Salesforce…';
    } else if (isSealing === true) {
        message = 'Finalizing merge…';
    } else if (isCreatingSession === true) {
        message = 'Creating merge session…';
    } else if (isPreviewing === true) {
        message =
            hasPreview === true
                ? 'Refreshing merge session…'
                : 'Analyzing component changes…';
    }

    return { active: true, message, mode };
}

export function buildLocalWorkspaceLoadingPresentation(state) {
    const { isResolving, isApproving, selectedFileIsMethodMerge } = state;

    if (isApproving === true) {
        return { active: true, message: 'Saving required approvals…' };
    }
    if (isResolving === true) {
        return {
            active: true,
            message:
                selectedFileIsMethodMerge === true
                    ? 'Resolving method conflict…'
                    : 'Applying file resolution…'
        };
    }
    return { active: false, message: '' };
}

export function buildFileContentLoadingMessage() {
    return 'Loading file comparison…';
}