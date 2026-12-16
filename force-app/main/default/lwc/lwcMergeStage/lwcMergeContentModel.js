/**
 * Selected-file content preview presentation (CONTENT_READ_BOUNDED).
 */

import { buildSideBySideDiffRows } from './lwcMergeLineDiff';
import { humanChangeClassificationLabel } from './lwcMergeLifecycleModel';

export const CONTENT_AVAILABILITY = {
    PRESENT: 'PRESENT',
    EMPTY: 'EMPTY',
    ABSENT: 'ABSENT',
    BINARY: 'BINARY',
    TOO_LARGE: 'TOO_LARGE',
    UNRESOLVED: 'UNRESOLVED',
    DELETED: 'DELETED',
    CONTENT_UNAVAILABLE: 'CONTENT_UNAVAILABLE',
    OMITTED: 'OMITTED',
    INVALID_ENCODING: 'INVALID_ENCODING'
};

export const BOUNDED_PROJECTION = 'CONTENT_READ_BOUNDED';

export const INSPECTION_CONTENT_SCOPE = {
    ACTIVE: 'ACTIVE',
    HISTORICAL: 'HISTORICAL'
};

export function normalizeInspectionScope(value) {
    if (value === INSPECTION_CONTENT_SCOPE.HISTORICAL) {
        return INSPECTION_CONTENT_SCOPE.HISTORICAL;
    }
    if (value === INSPECTION_CONTENT_SCOPE.ACTIVE) {
        return INSPECTION_CONTENT_SCOPE.ACTIVE;
    }
    return null;
}

export function availabilityUserMessage(sideLabel, availability) {
    switch (availability) {
        case CONTENT_AVAILABILITY.PRESENT:
            return null;
        case CONTENT_AVAILABILITY.EMPTY:
            return 'Empty file';
        case CONTENT_AVAILABILITY.ABSENT:
            return sideLabel === 'Base'
                ? 'Base not available'
                : 'File does not exist in this version';
        case CONTENT_AVAILABILITY.BINARY:
            return 'Binary content cannot be displayed as text';
        case CONTENT_AVAILABILITY.TOO_LARGE:
            return 'File exceeds the inline preview limit';
        case CONTENT_AVAILABILITY.UNRESOLVED:
            return 'Resolve remaining conflicts to view the proposed file';
        case CONTENT_AVAILABILITY.DELETED:
            return 'The proposed result removes this file';
        case CONTENT_AVAILABILITY.CONTENT_UNAVAILABLE:
            return 'Content is unavailable for preview';
        case CONTENT_AVAILABILITY.OMITTED:
            return 'Content was omitted from this preview response';
        case CONTENT_AVAILABILITY.INVALID_ENCODING:
            return 'File cannot be displayed as valid UTF-8';
        default:
            return availability
                ? `Content unavailable (${availability})`
                : 'Content unavailable';
    }
}

export function sideDisplayText(side, sideLabel = null) {
    if (!side || typeof side !== 'object') {
        return { text: '', message: 'Content unavailable', showCode: false };
    }
    const availability = side.availability || CONTENT_AVAILABILITY.CONTENT_UNAVAILABLE;
    if (availability === CONTENT_AVAILABILITY.PRESENT) {
        return {
            text: side.text == null ? '' : String(side.text),
            message: null,
            showCode: true
        };
    }
    if (availability === CONTENT_AVAILABILITY.EMPTY) {
        return {
            text: '',
            message: availabilityUserMessage(sideLabel, availability),
            showCode: true
        };
    }
    return {
        text: '',
        message: availabilityUserMessage(sideLabel, availability),
        showCode: false
    };
}

export function buildContentRequestDescriptor(context) {
    if (!context) {
        return null;
    }
    const { sessionId, bundleIdentity, relativePath, revision } = context;
    if (
        !sessionId ||
        !bundleIdentity ||
        !relativePath ||
        revision == null
    ) {
        return null;
    }
    return {
        sessionId: String(sessionId),
        bundleIdentity: String(bundleIdentity),
        relativePath: String(relativePath),
        revision: Number(revision)
    };
}

export function buildApexContentRequestJson(descriptor) {
    if (!descriptor) {
        return null;
    }
    return JSON.stringify({
        bundleId: descriptor.bundleIdentity,
        relativePath: descriptor.relativePath,
        expectedRevision: descriptor.revision
    });
}

