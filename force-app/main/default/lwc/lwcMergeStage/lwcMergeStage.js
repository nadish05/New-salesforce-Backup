import { LightningElement, api, track } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import createLwcMergeSession from '@salesforce/apex/LwcMergeController.createLwcMergeSession';
import getLwcMergeSession from '@salesforce/apex/LwcMergeController.getLwcMergeSession';
import previewLwcMerge from '@salesforce/apex/LwcMergeController.previewLwcMerge';
import resolveLwcMerge from '@salesforce/apex/LwcMergeController.resolveLwcMerge';
import approveLwcMerge from '@salesforce/apex/LwcMergeController.approveLwcMerge';
import sealLwcMergeSession from '@salesforce/apex/LwcMergeController.sealLwcMergeSession';
import getLwcMergeManifest from '@salesforce/apex/LwcMergeController.getLwcMergeManifest';
import publishLwcMergeSession from '@salesforce/apex/LwcMergeController.publishLwcMergeSession';
import revertLwcMergePublication from '@salesforce/apex/LwcMergeController.revertLwcMergePublication';
import saveLwcMergeManifest from '@salesforce/apex/DeploymentPlanController.saveLwcMergeManifest';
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
    buildGitRevertVerificationEvidence,
    isGitOperationConfirmationAuthoritative,
    isHistoricalGitWorkspaceResponse,
    isLwcPublicationDisplaySuccess,
    isLwcRevertDisplaySuccess,
    isValidGitCommitSha40,
    readLwcAffectedPathCount,
    resolveLwcPreparedSourceCommitSha,
    MERGE_AI_PANEL_EMPTY_HINT,
    MERGE_AI_PANEL_LOADING_DETAIL,
    MERGE_AI_PANEL_LOADING_TITLE,
    MERGE_AI_PANEL_SUBTITLE,
    MERGE_AI_SCOPE,
    MERGE_AI_PROVIDER,
    MERGE_AI_TARGET,
    MERGE_KIND,
    buildLwcMergeAiIndividualOptions,
    buildLwcMergeAiProposedBundleOptions,
    buildLwcMergeAiProposedFileOptions,
    buildLwcMergeAiPublishedFileOptions,
    bumpMergeAiProposedGeneration,
    isLwcProposedMergeSealComplete,
    isMergeAiSummaryEligibleForLwcProposed,
    isMergeAiSummaryEligibleForLwcReview,
    lwcBundleProposedMergeAiEligible,
    lwcFileProposedMergeAiEligible,
    invalidateMergeAiSummaryState,
    mergeAiPublicationToken,
    onMergeAiPublicationBoundariesChanged,
    onMergeAiSelectionChanged,
    runMergeAiGeneration,
    copyMergeAiSummaryText
} from 'c/gitWorkspaceContract';
import {
    parseControllerJson,
    extractUserMessage,
    buildBundlePresentationRows,
    buildReadinessBlockers,
    buildMergeJourneySteps,
    buildAttentionFileKeyOrder,
    filterBundleRowsForExplorer,
    STRATEGY_ACCEPT_SOURCE,
    STRATEGY_ACCEPT_DESTINATION,
    DELETION_KIND,
    RESOLUTION_STATUS,
    formatContentRefSummary,
    eligibleBundlesSignature
} from './lwcMergeStageSessionModel';
import {
    buildAttentionDeclarationIds,
    buildDeclarationGroupSections,
    buildDeclarationPresentationRows,
    buildMethodMergeSummary,
    buildSelectedDeclarationDetail
} from './lwcMergeDeclarationModel';
import {
    buildApexContentRequestJson,
    buildContentRequestDescriptor,
    buildFileContentPresentation,
    contentResponseMatchesRequest,
    fileAllowsWholeFileFallback,
    fileHasResolvableDeclarationChoices,
    isBoundedContentProjection
} from './lwcMergeContentModel';
import {
    SESSION_STATUS_SEALED,
    PUBLISH_STATE,
    REVERT_STATE,
    extractManifestFromPayload,
    extractManifestIdentity,
    extractPublicationFromPayload,
    isSessionSealed,
    isPublicationBlockedByAuth,
    isMutationTransportUncertain,
    assessLivePublishCompletionEligibility,
    isRevertEligible,
    isRevertResponseConfirmed,
    buildPublicationConfirmLines,
    buildRevertConfirmLines,
    publicationEligibilityReasonText,
    currentPathsVerified,
    buildLwcMergeCompleteEventDetail,
    buildLivePublicationAssessmentEnvelope,
    hasFreshRemoteVerification,
    isPublicationConfirmedReverted,
    resolveAuthoritativePublicationUpdate,
    shouldShowLivePublicationCompletionBlockers,
    buildInspectionPersistenceStatusLine,
    assessSimplifiedGitWorkspacePublication
} from 'c/lwcMergePublicationModel';
import {
    buildLifecyclePresentation,
    buildTechnicalDetailLines,
    humanSessionStatusLabel,
    humanPublishStateLabel,
    buildStaleGitPinUserLine
} from './lwcMergeLifecycleModel';
import {
    buildMajorLoadingPresentation,
    buildLocalWorkspaceLoadingPresentation,
    buildFileContentLoadingMessage,
    MAJOR_LOAD_MODE
} from './lwcMergeLoadingModel';
import {
    buildContextualToolbarPresentation,
    buildSecondaryMenuItems,
    formatCompactWorkspaceSummary
} from './lwcMergeToolbarModel';
import {
    buildRemainingWorkLines,
    computeGuidedTargetAfterApproval,
    computeGuidedTargetAfterDeclarationResolution,
    computeGuidedTargetAfterFileResolution,
    shouldOfferGuidedNavigation
} from './lwcMergeGuidedNavigationModel';
import {
    humanizeActiveLwcWorkspaceError,
    parseActiveLwcWorkspaceReadResponse,
    validateLwcWorkspaceCorrelation
} from './lwcMergeActiveWorkspaceModel';

const SESSION_EXPIRED_CODES = new Set([
    'LWC_SESSION_EXPIRED',
    'LWC_SESSION_NOT_FOUND'
]);

const STALE_GIT_PIN_CODE = 'LWC_STALE_GIT_PINS';
const STALE_REVISION_CODE = 'LWC_STALE_REVISION';

const FILE_VIEW_COMPARE = 'COMPARE';
const FILE_VIEW_METHOD_MERGE = 'METHOD_MERGE';
const FILE_VIEW_MERGED = 'MERGED_RESULT';
/** @deprecated alias retained for normalization */
const FILE_VIEW_FULL_FILE = FILE_VIEW_COMPARE;

export default class LwcMergeStage extends LightningElement {
    _comparisonId;
    _deploymentPlanId;

    @api
    get comparisonId() {
        return this._comparisonId;
    }

    set comparisonId(value) {
        if (value === this._comparisonId) {
            return;
        }
        this._comparisonId = value;
        this._invalidateLocalContext({ comparisonChanged: true });
    }

    @api
    get deploymentPlanId() {
        return this._deploymentPlanId;
    }

    set deploymentPlanId(value) {
        if (value === this._deploymentPlanId) {
            return;
        }
        this._deploymentPlanId = value;
        this._invalidateLocalContext({ planChanged: true });
    }

    @api sourceBranch;
    @api destinationBranch;
    @api destinationOrgId;

    /** When true, parent hydration blocked automatic session recreation. */
    @api suppressAutoSessionCreate = false;

    /** Read-only inspection of a completed publication — no auto session/create/preview. */
    @api inspectionMode = false;

    /** Session id for inspection or active workspace recovery. */
    _resumeSessionId;

    @api
    get resumeSessionId() {
        return this._resumeSessionId;
    }

    set resumeSessionId(value) {
        const next = String(value || '').trim() || undefined;
        if (next === this._resumeSessionId) {
            if (
                next &&
                !this.lwcMergeSessionId &&
                !this._activeWorkspaceHydrated &&
                !this._sessionInitPromise &&
                this.inspectionMode !== true &&
                this.suppressAutoSessionCreate !== true
            ) {
                void this._ensureSession();
            }
            return;
        }
        if (
            next &&
            !this.lwcMergeSessionId &&
            this._sessionInitPromise &&
            this.inspectionMode !== true
        ) {
            this._activeWorkspaceRecoverySeq += 1;
            this._sessionInitPromise = null;
        }
        this._resumeSessionId = next;
        this._scheduleActiveWorkspaceResumeIfNeeded();
    }

    /** Parent lifecycle guard — blocks Git publish/revert during validation or deploy. */
    @api blockGitMutations = false;

    /** Parent-recorded Salesforce manifest persistence for inspection (historical evidence). */
    @api inspectionAuthoritativePersistenceKnown = false;

    _apexMergeBindingVersion;

    _lastPublishOperationId = null;
    _lastPublishOperationAttempt = null;

    _eligibleBundles = [];

    @api
    get eligibleBundles() {
        return this._eligibleBundles;
    }

    set eligibleBundles(value) {
        const next = Array.isArray(value) ? value : [];
        if (eligibleBundlesSignature(next) === eligibleBundlesSignature(this._eligibleBundles)) {
            return;
        }
        this._eligibleBundles = next;
        this._invalidateLocalContext({ bundlesChanged: true });
    }

    @track bundleRows = [];
    @track sessionStatus;
    @track sessionRevision;
    @track previewIdentity;
    @track readiness;
    @track sessionError;
    @track selectedFileKey;
    @track selectedDeclarationId;
    @track selectedFileViewMode = FILE_VIEW_COMPARE;
    @track liveRegionMessage;
    @track isLoadingFileContent = false;
    @track fileContentError = null;
    @track fileContentPresentation = null;
    @track wholeFileConfirmVisible = false;
    @track wholeFileConfirmStrategy = null;

    @track isCreatingSession = false;
    @track isPreviewing = false;
    @track isResolving = false;
    @track isApproving = false;
    @track isSealing = false;
    @track isPublishing = false;
    @track isReverting = false;
    @track isPersisting = false;
    @track sessionExpired = false;

    @track sealedManifest = null;
    @track sealedIntegrityDigest = null;
    @track livePublication = null;
    @track sessionPublicationPublic = null;
    @track publishBlockedMessage = null;
    @track publicationUncertainMessage = null;
    @track gitWorkspacePublicationReady = false;
    @track authoritativeGitWorkspaceStatus = null;
    @track preparedSourceCommitSha = null;
    @track publishedPathCount = null;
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
    @track mergeAiFileBundleId = null;
    @track mergeAiFileRelativePath = null;
    mergeAiBoundaryToken = null;
    mergeAiProposedGenerationId = 0;
    _mergeAiRequestSeq = 0;
    _mergeAiLastSessionRevision = null;
    @track persistState = 'none';
    @track persistError = null;
    @track publishConfirmVisible = false;
    @track revertConfirmVisible = false;
    @track completionEmitted = false;
    @track explorerAttentionFilter = false;
    @track technicalDetailsExpanded = false;
    @track compareBaseExpanded = false;
    @track compareFullSidesExpanded = false;
    @track autoResolvedDeclarationsExpanded = false;
    @track otherResolvedDeclarationsExpanded = false;
    @track declarationBaseExpanded = false;
    @track autoAdvanceToNextIssue = true;
    @track confirmDialogTechnicalExpanded = false;

    lwcMergeSessionId;
    _guidedNavigationSeq = 0;
    _confirmDialogFocused = false;
    _confirmDialogReturnTarget = null;
    _sessionBundles = [];
    _contextToken = 0;
    _sessionInitPromise = null;
    _mutationInFlight = false;
    _persistInFlight = false;
    _completionContextKey = null;
    _gitMutationPendingDispatched = false;
    _fileContentRequestSeq = 0;
    _sessionSurfaceReadSeq = 0;
    _sessionBootstrapSeq = 0;
    _activeWorkspaceRecoverySeq = 0;
    _activeWorkspaceHydrated = false;
    _gitOperationSeq = 0;
    _activeGitOperationSeq = null;
    _revertOperationSeq = null;
    _persistOperationSeq = null;
    _pendingGitMutationOpSeq = null;
    _pendingGitMutationOperation = null;
    _activeFileContentDescriptor = null;
    _lastContentLoadedFileKey = null;

    @api
    get apexMergeBindingVersion() {
        return this._apexMergeBindingVersion;
    }

    set apexMergeBindingVersion(value) {
        const normalized = value == null ? null : Number(value);
        if (
            this._apexMergeBindingVersion != null &&
            normalized != null &&
            normalized !== this._apexMergeBindingVersion
        ) {
            this._discardSessionForSupersededApexContext();
        }
        this._apexMergeBindingVersion = normalized;
    }

    connectedCallback() {
        if (this.inspectionMode === true) {
            void this._resumeInspectionSession();
            return;
        }
        if (this.suppressAutoSessionCreate !== true) {
            void this._ensureSession();
        }
    }

    disconnectedCallback() {
        if (
            this._gitMutationPendingDispatched &&
            this._mutationInFlight !== true &&
            this._persistInFlight !== true
        ) {
            this._releaseParentGitMutationPending('component_disconnected');
        }
        invalidateMergeAiSummaryState(this, { clearCache: true });
        this._dispatchWorkspaceEvidenceSnapshot();
    }

    get hasEligibleBundles() {
        return this._eligibleBundles.length > 0;
    }

    get hasSession() {
        return Boolean(this.lwcMergeSessionId);
    }

    get hasPreview() {
        return Boolean(this.previewIdentity) && this.bundleRows.length > 0;
    }

    get branchContextLine() {
        const source = this.sourceBranch || '—';
        const dest = this.destinationBranch || '—';
        return `Source: ${source} → Destination: ${dest}`;
    }

    get workspaceSubtitle() {
        if (this.inspectionMode === true) {
            return 'Historical workspace — inspect merge evidence and file snapshots.';
        }
        return 'Review and combine component changes.';
    }

    get mergeWorkspaceTitle() {
        if (this.inspectionMode === true) {
            return 'Viewing completed merge';
        }
        return 'LWC Bundle Merge';
    }

    get sourceBranchLabel() {
        return this.sourceBranch || '—';
    }

    get destinationBranchLabel() {
        return this.destinationBranch || '—';
    }

    get humanMergeStatusLabel() {
        return this.lifecyclePresentation.title;
    }

    get lifecyclePresentation() {
        const pub = this.publicationDisplay;
        const changed =
            pub?.changedPathCount ??
            (Array.isArray(pub?.changedPaths) ? pub.changedPaths.length : null) ??
            this.sealedManifest?.changedPathCount;
        return buildLifecyclePresentation({
            isCreatingSession: this.isCreatingSession,
            inspectionMode: this.inspectionMode === true,
            inspectionSessionBlocked: this.isInspectionSessionBlocked,
            sessionExpired: this.sessionExpired,
            hasSession: this.hasSession,
            hasPreview: this.hasPreview,
            isPublishing: this.isPublishing,
            isReverting: this.isReverting,
            isPersisting: this.isPersisting,
            isSealing: this.isSealing,
            reverted: isPublicationConfirmedReverted(this.livePublication),
            publicationUncertainMessage: this.publicationUncertainMessage,
            uncertainIsRevert:
                pub?.revertState === REVERT_STATE.REVERT_OUTCOME_UNKNOWN,
            showMergeCompleted: this.showMergeCompleted,
            publishState: pub?.publishState,
            persistState: this.persistState,
            persistError: this.persistError,
            showPublishPersistenceRetry: this.showPublishPersistenceRetry,
            readyToSeal: this.readiness?.readyToSeal === true,
            sealed: this.isSessionSealed,
            publishBlockedMessage: this.humanPublishBlockedMessage,
            publishActionEligible: this.publishActionEligible,
            unresolvedConflicts: this.summaryCounts.unresolved,
            pendingApprovals: this.summaryCounts.approvals,
            hasReadinessBlockers: this.hasReadinessBlockers,
            workspacePrimaryActionLabel: null,
            sourceBranch: this.sourceBranch,
            bundleCount: this.bundleRows.length,
            changedPathCount: changed,
            noChangesPublish: pub?.publishState === PUBLISH_STATE.NO_CHANGES
        });
    }

    get lifecycleCardClass() {
        const tone = this.lifecyclePresentation.tone || 'neutral';
        return `lwc-lifecycle-card lwc-lifecycle-card_${tone}`;
    }

    get lifecycleStripClass() {
        return `${this.lifecycleCardClass} lwc-lifecycle-strip`;
    }

