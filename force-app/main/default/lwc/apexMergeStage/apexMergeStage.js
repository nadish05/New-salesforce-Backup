import { LightningElement, api, track } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import createMergeSession from '@salesforce/apex/ApexMergeController.createMergeSession';
import previewClassMerge from '@salesforce/apex/ApexMergeController.previewClassMerge';
import resolveClassMerge from '@salesforce/apex/ApexMergeController.resolveClassMerge';
import publishClassMerge from '@salesforce/apex/ApexMergeController.publishClassMerge';
import revertPublishedMerge from '@salesforce/apex/ApexMergeController.revertPublishedMerge';
import persistApexSupersededSafetyMarkerBeforeRevert from '@salesforce/apex/DeploymentPlanController.persistApexSupersededSafetyMarkerBeforeRevert';
import reconcilePendingApexRevertSafetyMarker from '@salesforce/apex/DeploymentPlanController.reconcilePendingApexRevertSafetyMarker';
import getMergeSessionStatus from '@salesforce/apex/ApexMergeController.getMergeSessionStatus';
import readApexMergeSession from '@salesforce/apex/ApexMergeController.readApexMergeSession';
import sealMergeManifest from '@salesforce/apex/ApexMergeController.sealMergeManifest';
import {
    buildGitOperationConfirmationRequest,
    buildPublishedFileReviewContentRequest,
    buildPublishedFileReviewListRequest,
    extractPublishedFileReviewContent,
    buildPublicationSuccessSummary,
    buildPublishedFileLineRows,
    buildSessionReadExtensionsJson,
    decoratePublishedFileRows,
    publishedFileReviewPanelSubtitle,
    publishedFileReviewPanelTitle,
    resolvePublishedFileDisplayName,
    isApexPublicationDisplaySuccess,
    isApexRevertDisplaySuccess,
    isApexRevertNoOpSuccess,
    isApexVerifiedNoChangePublication,
    buildGitRevertVerificationEvidence,
    isGitOperationConfirmationAuthoritative,
    isHistoricalGitWorkspaceResponse,
    isValidGitCommitSha40,
    readApexAffectedClassCount,
    resolveApexPreparedSourceCommitSha,
    resolveApexRevertReviewCommitSha,
    APEX_NO_CHANGE_PUBLICATION_MESSAGE,
    MERGE_AI_PANEL_EMPTY_HINT,
    MERGE_AI_PANEL_LOADING_DETAIL,
    MERGE_AI_PANEL_LOADING_TITLE,
    MERGE_AI_PANEL_SUBTITLE,
    MERGE_AI_SCOPE,
    MERGE_AI_PROVIDER,
    MERGE_AI_TARGET,
    MERGE_KIND,
    buildApexMergeAiIndividualOptions,
    captureApexProposedClassAiEligibilityEvidence,
    isApexProposedClassAnalyzableForMergeAi,
    buildApexMergeAiProposedClassOptions,
    bumpMergeAiProposedGeneration,
    isApexClassProposedMergeCompositionComplete,
    isApexSessionReadyForProposedMergeAi,
    isMergeAiSummaryEligibleForApexProposed,
    isMergeAiSummaryEligibleForApexReview,
    invalidateMergeAiSummaryState,
    mergeAiPublicationToken,
    onMergeAiPublicationBoundariesChanged,
    onMergeAiSelectionChanged,
    runMergeAiGeneration,
    copyMergeAiSummaryText
} from 'c/gitWorkspaceContract';
import {
    CLASS_STATUS,
    FULL_MERGE_MODE,
    METHOD_MERGE_MODE,
    METHOD_RESOLUTION_STRATEGY,
    attachMethodsToNestedInventoryRows,
    buildMethodMergePresentation,
    buildMethodResolutionRequestEntry,
    findMethodRowInPresentation,
    indexNestedClassStatuses,
    methodRowAllowsResolution,
    classHasUnresolvedMethodConflicts,
    isFullMergePreview,
    isMethodMergePreview
} from './apexMergeMethodInventory';
import {
    buildNestedClassPresentationRows,
    buildNestedClassResolutionEntry,
    nestedClassRowAllowsResolution
} from './apexMergeNestedInventory';
import {
    DECLARATION_RESOLUTION_SIDE,
    buildDeclarationResolutionEntry,
    buildDeclarationRows,
    classHasUnresolvedMethodOrDeclarationConflicts,
    formatMethodMergeReadinessSuffix,
    methodMergePreviewFullyResolved
} from './apexMergeDeclarationInventory';
import {
    buildMethodRepreviewConfirmationMessage,
    previewRequiresRepreviewConfirmation,
    summarizeMethodMergeRepreviewImpact
} from './apexMergeRepreviewInventory';
import {
    collectMethodPublishMetadataNames,
    isPublishOutcomeAmbiguous,
    isPublishResponseConfirmed,
    buildApexRevertMarkerRecoveryVerification,
    isDefinitiveRevertRequestRejected,
    isRevertOutcomeAmbiguous,
    isRevertResponseConfirmed,
    shouldRetainPendingRevertSafetyMarker,
    isSessionPublishConfirmed,
    isSessionReverted,
    resolveMergeModeFromResponse,
    sessionRequiresMethodPublish,
    SESSION_STATUS
} from './apexMergePublishLifecycle';
import {
    buildCompletedApexInspectionReadExtensions,
    buildInspectionClassRows,
    buildInspectionPreviewData,
    completedInspectionRevertEligible,
    humanizeInspectionError,
    inspectionLimitationsNotice,
    isInspectionScopeReverted,
    parseCompletedApexInspectionPayload,
    resolveHistoricalApexPublicationSha,
    APEX_INSPECTION_SCOPE
} from './apexMergeInspectionModel';
import {
    adaptActiveWorkspaceClassToPreviewData,
    buildActiveApexWorkspaceReadExtensions,
    humanizeActiveWorkspaceError,
    parseActiveApexWorkspacePayload,
    resolveRecoveredClassRowPresentation,
    validateActiveWorkspaceCorrelation
} from './apexMergeActiveWorkspaceModel';

function resolveApexClassIdentity(record) {
    if (!record) {
        return '';
    }
    const fileName = record.File_Name__c || '';
    if (/\.cls$/i.test(fileName) && !/\.cls-meta\.xml$/i.test(fileName)) {
        return fileName.replace(/\.cls$/i, '');
    }
    const filePath = record.File_Path__c || '';
    if (filePath.includes('/')) {
        const base = filePath.split('/').pop() || '';
        if (/\.cls$/i.test(base)) {
            return base.replace(/\.cls$/i, '');
        }
    }
    return '';
}

function buildEligibleClassKey(record) {
    const metadataName = resolveApexClassIdentity(record);
    return metadataName || record?.Id || '';
}

function buildEligibleRecordBindingSignature(record) {
    const key = buildEligibleClassKey(record);
    const recordId = record?.Id || '';
    const filePath = record?.File_Path__c || '';
    const fileName = record?.File_Name__c || '';
    return `${key}|${recordId}|${filePath}|${fileName}`;
}

function buildEligibleRecordsMultisetSignature(records) {
    return (records || [])
        .map((record) => buildEligibleRecordBindingSignature(record))
        .sort()
        .join(';;');
}

export default class ApexMergeStage extends LightningElement {
    _comparisonId;
    _deploymentPlanId;
    _mergeScopeKey;

    @api
    get comparisonId() {
        return this._comparisonId;
    }

    set comparisonId(value) {
        const next = value || undefined;
        if (next === this._comparisonId) {
            return;
        }
        this._comparisonId = next;
        this._handleMergeBindingScopeChange();
    }

    @api destinationOrgId;
    @api sourceBranch;
    @api inspectionMode = false;
    _resumeMergeSessionId;
    @api blockGitMutations = false;

    @api
    get resumeMergeSessionId() {
        return this._resumeMergeSessionId;
    }

    set resumeMergeSessionId(value) {
        const next = String(value || '').trim() || undefined;
        if (next === this._resumeMergeSessionId) {
            if (
                next &&
                !this.mergeSessionId &&
                !this._activeWorkspaceHydrated &&
                !this._sessionInitPromise
            ) {
                void this._ensureMergeSession();
            }
            return;
        }
        if (next && !this.mergeSessionId && this._sessionInitPromise) {
            this._activeWorkspaceRecoverySeq += 1;
            this._sessionInitPromise = null;
        }
        this._resumeMergeSessionId = next;
        this._scheduleActiveWorkspaceResumeIfNeeded();
    }
    @track _blockApexMergeRecreation = false;

    @api
    get blockApexMergeRecreation() {
        return this._blockApexMergeRecreation === true;
    }

    set blockApexMergeRecreation(value) {
        this._blockApexMergeRecreation = value === true;
    }

    @api
    get deploymentPlanId() {
        return this._deploymentPlanId;
    }

    set deploymentPlanId(value) {
        const next = value || undefined;
        if (next === this._deploymentPlanId) {
            return;
        }
        this._deploymentPlanId = next;
        this._handleMergeBindingScopeChange();
    }

    @api
    get mergeScopeKey() {
        return this._mergeScopeKey;
    }

    set mergeScopeKey(value) {
        const next = value || undefined;
        if (next === this._mergeScopeKey) {
            return;
        }
        this._mergeScopeKey = next;
        this._handleMergeBindingScopeChange();
    }

    _eligibleRecords = [];

    @api
    get eligibleRecords() {
        return this._eligibleRecords;
    }

    set eligibleRecords(value) {
        const next = Array.isArray(value) ? value : [];
        const previousSignature = buildEligibleRecordsMultisetSignature(
            this._eligibleRecords
        );
        const nextSignature = buildEligibleRecordsMultisetSignature(next);

        if (
            previousSignature === nextSignature &&
            this.classRows.length > 0 &&
            next.length > 0
        ) {
            this._eligibleRecords = next;
            this._refreshClassRowsPresentation(next);
            return;
        }

        this._eligibleRecords = next;
        this._syncClassRows({ preserveMatchingRows: true });
    }

    @track classRows = [];
    @track isInitializing = false;
    @track isSealing = false;
    @track isPublishing = false;
    @track mergeSessionId;
    @track selectedClassKey;
    @track previewData;
    @track isLoadingPreview = false;
    @track isResolving = false;
    @track showMethodRepreviewConfirm = false;
    @track sessionError;
    @track publishedCommitSha;
    @track preparedSourceCommitSha = null;
    @track publishedClassCount = null;
    @track authoritativeGitWorkspaceStatus = null;
    @track gitWorkspacePublicationReady = false;
    @track publicationUncertainMessage = null;
    @track publishedFileReviewActive = false;
    @track publishedFileReviewTarget = 'PUBLISH';
    @track publishedFileReviewFiles = [];
    @track publishedFileReviewError = null;
    @track publishedFileReviewListLoading = false;
    @track publishedFileReviewContentLoading = false;
    @track publishedFileReviewContentError = null;
    @track publishedFileReviewContent = null;
    @track publishedFileReviewRawContent = null;
    @track publishedFileReviewTruncated = false;
    @track publishedFileReviewContentReady = false;
    @track publishedFileReviewSelectedPath = null;
    @track publishedFileReviewCodeTheme = 'dark';
    _publishedFileReviewContentSeq = 0;
    @track mergeAiScope = MERGE_AI_SCOPE.OVERALL;
    @track mergeAiProvider = MERGE_AI_PROVIDER.GEMINI;
    @track mergeAiIndividualId = null;
    @track mergeAiLoading = false;
    @track mergeAiError = null;
    @track mergeAiExpanded = true;
    @track mergeAiDisplayedKey = null;
    @track mergeAiDisplay = null;
    @track mergeAiCache = {};
    mergeAiBoundaryToken = null;
    mergeAiProposedGenerationId = 0;
    _mergeAiRequestSeq = 0;
    @track revertCommitSha = null;
    @track sessionPublishConfirmed = false;
    _lastPublishOperationId = null;
    _lastPublishOperationAttempt = 1;
    _mergeCompletionEmitted = false;
    @track sessionReverted = false;
    @track sessionPublishNoGitCommit = false;
    @track sessionRevertNoGitCommit = false;
    _recreateMergeSessionInFlight = false;
    @track sessionBackendStatus;
    @track showRevertPublishedConfirm = false;
    @track isReverting = false;
    @track isLoadingInspection = false;
    @track completedInspection = null;
    @track inspectionClassNotice = '';
    @track apexHistoricalPublicationSha = null;
    _inspectionLoadSeq = 0;
    @track liveRegionMessage = '';
    @track structuralInventoryExpanded = false;
    @track mergedMethodPreviewExpanded = false;

    _continueOperationInFlight = false;
    _sessionInitPromise = null;
    _classPreviewStateByKey = Object.create(null);
    _trackedMergeSessionId;
    _activeWorkspaceRecoverySeq = 0;
    _activeWorkspaceHydrated = false;
    _suppressPassiveBindingDispatch = false;

    statusPollingInterval;

    connectedCallback() {
        if (this.inspectionMode === true) {
            void this._resumeCompletedInspectionSession();
            return;
        }
        void this._ensureMergeSession();
    }

    _scheduleActiveWorkspaceResumeIfNeeded() {
        if (this.inspectionMode === true || !this._resumeMergeSessionId) {
            return;
        }
        if (this.mergeSessionId || this._sessionInitPromise) {
            return;
        }
        void this._ensureMergeSession();
    }

    get isCompletedInspectionMode() {
        return this.inspectionMode === true;
    }

    get inspectionStatusMessage() {
        if (this.sessionError) {
            return this.sessionError;
        }
        const scope = this.completedInspection?.inspectionScope;
        if (scope === APEX_INSPECTION_SCOPE.COMPLETED_REVERTED) {
            return 'Completed Apex merge inspection (publication reverted). Review restored files using the historical publication evidence.';
        }
        if (scope === APEX_INSPECTION_SCOPE.COMPLETED_SEALED) {
            return 'Completed Apex merge inspection (read-only). Review sealed merge decisions and published files.';
        }
        return '';
    }

    disconnectedCallback() {
        invalidateMergeAiSummaryState(this, { clearCache: true });
        this.stopStatusPolling();
    }

    get hasEligibleClasses() {
        return this.classRows.length > 0;
    }

    get navigableClassRows() {
        return this.classRows.map((row) => {
            const isSelected = row.key === this.selectedClassKey;
            let mergeModeHint = '';
            if (row.mergeMode === METHOD_MERGE_MODE) {
                mergeModeHint = ', method merge preview';
            } else if (row.mergeMode === FULL_MERGE_MODE) {
                mergeModeHint = ', full class merge preview';
            }

            return {
                ...row,
                ariaCurrent: isSelected ? 'true' : undefined,
                navButtonClass: `slds-button slds-button_reset slds-text-link merge-class-row${
                    isSelected ? ' merge-class-row_selected' : ''
                }`,
                navAriaLabel: `${row.metadataName}, status ${row.statusLabel}${mergeModeHint}`,
                statusBadgeTitle: `Merge status: ${row.statusLabel}`
            };
        });
    }

