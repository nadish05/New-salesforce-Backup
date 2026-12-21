/**
 * Completed Apex merge inspection — read contract and workspace hydration.
 */

import {
    CLASS_STATUS,
    FULL_MERGE_MODE,
    METHOD_MERGE_MODE
} from './apexMergeMethodInventory';
function resolveApexClassIdentity(record) {
    if (!record) {
        return '';
    }
    const fromName = String(record.File_Name__c || record.fileName || '').trim();
    if (fromName) {
        return fromName.replace(/\.cls$/i, '');
    }
    const path = String(record.File_Path__c || record.filePath || '').trim();
    if (!path) {
        return '';
    }
    const parts = path.split(/[/\\]/);
    const file = parts[parts.length - 1] || '';
    return file.replace(/\.cls$/i, '');
}

export const APEX_INSPECTION_SCOPE = {
    COMPLETED_SEALED: 'COMPLETED_SEALED',
    COMPLETED_REVERTED: 'COMPLETED_REVERTED'
};

export const APEX_INSPECTION_ERROR = {
    INSPECTION_NOT_AVAILABLE: 'INSPECTION_NOT_AVAILABLE',
    SESSION_NOT_FOUND: 'SESSION_NOT_FOUND',
    APEX_ORDERING_CONFLICT: 'APEX_ORDERING_CONFLICT'
};

export function buildCompletedApexInspectionReadExtensions(options = {}) {
    const inspection = { requested: true };
    const metadataName = String(options.metadataName || '').trim();
    if (metadataName) {
        inspection.metadataName = metadataName;
    }
    return { inspection };
}

export function parseCompletedApexInspectionPayload(payload) {
    if (!payload || typeof payload !== 'object') {
        return { ok: false, errorCode: null, message: 'Invalid inspection response.' };
    }
    if (payload.success === false) {
        return {
            ok: false,
            errorCode: String(payload.code || payload.errorCode || '').trim() || null,
            message:
                String(payload.error || payload.message || 'Inspection unavailable.').trim()
        };
    }
    const inspection =
        payload.completedApexInspection && typeof payload.completedApexInspection === 'object'
            ? payload.completedApexInspection
            : null;
    if (!inspection) {
        return {
            ok: false,
            errorCode: APEX_INSPECTION_ERROR.INSPECTION_NOT_AVAILABLE,
            message: 'Completed inspection data was not returned for this session.'
        };
    }
    return {
        ok: true,
        inspection: normalizeCompletedInspection(inspection)
    };
}

function normalizeCompletedInspection(raw) {
    const limitations = Array.isArray(raw.limitations)
        ? raw.limitations.map((entry) => String(entry))
        : [];
    const classes = Array.isArray(raw.classes) ? raw.classes.map(normalizeClass) : [];
    return {
        inspectionScope: String(raw.inspectionScope || '').trim(),
        mergeSessionId: String(raw.mergeSessionId || '').trim(),
        status: String(raw.status || '').trim(),
        sealedAt: raw.sealedAt || null,
        comparisonId: raw.comparisonId || null,
        deploymentPlanId: raw.deploymentPlanId || null,
        publishedCommitSha: firstValidSha([
            raw.publishedCommitSha,
            raw.publish?.publishedCommitSha,
            raw.gitPins?.apexPublicationSha,
            raw.deploymentEvidence?.publishedCommitSha
        ]),
        publish: raw.publish && typeof raw.publish === 'object' ? raw.publish : null,
        revert: raw.revert && typeof raw.revert === 'object' ? raw.revert : null,
        apexMergeManifest:
            raw.apexMergeManifest && typeof raw.apexMergeManifest === 'object'
                ? raw.apexMergeManifest
                : null,
        gitPins: raw.gitPins && typeof raw.gitPins === 'object' ? raw.gitPins : null,
        inputMergePins:
            raw.inputMergePins && typeof raw.inputMergePins === 'object'
                ? raw.inputMergePins
                : null,
        deploymentEvidence:
            raw.deploymentEvidence && typeof raw.deploymentEvidence === 'object'
                ? raw.deploymentEvidence
                : null,
        classes,
        limitations,
        gitWorkspaceStatus:
            raw.gitWorkspaceStatus && typeof raw.gitWorkspaceStatus === 'object'
                ? raw.gitWorkspaceStatus
                : null
    };
}

function normalizeClass(entry) {
    if (!entry || typeof entry !== 'object') {
        return null;
    }
    const mode =
        String(entry.mergeMode || entry.mode || '').toUpperCase() === FULL_MERGE_MODE
            ? FULL_MERGE_MODE
            : METHOD_MERGE_MODE;
    return {
        metadataName:
            entry.metadataName ||
            entry.className ||
            entry.name ||
            '',
        mergeMode: mode,
        status: String(entry.status || CLASS_STATUS.RESOLVED).toUpperCase(),
        mergedContent: entry.mergedContent || entry.mergedPreview || null,
        compositionReady: entry.compositionReady !== false,
        methods: Array.isArray(entry.methods) ? entry.methods : [],
        declarationInventory: entry.declarationInventory || entry.declarations || null,
        nestedClasses: entry.nestedClasses || null,
        limitations: Array.isArray(entry.limitations)
            ? entry.limitations.map(String)
            : [],
        contentTruncated: entry.contentTruncated === true,
        threeWayClsNotRetained:
            entry.threeWayClsNotRetained === true ||
            (Array.isArray(entry.limitations) &&
                entry.limitations.some((c) =>
                    String(c).includes('THREE_WAY_CLS_NOT_RETAINED')
                ))
    };
}