    get showRemainingWorkInHeader() {
        return this.showRemainingWorkSummary;
    }

    get publishActionEligible() {
        return (
            this.isSessionSealed &&
            !this.isPublishDisabled &&
            !this.showMergeCompleted &&
            !isPublicationConfirmedReverted(this.livePublication) &&
            !this.publicationUncertainMessage &&
            !this.publishBlockedMessage
        );
    }

    get humanPublishBlockedMessage() {
        if (!this.publishBlockedMessage) {
            return null;
        }
        if (
            String(this.publishBlockedMessage).toLowerCase().includes('pin') ||
            String(this.publishBlockedMessage).includes('STALE')
        ) {
            return buildStaleGitPinUserLine(this.publishBlockedMessage);
        }
        return this.publishBlockedMessage;
    }

    get showFooterDiagnosticLines() {
        return !this.lifecyclePresentation.hideFooterDiagnostics;
    }

    get showInspectionPersistenceFooter() {
        return (
            this.inspectionMode === true &&
            Boolean(this.persistenceStatusLine) &&
            this.lifecyclePresentation.hideFooterDiagnostics
        );
    }

    get showHistoricalContentBanner() {
        return Boolean(
            this.fileContentPresentation?.historicalSnapshotMessage
        );
    }

    get historicalContentBannerMessage() {
        return this.fileContentPresentation?.historicalSnapshotMessage || '';
    }

    get technicalDetailLines() {
        const pub = this.publicationDisplay;
        const identity = extractManifestIdentity(this.sealedManifest);
        return buildTechnicalDetailLines({
            sessionId: this.lwcMergeSessionId,
            revision: this.sessionRevision,
            sessionStatus: this.sessionStatus,
            sealed: this.isSessionSealed,
            mergeCompleted: this.showMergeCompleted,
            publishActionEligible: this.publishActionEligible,
            publishBlockedMessage: this.publishBlockedMessage,
            reverted: isPublicationConfirmedReverted(this.livePublication),
            previewIdentity: this.previewIdentity,
            manifestId: identity.lwcManifestId,
            integrityDigest:
                identity.integrityDigest || this.sealedIntegrityDigest,
            publicationId: pub?.publicationId || pub?.lwcMergePublicationId,
            publishState: pub?.publishState,
            publishedCommitSha: pub?.publishedCommitSha,
            revertState: pub?.revertState,
            revertCommitSha: pub?.revertCommitSha,
            verificationScope: pub?.verificationScope,
            pathsVerified: pub ? currentPathsVerified(pub) : null,
            freshRemoteVerification: pub?.freshRemoteVerification,
            destinationPinDriftStatus: pub?.destinationPinDrift?.status,
            persistState: this.persistState,
            persistError: this.persistError,
            publicationUncertainMessage: this.publicationUncertainMessage
        });
    }

    get compactSummaryLine() {
        const { files, unresolved, approvals } = this.summaryCounts;
        return formatCompactWorkspaceSummary({
            bundles: this.bundleRows.length,
            files,
            unresolved,
            approvals
        });
    }

    get secondaryMenuItems() {
        if (!this.hasEligibleBundles) {
            return [];
        }
        return buildSecondaryMenuItems({
            showRefresh: this.hasPreview || this.hasSession,
            refreshDisabled: this.isPreviewDisabled,
            showRecreate: this.showToolbarRecreateButton,
            recreateDisabled: this.isRecreateSessionDisabled,
            showSealInMenu: this.showToolbarSealButton,
            sealDisabled: this.isSealDisabled,
            showPublishInMenu: this.showToolbarPublishButton,
            publishDisabled: this.isPublishDisabled,
            showTechnicalDetails: true,
            technicalDetailsExpanded: this.technicalDetailsExpanded === true
        });
    }

    get contextualToolbarPresentation() {
        const { unresolved, approvals } = this.summaryCounts;
        return buildContextualToolbarPresentation({
            inspectionMode: this.inspectionMode === true,
            primaryKey: this.workspacePrimaryActionKey,
            hasPreview: this.hasPreview,
            unresolved,
            approvals,
            showInlineRetryPersist: this.showToolbarRetryPersistButton,
            secondaryMenuItems: this.secondaryMenuItems
        });
    }

    get showContextualIssueSummary() {
        return this.contextualToolbarPresentation.showIssueSummary === true;
    }

    get contextualIssueSummaryText() {
        return this.contextualToolbarPresentation.issueSummaryText;
    }

    get showContextualInlineRevert() {
        return (
            this.showWorkspaceGitActions === true &&
            (this.isSessionSealed || this.inspectionMode === true)
        );
    }

    get showContextualInlineRetryPersist() {
        return this.contextualToolbarPresentation.showInlineRetryPersist === true;
    }

    get showSecondaryActionsMenu() {
        return this.contextualToolbarPresentation.showSecondaryMenu === true;
    }

    get showWorkspacePrimaryButton() {
        if (this.inspectionMode !== true) {
            return this.workspacePrimaryActionKey !== 'none';
        }
        return (
            this.workspacePrimaryActionKey === 'recreate' ||
            this.workspacePrimaryActionKey === 'retry_persist'
        );
    }

    get showGuidedNavigationToggle() {
        return shouldOfferGuidedNavigation({
            inspectionMode: this.inspectionMode === true,
            hasPreview: this.hasPreview,
            sessionExpired: this.sessionExpired,
            isLifecycleBusy: this.isLifecycleBusy
        });
    }

    get remainingWorkLines() {
        const requirements = this.readiness?.requirements;
        const serverDecisionsComplete =
            this.readiness?.readyToSeal === true &&
            requirements &&
            (requirements.unresolvedFiles || 0) === 0 &&
            (requirements.missingScopeApprovals || 0) === 0 &&
            (requirements.missingDeletionApprovals || 0) === 0;

        if (serverDecisionsComplete) {
            return buildRemainingWorkLines({
                attentionFileCount: 0,
                attentionDeclarationCount: 0,
                pendingApprovalCount: 0,
                readyToSeal: true,
                hasPreview: this.hasPreview
            });
        }

        return buildRemainingWorkLines({
            attentionFileCount: this.attentionFileKeys.length,
            attentionDeclarationCount:
                this.showMethodWorkspacePanel &&
                this.selectedFileKey &&
                this.attentionDeclarationIds.length,
            pendingApprovalCount: this.summaryCounts.approvals,
            readyToSeal: this.readiness?.readyToSeal === true,
            hasPreview: this.hasPreview
        });
    }

    get showRemainingWorkSummary() {
        return this.hasPreview && this.remainingWorkLines.length > 0;
    }

    get showViewportConfirmDialog() {
        return (
            (this.publishConfirmVisible === true ||
                this.revertConfirmVisible === true) &&
            this.showMajorLoadingOverlay !== true
        );
    }

    get isPublishConfirmDialogActive() {
        return this.publishConfirmVisible === true;
    }

    get isRevertConfirmDialogActive() {
        return this.revertConfirmVisible === true;
    }

    get confirmDialogTitle() {
        if (this.isPublishConfirmDialogActive) {
            return 'Confirm Git publication';
        }
        if (this.isRevertConfirmDialogActive) {
            return 'Confirm Git publication revert';
        }
        return 'Confirm action';
    }

    get confirmDialogPrimaryLabel() {
        return this.isRevertConfirmDialogActive
            ? 'Confirm revert'
            : 'Confirm publish';
    }

    get confirmDialogPrimaryVariant() {
        return this.isRevertConfirmDialogActive ? 'destructive' : 'brand';
    }

    get guidedNavigationToggleClass() {
        const base = 'lwc-guided-nav-toggle';
        return this.autoAdvanceToNextIssue === true
            ? `${base} lwc-guided-nav-toggle_active`
            : base;
    }

    renderedCallback() {
        if (this.showViewportConfirmDialog && !this._confirmDialogFocused) {
            const cancelButton = this.template.querySelector(
                '[data-confirm-dialog-cancel]'
            );
            if (cancelButton && typeof cancelButton.focus === 'function') {
                cancelButton.focus();
                this._confirmDialogFocused = true;
            }
        }
        if (!this.showViewportConfirmDialog) {
            this._confirmDialogFocused = false;
        }
    }

    get showDeclarationTechnicalIds() {
        return this.technicalDetailsExpanded === true;
    }

    get selectedDeclarationSourcePaneClass() {
        const side = this.selectedDeclaration?.selectedSide;
        const base = 'lwc-decl-compare-pane';
        return side === 'SOURCE' || side === 'ACCEPT_SOURCE'
            ? `${base} lwc-decl-compare-pane_selected`
            : base;
    }

    get selectedDeclarationDestinationPaneClass() {
        const side = this.selectedDeclaration?.selectedSide;
        const base = 'lwc-decl-compare-pane';
        return side === 'DESTINATION' ||
            side === 'ACCEPT_DESTINATION' ||
            side === 'DEST'
            ? `${base} lwc-decl-compare-pane_selected`
            : base;
    }

    get mergeJourneySteps() {
        return buildMergeJourneySteps({
            hasPreview: this.hasPreview,
            readyToSeal: this.readiness?.readyToSeal === true,
            sealed: this.isSessionSealed,
            mergeCompleted: this.showMergeCompleted,
            reverted: isPublicationConfirmedReverted(this.livePublication),
            uncertain: Boolean(this.publicationUncertainMessage),
            pendingApprovals: this.summaryCounts.approvals,
            unresolvedConflicts: this.summaryCounts.unresolved
        });
    }

    get mergeJourneyProgressCaption() {
        const steps = this.mergeJourneySteps;
        if (!steps?.length) {
            return '';
        }
        const currentIndex = steps.findIndex((step) => step.status === 'current');
        const position =
            currentIndex >= 0
                ? currentIndex + 1
                : steps.filter((step) => step.isComplete).length || 1;
        return `Step ${position} of ${steps.length}`;
    }

    get technicalDetailsSummary() {
        if (!this.hasSession) {
            return 'Session not created';
        }
        const revision =
            this.sessionRevision != null ? `rev ${this.sessionRevision}` : 'rev —';
        const human = humanSessionStatusLabel(this.sessionStatus, {
            sealed: this.isSessionSealed,
            readyToPublish: this.publishActionEligible,
            publishBlocked: Boolean(this.publishBlockedMessage),
            reverted: isPublicationConfirmedReverted(this.livePublication),
            mergeCompleted: this.showMergeCompleted
        });
        const technical = this.sessionStatus || 'UNKNOWN';
        return `${revision} · ${human} (${technical})`;
    }

    get technicalDetailsExpandedIcon() {
        return 'utility:chevronright';
    }

    get explorerBundleRows() {
        return filterBundleRowsForExplorer(
            this.bundleRows,
            this.explorerAttentionFilter === true
        );
    }

    get isAttentionFilterActive() {
        return this.explorerAttentionFilter === true;
    }

    get attentionFilterAllClass() {
        return this.explorerAttentionFilter
            ? 'lwc-explorer-filter-btn'
            : 'lwc-explorer-filter-btn lwc-explorer-filter-btn_active';
    }

    get attentionFilterNeedsClass() {
        return this.explorerAttentionFilter
            ? 'lwc-explorer-filter-btn lwc-explorer-filter-btn_active'
            : 'lwc-explorer-filter-btn';
    }

    get showAttentionFilterEmpty() {
        return (
            this.explorerAttentionFilter === true &&
            this.hasPreview &&
            this.explorerBundleRows.length === 0
        );
    }

    get attentionFileKeys() {
        return buildAttentionFileKeyOrder(this.bundleRows);
    }

    get canNavigateIssues() {
        return this.attentionFileKeys.length > 0;
    }

    get isIssueNavigationDisabled() {
        if (!this.canNavigateIssues) {
            return true;
        }
        if (this.attentionFileKeys.length === 1) {
            return this.attentionFileKeys[0] === this.selectedFileKey;
        }
        return this.attentionFileKeys.length < 2;
    }

    get showFileIssuePrevNextButtons() {
        return this.attentionFileKeys.length > 1;
    }

    get showToolbarSealButton() {
        return (
            !this.inspectionMode &&
            this.showWorkspaceGitActions &&
            this.workspacePrimaryActionKey !== 'seal'
        );
    }

    get showToolbarPublishButton() {
        return (
            !this.inspectionMode &&
            this.showWorkspaceGitActions &&
            this.workspacePrimaryActionKey !== 'publish'
        );
    }

    get showToolbarRecreateButton() {
        return this.workspacePrimaryActionKey !== 'recreate';
    }

    get showToolbarRetryPersistButton() {
        return (
            this.showPublishPersistenceRetry &&
            this.workspacePrimaryActionKey !== 'retry_persist'
        );
    }

    get workspacePrimaryActionKey() {
        if (this.inspectionMode === true) {
            if (
                isPublicationConfirmedReverted(this.livePublication) &&
                !this.isRecreateSessionDisabled
            ) {
                return 'recreate';
            }
            if (this.showPublishPersistenceRetry) {
                return 'retry_persist';
            }
            return 'none';
        }
        if (!this.hasPreview) {
            return 'preview';
        }
        if (this.canSeal) {
            return 'seal';
        }
        if (this.isSessionSealed && !this.isPublishDisabled) {
            return 'publish';
        }
        if (this.showPublishPersistenceRetry) {
            return 'retry_persist';
        }
        const resolveComplete =
            this.readiness?.readyToSeal === true &&
            this.summaryCounts.unresolved === 0 &&
            this.summaryCounts.approvals === 0;
        if (!resolveComplete && this.canNavigateIssues) {
            return 'next_issue';
        }
        if (
            isPublicationConfirmedReverted(this.livePublication) &&
            !this.isRecreateSessionDisabled
        ) {
            return 'recreate';
        }
        if (this.canNavigateIssues) {
            return 'next_issue';
        }
        return 'none';
    }

    get workspacePrimaryActionLabel() {
        switch (this.workspacePrimaryActionKey) {
            case 'preview':
                return 'Generate bundle preview';
            case 'next_issue':
                return 'Next issue';
            case 'seal':
                return 'Finalize merge';
            case 'publish':
                return 'Publish to source branch';
            case 'retry_persist':
                return 'Retry Salesforce persistence';
            case 'recreate':
                return 'Recreate session';
            default:
                return 'Review merge workspace';
        }
    }

    get isWorkspacePrimaryDisabled() {
        switch (this.workspacePrimaryActionKey) {
            case 'preview':
                return this.isPreviewDisabled;
            case 'next_issue':
                return this.isIssueNavigationDisabled;
            case 'seal':
                return this.isSealDisabled;
            case 'publish':
                return this.isPublishDisabled;
            case 'retry_persist':
                return this.isRetryPersistDisabled;
            case 'recreate':
                return this.isRecreateSessionDisabled;
            default:
                return true;
        }
    }

    get showWorkspaceGitActions() {
        return this.hasPreview || this.isSessionSealed;
    }

    get sessionMetaLine() {
        if (!this.hasSession) {
            return 'Session not created yet.';
        }
        const revision =
            this.sessionRevision != null ? `Revision ${this.sessionRevision}` : 'Revision —';
        const status = this.sessionStatus || 'UNKNOWN';
        return `${revision} · Status ${status} · Session ${this.lwcMergeSessionId}`;
    }

    get readinessLabel() {
        if (!this.readiness) {
            return 'Generate a preview to assess readiness.';
        }
        if (this.isSessionSealed) {
            return 'Merge finalized — use publication or recovery actions when eligible.';
        }
        return this.readiness.readyToSeal === true
            ? 'Ready to finalize (server confirmed).'
            : 'Additional decisions required before finalize.';
    }

    get isSessionSealed() {
        return isSessionSealed(this.sessionStatus, this.sealedManifest);
    }

    get publicationDisplay() {
        return this.livePublication || this.sessionPublicationPublic;
    }

    get sealedManifestLine() {
        if (!this.sealedManifest) {
            return '';
        }
        const { lwcManifestId, integrityDigest } = extractManifestIdentity(
            this.sealedManifest
        );
        return `Sealed manifest ${lwcManifestId || '—'} · digest ${integrityDigest || this.sealedIntegrityDigest || '—'}`;
    }

    get publicationConfirmLines() {
        const pub = this.publicationDisplay;
        const changed =
            pub?.changedPathCount ??
            (Array.isArray(pub?.changedPaths) ? pub.changedPaths.length : null) ??
            this.sealedManifest?.changedPathCount;
        return buildPublicationConfirmLines({
            sourceBranch: this.sourceBranch,
            destinationBranch: this.destinationBranch,
            sealedManifest: this.sealedManifest,
            bundleCount: this.bundleRows.length,
            fileCount: this.summaryCounts.files,
            changedPathCount: changed,
            integrityDigest: this.sealedIntegrityDigest
        });
    }