    get selectedClassContextLine() {
        const row = this.selectedRow;
        if (!row) {
            return '';
        }
        if (row.mergeMode === METHOD_MERGE_MODE) {
            return 'Merge mode: Method-level preview';
        }
        if (row.mergeMode === FULL_MERGE_MODE) {
            return 'Merge mode: Full-class preview';
        }
        return 'Merge mode: Not previewed yet';
    }

    get fullPreviewActionClass() {
        const active = this.isFullMergePreview ? ' apex-merge-preview-btn_active' : '';
        return `apex-merge-preview-btn slds-m-right_xx-small${active}`;
    }

    get methodPreviewActionClass() {
        const active = this.isMethodMergePreview
            ? ' apex-merge-preview-btn_active'
            : '';
        return `apex-merge-preview-btn${active}`;
    }

    get isDetailPanelBusy() {
        return (
            this.isLoadingPreview ||
            this.isResolving ||
            this.isPublishing ||
            this.isSealing ||
            this.isReverting
        );
    }

    get isSessionMutationBlocked() {
        return (
            this.sessionReverted ||
            this.sessionBackendStatus === SESSION_STATUS.SEALED
        );
    }

    get isMergeWorkspaceLocked() {
        return (
            this.isSessionMutationBlocked ||
            this.isReverting ||
            this.isPublishing ||
            this.isSealing
        );
    }

    get continueActionHint() {
        if (this.allClassesSealed) {
            return 'All eligible classes are resolved. You can continue when ready.';
        }
        return 'Continue is available after every eligible Apex class is resolved.';
    }

    get allClassesSealed() {
        return (
            this.classRows.length > 0 &&
            this.classRows.every(
                (row) => row.status === CLASS_STATUS.RESOLVED
            )
        );
    }

    get requiresMethodGitPublish() {
        return sessionRequiresMethodPublish(this.classRows);
    }

    get isContinueDisabled() {
        if (
            !this.allClassesSealed ||
            this.isInitializing ||
            this.isSealing ||
            this.isPublishing ||
            this.isReverting ||
            this.isLoadingPreview ||
            this.isResolving ||
            this._continueOperationInFlight ||
            this.sessionReverted ||
            this.isSessionMutationBlocked ||
            this._mergeCompletionEmitted
        ) {
            return true;
        }
        if (this.requiresMethodGitPublish && !this.gitWorkspacePublicationReady) {
            return true;
        }
        return false;
    }

    get isPublishMergeDisabled() {
        return (
            !this.allClassesSealed ||
            this.isPublishing ||
            this.isReverting ||
            this.isSealing ||
            this._continueOperationInFlight ||
            this.sessionReverted ||
            this.gitWorkspacePublicationReady ||
            this.isSessionMutationBlocked ||
            !this.requiresMethodGitPublish
        );
    }

    get showPublishMergeAction() {
        return (
            this.requiresMethodGitPublish &&
            !this.sessionReverted &&
            !this.gitWorkspacePublicationReady
        );
    }

    get showPublishedSuccessActions() {
        return this.gitWorkspacePublicationReady && !this.sessionReverted;
    }

    get showPublishStatus() {
        return this.showPublishedSuccessActions;
    }

    get showRevertedStatus() {
        return this.sessionReverted;
    }

    get revertedStatusLabel() {
        return 'REVERTED';
    }

    get revertedStatusMessage() {
        if (this.sessionRevertNoGitCommit === true) {
            return 'Publication was reverted without Git changes. Recreate the merge session when you are ready to merge again.';
        }
        return 'Published changes have been restored to the Source GitHub branch. Recreate the merge session to continue.';
    }

    get showRevertedReviewRestoredFiles() {
        return (
            this.sessionReverted === true &&
            this.sessionRevertNoGitCommit !== true &&
            isValidGitCommitSha40(this.revertCommitSha)
        );
    }

    get showRecreateMergeSessionAction() {
        return (
            this.sessionReverted === true &&
            !this.isReverting &&
            !this.isPublishing &&
            !this._recreateMergeSessionInFlight &&
            !this.isInitializing &&
            this.blockGitMutations !== true
        );
    }

    get isRecreateMergeSessionDisabled() {
        return (
            this._recreateMergeSessionInFlight === true ||
            this.isInitializing ||
            this.blockApexMergeRecreation === true
        );
    }

    get showRevertMergeAction() {
        if (this.isCompletedInspectionMode) {
            return completedInspectionRevertEligible(this.completedInspection, {
                inspectionMode: true,
                blockGitMutations: this.blockGitMutations === true,
                isReverting: this.isReverting === true,
                isPublishing: this.isPublishing === true,
                gitWorkspacePublicationReady: this.gitWorkspacePublicationReady === true,
                sessionReverted: this.sessionReverted === true
            });
        }
        return (
            this.gitWorkspacePublicationReady &&
            !this.sessionReverted &&
            Boolean(this.mergeSessionId) &&
            !this.isReverting &&
            !this.isPublishing &&
            !this.isSealing &&
            !this._continueOperationInFlight &&
            !this._mergeCompletionEmitted
        );
    }

    get publishStatusLabel() {
        return '';
    }

    get publicationSuccessSummary() {
        const noGitCommit =
            this.sessionPublishNoGitCommit === true ||
            this.completedInspection?.publish?.noGitCommit === true;
        const fileCount = noGitCommit
            ? null
            : this.publishedFileReviewFiles.length > 0
              ? this.publishedFileReviewFiles.length
              : typeof this.publishedClassCount === 'number'
                ? this.publishedClassCount
                : null;
        const summary = buildPublicationSuccessSummary({
            sourceBranch: this.sourceBranch,
            commitSha: this.preparedSourceCommitSha || this.publishedCommitSha,
            fileCount,
            target: 'PUBLISH',
            noGitCommit
        });
        if (this.isCompletedInspectionMode) {
            return {
                ...summary,
                title: noGitCommit
                    ? 'Historical merge publication (no Git changes)'
                    : 'Historical Git publication',
                description: noGitCommit
                    ? APEX_NO_CHANGE_PUBLICATION_MESSAGE
                    : 'Read-only inspection of the sealed Apex merge publication on the source branch.'
            };
        }
        return summary;
    }

    get apexRevertedSuccessSummary() {
        const noOpRevert =
            this.sessionRevertNoGitCommit === true ||
            this.completedInspection?.revert?.noGitCommit === true;
        return buildPublicationSuccessSummary({
            sourceBranch: this.sourceBranch,
            commitSha: this.revertCommitSha,
            fileCount: this.publishedFileReviewFiles.length || null,
            target: 'REVERT',
            noOpRevert
        });
    }

    get publishedFileReviewPanelHeading() {
        return publishedFileReviewPanelTitle(this.publishedFileReviewTarget);
    }

    get publishedFileReviewPanelDetail() {
        return publishedFileReviewPanelSubtitle(this.publishedFileReviewTarget);
    }

    get publishedFileReviewDecoratedFiles() {
        return decoratePublishedFileRows(
            this.publishedFileReviewFiles,
            this.publishedFileReviewSelectedPath
        );
    }

    get publishedFileReviewFileCountLabel() {
        const count = this.publishedFileReviewFiles.length;
        return `${count} file${count === 1 ? '' : 's'}`;
    }

    get publishedFileReviewSelectedDisplayName() {
        return (
            resolvePublishedFileDisplayName(
                this.publishedFileReviewSelectedPath
            ) || 'Select a file'
        );
    }

    get publishedFileReviewLineRows() {
        return buildPublishedFileLineRows(this.publishedFileReviewContent);
    }

    get publishedFileReviewCodeSurfaceClass() {
        const theme =
            this.publishedFileReviewCodeTheme === 'light' ? 'light' : 'dark';
        return `git-published-review__code-surface git-published-review__code-surface_${theme}`;
    }

    get publishedFileReviewRootClass() {
        return 'git-published-review';
    }

    get isPublishedFileReviewCopyDisabled() {
        return !this.publishedFileReviewContentReady;
    }

    get showPublishedFileReviewPlaceholder() {
        return (
            !this.publishedFileReviewContentReady &&
            !this.publishedFileReviewContentLoading &&
            !this.publishedFileReviewContentError
        );
    }

    get mergeAiAuthoritativeCommitSha() {
        return this.preparedSourceCommitSha || this.publishedCommitSha || null;
    }

    get showMergeAiPublishedPanel() {
        return isMergeAiSummaryEligibleForApexReview({
            publishedFileReviewActive: this.publishedFileReviewActive,
            publishedFileReviewTarget: this.publishedFileReviewTarget,
            gitWorkspacePublicationReady: this.gitWorkspacePublicationReady,
            sessionReverted: this.sessionReverted,
            commitSha: this.mergeAiAuthoritativeCommitSha
        });
    }

    get _apexMergeOperationInFlight() {
        return (
            this.isLoadingPreview ||
            this.isResolving ||
            this.isPublishing ||
            this.isSealing ||
            this._continueOperationInFlight
        );
    }

    get _activeSelectedClassRow() {
        const key = this.selectedClassKey;
        if (!key) {
            return null;
        }
        return (this.classRows || []).find((row) => row.key === key) || null;
    }

    get _activeClassProposedMergeCompositionComplete() {
        const row = this._activeSelectedClassRow;
        if (!row || !this.previewData) {
            return false;
        }
        const methodPreview = this.isMethodMergePreview;
        const methodValid =
            methodMergePreviewFullyResolved(this.previewData) &&
            this.previewData.compositionReady === true &&
            Boolean(this.mergedPreviewText);
        const fullValid =
            this.isFullMergePreview &&
            !this.hasConflicts &&
            Boolean(this.mergedPreviewText);
        return isApexClassProposedMergeCompositionComplete({
            classStatus: row.status,
            mergeOperationInFlight: this._apexMergeOperationInFlight,
            isMethodPreview: methodPreview,
            methodMergeCompositionValid: methodValid,
            fullMergeCompositionValid: fullValid
        });
    }

    get apexProposedMergeCompositionReady() {
        return isApexSessionReadyForProposedMergeAi({
            allClassesSealed: this.allClassesSealed,
            activeClassCompositionComplete:
                this._activeClassProposedMergeCompositionComplete
        });
    }

    get showMergeAiProposedPanel() {
        if (this.isCompletedInspectionMode) {
            return false;
        }
        return isMergeAiSummaryEligibleForApexProposed({
            mergeSessionId: this.mergeSessionId,
            sessionReverted: this.sessionReverted,
            gitWorkspacePublicationReady: this.gitWorkspacePublicationReady,
            mergeCompositionComplete: this.apexProposedMergeCompositionReady,
            mergeOperationInFlight: this._apexMergeOperationInFlight
        });
    }

    get mergeAiActiveTarget() {
        return MERGE_AI_TARGET.PROPOSED;
    }

    get mergeAiPanelSubtitle() {
        return MERGE_AI_PANEL_SUBTITLE;
    }

    get mergeAiLoadingTitle() {
        return MERGE_AI_PANEL_LOADING_TITLE;
    }

    get mergeAiLoadingDetail() {
        return MERGE_AI_PANEL_LOADING_DETAIL;
    }

    get mergeAiEmptyStateHint() {
        return MERGE_AI_PANEL_EMPTY_HINT;
    }

    get mergeAiShowEmptyHint() {
        return (
            !this.mergeAiHasDisplayedSummary &&
            !this.mergeAiLoading &&
            !this.mergeAiError
        );
    }

    get mergeAiScopeUserLabel() {
        if (this.mergeAiScope === MERGE_AI_SCOPE.CLASS) {
            return 'Individual class';
        }
        return 'Overall merge';
    }

    get mergeAiSelectionUserLabel() {
        if (this.mergeAiScope === MERGE_AI_SCOPE.CLASS) {
            return this.mergeAiIndividualId || null;
        }
        return null;
    }

    get mergeAiDecoratedClassRows() {
        return (this.classRows || []).map((row) => ({
            ...row,
            proposedMergeAiEligible:
                this._isClassProposedMergeAiEligibleRow(row)
        }));
    }

    get mergeAiScopeOptions() {
        return [
            { label: 'Overall merge', value: MERGE_AI_SCOPE.OVERALL },
            { label: 'Individual class', value: MERGE_AI_SCOPE.CLASS }
        ];
    }

    get mergeAiProviderOptions() {
        return [
            { label: 'Gemini 2.5 Flash', value: MERGE_AI_PROVIDER.GEMINI },
            { label: 'GPT-4o Mini', value: MERGE_AI_PROVIDER.OPENAI }
        ];
    }

    get mergeAiIndividualOptions() {
        if (this.mergeAiActiveTarget === MERGE_AI_TARGET.PUBLISH) {
            return buildApexMergeAiIndividualOptions(
                this.publishedFileReviewFiles,
                this.classRows
            );
        }
        return buildApexMergeAiProposedClassOptions(
            this.mergeAiDecoratedClassRows
        );
    }

    get mergeAiShowIndividualSelector() {
        return this.mergeAiScope === MERGE_AI_SCOPE.CLASS;
    }

    get mergeAiIndividualSelectorLabel() {
        return 'Class';
    }

    get mergeAiPanelDisplay() {
        return (
            this.mergeAiDisplay || {
                visibleSections: [],
                sectionGroups: [],
                showFallback: false,
                fallbackContentBlocks: []
            }
        );
    }

    get mergeAiHasDisplayedSummary() {
        return Boolean(this.mergeAiDisplayedKey);
    }

    get mergeAiGenerateDisabled() {
        if (this.mergeAiLoading) {
            return true;
        }
        if (
            this.mergeAiScope === MERGE_AI_SCOPE.CLASS &&
            !this.mergeAiIndividualId
        ) {
            return true;
        }
        return !this.showMergeAiProposedPanel;
    }

    get mergeAiReportToggleLabel() {
        return this.mergeAiExpanded ? 'Collapse' : 'Expand';
    }

    get mergeAiShowFacts() {
        return (this.mergeAiPanelDisplay.statChips || []).length > 0;
    }

    get mergeAiShowContextNotice() {
        return Boolean(this.mergeAiPanelDisplay.contextLimitationNotice);
    }

    get mergeAiShowReportMeta() {
        return (
            this.mergeAiHasDisplayedSummary &&
            (this.mergeAiPanelDisplay.scopeLabel ||
                this.mergeAiPanelDisplay.selectionLabel ||
                this.mergeAiPanelDisplay.provider)
        );
    }

    get mergeAiShowErrorActions() {
        return Boolean(this.mergeAiError) && !this.mergeAiLoading;
    }

    get selectedRow() {
        return this.classRows.find(
            (row) => row.key === this.selectedClassKey
        );
    }

    get hasPreview() {
        return !!this.previewData;
    }

    get isFullMergePreview() {
        return isFullMergePreview(this.previewData);
    }

    get isMethodMergePreview() {
        return isMethodMergePreview(this.previewData);
    }

