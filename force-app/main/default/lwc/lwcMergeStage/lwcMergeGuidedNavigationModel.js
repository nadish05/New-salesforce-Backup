/**
 * Guided navigation presentation for lwcMergeStage (no new eligibility).
 */

import { buildAttentionFileKeyOrder } from './lwcMergeStageSessionModel';
import { buildAttentionDeclarationIds } from './lwcMergeDeclarationModel';

export function shouldOfferGuidedNavigation(input) {
    return (
        input.inspectionMode !== true &&
        input.hasPreview === true &&
        input.sessionExpired !== true &&
        input.isLifecycleBusy !== true
    );
}

export function buildRemainingWorkLines(input) {
    const lines = [];
    const files = input.attentionFileCount || 0;
    const declarations = input.attentionDeclarationCount || 0;
    const approvals = input.pendingApprovalCount || 0;

    if (files > 0) {
        lines.push(
            `${files} file${files === 1 ? '' : 's'} need attention`
        );
    }
    if (declarations > 0) {
        lines.push(
            `${declarations} method decision${declarations === 1 ? '' : 's'} remaining`
        );
    }
    if (approvals > 0) {
        lines.push(
            `${approvals} approval${approvals === 1 ? '' : 's'} required`
        );
    }
    if (
        lines.length === 0 &&
        input.readyToSeal === true &&
        input.hasPreview === true
    ) {
        lines.push('All required decisions complete');
    }
    return lines;
}

function findFileRow(bundleRows, fileKey) {
    for (const bundle of bundleRows || []) {
        const match = (bundle.fileRows || []).find((row) => row.key === fileKey);
        if (match) {
            return { bundle, file: match };
        }
    }
    return { bundle: null, file: null };
}

function fileHasLocalApprovalWork(fileRow) {
    return (
        fileRow?.scopePending === true || fileRow?.deletionPending === true
    );
}

export function computeGuidedTargetAfterDeclarationResolution(input) {
    const {
        bundleRows,
        currentFileKey,
        declarationRows,
        resolvedDeclarationId
    } = input;

    const attentionDecls = buildAttentionDeclarationIds(declarationRows || []);
    if (
        resolvedDeclarationId &&
        attentionDecls.includes(resolvedDeclarationId)
    ) {
        return { type: 'none' };
    }

    if (attentionDecls.length > 0) {
        return {
            type: 'declaration',
            fileKey: currentFileKey,
            declarationId: attentionDecls[0]
        };
    }

    const { file } = findFileRow(bundleRows, currentFileKey);
    if (file?.scopePending === true || file?.deletionPending === true) {
        return { type: 'stay_on_file', fileKey: currentFileKey };
    }
    if (file?.needsAttention === true && file?.isMethodMerge === true) {
        return {
            type: 'stay_on_file',
            fileKey: currentFileKey,
            openMethodMerge: true
        };
    }

    return computeGuidedTargetAfterFileResolution({
        bundleRows,
        resolvedFileKey: currentFileKey
    });
}

export function computeGuidedTargetAfterFileResolution(input) {
    const { bundleRows, resolvedFileKey } = input;
    const keys = buildAttentionFileKeyOrder(bundleRows || []);
    if (!keys.length) {
        return { type: 'complete' };
    }

    if (keys.length === 1) {
        return { type: 'file', fileKey: keys[0] };
    }

    const resolvedIndex = keys.indexOf(resolvedFileKey);
    if (resolvedIndex < 0) {
        return { type: 'file', fileKey: keys[0] };
    }
    const nextIndex =
        resolvedIndex >= keys.length - 1 ? 0 : resolvedIndex + 1;
    return { type: 'file', fileKey: keys[nextIndex] };
}

export function computeGuidedTargetAfterApproval(input) {
    const { bundleRows, currentFileKey } = input;
    const attentionDecls = buildAttentionDeclarationIds(
        input.declarationRows || []
    );
    if (attentionDecls.length > 0) {
        return {
            type: 'declaration',
            fileKey: currentFileKey,
            declarationId: attentionDecls[0]
        };
    }
    const { file } = findFileRow(bundleRows, currentFileKey);
    if (fileHasLocalApprovalWork(file) || file?.needsAttention === true) {
        return { type: 'stay_on_file', fileKey: currentFileKey };
    }
    return computeGuidedTargetAfterFileResolution({
        bundleRows,
        resolvedFileKey: currentFileKey
    });
}

export function resolveVisibleAttentionFileKey(bundleRows, attentionOnly) {
    const keys = buildAttentionFileKeyOrder(bundleRows || []);
    if (!keys.length) {
        return null;
    }
    return keys[0];
}