    get publicationConfirmSummaryLines() {
        return (this.publicationConfirmLines || []).filter(
            (line) => !line.startsWith('Sealed manifest')
        );
    }

    get publicationConfirmTechnicalLines() {
        return (this.publicationConfirmLines || []).filter((line) =>
            line.startsWith('Sealed manifest')
        );
    }

    get showConfirmDialogTechnicalDisclosure() {
        return (
            this.isPublishConfirmDialogActive === true &&
            this.publicationConfirmTechnicalLines.length > 0
        );
    }

    get revertConfirmLines() {
        return buildRevertConfirmLines({ sourceBranch: this.sourceBranch });
    }

    get publishEligibilityAssessment() {
        if (!this.livePublication) {
            return { eligible: false, reasons: ['missing_publication'] };
        }
        const envelope = buildLivePublicationAssessmentEnvelope(
            this.livePublication,
            this.lwcMergeSessionId
        );
        return assessLivePublishCompletionEligibility(
            envelope,
            this._liveCompletionAssessmentOptions(envelope)
        );
    }

    get publicationStatusLabel() {
        const pub = this.publicationDisplay;
        if (!pub) {
            return humanPublishStateLabel(PUBLISH_STATE.NOT_PUBLISHED);
        }
        if (isPublicationConfirmedReverted(pub)) {
            return humanPublishStateLabel(pub.publishState, { reverted: true });
        }
        return humanPublishStateLabel(pub.publishState, { reverted: false });
    }

    get verificationStatusLine() {
        const pub = this.livePublication || this.publicationDisplay;
        if (!pub) {
            return '';
        }
        const verified = currentPathsVerified(pub) ? 'verified' : 'not verified';
        const scope = pub.verificationScope || '—';
        const fresh =
            pub.freshRemoteVerification === false
                ? 'historical'
                : 'fresh remote';
        return `Path verification: ${verified} (${scope}, ${fresh})`;
    }

    get persistenceStatusLine() {
        const inspectionLine = buildInspectionPersistenceStatusLine({
            inspectionMode: this.inspectionMode,
            persistState: this.persistState,
            authoritativePersistenceKnown:
                this.inspectionAuthoritativePersistenceKnown === true
        });
        if (inspectionLine) {
            return inspectionLine;
        }
        if (this.persistState === 'success') {
            return 'Salesforce manifest persistence succeeded.';
        }
        if (this.persistState === 'failure') {
            return `Salesforce persistence failed${this.persistError ? `: ${this.persistError}` : '.'}`;
        }
        if (this.persistState === 'pending') {
            return 'Saving authoritative manifest to deployment plan…';
        }
        return 'Manifest not persisted to deployment plan yet.';
    }

    get showPublicationUncertainWarning() {
        return Boolean(this.publicationUncertainMessage);
    }

    get showPublishBlocked() {
        return Boolean(this.publishBlockedMessage);
    }

    get showMergeCompleted() {
        if (isPublicationConfirmedReverted(this.livePublication)) {
            return false;
        }
        return (
            this.gitWorkspacePublicationReady === true &&
            this.persistState === 'success'
        );
    }

    get showPublishedSuccessActions() {
        return this.showMergeCompleted && this.inspectionMode !== true;
    }

    get showRevertedReviewActions() {
        const revertSha =
            this.livePublication?.revertCommitSha ||
            this.publicationDisplay?.revertCommitSha ||
            null;
        return (
            isPublicationConfirmedReverted(this.livePublication) &&
            this.inspectionMode !== true &&
            isValidGitCommitSha40(revertSha)
        );
    }

    get showRecreateMergeSessionAfterRevert() {
        return (
            isPublicationConfirmedReverted(this.livePublication) &&
            !this.publicationUncertainMessage &&
            !this.isReverting &&
            !this.isPublishing &&
            !this._mutationInFlight &&
            !this.isCreatingSession &&
            this.blockGitMutations !== true
        );
    }

    get isRecreateMergeSessionFromCardDisabled() {
        return this.isCreatingSession || this._mutationInFlight;
    }

    get publishedSuccessCommitShort() {
        const sha = this.preparedSourceCommitSha || this.publicationDisplay?.publishedCommitSha;
        if (!sha) {
            return '—';
        }
        return String(sha).slice(0, 7);
    }

    get publishedSuccessPathCountLabel() {
        if (typeof this.publishedPathCount === 'number') {
            return String(this.publishedPathCount);
        }
        return '—';
    }

    get publicationSuccessSummary() {
        return buildPublicationSuccessSummary({
            sourceBranch: this.sourceBranchLabel,
            commitSha: this.preparedSourceCommitSha,
            fileCount:
                typeof this.publishedPathCount === 'number'
                    ? this.publishedPathCount
                    : this.publishedFileReviewFiles.length || null,
            target: 'PUBLISH'
        });
    }

