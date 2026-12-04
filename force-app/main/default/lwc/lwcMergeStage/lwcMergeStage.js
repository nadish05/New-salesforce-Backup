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
    parseControllerJson,
    extractUserMessage,
    buildBundlePresentationRows,
    buildReadinessBlockers,
    STRATEGY_ACCEPT_SOURCE,
    STRATEGY_ACCEPT_DESTINATION,
    DELETION_KIND,
    RESOLUTION_STATUS,
    formatContentRefSummary
} from './lwcMergeStageSessionModel';
import {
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
    isHistoricalIdempotentEvidence,
    buildLwcMergeCompleteEventDetail
} from 'c/lwcMergePublicationModel';

const SESSION_EXPIRED_CODES = new Set([
    'LWC_SESSION_EXPIRED',
    'LWC_SESSION_NOT_FOUND'
]);

const STALE_GIT_PIN_CODE = 'LWC_STALE_GIT_PINS';
const STALE_REVISION_CODE = 'LWC_STALE_REVISION';

const FILE_VIEW_FULL_FILE = 'FULL_FILE';
const FILE_VIEW_METHOD_MERGE = 'METHOD_MERGE';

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
        this._invalidateLocalContext();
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
        this._invalidateLocalContext();
    }

    @api sourceBranch;
    @api destinationBranch;

    /** When true, parent hydration blocked automatic session recreation. */
    @api suppressAutoSessionCreate = false;

    /** Read-only inspection of a completed publication — no auto session/create/preview. */
    @api inspectionMode = false;

    /** Session id to resume when inspectionMode is true. */
    @api resumeSessionId;

    /** Parent lifecycle guard — blocks Git publish/revert during validation or deploy. */
    @api blockGitMutations = false;

  _apexMergeBindingVersion;

    _eligibleBundles = [];

    @api
    get eligibleBundles() {
        return this._eligibleBundles;
    }

    set eligibleBundles(value) {
        this._eligibleBundles = Array.isArray(value) ? value : [];
        this._invalidateLocalContext();
    }

    @track bundleRows = [];
    @track sessionStatus;
    @track sessionRevision;
    @track previewIdentity;
    @track readiness;
    @track sessionError;
    @track selectedFileKey;
    @track selectedDeclarationId;
    @track selectedFileViewMode = FILE_VIEW_FULL_FILE;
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
    @track persistState = 'none';
    @track persistError = null;
    @track publishConfirmVisible = false;
    @track revertConfirmVisible = false;
    @track completionEmitted = false;

    lwcMergeSessionId;
    _sessionBundles = [];
    _contextToken = 0;
    _sessionInitPromise = null;
    _mutationInFlight = false;
    _persistInFlight = false;
    _completionContextKey = null;
    _fileContentRequestSeq = 0;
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
            return 'Generate a preview to load server readiness.';
        }
        if (this.isSessionSealed) {
            return 'Session is sealed; resolve publish or revert controls below.';
        }
        return this.readiness.readyToSeal === true
            ? 'Server reports ready to seal.'
            : 'Server reports additional work before seal.';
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
            changedPathCount: changed,
            integrityDigest: this.sealedIntegrityDigest
        });
    }

    get revertConfirmLines() {
        return buildRevertConfirmLines();
    }

    get publishEligibilityAssessment() {
        if (!this.livePublication) {
            return { eligible: false, reasons: ['missing_publication'] };
        }
        return assessLivePublishCompletionEligibility(
            {
                success: true,
                idempotent: this.livePublication.idempotent === true,
                publication: this.livePublication
            },
            this._liveCompletionAssessmentOptions()
        );
    }

    get publicationStatusLabel() {
        const pub = this.publicationDisplay;
        if (!pub) {
            return 'Not published';
        }
        const parts = [
            `Publish: ${pub.publishState || PUBLISH_STATE.NOT_PUBLISHED}`
        ];
        if (pub.revertState && pub.revertState !== REVERT_STATE.NOT_REVERTED) {
            parts.push(`Revert: ${pub.revertState}`);
        }
        if (pub.publishedCommitSha) {
            parts.push(`Commit ${pub.publishedCommitSha}`);
        }
        return parts.join(' · ');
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
        return this.completionEmitted && this.persistState === 'success';
    }

    get showPublishPersistenceRetry() {
        return (
            this.publishEligibilityAssessment.eligible === true &&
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
            this.isSessionSealed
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

    get showFileViewTabs() {
        const file = this.selectedFile;
        return Boolean(
            file &&
                (file.isMethodMerge ||
                    file.methodMergePreview?.declarations?.length)
        );
    }

    get isFullFileViewActive() {
        return this.selectedFileViewMode !== FILE_VIEW_METHOD_MERGE;
    }

    get isMethodMergeViewActive() {
        return this.selectedFileViewMode === FILE_VIEW_METHOD_MERGE;
    }

    get fullFileViewTabClass() {
        return this.isFullFileViewActive
            ? 'lwc-file-view-tab lwc-file-view-tab_active'
            : 'lwc-file-view-tab';
    }

    get methodMergeViewTabClass() {
        return this.isMethodMergeViewActive
            ? 'lwc-file-view-tab lwc-file-view-tab_active'
            : 'lwc-file-view-tab';
    }

    get showDeclarationMergePanel() {
        const file = this.selectedFile;
        if (!file || !this.isMethodMergeViewActive) {
            return false;
        }
        return Boolean(
            file.isMethodMerge ||
                file.resolutionStatus === RESOLUTION_STATUS.METHOD_MERGE_REQUIRED ||
                file.methodMergePreview
        );
    }

    get showFullFileComparisonPanel() {
        return Boolean(this.selectedFile && this.isFullFileViewActive);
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

    get showAuthoritativeProposedPanel() {
        const presentation = this.fileContentPresentation;
        if (!presentation) {
            return false;
        }
        if (presentation.proposedAvailable) {
            return true;
        }
        return Boolean(presentation.proposedMessage);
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

    get showComposedJavascriptPreview() {
        if (this.fileContentPresentation?.proposedAvailable) {
            return true;
        }
        const content = this.methodMergeSummary?.composedContent;
        return typeof content === 'string' && content.length > 0;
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

    handleRecreateSession() {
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

    handleOpenPublishConfirm() {
        this.publishConfirmVisible = true;
        this.revertConfirmVisible = false;
    }

    handleCancelPublishConfirm() {
        this.publishConfirmVisible = false;
    }

    handleConfirmPublish() {
        this.publishConfirmVisible = false;
        void this._publishSession();
    }

    handleOpenRevertConfirm() {
        this.revertConfirmVisible = true;
        this.publishConfirmVisible = false;
    }

    handleCancelRevertConfirm() {
        this.revertConfirmVisible = false;
    }

    handleConfirmRevert() {
        this.revertConfirmVisible = false;
        void this._revertPublication();
    }

    handleRetryPersistence() {
        void this._persistManifestToSalesforce();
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
        this.selectedFileKey = event.currentTarget.dataset.fileKey;
        this.selectedDeclarationId = null;
        this.selectedFileViewMode = FILE_VIEW_FULL_FILE;
        this.wholeFileConfirmVisible = false;
        this._lastContentLoadedFileKey = null;
        this._ensureDefaultDeclarationSelection();
        this._rebuildBundleRows();
    }

    handleSelectFullFileView() {
        this.selectedFileViewMode = FILE_VIEW_FULL_FILE;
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

        const token = this._contextToken;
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

                this.lwcMergeSessionId = sessionId;
                this.sessionRevision = payload.revision ?? this.sessionRevision;
                this.sessionStatus = payload.status;
                this.sessionExpired = false;
                this._announce('LWC merge session created.');
            } catch (error) {
                if (token === this._contextToken) {
                    this.sessionError = extractUserMessage(
                        error?.body,
                        'Unable to create LWC merge session.'
                    );
                }
            } finally {
                if (token === this._contextToken) {
                    this.isCreatingSession = false;
                }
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
            if (token === this._contextToken) {
                this.isPreviewing = false;
                this._mutationInFlight = false;
            }
        }
    }

    async _refreshSessionRead() {
        if (!this.hasSession || this._mutationInFlight) {
            return;
        }

        const token = this._contextToken;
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
            if (token === this._contextToken) {
                this.isPreviewing = false;
            }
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
            this.selectedFileViewMode = FILE_VIEW_FULL_FILE;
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
    }

    _resetPublicationLifecycleState() {
        this.sealedManifest = null;
        this.sealedIntegrityDigest = null;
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
            sealedIntegrityDigest: this.sealedIntegrityDigest,
            lwcManifestId,
            activeSessionId: this.lwcMergeSessionId,
            responseSessionId: payload?.lwcMergeSessionId
        };
    }

    _dispatchGitMutationPending(operation = 'revert') {
        this.dispatchEvent(
            new CustomEvent('lwmergegitmutationpending', {
                detail: {
                    comparisonId: this.comparisonId,
                    deploymentPlanId: this.deploymentPlanId,
                    lwcMergeSessionId: this.lwcMergeSessionId,
                    operation
                }
            })
        );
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
        this.livePublication = {
            ...publication,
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
        this._mutationInFlight = true;
        this.isPublishing = true;
        this.sessionError = null;
        this._clearUncertainPublicationFlags();
        this.persistState = 'none';
        this.persistError = null;
        this.completionEmitted = false;

        const body = { expectedRevision: this.sessionRevision };
        if (this.sealedIntegrityDigest) {
            body.integrityDigest = this.sealedIntegrityDigest;
        }
        const requestJson = JSON.stringify(body);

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
            if (isPublicationBlockedByAuth(payload)) {
                this.publishBlockedMessage = extractUserMessage(
                    payload,
                    'Production Git publication is not authorized.'
                );
                this._toast('Publication blocked', this.publishBlockedMessage, 'error');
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
                return;
            }

            this._applyPublicationFromMutation(payload);
            this._completionContextKey = contextKey;

            const assessment = assessLivePublishCompletionEligibility(
                payload,
                this._liveCompletionAssessmentOptions(payload)
            );
            if (isHistoricalIdempotentEvidence(payload, this.livePublication)) {
                this.publicationUncertainMessage =
                    'Idempotent publication response uses historical evidence; completion requires fresh remote verification.';
                this._toast('Historical publication', this.publicationUncertainMessage, 'warning');
                return;
            }

            if (!assessment.eligible) {
                const reason = publicationEligibilityReasonText(assessment.reasons);
                if (
                    assessment.reasons.includes('publish_outcome_unknown') ||
                    assessment.reasons.includes('current_paths_unverified')
                ) {
                    this.publicationUncertainMessage = reason;
                    this._toast('Publication verification', reason, 'warning');
                } else {
                    this._toast('Publication incomplete', reason, 'warning');
                }
                return;
            }

            this._announce('Git publication verified; saving Salesforce manifest.');
            await this._persistManifestToSalesforce({ token, contextKey });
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

        const token = this._contextToken;
        this._mutationInFlight = true;
        this.isReverting = true;
        this.sessionError = null;
        this._dispatchGitMutationPending('revert');

        const requestJson = JSON.stringify({
            expectedRevision: this.sessionRevision
        });

        try {
            const raw = await revertLwcMergePublication({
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
                if (isMutationTransportUncertain(payload)) {
                    this.publicationUncertainMessage = extractUserMessage(
                        payload,
                        'Revert outcome is uncertain; Git may have changed.'
                    );
                    this._dispatchPublicationInvalidated({
                        reason: 'revert_outcome_unknown',
                        transportUncertain: true
                    });
                } else {
                    this._handleMutationFailure(payload);
                }
                return;
            }

            this._applyPublicationFromMutation(payload);

            if (!isRevertResponseConfirmed(payload)) {
                this.publicationUncertainMessage =
                    'Revert response did not establish a verified REVERTED state.';
                this._dispatchPublicationInvalidated({
                    reason: 'revert_unverified',
                    revertUnverified: true
                });
                return;
            }

            this._invalidateCompletionAfterRevert();
            this._announce('Git publication reverted.');
            await this._persistManifestToSalesforce({
                token,
                contextKey: this._operationContextKey(),
                afterRevert: true
            });
        } catch (error) {
            if (token === this._contextToken) {
                const parsed = parseControllerJson(error?.body);
                if (isMutationTransportUncertain(parsed || error?.body)) {
                    this.publicationUncertainMessage =
                        'Revert transport failed before outcome was confirmed.';
                    this._dispatchPublicationInvalidated({
                        reason: 'revert_transport_uncertain',
                        transportUncertain: true
                    });
                } else {
                    this._handleMutationFailure(error?.body || error);
                }
            }
        } finally {
            if (token === this._contextToken) {
                this.isReverting = false;
                this._mutationInFlight = false;
            }
        }
    }

    async _persistManifestToSalesforce(options = {}) {
        const token = options.token ?? this._contextToken;
        const contextKey = options.contextKey ?? this._completionContextKey;

        if (!this.lwcMergeSessionId || this._persistInFlight) {
            return;
        }
        if (token !== this._contextToken) {
            return;
        }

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
            if (token !== this._contextToken || contextKey !== this._operationContextKey()) {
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
                return;
            }

            this.persistState = 'success';
            if (!options.afterRevert) {
                this._maybeEmitCompletion(token, contextKey);
            }
        } catch (error) {
            if (token === this._contextToken) {
                this.persistState = 'failure';
                this.persistError = extractUserMessage(
                    error?.body,
                    'Unable to save LWC merge manifest.'
                );
                this._toast('Salesforce persistence', this.persistError, 'error');
            }
        } finally {
            if (token === this._contextToken) {
                this.isPersisting = false;
                this._persistInFlight = false;
            }
        }
    }

    _maybeEmitCompletion(token, contextKey) {
        if (this.completionEmitted || this.inspectionMode === true) {
            return;
        }
        if (token !== this._contextToken || contextKey !== this._operationContextKey()) {
            return;
        }
        const assessment = assessLivePublishCompletionEligibility(
            {
                success: true,
                publication: this.livePublication,
                idempotent: this.livePublication?.idempotent,
                lwcMergeSessionId: this.lwcMergeSessionId
            },
            this._liveCompletionAssessmentOptions()
        );
        if (!assessment.eligible || this.persistState !== 'success') {
            return;
        }

        const pub = this.livePublication;
        const eventNonce = `${this.lwcMergeSessionId}:${pub.publishState}:${this.persistState}`;

        this.dispatchEvent(
            new CustomEvent('lwmergecomplete', {
                detail: buildLwcMergeCompleteEventDetail({
                    comparisonId: this.comparisonId,
                    deploymentPlanId: this.deploymentPlanId,
                    lwcMergeSessionId: this.lwcMergeSessionId,
                    sealedManifest: this.sealedManifest,
                    publication: pub,
                    salesforcePersistenceConfirmed: true,
                    eventNonce
                })
            })
        );
        this.completionEmitted = true;
        this._announce('LWC merge publication completed and persisted.');
    }

    _dispatchPublicationInvalidated(extra = {}) {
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

    _invalidateCompletionAfterRevert() {
        this._dispatchPublicationInvalidated({
            reason: 'revert_confirmed',
            revertState: REVERT_STATE.REVERTED
        });
        this.persistState = 'none';
        this.persistError = null;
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
            this.sessionRevision = payload.revision;
        }
        this.sessionStatus = payload.status || this.sessionStatus;
        this.previewIdentity = payload.previewIdentity || this.previewIdentity;
        this.readiness = payload.readiness || this.readiness;

        if (payload.publication) {
            this.sessionPublicationPublic = payload.publication;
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

        if (
            this.hasPreview &&
            this.selectedFileKey &&
            this.selectedFileKey !== this._lastContentLoadedFileKey &&
            !this.isLoadingFileContent
        ) {
            this._lastContentLoadedFileKey = this.selectedFileKey;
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
        this.isCreatingSession = true;
        this.sessionError = null;
        this.lwcMergeSessionId = sessionId;
        this.completionEmitted = true;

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
                this.livePublication = publication;
                this.sessionPublicationPublic = publication;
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
            if (token === this._contextToken) {
                this.isCreatingSession = false;
            }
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
            if (
                token === this._contextToken &&
                seq === this._fileContentRequestSeq
            ) {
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

    _invalidateLocalContext() {
        this._contextToken += 1;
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
            completionEmitted: this.completionEmitted
        };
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