    get conflictItems() {
        const conflicts = this.previewData?.conflicts;
        if (!Array.isArray(conflicts)) {
            return [];
        }
        return conflicts.map((conflict, index) => ({
            ...conflict,
            _key: conflict?.id || `conflict-${index}`,
            message: conflict?.message || conflict?.description || String(conflict)
        }));
    }

    get hasConflicts() {
        return this.conflictItems.length > 0;
    }

    get mergedPreviewText() {
        return (
            this.previewData?.mergedContent ||
            this.previewData?.mergedPreview ||
            ''
        );
    }

    get showConflictPanel() {
        return (
            this.hasPreview &&
            this.isFullMergePreview &&
            this.hasConflicts
        );
    }

    get showFullMergedPreview() {
        return this.hasPreview && this.isFullMergePreview;
    }

    get showMethodMergedPreview() {
        return (
            this.hasPreview &&
            this.isMethodMergePreview &&
            methodMergePreviewFullyResolved(this.previewData) &&
            Boolean(this.mergedPreviewText)
        );
    }

    get showDeclarationSection() {
        return (
            this.hasPreview &&
            this.isMethodMergePreview &&
            Boolean(this.previewData?.declarations)
        );
    }

    get declarationRows() {
        return buildDeclarationRows(this.previewData?.declarations);
    }

    get nestedClassPresentation() {
        return buildNestedClassPresentationRows(
            this.previewData,
            this.selectedRow?.metadataName
        );
    }

    get nestedInventoryRows() {
        return this.nestedClassPresentation.inventoryRows;
    }

    get nestedWarningRows() {
        return this.nestedClassPresentation.warningRows;
    }

    get hasNestedInventory() {
        return this.nestedInventoryRows.length > 0;
    }

    get hasNestedWarnings() {
        return this.nestedWarningRows.length > 0;
    }

    get showNestedClassSection() {
        return (
            this.hasPreview &&
            this.isMethodMergePreview &&
            Array.isArray(this.previewData?.nestedClasses)
        );
    }

    get methodPresentation() {
        return buildMethodMergePresentation(
            this.previewData,
            this.selectedRow?.metadataName,
            this.nestedClassPresentation.rootQualifiedName
        );
    }

    get rootMethodRows() {
        return this.methodPresentation.rootMethods;
    }

    get unassignedMethodRows() {
        return this.methodPresentation.unassignedMethods;
    }

    get rootMethodHeading() {
        const root = this.methodPresentation.rootQualifiedName;
        return root ? `${root} — Root methods` : 'Root methods';
    }

    get nestedInventoryRowsWithMethods() {
        return attachMethodsToNestedInventoryRows(
            this.nestedInventoryRows,
            this.methodPresentation.methodsByDeclaringClass
        );
    }

    get hasRootMethodInventory() {
        return this.rootMethodRows.length > 0;
    }

    get hasUnassignedMethodInventory() {
        return this.unassignedMethodRows.length > 0;
    }

    get hasMethodInventory() {
        return (
            this.hasRootMethodInventory ||
            this.hasUnassignedMethodInventory ||
            this.nestedInventoryRowsWithMethods.some((row) => row.hasMethods)
        );
    }

    get showMethodInventory() {
        return this.hasPreview && this.isMethodMergePreview;
    }

    get methodPreviewEmpty() {
        if (!this.showMethodInventory) {
            return false;
        }
        const methods = this.previewData?.methods;
        return !Array.isArray(methods) || methods.length === 0;
    }

    get isMethodResolveBusy() {
        return this.isResolving || this.isMergeWorkspaceLocked;
    }

    get showMajorLoadingOverlay() {
        if (this.isCompletedInspectionMode) {
            return this.isLoadingInspection === true || this.isReverting === true;
        }
        return (
            this.isInitializing === true ||
            this.isLoadingPreview === true ||
            this.isResolving === true ||
            this.isPublishing === true ||
            this.isSealing === true ||
            this.isReverting === true
        );
    }

    get majorLoadingMessage() {
        if (this.isLoadingInspection === true) {
            return 'Loading completed Apex merge inspection…';
        }
        return this._majorLoadingMessageDefault();
    }

    get majorLoadingAssistiveLabel() {
        if (this.isLoadingInspection === true) {
            return 'Loading completed Apex merge inspection';
        }
        return this._majorLoadingAssistiveLabelDefault();
    }

    _majorLoadingMessageDefault() {
        if (this.isReverting === true) {
            return 'Reverting Git publication…';
        }
        if (this.isPublishing === true) {
            return 'Publishing merged files to Git…';
        }
        if (this.isSealing === true) {
            return 'Sealing merge manifest…';
        }
        if (this.isInitializing === true) {
            return 'Creating merge session…';
        }
        if (this.isResolving === true) {
            return 'Applying merge resolution…';
        }
        if (this.isLoadingPreview === true) {
            return this.hasPreview
                ? 'Refreshing merge preview…'
                : 'Loading merge preview…';
        }
        return 'Working…';
    }

    _majorLoadingAssistiveLabelDefault() {
        return this._majorLoadingMessageDefault() || 'Merge operation in progress';
    }

    get isMethodPreviewActionDisabled() {
        if (this.isCompletedInspectionMode) {
            return true;
        }
        return (
            this.isLoadingPreview ||
            this.isResolving ||
            this.isMergeWorkspaceLocked
        );
    }

    get isPreviewFullMergeDisabled() {
        if (this.isCompletedInspectionMode) {
            return true;
        }
        return this.isLoadingPreview || this.isMergeWorkspaceLocked;
    }

    _publicationReviewCommitSha(target) {
        if (target === 'REVERT') {
            return this.revertCommitSha;
        }
        return (
            this.apexHistoricalPublicationSha ||
            this.preparedSourceCommitSha ||
            this.publishedCommitSha
        );
    }

    get methodPreviewSummary() {
        if (!this.isMethodMergePreview) {
            return '';
        }
        const methodCount = this.previewData?.conflictCount;
        const methodPart =
            typeof methodCount === 'number'
                ? `${methodCount} method conflict${methodCount === 1 ? '' : 's'}`
                : 'No method conflicts';
        const declCount = this.previewData?.declarationConflictCount;
        const declPart =
            typeof declCount === 'number' && declCount > 0
                ? `${declCount} declaration conflict${declCount === 1 ? '' : 's'}`
                : null;
        const nestedCount = this.previewData?.nestedClassConflictCount;
        const nestedPart =
            typeof nestedCount === 'number' && nestedCount > 0
                ? `${nestedCount} nested class conflict${
                      nestedCount === 1 ? '' : 's'
                  }`
                : null;
        const parts = [methodPart];
        if (declPart) {
            parts.push(declPart);
        }
        if (nestedPart) {
            parts.push(nestedPart);
        }
        return `Method merge preview: ${parts.join('; ')}${formatMethodMergeReadinessSuffix(
            this.previewData
        )}`;
    }

    get showMethodReadinessStrip() {
        return this.hasPreview && this.isMethodMergePreview;
    }

    _isValidReadinessConflictCount(value) {
        return (
            typeof value === 'number' &&
            Number.isFinite(value) &&
            value >= 0
        );
    }

    _readinessConflictCountTotal() {
        const data = this.previewData;
        if (!data) {
            return { total: 0, isConflictTotalKnown: false };
        }

        const fields = [
            data.conflictCount,
            data.nestedClassConflictCount,
            data.declarationConflictCount
        ];

        const isConflictTotalKnown = fields.every((value) =>
            this._isValidReadinessConflictCount(value)
        );

        if (!isConflictTotalKnown) {
            return { total: 0, isConflictTotalKnown: false };
        }

        const total = fields.reduce((sum, value) => sum + value, 0);
        return { total, isConflictTotalKnown: true };
    }

    get readinessConflictLabel() {
        if (!this.showMethodReadinessStrip) {
            return '';
        }

        const { total, isConflictTotalKnown } = this._readinessConflictCountTotal();
        if (!isConflictTotalKnown) {
            return 'Unknown / unavailable';
        }
        if (total === 0) {
            return 'No unresolved conflicts';
        }
        return `${total} unresolved conflict${total === 1 ? '' : 's'}`;
    }

    get readinessConflictToneClass() {
        if (!this.showMethodReadinessStrip) {
            return '';
        }

        const { total, isConflictTotalKnown } = this._readinessConflictCountTotal();
        if (!isConflictTotalKnown) {
            return 'apex-readiness-lane_neutral';
        }
        return total > 0
            ? 'apex-readiness-lane_warning'
            : 'apex-readiness-lane_success';
    }

    get readinessNestedStructureLabel() {
        if (!this.showMethodReadinessStrip) {
            return '';
        }

        const nestedReady = this.previewData?.nestedClassComposeReady;
        if (nestedReady === true) {
            return 'Structurally ready';
        }
        if (nestedReady === false) {
            return 'Structural issues detected';
        }
        return 'Unknown / unavailable';
    }

    get readinessNestedStructureToneClass() {
        if (!this.showMethodReadinessStrip) {
            return '';
        }

        const nestedReady = this.previewData?.nestedClassComposeReady;
        if (nestedReady === true) {
            return 'apex-readiness-lane_success';
        }
        if (nestedReady === false) {
            return 'apex-readiness-lane_warning';
        }
        return 'apex-readiness-lane_neutral';
    }

    get readinessCompositionLabel() {
        if (!this.showMethodReadinessStrip) {
            return '';
        }

        const compositionReady = this.previewData?.compositionReady;
        if (compositionReady === true) {
            return 'Ready to compose';
        }
        if (compositionReady === false) {
            const { total, isConflictTotalKnown } = this._readinessConflictCountTotal();
            if (isConflictTotalKnown && total > 0) {
                return `Blocked — resolve the remaining conflict${
                    total === 1 ? '' : 's'
                }`;
            }
            return 'Blocked — resolve conflicts or structural issues';
        }
        return 'Unknown / unavailable';
    }

    get readinessCompositionToneClass() {
        if (!this.showMethodReadinessStrip) {
            return '';
        }

        const compositionReady = this.previewData?.compositionReady;
        if (compositionReady === true) {
            return 'apex-readiness-lane_success';
        }
        if (compositionReady === false) {
            return 'apex-readiness-lane_blocked';
        }
        return 'apex-readiness-lane_neutral';
    }

    get repreviewConfirmMessage() {
        return buildMethodRepreviewConfirmationMessage(
            this.previewData,
            this.selectedRow?.metadataName,
            this.nestedClassPresentation.rootQualifiedName
        );
    }

    get repreviewResolutionSummaryLines() {
        if (!this.showMethodRepreviewConfirm) {
            return [];
        }

        const lines = summarizeMethodMergeRepreviewImpact(
            this.previewData,
            this.selectedRow?.metadataName,
            this.nestedClassPresentation.rootQualifiedName
        ).summaryLines;

        return lines.map((text, index) => ({
            key: `repreview-summary-${index}-${text}`,
            text
        }));
    }

    get hasRepreviewResolutionSummary() {
        return this.repreviewResolutionSummaryLines.length > 0;
    }

    get declarationConflictRows() {
        return this.declarationRows.filter((row) => row.isConflict);
    }

    get declarationQuietRows() {
        return this.declarationRows.filter(
            (row) => !row.isConflict && !row.showResolutionChoice
        );
    }

    get hasDeclarationConflicts() {
        return this.declarationConflictRows.length > 0;
    }

    get hasDeclarationQuietRows() {
        return this.declarationQuietRows.length > 0;
    }

    _nestedRowHasMethodConflict(nestedRow) {
        const methods = nestedRow?.methodRows;
        return (
            Array.isArray(methods) &&
            methods.some((method) => method.isConflict)
        );
    }

    get nestedConflictRows() {
        return this.nestedInventoryRowsWithMethods.filter(
            (row) => row.isConflict || this._nestedRowHasMethodConflict(row)
        );
    }

    get nestedConflictRowsForDisplay() {
        return this.nestedConflictRows.map((nested) => ({
            ...nested,
            methodRows: (nested.methodRows || []).filter((method) => method.isConflict)
        }));
    }

    get nestedQuietRows() {
        return this.nestedInventoryRowsWithMethods.filter(
            (row) =>
                !row.isConflict &&
                !row.showResolutionChoice &&
                !this._nestedRowHasMethodConflict(row)
        );
    }

    get rootMethodConflictRows() {
        return this.rootMethodRows.filter((row) => row.isConflict);
    }

    get rootMethodQuietRows() {
        return this.rootMethodRows.filter(
            (row) => !row.isConflict && !row.showResolutionChoice
        );
    }

    get unassignedMethodConflictRows() {
        return this.unassignedMethodRows.filter((row) => row.isConflict);
    }

    get unassignedMethodQuietRows() {
        return this.unassignedMethodRows.filter(
            (row) => !row.isConflict && !row.showResolutionChoice
        );
    }

    get hasNestedConflictInventory() {
        return this.nestedConflictRows.length > 0;
    }

    get hasRootMethodConflictInventory() {
        return this.rootMethodConflictRows.length > 0;
    }

    get hasUnassignedMethodConflictInventory() {
        return this.unassignedMethodConflictRows.length > 0;
    }

    get showMethodUnresolvedWorkspace() {
        return (
            this.showMethodInventory &&
            (this.hasDeclarationConflicts ||
                this.hasNestedConflictInventory ||
                this.hasRootMethodConflictInventory ||
                this.hasUnassignedMethodConflictInventory)
        );
    }

    get declarationResolvedRows() {
        return this.declarationRows
            .filter((row) => row.showResolutionChoice)
            .map((row) => ({
                ...row,
                showEffectiveSelection:
                    row.isResolved && Boolean(row.selectedValueLabel)
            }));
    }

    get nestedResolvedRows() {
        return this.nestedInventoryRowsWithMethods.filter(
            (row) => !row.isConflict && row.showResolutionChoice
        );
    }

    get rootMethodResolvedRows() {
        return this.rootMethodRows.filter((row) => row.showResolutionChoice);
    }

    get unassignedMethodResolvedRows() {
        return this.unassignedMethodRows.filter((row) => row.showResolutionChoice);
    }

    get hasResolvedWorkspaceSummary() {
        return (
            this.declarationResolvedRows.length > 0 ||
            this.nestedResolvedRows.length > 0 ||
            this.rootMethodResolvedRows.length > 0 ||
            this.unassignedMethodResolvedRows.length > 0
        );
    }

    get showMethodConflictWorkspace() {
        return (
            this.showMethodInventory &&
            (this.showMethodUnresolvedWorkspace ||
                this.hasResolvedWorkspaceSummary)
        );
    }

    get hasRootMethodQuietRows() {
        return this.rootMethodQuietRows.length > 0;
    }

    get hasUnassignedMethodQuietRows() {
        return this.unassignedMethodQuietRows.length > 0;
    }

    get hasStructuralQuietInventory() {
        return (
            (this.showDeclarationSection && this.declarationQuietRows.length > 0) ||
            this.nestedQuietRows.length > 0 ||
            this.hasRootMethodQuietRows ||
            this.hasUnassignedMethodQuietRows
        );
    }

    get structuralInventoryToggleLabel() {
        return this.structuralInventoryExpanded
            ? 'Hide structure & automatic inclusions'
            : 'Show structure & automatic inclusions';
    }

