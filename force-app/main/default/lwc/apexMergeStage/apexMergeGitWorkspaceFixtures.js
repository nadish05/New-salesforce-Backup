export const APEX_PUBLISH_SHA = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
export const APEX_REVERT_SHA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

export function apexGitWorkspaceStatus(sha) {
    return {
        mergeKind: 'APEX',
        remoteVerificationSucceeded: true,
        publishedCommitSha: sha
    };
}

export function apexPublishResponse(sha = APEX_PUBLISH_SHA) {
    return {
        success: true,
        publishState: 'PUBLISHED',
        publishedCommitSha: sha,
        noGitCommit: false,
        gitWorkspaceStatus: {
            ...apexGitWorkspaceStatus(sha),
            gitCommitCreated: true,
            noGitChangesRequired: false
        }
    };
}

export function apexNoChangePublishResponse(sha = APEX_PUBLISH_SHA) {
    return {
        success: true,
        publishState: 'PUBLISHED',
        publishedCommitSha: sha,
        noGitCommit: true,
        gitWorkspaceStatus: {
            ...apexGitWorkspaceStatus(sha),
            gitCommitCreated: false,
            noGitChangesRequired: true
        }
    };
}

export function apexRevertResponse(revertSha = APEX_REVERT_SHA) {
    return {
        success: true,
        mergeSessionId: 'ms-1',
        revertState: 'REVERTED',
        revertCommitSha: revertSha,
        gitWorkspaceStatus: {
            ...apexGitWorkspaceStatus(revertSha),
            revertCommitSha: revertSha,
            revertNoGitCommit: false,
            revertTerminal: true,
            revertOutcome: 'REVERTED'
        }
    };
}

export function apexNoOpRevertResponse() {
    return {
        success: true,
        mergeSessionId: 'ms-1',
        revertState: 'REVERTED',
        revertCommitSha: null,
        revertNoGitCommit: true,
        gitWorkspaceStatus: {
            mergeKind: 'APEX',
            remoteVerificationSucceeded: true,
            revertCommitSha: null,
            revertNoGitCommit: true,
            revertTerminal: true,
            revertOutcome: 'REVERTED',
            deploymentEvidenceSuperseded: true
        }
    };
}

export function activeApexWorkspaceReadResponse(
    sessionId = 'ms-active-1',
    options = {}
) {
    const {
        status = 'PREVIEWED',
        comparisonId = 'cmp-1',
        deploymentPlanId = 'plan-1',
        classes = [],
        gitWorkspaceStatus = {},
        publish = null,
        publicationRecovery = {
            recovery: { bindablePublicationEvidence: false }
        }
    } = options;
    return {
        success: true,
        mergeSessionId: sessionId,
        status,
        comparisonId,
        deploymentPlanId,
        gitPins: {},
        inputMergePins: {},
        publish,
        revert: null,
        classes: [],
        apexMergeManifest: null,
        publicationRecovery,
        gitWorkspaceStatus,
        activeWorkspace: { classes }
    };
}

/** mapClassPreviewResponse-shaped class row (preview fields at top level). */
export function activeApexWorkspaceClassRow(
    metadataName,
    conflictState,
    previewResponse
) {
    return {
        metadataName,
        conflictState,
        ...previewResponse
    };
}

export function activeApexWorkspacePendingClass(metadataName) {
    return activeApexWorkspacePendingFullClass(metadataName);
}

export function activeApexWorkspacePendingFullClass(metadataName = 'Alpha') {
    return {
        metadataName,
        mergeMode: 'FULL',
        conflictState: 'PENDING',
        hasConflicts: false,
        mergedContent: '',
        preview: { cls: null, metaXml: '' }
    };
}

export function activeApexWorkspaceFullClassUnresolved(metadataName = 'Alpha') {
    return activeApexWorkspaceClassRow(metadataName, 'UNRESOLVED', {
        mergeMode: 'FULL',
        hasConflicts: true,
        conflicts: [
            {
                conflictKey: 'body',
                sourceContent: 'a',
                destinationContent: 'b'
            }
        ],
        mergedContent: '',
        compositionReady: false
    });
}

export function activeApexWorkspaceFullClassResolved(metadataName = 'Alpha') {
    return activeApexWorkspaceClassRow(metadataName, 'NONE', {
        mergeMode: 'FULL',
        hasConflicts: false,
        conflicts: [],
        mergedContent: `public class ${metadataName} {}`,
        preview: { cls: null, metaXml: '<xml/>' }
    });
}

export function activeApexWorkspaceMethodClassPartial(metadataName = 'WeatherService') {
    return activeApexWorkspaceClassRow(metadataName, 'UNRESOLVED', {
        mergeMode: 'METHOD',
        conflictCount: 1,
        declarationConflictCount: 0,
        nestedClassConflictCount: 0,
        nestedClassComposeReady: true,
        compositionReady: false,
        hasConflicts: true,
        methods: [
            {
                methodKey: 'run()',
                scopedMethodKey: `${metadataName}#run()`,
                declaringClassQualifiedName: metadataName,
                status: 'CONFLICT'
            }
        ],
        nestedClasses: []
    });
}

export function activeApexWorkspaceMethodClassResolvedNotComposed(
    metadataName = 'WeatherService'
) {
    return activeApexWorkspaceClassRow(metadataName, 'NONE', {
        mergeMode: 'METHOD',
        resolved: true,
        conflictCount: 0,
        declarationConflictCount: 0,
        nestedClassConflictCount: 0,
        nestedClassComposeReady: true,
        compositionReady: false,
        hasConflicts: false,
        mergedContent: null,
        methods: [
            {
                methodKey: 'run()',
                scopedMethodKey: `${metadataName}#run()`,
                declaringClassQualifiedName: metadataName,
                status: 'RESOLVED'
            }
        ],
        nestedClasses: []
    });
}

export function activeApexWorkspaceMethodClassComposed(metadataName = 'WeatherService') {
    const mergedContent = `public class ${metadataName} { void run() {} }`;
    return activeApexWorkspaceClassRow(metadataName, 'NONE', {
        mergeMode: 'METHOD',
        resolved: true,
        conflictCount: 0,
        declarationConflictCount: 0,
        nestedClassConflictCount: 0,
        nestedClassComposeReady: true,
        compositionReady: true,
        hasConflicts: false,
        methods: [
            {
                methodKey: 'run()',
                scopedMethodKey: `${metadataName}#run()`,
                declaringClassQualifiedName: metadataName,
                status: 'RESOLVED'
            }
        ],
        mergedContent,
        preview: { cls: mergedContent, metaXml: '' }
    });
}

export function apexSessionPublishStatus(sha = APEX_PUBLISH_SHA) {
    return {
        success: true,
        status: 'RESOLVED',
        publish: {
            publishState: 'PUBLISHED',
            publishedCommitSha: sha
        },
        gitWorkspaceStatus: apexGitWorkspaceStatus(sha)
    };
}