export function contentResponseMatchesRequest(descriptor, payload, preview) {
    if (!descriptor || !payload || payload.success === false) {
        return false;
    }
    if (
        payload.lwcMergeSessionId &&
        payload.lwcMergeSessionId !== descriptor.sessionId
    ) {
        return false;
    }
    const filePreview = preview || payload.fileContentPreview;
    if (!filePreview) {
        return false;
    }
    if (filePreview.bundleId !== descriptor.bundleIdentity) {
        return false;
    }
    if (filePreview.relativePath !== descriptor.relativePath) {
        return false;
    }
    if (
        filePreview.revision != null &&
        Number(filePreview.revision) !== Number(descriptor.revision)
    ) {
        return false;
    }
    return true;
}

export function isBoundedContentProjection(payload) {
    return payload?.sessionEnvelopeProjection === BOUNDED_PROJECTION;
}

export function fileAllowsWholeFileFallback(file) {
    if (!file) {
        return false;
    }
  if (file.allowsResolve === true) {
        return true;
    }
    if (
        file.isMethodMerge ||
        file.resolutionStatus === 'METHOD_MERGE_REQUIRED' ||
        file.requiresMethodMerge === true
    ) {
        const preview = file.methodMergePreview;
        if (!preview) {
            return file.resolutionStatus === 'UNRESOLVED_CONFLICT';
        }
        return preview.fullyResolved !== true;
    }
    return false;
}

export function fileHasResolvableDeclarationChoices(file) {
    const declarations = file?.methodMergePreview?.declarations || [];
    return declarations.some(
        (decl) =>
            decl.status === 'CONFLICT' ||
            decl.status === 'RESOLVED' ||
            decl.status === 'DELETION_PENDING'
    );
}

export function humanResolutionStatusLabel(resolutionStatus) {
    switch (resolutionStatus) {
        case 'AUTO_RESOLVED':
            return 'Automatically resolved';
        case 'UNRESOLVED_CONFLICT':
            return 'Unresolved conflict';
        case 'METHOD_MERGE_REQUIRED':
            return 'Method merge required';
        case 'DELETION_PENDING':
            return 'Deletion pending approval';
        case 'RESOLVED':
            return 'Resolved';
        default:
            return resolutionStatus || 'Unknown';
    }
}

export function buildFileContentPresentation(preview) {
    if (!preview) {
        return null;
    }

    const base = sideDisplayText(preview.base, 'Base');
    const source = sideDisplayText(preview.source, 'Source');
    const destination = sideDisplayText(preview.destination, 'Destination');
    const proposed = sideDisplayText(preview.proposed, 'Proposed');

    const sourceDestDiff = buildSideBySideDiffRows(
        source.showCode ? source.text : '',
        destination.showCode ? destination.text : ''
    );
    const baseSourceDiff =
        preview.base?.availability === CONTENT_AVAILABILITY.PRESENT
            ? buildSideBySideDiffRows(base.text, source.text)
            : null;

    const proposedAvailable =
        preview.proposed?.availability === CONTENT_AVAILABILITY.PRESENT ||
        preview.proposed?.availability === CONTENT_AVAILABILITY.EMPTY;

    const baseAvailability = preview.base?.availability || null;
    const baseCommonAvailable = baseAvailability === CONTENT_AVAILABILITY.PRESENT;
    const inspectionScope = normalizeInspectionScope(preview.inspectionScope);

    return {
        bundleId: preview.bundleId,
        relativePath: preview.relativePath,
        revision: preview.revision,
        fileType: preview.fileType,
        changeClassification: preview.changeClassification,
        changeClassificationLabel: humanChangeClassificationLabel(
            preview.changeClassification
        ),
        inspectionScope,
        historicalSnapshotMessage:
            inspectionScope === INSPECTION_CONTENT_SCOPE.HISTORICAL
                ? 'Original merge snapshot — this content reflects the versions used during the merge, not necessarily the current Git branches.'
                : null,
        resolutionStatus: preview.resolutionStatus,
        resolutionStatusLabel: humanResolutionStatusLabel(
            preview.resolutionStatus
        ),
        base,
        source,
        destination,
        proposed,
        proposedAvailable,
        proposedMessage: proposed.message,
        proposedText: proposed.showCode ? proposed.text : '',
        sourceDestDiff,
        baseSourceDiff,
        showSourceDestComparison: true,
        baseCommonAvailable,
        baseAbsentMessage: baseCommonAvailable
            ? null
            : base.message || 'No common base file available.'
    };
}