    get mergedPreviewToggleLabel() {
        return this.mergedMethodPreviewExpanded
            ? 'Hide merged method preview'
            : 'Show merged method preview';
    }

    get footerContinueHint() {
        if (this.sessionReverted) {
            return this.revertedStatusMessage;
        }
        if (this.publicationUncertainMessage) {
            return this.publicationUncertainMessage;
        }
        if (this.gitWorkspacePublicationReady) {
            return 'Review merged files, revert, or continue to Deployment Review when ready.';
        }
        if (this.requiresMethodGitPublish && this.allClassesSealed) {
            return 'Publish the merge to Git before continuing to Deployment Review.';
        }
        if (this.isContinueDisabled && !this.allClassesSealed) {
            return 'Resolve all eligible classes before continuing.';
        }
        return this.continueActionHint;
    }

    _resetWorkspacePresentation() {
        this.structuralInventoryExpanded = false;
        this.mergedMethodPreviewExpanded = false;
    }

    _clonePreviewData(data) {
        if (!data) {
            return null;
        }
        return JSON.parse(JSON.stringify(data));
    }

    _snapshotActiveWorkspaceState() {
        return {
            previewData: this._clonePreviewData(this.previewData),
            structuralInventoryExpanded: this.structuralInventoryExpanded,
            mergedMethodPreviewExpanded: this.mergedMethodPreviewExpanded
        };
    }

    _saveActiveClassWorkspaceToCache() {
        const classKey = this.selectedClassKey;
        if (!classKey || !this.previewData) {
            return;
        }
        this._classPreviewStateByKey[classKey] =
            this._snapshotActiveWorkspaceState();
    }

    _setClassWorkspaceCache(classKey, workspaceState) {
        if (!classKey || !workspaceState?.previewData) {
            return;
        }
        this._classPreviewStateByKey[classKey] = {
            previewData: this._clonePreviewData(workspaceState.previewData),
            structuralInventoryExpanded: Boolean(
                workspaceState.structuralInventoryExpanded
            ),
            mergedMethodPreviewExpanded: Boolean(
                workspaceState.mergedMethodPreviewExpanded
            ),
            contextSessionId: this.mergeSessionId || null,
            contextScopeKey: this._getMergeScopeBindingKey()
        };
    }

    _restoreClassWorkspaceFromCache(classKey) {
        const cached = this._classPreviewStateByKey[classKey];
        if (cached?.previewData && this._isWorkspaceCacheEntryValid(cached)) {
            this.previewData = this._clonePreviewData(cached.previewData);
            this.structuralInventoryExpanded = cached.structuralInventoryExpanded;
            this.mergedMethodPreviewExpanded =
                cached.mergedMethodPreviewExpanded;
            return;
        }
        this.previewData = null;
        this._resetWorkspacePresentation();
    }

    _applyWorkspaceToActiveView(classKey, workspaceState, resetPresentation) {
        if (this.selectedClassKey !== classKey || !workspaceState?.previewData) {
            return;
        }
        this.previewData = this._clonePreviewData(workspaceState.previewData);
        bumpMergeAiProposedGeneration(this);
        if (resetPresentation) {
            this._resetWorkspacePresentation();
        } else {
            this.structuralInventoryExpanded =
                workspaceState.structuralInventoryExpanded ?? false;
            this.mergedMethodPreviewExpanded =
                workspaceState.mergedMethodPreviewExpanded ?? false;
        }
    }

    _clearClassPreviewCache() {
        this._classPreviewStateByKey = Object.create(null);
    }

    _persistActiveWorkspaceDisclosureToCache() {
        const classKey = this.selectedClassKey;
        if (!classKey || !this.previewData) {
            return;
        }
        const cached = this._classPreviewStateByKey[classKey];
        if (cached?.previewData) {
            cached.structuralInventoryExpanded = this.structuralInventoryExpanded;
            cached.mergedMethodPreviewExpanded =
                this.mergedMethodPreviewExpanded;
            return;
        }
        this._saveActiveClassWorkspaceToCache();
    }

    _mergeMethodPreviewPayload(previewSnapshot, parsed) {
        return {
            ...previewSnapshot,
            ...parsed,
            mergeMode: METHOD_MERGE_MODE,
            mergedContent:
                parsed.mergedContent ??
                parsed.mergedPreview ??
                previewSnapshot.mergedContent
        };
    }

    /**
     * Clears transient merge session workflow state while preserving comparison,
     * deployment plan, and eligible class list from the parent.
     */
    _resetGitWorkspaceLifecycleState() {
        this.gitWorkspacePublicationReady = false;
        this.preparedSourceCommitSha = null;
        this.authoritativeGitWorkspaceStatus = null;
        this.publishedClassCount = null;
        this.revertCommitSha = null;
        this.sessionPublishNoGitCommit = false;
        this.sessionRevertNoGitCommit = false;
        this.publicationUncertainMessage = null;
        this.publishedFileReviewActive = false;
        this.publishedFileReviewFiles = [];
        this.publishedFileReviewError = null;
        invalidateMergeAiSummaryState(this, { clearCache: true });
    }

    _resetMergeStageForNewSession() {
        this.stopStatusPolling();
        this.mergeSessionId = undefined;
        this.sessionReverted = false;
        this.sessionPublishConfirmed = false;
        this.publishedCommitSha = null;
        this.completedInspection = null;
        this._resetGitWorkspaceLifecycleState();
        this.sessionBackendStatus = null;
        this.sessionError = null;
        this.previewData = null;
        this.selectedClassKey = undefined;
        this.isPublishing = false;
        this.isSealing = false;
        this.isReverting = false;
        this.isLoadingPreview = false;
        this.isResolving = false;
        this.showMethodRepreviewConfirm = false;
        this.showRevertPublishedConfirm = false;
        this._continueOperationInFlight = false;
        this._sessionInitPromise = null;
        this._trackedMergeSessionId = undefined;
        this._activeWorkspaceHydrated = false;
        this._activeWorkspaceRecoverySeq += 1;
        this._clearClassPreviewCache();
        this._syncClassRows();
        this._resetWorkspacePresentation();
        this._dispatchBindingChange();
    }

    /**
     * Clears pending marker only after authoritative recovery read proves no Git mutation.
     * Retains marker on timeout, unknown outcome, or confirmed revert (supersede path).
     */
    async _reconcilePendingRevertSafetyMarkerAfterUncertainOutcome({
        markerSaved,
        parsed,
        error
    }) {
        if (!markerSaved || !this.deploymentPlanId || !this.mergeSessionId) {
            return { markerRetained: false };
        }
        if (shouldRetainPendingRevertSafetyMarker(error, parsed)) {
            return { markerRetained: true, reason: 'uncertain_outcome' };
        }
        if (!isDefinitiveRevertRequestRejected(parsed)) {
            return { markerRetained: true, reason: 'not_definitively_rejected' };
        }
        try {
            const result = await reconcilePendingApexRevertSafetyMarker({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: this.mergeSessionId,
                recoveryVerificationJson: JSON.stringify(
                    buildApexRevertMarkerRecoveryVerification()
                )
            });
            if (result?.confirmedRevert === true) {
                this._finalizeSuccessfulRevert(parsed);
                return { markerRetained: true, confirmedRevert: true };
            }
            if (result?.markerCleared === true) {
                return { markerRetained: false, markerCleared: true };
            }
            return {
                markerRetained: true,
                reason: result?.code || 'insufficient_evidence'
            };
        } catch (reconcileError) {
            console.error(
                'Pending revert marker authoritative reconciliation failed',
                reconcileError
            );
            return { markerRetained: true, reason: 'reconciliation_failed' };
        }
    }

    _finalizeSuccessfulRevert(payload = null) {
        this.sessionRevertNoGitCommit =
            payload != null && isApexRevertNoOpSuccess(payload);
        const revertSha = payload
            ? resolveApexRevertReviewCommitSha(payload)
            : null;
        if (revertSha) {
            this.revertCommitSha = revertSha;
        } else if (this.sessionRevertNoGitCommit) {
            this.revertCommitSha = null;
        }
        this.gitWorkspacePublicationReady = false;
        this.preparedSourceCommitSha = null;
        this.authoritativeGitWorkspaceStatus = null;
        this.publishedClassCount = null;
        this.publishedFileReviewActive = false;
        invalidateMergeAiSummaryState(this, { clearCache: true });
        this._mergeCompletionEmitted = false;
        this.dispatchEvent(
            new CustomEvent('apexmergepublicationinvalidated', {
                detail: {
                    comparisonId: this.comparisonId,
                    deploymentPlanId: this.deploymentPlanId,
                    mergeSessionId: this.mergeSessionId,
                    revertState: 'REVERTED',
                    reason: 'revert_confirmed',
                    sessionReverted: true,
                    apexMergeManifest:
                        payload?.apexMergeManifest ||
                        this.completedInspection?.apexMergeManifest ||
                        null,
                    gitWorkspaceStatus:
                        payload?.gitWorkspaceStatus ||
                        this.completedInspection?.gitWorkspaceStatus ||
                        null,
                    ...buildGitRevertVerificationEvidence(payload || {}, {
                        salesforcePersistenceConfirmed: false
                    })
                }
            })
        );
        if (this.isCompletedInspectionMode) {
            void this._reloadCompletedInspectionAfterRevert();
        }
        this.sessionReverted = true;
        this.sessionPublishConfirmed = false;
        this.publishedCommitSha = null;
        this._dispatchMergeSuccess(
            this.sessionRevertNoGitCommit
                ? 'Merge successfully reverted. No Git changes needed to be restored.'
                : 'Published Apex merge successfully reverted. Review restored files or recreate the merge session when ready.'
        );
    }

    handleRecreateMergeSession() {
        if (!this.showRecreateMergeSessionAction) {
            return;
        }
        if (this.blockApexMergeRecreation === true) {
            return;
        }
        if (this._recreateMergeSessionInFlight) {
            return;
        }
        this._recreateMergeSessionInFlight = true;
        const detail = {
            comparisonId: this.comparisonId,
            deploymentPlanId: this.deploymentPlanId,
            fromCompletedInspection: this.isCompletedInspectionMode === true,
            sessionRevertedConfirmed: this.sessionReverted === true,
            handled: false
        };
        this.dispatchEvent(
            new CustomEvent('requestapexremerge', {
                bubbles: true,
                composed: true,
                detail
            })
        );
        if (detail.handled !== true) {
            this._recreateMergeSessionInFlight = false;
            this._dispatchMergeError(
                'Unable to recreate the Apex merge session right now. Return to Deployment Review or verify publication state.'
            );
            return;
        }
        const hadConfirmedRevert = this.sessionReverted === true;
        this._resetMergeStageForNewSession();
        if (this._sessionInitPromise) {
            void this._sessionInitPromise.finally(() => {
                this._recreateMergeSessionInFlight = false;
            });
            return;
        }
        this._sessionInitPromise = this.initializeSession();
        void this._sessionInitPromise
            .catch(() => undefined)
            .finally(() => {
                if (!this.mergeSessionId && hadConfirmedRevert) {
                    this.sessionReverted = true;
                }
                this._recreateMergeSessionInFlight = false;
            });
    }