function firstValidSha(candidates) {
    for (const value of candidates || []) {
        const sha = String(value || '').trim();
        if (/^[a-f0-9]{40}$/i.test(sha)) {
            return sha.toLowerCase();
        }
    }
    return null;
}

export function resolveHistoricalApexPublicationSha(inspection) {
    return firstValidSha([
        inspection?.publishedCommitSha,
        inspection?.publish?.publishedCommitSha,
        inspection?.gitPins?.apexPublicationSha
    ]);
}

export function isInspectionScopeReverted(inspection) {
    return (
        inspection?.inspectionScope === APEX_INSPECTION_SCOPE.COMPLETED_REVERTED ||
        String(inspection?.status || '').toUpperCase() === 'REVERTED'
    );
}

export function buildInspectionClassRows(inspection, eligibleRecords) {
    const eligible = Array.isArray(eligibleRecords) ? eligibleRecords : [];
    const byName = new Map();
    (inspection?.classes || []).forEach((cls) => {
        if (cls?.metadataName) {
            byName.set(String(cls.metadataName).toLowerCase(), cls);
        }
    });

    return eligible.map((record) => {
        const metadataName = resolveApexClassIdentity(record);
        const key = metadataName;
        const inv = byName.get(String(metadataName).toLowerCase());
        const mergeMode = inv?.mergeMode || null;
        const status =
            inv?.status === CLASS_STATUS.RESOLVED
                ? CLASS_STATUS.RESOLVED
                : CLASS_STATUS.RESOLVED;
        return {
            key,
            metadataName,
            status,
            statusLabel: 'Resolved',
            badgeClass: 'slds-badge slds-theme_success',
            mergeMode,
            errorMessage: null,
            proposedClassAiEligibility: null
        };
    });
}

export function buildInspectionPreviewData(classEntry) {
    if (!classEntry) {
        return null;
    }
    const methodMode = classEntry.mergeMode === METHOD_MERGE_MODE;
    const preview = {
        mergeMode: classEntry.mergeMode,
        mergedContent: classEntry.mergedContent || '',
        compositionReady: classEntry.compositionReady === true,
        conflictCount: 0,
        declarationConflictCount: 0,
        nestedClassConflictCount: 0,
        nestedClassComposeReady: true,
        hasConflicts: false,
        conflicts: [],
        methods: methodMode ? classEntry.methods || [] : [],
        inspectionLimitations: classEntry.limitations || [],
        contentTruncated: classEntry.contentTruncated === true,
        threeWayClsNotRetained: classEntry.threeWayClsNotRetained === true
    };
    if (classEntry.mergeMode === FULL_MERGE_MODE) {
        preview.hasConflicts = false;
    }
    return preview;
}

function isSealedGitPublicationPublished(inspection) {
    const publishState = String(inspection?.publish?.publishState || '')
        .trim()
        .toUpperCase();
    return publishState === 'PUBLISHED';
}

export function completedInspectionRevertEligible(inspection, context = {}) {
    if (!inspection || isInspectionScopeReverted(inspection)) {
        return false;
    }
    if (context.inspectionMode !== true) {
        return false;
    }
    if (context.blockGitMutations === true) {
        return false;
    }
    if (context.isReverting === true || context.isPublishing === true) {
        return false;
    }
    if (inspection.inspectionScope !== APEX_INSPECTION_SCOPE.COMPLETED_SEALED) {
        return false;
    }
    if (!isSealedGitPublicationPublished(inspection)) {
        return false;
    }
    if (inspection.deploymentEvidence?.deploymentEvidenceSuperseded === true) {
        return false;
    }
    const publishedSha = resolveHistoricalApexPublicationSha(inspection);
    if (!publishedSha) {
        return false;
    }
    if (context.gitWorkspacePublicationReady !== true) {
        return false;
    }
    if (context.sessionReverted === true) {
        return false;
    }
    return true;
}

export function humanizeInspectionError(code, message) {
    const normalized = String(code || '').trim().toUpperCase();
    if (normalized === APEX_INSPECTION_ERROR.SESSION_NOT_FOUND) {
        return 'This Apex merge session is no longer available. Return to Deployment Review.';
    }
    if (normalized === APEX_INSPECTION_ERROR.INSPECTION_NOT_AVAILABLE) {
        return 'Completed Apex merge inspection is not available for this session.';
    }
    if (normalized === APEX_INSPECTION_ERROR.APEX_ORDERING_CONFLICT) {
        return 'Apex publication cannot be reverted safely right now because of merge ordering on the source branch. Review the message and try again later.';
    }
    return message || 'Unable to load completed Apex merge inspection.';
}

export function inspectionLimitationsNotice(inspection, classEntry) {
    const codes = new Set([
        ...(inspection?.limitations || []),
        ...(classEntry?.limitations || [])
    ]);
    const parts = [];
    if (codes.has('THREE_WAY_CLS_NOT_RETAINED') || classEntry?.threeWayClsNotRetained) {
        parts.push(
            'Source and destination comparison bodies were not retained for every class. Review merge decisions in the inventory and sealed manifest.'
        );
    }
    if (classEntry?.contentTruncated || codes.has('CONTENT_TRUNCATED')) {
        parts.push(
            'Displayed code may be truncated. Do not treat this preview as the complete published artifact.'
        );
    }
    if (inspection?.deploymentEvidence?.deploymentEvidenceSuperseded) {
        parts.push(
            'Deployment preparation evidence from this publication is no longer authoritative.'
        );
    }
    return parts.join(' ');
}