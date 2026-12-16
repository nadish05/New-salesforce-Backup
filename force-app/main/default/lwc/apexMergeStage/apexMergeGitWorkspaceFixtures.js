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
        gitWorkspaceStatus: apexGitWorkspaceStatus(sha)
    };
}

export function apexRevertResponse(revertSha = APEX_REVERT_SHA) {
    return {
        success: true,
        mergeSessionId: 'ms-1',
        revertState: 'REVERTED',
        revertCommitSha: revertSha,
        gitWorkspaceStatus: apexGitWorkspaceStatus(revertSha)
    };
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