    async _resumeCompletedInspectionSession(metadataName) {
        const sessionId = String(this.resumeMergeSessionId || '').trim();
        if (!sessionId || !this.comparisonId || !this.deploymentPlanId) {
            this.sessionError =
                'Completed Apex merge session identity is missing; inspection is blocked.';
            return;
        }

        const seq = (this._inspectionLoadSeq += 1);
        this.isLoadingInspection = true;
        this.sessionError = null;
        this.mergeSessionId = sessionId;
        this._trackedMergeSessionId = sessionId;
        this._mergeCompletionEmitted = true;

        try {
            const extensions = buildCompletedApexInspectionReadExtensions({
                metadataName
            });
            const requestJson = buildSessionReadExtensionsJson(extensions);
            const raw = await readApexMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: sessionId,
                sessionReadRequestJson: requestJson
            });
            if (seq !== this._inspectionLoadSeq) {
                return;
            }
            const payload = this._parseJson(raw);
            const parsed = parseCompletedApexInspectionPayload(payload);
            if (!parsed.ok) {
                this.sessionError = humanizeInspectionError(
                    parsed.errorCode,
                    parsed.message
                );
                return;
            }
            this._applyCompletedInspectionSnapshot(parsed.inspection);
            this._announcePolite(
                'Loaded completed Apex merge for read-only inspection.'
            );
        } catch (error) {
            if (seq !== this._inspectionLoadSeq) {
                return;
            }
            this.sessionError =
                error?.body?.message ||
                error?.message ||
                'Unable to load completed Apex merge inspection.';
        } finally {
            if (seq === this._inspectionLoadSeq) {
                this.isLoadingInspection = false;
            }
        }
    }

    async _reloadCompletedInspectionAfterRevert() {
        await this._resumeCompletedInspectionSession(
            this.selectedRow?.metadataName || null
        );
    }

    _applyCompletedInspectionSnapshot(inspection) {
        this.completedInspection = inspection;
        this.apexHistoricalPublicationSha =
            resolveHistoricalApexPublicationSha(inspection);
        this.sessionBackendStatus = inspection.status || SESSION_STATUS.SEALED;
        this.authoritativeGitWorkspaceStatus = inspection.gitWorkspaceStatus || null;

        if (isInspectionScopeReverted(inspection)) {
            this._markSessionReverted({
                status: inspection.status || 'REVERTED',
                revert: inspection.revert
            });
            const inspectionRevertPayload = {
                success: true,
                revertState: 'REVERTED',
                revert: inspection.revert,
                gitWorkspaceStatus: inspection.gitWorkspaceStatus
            };
            const revertSha = resolveApexRevertReviewCommitSha(
                inspectionRevertPayload
            );
            this.sessionRevertNoGitCommit =
                isApexRevertNoOpSuccess(inspectionRevertPayload);
            if (revertSha) {
                this.revertCommitSha = revertSha;
            }
        } else {
            const pubSha = this.apexHistoricalPublicationSha;
            if (pubSha) {
                this.publishedCommitSha = pubSha;
                this.preparedSourceCommitSha = pubSha;
                this.gitWorkspacePublicationReady = true;
                this.sessionPublishConfirmed = true;
                this.sessionPublishNoGitCommit =
                    inspection.publish?.noGitCommit === true ||
                    inspection.gitWorkspaceStatus?.noGitChangesRequired === true;
            }
        }

        this.classRows = buildInspectionClassRows(
            inspection,
            this._eligibleRecords
        );
        if (!this.selectedClassKey && this.classRows.length) {
            this.selectedClassKey = this.classRows[0].key;
        }
        this._hydrateInspectionClassPreviewCache(inspection);
        if (this.selectedClassKey) {
            this._restoreClassWorkspaceFromCache(this.selectedClassKey);
        }
    }

    _hydrateInspectionClassPreviewCache(inspection) {
        this._classPreviewStateByKey = Object.create(null);
        (inspection?.classes || []).forEach((cls) => {
            if (!cls?.metadataName) {
                return;
            }
            const preview = buildInspectionPreviewData(cls);
            if (!preview) {
                return;
            }
            const key = String(cls.metadataName);
            this._classPreviewStateByKey[key] = {
                previewData: preview,
                contextSessionId: this.mergeSessionId,
                contextScopeKey: this._getMergeScopeBindingKey(),
                mergedMethodPreviewExpanded: false,
                structuralInventoryExpanded: false
            };
        });
    }

    async _ensureMergeSession() {
        if (this.inspectionMode === true) {
            return Boolean(this.mergeSessionId);
        }
        if (this.mergeSessionId) {
            return true;
        }

        if (
            !this.comparisonId ||
            !this.deploymentPlanId ||
            !this._eligibleRecords.length
        ) {
            return false;
        }

        const resumeId = String(this.resumeMergeSessionId || '').trim();
        if (!this._sessionInitPromise) {
            this._sessionInitPromise = resumeId
                ? this._loadActiveMergeWorkspace(resumeId)
                : this.initializeSession();
        }

        try {
            await this._sessionInitPromise;
        } catch (e) {
            return false;
        }

        return Boolean(this.mergeSessionId);
    }

    async _loadActiveMergeWorkspace(sessionId) {
        const normalized = String(sessionId || '').trim();
        if (
            !normalized ||
            !this.comparisonId ||
            !this.deploymentPlanId ||
            !this._eligibleRecords.length
        ) {
            return;
        }
        if (
            this.mergeSessionId === normalized &&
            this._activeWorkspaceHydrated
        ) {
            return;
        }

        const seq = (this._activeWorkspaceRecoverySeq += 1);
        const scopeKey = this._getMergeScopeBindingKey();
        this.isInitializing = true;
        this.sessionError = null;

        try {
            const extensions = buildActiveApexWorkspaceReadExtensions();
            const requestJson = buildSessionReadExtensionsJson(extensions);
            const raw = await readApexMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: normalized,
                sessionReadRequestJson: requestJson
            });
            if (seq !== this._activeWorkspaceRecoverySeq) {
                return;
            }
            if (this._getMergeScopeBindingKey() !== scopeKey) {
                return;
            }

            const payload = this._parseJson(raw);
            const parsed = parseActiveApexWorkspacePayload(payload);
            if (!parsed.ok) {
                this.sessionError = humanizeActiveWorkspaceError(parsed);
                return;
            }

            const workspace = parsed.workspace;
            const correlationError = validateActiveWorkspaceCorrelation(
                workspace,
                {
                    comparisonId: this.comparisonId,
                    deploymentPlanId: this.deploymentPlanId,
                    mergeSessionId: normalized
                }
            );
            if (correlationError) {
                this.sessionError = humanizeActiveWorkspaceError({
                    ok: false,
                    errorCode: correlationError
                });
                return;
            }

            this._applyActiveWorkspaceSnapshot(workspace);
            this._activeWorkspaceHydrated = true;
            this._dispatchWorkspaceEvidenceSnapshot();
            this._announcePolite('Restored in-progress Apex merge workspace.');
        } catch (error) {
            if (seq !== this._activeWorkspaceRecoverySeq) {
                return;
            }
            this.sessionError =
                error?.body?.message ||
                error?.message ||
                'Unable to restore Apex merge workspace.';
        } finally {
            if (seq === this._activeWorkspaceRecoverySeq) {
                this.isInitializing = false;
            }
            this._sessionInitPromise = null;
        }
    }

    /**
     * Passive read: retain stored git publication evidence without treating it
     * as freshly verified bindable deployment evidence.
     */
    _applyPassiveGitEvidenceFromActiveWorkspaceRead(workspace) {
        this.sessionBackendStatus = workspace.status || null;
        this.authoritativeGitWorkspaceStatus = workspace.gitWorkspaceStatus || null;
        const bindablePublicationEvidence =
            workspace.publicationRecovery?.recovery?.bindablePublicationEvidence ===
            true;
        const publishedSha =
            workspace.publish?.publishedCommitSha ||
            workspace.gitWorkspaceStatus?.publishedCommitSha ||
            null;

        this.gitWorkspacePublicationReady = false;
        if (
            workspace.publish?.publishState === 'PUBLISHED' &&
            publishedSha &&
            !bindablePublicationEvidence
        ) {
            this.sessionPublishConfirmed = true;
            this.publishedCommitSha = String(publishedSha).trim();
        } else if (!workspace.publish) {
            this.sessionPublishConfirmed = false;
            this.publishedCommitSha = null;
        }
    }

    _applyActiveWorkspaceSnapshot(workspace) {
        const byName = new Map();
        (workspace?.classes || []).forEach((cls) => {
            if (cls?.metadataName) {
                byName.set(String(cls.metadataName).toLowerCase(), cls);
            }
        });

        this._suppressPassiveBindingDispatch = true;
        try {
            this.classRows.forEach((row) => {
                const recovered = byName.get(
                    String(row.metadataName).toLowerCase()
                );
                if (!recovered) {
                    return;
                }
                const previewData =
                    adaptActiveWorkspaceClassToPreviewData(recovered);
                const presentation = resolveRecoveredClassRowPresentation(
                    previewData,
                    recovered.mergeMode
                );
                if (previewData) {
                    this._setClassWorkspaceCache(row.key, {
                        previewData,
                        structuralInventoryExpanded: false,
                        mergedMethodPreviewExpanded: false
                    });
                }
                this._setRowStatus(row.key, presentation.status, null, {
                    mergeMode: presentation.mergeMode || row.mergeMode,
                    proposedClassAiEligibility: presentation.proposedClassAiEligibility
                        ? this._bindProposedClassAiEligibilityEvidence(
                              presentation.proposedClassAiEligibility
                          )
                        : null
                });
            });

            const sessionId = workspace.mergeSessionId;
            this._handleMergeSessionIdentityChange(sessionId);
            this.mergeSessionId = sessionId;
            this._trackedMergeSessionId = sessionId;
            this._applyPassiveGitEvidenceFromActiveWorkspaceRead(workspace);

            this._stampWorkspaceCacheSessionContext();
            if (this.selectedClassKey) {
                this._restoreClassWorkspaceFromCache(this.selectedClassKey);
            }
        } finally {
            this._suppressPassiveBindingDispatch = false;
        }
    }

    handleToggleStructuralInventory() {
        this.structuralInventoryExpanded = !this.structuralInventoryExpanded;
        this._persistActiveWorkspaceDisclosureToCache();
    }

    handleToggleMergedMethodPreview() {
        this.mergedMethodPreviewExpanded = !this.mergedMethodPreviewExpanded;
        this._persistActiveWorkspaceDisclosureToCache();
    }

    _getMergeScopeBindingKey() {
        return `${this.mergeScopeKey || ''}|${this.comparisonId || ''}|${
            this.deploymentPlanId || ''
        }`;
    }

    _isWorkspaceCacheEntryValid(cached) {
        if (!cached?.previewData) {
            return false;
        }

        const scopeKey = this._getMergeScopeBindingKey();
        if (cached.contextScopeKey && cached.contextScopeKey !== scopeKey) {
            return false;
        }

        if (
            cached.contextSessionId &&
            this.mergeSessionId &&
            cached.contextSessionId !== this.mergeSessionId
        ) {
            return false;
        }

        return true;
    }

    _stampWorkspaceCacheSessionContext() {
        if (!this.mergeSessionId) {
            return;
        }

        const scopeKey = this._getMergeScopeBindingKey();
        const sessionId = this.mergeSessionId;

        Object.keys(this._classPreviewStateByKey).forEach((cacheKey) => {
            const entry = this._classPreviewStateByKey[cacheKey];
            if (entry) {
                entry.contextSessionId = sessionId;
                entry.contextScopeKey = scopeKey;
            }
        });
    }

    _handleMergeBindingScopeChange() {
        this._clearClassPreviewCache();
        this.previewData = null;
        this.mergeSessionId = undefined;
        this._trackedMergeSessionId = undefined;
        this._sessionInitPromise = null;
        this._activeWorkspaceHydrated = false;
        this._activeWorkspaceRecoverySeq += 1;
        if (this._eligibleRecords.length) {
            this._syncClassRows({ preserveMatchingRows: false });
        }
    }

    _handleMergeSessionIdentityChange(nextSessionId) {
        if (
            this._trackedMergeSessionId &&
            nextSessionId &&
            this._trackedMergeSessionId !== nextSessionId
        ) {
            this._clearClassPreviewCache();
            this.previewData = null;
            this._syncClassRows({ preserveMatchingRows: false });
        }
        this._trackedMergeSessionId = nextSessionId || undefined;
    }

    _classStatusPresentation(status) {
        const statusLabels = {
            [CLASS_STATUS.PENDING]: {
                label: 'Pending',
                cls: 'slds-theme_warning'
            },
            [CLASS_STATUS.PREVIEWING]: {
                label: 'Previewed',
                cls: 'slds-theme_info'
            },
            [CLASS_STATUS.CONFLICT]: {
                label: 'Conflict',
                cls: 'slds-theme_error'
            },
            [CLASS_STATUS.RESOLVED]: {
                label: 'Resolved',
                cls: 'slds-theme_success'
            },
            [CLASS_STATUS.FAILED]: {
                label: 'Failed',
                cls: 'slds-theme_error'
            }
        };
        return statusLabels[status] || statusLabels[CLASS_STATUS.PENDING];
    }

    _createClassRowShell(record, overrides = {}) {
        const metadataName = resolveApexClassIdentity(record);
        const key = buildEligibleClassKey(record);
        const bindingSignature = buildEligibleRecordBindingSignature(record);
        const status = overrides.status || CLASS_STATUS.PENDING;
        const meta = this._classStatusPresentation(status);

        return {
            key,
            recordId: record.Id,
            metadataName,
            filePath: record.File_Path__c,
            bindingSignature,
            status,
            statusLabel: overrides.statusLabel || meta.label,
            badgeClass:
                overrides.badgeClass || `slds-badge ${meta.cls}`,
            errorMessage: overrides.errorMessage ?? null,
            mergeMode: overrides.mergeMode ?? null,
            proposedClassAiEligibility: null
        };
    }

    _buildClassRowFromEligibleRecord(record, priorRow, preserveMatchingRows) {
        const key = buildEligibleClassKey(record);
        const bindingSignature = buildEligibleRecordBindingSignature(record);

        if (
            preserveMatchingRows &&
            priorRow &&
            priorRow.key === key &&
            priorRow.bindingSignature === bindingSignature
        ) {
            return {
                ...priorRow,
                recordId: record.Id,
                metadataName: resolveApexClassIdentity(record),
                filePath: record.File_Path__c,
                bindingSignature
            };
        }

        if (priorRow && priorRow.key === key) {
            delete this._classPreviewStateByKey[key];
        }

        return this._createClassRowShell(record);
    }

    _refreshClassRowsPresentation(records) {
        const priorByKey = new Map(
            this.classRows.map((row) => [row.key, row])
        );

        this.classRows = records.map((record) => {
            const key = buildEligibleClassKey(record);
            const prior = priorByKey.get(key);
            return this._buildClassRowFromEligibleRecord(
                record,
                prior,
                true
            );
        });

        if (
            this.selectedClassKey &&
            !this.classRows.some((row) => row.key === this.selectedClassKey)
        ) {
            this.selectedClassKey = this.classRows[0]?.key;
            this._restoreClassWorkspaceFromCache(this.selectedClassKey);
        }
    }

    _pruneWorkspaceCacheForClassKeys(validKeys) {
        Object.keys(this._classPreviewStateByKey).forEach((cacheKey) => {
            if (!validKeys.has(cacheKey)) {
                delete this._classPreviewStateByKey[cacheKey];
            }
        });
    }

    _syncClassRows(options = {}) {
        const { preserveMatchingRows = false } = options;
        const priorByKey = new Map(
            this.classRows.map((row) => [row.key, row])
        );
        const previousSelectedKey = this.selectedClassKey;
        const validKeys = new Set();

        this.classRows = this._eligibleRecords.map((record) => {
            const key = buildEligibleClassKey(record);
            validKeys.add(key);
            const prior = priorByKey.get(key);
            return this._buildClassRowFromEligibleRecord(
                record,
                prior,
                preserveMatchingRows
            );
        });

        this._pruneWorkspaceCacheForClassKeys(validKeys);

        if (
            previousSelectedKey &&
            validKeys.has(previousSelectedKey)
        ) {
            this.selectedClassKey = previousSelectedKey;
        } else if (this.classRows.length) {
            this.selectedClassKey = this.classRows[0].key;
        } else {
            this.selectedClassKey = undefined;
        }

        if (
            this.selectedClassKey &&
            !this.previewData &&
            this._isWorkspaceCacheEntryValid(
                this._classPreviewStateByKey[this.selectedClassKey]
            )
        ) {
            this._restoreClassWorkspaceFromCache(this.selectedClassKey);
        }
    }

    async initializeSession() {
        if (
            !this.comparisonId ||
            !this.deploymentPlanId ||
            !this._eligibleRecords.length
        ) {
            return;
        }

        const initRecoverySeq = this._activeWorkspaceRecoverySeq;
        this.isInitializing = true;
        this.sessionError = null;
        this.sessionPublishConfirmed = false;
        this.sessionReverted = false;
        this.sessionBackendStatus = null;
        this.publishedCommitSha = null;

        const eligiblePayload = this._eligibleRecords.map((record) => ({
            comparisonResultId: record.Id,
            metadataType: 'ApexClass',
            metadataName: resolveApexClassIdentity(record),
            classFilePath: record.File_Path__c
        }));

        try {
            const raw = await createMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                eligibleClassesJson: JSON.stringify(eligiblePayload)
            });
            const parsed = this._parseJson(raw);
            if (!parsed?.mergeSessionId) {
                throw new Error(
                    parsed?.error || 'Merge session did not return mergeSessionId.'
                );
            }
            if (initRecoverySeq !== this._activeWorkspaceRecoverySeq) {
                return;
            }
            const resumeId = String(this.resumeMergeSessionId || '').trim();
            if (resumeId && resumeId !== parsed.mergeSessionId) {
                return;
            }
            this._handleMergeSessionIdentityChange(parsed.mergeSessionId);
            this.mergeSessionId = parsed.mergeSessionId;
            this._stampWorkspaceCacheSessionContext();
            this._dispatchWorkspaceEvidenceSnapshot();
            await this._hydrateSessionFromBackend();
        } catch (error) {
            this.sessionError =
                error?.body?.message ||
                error?.message ||
                'Unable to initialize merge session.';
            this._dispatchMergeError(this.sessionError);
        } finally {
            this.isInitializing = false;
            this._sessionInitPromise = null;
        }
    }

    async _hydrateSessionFromBackend() {
        if (!this.mergeSessionId) {
            return;
        }

        try {
            const statusPayload = await this._fetchMergeSessionStatus();
            if (!statusPayload) {
                return;
            }

            if (statusPayload.status) {
                this.sessionBackendStatus = statusPayload.status;
            }

            if (isSessionReverted(statusPayload)) {
                this._markSessionReverted(statusPayload);
                return;
            }

            if (isSessionPublishConfirmed(statusPayload)) {
                const publish = statusPayload.publish || statusPayload;
                this._markSessionPublished(publish.publishedCommitSha);
            }
        } catch (e) {
            /* non-blocking recovery */
        }
    }

    handleClassSelect(event) {
        const key = event.currentTarget.dataset.key;
        if (!key || key === this.selectedClassKey) {
            return;
        }
        this._saveActiveClassWorkspaceToCache();
        this.selectedClassKey = key;
        if (this.isCompletedInspectionMode) {
            const cached = this._classPreviewStateByKey[key];
            if (!cached?.previewData) {
                void this._resumeCompletedInspectionSession(
                    this.classRows.find((row) => row.key === key)?.metadataName
                );
            } else {
                this._restoreClassWorkspaceFromCache(key);
            }
            const cls = (this.completedInspection?.classes || []).find(
                (entry) => entry?.metadataName === key
            );
            this.inspectionClassNotice = inspectionLimitationsNotice(
                this.completedInspection,
                cls
            );
            return;
        }
        this._restoreClassWorkspaceFromCache(key);
    }

    async handlePreviewFullMerge() {
        if (this.isSessionMutationBlocked) {
            return;
        }
        if (!this.mergeSessionId) {
            const ready = await this._ensureMergeSession();
            if (!ready) {
                return;
            }
        }
        await this._previewClassMerge(FULL_MERGE_MODE);
    }

    async handlePreviewMethodMerge() {
        if (this.isSessionMutationBlocked) {
            return;
        }
        if (this._shouldConfirmMethodRepreview()) {
            this.showMethodRepreviewConfirm = true;
            return;
        }
        if (!this.mergeSessionId) {
            const ready = await this._ensureMergeSession();
            if (!ready) {
                return;
            }
        }
        await this._previewClassMerge(METHOD_MERGE_MODE);
    }

    handleCancelMethodRepreview() {
        this.showMethodRepreviewConfirm = false;
    }

    async handleConfirmMethodRepreview() {
        this.showMethodRepreviewConfirm = false;
        if (!this.mergeSessionId) {
            const ready = await this._ensureMergeSession();
            if (!ready) {
                return;
            }
        }
        await this._previewClassMerge(METHOD_MERGE_MODE);
    }

    _shouldConfirmMethodRepreview() {
        return previewRequiresRepreviewConfirmation(
            this.previewData,
            this.selectedRow?.metadataName,
            this.nestedClassPresentation?.rootQualifiedName
        );
    }

    async _previewClassMerge(mode) {
        const row = this.selectedRow;
        if (!row || !this.mergeSessionId || this.isSessionMutationBlocked) {
            return;
        }

        const classKey = row.key;
        const metadataName = row.metadataName;

        this._setRowStatus(classKey, CLASS_STATUS.PREVIEWING);
        this.isLoadingPreview = true;
        if (this.selectedClassKey === classKey) {
            this.previewData = null;
        }

        try {
            const raw = await previewClassMerge({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: this.mergeSessionId,
                requestJson: JSON.stringify({
                    metadataName,
                    mode
                })
            });
            const parsed = this._parseJson(raw);
            if (parsed?.success === false) {
                throw new Error(parsed.error || 'Preview failed.');
            }

            const workspaceState = {
                previewData: parsed,
                structuralInventoryExpanded: false,
                mergedMethodPreviewExpanded: false
            };
            this._setClassWorkspaceCache(classKey, workspaceState);
            this._applyWorkspaceToActiveView(classKey, workspaceState, true);

            const effectiveMode = resolveMergeModeFromResponse(parsed, mode);
            this._applyPreviewRowStatus(classKey, parsed, effectiveMode);
            if (this.selectedClassKey === classKey) {
                if (effectiveMode === METHOD_MERGE_MODE) {
                    this._announcePolite(this.methodPreviewSummary);
                } else {
                    this._announcePolite('Full class merge preview loaded.');
                }
            }
        } catch (error) {
            this._setRowStatus(classKey, CLASS_STATUS.FAILED, this._errorText(error));
            if (this.selectedClassKey === classKey) {
                this._restoreClassWorkspaceFromCache(classKey);
            }
            this._dispatchMergeError(this._errorText(error));
        } finally {
            this.isLoadingPreview = false;
        }
    }

    async handleMethodAcceptSource(event) {
        await this._resolveSingleMethod(
            event,
            METHOD_RESOLUTION_STRATEGY.ACCEPT_SOURCE
        );
    }

    async handleMethodAcceptDestination(event) {
        await this._resolveSingleMethod(
            event,
            METHOD_RESOLUTION_STRATEGY.ACCEPT_TARGET
        );
    }

    async handleDeclarationAcceptSource(event) {
        const conflictKey = event?.currentTarget?.dataset?.conflictKey;
        if (!conflictKey) {
            return;
        }
        await this._resolveSingleDeclaration(
            conflictKey,
            DECLARATION_RESOLUTION_SIDE.SOURCE
        );
    }

    async handleDeclarationAcceptDestination(event) {
        const conflictKey = event?.currentTarget?.dataset?.conflictKey;
        if (!conflictKey) {
            return;
        }
        await this._resolveSingleDeclaration(
            conflictKey,
            DECLARATION_RESOLUTION_SIDE.DESTINATION
        );
    }

    async handleNestedAcceptSource(event) {
        await this._resolveSingleNestedClass(
            event,
            METHOD_RESOLUTION_STRATEGY.ACCEPT_SOURCE
        );
    }

    async handleNestedAcceptDestination(event) {
        await this._resolveSingleNestedClass(
            event,
            METHOD_RESOLUTION_STRATEGY.ACCEPT_TARGET
        );
    }

    async _resolveSingleNestedClass(event, strategy) {
        if (this.isResolving || this.isSessionMutationBlocked) {
            return;
        }

        const qualifiedName = event?.currentTarget?.dataset?.qualifiedName;
        const row = this.selectedRow;
        const nestedRow = this.nestedInventoryRows.find(
            (entry) => entry.qualifiedName === qualifiedName
        );

        if (
            !qualifiedName ||
            !nestedRow ||
            !nestedClassRowAllowsResolution(nestedRow) ||
            !row ||
            !this.mergeSessionId ||
            !this.previewData ||
            !this.isMethodMergePreview
        ) {
            return;
        }

        if (
            strategy !== METHOD_RESOLUTION_STRATEGY.ACCEPT_SOURCE &&
            strategy !== METHOD_RESOLUTION_STRATEGY.ACCEPT_TARGET
        ) {
            return;
        }

        const classKey = row.key;
        const metadataName = row.metadataName;
        const previewSnapshot = this._clonePreviewData(this.previewData);
        const disclosureSnapshot = {
            structuralInventoryExpanded: this.structuralInventoryExpanded,
            mergedMethodPreviewExpanded: this.mergedMethodPreviewExpanded
        };
        this.isResolving = true;

        try {
            const raw = await resolveClassMerge({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: this.mergeSessionId,
                requestJson: JSON.stringify({
                    metadataName,
                    nestedClassResolutions: [
                        buildNestedClassResolutionEntry(
                            qualifiedName,
                            strategy
                        )
                    ]
                })
            });
            const parsed = this._parseJson(raw);
            if (parsed?.success === false) {
                throw new Error(parsed.error || 'Resolve failed.');
            }

            const workspaceState = {
                previewData: this._mergeMethodPreviewPayload(
                    previewSnapshot,
                    parsed
                ),
                ...disclosureSnapshot
            };
            this._setClassWorkspaceCache(classKey, workspaceState);
            this._applyWorkspaceToActiveView(classKey, workspaceState, false);

            const effectiveMode = resolveMergeModeFromResponse(
                parsed,
                METHOD_MERGE_MODE
            );
            this._applyPreviewRowStatus(
                classKey,
                workspaceState.previewData,
                effectiveMode
            );
            if (this.selectedClassKey === classKey) {
                this._announcePolite(`Nested class resolved: ${qualifiedName}.`);
            }
        } catch (error) {
            const rollback = {
                previewData: previewSnapshot,
                ...disclosureSnapshot
            };
            this._setClassWorkspaceCache(classKey, rollback);
            this._applyWorkspaceToActiveView(classKey, rollback, false);
            if (
                classHasUnresolvedMethodOrDeclarationConflicts(previewSnapshot)
            ) {
                this._setRowStatus(classKey, CLASS_STATUS.CONFLICT);
            }
            this._dispatchMergeError(this._errorText(error));
        } finally {
            this.isResolving = false;
        }
    }

    async _resolveSingleDeclaration(conflictKey, side) {
        if (this.isResolving || this.isSessionMutationBlocked) {
            return;
        }

        const row = this.selectedRow;

        if (
            !conflictKey ||
            !row ||
            !this.mergeSessionId ||
            !this.previewData ||
            !this.isMethodMergePreview
        ) {
            return;
        }

        const classKey = row.key;
        const metadataName = row.metadataName;
        const previewSnapshot = this._clonePreviewData(this.previewData);
        const disclosureSnapshot = {
            structuralInventoryExpanded: this.structuralInventoryExpanded,
            mergedMethodPreviewExpanded: this.mergedMethodPreviewExpanded
        };
        this.isResolving = true;

        try {
            const raw = await resolveClassMerge({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: this.mergeSessionId,
                requestJson: JSON.stringify({
                    metadataName,
                    declarationResolutions: [
                        buildDeclarationResolutionEntry(conflictKey, side)
                    ]
                })
            });
            const parsed = this._parseJson(raw);
            if (parsed?.success === false) {
                throw new Error(parsed.error || 'Resolve failed.');
            }

            const workspaceState = {
                previewData: this._mergeMethodPreviewPayload(
                    previewSnapshot,
                    parsed
                ),
                ...disclosureSnapshot
            };
            this._setClassWorkspaceCache(classKey, workspaceState);
            this._applyWorkspaceToActiveView(classKey, workspaceState, false);

            const effectiveMode = resolveMergeModeFromResponse(
                parsed,
                METHOD_MERGE_MODE
            );
            this._applyPreviewRowStatus(
                classKey,
                workspaceState.previewData,
                effectiveMode
            );
            if (this.selectedClassKey === classKey) {
                const declRow = buildDeclarationRows(
                    workspaceState.previewData?.declarations
                ).find((entry) => entry.conflictKey === conflictKey);
                const declLabel = declRow?.attributeLabel || 'Declaration';
                this._announcePolite(`${declLabel} conflict resolved.`);
            }
        } catch (error) {
            const rollback = {
                previewData: previewSnapshot,
                ...disclosureSnapshot
            };
            this._setClassWorkspaceCache(classKey, rollback);
            this._applyWorkspaceToActiveView(classKey, rollback, false);
            if (
                classHasUnresolvedMethodOrDeclarationConflicts(previewSnapshot)
            ) {
                this._setRowStatus(classKey, CLASS_STATUS.CONFLICT);
            }
            this._dispatchMergeError(this._errorText(error));
        } finally {
            this.isResolving = false;
        }
    }

    async _resolveSingleMethod(event, strategy) {
        if (this.isResolving || this.isSessionMutationBlocked) {
            return;
        }

        const scopedMethodKey =
            event?.currentTarget?.dataset?.scopedMethodKey ||
            event?.currentTarget?.dataset?.methodKey;
        const row = this.selectedRow;
        const methodRow = findMethodRowInPresentation(
            this.methodPresentation,
            this.nestedInventoryRowsWithMethods,
            scopedMethodKey
        );

        if (
            !scopedMethodKey ||
            !methodRow ||
            !methodRowAllowsResolution(
                methodRow,
                this.methodPresentation.rootQualifiedName,
                indexNestedClassStatuses(this.previewData?.nestedClasses)
            ) ||
            !row ||
            !this.mergeSessionId ||
            !this.previewData ||
            !this.isMethodMergePreview
        ) {
            if (scopedMethodKey && !methodRow) {
                this._dispatchMergeError(
                    'Unable to resolve method: selected method was not found in the inventory.'
                );
            } else if (methodRow && methodRow.declaringClassBlocked) {
                this._dispatchMergeError(
                    'Resolve the nested class structural conflict before resolving methods in that class.'
                );
            } else if (methodRow && !methodRow.hasResolutionIdentity) {
                this._dispatchMergeError(
                    'Unable to resolve method: scoped method identity is missing or ambiguous.'
                );
            }
            return;
        }

        const resolutionEntry = buildMethodResolutionRequestEntry(
            methodRow,
            strategy,
            {
                rootQualifiedName: this.methodPresentation.rootQualifiedName,
                allMethods: this.previewData?.methods
            }
        );

        if (!resolutionEntry) {
            this._dispatchMergeError(
                'Unable to resolve method: scoped method identity is missing or ambiguous.'
            );
            return;
        }

        const classKey = row.key;
        const metadataName = row.metadataName;
        const previewSnapshot = this._clonePreviewData(this.previewData);
        const disclosureSnapshot = {
            structuralInventoryExpanded: this.structuralInventoryExpanded,
            mergedMethodPreviewExpanded: this.mergedMethodPreviewExpanded
        };
        this.isResolving = true;

        try {
            const raw = await resolveClassMerge({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: this.mergeSessionId,
                requestJson: JSON.stringify({
                    metadataName,
                    methodResolutions: [resolutionEntry]
                })
            });
            const parsed = this._parseJson(raw);
            if (parsed?.success === false) {
                throw new Error(parsed.error || 'Resolve failed.');
            }

            const workspaceState = {
                previewData: this._mergeMethodPreviewPayload(
                    previewSnapshot,
                    parsed
                ),
                ...disclosureSnapshot
            };
            this._setClassWorkspaceCache(classKey, workspaceState);
            this._applyWorkspaceToActiveView(classKey, workspaceState, false);

            const effectiveMode = resolveMergeModeFromResponse(
                parsed,
                METHOD_MERGE_MODE
            );
            this._applyPreviewRowStatus(
                classKey,
                workspaceState.previewData,
                effectiveMode
            );
            if (this.selectedClassKey === classKey) {
                this._announcePolite(`Method resolved: ${methodRow.signature}.`);
            }
        } catch (error) {
            const rollback = {
                previewData: previewSnapshot,
                ...disclosureSnapshot
            };
            this._setClassWorkspaceCache(classKey, rollback);
            this._applyWorkspaceToActiveView(classKey, rollback, false);
            if (
                classHasUnresolvedMethodOrDeclarationConflicts(previewSnapshot)
            ) {
                this._setRowStatus(classKey, CLASS_STATUS.CONFLICT);
            }
            this._dispatchMergeError(this._errorText(error));
        } finally {
            this.isResolving = false;
        }
    }

    async handleAcceptSource() {
        await this._resolveWithStrategy('ACCEPT_SOURCE');
    }

    async handleAcceptTarget() {
        await this._resolveWithStrategy('ACCEPT_TARGET');
    }

    async _resolveWithStrategy(strategy) {
        const row = this.selectedRow;
        if (
            !row ||
            !this.mergeSessionId ||
            !this.previewData ||
            this.isSessionMutationBlocked
        ) {
            return;
        }

        const classKey = row.key;
        const metadataName = row.metadataName;
        const previewSnapshot = this._clonePreviewData(this.previewData);
        const disclosureSnapshot = {
            structuralInventoryExpanded: this.structuralInventoryExpanded,
            mergedMethodPreviewExpanded: this.mergedMethodPreviewExpanded
        };
        this.isResolving = true;

        try {
            const raw = await resolveClassMerge({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: this.mergeSessionId,
                requestJson: JSON.stringify({
                    metadataName,
                    mode: 'FULL',
                    resolutionStrategy: strategy
                })
            });
            const parsed = this._parseJson(raw);
            if (parsed?.success === false) {
                throw new Error(parsed.error || 'Resolve failed.');
            }

            const workspaceState = {
                previewData: {
                    ...previewSnapshot,
                    ...parsed,
                    mergedContent:
                        parsed.mergedContent || parsed.mergedPreview || ''
                },
                ...disclosureSnapshot
            };
            this._setClassWorkspaceCache(classKey, workspaceState);
            this._applyWorkspaceToActiveView(classKey, workspaceState, false);

            const effectiveMode = resolveMergeModeFromResponse(
                parsed,
                FULL_MERGE_MODE
            );
            this._applyPreviewRowStatus(
                classKey,
                workspaceState.previewData,
                effectiveMode
            );
            if (this.selectedClassKey === classKey) {
                this._announcePolite('Full class merge conflict resolved.');
            }
        } catch (error) {
            const rollback = {
                previewData: previewSnapshot,
                ...disclosureSnapshot
            };
            this._setClassWorkspaceCache(classKey, rollback);
            this._applyWorkspaceToActiveView(classKey, rollback, false);
            this._setRowStatus(classKey, CLASS_STATUS.FAILED, this._errorText(error));
            this._dispatchMergeError(this._errorText(error));
        } finally {
            this.isResolving = false;
        }
    }

    _applyPreviewRowStatus(classKey, parsed, mode) {
        const methodMode = mode === METHOD_MERGE_MODE;
        const hasConflict = methodMode
            ? classHasUnresolvedMethodOrDeclarationConflicts(parsed)
            : parsed.hasConflicts === true ||
              (Array.isArray(parsed.conflicts) && parsed.conflicts.length);

        if (hasConflict) {
            this._setRowStatus(classKey, CLASS_STATUS.CONFLICT, null, {
                mergeMode: mode,
                proposedClassAiEligibility: null
            });
            return;
        }

        const eligibilityEvidence = this._bindProposedClassAiEligibilityEvidence(
            captureApexProposedClassAiEligibilityEvidence(parsed, mode, {
                methodMergeFullyResolved: methodMergePreviewFullyResolved
            })
        );

        this._setRowStatus(classKey, CLASS_STATUS.RESOLVED, null, {
            mergeMode: mode,
            proposedClassAiEligibility: eligibilityEvidence
        });
        this._dispatchBindingChange();
    }

    async handlePublishMerge() {
        if (this.isPublishMergeDisabled) {
            return;
        }
        try {
            await this._publishMethodMergeToGit();
        } catch (error) {
            this._dispatchMergeError(this._errorText(error));
        }
    }

    handleOpenPublishedFileReview() {
        void this._loadPublishedFileReview(
            this.sessionReverted ? 'REVERT' : 'PUBLISH'
        );
    }

    _apexResolvedClassPreviewDataForRow(row) {
        const classKey = row?.key;
        if (!classKey) {
            return null;
        }
        if (classKey === this.selectedClassKey && this.previewData) {
            return this.previewData;
        }
        const cached = this._classPreviewStateByKey[classKey];
        if (cached?.previewData && this._isWorkspaceCacheEntryValid(cached)) {
            return cached.previewData;
        }
        return null;
    }

    _isClassProposedMergeAiEligibleRow(row) {
        return isApexProposedClassAnalyzableForMergeAi(row, {
            sessionId: this.mergeSessionId,
            storedEvidence: row?.proposedClassAiEligibility,
            previewData: this._apexResolvedClassPreviewDataForRow(row),
            methodMergeFullyResolved: methodMergePreviewFullyResolved
        });
    }

    _bindProposedClassAiEligibilityEvidence(evidence) {
        if (!evidence) {
            return null;
        }
        const sessionId = String(this.mergeSessionId || '').trim();
        if (!sessionId) {
            return null;
        }
        return { ...evidence, sessionId };
    }

    _apexMergeAiPreviewContext() {
        if (!this.hasPreview || !this.selectedRow) {
            return null;
        }
        return {
            active: true,
            metadataName: this.selectedRow.metadataName,
            mode: this.isMethodMergePreview ? 'METHOD' : 'FULL',
            compositionReady: this.previewData?.compositionReady === true,
            hasMergedContent: Boolean(this.mergedPreviewText)
        };
    }

    _mergeAiPanelConfig() {
        return {
            comparisonId: this.comparisonId,
            deploymentPlanId: this.deploymentPlanId,
            mergeKind: MERGE_KIND.APEX,
            resolveSessionId: () => this.mergeSessionId,
            resolveTarget: () => this.mergeAiActiveTarget,
            resolveCommitSha: () => this.mergeAiAuthoritativeCommitSha,
            resolveExpectedRevision: () => null,
            resolveScopeLabel: () => this.mergeAiScopeUserLabel,
            resolveSelectionLabel: () => this.mergeAiSelectionUserLabel,
            resolveContextUnitLabel: () => 'Apex classes'
        };
    }

    handleMergeAiScopeChange(event) {
        const value = event?.detail?.value || MERGE_AI_SCOPE.OVERALL;
        this.mergeAiScope = value;
        this.mergeAiIndividualId = null;
        onMergeAiSelectionChanged(this);
    }

    handleMergeAiProviderChange(event) {
        this.mergeAiProvider =
            event?.detail?.value || MERGE_AI_PROVIDER.GEMINI;
        onMergeAiSelectionChanged(this);
    }

    handleMergeAiIndividualChange(event) {
        this.mergeAiIndividualId = event?.detail?.value || null;
        onMergeAiSelectionChanged(this);
    }

    handleGenerateMergeAiSummary() {
        void runMergeAiGeneration(this, this._mergeAiPanelConfig(), {
            regenerate: false
        });
    }

    handleRegenerateMergeAiSummary() {
        void runMergeAiGeneration(this, this._mergeAiPanelConfig(), {
            regenerate: true
        });
    }

    handleToggleMergeAiExpanded() {
        this.mergeAiExpanded = !this.mergeAiExpanded;
    }

    handleCopyMergeAiSummary() {
        copyMergeAiSummaryText(this);
    }

    handleClosePublishedFileReview() {
        this.publishedFileReviewActive = false;
        this.publishedFileReviewFiles = [];
        this.publishedFileReviewContent = null;
        this.publishedFileReviewRawContent = null;
        this.publishedFileReviewTruncated = false;
        this.publishedFileReviewContentReady = false;
        this.publishedFileReviewSelectedPath = null;
        this.publishedFileReviewError = null;
        this.publishedFileReviewContentError = null;
        this.publishedFileReviewListLoading = false;
        this.publishedFileReviewContentLoading = false;
    }

    async handleSelectPublishedReviewFile(event) {
        const path = event?.currentTarget?.dataset?.path;
        if (!path) {
            return;
        }
        await this._loadPublishedFileReviewContent(path);
    }

    handleRevertMergeRequest() {
        if (!this.showRevertMergeAction || this.isReverting) {
            return;
        }
        this.showRevertPublishedConfirm = true;
    }

    handleCancelRevertPublished() {
        this.showRevertPublishedConfirm = false;
    }

    async handleConfirmRevertPublished() {
        this.showRevertPublishedConfirm = false;

        if (
            !this.mergeSessionId ||
            this.isReverting ||
            this.sessionReverted
        ) {
            return;
        }

        this.isReverting = true;
        let parsed = null;
        let revertSafetyMarkerSaved = false;

        try {
            const markerResult =
                await persistApexSupersededSafetyMarkerBeforeRevert({
                    deploymentPlanId: this.deploymentPlanId,
                    mergeSessionId: this.mergeSessionId
                });
            if (!markerResult?.success) {
                throw new Error(
                    markerResult?.message ||
                        'Unable to persist deployment safety marker before revert.'
                );
            }
            revertSafetyMarkerSaved = true;

            const metadataNames = collectMethodPublishMetadataNames(this.classRows);
            const body =
                metadataNames.length > 0 ? { metadataNames } : {};
            const raw = await revertPublishedMerge({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: this.mergeSessionId,
                requestJson: JSON.stringify(body)
            });
            parsed = this._parseJson(raw);
            let authoritativePayload = parsed;
            if (
                !isApexRevertDisplaySuccess(parsed) &&
                !isHistoricalGitWorkspaceResponse(parsed)
            ) {
                const confirmed = await this._confirmGitOperation('REVERT');
                if (confirmed?.payload) {
                    authoritativePayload = confirmed.payload;
                }
            }

            if (isRevertResponseConfirmed(authoritativePayload)) {
                this._finalizeSuccessfulRevert(authoritativePayload);
                return;
            }

            if (parsed?.success === false) {
                const reconciled = await this._reconcileRevertViaSessionStatus();
                if (reconciled) {
                    return;
                }
                await this._reconcilePendingRevertSafetyMarkerAfterUncertainOutcome({
                    markerSaved: revertSafetyMarkerSaved,
                    parsed,
                    error: null
                });
                this._dispatchMergeError(
                    humanizeInspectionError(
                        parsed.code || parsed.errorCode,
                        parsed.error ||
                            parsed.code ||
                            'Unable to revert published merge.'
                    )
                );
                return;
            }

            const reconciled = await this._reconcileRevertViaSessionStatus();
            if (!reconciled) {
                await this._reconcilePendingRevertSafetyMarkerAfterUncertainOutcome({
                    markerSaved: revertSafetyMarkerSaved,
                    parsed,
                    error: new Error('inconclusive_revert')
                });
                this._dispatchMergeError(
                    'Revert did not complete. Session status is unavailable or inconclusive.'
                );
                return;
            }
        } catch (error) {
            if (isRevertOutcomeAmbiguous(error, parsed)) {
                const reconciled = await this._reconcileRevertViaSessionStatus();
                if (reconciled) {
                    return;
                }
                this._dispatchMergeError(
                    'Revert outcome is unknown. Deployment remains blocked until publication status is verified.'
                );
                return;
            }

            const reconciled = await this._reconcileRevertViaSessionStatus();
            if (reconciled) {
                return;
            }

            await this._reconcilePendingRevertSafetyMarkerAfterUncertainOutcome({
                markerSaved: revertSafetyMarkerSaved,
                parsed,
                error
            });
            this._dispatchMergeError(this._errorText(error));
        } finally {
            this.isReverting = false;
        }
    }

    async handleContinueToReview() {
        if (this.isContinueDisabled) {
            return;
        }

        this._continueOperationInFlight = true;

        try {
            if (!this.mergeSessionId) {
                const ready = await this._ensureMergeSession();
                if (!ready || !this.mergeSessionId) {
                    return;
                }
            }

            await this._sealMergeSessionAndComplete();
        } catch (error) {
            this._dispatchMergeError(this._errorText(error));
        } finally {
            this._continueOperationInFlight = false;
        }
    }

    async _publishMethodMergeToGit() {
        const metadataNames = collectMethodPublishMetadataNames(this.classRows);
        if (!metadataNames.length) {
            return;
        }
        await this._ensureMethodPublishComplete(metadataNames);
    }

    async _ensureMethodPublishComplete(metadataNames) {
        if (!metadataNames?.length) {
            return;
        }

        if (this.gitWorkspacePublicationReady) {
            return;
        }

        this.isPublishing = true;
        this.publicationUncertainMessage = null;

        let parsed = null;

        try {
            const raw = await publishClassMerge({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: this.mergeSessionId,
                requestJson: JSON.stringify({ metadataNames })
            });
            parsed = this._parseJson(raw);
            this._lastPublishOperationId =
                parsed?.publishOperationId || this._lastPublishOperationId;
            this._lastPublishOperationAttempt =
                parsed?.operationAttempt ?? this._lastPublishOperationAttempt;

            let authoritativePayload = parsed;
            if (
                !isApexPublicationDisplaySuccess(parsed) &&
                !isHistoricalGitWorkspaceResponse(parsed)
            ) {
                const confirmed = await this._confirmGitOperation('PUBLISH');
                if (confirmed?.payload) {
                    authoritativePayload = confirmed.payload;
                }
            }

            if (isHistoricalGitWorkspaceResponse(authoritativePayload)) {
                this.publicationUncertainMessage =
                    'Publication response is historical only; fresh Git confirmation is required.';
                return;
            }

            if (isPublishResponseConfirmed(authoritativePayload)) {
                this._applyAuthoritativeApexPublication(authoritativePayload);
                this._dispatchPublicationReady();
                this._dispatchMergeSuccess(
                    isApexVerifiedNoChangePublication(authoritativePayload)
                        ? APEX_NO_CHANGE_PUBLICATION_MESSAGE
                        : 'Method merge published to the Source branch.'
                );
                return;
            }

            if (parsed?.success === false) {
                const reconciled = await this._reconcilePublishViaSessionStatus();
                if (reconciled) {
                    return;
                }
                throw new Error(
                    parsed.error ||
                        parsed.code ||
                        'Unable to publish method merge to Source.'
                );
            }

            const reconciled = await this._reconcilePublishViaSessionStatus();
            if (!reconciled) {
                throw new Error(
                    'Publish did not complete. Session status is unavailable or inconclusive.'
                );
            }
        } catch (error) {
            if (isPublishOutcomeAmbiguous(error, parsed)) {
                const reconciled = await this._reconcilePublishViaSessionStatus();
                if (reconciled) {
                    return;
                }
                throw new Error(
                    'Publish outcome is unknown. Could not confirm publication from the merge session.'
                );
            }

            const reconciled = await this._reconcilePublishViaSessionStatus();
            if (reconciled) {
                return;
            }

            throw error;
        } finally {
            this.isPublishing = false;
        }
    }

    async _reconcilePublishViaSessionStatus() {
        const statusPayload = await this._fetchMergeSessionStatus();

        if (!statusPayload) {
            return false;
        }

        if (statusPayload.status === SESSION_STATUS.SEALED) {
            this.sessionBackendStatus = SESSION_STATUS.SEALED;
            throw new Error(
                'Merge session is already sealed. Refresh the page and continue to Deployment Review if merge completed.'
            );
        }

        if (isSessionReverted(statusPayload)) {
            this._markSessionReverted(statusPayload);
            throw new Error(
                'Merge session has been reverted and cannot be published or sealed.'
            );
        }

        if (isSessionPublishConfirmed(statusPayload)) {
            const publish = statusPayload.publish || statusPayload;
            this._markSessionPublished(publish.publishedCommitSha);
            this._dispatchMergeSuccess(
                'Publish confirmed from merge session status.'
            );
            return true;
        }

        return false;
    }

    async _fetchMergeSessionStatus() {
        if (!this.mergeSessionId) {
            return null;
        }

        try {
            const raw = await getMergeSessionStatus({
                mergeSessionId: this.mergeSessionId
            });
            const parsed = this._parseJson(raw);

            if (!parsed) {
                return null;
            }

            if (parsed.success === false && !parsed.publish && !parsed.revert) {
                return null;
            }

            return parsed;
        } catch (e) {
            return null;
        }
    }

    async _reconcileRevertViaSessionStatus() {
        const statusPayload = await this._fetchMergeSessionStatus();

        if (!statusPayload) {
            return false;
        }

        if (statusPayload.status) {
            this.sessionBackendStatus = statusPayload.status;
        }

        if (isSessionReverted(statusPayload)) {
            this._finalizeSuccessfulRevert();
            return true;
        }

        return false;
    }

    _markSessionRevertedFromResponse(parsed) {
        if (parsed?.status) {
            this.sessionBackendStatus = parsed.status;
        }
        this.sessionReverted = true;
        this.sessionPublishConfirmed = false;
        this.publishedCommitSha = null;
    }

    _markSessionReverted(statusPayload) {
        if (statusPayload?.status) {
            this.sessionBackendStatus = statusPayload.status;
        }
        this.sessionReverted = true;
        this.sessionPublishConfirmed = false;
        this.publishedCommitSha = null;
        invalidateMergeAiSummaryState(this, { clearCache: true });
    }

    _applyAuthoritativeApexPublication(payload) {
        const sha = resolveApexPreparedSourceCommitSha(payload);
        if (!sha) {
            return;
        }
        this.authoritativeGitWorkspaceStatus = payload.gitWorkspaceStatus || null;
        this.preparedSourceCommitSha = sha;
        this.publishedCommitSha = sha;
        this.sessionPublishNoGitCommit = isApexVerifiedNoChangePublication(payload);
        this.publishedClassCount = this.sessionPublishNoGitCommit
            ? null
            : readApexAffectedClassCount(payload);
        this.sessionPublishConfirmed = true;
        this.gitWorkspacePublicationReady = true;
        onMergeAiPublicationBoundariesChanged(
            this,
            mergeAiPublicationToken(sha, this.mergeSessionId)
        );
    }

    _markSessionPublished(publishedCommitSha) {
        if (
            typeof publishedCommitSha !== 'string' ||
            !publishedCommitSha.trim()
        ) {
            return;
        }
        this.sessionPublishConfirmed = true;
        this.publishedCommitSha = publishedCommitSha.trim();
        if (!this.preparedSourceCommitSha) {
            this.preparedSourceCommitSha = publishedCommitSha.trim();
        }
        this.gitWorkspacePublicationReady = true;
    }

    _dispatchPublicationReady() {
        this.dispatchEvent(
            new CustomEvent('apexmergepublicationready', {
                detail: {
                    comparisonId: this.comparisonId,
                    deploymentPlanId: this.deploymentPlanId,
                    mergeSessionId: this.mergeSessionId,
                    preparedSourceCommitSha: this.preparedSourceCommitSha,
                    gitWorkspaceStatus: this.authoritativeGitWorkspaceStatus
                }
            })
        );
    }

    get revertPublishedConfirmDescription() {
        if (this.isCompletedInspectionMode) {
            return (
                'This creates a compensating Git commit on the source branch that restores the published Apex classes to their pre-merge state. ' +
                'Unrelated LWC publication changes on the branch are preserved. Deployment preparation and validation tied to the previous source commit will no longer be authoritative. ' +
                'This merge session becomes permanently REVERTED. Revert may still fail due to Git drift, authorization, or ordering checks.'
            );
        }
        return (
            'This will restore the published Apex classes in the Source GitHub branch to their exact state before this merge publish. ' +
            'The Destination branch and both Salesforce orgs will remain unchanged. This merge session will become permanently REVERTED and cannot be reused.'
        );
    }

    async _sealMergeSessionAndComplete() {
        if (this.isCompletedInspectionMode) {
            return;
        }
        if (this.sessionReverted || this.isSessionMutationBlocked) {
            throw new Error(
                'Cannot seal a reverted or locked merge session.'
            );
        }

        this.isSealing = true;

        try {
            const raw = await sealMergeManifest({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: this.mergeSessionId
            });
            const parsed = this._parseJson(raw);
            if (parsed?.success === false) {
                throw new Error(parsed.error || 'Unable to seal merge manifest.');
            }

            const manifest =
                parsed.apexMergeManifest ||
                parsed.manifest ||
                parsed;

            const preparedSha =
                this.preparedSourceCommitSha ||
                resolveApexPreparedSourceCommitSha(parsed) ||
                this.publishedCommitSha;
            const enrichedManifest = {
                ...manifest,
                preparedSourceCommitSha: preparedSha,
                gitWorkspaceStatus: this.authoritativeGitWorkspaceStatus,
                simplifiedGitWorkspaceHandoff: true,
                publishedCommitSha: preparedSha
            };

            this.dispatchEvent(
                new CustomEvent('mergecomplete', {
                    detail: {
                        mergeSessionId: this.mergeSessionId,
                        apexMergeManifest: enrichedManifest,
                        mergeManifestId:
                            manifest?.mergeManifestId ||
                            parsed.mergeManifestId,
                        mergeBindingVersion:
                            manifest?.mergeBindingVersion ||
                            parsed.mergeBindingVersion ||
                            Date.now(),
                        preparedSourceCommitSha: preparedSha,
                        simplifiedGitWorkspaceHandoff: true,
                        explicitContinueToDeploymentReview: true,
                        gitWorkspaceStatus: this.authoritativeGitWorkspaceStatus
                    }
                })
            );
            this._mergeCompletionEmitted = true;
        } finally {
            this.isSealing = false;
        }
    }

    async _loadPublishedFileReview(target) {
        this.publishedFileReviewActive = true;
        this.publishedFileReviewTarget = target;
        this.publishedFileReviewError = null;
        this.publishedFileReviewContentError = null;
        this.publishedFileReviewListLoading = true;
        this.publishedFileReviewContentLoading = false;
        this.publishedFileReviewFiles = [];
        this.publishedFileReviewContent = null;
        this.publishedFileReviewRawContent = null;
        this.publishedFileReviewTruncated = false;
        this.publishedFileReviewContentReady = false;
        this.publishedFileReviewSelectedPath = null;
        const commitSha = this._publicationReviewCommitSha(target);
        try {
            const review = buildPublishedFileReviewListRequest(target, commitSha);
            const requestJson = buildSessionReadExtensionsJson({
                publishedFileReview: review
            });
            const raw = await readApexMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: this.mergeSessionId,
                sessionReadRequestJson: requestJson
            });
            const payload = this._parseJson(raw);
            if (payload?.success === false) {
                throw new Error(payload.error || 'Unable to list published files.');
            }
            this.publishedFileReviewFiles = Array.isArray(
                payload?.publishedFileReview?.files
            )
                ? payload.publishedFileReview.files
                : [];
        } catch (error) {
            this.publishedFileReviewError =
                error?.message || 'Unable to load published files.';
        } finally {
            this.publishedFileReviewListLoading = false;
        }
    }

    async _loadPublishedFileReviewContent(relativePath) {
        this.publishedFileReviewSelectedPath = relativePath;
        const seq = (this._publishedFileReviewContentSeq += 1);
        this.publishedFileReviewContentLoading = true;
        this.publishedFileReviewContentError = null;
        this.publishedFileReviewContent = null;
        this.publishedFileReviewRawContent = null;
        this.publishedFileReviewTruncated = false;
        this.publishedFileReviewContentReady = false;
        const target = this.publishedFileReviewTarget || 'PUBLISH';
        const commitSha = this._publicationReviewCommitSha(target);
        try {
            const review = buildPublishedFileReviewContentRequest({
                target,
                relativePath,
                commitSha
            });
            const requestJson = buildSessionReadExtensionsJson({
                publishedFileReview: review
            });
            const raw = await readApexMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: this.mergeSessionId,
                sessionReadRequestJson: requestJson
            });
            const payload = this._parseJson(raw);
            if (seq !== this._publishedFileReviewContentSeq) {
                return;
            }
            if (payload?.success === false) {
                throw new Error(
                    payload.error || 'Unable to load published file content.'
                );
            }
            const extracted = extractPublishedFileReviewContent(
                payload?.publishedFileReview
            );
            if (!extracted.ready) {
                throw new Error(
                    extracted.userMessage ||
                        'Unable to load published file content.'
                );
            }
            this.publishedFileReviewRawContent =
                extracted.rawContent ?? extracted.content ?? '';
            this.publishedFileReviewContent = extracted.content ?? '';
            this.publishedFileReviewTruncated = extracted.truncated === true;
            this.publishedFileReviewContentReady = true;
        } catch (error) {
            if (seq !== this._publishedFileReviewContentSeq) {
                return;
            }
            this.publishedFileReviewContent = null;
            this.publishedFileReviewRawContent = null;
            this.publishedFileReviewTruncated = false;
            this.publishedFileReviewContentReady = false;
            this.publishedFileReviewContentError =
                error?.message || 'Unable to load published file content.';
        } finally {
            if (seq === this._publishedFileReviewContentSeq) {
                this.publishedFileReviewContentLoading = false;
            }
        }
    }

    handleTogglePublishedReviewCodeTheme() {
        this.publishedFileReviewCodeTheme =
            this.publishedFileReviewCodeTheme === 'light' ? 'dark' : 'light';
    }

    async handleCopyPublishedReviewCode() {
        const text = this.publishedFileReviewRawContent;
        if (text == null || !this.publishedFileReviewContentReady) {
            return;
        }
        try {
            await navigator.clipboard.writeText(String(text));
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Copied',
                    message: this.publishedFileReviewTruncated
                        ? 'Copied preview text. Full file content may be larger than the truncated preview.'
                        : 'File content copied to clipboard.',
                    variant: 'success'
                })
            );
        } catch (copyError) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Copy failed',
                    message: 'Unable to copy code to the clipboard.',
                    variant: 'error'
                })
            );
        }
    }

    async _confirmGitOperation(target) {
        const confirmation = buildGitOperationConfirmationRequest({
            target,
            backendOperationId: this._lastPublishOperationId,
            operationAttempt: this._lastPublishOperationAttempt
        });
        if (!confirmation) {
            return null;
        }
        const requestJson = buildSessionReadExtensionsJson({
            gitOperationConfirmation: confirmation
        });
        try {
            const raw = await readApexMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: this.mergeSessionId,
                sessionReadRequestJson: requestJson
            });
            const payload = this._parseJson(raw);
            const result = payload?.gitOperationConfirmationResult;
            if (!isGitOperationConfirmationAuthoritative(result)) {
                return null;
            }
            return { payload, result };
        } catch (error) {
            return null;
        }
    }

    _setRowStatus(key, status, errorMessage, options = {}) {
        const statusLabels = {
            [CLASS_STATUS.PENDING]: { label: 'Pending', cls: 'slds-theme_warning' },
            [CLASS_STATUS.PREVIEWING]: {
                label: 'Previewed',
                cls: 'slds-theme_info'
            },
            [CLASS_STATUS.CONFLICT]: {
                label: 'Conflict',
                cls: 'slds-theme_error'
            },
            [CLASS_STATUS.RESOLVED]: {
                label: 'Resolved',
                cls: 'slds-theme_success'
            },
            [CLASS_STATUS.FAILED]: { label: 'Failed', cls: 'slds-theme_error' }
        };

        const meta = statusLabels[status] || statusLabels[CLASS_STATUS.PENDING];
        const nextMergeMode = options?.mergeMode;

        this.classRows = this.classRows.map((row) => {
            if (row.key !== key) {
                return row;
            }

            const mergeMode =
                nextMergeMode === METHOD_MERGE_MODE ||
                nextMergeMode === FULL_MERGE_MODE
                    ? nextMergeMode
                    : row.mergeMode;

            const proposedClassAiEligibility =
                status === CLASS_STATUS.RESOLVED
                    ? options.proposedClassAiEligibility !== undefined
                        ? options.proposedClassAiEligibility
                        : row.proposedClassAiEligibility ?? null
                    : null;

            return {
                ...row,
                status,
                statusLabel: meta.label,
                badgeClass: `slds-badge ${meta.cls}`,
                errorMessage: errorMessage || null,
                mergeMode,
                proposedClassAiEligibility
            };
        });
    }

    _dispatchBindingChange() {
        if (this._suppressPassiveBindingDispatch === true) {
            return;
        }
        this.dispatchEvent(
            new CustomEvent('mergebindingchange', {
                detail: {
                    comparisonId: this.comparisonId,
                    deploymentPlanId: this.deploymentPlanId,
                    mergeSessionId: this.mergeSessionId,
                    mergeScopeKey: this.mergeScopeKey
                }
            })
        );
        this._dispatchWorkspaceEvidenceSnapshot();
    }

    _dispatchWorkspaceEvidenceSnapshot() {
        this.dispatchEvent(
            new CustomEvent('apexmergeworkspaceevidence', {
                detail: {
                    comparisonId: this.comparisonId,
                    deploymentPlanId: this.deploymentPlanId,
                    mergeSessionId: this.mergeSessionId,
                    publishedCommitSha: this.publishedCommitSha || null,
                    sessionBackendStatus: this.sessionBackendStatus || null,
                    isPublishing: this.isPublishing === true,
                    isSealing: this.isSealing === true,
                    sessionPublishConfirmed: this.sessionPublishConfirmed === true
                }
            })
        );
    }

    _dispatchMergeError(message) {
        this.dispatchEvent(
            new CustomEvent('mergeerror', {
                detail: { message }
            })
        );
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Apex Merge',
                message,
                variant: 'error',
                mode: 'dismissable'
            })
        );
    }

    _dispatchMergeSuccess(message) {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Apex Merge',
                message,
                variant: 'success',
                mode: 'dismissable'
            })
        );
        this._announcePolite(message);
    }

    _announcePolite(message) {
        const text = String(message || '').trim();
        if (!text) {
            return;
        }
        this.liveRegionMessage = '';
        Promise.resolve().then(() => {
            this.liveRegionMessage = text;
        });
    }

    stopStatusPolling() {
        if (this.statusPollingInterval) {
            clearInterval(this.statusPollingInterval);
            this.statusPollingInterval = null;
        }
    }

    _parseJson(raw) {
        if (!raw) {
            return null;
        }
        if (typeof raw === 'object') {
            return raw;
        }
        try {
            return JSON.parse(raw);
        } catch (e) {
            return { success: false, error: 'Invalid JSON response.' };
        }
    }

    _errorText(error) {
        return (
            error?.body?.message ||
            error?.message ||
            'An unexpected error occurred.'
        );
    }
}