    get revertedPublicationSuccessSummary() {
        const revertSha =
            this.livePublication?.revertCommitSha ||
            this.publicationDisplay?.revertCommitSha ||
            null;
        return buildPublicationSuccessSummary({
            sourceBranch: this.sourceBranchLabel,
            commitSha: revertSha,
            fileCount: this.publishedFileReviewFiles.length || null,
            target: 'REVERT'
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
        return (
            this.preparedSourceCommitSha ||
            this.publicationDisplay?.publishedCommitSha ||
            null
        );
    }

    get showMergeAiPublishedPanel() {
        return isMergeAiSummaryEligibleForLwcReview({
            publishedFileReviewActive: this.publishedFileReviewActive,
            publishedFileReviewTarget: this.publishedFileReviewTarget,
            publicationEligible: this.showPublishedSuccessActions,
            commitSha: this.mergeAiAuthoritativeCommitSha
        });
    }

    get _lwcProposedMergeOperationInFlight() {
        return (
            this.isSealing ||
            this.isPublishing ||
            this.isReverting ||
            this._mutationInFlight
        );
    }

    get lwcProposedMergeSealedSuccessfully() {
        return isLwcProposedMergeSealComplete({
            sessionSealed: this.isSessionSealed,
            hasPreview: this.hasPreview,
            mergeOperationInFlight: this._lwcProposedMergeOperationInFlight,
            publishActionEligible: this.publishActionEligible
        });
    }

    get showMergeAiProposedPanel() {
        return isMergeAiSummaryEligibleForLwcProposed({
            lwcMergeSessionId: this.lwcMergeSessionId,
            sessionReverted: isPublicationConfirmedReverted(this.livePublication),
            mergeCompleted: this.showMergeCompleted,
            mergeSealedSuccessfully: this.lwcProposedMergeSealedSuccessfully,
            mergeOperationInFlight: this._lwcProposedMergeOperationInFlight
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
        if (this.mergeAiScope === MERGE_AI_SCOPE.BUNDLE) {
            return 'Individual bundle';
        }
        if (this.mergeAiScope === MERGE_AI_SCOPE.FILE) {
            return 'Individual file';
        }
        return 'Overall merge';
    }

    get mergeAiSelectionUserLabel() {
        if (this.mergeAiScope === MERGE_AI_SCOPE.BUNDLE) {
            return this.mergeAiIndividualId || null;
        }
        if (this.mergeAiScope === MERGE_AI_SCOPE.FILE) {
            if (this.mergeAiFileRelativePath) {
                return this.mergeAiFileRelativePath;
            }
            return null;
        }
        return null;
    }

    get mergeAiContextUnitLabel() {
        if (this.mergeAiScope === MERGE_AI_SCOPE.FILE) {
            return 'files';
        }
        return 'LWC bundles';
    }

    get mergeAiDecoratedBundleRows() {
        return (this.bundleRows || []).map((bundle) => ({
            ...bundle,
            proposedMergeAiEligible: lwcBundleProposedMergeAiEligible({
                ...bundle,
                fileRows: (bundle.fileRows || []).map((file) => ({
                    ...file,
                    proposedMergeAiEligible: lwcFileProposedMergeAiEligible(file)
                }))
            }),
            fileRows: (bundle.fileRows || []).map((file) => ({
                ...file,
                proposedMergeAiEligible: lwcFileProposedMergeAiEligible(file)
            }))
        }));
    }

    get mergeAiScopeOptions() {
        return [
            { label: 'Overall merge', value: MERGE_AI_SCOPE.OVERALL },
            { label: 'Individual bundle', value: MERGE_AI_SCOPE.BUNDLE },
            { label: 'Individual file', value: MERGE_AI_SCOPE.FILE }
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
            if (this.mergeAiScope === MERGE_AI_SCOPE.FILE) {
                return buildLwcMergeAiIndividualOptions(
                    this.publishedFileReviewFiles,
                    this.bundleRows
                );
            }
            return buildLwcMergeAiIndividualOptions(
                this.publishedFileReviewFiles,
                this.bundleRows
            );
        }
        if (
            this.mergeAiScope === MERGE_AI_SCOPE.BUNDLE ||
            this.mergeAiScope === MERGE_AI_SCOPE.FILE
        ) {
            return buildLwcMergeAiProposedBundleOptions(
                this.mergeAiDecoratedBundleRows
            );
        }
        return [];
    }

    get mergeAiFileOptions() {
        if (this.mergeAiActiveTarget === MERGE_AI_TARGET.PUBLISH) {
            return buildLwcMergeAiPublishedFileOptions(
                this.publishedFileReviewFiles,
                this.mergeAiFileBundleId
            );
        }
        return buildLwcMergeAiProposedFileOptions(
            this.mergeAiDecoratedBundleRows,
            this.mergeAiFileBundleId
        );
    }

    get mergeAiShowIndividualSelector() {
        return this.mergeAiScope === MERGE_AI_SCOPE.BUNDLE;
    }

    get mergeAiShowFileSelectors() {
        return this.mergeAiScope === MERGE_AI_SCOPE.FILE;
    }

    get mergeAiIndividualSelectorLabel() {
        if (this.mergeAiScope === MERGE_AI_SCOPE.FILE) {
            return 'Bundle';
        }
        return 'Bundle';
    }

    get mergeAiFileSelectorLabel() {
        return 'File';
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
            this.mergeAiScope === MERGE_AI_SCOPE.BUNDLE &&
            !this.mergeAiIndividualId
        ) {
            return true;
        }
        if (
            this.mergeAiScope === MERGE_AI_SCOPE.FILE &&
            (!this.mergeAiFileBundleId || !this.mergeAiFileRelativePath)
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

    get showPublishPersistenceRetry() {
        const gitVerified =
            this.authoritativeGitWorkspaceStatus?.remoteVerificationSucceeded ===
            true;
        return (
            (this.publishEligibilityAssessment.eligible === true || gitVerified) &&
            this.persistState === 'failure' &&
            !this.isPublishing &&
            !this.isPersisting
        );
    }

    get canSeal() {
        return (
            this.readiness?.readyToSeal === true &&
            !this.isSessionSealed &&
            this.hasPreview &&
            !this.sessionExpired
        );
    }

    get isSealDisabled() {
        return (
            !this.canSeal ||
            this.isLifecycleBusy ||
            this._mutationInFlight
        );
    }

    get isPublishDisabled() {
        if (!this.isSessionSealed || this.sessionExpired) {
            return true;
        }
        if (this.blockGitMutations === true) {
            return true;
        }
        if (this.isLifecycleBusy || this._mutationInFlight) {
            return true;
        }
        if (this.showMergeCompleted) {
            return true;
        }
        if (this.publishEligibilityAssessment.eligible) {
            return true;
        }
        if (this.publicationUncertainMessage) {
            return true;
        }
        if (this.publishBlockedMessage) {
            return true;
        }
        const pub = this.publicationDisplay;
        if (
            pub &&
            (pub.publishState === PUBLISH_STATE.PUBLISHED ||
                pub.publishState === PUBLISH_STATE.NO_CHANGES) &&
            this.livePublication
        ) {
            return true;
        }
        return false;
    }

    get isRevertDisabled() {
        const pub = this.publicationDisplay;
        if (
            !this.isSessionSealed ||
            !isRevertEligible(pub) ||
            this.isLifecycleBusy ||
            this._mutationInFlight ||
            this.publicationUncertainMessage ||
            this.blockGitMutations === true
        ) {
            return true;
        }
        return false;
    }

    get isInspectionSessionBlocked() {
        return this.inspectionMode === true && this.sessionExpired === true;
    }

    get isRetryPersistDisabled() {
        return (
            !this.showPublishPersistenceRetry ||
            this.isPersisting ||
            this._persistInFlight
        );
    }

    get completionBlockerLine() {
        if (
            !shouldShowLivePublicationCompletionBlockers(
                this.inspectionMode,
                this.livePublication
            )
        ) {
            return '';
        }
        const assessment = this.publishEligibilityAssessment;
        if (this.livePublication && !assessment.eligible) {
            return publicationEligibilityReasonText(assessment.reasons);
        }
        return '';
    }

    get readinessBlockers() {
        return buildReadinessBlockers({
            readiness: this.readiness
        });
    }

    get hasReadinessBlockers() {
        return this.readinessBlockers.length > 0;
    }

    get summaryCounts() {
        let files = 0;
        let unresolved = 0;
        let approvals = 0;
        for (const bundle of this.bundleRows) {
            files += bundle.fileCount || 0;
            unresolved += bundle.unresolvedConflictCount || 0;
            approvals += bundle.pendingApprovalCount || 0;
        }
        return { files, unresolved, approvals };
    }

    get isWorkspaceBusy() {
        return (
            this.isCreatingSession ||
            this.isPreviewing ||
            this.isResolving ||
            this.isApproving
        );
    }

    get isLifecycleBusy() {
        return (
            this.isWorkspaceBusy ||
            this.isSealing ||
            this.isPublishing ||
            this.isReverting ||
            this.isPersisting
        );
    }

    get majorLoadingPresentation() {
        return buildMajorLoadingPresentation({
            isCreatingSession: this.isCreatingSession,
            isPreviewing: this.isPreviewing,
            hasPreview: this.hasPreview,
            isSealing: this.isSealing,
            isPublishing: this.isPublishing,
            isReverting: this.isReverting,
            isPersisting: this.isPersisting
        });
    }

    get showMajorLoadingOverlay() {
        return this.majorLoadingPresentation.active === true;
    }

    get majorLoadingMessage() {
        return this.majorLoadingPresentation.message;
    }

    get majorLoadingAssistiveLabel() {
        return this.majorLoadingMessage || 'Merge operation in progress';
    }

    get majorLoadingVisualClass() {
        const mode = this.majorLoadingPresentation.mode;
        const base = 'lwc-merge-anim';
        return mode === MAJOR_LOAD_MODE.REVERT
            ? `${base} lwc-merge-anim_revert`
            : `${base} lwc-merge-anim_merge`;
    }

    get localWorkspaceLoadingPresentation() {
        return buildLocalWorkspaceLoadingPresentation({
            isResolving: this.isResolving,
            isApproving: this.isApproving,
            selectedFileIsMethodMerge: this.selectedFile?.isMethodMerge === true
        });
    }

    get showLocalWorkspaceLoading() {
        return (
            this.localWorkspaceLoadingPresentation.active === true &&
            !this.showMajorLoadingOverlay
        );
    }

    get localWorkspaceLoadingMessage() {
        return this.localWorkspaceLoadingPresentation.message;
    }

    get fileContentLoadingMessage() {
        return buildFileContentLoadingMessage();
    }

    get isPreviewDisabled() {
        return (
            !this.hasSession ||
            this.isWorkspaceBusy ||
            this.sessionExpired ||
            !this.hasEligibleBundles
        );
    }

    get isMutationDisabled() {
        return (
            !this.hasPreview ||
            this.isLifecycleBusy ||
            this.sessionExpired ||
            this.isSessionSealed ||
            this.inspectionMode === true
        );
    }

    get isRecreateSessionDisabled() {
        return (
            this.isCreatingSession ||
            !this.hasEligibleBundles ||
            this.isLifecycleBusy ||
            this._mutationInFlight ||
            this.inspectionMode === true
        );
    }

    get selectedFile() {
        if (!this.selectedFileKey) {
            return null;
        }
        for (const bundle of this.bundleRows) {
            const match = (bundle.fileRows || []).find(
                (row) => row.key === this.selectedFileKey
            );
            if (match) {
                return {
                    ...match,
                    contentRefSummary: formatContentRefSummary(match.contentRefs)
                };
            }
        }
        return null;
    }

    get supportsMethodMergeTab() {
        const file = this.selectedFile;
        return Boolean(
            file &&
                (file.isMethodMerge ||
                    file.methodMergePreview?.declarations?.length)
        );
    }

    get showCodeWorkspaceTabs() {
        return Boolean(this.selectedFile);
    }

    get isMethodMergeViewActive() {
        return this.selectedFileViewMode === FILE_VIEW_METHOD_MERGE;
    }

    get isCompareTabActive() {
        return this.selectedFileViewMode === FILE_VIEW_COMPARE;
    }

    get isMergedTabActive() {
        return this.selectedFileViewMode === FILE_VIEW_MERGED;
    }

    get codeWorkspaceTabs() {
        if (!this.selectedFile) {
            return [];
        }
        const tabs = [];
        if (this.supportsMethodMergeTab) {
            tabs.push({
                id: 'method',
                viewMode: FILE_VIEW_METHOD_MERGE,
                label: 'Method merge',
                active: this.isMethodMergeViewActive,
                className: this.isMethodMergeViewActive
                    ? 'lwc-file-view-tab lwc-file-view-tab_active'
                    : 'lwc-file-view-tab'
            });
        }
        tabs.push({
            id: 'compare',
            viewMode: FILE_VIEW_COMPARE,
            label: 'Compare',
            active: this.isCompareTabActive,
            className: this.isCompareTabActive
                ? 'lwc-file-view-tab lwc-file-view-tab_active'
                : 'lwc-file-view-tab'
        });
        tabs.push({
            id: 'merged',
            viewMode: FILE_VIEW_MERGED,
            label: 'Merged result',
            active: this.isMergedTabActive,
            className: this.isMergedTabActive
                ? 'lwc-file-view-tab lwc-file-view-tab_active'
                : 'lwc-file-view-tab'
        });
        return tabs;
    }

    get showMethodWorkspacePanel() {
        return Boolean(
            this.selectedFile &&
                this.isMethodMergeViewActive &&
                this.supportsMethodMergeTab
        );
    }

    get showCompareWorkspacePanel() {
        return Boolean(this.selectedFile && this.isCompareTabActive);
    }

    get showMergedWorkspacePanel() {
        return Boolean(this.selectedFile && this.isMergedTabActive);
    }

    get compareSourceBranchLabel() {
        return this.sourceBranch || 'Source branch';
    }

    get compareDestinationBranchLabel() {
        return this.destinationBranch || 'Destination branch';
    }

    get selectedFileAllowsWholeFileFallback() {
        return fileAllowsWholeFileFallback(this.selectedFile);
    }

    get showLegacyConflictPreviewText() {
        return (
            this.selectedFile?.previewText &&
            !this.fileContentPresentation &&
            !this.isLoadingFileContent
        );
    }

    get sourceDestDiffRows() {
        return this.fileContentPresentation?.sourceDestDiff?.rows || [];
    }

    get sourceDestDiffFallback() {
        return this.fileContentPresentation?.sourceDestDiff?.fallback === true;
    }

    get mergedResultIsFinalized() {
        const presentation = this.fileContentPresentation;
        if (this.supportsMethodMergeTab) {
            if (this.methodMergeSummary?.fullyResolved !== true) {
                return false;
            }
            return (
                presentation?.proposedAvailable === true ||
                Boolean(this.methodMergeSummary?.composedContent)
            );
        }
        return presentation?.proposedAvailable === true;
    }

    get mergedResultBannerLine() {
        if (this.mergedResultIsFinalized) {
            return 'Authoritative merged result (read-only).';
        }
        return 'Merged result is not finalized until remaining conflicts are resolved.';
    }

    get methodMergeSummary() {
        return buildMethodMergeSummary(this.selectedFile?.methodMergePreview);
    }

    get declarationRows() {
        const bundle = this._findBundleForSelectedFile();
        const file = this.selectedFile;
        if (!bundle || !file?.methodMergePreview) {
            return [];
        }
        return buildDeclarationPresentationRows(
            file.methodMergePreview,
            bundle,
            file.relativePath,
            this.selectedDeclarationId
        );
    }

    get selectedDeclaration() {
        const row = this.declarationRows.find(
            (item) => item.declarationId === this.selectedDeclarationId
        );
        return buildSelectedDeclarationDetail(row);
    }

    get hasDeclarationRows() {
        return this.declarationRows.length > 0;
    }

    get declarationGroupSections() {
        return buildDeclarationGroupSections(this.declarationRows).map(
            (section) => ({
                ...section,
                showRows: this._declarationSectionExpanded(section.id),
                sectionToggleLabel: this._declarationSectionExpanded(section.id)
                    ? 'Collapse'
                    : 'Expand'
            })
        );
    }

    _declarationSectionExpanded(sectionId) {
        if (sectionId === 'auto_resolved') {
            return this.autoResolvedDeclarationsExpanded;
        }
        if (sectionId === 'other_resolved') {
            return this.otherResolvedDeclarationsExpanded;
        }
        return true;
    }

    get attentionDeclarationIds() {
        return buildAttentionDeclarationIds(this.declarationRows);
    }

    get declarationIssuePositionLabel() {
        const ids = this.attentionDeclarationIds;
        if (!ids.length) {
            return '';
        }
        const index = ids.indexOf(this.selectedDeclarationId);
        const position = index >= 0 ? index + 1 : 1;
        return `Conflict ${position} of ${ids.length}`;
    }

    get showDeclarationIssueNavigation() {
        return (
            this.showMethodWorkspacePanel && this.attentionDeclarationIds.length > 0
        );
    }

    get showDeclarationIssuePrevNextButtons() {
        return this.attentionDeclarationIds.length > 1;
    }

    get isDeclarationIssueNavigationDisabled() {
        if (!this.attentionDeclarationIds.length) {
            return true;
        }
        if (this.attentionDeclarationIds.length === 1) {
            return (
                this.attentionDeclarationIds[0] === this.selectedDeclarationId
            );
        }
        return false;
    }

    get showReviewMergedResultAffordance() {
        return (
            this.showMethodWorkspacePanel &&
            this.attentionDeclarationIds.length === 0 &&
            this.methodMergeSummary?.fullyResolved === true
        );
    }

    get composedJavascriptPreviewText() {
        if (this.fileContentPresentation?.proposedAvailable) {
            return this.fileContentPresentation.proposedText;
        }
        return this.methodMergeSummary?.composedContent || '';
    }

    get wholeFileConfirmLine() {
        if (!this.wholeFileConfirmVisible) {
            return '';
        }
        return 'Accepting the entire file will discard existing declaration-level choices for this file.';
    }

    get parseFailureRows() {
        return this.methodMergeSummary?.parseFailures || [];
    }

    get hasParseFailures() {
        return this.parseFailureRows.length > 0;
    }

    get orderingConflictRows() {
        return this.methodMergeSummary?.orderingConflicts || [];
    }

    get hasOrderingConflicts() {
        return this.orderingConflictRows.length > 0;
    }

    get structuralVerificationLine() {
        const verification = this.methodMergeSummary?.structuralVerification;
        if (!verification) {
            return '';
        }
        const verified =
            verification.verified === true ? 'verified' : 'not verified';
        const reason = verification.reason ? ` — ${verification.reason}` : '';
        return `Structural verification: ${verified}${reason}`;
    }

    get fullyResolvedLine() {
        if (!this.methodMergeSummary) {
            return '';
        }
        return this.methodMergeSummary.fullyResolved === true ? 'true' : 'false';
    }

    handleToggleTechnicalDetails() {
        this.technicalDetailsExpanded = !this.technicalDetailsExpanded;
    }

    handleToggleAutoAdvance() {
        this.autoAdvanceToNextIssue = !this.autoAdvanceToNextIssue;
    }

    handleToggleConfirmDialogTechnical() {
        this.confirmDialogTechnicalExpanded =
            !this.confirmDialogTechnicalExpanded;
    }

    handleConfirmDialogKeydown(event) {
        if (event.key !== 'Escape') {
            return;
        }
        event.stopPropagation();
        if (this.publishConfirmVisible) {
            this.handleCancelPublishConfirm();
        } else if (this.revertConfirmVisible) {
            this.handleCancelRevertConfirm();
        }
    }

    _restoreConfirmDialogFocus() {
        const target = this._confirmDialogReturnTarget;
        this._confirmDialogReturnTarget = null;
        if (target && typeof target.focus === 'function') {
            try {
                target.focus();
            } catch (_error) {
                /* focus restoration is best-effort in LWC */
            }
        }
    }

    _markExplicitNavigationIntent() {
        this._guidedNavigationSeq += 1;
    }

    _maybeRunGuidedNavigationAfterResolution(context) {
        if (
            context?.success !== true ||
            context.token !== this._contextToken ||
            context.guidedSeq !== this._guidedNavigationSeq ||
            this.autoAdvanceToNextIssue !== true ||
            this.inspectionMode === true ||
            this._mutationInFlight === true
        ) {
            return;
        }

        let target = { type: 'none' };
        if (context.kind === 'declaration') {
            target = computeGuidedTargetAfterDeclarationResolution({
                bundleRows: this.bundleRows,
                currentFileKey: this.selectedFileKey,
                declarationRows: this.declarationRows,
                resolvedDeclarationId: context.resolvedDeclarationId
            });
        } else if (context.kind === 'file') {
            target = computeGuidedTargetAfterFileResolution({
                bundleRows: this.bundleRows,
                resolvedFileKey: context.resolvedFileKey
            });
        } else if (context.kind === 'approval') {
            target = computeGuidedTargetAfterApproval({
                bundleRows: this.bundleRows,
                currentFileKey: this.selectedFileKey,
                declarationRows: this.declarationRows
            });
        }

        this._applyGuidedNavigationTarget(target);
    }

    _applyGuidedNavigationTarget(target) {
        if (!target || target.type === 'none' || target.type === 'complete') {
            return;
        }
        if (target.type === 'declaration') {
            if (target.fileKey && target.fileKey !== this.selectedFileKey) {
                this._selectFileByKey(target.fileKey, { guided: true });
            }
            if (this.supportsMethodMergeTab) {
                this.selectedFileViewMode = FILE_VIEW_METHOD_MERGE;
            }
            this.selectedDeclarationId = target.declarationId;
            return;
        }
        if (target.type === 'stay_on_file') {
            if (target.openMethodMerge === true && this.supportsMethodMergeTab) {
                this.selectedFileViewMode = FILE_VIEW_METHOD_MERGE;
            } else {
                this.selectedFileViewMode = FILE_VIEW_COMPARE;
            }
            this._ensureDefaultDeclarationSelection();
            return;
        }
        if (target.type === 'file' && target.fileKey) {
            this._selectFileByKey(target.fileKey, { guided: true });
        }
    }

    handleSecondaryMenuSelect(event) {
        switch (event.detail.value) {
            case 'refresh':
                this.handleRefreshSession();
                break;
            case 'recreate':
                this.handleRecreateSession();
                break;
            case 'seal':
                this.handleSealSession();
                break;
            case 'publish':
                this.handleOpenPublishConfirm();
                break;
            case 'technical':
                this.handleToggleTechnicalDetails();
                break;
            default:
                break;
        }
    }

    handleAttentionFilterAll() {
        this.explorerAttentionFilter = false;
    }

    handleAttentionFilterNeeds() {
        this.explorerAttentionFilter = true;
    }

    handleWorkspacePrimaryAction() {
        switch (this.workspacePrimaryActionKey) {
            case 'preview':
                this.handleGeneratePreview();
                break;
            case 'next_issue':
                this.handleNextIssue();
                break;
            case 'seal':
                this.handleSealSession();
                break;
            case 'publish':
                this.handleOpenPublishConfirm();
                break;
            case 'retry_persist':
                this.handleRetryPersistence();
                break;
            case 'recreate':
                this.handleRecreateSession();
                break;
            default:
                break;
        }
    }

    handleNextIssue() {
        const keys = this.attentionFileKeys;
        if (!keys.length) {
            return;
        }
        if (keys.length === 1) {
            this._selectFileByKey(keys[0]);
            return;
        }
        const currentIndex = keys.indexOf(this.selectedFileKey);
        const nextIndex =
            currentIndex < 0 || currentIndex >= keys.length - 1
                ? 0
                : currentIndex + 1;
        this._selectFileByKey(keys[nextIndex]);
    }

    handlePreviousIssue() {
        const keys = this.attentionFileKeys;
        if (!keys.length || keys.length < 2) {
            return;
        }
        const currentIndex = keys.indexOf(this.selectedFileKey);
        const prevIndex =
            currentIndex <= 0 ? keys.length - 1 : currentIndex - 1;
        this._selectFileByKey(keys[prevIndex]);
    }

    handleNextDeclarationIssue() {
        this._markExplicitNavigationIntent();
        const ids = this.attentionDeclarationIds;
        if (!ids.length) {
            return;
        }
        if (ids.length === 1) {
            this.selectedDeclarationId = ids[0];
            return;
        }
        const currentIndex = ids.indexOf(this.selectedDeclarationId);
        const nextIndex =
            currentIndex < 0 || currentIndex >= ids.length - 1
                ? 0
                : currentIndex + 1;
        this.selectedDeclarationId = ids[nextIndex];
    }

    handlePreviousDeclarationIssue() {
        this._markExplicitNavigationIntent();
        const ids = this.attentionDeclarationIds;
        if (!ids.length || ids.length < 2) {
            return;
        }
        const currentIndex = ids.indexOf(this.selectedDeclarationId);
        const prevIndex =
            currentIndex <= 0 ? ids.length - 1 : currentIndex - 1;
        this.selectedDeclarationId = ids[prevIndex];
    }

    handleCodeWorkspaceTabSelect(event) {
        const mode = event.currentTarget.dataset.viewMode;
        if (!mode || !this.selectedFile) {
            return;
        }
        if (
            mode === FILE_VIEW_METHOD_MERGE &&
            !this.supportsMethodMergeTab
        ) {
            return;
        }
        this.selectedFileViewMode = mode;
    }

    handleSelectFullFileView() {
        this.selectedFileViewMode = FILE_VIEW_COMPARE;
    }

    handleReviewMergedResultTab() {
        this.selectedFileViewMode = FILE_VIEW_MERGED;
    }

    handleToggleCompareBase() {
        this.compareBaseExpanded = !this.compareBaseExpanded;
    }

    handleToggleCompareFullSides() {
        this.compareFullSidesExpanded = !this.compareFullSidesExpanded;
    }

    handleToggleDeclarationBase() {
        this.declarationBaseExpanded = !this.declarationBaseExpanded;
    }

    handleToggleDeclarationSection(event) {
        const sectionId = event.currentTarget.dataset.sectionId;
        if (sectionId === 'auto_resolved') {
            this.autoResolvedDeclarationsExpanded =
                !this.autoResolvedDeclarationsExpanded;
        } else if (sectionId === 'other_resolved') {
            this.otherResolvedDeclarationsExpanded =
                !this.otherResolvedDeclarationsExpanded;
        }
    }

    _selectFileByKey(fileKey, options = {}) {
        if (!fileKey) {
            return;
        }
        if (options.guided !== true) {
            this._markExplicitNavigationIntent();
        }
        this.selectedFileKey = fileKey;
        this.selectedDeclarationId = null;
        this.wholeFileConfirmVisible = false;
        this._lastContentLoadedFileKey = null;
        this.compareBaseExpanded = false;
        this.compareFullSidesExpanded = false;
        this.autoResolvedDeclarationsExpanded = false;
        this.otherResolvedDeclarationsExpanded = false;
        this.declarationBaseExpanded = false;
        this._normalizeFileViewModeForSelectedFile();
        this._ensureDefaultDeclarationSelection();
        this._rebuildBundleRows();
        void this._loadSelectedFileContent();
    }

    _normalizeFileViewModeForSelectedFile() {
        const file = this.selectedFile;
        if (!file) {
            this.selectedFileViewMode = FILE_VIEW_COMPARE;
            return;
        }
        const allowed = this.supportsMethodMergeTab
            ? new Set([
                  FILE_VIEW_COMPARE,
                  FILE_VIEW_METHOD_MERGE,
                  FILE_VIEW_MERGED
              ])
            : new Set([FILE_VIEW_COMPARE, FILE_VIEW_MERGED]);
        if (!allowed.has(this.selectedFileViewMode)) {
            this.selectedFileViewMode =
                this.supportsMethodMergeTab && file.isMethodMerge
                    ? FILE_VIEW_METHOD_MERGE
                    : FILE_VIEW_COMPARE;
        }
    }

    handleRecreateMergeSessionFromCard() {
        if (!this.showRecreateMergeSessionAfterRevert) {
            return;
        }
        this.handleRecreateSession();
    }

    handleRecreateSession() {
        if (this.isCreatingSession) {
            return;
        }
        this._activeWorkspaceHydrated = false;
        this._activeWorkspaceRecoverySeq += 1;
        this.lwcMergeSessionId = null;
        this._sessionBundles = [];
        this.bundleRows = [];
        this.sessionRevision = null;
        this.previewIdentity = null;
        this.readiness = null;
        this.sessionExpired = false;
        this.sessionError = null;
        this._resetPublicationLifecycleState();
        void this._ensureSession({ force: true });
    }

    handleSealSession() {
        void this._sealSession();
    }

    handleOpenPublishConfirm(event) {
        this._confirmDialogReturnTarget = event?.currentTarget || null;
        this.publishConfirmVisible = true;
        this.revertConfirmVisible = false;
        this.confirmDialogTechnicalExpanded = false;
    }

    handleCancelPublishConfirm() {
        this.publishConfirmVisible = false;
        this._restoreConfirmDialogFocus();
    }

    handleConfirmPublish() {
        this.publishConfirmVisible = false;
        void this._publishSession();
    }

    handleOpenRevertConfirm(event) {
        this._confirmDialogReturnTarget = event?.currentTarget || null;
        this.revertConfirmVisible = true;
        this.publishConfirmVisible = false;
        this.confirmDialogTechnicalExpanded = false;
    }

    handleCancelRevertConfirm() {
        this.revertConfirmVisible = false;
        this._restoreConfirmDialogFocus();
    }

    handleConfirmRevert() {
        this.revertConfirmVisible = false;
        void this._revertPublication();
    }

    handleRetryPersistence() {
        void this._retryPersistenceAndFinalizePublication();
    }

    async _retryPersistenceAndFinalizePublication() {
        const token = this._contextToken;
        const contextKey = this._completionContextKey;
        await this._persistManifestToSalesforce({ token, contextKey });
        if (token !== this._contextToken || this.persistState !== 'success') {
            return;
        }
        await this._finalizePublicationWorkspaceAfterPersist({
            token,
            contextKey,
            publishOpSeq: this._pendingGitMutationOpSeq,
            authoritativePayload: {
                success: true,
                publication: this.livePublication,
                gitWorkspaceStatus: this.authoritativeGitWorkspaceStatus
            }
        });
    }

    handleGeneratePreview() {
        void this._runPreview();
    }

    handleRefreshSession() {
        void this._refreshSessionRead();
    }

    handleBundleToggle(event) {
        const bundleKey = event.currentTarget.dataset.bundleKey;
        this._sessionBundles = (this._sessionBundles || []).map((bundle) =>
            bundle.bundleIdentity === bundleKey
                ? { ...bundle, _uiExpanded: !bundle._uiExpanded }
                : bundle
        );
        this._rebuildBundleRows();
    }

    handleFileSelect(event) {
        this._selectFileByKey(event.currentTarget.dataset.fileKey);
    }

    handleSelectMethodMergeView() {
        if (this.showFileViewTabs) {
            this.selectedFileViewMode = FILE_VIEW_METHOD_MERGE;
        }
    }

    handleWholeFileAcceptSource() {
        this._beginWholeFileResolve(STRATEGY_ACCEPT_SOURCE);
    }

    handleWholeFileAcceptDestination() {
        this._beginWholeFileResolve(STRATEGY_ACCEPT_DESTINATION);
    }

    handleConfirmWholeFileResolve() {
        const strategy = this.wholeFileConfirmStrategy;
        this.wholeFileConfirmVisible = false;
        this.wholeFileConfirmStrategy = null;
        if (!strategy || !this.selectedFileKey) {
            return;
        }
        void this._resolveFile(this.selectedFileKey, strategy, {
            wholeFileFallback: true
        });
    }

    handleCancelWholeFileResolve() {
        this.wholeFileConfirmVisible = false;
        this.wholeFileConfirmStrategy = null;
    }

    handleDeclarationSelect(event) {
        this._markExplicitNavigationIntent();
        this.selectedDeclarationId = event.currentTarget.dataset.declarationId;
    }

    handleDeclarationAcceptSource(event) {
        void this._resolveDeclaration(
            event.currentTarget.dataset.declarationId,
            STRATEGY_ACCEPT_SOURCE
        );
    }

    handleDeclarationAcceptDestination(event) {
        void this._resolveDeclaration(
            event.currentTarget.dataset.declarationId,
            STRATEGY_ACCEPT_DESTINATION
        );
    }

    handleDeclarationDeletionApprove(event) {
        const declarationId = event.currentTarget.dataset.declarationId;
        const file = this.selectedFile;
        if (!file) {
            return;
        }
        void this._submitApprovals({
            scopeApprovals: [],
            deletionApprovals: [
                {
                    bundleIdentity: file.bundleIdentity,
                    relativePath: file.relativePath,
                    declarationId,
                    kind: 'DECLARATION_DELETION'
                }
            ]
        });
    }

    handleAcceptSource(event) {
        void this._resolveFile(event.currentTarget.dataset.fileKey, STRATEGY_ACCEPT_SOURCE);
    }

    handleAcceptDestination(event) {
        void this._resolveFile(
            event.currentTarget.dataset.fileKey,
            STRATEGY_ACCEPT_DESTINATION
        );
    }

    handleScopeApprove(event) {
        const bundleIdentity = event.currentTarget.dataset.bundleIdentity;
        const relativePath = event.currentTarget.dataset.relativePath;
        void this._submitApprovals({
            scopeApprovals: [{ bundleIdentity, relativePath }],
            deletionApprovals: []
        });
    }

    handleFileDeletionApprove(event) {
        const bundleIdentity = event.currentTarget.dataset.bundleIdentity;
        const relativePath = event.currentTarget.dataset.relativePath;
        void this._submitApprovals({
            scopeApprovals: [],
            deletionApprovals: [
                {
                    bundleIdentity,
                    relativePath,
                    kind: DELETION_KIND.FILE_DELETION
                }
            ]
        });
    }

    handleBundleRemovalApprove(event) {
        const bundleIdentity = event.currentTarget.dataset.bundleIdentity;
        void this._submitApprovals({
            scopeApprovals: [],
            deletionApprovals: [
                {
                    bundleIdentity,
                    kind: DELETION_KIND.BUNDLE_REMOVAL
                }
            ]
        });
    }

    _scheduleActiveWorkspaceResumeIfNeeded() {
        if (
            this.inspectionMode === true ||
            this.suppressAutoSessionCreate === true ||
            !this.isConnected
        ) {
            return;
        }
        const resumeId = String(this.resumeSessionId || '').trim();
        if (
            resumeId &&
            !this.lwcMergeSessionId &&
            !this._activeWorkspaceHydrated &&
            !this._sessionInitPromise
        ) {
            void this._ensureSession();
        }
    }

    async _loadActiveMergeWorkspace(sessionId) {
        const normalized = String(sessionId || '').trim();
        if (
            !normalized ||
            !this.comparisonId ||
            !this.deploymentPlanId ||
            !this.hasEligibleBundles
        ) {
            return;
        }
        if (
            this.lwcMergeSessionId === normalized &&
            this._activeWorkspaceHydrated
        ) {
            return;
        }

        const recoverySeq = (this._activeWorkspaceRecoverySeq += 1);
        const token = this._contextToken;
        const bootstrapSeq = this._beginSessionBootstrap();
        this.isCreatingSession = true;
        this.sessionError = null;

        try {
            const raw = await getLwcMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: normalized
            });
            if (
                recoverySeq !== this._activeWorkspaceRecoverySeq ||
                token !== this._contextToken
            ) {
                return;
            }

            const payload = parseControllerJson(raw);
            const parsed = parseActiveLwcWorkspaceReadResponse(payload);
            if (!parsed.ok) {
                this.sessionError = humanizeActiveLwcWorkspaceError(parsed);
                if (
                    parsed.errorCode &&
                    SESSION_EXPIRED_CODES.has(parsed.errorCode)
                ) {
                    this.sessionExpired = true;
                }
                return;
            }

            const correlationError = validateLwcWorkspaceCorrelation(
                parsed.session,
                { lwcMergeSessionId: normalized }
            );
            if (correlationError) {
                this.sessionError = humanizeActiveLwcWorkspaceError({
                    ok: false,
                    errorCode: correlationError
                });
                return;
            }

            this.lwcMergeSessionId = normalized;
            if (
                !this._applySessionPayload(
                    parsed.session,
                    'Unable to restore LWC merge workspace.'
                )
            ) {
                this.lwcMergeSessionId = null;
                return;
            }

            this.sessionExpired = false;
            this._activeWorkspaceHydrated = true;
            this._announce('Restored in-progress LWC merge workspace.');
            this._dispatchWorkspaceEvidenceSnapshot();
        } catch (error) {
            if (
                recoverySeq === this._activeWorkspaceRecoverySeq &&
                token === this._contextToken
            ) {
                this.sessionError = extractUserMessage(
                    error?.body,
                    'Unable to restore LWC merge workspace.'
                );
            }
        } finally {
            this._endSessionBootstrap(bootstrapSeq);
            if (recoverySeq === this._activeWorkspaceRecoverySeq) {
                this._sessionInitPromise = null;
            }
        }
    }

    async _ensureSession(options = {}) {
        if (!this.comparisonId || !this.deploymentPlanId) {
            return;
        }
        if (!this.hasEligibleBundles) {
            return;
        }
        if (this.lwcMergeSessionId && !options.force) {
            return;
        }
        if (this._sessionInitPromise && !options.force) {
            return this._sessionInitPromise;
        }
        if (this._activeGitOperationSeq != null && !options.force) {
            return;
        }

        const resumeId = String(this.resumeSessionId || '').trim();
        if (resumeId && !options.force) {
            this._sessionInitPromise = this._loadActiveMergeWorkspace(resumeId);
            return this._sessionInitPromise;
        }

        const token = this._contextToken;
        const bootstrapSeq = this._beginSessionBootstrap();
        const initRecoverySeq = this._activeWorkspaceRecoverySeq;
        this.isCreatingSession = true;
        this.sessionError = null;

        this._sessionInitPromise = (async () => {
            try {
                const bundlesJson = JSON.stringify(this._eligibleBundles);
                const raw = await createLwcMergeSession({
                    comparisonId: this.comparisonId,
                    deploymentPlanId: this.deploymentPlanId,
                    eligibleBundlesJson: bundlesJson
                });
                if (token !== this._contextToken) {
                    return;
                }
                if (initRecoverySeq !== this._activeWorkspaceRecoverySeq) {
                    return;
                }

                const payload = parseControllerJson(raw);
                if (payload.success === false) {
                    this._handleSessionFailure(payload, 'Unable to create LWC merge session.');
                    return;
                }

                const sessionId =
                    payload.lwcMergeSessionId || payload.sessionId || null;
                if (!sessionId) {
                    this.sessionError =
                        'Session creation did not return an LWC merge session id.';
                    return;
                }

                const activeResumeId = String(this.resumeSessionId || '').trim();
                if (activeResumeId && activeResumeId !== sessionId) {
                    return;
                }

                this.lwcMergeSessionId = sessionId;
                this.sessionRevision = payload.revision ?? this.sessionRevision;
                this.sessionStatus = payload.status;
                this.sessionExpired = false;
                this._announce('LWC merge session created.');
                this._dispatchWorkspaceEvidenceSnapshot();
            } catch (error) {
                if (token === this._contextToken) {
                    this.sessionError = extractUserMessage(
                        error?.body,
                        'Unable to create LWC merge session.'
                    );
                }
            } finally {
                this._endSessionBootstrap(bootstrapSeq);
                this._sessionInitPromise = null;
            }
        })();

        return this._sessionInitPromise;
    }

    async _runPreview() {
        if (this._mutationInFlight || !this.hasSession) {
            return;
        }

        const token = this._contextToken;
        const surfaceReadSeq = this._beginSessionSurfaceRead();
        this._mutationInFlight = true;
        this.isPreviewing = true;
        this.sessionError = null;

        try {
            const raw = await previewLwcMerge({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: this.lwcMergeSessionId,
                requestJson: '{}'
            });
            if (token !== this._contextToken) {
                return;
            }

            const payload = parseControllerJson(raw);
            if (!this._applySessionPayload(payload, 'Unable to generate preview.')) {
                return;
            }
            this._announce('Bundle preview loaded from server.');
        } catch (error) {
            if (token === this._contextToken) {
                this.sessionError = extractUserMessage(
                    error?.body,
                    'Unable to generate preview.'
                );
            }
        } finally {
            this._endSessionSurfaceRead(surfaceReadSeq);
            if (token === this._contextToken) {
                this._mutationInFlight = false;
                this._ensureSelectedFileContentLoaded();
            }
        }
    }

    _beginSessionSurfaceRead() {
        this._sessionSurfaceReadSeq += 1;
        return this._sessionSurfaceReadSeq;
    }

    _endSessionSurfaceRead(surfaceReadSeq) {
        if (surfaceReadSeq === this._sessionSurfaceReadSeq) {
            this.isPreviewing = false;
        }
    }

    async _refreshSessionRead() {
        if (!this.hasSession || this._mutationInFlight) {
            return;
        }

        const token = this._contextToken;
        const surfaceReadSeq = this._beginSessionSurfaceRead();
        this.isPreviewing = true;
        try {
            const raw = await getLwcMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: this.lwcMergeSessionId
            });
            if (token !== this._contextToken) {
                return;
            }
            const payload = parseControllerJson(raw);
            this._applySessionPayload(payload, 'Unable to refresh session state.');
        } catch (error) {
            if (token === this._contextToken) {
                this.sessionError = extractUserMessage(
                    error?.body,
                    'Unable to refresh session state.'
                );
            }
        } finally {
            this._endSessionSurfaceRead(surfaceReadSeq);
        }
    }

    async _resolveDeclaration(declarationId, strategy) {
        if (this._mutationInFlight || !declarationId) {
            return;
        }
        const file = this.selectedFile;
        if (!file || this.sessionRevision == null) {
            return;
        }

        const token = this._contextToken;
        const guidedSeq = this._guidedNavigationSeq;
        let resolutionSucceeded = false;
        this._mutationInFlight = true;
        this.isResolving = true;

        const requestJson = JSON.stringify({
            expectedRevision: this.sessionRevision,
            fileChoices: [],
            declarationChoices: [
                {
                    bundleIdentity: file.bundleIdentity,
                    relativePath: file.relativePath,
                    declarationId,
                    strategy
                }
            ]
        });

        try {
            const raw = await resolveLwcMerge({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: this.lwcMergeSessionId,
                requestJson
            });
            if (token !== this._contextToken) {
                return;
            }

            const payload = parseControllerJson(raw);
            if (payload.success === false) {
                this._handleMutationFailure(payload);
                return;
            }

            if (!this._applySessionPayload(payload, 'Unable to apply declaration resolution.')) {
                return;
            }

            resolutionSucceeded = true;
            this._ensureDefaultDeclarationSelection(declarationId);
            await this._refreshSelectedFileContent();
            this._announce('Server recorded declaration resolution.');
        } catch (error) {
            if (token === this._contextToken) {
                this._handleMutationFailure(error?.body || error);
            }
        } finally {
            if (token === this._contextToken) {
                this.isResolving = false;
                this._mutationInFlight = false;
            }
        }

        if (resolutionSucceeded) {
            this._maybeRunGuidedNavigationAfterResolution({
                success: true,
                token,
                guidedSeq,
                kind: 'declaration',
                resolvedDeclarationId: declarationId
            });
        }
    }

    async _resolveFile(fileKey, strategy, options = {}) {
        if (this._mutationInFlight || !fileKey) {
            return;
        }

        const file = this._findFileRow(fileKey);
        const wholeFileFallback = options.wholeFileFallback === true;
        const allowed =
            file &&
            (file.allowsResolve ||
                (wholeFileFallback && fileAllowsWholeFileFallback(file)));
        if (!allowed) {
            return;
        }
        if (this.sessionRevision == null) {
            this._toast('Revision required', 'Refresh the session before resolving.', 'error');
            return;
        }

        const token = this._contextToken;
        const guidedSeq = this._guidedNavigationSeq;
        let resolutionSucceeded = false;
        this._mutationInFlight = true;
        this.isResolving = true;

        const requestJson = JSON.stringify({
            expectedRevision: this.sessionRevision,
            fileChoices: [
                {
                    bundleIdentity: file.bundleIdentity,
                    relativePath: file.relativePath,
                    strategy
                }
            ],
            declarationChoices: []
        });

        try {
            const raw = await resolveLwcMerge({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: this.lwcMergeSessionId,
                requestJson
            });
            if (token !== this._contextToken) {
                return;
            }

            const payload = parseControllerJson(raw);
            if (payload.success === false) {
                this._handleMutationFailure(payload);
                return;
            }

            if (!this._applySessionPayload(payload, 'Unable to apply resolution.')) {
                return;
            }
            resolutionSucceeded = true;
            this.selectedFileViewMode = FILE_VIEW_COMPARE;
            await this._refreshSelectedFileContent();
            this._announce(`Server accepted ${strategy.replace('ACCEPT_', '').toLowerCase()} resolution.`);
        } catch (error) {
            if (token === this._contextToken) {
                this._handleMutationFailure(error?.body || error);
            }
        } finally {
            if (token === this._contextToken) {
                this.isResolving = false;
                this._mutationInFlight = false;
            }
        }

        if (resolutionSucceeded) {
            this._maybeRunGuidedNavigationAfterResolution({
                success: true,
                token,
                guidedSeq,
                kind: 'file',
                resolvedFileKey: fileKey
            });
        }
    }

    async _submitApprovals({ scopeApprovals, deletionApprovals }) {
        if (this._mutationInFlight) {
            return;
        }
        if (this.sessionRevision == null) {
            this._toast('Revision required', 'Refresh the session before approving.', 'error');
            return;
        }

        const token = this._contextToken;
        const guidedSeq = this._guidedNavigationSeq;
        let approvalSucceeded = false;
        this._mutationInFlight = true;
        this.isApproving = true;

        const requestJson = JSON.stringify({
            expectedRevision: this.sessionRevision,
            scopeApprovals: scopeApprovals || [],
            deletionApprovals: deletionApprovals || []
        });

        try {
            const raw = await approveLwcMerge({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: this.lwcMergeSessionId,
                requestJson
            });
            if (token !== this._contextToken) {
                return;
            }

            const payload = parseControllerJson(raw);
            if (payload.success === false) {
                this._handleMutationFailure(payload);
                return;
            }

            if (!this._applySessionPayload(payload, 'Unable to apply approvals.')) {
                return;
            }
            approvalSucceeded = true;
            this._announce('Server recorded approvals.');
        } catch (error) {
            if (token === this._contextToken) {
                this._handleMutationFailure(error?.body || error);
            }
        } finally {
            if (token === this._contextToken) {
                this.isApproving = false;
                this._mutationInFlight = false;
            }
        }

        if (approvalSucceeded) {
            this._maybeRunGuidedNavigationAfterResolution({
                success: true,
                token,
                guidedSeq,
                kind: 'approval'
            });
        }
    }

    _resetPublicationLifecycleState() {
        this.sealedManifest = null;
        this.sealedIntegrityDigest = null;
        invalidateMergeAiSummaryState(this, { clearCache: true });
        this.livePublication = null;
        this.sessionPublicationPublic = null;
        this.publishBlockedMessage = null;
        this.publicationUncertainMessage = null;
        this.persistState = 'none';
        this.persistError = null;
        this.publishConfirmVisible = false;
        this.revertConfirmVisible = false;
        this.completionEmitted = false;
        this._completionContextKey = null;
    }

    _operationContextKey() {
        return `${this.comparisonId || ''}:${this.deploymentPlanId || ''}:${this.lwcMergeSessionId || ''}`;
    }

    _liveCompletionAssessmentOptions(payload) {
        const { lwcManifestId } = extractManifestIdentity(this.sealedManifest);
        return {
            useSimplifiedGitWorkspace: true,
            sealedIntegrityDigest: this.sealedIntegrityDigest,
            lwcManifestId,
            activeSessionId: this.lwcMergeSessionId,
            responseSessionId: payload?.lwcMergeSessionId
        };
    }

    _beginGitOperation() {
        this._gitOperationSeq += 1;
        const seq = this._gitOperationSeq;
        this._activeGitOperationSeq = seq;
        return seq;
    }

    _captureOperationContext() {
        return {
            comparisonId: this.comparisonId,
            deploymentPlanId: this.deploymentPlanId,
            lwcMergeSessionId: this.lwcMergeSessionId
        };
    }

    _operationContextMatches(context) {
        if (!context) {
            return false;
        }
        return (
            context.comparisonId === this.comparisonId &&
            context.deploymentPlanId === this.deploymentPlanId &&
            context.lwcMergeSessionId === this.lwcMergeSessionId
        );
    }

    _beginSessionBootstrap() {
        this._sessionBootstrapSeq += 1;
        return this._sessionBootstrapSeq;
    }

    _endSessionBootstrap(bootstrapSeq) {
        if (bootstrapSeq === this._sessionBootstrapSeq) {
            this.isCreatingSession = false;
        }
    }

    _finalizeRevertOperation(revertOpSeq, options = {}) {
        if (revertOpSeq !== this._revertOperationSeq) {
            return;
        }
        this.isReverting = false;
        if (this._activeGitOperationSeq === revertOpSeq) {
            this._mutationInFlight = false;
            this._activeGitOperationSeq = null;
        }
        this._releaseParentGitMutationPending(
            'git_mutation_settled',
            revertOpSeq,
            options
        );
    }

    _dispatchWorkspaceEvidenceSnapshot() {
        const pub = this.livePublication || this.publicationDisplay;
        this.dispatchEvent(
            new CustomEvent('lwmergeworkspaceevidence', {
                detail: {
                    comparisonId: this.comparisonId,
                    deploymentPlanId: this.deploymentPlanId,
                    lwcMergeSessionId: this.lwcMergeSessionId,
                    sealed: this.isSessionSealed === true,
                    persistState: this.persistState,
                    persistInFlight: this._persistInFlight === true,
                    mutationInFlight: this._mutationInFlight === true,
                    publicationUncertainMessage: this.publicationUncertainMessage,
                    publishState: pub?.publishState || null,
                    completionEmitted: this.completionEmitted === true
                }
            })
        );
    }

    _dispatchPublicationRecoveryRisk(reason, extra = {}) {
        this.dispatchEvent(
            new CustomEvent('lwmergepublicationrisk', {
                detail: {
                    comparisonId: this.comparisonId,
                    deploymentPlanId: this.deploymentPlanId,
                    lwcMergeSessionId: this.lwcMergeSessionId,
                    reason,
                    ...extra
                }
            })
        );
    }

    _dispatchGitMutationPending(operation = 'revert', operationSeq = null) {
        this._gitMutationPendingDispatched = true;
        this._pendingGitMutationOperation = operation;
        this._pendingGitMutationOpSeq = operationSeq;
        this.dispatchEvent(
            new CustomEvent('lwmergegitmutationpending', {
                detail: {
                    comparisonId: this.comparisonId,
                    deploymentPlanId: this.deploymentPlanId,
                    lwcMergeSessionId: this.lwcMergeSessionId,
                    operation,
                    operationSeq
                }
            })
        );
    }

    _releaseParentGitMutationPending(
        reason = 'git_mutation_settled',
        operationSeq = null,
        options = {}
    ) {
        if (!this._gitMutationPendingDispatched) {
            return;
        }
        if (
            operationSeq != null &&
            this._pendingGitMutationOpSeq != null &&
            operationSeq !== this._pendingGitMutationOpSeq
        ) {
            return;
        }
        const operation = this._pendingGitMutationOperation;
        this._gitMutationPendingDispatched = false;
        this._pendingGitMutationOpSeq = null;
        this._pendingGitMutationOperation = null;
        this.dispatchEvent(
            new CustomEvent('lwmergepublicationinvalidated', {
                detail: {
                    comparisonId: this.comparisonId,
                    deploymentPlanId: this.deploymentPlanId,
                    lwcMergeSessionId: this.lwcMergeSessionId,
                    pendingReleaseOnly: true,
                    reason,
                    operationSeq,
                    operation,
                    preserveDeploymentSuspension:
                        options.preserveDeploymentSuspension === true
                }
            })
        );
    }

    _applyConfirmedRevertLocalState(payload) {
        this._applyPublicationFromMutation(payload);
        this.completionEmitted = false;
        this.persistState = 'none';
        this.persistError = null;
        this.publicationUncertainMessage = null;
    }

    async _refreshAuthoritativeSessionAfterRevert(operationContext, revertOpSeq) {
        if (
            revertOpSeq !== this._revertOperationSeq ||
            !this._operationContextMatches(operationContext)
        ) {
            return;
        }
        if (!this.lwcMergeSessionId) {
            return;
        }
        try {
            const raw = await getLwcMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: this.lwcMergeSessionId
            });
            if (
                revertOpSeq !== this._revertOperationSeq ||
                !this._operationContextMatches(operationContext)
            ) {
                return;
            }
            const payload = parseControllerJson(raw);
            if (!payload || payload.success === false) {
                this._toast(
                    'Session refresh',
                    'Git revert was confirmed, but the session could not be refreshed. Review the publication state before continuing.',
                    'warning'
                );
                return;
            }
            this._applySessionPayload(payload, 'Unable to refresh session after revert.');
            const publication =
                extractPublicationFromPayload(payload) || payload.publication;
            if (publication) {
                const resolved = resolveAuthoritativePublicationUpdate(
                    this.livePublication,
                    publication
                );
                if (resolved.updateLive) {
                    this.livePublication = resolved.live;
                }
                if (resolved.updateSessionPublic) {
                    this.sessionPublicationPublic = resolved.sessionPublicationPublic;
                }
            }
        } catch (error) {
            if (
                revertOpSeq === this._revertOperationSeq &&
                this._operationContextMatches(operationContext)
            ) {
                this._toast(
                    'Session refresh',
                    extractUserMessage(
                        error?.body,
                        'Git revert was confirmed, but session refresh failed.'
                    ),
                    'warning'
                );
            }
        }
    }

    _captureSealedManifest(manifest) {
        const captured = extractManifestFromPayload({ manifest });
        if (!captured) {
            return;
        }
        this.sealedManifest = captured;
        const { integrityDigest } = extractManifestIdentity(captured);
        if (integrityDigest) {
            this.sealedIntegrityDigest = integrityDigest;
        }
    }

    async _loadAuthoritativeManifestAfterSeal(token) {
        const raw = await getLwcMergeManifest({
            comparisonId: this.comparisonId,
            deploymentPlanId: this.deploymentPlanId,
            lwcMergeSessionId: this.lwcMergeSessionId
        });
        if (token !== this._contextToken) {
            return;
        }
        const payload = parseControllerJson(raw);
        if (payload.success === false) {
            this.sessionError = extractUserMessage(
                payload,
                'Unable to load sealed manifest after seal.'
            );
            return;
        }
        const manifest =
            payload.manifest ||
            payload.sealedManifest ||
            payload;
        this._captureSealedManifest(manifest);
    }

    async _sealSession() {
        if (this._mutationInFlight || !this.canSeal) {
            return;
        }
        if (this.sessionRevision == null) {
            this._toast('Revision required', 'Refresh the session before sealing.', 'error');
            return;
        }

        const token = this._contextToken;
        this._mutationInFlight = true;
        this.isSealing = true;
        this.sessionError = null;

        const requestJson = JSON.stringify({
            expectedRevision: this.sessionRevision
        });

        try {
            const raw = await sealLwcMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: this.lwcMergeSessionId,
                requestJson
            });
            if (token !== this._contextToken) {
                return;
            }

            const payload = parseControllerJson(raw);
            if (payload.success === false) {
                this._handleMutationFailure(payload);
                return;
            }

            if (payload.revision != null) {
                this.sessionRevision = payload.revision;
            }
            this.sessionStatus = payload.status || SESSION_STATUS_SEALED;

            const manifest = extractManifestFromPayload(payload);
            if (manifest) {
                this._captureSealedManifest(manifest);
            } else {
                await this._loadAuthoritativeManifestAfterSeal(token);
            }

            this.completionEmitted = false;
            bumpMergeAiProposedGeneration(this);
            this._announce('Server sealed merge manifest.');
        } catch (error) {
            if (token === this._contextToken) {
                this._handleMutationFailure(error?.body || error);
            }
        } finally {
            if (token === this._contextToken) {
                this.isSealing = false;
                this._mutationInFlight = false;
            }
        }
    }

    _applyPublicationFromMutation(payload) {
        const publication = extractPublicationFromPayload(payload);
        if (!publication) {
            return;
        }
        const sessionId =
            publication.lwcMergeSessionId ||
            payload.lwcMergeSessionId ||
            this.lwcMergeSessionId;
        this.livePublication = {
            ...publication,
            lwcMergeSessionId: sessionId,
            idempotent: payload.idempotent === true
        };
        if (payload.revision != null) {
            this.sessionRevision = payload.revision;
        }
    }

    _clearUncertainPublicationFlags() {
        this.publicationUncertainMessage = null;
        this.publishBlockedMessage = null;
    }

    async _publishSession() {
        if (this._mutationInFlight || !this.isSessionSealed) {
            return;
        }
        if (this.sessionRevision == null) {
            this._toast('Revision required', 'Refresh the session before publishing.', 'error');
            return;
        }

        const token = this._contextToken;
        const contextKey = this._operationContextKey();
        const publishOpSeq = this._beginGitOperation();
        this._dispatchGitMutationPending('publish', publishOpSeq);
        this._mutationInFlight = true;
        this.isPublishing = true;
        this.sessionError = null;
        this._clearUncertainPublicationFlags();
        this.persistState = 'none';
        this.persistError = null;
        this.completionEmitted = false;
        this.gitWorkspacePublicationReady = false;

        const requestJson = JSON.stringify({
            expectedRevision: this.sessionRevision,
            integrityDigest: this.sealedIntegrityDigest || undefined
        });

        try {
            const raw = await publishLwcMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: this.lwcMergeSessionId,
                requestJson
            });
            if (token !== this._contextToken) {
                return;
            }

            const payload = parseControllerJson(raw);
            this._lastPublishOperationId =
                payload.publishOperationId ||
                payload.publication?.publicationOperationId ||
                payload.gitWorkspaceStatus?.publishOperationId ||
                null;
            this._lastPublishOperationAttempt = payload.operationAttempt ?? 1;
            if (isPublicationBlockedByAuth(payload)) {
                this.publishBlockedMessage = extractUserMessage(
                    payload,
                    'Production Git publication is not authorized.'
                );
                this._toast('Publication blocked', this.publishBlockedMessage, 'error');
                this._releaseParentGitMutationPending(
                    'publish_blocked_by_auth',
                    publishOpSeq
                );
                return;
            }

            if (payload.success === false) {
                if (isMutationTransportUncertain(payload)) {
                    this.publicationUncertainMessage = extractUserMessage(
                        payload,
                        'Publication outcome is uncertain; Git may have changed.'
                    );
                    this._dispatchPublicationInvalidated({
                        reason: 'publish_transport_uncertain',
                        transportUncertain: true
                    });
                    this._toast('Publication uncertain', this.publicationUncertainMessage, 'warning');
                } else {
                    this._handleMutationFailure(payload);
                }
                this._releaseParentGitMutationPending(
                    'publish_settled_with_failure',
                    publishOpSeq
                );
                return;
            }

            this._applyPublicationFromMutation(payload);
            this._completionContextKey = contextKey;

            let authoritativePayload = payload;
            if (
                !isLwcPublicationDisplaySuccess(payload) &&
                !isHistoricalGitWorkspaceResponse(payload)
            ) {
                const confirmed = await this._confirmGitOperation('PUBLISH');
                if (confirmed?.payload) {
                    authoritativePayload = confirmed.payload;
                    this._applyPublicationFromMutation(authoritativePayload);
                }
            }

            if (isHistoricalGitWorkspaceResponse(authoritativePayload)) {
                this.publicationUncertainMessage =
                    'Idempotent publication response is historical only; fresh Git confirmation is required.';
                this._toast('Historical publication', this.publicationUncertainMessage, 'warning');
                this._releaseParentGitMutationPending(
                    'publish_historical_only',
                    publishOpSeq
                );
                return;
            }

            const assessment = assessSimplifiedGitWorkspacePublication(
                authoritativePayload
            );
            if (!assessment.eligible) {
                const reason = publicationEligibilityReasonText(assessment.reasons);
                this.publicationUncertainMessage = reason;
                this._toast('Publication verification', reason, 'warning');
                this._releaseParentGitMutationPending(
                    'publish_not_verified',
                    publishOpSeq,
                    { preserveDeploymentSuspension: true }
                );
                return;
            }

            this.authoritativeGitWorkspaceStatus =
                authoritativePayload.gitWorkspaceStatus || null;
            this.preparedSourceCommitSha = resolveLwcPreparedSourceCommitSha(
                authoritativePayload
            );
            onMergeAiPublicationBoundariesChanged(
                this,
                mergeAiPublicationToken(
                    this.preparedSourceCommitSha,
                    this.lwcMergeSessionId
                )
            );
            this.publishedPathCount = readLwcAffectedPathCount(
                authoritativePayload
            );

            this._announce('Git publication verified; saving deployment plan manifest.');
            await this._persistManifestToSalesforce({ token, contextKey });
            if (token !== this._contextToken) {
                return;
            }
            if (this.persistState !== 'success') {
                this._releaseParentGitMutationPending(
                    'publish_persist_failed',
                    publishOpSeq
                );
                return;
            }
            await this._finalizePublicationWorkspaceAfterPersist({
                token,
                contextKey,
                publishOpSeq,
                authoritativePayload
            });
            this._dispatchWorkspaceEvidenceSnapshot();
        } catch (error) {
            if (token === this._contextToken) {
                const parsed = parseControllerJson(error?.body);
                if (isMutationTransportUncertain(parsed || error?.body)) {
                    this.publicationUncertainMessage =
                        'Publication transport failed before outcome was confirmed.';
                    this._toast('Publication uncertain', this.publicationUncertainMessage, 'warning');
                } else {
                    this._handleMutationFailure(error?.body || error);
                }
                this._releaseParentGitMutationPending(
                    'publish_settled_with_error',
                    publishOpSeq
                );
            }
        } finally {
            if (token === this._contextToken) {
                this.isPublishing = false;
                this._mutationInFlight = false;
            }
        }
    }

    async _revertPublication() {
        if (this._mutationInFlight || !this.isSessionSealed) {
            return;
        }
        if (this.blockGitMutations === true) {
            this._toast(
                'Git revert unavailable',
                'Git revert is blocked while deployment validation or deployment is in progress.',
                'warning'
            );
            return;
        }
        if (!isRevertEligible(this.publicationDisplay)) {
            return;
        }
        if (this.sessionRevision == null) {
            return;
        }

        const operationContext = this._captureOperationContext();
        const revertOpSeq = this._beginGitOperation();
        this._revertOperationSeq = revertOpSeq;
        this._mutationInFlight = true;
        this.isReverting = true;
        this.sessionError = null;
        this._dispatchGitMutationPending('revert', revertOpSeq);

        const requestJson = JSON.stringify({
            expectedRevision: this.sessionRevision
        });

        let revertOutcome = 'none';
        let authoritativeRevertPayload = null;

        try {
            const raw = await revertLwcMergePublication({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: this.lwcMergeSessionId,
                requestJson
            });
            if (
                revertOpSeq !== this._revertOperationSeq ||
                !this._operationContextMatches(operationContext)
            ) {
                return;
            }

            const payload = parseControllerJson(raw);
            if (payload.success === false) {
                if (isMutationTransportUncertain(payload)) {
                    revertOutcome = 'uncertain';
                    this.publicationUncertainMessage = extractUserMessage(
                        payload,
                        'Revert outcome is uncertain; Git may have changed.'
                    );
                    this._dispatchPublicationInvalidated({
                        reason: 'revert_outcome_unknown',
                        transportUncertain: true
                    });
                } else {
                    revertOutcome = 'rejected';
                    this._handleMutationFailure(payload);
                }
                return;
            }

            let authoritativePayload = payload;
            if (
                !isLwcRevertDisplaySuccess(payload) &&
                !isHistoricalGitWorkspaceResponse(payload)
            ) {
                const confirmed = await this._confirmGitOperation('REVERT');
                if (confirmed?.payload) {
                    authoritativePayload = confirmed.payload;
                }
            }

            if (
                !isRevertResponseConfirmed(authoritativePayload) &&
                !isLwcRevertDisplaySuccess(authoritativePayload)
            ) {
                revertOutcome = 'uncertain';
                this.publicationUncertainMessage =
                    'Revert response did not establish a verified REVERTED state.';
                this._dispatchPublicationInvalidated({
                    reason: 'revert_unverified',
                    revertUnverified: true
                });
                return;
            }

            revertOutcome = 'confirmed';
            authoritativeRevertPayload = authoritativePayload;
            this._applyConfirmedRevertLocalState(authoritativePayload);
            this.gitWorkspacePublicationReady = false;
            this.preparedSourceCommitSha = null;
            this.authoritativeGitWorkspaceStatus = null;
            this.publishedPathCount = null;
            this.publishedFileReviewActive = false;
            invalidateMergeAiSummaryState(this, { clearCache: true });
            this._announce('Git publication reverted.');

            await this._persistManifestToSalesforce({
                afterRevert: true,
                operationSeq: revertOpSeq,
                operationContext
            });
            await this._refreshAuthoritativeSessionAfterRevert(
                operationContext,
                revertOpSeq
            );
        } catch (error) {
            if (
                revertOpSeq === this._revertOperationSeq &&
                this._operationContextMatches(operationContext)
            ) {
                const parsed = parseControllerJson(error?.body);
                if (isMutationTransportUncertain(parsed || error?.body)) {
                    revertOutcome = 'uncertain';
                    this.publicationUncertainMessage =
                        'Revert transport failed before outcome was confirmed.';
                    this._dispatchPublicationInvalidated({
                        reason: 'revert_transport_uncertain',
                        transportUncertain: true
                    });
                } else {
                    revertOutcome = 'rejected';
                    this._handleMutationFailure(error?.body || error);
                }
            }
        } finally {
            this._finalizeRevertOperation(revertOpSeq, {
                preserveDeploymentSuspension: revertOutcome === 'confirmed'
            });
        }

        if (
            revertOutcome === 'confirmed' &&
            revertOpSeq === this._revertOperationSeq &&
            this._operationContextMatches(operationContext)
        ) {
            this._dispatchPublicationInvalidated({
                reason: 'revert_confirmed',
                revertState: REVERT_STATE.REVERTED,
                ...buildGitRevertVerificationEvidence(authoritativeRevertPayload, {
                    salesforcePersistenceConfirmed: this.persistState === 'success'
                })
            });
            this._revertOperationSeq = null;
        }
    }

    async _persistManifestToSalesforce(options = {}) {
        const token = options.token ?? this._contextToken;
        const contextKey = options.contextKey ?? this._completionContextKey;
        const operationSeq = options.operationSeq ?? null;
        const operationContext = options.operationContext ?? null;

        if (!this.lwcMergeSessionId || this._persistInFlight) {
            return;
        }
        if (operationContext && !this._operationContextMatches(operationContext)) {
            return;
        }
        if (operationSeq == null && token !== this._contextToken) {
            return;
        }

        this._persistOperationSeq = operationSeq ?? ++this._gitOperationSeq;
        const persistSeq = this._persistOperationSeq;
        this._persistInFlight = true;
        this.isPersisting = true;
        this.persistState = 'pending';
        this.persistError = null;
        try {
            const result = await saveLwcMergeManifest({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: this.lwcMergeSessionId
            });
            const contextValid =
                operationContext != null
                    ? this._operationContextMatches(operationContext)
                    : token === this._contextToken;
            if (!contextValid || persistSeq !== this._persistOperationSeq) {
                return;
            }
            if (contextKey != null && contextKey !== this._operationContextKey()) {
                return;
            }

            const success = result?.success === true;
            if (!success) {
                this.persistState = 'failure';
                this.persistError =
                    result?.message ||
                    result?.error ||
                    'Unable to save LWC merge manifest.';
                this._toast('Salesforce persistence', this.persistError, 'error');
                if (this.livePublication) {
                    this._dispatchPublicationRecoveryRisk(
                        'salesforce_persist_failed_after_git_publication',
                        { publishState: this.livePublication.publishState }
                    );
                }
                this._dispatchWorkspaceEvidenceSnapshot();
                return;
            }

            this.persistState = 'success';
        } catch (error) {
            const contextValid =
                operationContext != null
                    ? this._operationContextMatches(operationContext)
                    : token === this._contextToken;
            if (contextValid && persistSeq === this._persistOperationSeq) {
                this.persistState = 'failure';
                this.persistError = extractUserMessage(
                    error?.body,
                    'Unable to save LWC merge manifest.'
                );
                this._toast('Salesforce persistence', this.persistError, 'error');
                if (this.livePublication) {
                    this._dispatchPublicationRecoveryRisk(
                        'salesforce_persist_transport_failed_after_git_publication'
                    );
                }
                this._dispatchWorkspaceEvidenceSnapshot();
            }
        } finally {
            if (persistSeq === this._persistOperationSeq) {
                this.isPersisting = false;
                this._persistInFlight = false;
            }
        }
    }

    async _finalizePublicationWorkspaceAfterPersist({
        token,
        contextKey,
        publishOpSeq = null,
        authoritativePayload = null
    } = {}) {
        if (this.inspectionMode === true) {
            return { completed: false };
        }
        if (token !== this._contextToken) {
            return { completed: false };
        }
        if (this.persistState !== 'success') {
            return { completed: false };
        }

        const assessment = assessSimplifiedGitWorkspacePublication(
            authoritativePayload || {
                success: true,
                publication: this.livePublication,
                gitWorkspaceStatus: this.authoritativeGitWorkspaceStatus
            }
        );
        if (!assessment.eligible) {
            this._toast(
                'Publication verification',
                publicationEligibilityReasonText(assessment.reasons),
                'error'
            );
            if (publishOpSeq != null) {
                this._releaseParentGitMutationPending(
                    'publish_workspace_not_ready',
                    publishOpSeq,
                    { preserveDeploymentSuspension: true }
                );
            }
            return { completed: false };
        }

        this.gitWorkspacePublicationReady = true;
        if (publishOpSeq != null) {
            this._releaseParentGitMutationPending(
                'publish_persist_complete',
                publishOpSeq
            );
        }
        this._announce(
            'Successfully published to Git. Review merged files, revert, or continue to Deployment Review.'
        );
        return { completed: true };
    }

    async handleContinueToDeploymentReview() {
        if (!this.showMergeCompleted) {
            return;
        }
        const token = this._contextToken;
        const contextKey = this._operationContextKey();
        const pub = this.livePublication;
        if (!pub) {
            return;
        }
        const eventNonce = `${this.lwcMergeSessionId}:${pub.publishState}:${this.preparedSourceCommitSha}:${Date.now()}`;
        this.dispatchEvent(
            new CustomEvent('lwmergecomplete', {
                detail: buildLwcMergeCompleteEventDetail({
                    comparisonId: this.comparisonId,
                    deploymentPlanId: this.deploymentPlanId,
                    lwcMergeSessionId: this.lwcMergeSessionId,
                    sealedManifest: this.sealedManifest,
                    publication: pub,
                    salesforcePersistenceConfirmed: true,
                    eventNonce,
                    simplifiedGitWorkspaceHandoff: true,
                    gitWorkspaceStatus: this.authoritativeGitWorkspaceStatus,
                    preparedSourceCommitSha: this.preparedSourceCommitSha,
                    explicitContinueToDeploymentReview: true,
                    gitMutationOperationSeq: this._pendingGitMutationOpSeq
                })
            })
        );
        this.completionEmitted = true;
    }

    _syncMergeAiRevisionGuard() {
        const revision = this.sessionRevision;
        if (
            this._mergeAiLastSessionRevision != null &&
            revision != null &&
            revision !== this._mergeAiLastSessionRevision
        ) {
            bumpMergeAiProposedGeneration(this);
        }
        this._mergeAiLastSessionRevision = revision;
    }

    _mergeAiPanelConfig() {
        return {
            comparisonId: this.comparisonId,
            deploymentPlanId: this.deploymentPlanId,
            mergeKind: MERGE_KIND.LWC,
            resolveSessionId: () => this.lwcMergeSessionId,
            resolveTarget: () => this.mergeAiActiveTarget,
            resolveCommitSha: () => this.mergeAiAuthoritativeCommitSha,
            resolveExpectedRevision: () => this.sessionRevision,
            resolveScopeLabel: () => this.mergeAiScopeUserLabel,
            resolveSelectionLabel: () => this.mergeAiSelectionUserLabel,
            resolveContextUnitLabel: () => this.mergeAiContextUnitLabel
        };
    }

    handleMergeAiScopeChange(event) {
        const value = event?.detail?.value || MERGE_AI_SCOPE.OVERALL;
        this.mergeAiScope = value;
        this.mergeAiIndividualId = null;
        this.mergeAiFileBundleId = null;
        this.mergeAiFileRelativePath = null;
        if (value === MERGE_AI_SCOPE.FILE) {
            this._prefillMergeAiFileFromSelection();
        }
        onMergeAiSelectionChanged(this);
    }

    _prefillMergeAiFileFromSelection() {
        const file = this.selectedFile;
        if (!file?.relativePath) {
            return;
        }
        for (const bundle of this.mergeAiDecoratedBundleRows) {
            const match = (bundle.fileRows || []).find(
                (row) => row.relativePath === file.relativePath
            );
            if (match?.proposedMergeAiEligible) {
                this.mergeAiFileBundleId = bundle.bundleIdentity;
                this.mergeAiFileRelativePath = match.relativePath;
                return;
            }
        }
    }

    handleMergeAiFileBundleChange(event) {
        this.mergeAiFileBundleId = event?.detail?.value || null;
        this.mergeAiFileRelativePath = null;
        onMergeAiSelectionChanged(this);
    }

    handleMergeAiFilePathChange(event) {
        this.mergeAiFileRelativePath = event?.detail?.value || null;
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

    async handleOpenPublishedFileReview() {
        const reverted = isPublicationConfirmedReverted(this.livePublication);
        if (!this.showMergeCompleted && !reverted) {
            return;
        }
        const target = reverted ? 'REVERT' : 'PUBLISH';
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
        const commitSha = reverted
            ? this.livePublication?.revertCommitSha ||
              this.publicationDisplay?.revertCommitSha ||
              this.authoritativeGitWorkspaceStatus?.publishedCommitSha
            : this.preparedSourceCommitSha;
        try {
            const review = buildPublishedFileReviewListRequest(target, commitSha);
            const requestJson = buildSessionReadExtensionsJson({
                publishedFileReview: review
            });
            const raw = await getLwcMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: this.lwcMergeSessionId,
                contentRequestJson: requestJson
            });
            const payload = parseControllerJson(raw);
            if (payload.success === false) {
                throw new Error(
                    extractUserMessage(payload, 'Unable to list published files.')
                );
            }
            const reviewResult = payload.publishedFileReview;
            this.publishedFileReviewFiles = Array.isArray(reviewResult?.files)
                ? reviewResult.files
                : [];
            if (this.publishedFileReviewFiles.length === 0) {
                this.publishedFileReviewError =
                    'No published files were returned for review.';
            }
        } catch (error) {
            this.publishedFileReviewError =
                error?.message || 'Unable to load published files.';
        } finally {
            this.publishedFileReviewListLoading = false;
        }
    }

    async handleSelectPublishedReviewFile(event) {
        const path = event?.currentTarget?.dataset?.path;
        const reverted = isPublicationConfirmedReverted(this.livePublication);
        if (!path || (!this.showMergeCompleted && !reverted)) {
            return;
        }
        const target = reverted ? 'REVERT' : 'PUBLISH';
        const commitSha = reverted
            ? this.livePublication?.revertCommitSha ||
              this.publicationDisplay?.revertCommitSha
            : this.preparedSourceCommitSha;
        this.publishedFileReviewSelectedPath = path;
        const seq = (this._publishedFileReviewContentSeq += 1);
        this.publishedFileReviewContentLoading = true;
        this.publishedFileReviewContentError = null;
        this.publishedFileReviewContent = null;
        this.publishedFileReviewRawContent = null;
        this.publishedFileReviewTruncated = false;
        this.publishedFileReviewContentReady = false;
        try {
            const review = buildPublishedFileReviewContentRequest({
                target,
                relativePath: path,
                commitSha
            });
            const requestJson = buildSessionReadExtensionsJson({
                publishedFileReview: review
            });
            const raw = await getLwcMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: this.lwcMergeSessionId,
                contentRequestJson: requestJson
            });
            const payload = parseControllerJson(raw);
            if (seq !== this._publishedFileReviewContentSeq) {
                return;
            }
            if (payload.success === false) {
                throw new Error(
                    extractUserMessage(payload, 'Unable to load published file content.')
                );
            }
            const extracted = extractPublishedFileReviewContent(
                payload.publishedFileReview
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
            const raw = await getLwcMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: this.lwcMergeSessionId,
                contentRequestJson: requestJson
            });
            const payload = parseControllerJson(raw);
            const result = payload.gitOperationConfirmationResult;
            if (!isGitOperationConfirmationAuthoritative(result)) {
                return null;
            }
            return { payload, result };
        } catch (error) {
            return null;
        }
    }

    _dispatchPublicationInvalidated(extra = {}) {
        if (extra.pendingReleaseOnly !== true) {
            this._gitMutationPendingDispatched = false;
        }
        this.completionEmitted = false;
        this._completionContextKey = null;
        this.dispatchEvent(
            new CustomEvent('lwmergepublicationinvalidated', {
                detail: {
                    comparisonId: this.comparisonId,
                    deploymentPlanId: this.deploymentPlanId,
                    lwcMergeSessionId: this.lwcMergeSessionId,
                    ...extra
                }
            })
        );
    }


    _applySessionPayload(payload, fallbackMessage) {
        if (!payload || payload.success === false) {
            this._handleSessionFailure(payload, fallbackMessage);
            return false;
        }

        if (isBoundedContentProjection(payload)) {
            return true;
        }

        if (payload.lwcMergeSessionId) {
            this.lwcMergeSessionId = payload.lwcMergeSessionId;
        }
        if (payload.revision != null) {
            const nextRevision = payload.revision;
            if (
                this._mergeAiLastSessionRevision != null &&
                nextRevision !== this._mergeAiLastSessionRevision
            ) {
                bumpMergeAiProposedGeneration(this);
            }
            this.sessionRevision = nextRevision;
            this._mergeAiLastSessionRevision = nextRevision;
        }
        this.sessionStatus = payload.status || this.sessionStatus;
        this.previewIdentity = payload.previewIdentity || this.previewIdentity;
        this.readiness = payload.readiness || this.readiness;

        if (payload.publication) {
            const resolved = resolveAuthoritativePublicationUpdate(
                this.livePublication,
                payload.publication
            );
            if (resolved.updateLive) {
                this.livePublication = resolved.live;
            }
            if (resolved.updateSessionPublic) {
                this.sessionPublicationPublic = resolved.sessionPublicationPublic;
            }
        }

        const manifest = extractManifestFromPayload(payload);
        if (manifest && (payload.status === SESSION_STATUS_SEALED || this.isSessionSealed)) {
            this._captureSealedManifest(manifest);
        }

        const incoming = Array.isArray(payload.bundles) ? payload.bundles : [];
        const expandedByKey = new Map(
            (this._sessionBundles || []).map((bundle) => [
                bundle.bundleIdentity,
                Boolean(bundle._uiExpanded)
            ])
        );

        this._sessionBundles = incoming.map((bundle) => ({
            ...bundle,
            _uiExpanded: expandedByKey.has(bundle.bundleIdentity)
                ? expandedByKey.get(bundle.bundleIdentity)
                : true
        }));

        this._rebuildBundleRows();
        return true;
    }

    _rebuildBundleRows() {
        this.bundleRows = buildBundlePresentationRows(
            this._sessionBundles,
            this.selectedFileKey
        );

        if (
            this.selectedFileKey &&
            !this._findFileRow(this.selectedFileKey)
        ) {
            this.selectedFileKey = null;
        }

        if (!this.selectedFileKey && this.bundleRows.length > 0) {
            const firstBundle = this.bundleRows[0];
            this.selectedFileKey = firstBundle.fileRows?.[0]?.key || null;
        }

        this._ensureDefaultDeclarationSelection();

        this._ensureSelectedFileContentLoaded();
    }

    _ensureSelectedFileContentLoaded() {
        if (
            this.hasPreview &&
            this.selectedFileKey &&
            this.selectedFileKey !== this._lastContentLoadedFileKey &&
            !this.isLoadingFileContent &&
            !this.isPublishing &&
            !this.isReverting
        ) {
            void this._loadSelectedFileContent();
        }
    }

    _findBundleForSelectedFile() {
        const file = this.selectedFile;
        if (!file) {
            return null;
        }
        return (this._sessionBundles || []).find(
            (bundle) => bundle.bundleIdentity === file.bundleIdentity
        );
    }

    _ensureDefaultDeclarationSelection(preferredId) {
        const file = this.selectedFile;
        if (!file?.methodMergePreview?.declarations?.length) {
            this.selectedDeclarationId = null;
            return;
        }

        const ids = file.methodMergePreview.declarations.map(
            (item) => item.declarationId
        );

        if (preferredId && ids.includes(preferredId)) {
            this.selectedDeclarationId = preferredId;
            return;
        }

        if (this.selectedDeclarationId && ids.includes(this.selectedDeclarationId)) {
            return;
        }

        const conflict = file.methodMergePreview.declarations.find(
            (item) => item.status === 'CONFLICT' || item.status === 'DELETION_PENDING'
        );
        this.selectedDeclarationId =
            conflict?.declarationId || ids[0] || null;
    }

    _findFileRow(fileKey) {
        for (const bundle of this.bundleRows) {
            const match = (bundle.fileRows || []).find((row) => row.key === fileKey);
            if (match) {
                return match;
            }
        }
        return null;
    }

    _handleSessionFailure(payload, fallback) {
        const message = extractUserMessage(payload, fallback);
        this.sessionError = message;
        const code = payload?.code;
        if (code && SESSION_EXPIRED_CODES.has(code)) {
            this.sessionExpired = true;
        }
        this._toast('LWC merge', message, 'error');
    }

    _handleMutationFailure(payload) {
        const message = extractUserMessage(
            payload,
            'The server rejected the merge mutation.'
        );
        this.sessionError = message;
        const code = payload?.code;
        if (code === STALE_REVISION_CODE) {
            this._toast(
                'Stale revision',
                `${message} Use “Refresh session state”, then retry the action.`,
                'warning'
            );
            return;
        }
        if (code === STALE_GIT_PIN_CODE) {
            this._toast(
                'Stale Git pins',
                `${message} Refresh cannot repair Git pin drift; use “Recreate session” after reviewing branch state.`,
                'warning'
            );
            return;
        }
        if (code && SESSION_EXPIRED_CODES.has(code)) {
            this.sessionExpired = true;
        }
        this._toast('LWC merge mutation', message, 'error');
    }

    _discardSessionForSupersededApexContext() {
        this.lwcMergeSessionId = null;
        this._sessionBundles = [];
        this.bundleRows = [];
        this.sessionRevision = null;
        this.previewIdentity = null;
        this.readiness = null;
        this.sessionExpired = false;
        this._resetPublicationLifecycleState();
    }

    async _resumeInspectionSession() {
        const sessionId = String(this.resumeSessionId || '').trim();
        if (!sessionId || !this.comparisonId || !this.deploymentPlanId) {
            this.sessionError =
                'Completed LWC merge session identity is missing; inspection is blocked.';
            return;
        }

        if (
            this.lwcMergeSessionId === sessionId &&
            this.hasSession &&
            this.sessionStatus
        ) {
            return;
        }

        const token = this._contextToken;
        const bootstrapSeq = this._beginSessionBootstrap();
        this.isCreatingSession = true;
        this.sessionError = null;
        this.lwcMergeSessionId = sessionId;
        this.completionEmitted = true;
        if (this.inspectionAuthoritativePersistenceKnown === true) {
            this.persistState = 'success';
        }

        try {
            const raw = await getLwcMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: sessionId
            });
            if (token !== this._contextToken) {
                return;
            }
            const payload = parseControllerJson(raw);
            if (!payload || payload.success === false) {
                this._handleSessionFailure(
                    payload,
                    'Unable to load completed LWC merge session for inspection.'
                );
                return;
            }
            this._applySessionPayload(
                payload,
                'Unable to load completed LWC merge session.'
            );

            const publication =
                extractPublicationFromPayload(payload) ||
                payload.publicationEvidence ||
                payload.publication;
            if (publication) {
                const resolved = resolveAuthoritativePublicationUpdate(
                    this.livePublication,
                    publication
                );
                if (resolved.updateLive || !this.livePublication) {
                    this.livePublication = resolved.live || publication;
                }
                if (resolved.updateSessionPublic) {
                    this.sessionPublicationPublic = resolved.sessionPublicationPublic;
                } else if (!this.sessionPublicationPublic) {
                    this.sessionPublicationPublic = publication;
                }
            }

            if (this.isSessionSealed) {
                await this._loadAuthoritativeManifestAfterSeal(token);
            }

            if (payload.bundles?.length) {
                this._rebuildBundleRows();
            } else {
                this.readiness =
                    this.readiness ||
                    payload.readiness || {
                        readyToSeal: true,
                        blockers: []
                    };
            }

            this._announce(
                'Loaded completed LWC merge session for inspection (read-only until Git revert).'
            );
        } catch (error) {
            if (token === this._contextToken) {
                this.sessionError = extractUserMessage(
                    error?.body,
                    'Unable to load completed LWC merge session.'
                );
            }
        } finally {
            this._endSessionBootstrap(bootstrapSeq);
        }
    }

    _clearSelectedFileContent() {
        this.fileContentPresentation = null;
        this.fileContentError = null;
        this.isLoadingFileContent = false;
        this._activeFileContentDescriptor = null;
        this._lastContentLoadedFileKey = null;
    }

    _buildSelectedFileContentDescriptor() {
        const file = this.selectedFile;
        if (!file || !this.lwcMergeSessionId || this.sessionRevision == null) {
            return null;
        }
        return buildContentRequestDescriptor({
            sessionId: this.lwcMergeSessionId,
            bundleIdentity: file.bundleIdentity,
            relativePath: file.relativePath,
            revision: this.sessionRevision,
            comparisonId: this.comparisonId,
            deploymentPlanId: this.deploymentPlanId
        });
    }

    async _loadSelectedFileContent() {
        if (this.isPublishing || this.isReverting) {
            return;
        }

        const descriptor = this._buildSelectedFileContentDescriptor();
        if (!descriptor) {
            this._clearSelectedFileContent();
            return;
        }

        const seq = (this._fileContentRequestSeq += 1);
        this._activeFileContentDescriptor = descriptor;
        this.isLoadingFileContent = true;
        this.fileContentError = null;
        this.fileContentPresentation = null;

        const contentRequestJson = buildApexContentRequestJson(descriptor);
        if (!contentRequestJson) {
            this.isLoadingFileContent = false;
            return;
        }

        const token = this._contextToken;

        try {
            const raw = await getLwcMergeSession({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                lwcMergeSessionId: descriptor.sessionId,
                contentRequestJson
            });
            if (
                token !== this._contextToken ||
                seq !== this._fileContentRequestSeq
            ) {
                return;
            }

            const payload = parseControllerJson(raw);
            if (payload.success === false) {
                const code = payload?.code;
                if (code === STALE_REVISION_CODE) {
                    this._clearSelectedFileContent();
                    await this._refreshSessionRead();
                    if (
                        this.selectedFile &&
                        token === this._contextToken &&
                        seq === this._fileContentRequestSeq
                    ) {
                        await this._loadSelectedFileContent();
                    }
                    return;
                }
                this.fileContentError = extractUserMessage(
                    payload,
                    'Unable to load file content.'
                );
                return;
            }

            const preview = payload.fileContentPreview;
            if (
                !contentResponseMatchesRequest(descriptor, payload, preview)
            ) {
                return;
            }

            this.fileContentPresentation =
                buildFileContentPresentation(preview);
            this._lastContentLoadedFileKey = this.selectedFileKey;
        } catch (error) {
            if (
                token === this._contextToken &&
                seq === this._fileContentRequestSeq
            ) {
                this.fileContentError = extractUserMessage(
                    error?.body,
                    'Unable to load file content.'
                );
            }
        } finally {
            if (seq === this._fileContentRequestSeq) {
                this.isLoadingFileContent = false;
            }
        }
    }

    async _refreshSelectedFileContent() {
        await this._loadSelectedFileContent();
    }

    _beginWholeFileResolve(strategy) {
        const file = this.selectedFile;
        if (!file || !fileAllowsWholeFileFallback(file)) {
            return;
        }
        if (fileHasResolvableDeclarationChoices(file)) {
            this.wholeFileConfirmStrategy = strategy;
            this.wholeFileConfirmVisible = true;
            return;
        }
        void this._resolveFile(file.key, strategy, { wholeFileFallback: true });
    }

    _invalidateLocalContext(trigger = {}) {
        const comparisonChanged = trigger.comparisonChanged === true;
        const planChanged = trigger.planChanged === true;
        if (
            this._activeGitOperationSeq != null &&
            !comparisonChanged &&
            !planChanged
        ) {
            return;
        }
        this._contextToken += 1;
        this._activeWorkspaceRecoverySeq += 1;
        this._activeWorkspaceHydrated = false;
        this._revertOperationSeq = null;
        this._fileContentRequestSeq += 1;
        this._clearSelectedFileContent();
        this.lwcMergeSessionId = null;
        this._sessionBundles = [];
        this.bundleRows = [];
        this.sessionRevision = null;
        this.previewIdentity = null;
        this.readiness = null;
        this.sessionExpired = false;
        this.sessionError = null;
        this.selectedFileKey = null;
        this.selectedDeclarationId = null;
        this._resetPublicationLifecycleState();
        // Parent @api props may be applied in any order before first connect; only
        // connectedCallback (or post-connect context changes) may bootstrap sessions.
        if (!this.isConnected) {
            return;
        }
        if (this.inspectionMode === true) {
            void this._resumeInspectionSession();
            return;
        }
        if (this.suppressAutoSessionCreate !== true) {
            void this._ensureSession();
        }
    }

    _announce(message) {
        this.liveRegionMessage = message;
    }

    _toast(title, message, variant) {
        this.dispatchEvent(
            new ShowToastEvent({
                title,
                message,
                variant
            })
        );
    }

    @api
    getMutationDiagnostics() {
        return {
            lwcMergeSessionId: this.lwcMergeSessionId,
            sessionRevision: this.sessionRevision,
            readiness: this.readiness,
            sessionExpired: this.sessionExpired,
            sealedIntegrityDigest: this.sealedIntegrityDigest,
            livePublication: this.livePublication,
            persistState: this.persistState,
            completionEmitted: this.completionEmitted,
            activeLoadingOwner: this._resolveActiveLoadingOwner(),
            majorLoadingActive: this.showMajorLoadingOverlay,
            majorLoadingMessage: this.majorLoadingMessage,
            localWorkspaceLoadingActive: this.showLocalWorkspaceLoading,
            fileContentLoadingActive: this.isLoadingFileContent
        };
    }

    @api
    getLoadingDiagnostics() {
        return {
            major: this.majorLoadingPresentation,
            localWorkspace: this.localWorkspaceLoadingPresentation,
            fileContentLoading: this.isLoadingFileContent,
            activeLoadingOwner: this._resolveActiveLoadingOwner()
        };
    }

    _resolveActiveLoadingOwner() {
        if (this.isReverting) {
            return 'child_isReverting';
        }
        if (this.isPersisting) {
            return 'child_isPersisting';
        }
        if (this.isPublishing) {
            return 'child_isPublishing';
        }
        if (this.isSealing) {
            return 'child_isSealing';
        }
        if (this.isCreatingSession) {
            return 'child_isCreatingSession';
        }
        if (this.isPreviewing) {
            return 'child_isPreviewing';
        }
        if (this._gitMutationPendingDispatched) {
            return 'child_gitMutationPendingDispatched';
        }
        return null;
    }

    @api
    supportsDeclarationMergeIntegration() {
        return true;
    }

    @api
    getDeclarationDiagnostics() {
        return {
            selectedDeclarationId: this.selectedDeclarationId,
            methodMergeSummary: this.methodMergeSummary
        };
    }
}