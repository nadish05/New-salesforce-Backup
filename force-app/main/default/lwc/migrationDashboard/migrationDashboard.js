import { LightningElement, track, wire } from 'lwc';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';

import {
    buildCuratedSupportBundleValidationContext,
    measureSupportBundleRequestSize
} from './supportBundleContextCuration';

import {
    buildAiResolutionTransportContext,
    measureAiResolutionRequestSize
} from './aiResolutionTransportContext';

import { mapPhase2aExplanationDisplay } from './aiResolutionPhase2aDisplay';

import {
    buildLatestPlanLifecycleLookup,
    resolveLatestPlanLifecycle
} from './deploymentItemLifecycle';

import {
    BULK_INTENT_OPTIONS,
    buildBulkChangeTypeActions,
    getBulkIntentTargetIds
} from './bulkDeploymentIntent';

import {
    buildMergeScopeKey,
    getEligibleApexMergeRecords,
    requiresApexMergePhase
} from './apexMergeEligibility';

import {
    buildEligibleLwcBundles,
    buildLwcMergeScopeKey,
    requiresLwcMergePhase
} from './lwcMergeEligibility';

import {
    assessPersistedLwcManifestHydration,
    isAnyMergeGateActiveState,
    isLwcDeployExecutionBlocked,
    isLwcDeploymentValidationBlocked,
    isLwcMergeGateActiveState,
    isLwcSourceValidationBlocked,
    LWC_ACTION_BLOCK_REASON,
    mergeStepSummaries,
    resolveLwcDeployActionBlockReason,
    resolveLwcValidationActionBlockReason,
    shouldShowLwcMergeWorkspace,
    shouldSuppressLwcAutoSession,
    validateLwcMergeCompleteEventDetail,
    canShowViewApexMergeAction,
    canShowViewLwcMergeAction,
    isLwcGitMutationBlockedByLifecycle
} from './lwcMergeDashboardGates';

import {
    buildParticipationDecisionScopeKey,
    formatParticipationSummaryLine,
    isParticipationDecisionScopeStale,
    isStage4ParticipationUnresolved,
    resolveInitialStage4AfterPlanCreate,
    resolveParticipationConfirmation,
    resolvePostApexMergeRouting,
    resolvePrimaryParticipationActionLabel,
    shouldMountApexMergeWorkspace,
    shouldShowStage4ParticipationPanel
} from './mergeParticipationModel';

import {
    assessApexAbandonmentEligibility,
    assessLwcAbandonmentEligibility,
    isActiveMergeWorkspaceDetailStale,
    isStaleMergeWorkspaceEvent,
    resolvePostAbandonmentRouting
} from './mergeAbandonmentModel';

import {
    buildPersistedParticipationRecord,
    mergeParticipationIntoReviewPayload,
    normalizeActiveMergeSessionId,
    parseParticipationFromReviewJson,
    resolveHydratedActiveMergeSessionIdentity
} from './mergeParticipationPersistence';

import { resolveStage4HydrationPrecedence } from './mergeParticipationHydration';
import {
    normalizeServerIntentHydration,
    buildRecoveryVerificationFromIntent
} from './publicationIntentPersistence';
import {
    clearOrphanedPublicationRecoveryFields,
    shouldShowPublicationRecoveryPanel
} from './publicationRecoveryModel';

import {
    applyLwcFieldsToDeploymentPackage,
    assessDeploymentPackageLwcAdmission,
    buildDeploymentBindingMetadata,
    buildMetadataScopeFingerprint,
    buildValidationStartContext,
    embedBindingMetadataInValidationSnapshot,
    evaluateAuthoritativeLwcValidationBinding,
    isLwcActualDeployBlockedState,
    isLwcValidationBindingStaleForDeployState,
    shouldEstablishLwcValidationBinding,
    validationStartContextMatchesActivePlan,
    validationStartContextMatchesLivePublication
} from './lwcMergeDeploymentBinding';

import {
    applyPreparedSourceHandoff,
    mergePhaseSkipped,
    readPreparedShaFromApexManifest,
    readPreparedShaFromLwcEnvelope,
    resolvePreparedSourceCommitSha,
    isSimplifiedLwcEnvelopeComplete
} from './preparedSourceHandoff';

import {
    applyApexManifestHydration,
    buildApexRevertManifestPersistenceKey,
    buildRemergeApexTransition,
    buildSupersededApexManifestPatch,
    canExecuteApexRemergeTransition,
    canShowRemergeApexAction,
    isApexRecreationBlockedByRevertManifestPersistence,
    decorateLwcHistoricalCompletion,
    resolveHistoricalApexMergeSessionId,
    shouldPreserveLwcOnPostApexCompletion,
    shouldPreserveSurvivingLwcOnApexRemergeBinding,
    supersedeLwcLiveCompletionEvidence
} from './apexPublicationLifecycle';

import {
    buildCombinedSourceRecoveryPersistence,
    buildCombinedSourceRecoveryTransport,
    formatCombinedSourceVerificationFailureMessage,
    isCombinedSourceRecoveryGrantActive,
    isCombinedSourceRecoveryGrantExpired,
    readCombinedSourceRecoveryRecord,
    readHistoricalLwcPublicationCommitSha,
    requiresCombinedSourceRecoveryVerification,
    validateCombinedSourceVerificationResponse
} from './combinedSourceRecovery';

import {
    buildConfirmedRevertGuidanceMessage,
    buildRestoredSourceAdmissionContext,
    isOrdinaryCommitPinDeploymentEligible,
    isRestoredSourceDeploymentEligible,
    resolveLwcRestoredSourceRole,
    RESTORED_SOURCE_ROLE,
    applyDeploymentPackageSourceTransport,
    applyRestoredSourceAdmissionToDeploymentPackage
} from './restoredSourceAdmission';

import {
    assessPersistedRestoredSourceRevertPlan,
    buildReloadParticipationMarkerPatch,
    buildRestoredSourceSessionRecoveryVerification,
    readPersistedLwcPublicationRevertState
} from './restoredSourceReloadRecovery';

import { buildGitRevertVerificationEvidence } from 'c/gitWorkspaceContract';

import readApexMergeSessionForRecovery
from '@salesforce/apex/ApexMergeController.readApexMergeSessionForRecovery';
import readLwcMergeSessionForRecovery
from '@salesforce/apex/LwcMergeController.readLwcMergeSessionForRecovery';

import {
    formatAsyncOperationStartFailureMessage,
    isAsyncValidationStartAccepted,
    shouldUseCommittedDeploymentAdmission
} from './deploymentTransportEligibility';

import {
    attachPageLayoutsToObjectGroup,
    buildUnlinkedLayoutFiles,
    extractLayoutParentObject,
    getLayoutBaseName,
    isLayoutRecord,
    recordMatchesSearch
} from './layoutObjectGrouping';

import {
    extractMetadataNameFromComparisonFile,
    isObjectFolderMetadataPath
} from './objectMetadataIdentity';

import {
    buildFlowSelectionTransport,
    enrichFlowComparisonRow,
    resolveFlowCategoryBucket,
    resolveFlowDeploymentMetadataName,
    resolveFlowDisplayName,
    resolveFlowPlannerKey
} from './flowVersionIdentity';

import {
    SOURCE_VALIDATION_CONTINUE_MESSAGE,
    isCoverageOnlySourceValidationFailure,
    isStage5ContinuableAfterCoverageFailure,
    resolveStage5Class,
    resolveStage5StatusClass,
    resolveStage5StatusLabel,
    shouldShowSourceValidationContinueHint
} from './sourceValidationContinuation';

import {
    resolveStage6Active,
    resolveStage6Complete,
    shouldApplyCompletedRollbackHydration
} from './stage6Lifecycle';

import BACKEND_BASE_URL
from '@salesforce/label/c.Backend_Base_URL';

import updateIntent
from '@salesforce/apex/DeploymentController.updateIntent';

import checkBackendConnection
from '@salesforce/apex/BackendController.checkBackendConnection';

import getConnectedOrgs
from '@salesforce/apex/ConnectedOrgController.getConnectedOrgs';

import getOAuthUrl
from '@salesforce/apex/BackendController.getOAuthUrl';

import getLatestOAuthResult
from '@salesforce/apex/ConnectedOrgController.getLatestOAuthResult';

import saveConnectedOrg
from '@salesforce/apex/ConnectedOrgController.saveConnectedOrg';

import getOrgDetails
from '@salesforce/apex/ConnectedOrgController.getOrgDetails';

import startMigration 
from '@salesforce/apex/BackendController.startMigration';

import startComparisonMigration
from '@salesforce/apex/BackendController.startComparisonMigration';

import saveComparison
from '@salesforce/apex/MetadataComparisonController.saveComparison';

import getComparisons
from '@salesforce/apex/MetadataComparisonController.getComparisons';

import getComparisonDetails
from '@salesforce/apex/MetadataComparisonController.getComparisonDetails';

import updateMigrationStatus
from '@salesforce/apex/MetadataComparisonController.updateMigrationStatus';

import compareBranches
from '@salesforce/apex/BackendController.compareBranches';

import compareUserLicenses
from '@salesforce/apex/BackendController.compareUserLicenses';

import {
    LICENSE_COMPARISON_TABLE_COLUMNS,
    buildLicenseComparisonDisplay,
    parseLicenseComparisonJson
} from './userLicenseComparisonPresentation';

import {
    applyValidationRequestOptions,
    buildDeploymentValidationScopeDisplay
} from './deploymentValidationScopePresentation';

import {
    applyProfileOnlyMinimalPackageOptions,
    buildGeneratedPackageSizeDisplay,
    evaluateProfileOnlyMinimalPackageEligibility,
    resolveProfileOnlyMinimalPackageForRequest,
    shouldResetProfileOnlyMinimalPackageEnabled,
    resolveStage5ValidationDeploymentPackage,
    buildProfileOnlyValidationBlockedMessage
} from './profileOnlyMinimalPackagePresentation';

import { buildProfilePermissionSanitizationDisplay, DISABLED_PERMISSION_DEPENDENCY_FOOTNOTE } from './profilePermissionSanitizationPresentation';

import {
    bindingContextMatches,
    buildBoundDeployBindingContext,
    canRetainBoundDeployBinding,
    interpretBoundDeployResponse
} from './profileOnlyBoundDeployPresentation';

import saveComparisonResults
from '@salesforce/apex/MetadataComparisonController.saveComparisonResults';

import getComparisonResults
from '@salesforce/apex/MetadataComparisonController.getComparisonResults';

import getDifferenceReport
from '@salesforce/apex/BackendController.getDifferenceReport';

import getMigrationStatus
from '@salesforce/apex/BackendController.getMigrationStatus';

import createDeploymentPlan
from '@salesforce/apex/DeploymentPlanController.createDeploymentPlan';

import getLatestDeploymentPlanId
from '@salesforce/apex/DeploymentPlanController.getLatestDeploymentPlanId';

import getLatestDeploymentPlanState
from '@salesforce/apex/DeploymentPlanController.getLatestDeploymentPlanState';

import getDeploymentLifecycleItems
from '@salesforce/apex/DeploymentPlanController.getDeploymentLifecycleItems';

import updateLatestDeploymentItemStatuses
from '@salesforce/apex/DeploymentPlanController.updateLatestDeploymentItemStatuses';

import saveLatestReviewSnapshot
from '@salesforce/apex/DeploymentPlanController.saveLatestReviewSnapshot';

import saveLatestSourceValidationSnapshot
from '@salesforce/apex/DeploymentPlanController.saveLatestSourceValidationSnapshot';

import saveLatestDeploymentValidationSnapshot
from '@salesforce/apex/DeploymentPlanController.saveLatestDeploymentValidationSnapshot';

import saveLatestApexMergeManifest
from '@salesforce/apex/DeploymentPlanController.saveLatestApexMergeManifest';

import readPublicationIntentHydration
from '@salesforce/apex/PublicationIntentPersistenceService.readPublicationIntentHydration';
import completeLwcPublicationIntentRecovery
from '@salesforce/apex/PublicationRecoveryService.completeLwcPublicationIntentRecovery';
import completeApexPublicationIntentRecovery
from '@salesforce/apex/PublicationRecoveryService.completeApexPublicationIntentRecovery';
import prepareDeploymentAdmission
from '@salesforce/apex/DeploymentAdmissionService.prepareDeploymentAdmission';
import dispatchValidationWithCommittedAdmission
from '@salesforce/apex/DeploymentAdmissionService.dispatchValidationWithCommittedAdmission';
import dispatchDeployWithCommittedAdmission
from '@salesforce/apex/DeploymentAdmissionService.dispatchDeployWithCommittedAdmission';
import dispatchSourceValidationWithCommittedAdmission
from '@salesforce/apex/DeploymentAdmissionService.dispatchSourceValidationWithCommittedAdmission';
import dispatchBoundDeployWithCommittedAdmission
from '@salesforce/apex/DeploymentAdmissionService.dispatchBoundDeployWithCommittedAdmission';
import releaseAdmissionAfterAuthoritativeAsyncStatus
from '@salesforce/apex/DeploymentAdmissionService.releaseAdmissionAfterAuthoritativeAsyncStatus';
import verifyCombinedDeploymentSource
from '@salesforce/apex/CombinedSourceVerificationService.verifyCombinedDeploymentSource';

import getDeploymentReview
from '@salesforce/apex/DeploymentReviewController.getDeploymentReview';

import GITHUB_REPO_URL
from '@salesforce/label/c.GitHub_Repo_URL';

import validateSource
from '@salesforce/apex/SourceValidationController.validateDeployment';

import startDeploymentValidation
from '@salesforce/apex/DeploymentValidationController.startValidation';

import deployBoundValidation
from '@salesforce/apex/DeploymentValidationController.deployBoundValidation';

import getValidationStatus
from '@salesforce/apex/DeploymentValidationController.getValidationStatus';

import saveDeploymentHistory
from '@salesforce/apex/DeploymentHistoryController.saveDeploymentHistory';

import getLatestRollbackContext
from '@salesforce/apex/DeploymentHistoryController.getLatestRollbackContext';

import startRollbackAsync
from '@salesforce/apex/DeploymentRollbackController.startRollbackAsync';

import getRollbackStatus
from '@salesforce/apex/DeploymentRollbackController.getRollbackStatus';

import {
    formatManualRollbackItemsForDisplay,
    parseRollbackResponse
} from './rollbackResponse';

import getAiAdvisor
from '@salesforce/apex/AiAdvisorController.getAiAdvisor';

import resolveWithAi
from '@salesforce/apex/DeploymentAiResolutionController.resolveWithAi';

import createSupportBundle
from '@salesforce/apex/DeploymentSupportBundleController.createSupportBundle';

export default class MigrationDashboard extends LightningElement {

    // ─── PHASE 1: Navigation State ──────────────────────────────────────
    // Default changed from 'home' to 'comparison'.
    // Home view removed. Backup accessible via nav tab.
    currentView = 'comparison';

    get isBackupView() {
        return this.currentView === 'backup';
    }

    get isComparisonView() {
        return this.currentView === 'comparison';
    }

    // PHASE 1: Nav tab CSS classes
    get comparisonTabClass() {
        return this.currentView === 'comparison'
            ? 'ws-nav-tab ws-nav-tab--active'
            : 'ws-nav-tab';
    }

    get backupTabClass() {
        return this.currentView === 'backup'
            ? 'ws-nav-tab ws-nav-tab--active'
            : 'ws-nav-tab';
    }

    goToBackup() {
        this.currentView = 'backup';
    }

    goToComparison() {
        if (this.isRetrievalInProgress) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Metadata Retrieval in Progress',
                    message:
                        'Please wait until metadata retrieval finishes before changing workspace context.',
                    variant: 'info',
                    mode: 'dismissable'
                })
            );
            return;
        }
        this.currentView = 'comparison';
        this.selectedComparison = '';
        this.selectedComparisonRecord = null;
        this.savedComparisonResults = [];
        this.groupedComparisonResults = [];
        this.filterDeploymentIntent = 'ALL';
        this.filterChangeType = 'ALL';
        this.filterMetadataType = 'ALL';
        this.filterLifecycleStatus = 'ALL';
    }

    // Thin wrapper — calls original handleComparisonChange (unchanged)
    handleComparisonSelect(event) {
        this.handleComparisonChange(event);
    }
    // ────────────────────────────────────────────────────────────────────


    // ─── PHASE 2: Stage Modal Flags ──────────────────────────────────────
    // Handlers unchanged (STEP 6). Stages 1–3 rail clicks still invoke these.
    isStage1ModalOpen = false;
    isStage2ModalOpen = false;
    isStage3ModalOpen = false;
    

    openStage1Modal()  { this.isStage1ModalOpen = true; }
    closeStage1Modal() { this.isStage1ModalOpen = false; }

    openStage2Modal()  { this.isStage2ModalOpen = true; }
    closeStage2Modal() {
        if (this.isRetrievalInProgress) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Metadata Retrieval in Progress',
                    message:
                        'The retrieval workspace stays open until metadata retrieval finishes.',
                    variant: 'info',
                    mode: 'dismissable'
                })
            );
            return;
        }
        this.isStage2ModalOpen = false;
    }

    openStage3Modal()  { this.isStage3ModalOpen = true; }
    closeStage3Modal() { this.isStage3ModalOpen = false; }

    
    // ────────────────────────────────────────────────────────────────────


    // ─── PHASE 1: Lifecycle Stage Navigation ─────────────────────────────
    // Navigation only — no backend calls, no validation.
    // Default 3 = Metadata Comparison (today's default workspace).
    activeLifecycleStage = 3;

    get isStage1Workspace() { return this.activeLifecycleStage === 1; }
    get isStage2Workspace() { return this.activeLifecycleStage === 2; }
    get isStage3Workspace() { return this.activeLifecycleStage === 3; }
    get isStage4Workspace() { return this.activeLifecycleStage === 4; }
    get isStage5Workspace() { return this.activeLifecycleStage === 5; }
    get isStage6Workspace() { return this.activeLifecycleStage === 6; }

    /**
     * Stage 4 unlock — requires an existing deployment plan Id.
     * Reuses currentDeploymentPlanId set by handleCreateDeploymentPlan.
     */
    get canOpenStage4() {
        return !!this.currentDeploymentPlanId;
    }

    /**
     * Stage 5 unlock — Source Validation Overall + Quality Gate both PASS.
     * Reuses overallSourceValidationStatus (derived from sourceValidationData).
     */
    get canOpenStage5() {
        return this.overallSourceValidationStatus === 'PASS';
    }

    /**
     * Rail click — guided lifecycle navigation.
     * Stages 1–3: open existing action modals (handlers unmodified).
     * Stage 4: blocked with toast until a deployment plan exists.
     * Stages 5–6: navigation only (unchanged).
     */
    handleLifecycleStageClick(event) {
        const stage = parseInt(event.currentTarget.dataset.stage, 10);
        if (!(stage >= 1 && stage <= 6)) {
            return;
        }

        // Temporary UI lock — do not leave Metadata Retrieval while a run is active.
        if (this.isRetrievalInProgress && stage !== 2) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Metadata Retrieval in Progress',
                    message:
                        'Please wait until metadata retrieval finishes before navigating to another stage.',
                    variant: 'info',
                    mode: 'dismissable'
                })
            );
            return;
        }

        if (stage === 4 && !this.canOpenStage4) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Deployment Plan Required',
                    message:
                        'Please create a Deployment Plan from the Metadata Comparison stage before continuing.',
                    variant: 'warning'
                })
            );
            return;
        }

        if (stage >= 5 && this.isStage4ParticipationDecisionPending) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Merge preparation required',
                    message:
                        'Confirm whether to run Apex or LWC merge in Stage 4 before continuing.',
                    variant: 'warning',
                    mode: 'dismissable'
                })
            );
            this.activeLifecycleStage = 4;
            return;
        }

        if (stage >= 5 && this.isAnyMergeGateActive) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Merge required',
                    message:
                        'Complete required Apex and/or LWC merge in Stage 4 before continuing.',
                    variant: 'warning',
                    mode: 'dismissable'
                })
            );
            this.activeLifecycleStage = 4;
            this.stage4SubPhase = 'MERGE';
            return;
        }

        this.activeLifecycleStage = stage;

        if (stage === 1) {
            this.openStage1Modal();
        } else if (stage === 2) {
            this.openStage2Modal();
        } else if (stage === 3) {
            if (!this.compareCompleted) {
                this.openStage3Modal();
            }
        }
    }
    // ────────────────────────────────────────────────────────────────────


    // ─── PHASE 2: Lifecycle Stage State Getters ──────────────────────────
    // All derived from existing state — no new Apex, no mutations.

    // Stage 1 active when a comparison is loaded
    get stage1Active() {
        return !!this.selectedComparisonDetails;
    }

    // Stage 1 complete when comparison details are loaded (orgs are identified)
    get stage1Complete() {
        return !!this.selectedComparisonDetails;
    }

    // Stage 2 active when stage 1 is complete
    get stage2Active() {
        return this.stage1Complete;
    }

    // Stage 2 complete when both orgs retrieved
    get stage2Complete() {
        return this.sourceMigrationCompleted && this.destinationMigrationCompleted;
    }

    // Stage 3 active when both orgs have been retrieved (stage 2 complete)
    get stage3Active() {
        return this.stage2Complete;
    }

    // Stage 3 complete when compare has been run
    get stage3Complete() {
        return this.compareCompleted;
    }

    // Stage 4: workflow progress from deployment plan existence (not active workspace)
    get stage4Active() {
        return this.canOpenStage4;
    }

    // Stage 4 COMPLETE when Source Validation Overall + Quality Gate PASS
    get stage4Complete() {
        return this.canOpenStage5;
    }

    // Stage 5 READY when Stage 4 source validation has passed
    get stage5Active() {
        return this.canOpenStage5;
    }

    /**
     * Canonical successful check-only deployment validation signal — the same
     * backend field the Ready for Deployment CTA gate reads. Enterprise summary
     * status, failure counts, and readiness reports are not substitutes.
     * Lifecycle progress only: it does not grant permission to deploy.
     */
    get isCheckOnlyValidationSuccessful() {
        return (
            this.deploymentValidationData?.checkOnlyDeployment?.success === true
        );
    }

    // Stage 5 COMPLETE only after successful check-only deployment validation
    get stage5Complete() {
        return this.isCheckOnlyValidationSuccessful;
    }

    get stage6Complete() {
        return resolveStage6Complete(
            this.deployCompleted,
            this.rollbackCompleted
        );
    }

    // Stage 6 READY once check-only validation succeeded, or while viewing it
    get stage6Active() {
        return resolveStage6Active({
            isCheckOnlyValidationSuccessful:
                this.isCheckOnlyValidationSuccessful,
            activeLifecycleStage: this.activeLifecycleStage,
            stage6Complete: this.stage6Complete
        });
    }

   

    // Stage disabled flags (for button disabled attribute)
    // Stages 1–3 unchanged except temporary retrieval lock on non–Stage 2 nodes.
    get stage1Disabled() {
        return !this.stage1Active || this.isRetrievalInProgress;
    }
    get stage2Disabled() { return !this.stage2Active; }
    get stage3Disabled() {
        return !this.stage3Active || this.isRetrievalInProgress;
    }
    get stage4Disabled() { return this.isRetrievalInProgress; }
    get stage5Disabled() { return this.isRetrievalInProgress; }
    get stage6Disabled() { return this.isRetrievalInProgress; }
    

    // Stage CSS classes — drives active / complete / idle appearance
    get stage1Class() { return this._stageClass(this.stage1Active, this.stage1Complete); }
    get stage2Class() { return this._stageClass(this.stage2Active, this.stage2Complete); }
    get stage3Class() { return this._stageClass(this.stage3Active, this.stage3Complete); }
    get stage4Class() { return this._stageClass(this.stage4Active, this.stage4Complete); }
    get stage5Continuable() {
        return isStage5ContinuableAfterCoverageFailure({
            isCoverageOnlyFailure: this.isCoverageOnlySourceValidationFailure,
            isRetrievalInProgress: this.isRetrievalInProgress,
            stage5Complete: this.stage5Complete,
            stage5Active: this.stage5Active
        });
    }

    get stage5Class() {
        return resolveStage5Class({
            stage5Active: this.stage5Active,
            stage5Complete: this.stage5Complete,
            stage5Continuable: this.stage5Continuable
        });
    }
    get stage6Class() { return this._stageClass(this.stage6Active, this.stage6Complete); }
    

    _stageClass(active, complete) {
        if (complete) return 'lc-node lc-node--complete';
        if (active)   return 'lc-node lc-node--active';
        return 'lc-node lc-node--idle';
    }

    // Stage status label text
    get stage1StatusLabel() {
        if (this.stage1Complete) return 'Connected';
        if (this.stage1Active)   return 'Ready';
        return 'Pending';
    }

    get stage2StatusLabel() {
        if (this.stage2Complete) return 'Retrieved';
        if (this.stage2Active)   return 'In Progress';
        return 'Pending';
    }

    get stage3StatusLabel() {
        if (this.stage3Complete) return 'Complete';
        if (this.stage3Active)   return 'Ready';
        return 'Pending';
    }

    get stage4StatusLabel() {
        if (this.stage4Complete) return 'Complete';
        if (this.stage4Active)   return 'Ready';
        return 'Pending';
    }

    get stage5StatusLabel() {
        return resolveStage5StatusLabel({
            stage5Active: this.stage5Active,
            stage5Complete: this.stage5Complete,
            stage5Continuable: this.stage5Continuable
        });
    }

    get stage6StatusLabel() {
        if (this.stage6Complete) return 'Complete';
        if (this.stage6Active)   return 'Ready';
        return 'Pending';
    }

    

    // Stage status pill CSS classes
    get stage1StatusClass() { return this._statusClass(this.stage1Active, this.stage1Complete); }
    get stage2StatusClass() { return this._statusClass(this.stage2Active, this.stage2Complete); }
    get stage3StatusClass() { return this._statusClass(this.stage3Active, this.stage3Complete); }
    get stage4StatusClass() { return this._statusClass(this.stage4Active, this.stage4Complete); }
    get stage5StatusClass() {
        return resolveStage5StatusClass({
            stage5Active: this.stage5Active,
            stage5Complete: this.stage5Complete,
            stage5Continuable: this.stage5Continuable
        });
    }
    get stage6StatusClass() { return this._statusClass(this.stage6Active, this.stage6Complete); }
    

    _statusClass(active, complete) {
        if (complete) return 'lc-node-status lc-status--complete';
        if (active)   return 'lc-node-status lc-status--active';
        return 'lc-node-status lc-status--idle';
    }

    // Connector CSS — lights up when the downstream stage is active
    get connector1Class() {
        return this.stage2Active
            ? 'lc-connector lc-connector--active'
            : 'lc-connector';
    }

    get connector2Class() {
        return this.stage3Active
            ? 'lc-connector lc-connector--active'
            : 'lc-connector';
    }

    get connector3Class() {
        return this.stage4Active
            ? 'lc-connector lc-connector--active'
            : 'lc-connector';
    }

    get connector4Class() {
        return this.stage5Active
            ? 'lc-connector lc-connector--active'
            : 'lc-connector';
    }

    get connector5Class() {
        return this.stage6Active
            ? 'lc-connector lc-connector--active'
            : 'lc-connector';
    }

    
    // ────────────────────────────────────────────────────────────────────


    // ─── UI-ONLY: Lifecycle header badges ─────────────────────────────────
    // Purely derived from the stage completion getters and activeLifecycleStage
    // already defined above. No new state, no backend calls, no business logic.
    get completedStageCount() {
        return [
            this.stage1Complete,
            this.stage2Complete,
            this.stage3Complete,
            this.stage4Complete,
            this.stage5Complete,
            this.stage6Complete
        ].filter(Boolean).length;
    }

    get lifecycleCompletionPercent() {
        return Math.round((this.completedStageCount / 6) * 100);
    }

    get lifecycleCompletionLabel() {
        return `${this.lifecycleCompletionPercent}% Complete`;
    }

    get lifecyclePhaseLabel() {
        return `Phase ${this.activeLifecycleStage} Active`;
    }
    // ────────────────────────────────────────────────────────────────────


    // ═══════════════════════════════════════════════════════════════════
    // ALL EXISTING PROPERTIES AND METHODS BELOW — UNCHANGED
    // ═══════════════════════════════════════════════════════════════════

    @track orgOptions = [];

    @track responseMessage;

    selectedOrg;

    githubUrl = '';

    githubToken = '';

    environment = 'Production';

    orgDisplayName = '';

    comparisonName = '';

    sourceOrgId;

    destinationOrgId;

    comparisonOptions = [];

    selectedComparison;

    wiredComparisonResult;

    selectedComparisonDetails;

    sourceOrgName = '';

    destinationOrgName = '';

    sourceBranch = '';

    destinationBranch = '';

    backendStatus = '';

    sourceMigrationCompleted = false;

    destinationMigrationCompleted = false;

    showCompareButton = false;

    sourceStatusMessage = '';

    destinationStatusMessage = '';

    differentFiles = [];

    isComparing = false;

    isLoadingLicenseComparison = false;

    licenseComparisonError = null;

    licenseComparisonDisplay = null;

    licenseComparisonWarnings = [];

    activeLicenseComparisonTab = 'source';

    isLicenseComparisonPanelExpanded = true;

    licenseComparisonTableColumns = LICENSE_COMPARISON_TABLE_COLUMNS;

    groupedComparisonResults = [];

    savedComparisonResults = [];

    latestDeploymentItems = [];

    /**
     * In-flight updateIntent promises from _applyDeploymentIntentToRecords.
     * Create Deployment Plan waits on these because Apex reads the committed
     * Selected_For_Deployment__c values. Not a second persistence path.
     */
    _pendingIntentPersistence = new Set();

    /** Deploy / Ignore / Clear Selection (UI-only clear — not a persisted picklist value) */
    deploymentIntentOptions = [
        { label: 'Deploy', value: 'Deploy' },
        { label: 'Ignore', value: 'Ignore' },
        { label: 'Clear Selection', value: '__CLEAR__' }
    ];

    bulkDeploymentIntentOptions = BULK_INTENT_OPTIONS;

    showFileDetailsModal = false;

    selectedFile = null;

    showDiffModal = false;

    diffContent = '';

    differenceReport = null;

    showRawDiff = false;

    formattedDiff = [];

    isLoadingDiff = false;

    searchKeyword = '';

    /** Presentation-only Comparison Summary filters (do not mutate working copy). */
    filterDeploymentIntent = 'ALL';
    filterChangeType = 'ALL';
    filterMetadataType = 'ALL';
    filterLifecycleStatus = 'ALL';

    deploymentIntentFilterOptions = [
        { label: 'All', value: 'ALL' },
        { label: 'Deploy', value: 'Deploy' },
        { label: 'Ignore', value: 'Ignore' },
        { label: 'No Selection', value: 'No Selection' }
    ];

    changeTypeFilterOptions = [
        { label: 'All', value: 'ALL' },
        { label: 'New', value: 'NEW' },
        { label: 'Modified', value: 'MODIFIED' },
        { label: 'Deleted', value: 'DELETED' }
    ];

    lifecycleStatusFilterOptions = [
        { label: 'All', value: 'ALL' },
        { label: 'Validated', value: 'Validated' },
        { label: 'Deployed', value: 'Deployed' }
    ];

    /**
     * Presentation-only — Metadata Type options from current comparison data.
     * Labels include counts from savedComparisonResults.
     */
    get metadataTypeFilterOptions() {
        const counts = {};
        const records = this.savedComparisonResults || [];

        records.forEach((record) => {
            const type = this._resolveDisplayGroupType(record);
            if (!type) {
                return;
            }
            counts[type] = (counts[type] || 0) + 1;
        });

        const total = records.length;
        const typeOptions = Object.keys(counts)
            .sort((a, b) => a.localeCompare(b))
            .map((type) => ({
                label: `${type} (${counts[type]})`,
                value: type
            }));

        return [
            { label: `All (${total})`, value: 'ALL' },
            ...typeOptions
        ];
    }

    aiSummary;

    isGeneratingSummary = false;

    formattedAiSummary = '';

    aiExplanation = '';

    aiProviderName = '';

    /** Presentation-only — collapse state for AI executive report. */
    isAiSummaryReportExpanded = true;

    isGeneratingExplanation = false;

    selectedModel = 'gemini';

    compareCompleted = false;

    isNewComparisonModalOpen = false;

    isConnectOrgModalOpen = false;

    statusPollingInterval;

    activeMigrationType;

    isSourceRetrievalRunning = false;

    isDestinationRetrievalRunning = false;

    /** Bound reference for window beforeunload while retrieval is active. */
    _retrievalBeforeUnloadHandler;

    /**
     * Presentation lock — derived from existing retrieval running flags only.
     */
    get isRetrievalInProgress() {
        return (
            this.isSourceRetrievalRunning === true ||
            this.isDestinationRetrievalRunning === true
        );
    }

    get isComparisonSelectorDisabled() {
        return this.isRetrievalInProgress;
    }

    get isNewComparisonDisabled() {
        return this.isRetrievalInProgress;
    }

    get isConnectOrgDisabled() {
        return this.isRetrievalInProgress;
    }

    get isStage2CloseDisabled() {
        return this.isRetrievalInProgress;
    }


    @wire(getConnectedOrgs)
    wiredOrgs(result) {
        this.wiredOrgResult = result;
        const { data, error } = result;
        if (data) {
            this.orgOptions = data.map(org => {
                return {
                    label: org.Display_Name__c,
                    value: org.Id
                };
            });
        }
        if (error) {
            console.error(error);
        }
    }

    handleOrgChange(event) {
        this.selectedOrg = event.detail.value;
    }

    handleGithubRepoChange(event) {
        this.githubUrl = event.target.value;
    }

    handleGithubTokenChange(event) {
        this.githubToken = event.target.value;
    }

    handleOrgDisplayNameChange(event) {
        this.orgDisplayName = event.target.value;
    }

    handleComparisonNameChange(event) {
        this.comparisonName = event.target.value;
    }

    handleSourceOrgChange(event) {
        this.sourceOrgId = event.detail.value;
    }

    handleDestinationOrgChange(event) {
        this.destinationOrgId = event.detail.value;
    }

    handleStartMigration() {
        if (!this.selectedOrg) {
            alert('Please select an Org');
            return;
        }
        if (!this.githubUrl) {
            alert('Please enter GitHub Repository URL');
            return;
        }
        getOrgDetails({
            orgRecordId: this.selectedOrg
        })
        .then(orgDetails => {
            console.log('Org Details:', JSON.stringify(orgDetails));
            return startMigration({
                refreshToken: orgDetails.Refresh_Token__c,
                instanceUrl: orgDetails.Instance_URL__c,
                repoUrl: this.githubUrl
            });
        })
        .then(result => {
            console.log('Migration Response:', result);
            this.responseMessage = result;
        })
        .catch(error => {
            console.error(error);
            this.responseMessage = JSON.stringify(error);
        });
    }

    checkConnection() {
        checkBackendConnection()
            .then(result => {
                const response = JSON.parse(result);
                this.backendStatus = response.success ? 'Connected' : 'Disconnected';
            })
            .catch(() => {
                this.backendStatus = 'Disconnected';
            });
    }

    connectNewOrg() {
        if (!this.orgDisplayName) {
            alert('Please enter Connected Org Name');
            return;
        }
        localStorage.setItem('orgDisplayName', this.orgDisplayName);
        localStorage.setItem('orgEnvironment', this.environment);
        sessionStorage.removeItem('oauthSaved');
        getOAuthUrl({
            environment: this.environment
        })
        .then(result => {
            const response = JSON.parse(result);
            window.open(response.authUrl, '_self');
        })
        .catch(error => {
            console.error(error);
        });
    }

    saveLatestOAuthOrg() {
        getLatestOAuthResult()
            .then(result => {
                const response = JSON.parse(result);
                console.log('Display Name = ', this.orgDisplayName);
                return saveConnectedOrg({
                    orgId: response.data.orgId,
                    instanceUrl: response.data.instanceUrl,
                    refreshToken: response.data.refreshToken,
                    displayName: localStorage.getItem('orgDisplayName')
                });
            })
            .then(() => {
                alert('Connected Org Saved Successfully');
            })
            .catch(error => {
                console.error(error);
            });
    }

    get environmentOptions() {
        return [
            { label: 'Production', value: 'Production' },
            { label: 'Sandbox',    value: 'Sandbox' }
        ];
    }

    handleEnvironmentChange(event) {
        this.environment = event.detail.value;
    }

    connectedCallback() {
        const displayName = localStorage.getItem('orgDisplayName');
        if (displayName && !sessionStorage.getItem('oauthSaved')) {
            this.orgDisplayName = displayName;
            this.autoSaveOAuthOrg();
        }
    }

    disconnectedCallback() {
        this.stopValidationPolling();
        this.stopDeploymentPolling();
        this.stopRollbackPolling();
        this._clearRetrievalBeforeUnloadGuard();
    }

    _boundRetrievalBeforeUnload(event) {
        if (!this.isRetrievalInProgress) {
            return;
        }
        event.preventDefault();
        // Modern browsers show a generic confirmation; returnValue is required.
        event.returnValue = '';
    }

    _ensureRetrievalBeforeUnloadGuard() {
        if (this._retrievalBeforeUnloadHandler) {
            return;
        }
        this._retrievalBeforeUnloadHandler =
            this._boundRetrievalBeforeUnload.bind(this);
        window.addEventListener(
            'beforeunload',
            this._retrievalBeforeUnloadHandler
        );
    }

    _clearRetrievalBeforeUnloadGuard() {
        if (!this._retrievalBeforeUnloadHandler) {
            return;
        }
        window.removeEventListener(
            'beforeunload',
            this._retrievalBeforeUnloadHandler
        );
        this._retrievalBeforeUnloadHandler = null;
    }

    _markRetrievalRunning(type) {
        if (type === 'Source') {
            this.isSourceRetrievalRunning = true;
        } else if (type === 'Destination') {
            this.isDestinationRetrievalRunning = true;
        }
        this._ensureRetrievalBeforeUnloadGuard();
    }

    _clearRetrievalRunningFlags() {
        this.isSourceRetrievalRunning = false;
        this.isDestinationRetrievalRunning = false;
        this._clearRetrievalBeforeUnloadGuard();
    }

    autoSaveOAuthOrg() {
        getLatestOAuthResult()
            .then(result => {
                const response = JSON.parse(result);
                return saveConnectedOrg({
                    orgId: response.data.orgId,
                    instanceUrl: response.data.instanceUrl,
                    refreshToken: response.data.refreshToken,
                    displayName: localStorage.getItem('orgDisplayName')
                });
            })
            .then(() => {
                sessionStorage.setItem('oauthSaved', 'true');
                refreshApex(this.wiredOrgResult);
                this.dispatchEvent(
                    new ShowToastEvent({
                        title: 'Org Connected',
                        message: 'Salesforce org connected successfully.',
                        variant: 'success'
                    })
                );
                localStorage.removeItem('orgDisplayName');
                localStorage.removeItem('orgEnvironment');
            })
            .catch(error => {
                console.error(error);
            });
    }

    // Metadata Comparison Methods

    @wire(getComparisons)
    wiredComparisons(result) {
        this.wiredComparisonResult = result;
        const { data, error } = result;
        if (data) {
            this.comparisonOptions = data.map(comp => {
                return {
                    label: comp.Name,
                    value: comp.Id
                };
            });
        }
        if (error) {
            console.error(error);
        }
    }

    handleComparisonChange(event) {
        if (this.isRetrievalInProgress) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Metadata Retrieval in Progress',
                    message:
                        'Please wait until metadata retrieval finishes before switching comparisons.',
                    variant: 'info',
                    mode: 'dismissable'
                })
            );
            return;
        }

        this.selectedComparison = event.detail.value;
        this.compareCompleted = false;
        this._clearLicenseComparisonState();

        // CHANGE 3 — Clear stale AI state when switching comparisons
        this.aiSummary = '';
        this.formattedAiSummary = '';
        this.aiExplanation = '';
        this.aiProviderName = '';
        this.isGeneratingSummary = false;
        this.isGeneratingExplanation = false;

        // Comparison-scoped lifecycle: clear Stage 4–6 session state from prior comparison
        this._resetStage4To6SessionState();

        getComparisonDetails({
            comparisonId: this.selectedComparison
        })
        .then(result => {
            this.selectedComparisonDetails = result;
            this.sourceOrgName = result.Source_Org__r.Name;
            this.destinationOrgName = result.Destination_Org__r.Name;
            this.sourceBranch = result.Source_Branch__c || '';
            this.destinationBranch = result.Destination_Branch__c || '';
            this.sourceMigrationCompleted = result.Source_Status__c === 'Metadata Pushed';
            this.destinationMigrationCompleted = result.Destination_Status__c === 'Metadata Pushed';
            this.sourceStatusMessage = result.Source_Status__c;
            this.destinationStatusMessage = result.Destination_Status__c;
            this.showCompareButton = result.Comparison_Status__c === 'Metadata Pushed';

            // CHANGE 4 — Restore compareCompleted from Salesforce data (survives refresh)
            // 'Comparison Complete' is written to Comparison_Status__c by saveComparisonResults
            // If results already exist on this record, the button must remain disabled.
            if (result.Comparison_Status__c === 'Comparison Complete') {
                this.compareCompleted = true;
                this.showCompareButton = true; // keep the action area visible
            }

            this.loadSavedComparisonResults();

            // Reload durable Deployment Plan for this comparison only (no create/update)
            return this._loadDeploymentPlanForComparison(this.selectedComparison);
        })
        .catch(error => {
            console.error(error);
        });
    }

    /**
     * Clears Stage 4–6 session-only workflow state so it cannot leak across comparisons.
     * Lands the rail on Stage 3 (Metadata Comparison) for the newly selected comparison.
     */
    _resetStage4To6SessionState() {
        this.currentDeploymentPlanId = null;
        this.latestDeploymentItems = [];
        this.showDeploymentReview = false;
        this.deploymentReviewData = null;
        this.deploymentReviewItems = [];
        this.selectedTestClasses = {};
        this.isLoadingDeploymentReview = false;

        this.sourceValidationData = null;
        this.sourceValidationDisplayItems = [];
        this.isLoadingSourceValidation = false;

        this.deploymentValidationData = null;
        this.deploymentValidationDisplay = null;
        this.deploymentEnterpriseReport = null;
        this.deploymentFailureClassification = null;
        this.deploymentResolutionReport = null;
        this.deploymentAutoFixReport = null;
        this.deploymentAutoValidationReport = null;
        this.deploymentAiResolutionReport = null;
        this.deploymentSafeSkipReport = null;
        this.deploymentOnDemandAiResolution = null;
        this.deploymentOnDemandAiDisplay = null;
        this.onDemandAiErrorMessage = null;
        this.isResolvingWithAi = false;
        this.backendValidationHistoryId = null;
        this.showSupportBundleModal = false;
        this.supportBundleGenerating = false;
        this.supportBundleReady = false;
        this.supportBundleError = null;
        this.supportBundle = null;
        this.supportBundleId = null;
        this.supportBundleFilename = null;
        this.deploymentIntelligenceDisplay = null;
        this.deploymentReadinessReport = null;
        this.deploymentValidationScopeDisplay = null;
        this.autoExcludeShapeFormulaConflicts = false;
        this.profileOnlyMinimalPackage = false;
        this.generatedPackageSizeDisplay = null;
        this.profilePermissionSanitizationDisplay = null;
        this._clearBoundDeployBinding();
        this.deploymentPackageProvenance = null;
        this.ignoredAutoIncludedMetadata = [];
        this.showIgnoredAutoIncludedModal = false;
        this.stopValidationPolling();
        this.isLoadingDeploymentValidation = false;
        this.activeValidationId = null;
        this.validationStatusMessage = '';
        this._validationComparisonId = null;
        this._validationDeploymentPlanId = null;
        this._validationLifecycleMembers = [];

        this.stopDeploymentPolling();
        this.activeDeploymentValidationId = null;
        this.deploymentStatusMessage = '';
        this._deploymentComparisonId = null;
        this._deploymentPlanId = null;
        this._deployedLifecycleMembers = null;

        this.deploymentPlannerSelections = {};
        this.plannerRows = [];

        this.aiAdvisorData = null;
        this.aiAdvisorDisplay = null;
        this.aiAdvisorUnavailableMessage = null;
        this.isLoadingAiAdvisor = false;
        this.showAiAdvisorDiagnostics = false;

        this.deployCompleted = false;
        this.isDeploying = false;
        this.showDeployConfirmation = false;
        this.historyRecordId = null;

        this.rollbackDeploymentId = null;
        this.rollbackDeploymentDateTime = null;
        this.rollbackSnapshotId = null;
        this.rollbackSnapshotPersisted = false;
        this.rollbackComponentLabels = [];
        this.isRollingBack = false;
        this.rollbackCompleted = false;
        this.rollbackCompletedAt = null;
        this.rollbackSummaryMessage = null;
        this._latestDeploymentValidationCompletedAt = null;
        this._resetRollbackOutcomeState();
        this.stopRollbackPolling();
        this.rollbackOperationId = null;

        this.ignoredConflicts = [];
        this.hasIgnoredDependencyConflict = false;
        this.showIgnoredDependencyModal = false;
        this.isIncludingRequiredMetadata = false;

        // Presentation-only Comparison Summary filters
        this.filterDeploymentIntent = 'ALL';
        this.filterChangeType = 'ALL';
        this.filterMetadataType = 'ALL';
        this.filterLifecycleStatus = 'ALL';

        this.activeLifecycleStage = 3;
        this._clearApexMergeState();
    }

    /**
     * Restores currentDeploymentPlanId and Stage 4/5 snapshots for the selected comparison.
     * Active plan rule: latest CreatedDate for that comparison only.
     * Hydration is read-only — no Review/Validate/Deploy callouts, no re-persist.
     */
    _loadDeploymentPlanForComparison(comparisonId) {
        if (!comparisonId) {
            this.currentDeploymentPlanId = null;
            this.showDeploymentReview = false;
            return Promise.resolve(null);
        }

        const loadComparisonId = comparisonId;
        const requestPlanId = this.currentDeploymentPlanId;

        return getLatestDeploymentPlanState({ comparisonId: loadComparisonId })
            .then(state => {
                // Discard stale plan-state if comparison changed mid-flight
                if (this.selectedComparison !== loadComparisonId) {
                    return null;
                }

                const planId = state?.deploymentPlanId || null;

                // Discard if a newer plan became authoritative mid-flight
                if (this._isStalePlanResponse(requestPlanId, planId)) {
                    return null;
                }

                this.currentDeploymentPlanId = planId;
                this.showDeploymentReview = !!planId;

                if (!planId) {
                    this._deriveLifecycleStageFromPlanSnapshots();
                    return this._hydrateRollbackContext(loadComparisonId);
                }

                this._hydrateDeploymentPlanSnapshots(state, loadComparisonId);
                return this._hydrateDurablePublicationIntent(
                    loadComparisonId,
                    planId
                )
                    .then(() =>
                        this._attemptRestoredSourceAdmissionReloadRecovery(
                            loadComparisonId,
                            planId
                        )
                    )
                    .then(() =>
                        this._hydrateRollbackContext(loadComparisonId).then(
                            () => planId
                        )
                    );
            })
            .catch(error => {
                console.error(error);
                if (this.selectedComparison !== loadComparisonId) {
                    return null;
                }
                // Fallback: restore plan Id only (pre-snapshot behavior)
                return getLatestDeploymentPlanId({
                    comparisonId: loadComparisonId
                })
                    .then(planId => {
                        if (this.selectedComparison !== loadComparisonId) {
                            return null;
                        }
                        if (
                            this._isStalePlanResponse(
                                requestPlanId,
                                planId || null
                            )
                        ) {
                            return null;
                        }
                        this.currentDeploymentPlanId = planId || null;
                        this.showDeploymentReview = !!planId;
                        this._deriveLifecycleStageFromPlanSnapshots();
                        return this._hydrateRollbackContext(loadComparisonId).then(
                            () => planId
                        );
                    })
                    .catch(fallbackError => {
                        console.error(fallbackError);
                        if (this.selectedComparison !== loadComparisonId) {
                            return null;
                        }
                        if (this.currentDeploymentPlanId !== requestPlanId) {
                            return null;
                        }
                        this.currentDeploymentPlanId = null;
                        this.showDeploymentReview = false;
                        return null;
                    });
            });
    }

    /**
     * A plan-scoped response is stale when a different plan became current
     * while it was in flight and the response is not for that current plan.
     */
    _isStalePlanResponse(requestPlanId, responsePlanId) {
        return (
            this.currentDeploymentPlanId !== requestPlanId &&
            this.currentDeploymentPlanId !== responsePlanId
        );
    }

    /**
     * Apply persisted Stage 4/5 snapshots for one comparison/plan state.
     * Independent hydration — missing snapshots stay empty.
     */
    _hydrateDeploymentPlanSnapshots(state, comparisonId) {
        if (!state || this.selectedComparison !== comparisonId) {
            return;
        }

        this._latestDeploymentValidationCompletedAt =
            state.latestDeploymentValidationCompletedAt || null;

        this._reconstructMergeScopeKeysForDeploymentPlan(
            comparisonId,
            this.currentDeploymentPlanId
        );

        if (state.latestApexMergeManifestJson) {
            try {
                const manifest = JSON.parse(state.latestApexMergeManifestJson);
                const apexPatch = applyApexManifestHydration(manifest, {
                    mergeSessionId: this.mergeSessionId,
                    lwcMergePhaseStatus: this.lwcMergePhaseStatus,
                    lwcPersistedEnvelope: this.lwcPersistedEnvelope,
                    lwcLiveCompletion: this.lwcLiveCompletion
                });
                this.apexMergeManifest = apexPatch.apexMergeManifest;
                this.mergePhaseStatus = apexPatch.mergePhaseStatus;
                this.mergeSessionId = apexPatch.mergeSessionId;
                this.apexPublicationReverted = apexPatch.apexPublicationReverted === true;
                this.apexDeploymentReadinessSuspended =
                    apexPatch.apexDeploymentReadinessSuspended === true;
                this.deploymentPlanPreparedSourceSha =
                    apexPatch.deploymentPlanPreparedSourceSha;
                if (apexPatch.lwcDeploymentReadinessSuspended === true) {
                    this.lwcDeploymentReadinessSuspended = true;
                }
                if (apexPatch.lwcLiveCompletion) {
                    this.lwcLiveCompletion = apexPatch.lwcLiveCompletion;
                }
                if (apexPatch.combinedSourceRecoveryRecord) {
                    this.combinedSourceRecoveryRecord =
                        apexPatch.combinedSourceRecoveryRecord;
                } else if (manifest?.combinedSourceRecovery) {
                    this.combinedSourceRecoveryRecord =
                        manifest.combinedSourceRecovery;
                }
                this.mergeBindingVersion =
                    manifest?.mergeBindingVersion || this.mergeBindingVersion;
            } catch (error) {
                console.error('Failed to hydrate Apex merge manifest', error);
            }
        }

        if (state.latestLwcMergeManifestJson) {
            try {
                const envelope = JSON.parse(state.latestLwcMergeManifestJson);
                this.lwcPersistedEnvelope = envelope;
                const apexReverted = this.apexPublicationReverted === true;
                if (isSimplifiedLwcEnvelopeComplete(envelope)) {
                    this.lwcMergePhaseStatus = 'COMPLETE';
                    this.lwcSuppressAutoSessionCreate = false;
                    this.lwcPersistedHydration = {
                        complete: true,
                        suppressAutoSessionCreate: false,
                        userMessage: null,
                        reasons: []
                    };
                    if (readPersistedLwcPublicationRevertState(envelope)) {
                        this.lwcDeploymentReadinessSuspended = true;
                        this.lwcLiveCompletion = {
                            ...decorateLwcHistoricalCompletion(
                                envelope,
                                this.lwcLiveCompletion
                            ),
                            restoredSourceLwcReverted: true,
                            apexCascadeSupersededOnly: false
                        };
                        this.lwcHydrationMessage = buildConfirmedRevertGuidanceMessage(
                            this._getLwcBindingEvaluationState()
                        );
                    } else if (apexReverted) {
                        this.lwcDeploymentReadinessSuspended = true;
                        this.lwcLiveCompletion = {
                            ...decorateLwcHistoricalCompletion(
                                envelope,
                                this.lwcLiveCompletion
                            ),
                            apexCascadeSupersededOnly: true
                        };
                    } else {
                        const prepared = readPreparedShaFromLwcEnvelope(envelope);
                        if (prepared) {
                            this.deploymentPlanPreparedSourceSha = prepared;
                        }
                        this.lwcLiveCompletion = {
                            simplifiedGitWorkspaceHandoff: true,
                            preparedSourceCommitSha: prepared,
                            observedRemoteHeadSha: prepared,
                            publishState:
                                envelope?.publicationEvidence?.publishState,
                            lwcMergeSessionId: envelope?.lwcMergeSessionId,
                            lwcManifestId: envelope?.lwcManifestId,
                            salesforcePersistenceConfirmed: true
                        };
                    }
                } else {
                this.lwcPersistedHydration =
                    assessPersistedLwcManifestHydration(envelope);
                this.lwcHydrationMessage =
                    this.lwcPersistedHydration.userMessage;
                this.lwcSuppressAutoSessionCreate =
                    this.lwcPersistedHydration.suppressAutoSessionCreate === true;
                this.lwcMergePhaseStatus = 'BLOCKED_INSPECTION';
                this.lwcManifestId = this.lwcPersistedHydration.sealedManifestId;
                this.lwcManifestIntegrityDigest =
                    this.lwcPersistedHydration.integrityDigest;
                }
            } catch (error) {
                console.error('Failed to hydrate LWC merge manifest', error);
                this.lwcPersistedHydration = {
                    complete: false,
                    suppressAutoSessionCreate: true,
                    userMessage:
                        'Stored LWC merge manifest is corrupted; merge remains blocked.',
                    reasons: ['corrupted_json']
                };
                this.lwcSuppressAutoSessionCreate = true;
                this.lwcMergePhaseStatus = 'BLOCKED_INSPECTION';
            }
        }

        this._applyStage4HydrationPrecedence(state);

        this._reconcileStage4SubPhaseAfterHydration();

        this._hydrateActiveMergeSessionIdentityFromParticipation(
            state,
            comparisonId
        );

        if (state.latestReviewJson) {
            try {
                const reviewData = JSON.parse(state.latestReviewJson);
                this.deploymentReviewData = reviewData;
                const items = this._buildDeploymentReviewItems(reviewData);
                this.deploymentReviewItems = items;
                this._initializeSelectedTestClasses(items);
                this._detectIgnoredDependencyConflicts();
                // Hydration must not reopen informational modals
                this.showIgnoredDependencyModal = false;
            } catch (error) {
                console.error('Failed to hydrate Review snapshot', error);
                this.deploymentReviewData = null;
                this.deploymentReviewItems = [];
                this.selectedTestClasses = {};
            }
        }

        if (state.latestSourceValidationJson) {
            try {
                this.sourceValidationData = JSON.parse(
                    state.latestSourceValidationJson
                );
                this.sourceValidationDisplayItems =
                    this._buildSourceValidationDisplayItems(
                        this.sourceValidationData
                    );
            } catch (error) {
                console.error(
                    'Failed to hydrate Source Validation snapshot',
                    error
                );
                this.sourceValidationData = null;
                this.sourceValidationDisplayItems = [];
            }
        }

        if (state.latestDeploymentValidationJson) {
            try {
                const validationData = JSON.parse(
                    state.latestDeploymentValidationJson
                );
                this._hydrateDeploymentValidationUiState(validationData);
            } catch (error) {
                console.error(
                    'Failed to hydrate Deployment Validation snapshot',
                    error
                );
            }
        }

        this._applySupersededDeploymentEvidenceHydrationGuards();

        if (
            readPersistedLwcPublicationRevertState(this.lwcPersistedEnvelope) ||
            this.lwcLiveCompletion?.restoredSourceLwcReverted === true
        ) {
            this.lwcHydrationMessage = buildConfirmedRevertGuidanceMessage(
                this._getLwcBindingEvaluationState()
            );
        }

        if (this.selectedComparison === comparisonId) {
            this._deriveLifecycleStageFromPlanSnapshots();
        }

        if (
            this.showDeploymentReview &&
            requiresCombinedSourceRecoveryVerification(
                this._getLwcBindingEvaluationState()
            )
        ) {
            this._ensureCombinedSourceRecoveryVerified({
                reason: 'deployment_review_hydration'
            }).catch((error) => {
                console.error('Combined source verification after hydration failed', error);
            });
        }
    }

    _applySupersededDeploymentEvidenceHydrationGuards() {
        if (
            this.apexPublicationReverted !== true &&
            this.apexDeploymentReadinessSuspended !== true
        ) {
            return;
        }
        this.deploymentPlanPreparedSourceSha = null;
        this.apexDeploymentReadinessSuspended = true;
        this.lwcDeploymentReadinessSuspended = true;
        this.validationBindingVersion = null;
        this._clearLwcValidationBinding();
        this.sourceValidationData = null;
        this.sourceValidationDisplayItems = [];
        this.deploymentValidationData = null;
        this.deploymentValidationDisplay = null;
        this._clearFailedValidationUiState();
        if (this.lwcLiveCompletion) {
            this.lwcLiveCompletion = {
                ...this.lwcLiveCompletion,
                deploymentEvidenceSuperseded: true,
                historicalPublicationOnly: true,
                deployable: false,
                preparedSourceCommitSha: null
            };
        }
    }

    _hydrateDurablePublicationIntent(comparisonId, planId) {
        if (
            !comparisonId ||
            !planId ||
            this.selectedComparison !== comparisonId ||
            this.currentDeploymentPlanId !== planId
        ) {
            return Promise.resolve();
        }
        return readPublicationIntentHydration({
            comparisonId,
            deploymentPlanId: planId
        })
            .then(result => {
                if (
                    this.selectedComparison !== comparisonId ||
                    this.currentDeploymentPlanId !== planId
                ) {
                    return;
                }
                if (result?.success !== true) {
                    this.publicationIntentHydrationLoadFailed = true;
                    return;
                }
                this.publicationIntentHydrationLoadFailed = false;
                const normalized = normalizeServerIntentHydration(result);
                this.durablePublicationIntent = normalized;
                this._restoreAdmissionReservationFromHydration(normalized);
                if (normalized.hasUnresolvedIntent) {
                    this.lwcPublicationRecoveryRequired = true;
                    const active =
                        normalized.unresolvedByMergeKind?.LWC ||
                        normalized.activeIntent;
                    this.lwcRecoverySessionId =
                        active?.mergeSessionId || this.lwcRecoverySessionId;
                    this.publicationIntentRecoveryMessage =
                        'Publication was interrupted. Verify status before deployment or merge changes.';
                    this.lwcSuppressAutoSessionCreate = true;
                    this.lwcMergePhaseStatus = 'BLOCKED_INSPECTION';
                    this.stage4SubPhase = 'MERGE';
                } else {
                    this._reconcileOrphanedPublicationRecovery();
                }
            })
            .catch(() => {
                if (this.currentDeploymentPlanId === planId) {
                    this.publicationIntentHydrationLoadFailed = true;
                }
            });
    }

    get showPublicationIntentRecoveryPanel() {
        return shouldShowPublicationRecoveryPanel(
            this._getPublicationRecoveryEvaluationState()
        );
    }

    get publicationIntentRecoveryStatusLabel() {
        if (this.publicationIntentHydrationLoadFailed) {
            return 'Publication status could not be loaded; deployment is blocked until status is verified.';
        }
        const active = this.durablePublicationIntent?.unresolvedByMergeKind;
        if (active?.LWC) {
            return 'LWC publication requires verification before deployment.';
        }
        if (active?.APEX) {
            return 'Apex publication requires verification before deployment.';
        }
        return (
            this.publicationIntentRecoveryMessage ||
            'Publication recovery is required before deployment.'
        );
    }

    get planDestinationConnectedOrgId() {
        return this.selectedComparisonDetails?.Destination_Org__c || null;
    }

    handleVerifyPublicationIntentRecovery() {
        if (
            this.publicationIntentRecoveryInFlight ||
            !this.selectedComparison ||
            !this.currentDeploymentPlanId
        ) {
            return;
        }
        const intent =
            this.durablePublicationIntent?.activeIntent ||
            this.durablePublicationIntent?.unresolvedByMergeKind?.LWC ||
            this.durablePublicationIntent?.unresolvedByMergeKind?.APEX;
        if (!intent?.mergeSessionId) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Recovery unavailable',
                    message:
                        'Session identity is missing. Refresh and contact support if this persists.',
                    variant: 'warning'
                })
            );
            return;
        }
        this.publicationIntentRecoveryInFlight = true;
        const correlation = {
            comparisonId: this.selectedComparison,
            deploymentPlanId: this.currentDeploymentPlanId,
            intentId: intent.intentId,
            intentVersion: intent.intentVersion,
            mergeKind: intent.mergeKind,
            operationType: intent.operationType,
            mergeSessionId: intent.mergeSessionId,
            backendOperationId: intent.backendOperationId,
            operationAttempt: intent.operationAttempt
        };
        const recoveryVerification = buildRecoveryVerificationFromIntent(intent);
        const verifyFn =
            intent.mergeKind === 'APEX'
                ? completeApexPublicationIntentRecovery
                : completeLwcPublicationIntentRecovery;
        verifyFn({
            correlationJson: JSON.stringify(correlation),
            recoveryVerificationJson: JSON.stringify(recoveryVerification)
        })
            .then(result => {
                if (result?.success === true && result?.intentState === 'FULLY_RECONCILED') {
                    this.durablePublicationIntent = {
                        hasUnresolvedIntent: false,
                        legacyPlan: false
                    };
                    this.lwcPublicationRecoveryRequired = false;
                }
                this.dispatchEvent(
                    new ShowToastEvent({
                        title: 'Publication verification',
                        message:
                            result?.message ||
                            'Verification completed. Review merge status before continuing.',
                        variant: result?.success ? 'success' : 'warning'
                    })
                );
                return this._hydrateDurablePublicationIntent(
                    this.selectedComparison,
                    this.currentDeploymentPlanId
                );
            })
            .catch(error => {
                console.error(error);
                this.dispatchEvent(
                    new ShowToastEvent({
                        title: 'Verification failed',
                        message:
                            error?.body?.message ||
                            'Unable to verify publication status.',
                        variant: 'error'
                    })
                );
            })
            .finally(() => {
                this.publicationIntentRecoveryInFlight = false;
            });
    }

    /**
     * Restores durable rollback UI state from Application Org history + snapshot.
     * Runs after plan snapshot hydration so deployCompleted can be re-established.
     */
    _hydrateRollbackContext(comparisonId) {
        if (
            !comparisonId ||
            this.selectedComparison !== comparisonId ||
            !this.currentDeploymentPlanId
        ) {
            return Promise.resolve();
        }

        const destinationOrgId =
            this.selectedComparisonDetails?.Destination_Org__r?.Org_ID__c;

        if (!destinationOrgId) {
            return Promise.resolve();
        }

        const requestPlanId = this.currentDeploymentPlanId;

        return getLatestRollbackContext({
            metadataComparisonId: comparisonId,
            deploymentPlanId: requestPlanId,
            destinationOrgId
        })
            .then((context) => {
                if (
                    this.selectedComparison !== comparisonId ||
                    this.currentDeploymentPlanId !== requestPlanId
                ) {
                    return;
                }

                this._applyHydratedRollbackContext(context);
            })
            .catch((error) => {
                console.error('Failed to hydrate rollback context', error);
            });
    }

    _applyHydratedRollbackContext(context) {
        if (!context) {
            return;
        }

        if (context.available === true) {
            this.deployCompleted = true;
            this.rollbackSnapshotPersisted =
                context.rollbackSnapshotPersisted === true;
            this.rollbackSnapshotId = context.rollbackSnapshotId || null;
            this.rollbackDeploymentId = context.rollbackDeploymentId || null;
            this.rollbackDeploymentDateTime =
                context.rollbackDeploymentDateTime || null;
            this.rollbackCompleted = context.rollbackCompleted === true;
            this.rollbackComponentLabels = Array.isArray(
                context.componentLabels
            )
                ? context.componentLabels.map((component) => ({
                      key: component.key,
                      label: component.label
                  }))
                : [];
            return;
        }

        if (
            context.deployCompleted === true &&
            context.rollbackCompleted === true
        ) {
            if (
                !shouldApplyCompletedRollbackHydration({
                    validationCompletedAt:
                        this._latestDeploymentValidationCompletedAt,
                    deploymentCompletedAt: context.rollbackDeploymentDateTime
                })
            ) {
                return;
            }

            this.deployCompleted = true;
            this.rollbackCompleted = true;
            this.rollbackSnapshotPersisted =
                context.rollbackSnapshotPersisted === true;
            this.rollbackSnapshotId = context.rollbackSnapshotId || null;
            this.rollbackDeploymentId = context.rollbackDeploymentId || null;
            this.rollbackDeploymentDateTime =
                context.rollbackDeploymentDateTime || null;
            this.rollbackCompletedAt = context.rollbackCompletedAt || null;
            this.rollbackSummaryMessage =
                context.rollbackSummaryMessage || null;
            this.rollbackComponentLabels = Array.isArray(
                context.componentLabels
            )
                ? context.componentLabels.map((component) => ({
                      key: component.key,
                      label: component.label
                  }))
                : [];
            this._resetRollbackOutcomeState();
            this.rollbackOutcomeKind = 'success';
            return;
        }
    }

    /**
     * Derive active workspace from persisted business snapshots (not a stored stage number).
     */
    _deriveLifecycleStageFromPlanSnapshots() {
        if (!this.currentDeploymentPlanId) {
            this.activeLifecycleStage = 3;
            return;
        }

        // Deployment Validation present, or Source Validation PASS → Stage 5
        if (
            this.deploymentValidationData ||
            this.overallSourceValidationStatus === 'PASS'
        ) {
            this.activeLifecycleStage = 5;
            return;
        }

        // Plan exists (with or without Review) → Stage 4 shell/content
        this.activeLifecycleStage = 4;
    }

    /**
     * Clears Stage 4–5 snapshot UI for a newly created plan (same comparison).
     * Does not clear comparison results or change the latest-plan rule.
     */
    _clearStage4To5SnapshotSessionState() {
        this.deploymentReviewData = null;
        this.deploymentReviewItems = [];
        this.selectedTestClasses = {};
        this.ignoredConflicts = [];
        this.hasIgnoredDependencyConflict = false;
        this.showIgnoredDependencyModal = false;
        this.isLoadingDeploymentReview = false;

        this.sourceValidationData = null;
        this.sourceValidationDisplayItems = [];
        this.isLoadingSourceValidation = false;

        this._clearFailedValidationUiState();
        this.stopValidationPolling();
        this.isLoadingDeploymentValidation = false;
        this.activeValidationId = null;
        this.validationStatusMessage = '';
        this._validationComparisonId = null;
        this._validationDeploymentPlanId = null;
        this._validationLifecycleMembers = [];
        this._clearApexMergeState();
    }

    _persistPlanSnapshot(saveFn, payload, label) {
        if (!this.currentDeploymentPlanId) {
            return;
        }

        // Length only — never log snapshot body / secrets.
        const jsonValue =
            payload?.reviewJson ||
            payload?.sourceValidationJson ||
            payload?.deploymentValidationJson ||
            '';
        if (typeof jsonValue === 'string' && jsonValue.length > 0) {
            // eslint-disable-next-line no-console
            console.info(
                label + ' snapshot charLength=' + jsonValue.length
            );
        }

        saveFn(payload)
            .then(result => {
                if (result && result.success === true) {
                    return;
                }
                console.error(
                    label + ' snapshot save failed:',
                    result ? result.message : 'Unknown error'
                );
                this.dispatchEvent(
                    new ShowToastEvent({
                        title: 'Warning',
                        message:
                            label +
                            ' completed, but could not be saved for restore after refresh.',
                        variant: 'warning',
                        mode: 'dismissable'
                    })
                );
            })
            .catch(error => {
                console.error(label + ' snapshot save error:', error);
                this.dispatchEvent(
                    new ShowToastEvent({
                        title: 'Warning',
                        message:
                            label +
                            ' completed, but could not be saved for restore after refresh.',
                        variant: 'warning',
                        mode: 'dismissable'
                    })
                );
            });
    }

    _resolveReviewSnapshotStatus(reviewData) {
        if (!reviewData || typeof reviewData !== 'object') {
            return 'COMPLETED';
        }
        if (reviewData.overallStatus) {
            return String(reviewData.overallStatus);
        }
        if (reviewData.status) {
            return String(reviewData.status);
        }
        const items = Array.isArray(reviewData.deploymentReview)
            ? reviewData.deploymentReview
            : [];
        if (items.length && items[0].status) {
            return String(items[0].status);
        }
        return 'COMPLETED';
    }

    _resolveDeploymentValidationSnapshotStatus(validationData) {
        const readiness =
            validationData?.deploymentReadiness ||
            validationData?.deploymentReadinessAnalysis ||
            {};
        return (
            readiness.overallStatus ||
            validationData?.overallStatus ||
            validationData?.status ||
            'COMPLETED'
        );
    }

    handleSourceBranchChange(event) {
        this.sourceBranch = event.target.value;
    }

    handleDestinationBranchChange(event) {
        this.destinationBranch = event.target.value;
    }

    handleSourceMigration() {
        if (!this.sourceBranch) {
            alert('Please enter Source Branch');
            return;
        }

        this._markRetrievalRunning('Source');


        startComparisonMigration({
            refreshToken: this.selectedComparisonDetails.Source_Org__r.Refresh_Token__c,
            instanceUrl: this.selectedComparisonDetails.Source_Org__r.Instance_URL__c,
            branchName: this.sourceBranch
        })
        .then(result => {
            //return updateMigrationStatus({
                //comparisonId: this.selectedComparison,
              //  branchName: this.sourceBranch,
               // migrationType: 'Source'
            //});
        })
        .then(() => {

    this.activeMigrationType = 'Source';
    

    this.sourceStatusMessage = 'Starting...';



    this.statusPollingInterval =
        setInterval(() => {

            this.checkMigrationStatus();

        }, 5000);

    console.log(
        'Source Updated',
        this.sourceMigrationCompleted,
        this.sourceStatusMessage
    );

})
        .catch(error => {
            console.error(error);
            this._clearRetrievalRunningFlags();
            alert(JSON.stringify(error));
        });
    }

    handleDestinationMigration() {
        if (!this.destinationBranch) {
            alert('Please enter Destination Branch');
            return;
        }
        this._markRetrievalRunning('Destination');
        startComparisonMigration({
            refreshToken: this.selectedComparisonDetails.Destination_Org__r.Refresh_Token__c,
            instanceUrl: this.selectedComparisonDetails.Destination_Org__r.Instance_URL__c,
            branchName: this.destinationBranch
        })
        .then(result => {
            //return updateMigrationStatus({
              //  comparisonId: this.selectedComparison,
                //branchName: this.destinationBranch,
                //migrationType: 'Destination'
            //});
        })
        .then(() => {
    this.activeMigrationType = 'Destination';

    this.destinationStatusMessage = 'Starting...';

    this.statusPollingInterval =
        setInterval(() => {

            this.checkMigrationStatus();

        }, 5000);

    console.log(
        'Destination Updated',
        this.destinationMigrationCompleted,
        this.destinationStatusMessage
    );

})
        .catch(error => {
            console.error(error);
            this._clearRetrievalRunningFlags();
            alert(JSON.stringify(error));
        });
    }

    refreshComparisonDetails() {
        getComparisonDetails({
            comparisonId: this.selectedComparison
        })
        .then(result => {

            console.log(
            'Source Status Before Refresh:',
            this.sourceStatusMessage
        );

        console.log(
            'Destination Status Before Refresh:',
            this.destinationStatusMessage
        );

            console.log('Source Status From SF:', result.Source_Status__c);
            console.log('Destination Status From SF:', result.Destination_Status__c);
            console.log('Comparison Status From SF:', result.Comparison_Status__c);
            this.selectedComparisonDetails = result;
            this.sourceBranch = result.Source_Branch__c || '';
            this.destinationBranch = result.Destination_Branch__c || '';
            this.sourceMigrationCompleted = result.Source_Status__c === 'Metadata Pushed';
            this.destinationMigrationCompleted = result.Destination_Status__c === 'Metadata Pushed';
            this.sourceStatusMessage = result.Source_Status__c || '';
            this.destinationStatusMessage = result.Destination_Status__c || '';
            this.showCompareButton = result.Comparison_Status__c === 'Metadata Pushed';
        })
        .catch(error => {
            console.error(error);
        });
    }

    /**
     * Compare stays disabled while a run is in flight and after it succeeded.
     * Both states already exist: isComparing drives the comparison animation,
     * compareCompleted is reset on comparison change and rehydrated from
     * Comparison_Status__c / saved results. A failed run leaves
     * compareCompleted false, so the button returns for a retry.
     */
    get isCompareButtonDisabled() {
        return this.isComparing || this.compareCompleted;
    }

    get canCompareUserLicenses() {
        const sourceOrg = this.selectedComparisonDetails?.Source_Org__r;
        const destinationOrg =
            this.selectedComparisonDetails?.Destination_Org__r;

        return !!(
            sourceOrg?.Refresh_Token__c &&
            sourceOrg?.Instance_URL__c &&
            sourceOrg?.Org_ID__c &&
            destinationOrg?.Refresh_Token__c &&
            destinationOrg?.Instance_URL__c &&
            destinationOrg?.Org_ID__c
        );
    }

    get isLicenseCompareButtonDisabled() {
        return (
            this.isLoadingLicenseComparison || !this.canCompareUserLicenses
        );
    }

    get showLicenseComparisonResults() {
        return this.licenseComparisonDisplay?.isSuccess === true;
    }

    get showLicenseComparisonError() {
        return (
            !this.isLoadingLicenseComparison &&
            !!this.licenseComparisonError
        );
    }

    get hasLicenseComparisonWarnings() {
        return (this.licenseComparisonWarnings || []).length > 0;
    }

    get licenseComparisonWarningRows() {
        return (this.licenseComparisonWarnings || []).map((text, index) => ({
            id: `license-warning-${index}`,
            text
        }));
    }

    get licenseComparisonKpis() {
        return this.licenseComparisonDisplay?.kpis || null;
    }

    get licenseComparisonPanelChevronIcon() {
        return this.isLicenseComparisonPanelExpanded
            ? 'utility:chevrondown'
            : 'utility:chevronright';
    }

    get licenseComparisonPanelToggleLabel() {
        return this.isLicenseComparisonPanelExpanded
            ? 'Collapse licence comparison details'
            : 'Expand licence comparison details';
    }

    get showLicenseComparisonExpandedDetails() {
        return (
            this.showLicenseComparisonResults &&
            this.isLicenseComparisonPanelExpanded
        );
    }

    get showLicenseComparisonCollapsedSummary() {
        return (
            this.showLicenseComparisonResults &&
            !this.isLicenseComparisonPanelExpanded
        );
    }

    get licenseComparisonKpiCards() {
        const kpis = this.licenseComparisonKpis;
        if (!kpis) {
            return [];
        }

        return [
            {
                id: 'source',
                label: 'Source',
                count: kpis.sourceCount,
                cardClass: 'stage3-license-kpi stage3-license-kpi_source'
            },
            {
                id: 'destination',
                label: 'Destination',
                count: kpis.destinationCount,
                cardClass: 'stage3-license-kpi stage3-license-kpi_destination'
            },
            {
                id: 'both',
                label: 'Common',
                count: kpis.bothCount,
                cardClass: 'stage3-license-kpi stage3-license-kpi_common'
            },
            {
                id: 'sourceOnly',
                label: 'Source Only',
                count: kpis.sourceOnlyCount,
                cardClass: 'stage3-license-kpi stage3-license-kpi_source-only'
            },
            {
                id: 'destinationOnly',
                label: 'Destination Only',
                count: kpis.destinationOnlyCount,
                cardClass: 'stage3-license-kpi stage3-license-kpi_destination-only'
            },
            {
                id: 'unmatched',
                label: 'Unmatched',
                count: kpis.unmatchedCount,
                cardClass: 'stage3-license-kpi stage3-license-kpi_unmatched'
            }
        ];
    }

    get showLicenseComparisonCategoryTable() {
        return this.licenseComparisonActiveTableRows.length > 0;
    }

    get licenseComparisonActiveCategoryEmptyMessage() {
        const messages = {
            source: 'No source licence types were found.',
            destination: 'No destination licence types were found.',
            both: 'No common licence types were found.',
            sourceOnly: 'No source-only licence types were found.',
            destinationOnly: 'No destination-only licence types were found.',
            unmatched: 'No unmatched licence records were found.'
        };

        return (
            messages[this.activeLicenseComparisonTab] ||
            'No licence records were found for this category.'
        );
    }

    get licenseComparisonActiveTableRows() {
        const tables = this.licenseComparisonDisplay?.tables;
        if (!tables) {
            return [];
        }
        return tables[this.activeLicenseComparisonTab] || [];
    }

    get licenseComparisonTabDefinitions() {
        const kpis = this.licenseComparisonDisplay?.kpis;
        if (!kpis) {
            return [];
        }

        return [
            {
                id: 'source',
                label: `Source (${kpis.sourceCount})`
            },
            {
                id: 'destination',
                label: `Destination (${kpis.destinationCount})`
            },
            {
                id: 'both',
                label: `Common (${kpis.bothCount})`
            },
            {
                id: 'sourceOnly',
                label: `Source only (${kpis.sourceOnlyCount})`
            },
            {
                id: 'destinationOnly',
                label: `Destination only (${kpis.destinationOnlyCount})`
            },
            {
                id: 'unmatched',
                label: `Unmatched (${kpis.unmatchedCount})`
            }
        ].map((tab) => {
            const isActive = tab.id === this.activeLicenseComparisonTab;
            return {
                ...tab,
                isActive,
                ariaSelected: isActive ? 'true' : 'false',
                tabClass: isActive
                    ? 'stage3-license-tab stage3-license-tab_active'
                    : 'stage3-license-tab'
            };
        });
    }

    toggleLicenseComparisonPanel() {
        this.isLicenseComparisonPanelExpanded =
            !this.isLicenseComparisonPanelExpanded;
    }

    _clearLicenseComparisonState() {
        this.isLoadingLicenseComparison = false;
        this.licenseComparisonError = null;
        this.licenseComparisonDisplay = null;
        this.licenseComparisonWarnings = [];
        this.activeLicenseComparisonTab = 'source';
    }

    handleLicenseComparisonTabChange(event) {
        const tabId = event.currentTarget?.dataset?.tab;
        if (tabId) {
            this.activeLicenseComparisonTab = tabId;
        }
    }

    handleCompareUserLicenses() {
        if (this.isLoadingLicenseComparison) {
            return;
        }

        const sourceOrg = this.selectedComparisonDetails?.Source_Org__r;
        const destinationOrg =
            this.selectedComparisonDetails?.Destination_Org__r;

        if (!this.canCompareUserLicenses) {
            this.licenseComparisonError =
                'Source and destination org connection details are required.';
            this.licenseComparisonDisplay = null;
            this.licenseComparisonWarnings = [];
            return;
        }

        this.isLoadingLicenseComparison = true;
        this.licenseComparisonError = null;
        this.licenseComparisonDisplay = null;
        this.licenseComparisonWarnings = [];

        compareUserLicenses({
            sourceRefreshToken: sourceOrg.Refresh_Token__c,
            sourceInstanceUrl: sourceOrg.Instance_URL__c,
            sourceOrgId: sourceOrg.Org_ID__c,
            destinationRefreshToken: destinationOrg.Refresh_Token__c,
            destinationInstanceUrl: destinationOrg.Instance_URL__c,
            destinationOrgId: destinationOrg.Org_ID__c
        })
            .then((result) => {
                const { data, parseError } =
                    parseLicenseComparisonJson(result);

                if (parseError) {
                    this.licenseComparisonError = parseError;
                    return;
                }

                const display = buildLicenseComparisonDisplay(data);
                this.licenseComparisonWarnings =
                    display.warningMessages || [];

                if (!display.isSuccess) {
                    this.licenseComparisonError = display.errorMessage;
                    this.licenseComparisonDisplay = null;
                    return;
                }

                this.licenseComparisonError = null;
                this.licenseComparisonDisplay = display;
                this.activeLicenseComparisonTab = 'source';
                this.isLicenseComparisonPanelExpanded = true;
            })
            .catch((error) => {
                console.error(error);
                this.licenseComparisonError =
                    error?.body?.message ||
                    error?.message ||
                    'Unable to compare user licences.';
                this.licenseComparisonDisplay = null;
            })
            .finally(() => {
                this.isLoadingLicenseComparison = false;
            });
    }

    handleCompare() {
        this.isComparing = true;
        compareBranches({
            sourceBranch: this.sourceBranch,
            destinationBranch: this.destinationBranch
        })
        .then(result => {
            const response = JSON.parse(result);
            console.log('Compare Result:', response);
            if (response.success) {
                this.differentFiles = response.files || [];
                console.log('Selected Comparison:', this.selectedComparison);
                saveComparisonResults({
                    comparisonId: this.selectedComparison,
                    files: this.differentFiles
                })
                .then(() => {
                    console.log('Comparison results saved');
                    this.loadSavedComparisonResults();
                    this.compareCompleted = true;
                    this.isComparing = false;
                })
                .catch(error => {
                    this.isComparing = false;
                    console.error('SAVE ERROR', JSON.stringify(error));
                    alert(JSON.stringify(error));
                });
            } else {
                this.isComparing = false;
                alert(response.error);
            }
        })
        .catch(error => {
            this.isComparing = false;
            console.error(error);
            alert('Comparison Failed');
        });
    }

    loadSavedComparisonResults() {
        if (!this.selectedComparison) {
            this.latestDeploymentItems = [];
            return Promise.resolve();
        }
        const loadComparisonId = this.selectedComparison;
        return Promise.all([
            getComparisonResults({
                comparisonId: loadComparisonId
            }),
            getDeploymentLifecycleItems({
                comparisonId: loadComparisonId
            }).catch(error => {
                console.error('Load Lifecycle Status Error', error);
                return [];
            })
        ])
        .then(([result, deploymentItems]) => {
            if (this.selectedComparison !== loadComparisonId) {
                return;
            }
            this.savedComparisonResults = result;
            this.latestDeploymentItems = deploymentItems || [];
            console.log('Saved Results:', result.length);
            this.buildGroupedResults();
            this._syncProfileOnlyMinimalPackageCheckboxFromSelection();
            console.log('First Record:', JSON.stringify(result[0]));

            // Phase 4 — close ignored-dependency popup on comparison refresh
            // so it cannot linger from a prior Review / stale session.
            this.showIgnoredDependencyModal = false;
            // Stage 5 info popup — same refresh lifecycle
            this.showIgnoredAutoIncludedModal = false;

            // CHANGE 4 — If saved results exist, comparison already ran; keep button disabled
            if (result && result.length > 0) {
                this.compareCompleted = true;
            }
        })
        .catch(error => {
            console.error('Load Results Error', error);
            this.showIgnoredDependencyModal = false;
            this.showIgnoredAutoIncludedModal = false;
            throw error;
        });
    }

    /**
     * Comparison-wide lifecycle refresh on its own. Updates only the lifecycle
     * source used by buildLatestPlanLifecycleLookup, so the Stage 3 deployment
     * intent working copy, search, and filters are left untouched.
     */
    _refreshDeploymentLifecycleItems(comparisonId) {
        if (!comparisonId) {
            return Promise.resolve();
        }

        return getDeploymentLifecycleItems({ comparisonId })
            .then(deploymentItems => {
                if (this.selectedComparison !== comparisonId) {
                    return;
                }
                this.latestDeploymentItems = deploymentItems || [];
                this.buildGroupedResults();
            })
            .catch(error => {
                console.error('Load Lifecycle Status Error', error);
            });
    }

    buildGroupedResults() {

        const expandedStates = {};

this.groupedComparisonResults.forEach(group => {
    expandedStates[group.groupKey || group.type] = group.expanded;
});


        const grouped = {};
        const objectFolderFiles = [];
        const layoutRecordsByObject = {};
        const unresolvedLayouts = [];
        const lifecycleLookup =
            buildLatestPlanLifecycleLookup(this.latestDeploymentItems);
        this.savedComparisonResults.forEach(record => {
            if (
                !recordMatchesSearch(record, this.searchKeyword)
            ) {
                return;
            }

            // Presentation-only filters (AND with Search). Do not mutate savedComparisonResults.
            if (
                !this._recordMatchesComparisonSummaryFilters(record)
            ) {
                return;
            }

            const lifecycle =
                resolveLatestPlanLifecycle(record, lifecycleLookup);
            const lifecycleFilter = this.filterLifecycleStatus || 'ALL';
            if (
                lifecycleFilter !== 'ALL' &&
                lifecycle.label !== lifecycleFilter
            ) {
                return;
            }

            const flowPresentation = enrichFlowComparisonRow(
                record,
                record.File_Name__c
            );
            const enrichedFile = {
    ...record,
    Deployment_Intent__c: this._resolveDeploymentIntent(record),
    Selected_For_Deployment__c:
        this._resolveDeploymentIntent(record) === 'Deploy',
    badgeClass: this.getBadgeClass(record.Change_Type__c),
    showLifecycleBadge: lifecycle.showBadge,
    lifecycleLabel: lifecycle.label,
    lifecycleBadgeClass: lifecycle.cssClass,
    flowStatus: record.Flow_Status__c,
    flowDisplayName: flowPresentation.flowDisplayName || record.File_Name__c,
    flowDefinitionDeveloperName: flowPresentation.flowDefinitionDeveloperName
};

            if (isLayoutRecord(record)) {
                const parentObject = extractLayoutParentObject(record);
                if (parentObject) {
                    if (!layoutRecordsByObject[parentObject]) {
                        layoutRecordsByObject[parentObject] = [];
                    }
                    layoutRecordsByObject[parentObject].push(enrichedFile);
                } else {
                    unresolvedLayouts.push(enrichedFile);
                }
                return;
            }

            if (isObjectFolderMetadataPath(record.File_Path__c)) {
                objectFolderFiles.push(enrichedFile);
                return;
            }

            const type = this._resolveDisplayGroupType(record);
            if (!grouped[type]) {
                grouped[type] = {
    type: type,
    groupKey: type,
    count: 0,
    expanded: expandedStates[type] || false,
    files: []
};
            }
            grouped[type].count++;
            grouped[type].files.push(enrichedFile);
        });

        if (objectFolderFiles.length) {
            const objectGroupKey = 'CustomObject';
            if (!grouped[objectGroupKey]) {
                grouped[objectGroupKey] = {
                    type: objectGroupKey,
                    groupKey: objectGroupKey,
                    count: 0,
                    expanded: expandedStates[objectGroupKey] || false,
                    files: []
                };
            }

            grouped[objectGroupKey].files.push(...objectFolderFiles);
            grouped[objectGroupKey].count =
                grouped[objectGroupKey].files.length;
        }
        
        const groupedResults =
        Object.values(grouped);

groupedResults.forEach(group => {

    if (group.type === 'CustomObject') {

        group.objectGroups =
            this.groupCustomObjectFiles(
                group.files
            );

    }

    if (group.type === 'Flow') {

        group.flowGroups =
            this.groupFlowFiles(
                group.files
            );

    }

    if (group.type === 'LWC') {

        group.lwcGroups =
            this.groupLwcFiles(
                group.files
            );

    }

    group.showNestedContent =
        group.suppressTypeHeader === true || group.expanded === true;

});

this._mergeLayoutRecordsIntoGroups(
    groupedResults,
    layoutRecordsByObject,
    unresolvedLayouts,
    expandedStates
);

groupedResults.forEach((group) => {
    group.showNestedContent =
        group.suppressTypeHeader === true || group.expanded === true;
    group.hasRemainingFiles =
        group.type === 'ApexClass' &&
        Array.isArray(group.files) &&
        group.files.length > 0;
    group.bulkChangeTypeActions = buildBulkChangeTypeActions(
        this.savedComparisonResults,
        group.type
    );
    group.hasBulkChangeTypeActions =
        group.bulkChangeTypeActions.length > 0;
    group.bulkToolbarAriaLabel = group.hasBulkChangeTypeActions
        ? `Bulk deployment intent actions for ${group.type}`
        : '';
});

this.groupedComparisonResults =
    groupedResults;

console.log(
    'Grouped Results:',
    this.groupedComparisonResults
);

console.log(
    JSON.stringify(
        this.groupedComparisonResults
    )
);

    }

    /**
     * Presentation-only — nest Layout comparison rows under their parent object.
     * Does not mutate savedComparisonResults or deployment fields.
     */
    _mergeLayoutRecordsIntoGroups(
        groupedResults,
        layoutRecordsByObject,
        unresolvedLayouts,
        expandedStates
    ) {
        const remaining = new Map(Object.entries(layoutRecordsByObject));

        const bumpCount = (group, amount) => {
            group.count = (group.count || 0) + amount;
        };

        const customGroup = groupedResults.find(
            (group) => group.type === 'CustomObject'
        );
        if (customGroup?.objectGroups) {
            customGroup.objectGroups.forEach((objectGroup) => {
                const layouts = remaining.get(objectGroup.objectName);
                if (!layouts?.length) {
                    return;
                }

                attachPageLayoutsToObjectGroup(objectGroup, layouts);
                bumpCount(customGroup, layouts.length);
                remaining.delete(objectGroup.objectName);
            });
        }

        const unlinkedLayoutFiles = buildUnlinkedLayoutFiles(
            unresolvedLayouts,
            Object.fromEntries(remaining)
        );

        if (unlinkedLayoutFiles.length > 0) {
            let layoutGroup = groupedResults.find(
                (group) => group.groupKey === 'Layout'
            );
            if (!layoutGroup) {
                layoutGroup = {
                    type: 'Layout',
                    groupKey: 'Layout',
                    count: 0,
                    expanded: expandedStates.Layout || false,
                    files: []
                };
                groupedResults.push(layoutGroup);
            }

            layoutGroup.files.push(...unlinkedLayoutFiles);
            layoutGroup.count += unlinkedLayoutFiles.length;
        }
    }

    _persistLatestPlanLifecycleStatus({
        comparisonId,
        deploymentPlanId,
        packageMembers,
        targetStatus
    }) {
        if (
            !comparisonId ||
            !deploymentPlanId ||
            !Array.isArray(packageMembers) ||
            packageMembers.length === 0 ||
            this.selectedComparison !== comparisonId ||
            this.currentDeploymentPlanId !== deploymentPlanId
        ) {
            return Promise.resolve();
        }

        return updateLatestDeploymentItemStatuses({
            comparisonId,
            expectedDeploymentPlanId: deploymentPlanId,
            packageMembersJson: JSON.stringify(packageMembers),
            targetStatus
        })
            .then((items) => {
                if (
                    this.selectedComparison !== comparisonId ||
                    this.currentDeploymentPlanId !== deploymentPlanId
                ) {
                    return;
                }

                this.latestDeploymentItems = items || [];
                this.buildGroupedResults();
            })
            .catch((error) => {
                // Lifecycle persistence must not alter validation/deploy outcome.
                console.error('Lifecycle status persistence failed', error);
            });
    }


    _resolveDisplayGroupType(record) {

        const storedType = record.Metadata_Type__c;

        if (storedType && storedType !== 'Other') {
            return storedType;
        }

        const filePath = record.File_Path__c || '';
        const fileName = record.File_Name__c || '';

        if (
            filePath.includes('/namedCredentials/') ||
            fileName.endsWith('.namedCredential-meta.xml')
        ) {
            return 'NamedCredential';
        }

        if (
            filePath.includes('/labels/') ||
            fileName.endsWith('.labels-meta.xml')
        ) {
            return 'CustomLabel';
        }

        if (
            filePath.includes('/customMetadata/') ||
            fileName.endsWith('.md-meta.xml')
        ) {
            return 'CustomMetadata';
        }

        if (
            filePath.includes('/layouts/') ||
            filePath.startsWith('layouts/') ||
            fileName.endsWith('.layout-meta.xml')
        ) {
            return 'Layout';
        }

        return storedType || 'Other';

    }


    getBadgeClass(changeType) {
        switch (changeType) {
            case 'NEW':      return 'badge-new';
            case 'MODIFIED': return 'badge-modified';
            case 'DELETED':  return 'badge-deleted';
            default:         return 'badge-default';
        }
    }

    toggleGroup(event) {
        const selectedKey =
            event.currentTarget.dataset.groupKey ||
            event.currentTarget.dataset.type;
        this.groupedComparisonResults = this.groupedComparisonResults.map(group => {
            if ((group.groupKey || group.type) === selectedKey) {
                const expanded = !group.expanded;
                return {
                    ...group,
                    expanded,
                    showNestedContent:
                        expanded || group.suppressTypeHeader === true
                };
            }
            return group;
        });
    }


    toggleObjectGroup(event) {

    const metadataType =
        event.currentTarget.dataset.type;

    const objectName =
        event.currentTarget.dataset.object;

    this.groupedComparisonResults =
        this.groupedComparisonResults.map(group => {

            if (
                group.type === metadataType &&
                group.objectGroups
            ) {

                group.objectGroups =
                    group.objectGroups.map(obj => {

                        if (
                            obj.objectName ===
                            objectName
                        ) {

                            return {
                                ...obj,
                                expanded:
                                    !obj.expanded
                            };

                        }

                        return obj;

                    });

            }

            return { ...group };

        });

}

toggleMetadataGroup(event) {

    const metadataType =
        event.currentTarget.dataset.type;

    const objectName =
        event.currentTarget.dataset.object;

    const categoryName =
        event.currentTarget.dataset.category;

    this.groupedComparisonResults =
        this.groupedComparisonResults.map(group => {

            if (
                group.type === metadataType &&
                group.objectGroups
            ) {

                group.objectGroups =
                    group.objectGroups.map(obj => {

                        if (
                            obj.objectName ===
                            objectName
                        ) {

                            obj.metadataGroups =
                                obj.metadataGroups.map(cat => {

                                    if (
                                        cat.categoryName ===
                                        categoryName
                                    ) {

                                        return {
                                            ...cat,
                                            expanded:
                                                !cat.expanded
                                        };

                                    }

                                    return cat;

                                });

                        }

                        return {
                            ...obj
                        };

                    });

            }

            return {
                ...group
            };

        });

}

    handleFileClick(event) {
        const fileId = event.currentTarget.dataset.id;
        this.selectedFile = this.savedComparisonResults.find(file => file.Id === fileId);
        this.differenceReport = null;
        this.showRawDiff = false;
        this.handleViewDifference();
    }

    closeFileDetailsModal() {
        this.showFileDetailsModal = false;
        this.selectedFile = null;
    }

    handleViewDifference() {
        this.aiExplanation = '';
        this.isLoadingDiff = true;
        getDifferenceReport({
            sourceBranch: this.sourceBranch,
            destinationBranch: this.destinationBranch,
            filePath: this.selectedFile.File_Path__c
        })
        .then(result => {
            const response = JSON.parse(result);
            this.isLoadingDiff = false;
            if (response.success) {
                this.differenceReport = response;
                this.formattedDiff = this.formatDiff(response.diff || '');
                // NEW / MODIFIED / DELETED default to Split View; Unified via tabs.
                this.diffViewMode = 'split';
                this.showRawDiff = false;
                this.showDiffModal = true;
                // eslint-disable-next-line @lwc/lwc/no-async-operation
                requestAnimationFrame(() => {
                    const content = this.template.querySelector(
                        '.diff-report-modal .diff-report-content'
                    );
                    if (content) {
                        content.scrollTop = 0;
                    }

                    const modalSection = this.template.querySelector(
                        '.diff-report-modal'
                    )?.closest('section.slds-modal');
                    if (modalSection) {
                        modalSection.scrollTop = 0;
                    }
                });
            } else {
                alert(response.error);
            }
        })
        .catch(error => {
            this.isLoadingDiff = false;
            console.error(error);
        });
    }

    formatDiff(diffText) {
        return diffText.split('\n').map((line, index) => {
            let cssClass = 'normal-line';
            if (line.startsWith('+') && !line.startsWith('+++')) {
                cssClass = 'added-line';
            } else if (line.startsWith('-') && !line.startsWith('---')) {
                cssClass = 'removed-line';
            }
            return { id: index, text: line, className: cssClass };
        });
    }

    closeDiffModal() {
        this.showDiffModal = false;
        this.showRawDiff = false;
        this.diffViewMode = 'split';
        this.differenceReport = null;
        this.formattedDiff = [];
        this.aiExplanation = '';
    }

    get isDeleted() {
        return this.differenceReport && this.differenceReport.changeType === 'DELETED';
    }

    get isNew() {
        return this.differenceReport && this.differenceReport.changeType === 'NEW';
    }

    get isModified() {
        return this.differenceReport && this.differenceReport.changeType === 'MODIFIED';
    }

    /** Presentation-only — Split vs Unified toggle (NEW / MODIFIED / DELETED). */
    diffViewMode = 'split';

    get supportsDiffViewTabs() {
        return this.isNew || this.isModified || this.isDeleted;
    }

    get showSplitView() {
        return this.supportsDiffViewTabs && this.diffViewMode === 'split';
    }

    /** MODIFIED keeps paired side-by-side rows (unchanged). */
    get showSplitPairedRows() {
        return this.showSplitView && this.isModified;
    }

    /** NEW / DELETED: one content pane + one enterprise placeholder. */
    get showSplitAsymmetric() {
        return this.showSplitView && (this.isNew || this.isDeleted);
    }

    get showSplitSourcePlaceholder() {
        return this.showSplitAsymmetric && this.isNew;
    }

    get showSplitDestinationPlaceholder() {
        return this.showSplitAsymmetric && this.isDeleted;
    }

    get showUnifiedDiffPanel() {
        if (!this.differenceReport) {
            return false;
        }
        if (this.supportsDiffViewTabs) {
            return this.diffViewMode === 'unified';
        }
        return this.showRawDiff;
    }

    get isSplitViewMode() {
        return this.diffViewMode === 'split';
    }

    get isUnifiedViewMode() {
        return this.diffViewMode === 'unified';
    }

    get splitViewTabClass() {
        return this.isSplitViewMode
            ? 'diff-view-tab diff-view-tab_active'
            : 'diff-view-tab';
    }

    get unifiedViewTabClass() {
        return this.isUnifiedViewMode
            ? 'diff-view-tab diff-view-tab_active'
            : 'diff-view-tab';
    }

    /**
     * Presentation-only — GitHub-style rows from existing unified diff.
     */
    get splitDiffRows() {
        return this._buildSplitDiffRows(
            this.differenceReport?.diff || ''
        );
    }

    handleDiffViewModeSelect(event) {
        const mode = event.currentTarget.dataset.mode;
        if (mode !== 'split' && mode !== 'unified') {
            return;
        }
        this.diffViewMode = mode;
    }

    toggleRawDiff() {
        this.showRawDiff = !this.showRawDiff;
    }

    /**
     * Presentation-only — parse unified Git diff into left/right columns.
     * Left = Source (old / -), Right = Destination (new / +).
     */
    _buildSplitDiffRows(diffText) {
        const lines = String(diffText || '').split('\n');
        const rows = [];
        const pendingRemovals = [];
        let rowId = 0;

        const flushRemovals = () => {
            while (pendingRemovals.length) {
                const leftText = pendingRemovals.shift();
                rows.push({
                    id: `split-${rowId++}`,
                    leftText,
                    rightText: '',
                    leftClass: 'split-line split-line_removed',
                    rightClass: 'split-line split-line_empty',
                    isHeader: false
                });
            }
        };

        lines.forEach((line) => {
            if (line.startsWith('---') || line.startsWith('+++')) {
                return;
            }

            if (line.startsWith('@@')) {
                flushRemovals();
                rows.push({
                    id: `split-${rowId++}`,
                    leftText: line,
                    rightText: line,
                    leftClass: 'split-line split-line_header',
                    rightClass: 'split-line split-line_header',
                    isHeader: true
                });
                return;
            }

            if (line.startsWith('-')) {
                pendingRemovals.push(line.substring(1));
                return;
            }

            if (line.startsWith('+')) {
                const rightText = line.substring(1);
                if (pendingRemovals.length) {
                    const leftText = pendingRemovals.shift();
                    rows.push({
                        id: `split-${rowId++}`,
                        leftText,
                        rightText,
                        leftClass: 'split-line split-line_removed',
                        rightClass: 'split-line split-line_added',
                        isHeader: false
                    });
                } else {
                    rows.push({
                        id: `split-${rowId++}`,
                        leftText: '',
                        rightText,
                        leftClass: 'split-line split-line_empty',
                        rightClass: 'split-line split-line_added',
                        isHeader: false
                    });
                }
                return;
            }

            flushRemovals();
            const contextText = line.startsWith(' ')
                ? line.substring(1)
                : line;
            rows.push({
                id: `split-${rowId++}`,
                leftText: contextText,
                rightText: contextText,
                leftClass: 'split-line split-line_context',
                rightClass: 'split-line split-line_context',
                isHeader: false
            });
        });

        flushRemovals();
        return rows;
    }

    get formattedDiffLines() {
        if (!this.differenceReport || !this.differenceReport.diff) {
            return [];
        }
        return this.differenceReport.diff.split('\n').map((line, index) => {
            let cssClass = 'diff-normal';
            if (line.startsWith('+')) {
                cssClass = 'diff-added';
            } else if (line.startsWith('-')) {
                cssClass = 'diff-removed';
            } else if (line.startsWith('@@')) {
                cssClass = 'diff-header';
            }
            return { id: index, text: line, cssClass };
        });
    }

    get statusMessage() {
        if (!this.differenceReport) { return ''; }
        if (this.differenceReport.changeType === 'NEW') {
            return 'Exists in Destination Org • Missing in Source Org';
        }
        if (this.differenceReport.changeType === 'DELETED') {
            return 'Exists in Source Org • Missing in Destination Org';
        }
        return 'Exists in Both Orgs • Content is Different';
    }

    handleSearch(event) {
        this.searchKeyword = event.target.value.toLowerCase();
        this.buildGroupedResults();
    }

    /**
     * Presentation-only — Deployment Intent filter for Comparison Summary.
     */
    handleDeploymentIntentFilterChange(event) {
        const value = event?.detail?.value ?? event?.target?.value ?? 'ALL';
        this.filterDeploymentIntent = value || 'ALL';
        this.buildGroupedResults();
    }

    /**
     * Presentation-only — Metadata Type filter for Comparison Summary.
     */
    handleMetadataTypeFilterChange(event) {
        const value = event?.detail?.value ?? event?.target?.value ?? 'ALL';
        this.filterMetadataType = value || 'ALL';
        this.buildGroupedResults();
    }

    /**
     * Presentation-only — Change Type filter for Comparison Summary.
     */
    handleChangeTypeFilterChange(event) {
        const value = event?.detail?.value ?? event?.target?.value ?? 'ALL';
        this.filterChangeType = value || 'ALL';
        this.buildGroupedResults();
    }

    /**
     * Presentation-only — Lifecycle Status filter for Comparison Summary.
     */
    handleLifecycleStatusFilterChange(event) {
        const value = event?.detail?.value ?? event?.target?.value ?? 'ALL';
        this.filterLifecycleStatus = value || 'ALL';
        this.buildGroupedResults();
    }

    /**
     * Presentation-only — reset Search + filters and rebuild grouped UI.
     */
    handleClearComparisonSummaryFilters() {
        this.searchKeyword = '';
        this.filterMetadataType = 'ALL';
        this.filterDeploymentIntent = 'ALL';
        this.filterChangeType = 'ALL';
        this.filterLifecycleStatus = 'ALL';
        this.buildGroupedResults();
    }

    /** Presentation-only — Clear Filters enabled when any criterion is active. */
    get isClearComparisonSummaryFiltersDisabled() {
        const searchEmpty = !this.searchKeyword;
        const metadataAll =
            !this.filterMetadataType ||
            this.filterMetadataType === 'ALL';
        const intentAll =
            !this.filterDeploymentIntent ||
            this.filterDeploymentIntent === 'ALL';
        const changeAll =
            !this.filterChangeType ||
            this.filterChangeType === 'ALL';
        const lifecycleAll =
            !this.filterLifecycleStatus ||
            this.filterLifecycleStatus === 'ALL';
        return (
            searchEmpty &&
            metadataAll &&
            intentAll &&
            changeAll &&
            lifecycleAll
        );
    }

    /** Presentation-only — visible file count from current grouped projection. */
    get comparisonSummaryVisibleCount() {
        return (this.groupedComparisonResults || []).reduce(
            (total, group) => total + (group.count || 0),
            0
        );
    }

    /** Presentation-only — complement to files/selected counters. */
    get comparisonSummaryShowingLabel() {
        const visible = this.comparisonSummaryVisibleCount;
        const total = (this.savedComparisonResults || []).length;
        const metadataFilter = this.filterMetadataType || 'ALL';

        if (metadataFilter !== 'ALL') {
            return `Showing ${visible} ${metadataFilter} Results`;
        }

        if (total > 0 && visible !== total) {
            return `Showing ${visible} of ${total} Results`;
        }
        return `Showing ${visible} Results`;
    }

    /**
     * Presentation-only — empty projection while working copy has data
     * (search/filters produced zero matches).
     */
    get showComparisonSummaryFilterEmptyState() {
        const total = (this.savedComparisonResults || []).length;
        return total > 0 && this.comparisonSummaryVisibleCount === 0;
    }

    /**
     * Presentation-only gate used by buildGroupedResults.
     * Does not mutate savedComparisonResults.
     */
    _recordMatchesComparisonSummaryFilters(record) {
        const metadataTypeFilter = this.filterMetadataType || 'ALL';
        if (metadataTypeFilter !== 'ALL') {
            if (this._resolveDisplayGroupType(record) !== metadataTypeFilter) {
                return false;
            }
        }

        const intentFilter = this.filterDeploymentIntent || 'ALL';
        if (intentFilter !== 'ALL') {
            const resolvedIntent = this._resolveDeploymentIntent(record);
            if (intentFilter === 'Deploy' && resolvedIntent !== 'Deploy') {
                return false;
            }
            if (intentFilter === 'Ignore' && resolvedIntent !== 'Ignore') {
                return false;
            }
            if (
                intentFilter === 'No Selection' &&
                resolvedIntent !== ''
            ) {
                return false;
            }
        }

        const changeTypeFilter = this.filterChangeType || 'ALL';
        if (changeTypeFilter !== 'ALL') {
            const changeType = record.Change_Type__c || '';
            if (changeType !== changeTypeFilter) {
                return false;
            }
        }

        return true;
    }

    // AI Summary Generation — business logic unchanged; success UX only appended after.
    async generateAISummary() {
        this.isGeneratingSummary = true;
        let generationSucceeded = false;
        try {
            const response = await fetch(
                `${BACKEND_BASE_URL}/api/ai/comparison-summary`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        model: this.selectedModel,
                        comparisonName: this.selectedComparisonLabel,
                        totalFiles: this.savedComparisonResults.length,
                        groupedResults: this.groupedComparisonResults.map(group => ({
                            type: group.type,
                            count: group.count
                        }))
                    })
                }
            );
            const result = await response.json();
            if (result.success) {
                this.aiProviderName = this.selectedModel === 'openai'
                    ? 'GPT-4o Mini'
                    : 'Gemini 2.5 Flash';
                this.aiSummary = result.summary
                    .replace('Executive Summary:', '📋 Executive Summary:\n')
                    .replace('Major Impact Areas:', '\n🎯 Major Impact Areas:\n')
                    .replace('Risk Level:', '\n⚠️ Risk Level:\n')
                    .replace('Recommended Testing:', '\n🧪 Recommended Testing:\n');
                this.formattedAiSummary = this.aiSummary
                    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                    .replace(/\n/g, '<br>');
                generationSucceeded = true;
            }
        } catch(error) {
            console.error(error);
        }
        this.isGeneratingSummary = false;

        // Presentation UX — only after successful generation.
        // Modal stays open during generation; failures keep modal open for retry.
        if (generationSucceeded) {
            this.closeStage3Modal();
            await new Promise((resolve) => {
                // eslint-disable-next-line @lwc/lwc/no-async-operation
                setTimeout(resolve, 200);
            });
            this._revealExistingAiSummaryCard();
        }
    }

    /**
     * Presentation-only — scroll to existing AI Summary and apply a brief highlight.
     * Reuses data-id="comparison-ai-summary"; does not create another summary.
     */
    _revealExistingAiSummaryCard() {
        const target = this.template.querySelector(
            '[data-id="comparison-ai-summary"]'
        );
        if (!target) {
            return;
        }
        if (typeof target.scrollIntoView === 'function') {
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        target.classList.add('ai-summary-reveal-highlight');
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        window.setTimeout(() => {
            target.classList.remove('ai-summary-reveal-highlight');
        }, 1000);
    }

    async handleExplainWithAI() {
        this.isGeneratingExplanation = true;
        try {
            const response = await fetch(
                `${BACKEND_BASE_URL}/api/ai/explain-diff`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        model: this.selectedModel,
                        fileName: this.selectedFile.File_Name__c,
                        metadataType: this.selectedFile.Metadata_Type__c,
                        diff: this.differenceReport.diff
                    })
                }
            );
            const result = await response.json();
            if (result.success) {
                this.aiProviderName = this.selectedModel === 'openai'
                    ? 'GPT-4o Mini'
                    : 'Gemini 2.5 Flash';
                this.aiExplanation = result.explanation;
            } else {
                alert(result.error);
            }
        } catch(error) {
            console.error(error);
        }
        this.isGeneratingExplanation = false;
    }

    get modelOptions() {
        return [
            { label: 'Gemini 2.5 Flash', value: 'gemini' },
            { label: 'GPT-4o Mini',      value: 'openai' }
        ];
    }

    handleModelChange(event) {
        this.selectedModel = event.detail.value;
    }

    openNewComparisonModal() {
        if (this.isRetrievalInProgress) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Metadata Retrieval in Progress',
                    message:
                        'Please wait until metadata retrieval finishes before creating a new comparison.',
                    variant: 'info',
                    mode: 'dismissable'
                })
            );
            return;
        }
        this.isNewComparisonModalOpen = true;
    }

    closeNewComparisonModal() {
        this.isNewComparisonModalOpen = false;
    }

    openConnectOrgModal() {
        if (this.isRetrievalInProgress) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Metadata Retrieval in Progress',
                    message:
                        'Please wait until metadata retrieval finishes before connecting a new org.',
                    variant: 'info',
                    mode: 'dismissable'
                })
            );
            return;
        }
        this.isConnectOrgModalOpen = true;
    }

    closeConnectOrgModal() {
        this.isConnectOrgModalOpen = false;
    }

    handleSaveComparisonFromModal() {
        if (!this.comparisonName) {
            alert('Please enter Comparison Name');
            return;
        }
        if (!this.sourceOrgId) {
            alert('Please select Source Org');
            return;
        }
        if (!this.destinationOrgId) {
            alert('Please select Destination Org');
            return;
        }
        saveComparison({
            comparisonName:   this.comparisonName,
            sourceOrgId:      this.sourceOrgId,
            destinationOrgId: this.destinationOrgId
        })
        .then(() => {
            refreshApex(this.wiredComparisonResult);
            this.closeNewComparisonModal();
            alert('Comparison Saved Successfully');
        })
        .catch(error => {
            console.error(error);
        });
    }

    get totalDiffCount() {
        return this.savedComparisonResults ? this.savedComparisonResults.length : 0;
    }

    get kpiAdded() {
        if (!this.savedComparisonResults) return 0;
        return this.savedComparisonResults.filter(r => r.Change_Type__c === 'NEW').length;
    }

    get kpiModified() {
        if (!this.savedComparisonResults) return 0;
        return this.savedComparisonResults.filter(r => r.Change_Type__c === 'MODIFIED').length;
    }

    get kpiDeleted() {
        if (!this.savedComparisonResults) return 0;
        return this.savedComparisonResults.filter(r => r.Change_Type__c === 'DELETED').length;
    }

    /**
     * Presentation-only — largest metadata type from savedComparisonResults.
     * Uses existing _resolveDisplayGroupType; no backend.
     */
    get largestMetadataTypeLabel() {
        const top = this.topMetadataTypeBreakdown;
        if (!top.length) {
            return '—';
        }
        return `${top[0].type} (${top[0].count})`;
    }

    /**
     * Presentation-only — Top 5 metadata types by count from working copy.
     * Same display-group typing as Metadata Type filter.
     */
    get topMetadataTypeBreakdown() {
        const counts = {};
        (this.savedComparisonResults || []).forEach((record) => {
            const type = this._resolveDisplayGroupType(record);
            if (!type) {
                return;
            }
            counts[type] = (counts[type] || 0) + 1;
        });

        return Object.keys(counts)
            .sort((a, b) => {
                const diff = counts[b] - counts[a];
                return diff !== 0 ? diff : a.localeCompare(b);
            })
            .slice(0, 5)
            .map((type) => ({
                key: type,
                type,
                count: counts[type]
            }));
    }

    get hasTopMetadataTypeBreakdown() {
        return this.topMetadataTypeBreakdown.length > 0;
    }

    /**
     * Presentation-only — SVG donut segments from existing KPI getters.
     * Percentages are for chart rendering only.
     */
    get changeDistributionChart() {
        const added = this.kpiAdded || 0;
        const modified = this.kpiModified || 0;
        const deleted = this.kpiDeleted || 0;
        const total = added + modified + deleted;
        const radius = 42;
        const circumference = 2 * Math.PI * radius;

        if (total === 0) {
            return {
                total: 0,
                addedDash: `0 ${circumference}`,
                addedOffset: '0',
                modifiedDash: `0 ${circumference}`,
                modifiedOffset: '0',
                deletedDash: `0 ${circumference}`,
                deletedOffset: '0',
                addedPct: 0,
                modifiedPct: 0,
                deletedPct: 0
            };
        }

        const addedLen = (added / total) * circumference;
        const modifiedLen = (modified / total) * circumference;
        const deletedLen = (deleted / total) * circumference;

        return {
            total,
            addedDash: `${addedLen} ${circumference}`,
            addedOffset: '0',
            modifiedDash: `${modifiedLen} ${circumference}`,
            modifiedOffset: `${-addedLen}`,
            deletedDash: `${deletedLen} ${circumference}`,
            deletedOffset: `${-(addedLen + modifiedLen)}`,
            addedPct: Math.round((added / total) * 100),
            modifiedPct: Math.round((modified / total) * 100),
            deletedPct: Math.round((deleted / total) * 100)
        };
    }

    get hasChangeDistributionData() {
        return (this.changeDistributionChart.total || 0) > 0;
    }

    get changeDistributionAriaLabel() {
        const chart = this.changeDistributionChart;
        return `Change distribution: ${this.kpiAdded} new (${chart.addedPct}%), ${this.kpiModified} modified (${chart.modifiedPct}%), ${this.kpiDeleted} deleted (${chart.deletedPct}%)`;
    }

    /**
     * Presentation-only — readiness from selectedFileCount only.
     */
    get deploymentReadinessLabel() {
        return this.selectedFileCount > 0
            ? 'Ready'
            : 'Select metadata to continue';
    }

    get deploymentReadinessValueClass() {
        return this.selectedFileCount > 0
            ? 'cmp-insight-value cmp-insight-value_ready'
            : 'cmp-insight-value cmp-insight-value_pending';
    }

    /** Presentation-only — empty-state toggle for Deployment Readiness. */
    get hasSelectedMetadataForPlan() {
        return this.selectedFileCount > 0;
    }

    /** Presentation-only — whether existing AI summary state is populated. */
    get hasAiSummary() {
        return !!this.aiSummary;
    }

    get aiAnalysisStatusLabel() {
        if (this.isGeneratingSummary) {
            return 'Generating';
        }
        return this.aiSummary ? 'Ready' : 'Not Generated';
    }

    get aiAnalysisModelLabel() {
        if (this.selectedModel === 'openai') {
            return 'GPT-4o Mini';
        }
        if (this.selectedModel === 'gemini') {
            return 'Gemini 2.5 Flash';
        }
        return this.selectedModel || '—';
    }

    get aiSummaryAvailabilityLabel() {
        return this.aiSummary ? 'Available' : 'Not Available';
    }

    get aiSummaryReportToggleLabel() {
        return this.isAiSummaryReportExpanded ? 'Collapse' : 'Expand';
    }

    /**
     * Presentation-only — parse existing aiSummary text into report sections.
     * Does not mutate aiSummary / formattedAiSummary or call generation.
     */
    get aiSummaryReport() {
        return this._buildAiSummaryReport(this.aiSummary);
    }

    get hasAiSummaryExecutive() {
        return !!(this.aiSummaryReport?.executiveSummary);
    }

    get hasAiSummaryImpactItems() {
        return (this.aiSummaryReport?.impactItems || []).length > 0;
    }

    get hasAiSummaryRisk() {
        return !!(
            this.aiSummaryReport?.riskLevel ||
            this.aiSummaryReport?.riskExplanation
        );
    }

    get hasAiSummaryTestingItems() {
        return (this.aiSummaryReport?.testingItems || []).length > 0;
    }

    get hasAiSummaryRecommendations() {
        return (this.aiSummaryReport?.recommendationItems || []).length > 0;
    }

    get showAiSummaryRawFallback() {
        return (
            !!this.aiSummary &&
            !this.hasAiSummaryExecutive &&
            !this.hasAiSummaryImpactItems &&
            !this.hasAiSummaryRisk &&
            !this.hasAiSummaryTestingItems &&
            !this.hasAiSummaryRecommendations
        );
    }

    get aiSummaryRiskBadgeClass() {
        const level = (this.aiSummaryReport?.riskLevel || '').toLowerCase();
        if (level === 'high') {
            return 'slds-badge slds-theme_error ai-report-risk-badge';
        }
        if (level === 'medium') {
            return 'slds-badge slds-theme_warning ai-report-risk-badge';
        }
        if (level === 'low') {
            return 'slds-badge slds-theme_success ai-report-risk-badge';
        }
        return 'slds-badge slds-theme_info ai-report-risk-badge';
    }

    handleToggleAiSummaryReport() {
        this.isAiSummaryReportExpanded = !this.isAiSummaryReportExpanded;
    }

    handleCopyAiSummary() {
        const text = this.aiSummary || '';
        if (!text) {
            return;
        }
        if (navigator?.clipboard?.writeText) {
            navigator.clipboard.writeText(text).catch(() => {
                /* presentation-only; ignore clipboard failures */
            });
        }
    }

    _buildAiSummaryReport(summaryText) {
        if (!summaryText) {
            return {
                executiveSummary: '',
                impactItems: [],
                riskLevel: '',
                riskExplanation: '',
                testingItems: [],
                recommendationItems: [],
                fallbackHtml: ''
            };
        }

        const normalized = String(summaryText)
            .replace(/📋\s*/g, '')
            .replace(/🎯\s*/g, '')
            .replace(/⚠️\s*/g, '')
            .replace(/🧪\s*/g, '')
            .replace(/\r\n/g, '\n');

        const sections = this._extractAiSummarySections(normalized);
        const executiveSummary = (sections.executive || '').trim();
        const impactItems = this._parseAiImpactItems(sections.impact || '');
        const risk = this._parseAiRiskSection(sections.risk || '');
        const testingItems = this._parseAiBulletItems(sections.testing || '');
        const recommendationItems = this._parseAiBulletItems(
            sections.recommendations || ''
        );

        return {
            executiveSummary,
            impactItems,
            riskLevel: risk.level,
            riskExplanation: risk.explanation,
            testingItems,
            recommendationItems,
            fallbackHtml: this.formattedAiSummary || ''
        };
    }

    _extractAiSummarySections(text) {
        const markers = [
            { key: 'executive', label: 'Executive Summary' },
            { key: 'impact', label: 'Major Impact Areas' },
            { key: 'risk', label: 'Risk Level' },
            { key: 'testing', label: 'Recommended Testing' },
            { key: 'recommendations', label: 'Recommendations' }
        ];

        const found = markers
            .map((marker) => {
                const re = new RegExp(
                    `(?:^|\\n)\\s*${marker.label}\\s*:?\\s*`,
                    'i'
                );
                const match = re.exec(text);
                if (!match) {
                    return null;
                }
                return {
                    key: marker.key,
                    start: match.index,
                    contentStart: match.index + match[0].length
                };
            })
            .filter(Boolean)
            .sort((a, b) => a.start - b.start);

        const sections = {
            executive: '',
            impact: '',
            risk: '',
            testing: '',
            recommendations: ''
        };

        if (!found.length) {
            sections.executive = text.trim();
            return sections;
        }

        found.forEach((entry, index) => {
            const end =
                index + 1 < found.length ? found[index + 1].start : text.length;
            sections[entry.key] = text.slice(entry.contentStart, end).trim();
        });

        return sections;
    }

    _parseAiImpactItems(sectionText) {
        const lines = this._splitAiContentLines(sectionText);
        const icons = [
            'utility:database',
            'utility:apex',
            'utility:desktop',
            'utility:flow',
            'utility:settings',
            'utility:layers',
            'utility:world'
        ];

        return lines
            .map((line, index) => {
                const cleaned = line
                    .replace(/^[-•*]\s*/, '')
                    .replace(/^\d+[\).\]]\s*/, '')
                    .replace(/\*\*/g, '')
                    .trim();
                if (!cleaned) {
                    return null;
                }

                let label = cleaned;
                let detail = '';

                const countMatch = cleaned.match(
                    /^(.+?)\s*[-–—:|]\s*(\d[\d,]*)\s*(Components?|Files?|Items?)?\s*$/i
                );
                if (countMatch) {
                    label = countMatch[1].trim();
                    const unit = countMatch[3] ? ` ${countMatch[3]}` : ' Components';
                    detail = `${countMatch[2]}${unit}`;
                } else {
                    const parenMatch = cleaned.match(
                        /^(.+?)\s*\((\d[\d,]*.*?)\)\s*$/
                    );
                    if (parenMatch) {
                        label = parenMatch[1].trim();
                        detail = parenMatch[2].trim();
                    }
                }

                return {
                    key: `impact-${index}`,
                    label,
                    detail,
                    iconName: icons[index % icons.length]
                };
            })
            .filter(Boolean);
    }

    _parseAiRiskSection(sectionText) {
        const text = (sectionText || '').trim();
        if (!text) {
            return { level: '', explanation: '' };
        }

        const levelMatch = text.match(/\b(High|Medium|Low)\b/i);
        const level = levelMatch ? levelMatch[1] : '';
        let explanation = text;
        if (level) {
            explanation = text
                .replace(new RegExp(`^\\s*${level}\\s*[-–—:]?\\s*`, 'i'), '')
                .trim();
        }
        return { level, explanation };
    }

    _parseAiBulletItems(sectionText) {
        return this._splitAiContentLines(sectionText)
            .map((line, index) => {
                const text = line
                    .replace(/^[-•*]\s*/, '')
                    .replace(/^\d+[\).\]]\s*/, '')
                    .replace(/^✓\s*/, '')
                    .replace(/\*\*/g, '')
                    .trim();
                if (!text) {
                    return null;
                }
                return {
                    key: `item-${index}`,
                    text
                };
            })
            .filter(Boolean);
    }

    _splitAiContentLines(sectionText) {
        return String(sectionText || '')
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line.length > 0);
    }

    /**
     * Presentation-only — navigate to existing AI Summary card, or open
     * Stage 3 modal so the user can use the single Generate AI Summary path.
     * Does not generate AI and does not create a new summary surface.
     */
    handleViewAiAnalysis() {
        if (this.aiSummary) {
            const target = this.template.querySelector(
                '[data-id="comparison-ai-summary"]'
            );
            if (target && typeof target.scrollIntoView === 'function') {
                target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
            return;
        }
        this.openStage3Modal();
    }

    checkMigrationStatus() {

    getMigrationStatus()
        .then(result => {

            const response =
                JSON.parse(result);

            console.log(
                'Migration Status:',
                response.status
            );

            if (this.activeMigrationType === 'Source') {

                this.sourceStatusMessage =
                    response.status;

            }

            if (this.activeMigrationType === 'Destination') {

                this.destinationStatusMessage =
                    response.status;

            }

            if (response.status === 'Push completed') {

    clearInterval(
        this.statusPollingInterval
    );

    this._clearRetrievalRunningFlags();

    if (this.activeMigrationType === 'Source') {

        updateMigrationStatus({
            comparisonId: this.selectedComparison,
            branchName: this.sourceBranch,
            migrationType: 'Source'
        })
        .then(() => {
            this.refreshComparisonDetails();
        });

    }

    if (this.activeMigrationType === 'Destination') {

        updateMigrationStatus({
            comparisonId: this.selectedComparison,
            branchName: this.destinationBranch,
            migrationType: 'Destination'
        })
        .then(() => {
            this.refreshComparisonDetails();
        });

    }

}

            if (response.status === 'Migration failed') {

                clearInterval(
                    this.statusPollingInterval
                );

                this._clearRetrievalRunningFlags();

            }

        })
        .catch(error => {

            console.error(
                'Status Check Error',
                error
            );

        });

}

get disableSourceButton() {

    return this.sourceMigrationCompleted ||
           this.isSourceRetrievalRunning;

}

get disableDestinationButton() {

    return this.destinationMigrationCompleted ||
           this.isSourceRetrievalRunning ||
           this.isDestinationRetrievalRunning;

}


groupCustomObjectFiles(files) {
    const grouped = {};

    files.forEach(file => {

        const path = file.File_Path__c || '';

        const match =
            path.match(/objects\/([^\/]+)\//);

        const objectName =
            match ? match[1] : 'Other';

        if (!grouped[objectName]) {
            grouped[objectName] = [];
        }

        grouped[objectName].push(file);
    });

    return Object.keys(grouped).map(name => {

    return {

        objectName: name,

        expanded: false,

        files:
            grouped[name],

        metadataGroups:
            this.groupMetadataCategories(
                grouped[name]
            )

    };

});
}

groupMetadataCategories(files) {

    const categories = {};

    files.forEach(file => {

        const fileName =
            file.File_Name__c || '';

        let category =
            'Other';

        if (
            fileName.includes(
                '.field-meta.xml'
            )
        ) {
            category = 'Fields';
        }
        else if (
            fileName.includes(
                '.validationRule-meta.xml'
            )
        ) {
            category =
                'Validation Rules';
        }
        else if (
            fileName.includes(
                '.recordType-meta.xml'
            )
        ) {
            category =
                'Record Types';
        }
        else if (
            fileName.includes(
                '.listView-meta.xml'
            )
        ) {
            category =
                'List Views';
        }
        else if (
            fileName.includes(
                '.object-meta.xml'
            )
        ) {
            category =
                'Object Definition';
        }
        else if (
            fileName.includes(
                '.compactLayout-meta.xml'
            )
        ) {
            category = 'Compact Layouts';
        }
        else if (
            fileName.includes(
                '.fieldSet-meta.xml'
            )
        ) {
            category = 'Field Sets';
        }
        else if (
            fileName.includes(
                '.sharingReason-meta.xml'
            )
        ) {
            category = 'Sharing Reasons';
        }
        else if (
            fileName.includes(
                '.webLink-meta.xml'
            )
        ) {
            category = 'Web Links';
        }
        else if (
            fileName.includes(
                '.index-meta.xml'
            )
        ) {
            category = 'Indexes';
        }
        else if (
            fileName.includes(
                '.businessProcess-meta.xml'
            )
        ) {
            category = 'Business Processes';
        }

        if (
            !categories[category]
        ) {

            categories[category] = {
                categoryName:
                    category,
                expanded: false,
                files: []
            };

        }

        categories[category]
            .files
            .push(file);

    });

    return Object.values(
        categories
    );

}

groupFlowFiles(files) {

    const groups = {
        Active: [],
        Inactive: [],
        Other: []
    };

    files.forEach(file => {

        const bucket = resolveFlowCategoryBucket(file);

        if (bucket === 'Active') {

            groups.Active.push(file);

        }
        else if (bucket === 'Inactive') {

            groups.Inactive.push(file);

        }
        else {

            groups.Other.push(file);

        }

    });

    return [

        {
            groupName: 'Active Flows',
            expanded: false,
            files: groups.Active
        },

        {
            groupName: 'Inactive Flows',
            expanded: false,
            files: groups.Inactive
        },

        {
            groupName: 'Other Flows',
            expanded: false,
            files: groups.Other
        }

    ].filter(group => group.files.length > 0);

}

/**
 * Presentation-only — group LWC files by bundle name.
 * Same nested UI pattern as Flow/CustomObject; does not mutate savedComparisonResults.
 * Bundle intent is always derived from child files — never persisted.
 */
groupLwcFiles(files) {
    const previousExpanded = {};
    const existingLwcGroup = (this.groupedComparisonResults || []).find(
        (group) => group.type === 'LWC' && group.lwcGroups
    );
    (existingLwcGroup?.lwcGroups || []).forEach((bundle) => {
        previousExpanded[bundle.bundleName] = bundle.expanded;
    });

    const grouped = {};

    (files || []).forEach((file) => {
        const bundleName = this._extractLwcBundleName(file);
        if (!grouped[bundleName]) {
            grouped[bundleName] = [];
        }
        grouped[bundleName].push(file);
    });

    return Object.keys(grouped)
        .sort((a, b) => a.localeCompare(b))
        .map((name) => {
            const bundleFiles = grouped[name];
            const derived = this._deriveLwcBundleIntent(bundleFiles);
            return {
                bundleName: name,
                expanded: previousExpanded[name] === true,
                files: bundleFiles,
                bundleIntent: derived.value,
                bundleIntentPlaceholder: derived.placeholder,
                isMixed: derived.isMixed
            };
        });
}

/**
 * Derive bundle deployment-intent display from child records.
 * All Deploy → Deploy; All Ignore → Ignore; All Clear → Select (blank);
 * Mixed → placeholder Mixed (not stored).
 */
_deriveLwcBundleIntent(files) {
    const intents = (files || []).map((file) =>
        this._resolveDeploymentIntent(file)
    );

    if (!intents.length) {
        return {
            value: '',
            placeholder: 'Select',
            isMixed: false
        };
    }

    const first = intents[0];
    const allSame = intents.every((intent) => intent === first);

    if (!allSame) {
        return {
            value: '',
            placeholder: 'Mixed',
            isMixed: true
        };
    }

    if (first === 'Deploy' || first === 'Ignore') {
        return {
            value: first,
            placeholder: 'Select',
            isMixed: false
        };
    }

    return {
        value: '',
        placeholder: 'Select',
        isMixed: false
    };
}

/**
 * Derive LWC bundle name from path (/lwc/{bundle}/) or file name suffixes.
 */
_extractLwcBundleName(file) {
    const path = file?.File_Path__c || '';
    const pathMatch = path.match(/(?:^|\/)lwc\/([^/]+)\//i);
    if (pathMatch && pathMatch[1]) {
        return pathMatch[1];
    }

    const fileName = file?.File_Name__c || '';
    if (!fileName) {
        return 'Other';
    }

    const stripped = fileName
        .replace(/\.js-meta\.xml$/i, '')
        .replace(/\.html$/i, '')
        .replace(/\.css$/i, '')
        .replace(/\.svg$/i, '')
        .replace(/\.js$/i, '')
        .replace(/\.xml$/i, '');

    return stripped || 'Other';
}

toggleFlowGroup(event) {

    const metadataType =
        event.currentTarget.dataset.type;

    const groupName =
        event.currentTarget.dataset.group;

    this.groupedComparisonResults =
        this.groupedComparisonResults.map(group => {

            if (
                group.type === metadataType &&
                group.flowGroups
            ) {

                group.flowGroups =
                    group.flowGroups.map(flowGroup => {

                        if (
                            flowGroup.groupName ===
                            groupName
                        ) {

                            return {
                                ...flowGroup,
                                expanded:
                                    !flowGroup.expanded
                            };

                        }

                        return flowGroup;

                    });

            }

            return { ...group };

        });

}

toggleLwcBundle(event) {

    const metadataType =
        event.currentTarget.dataset.type;

    const bundleName =
        event.currentTarget.dataset.bundle;

    this.groupedComparisonResults =
        this.groupedComparisonResults.map(group => {

            if (
                group.type === metadataType &&
                group.lwcGroups
            ) {

                group.lwcGroups =
                    group.lwcGroups.map(lwcGroup => {

                        if (
                            lwcGroup.bundleName ===
                            bundleName
                        ) {

                            return {
                                ...lwcGroup,
                                expanded:
                                    !lwcGroup.expanded
                            };

                        }

                        return lwcGroup;

                    });

            }

            return { ...group };

        });

}

handleDeploymentIntentChange(event) {

    const recordId = event.target.dataset.id;
    const rawValue = event.detail.value;

    this._applyDeploymentIntentToRecords([recordId], rawValue);

}

/**
 * Prevent bulk intent controls from toggling the metadata group accordion.
 */
stopBulkIntentClick(event) {
    event.stopPropagation();
}

/**
 * Bulk Deploy / Ignore for all records of a metadata type + change type.
 * Operates on savedComparisonResults (not the filtered projection).
 */
handleBulkDeploymentIntentByChangeType(event) {
    event.stopPropagation();

    const metadataType = event.currentTarget.dataset.type;
    const changeType = event.currentTarget.dataset.changeType;
    const intent = event.detail?.value;

    if (
        !metadataType ||
        !changeType ||
        (intent !== 'Deploy' &&
            intent !== 'Ignore' &&
            intent !== '__CLEAR__')
    ) {
        return;
    }

    const ids = getBulkIntentTargetIds(
        this.savedComparisonResults,
        metadataType,
        changeType
    );

    if (!ids.length) {
        return;
    }

    this._applyDeploymentIntentToRecords(ids, intent);
}

/**
 * Prevent bundle-header expand/collapse when interacting with the intent combobox.
 */
stopLwcBundleIntentClick(event) {
    event.stopPropagation();
}

/**
 * Bundle-row Deploy / Ignore / Clear Selection — applies the same intent workflow
 * to every child Comparison_Result in the bundle. No bundle persistence.
 */
handleLwcBundleIntentChange(event) {
    event.stopPropagation();

    const bundleName = event.target.dataset.bundle;
    const rawValue = event.detail.value;

    if (!bundleName) {
        return;
    }

    // Mixed is display-only — never persist or apply.
    if (rawValue === '__MIXED__') {
        return;
    }

    const childIds = (this.savedComparisonResults || [])
        .filter((file) => this._extractLwcBundleName(file) === bundleName)
        .filter((file) => this._resolveDisplayGroupType(file) === 'LWC')
        .map((file) => file.Id)
        .filter(Boolean);

    this._applyDeploymentIntentToRecords(childIds, rawValue);
}

/**
 * Shared deployment-intent update for one or many Comparison_Result Ids.
 * Reuses Apex updateIntent. The working copy is the single source of truth for
 * the UI; a cacheable reload must never re-assert a stale intent over it.
 * Does not introduce a parallel business path.
 */
_applyDeploymentIntentToRecords(recordIds, rawValue) {
    const ids = [
        ...new Set((recordIds || []).filter(Boolean))
    ];

    if (!ids.length) {
        return Promise.resolve();
    }

    // Phase 5 — Clear Selection is UI-only; persist blank so Apex clears Intent
    const isClear =
        rawValue === '__CLEAR__' ||
        rawValue === '' ||
        rawValue == null;

    if (!isClear && rawValue !== 'Deploy' && rawValue !== 'Ignore') {
        return Promise.resolve();
    }

    const intentForApex = isClear ? '' : rawValue;
    const syncedIntent = isClear ? null : intentForApex;
    const syncedSelected = intentForApex === 'Deploy';
    const idSet = new Set(ids);

    // Per-row snapshot so a failed persist reverts only the affected rows.
    const previousByRecordId = new Map();
    (this.savedComparisonResults || []).forEach((file) => {
        if (idSet.has(file.Id)) {
            previousByRecordId.set(file.Id, {
                Deployment_Intent__c: file.Deployment_Intent__c,
                Selected_For_Deployment__c: file.Selected_For_Deployment__c
            });
        }
    });

    this.savedComparisonResults =
        (this.savedComparisonResults || []).map((file) => {
            if (!idSet.has(file.Id)) {
                return file;
            }
            return {
                ...file,
                Deployment_Intent__c: syncedIntent,
                Selected_For_Deployment__c: syncedSelected
            };
        });
    this.buildGroupedResults();
    this._syncProfileOnlyMinimalPackageCheckboxFromSelection();

    const persistence = Promise.all(
        ids.map((resultId) =>
            updateIntent({
                resultId,
                intent: intentForApex
            })
        )
    )
        .then(() => true)
        .catch((error) => {
            console.error(error);

            this.savedComparisonResults =
                (this.savedComparisonResults || []).map((file) => {
                    const previous = previousByRecordId.get(file.Id);
                    if (!previous) {
                        return file;
                    }
                    return { ...file, ...previous };
                });
            this.buildGroupedResults();
            this._syncProfileOnlyMinimalPackageCheckboxFromSelection();

            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Error',
                    message:
                        error?.body?.message ||
                        error?.message ||
                        'Unable to save Deployment Intent.',
                    variant: 'error',
                    mode: 'dismissable'
                })
            );

            return false;
        });

    this._trackIntentPersistence(persistence);

    return persistence;
}

/**
 * Keeps the existing updateIntent promise observable until it settles so
 * Create Deployment Plan can wait for the committed selection.
 */
_trackIntentPersistence(persistence) {
    this._pendingIntentPersistence.add(persistence);

    const release = () => {
        this._pendingIntentPersistence.delete(persistence);
    };

    persistence.then(release, release);
}

/**
 * Resolves true only when every tracked intent DML has settled successfully.
 * A false result means the selection state is uncertain.
 */
_awaitPendingIntentPersistence() {
    if (this._pendingIntentPersistence.size === 0) {
        return Promise.resolve(true);
    }

    return Promise.all([...this._pendingIntentPersistence]).then((results) =>
        results.every((succeeded) => succeeded !== false)
    );
}

/**
 * Resolve display/persist intent from durable fields.
 * Prefer Deployment_Intent__c; fall back to legacy Selected_For_Deployment__c.
 */
_resolveDeploymentIntent(record) {
    if (!record) {
        return '';
    }
    if (
        record.Deployment_Intent__c === 'Deploy' ||
        record.Deployment_Intent__c === 'Ignore'
    ) {
        return record.Deployment_Intent__c;
    }
    return record.Selected_For_Deployment__c === true ? 'Deploy' : '';
}

get selectedFileCount() {

    return this.savedComparisonResults.filter(
        file => file.Selected_For_Deployment__c === true
    ).length;

}

get eligibleApexMergeRecordsForUi() {
    return getEligibleApexMergeRecords(this.savedComparisonResults);
}

get requiresApexMergeForCurrentPlan() {
    return requiresApexMergePhase(this.savedComparisonResults);
}

get isApexMergeGateActive() {
    return (
        this.requiresApexMergeForCurrentPlan &&
        this.mergePhaseStatus !== 'COMPLETE' &&
        this.mergePhaseStatus !== 'SKIPPED' &&
        this.mergePhaseStatus !== 'NOT_REQUIRED'
    );
}

get requiresLwcMergeForCurrentPlan() {
    this.lwcMergeEligibilityError = null;
    try {
        return requiresLwcMergePhase(this.savedComparisonResults);
    } catch (error) {
        this.lwcMergeEligibilityError = error?.message || 'LWC eligibility error.';
        return true;
    }
}

get eligibleLwcBundlesForMerge() {
    try {
        return buildEligibleLwcBundles(this.savedComparisonResults);
    } catch (error) {
        this.lwcMergeEligibilityError = error?.message || 'LWC bundle build failed.';
        return [];
    }
}

get isLwcMergeGateActive() {
    return isLwcMergeGateActiveState(this._getDashboardGateState());
}

get isAnyMergeGateActive() {
    return isAnyMergeGateActiveState(this._getDashboardGateState());
}

get showStage4LwcMergeWorkspace() {
    return shouldShowLwcMergeWorkspace(this._getDashboardGateState());
}

get pageContainerClass() {
    return this.showStage4LwcMergeWorkspace
        ? 'page-container page-container_lwc-merge-active'
        : 'page-container';
}

get lwcSuppressAutoSessionForComponent() {
    return shouldSuppressLwcAutoSession(this._getDashboardGateState());
}

get mergeStepStatusLine() {
    const gateState = this._getDashboardGateState();
    if (gateState.stage4SubPhase === 'SELECT') {
        return formatParticipationSummaryLine({
            apexEligible: gateState.apexEligible,
            lwcEligible: gateState.lwcEligible,
            mergePhaseStatus: gateState.mergePhaseStatus,
            lwcMergePhaseStatus: gateState.lwcMergePhaseStatus,
            stage4SubPhase: gateState.stage4SubPhase
        });
    }
    const summary = mergeStepSummaries(gateState);
    const parts = [];
    if (summary.apexRequired) {
        parts.push(`Apex merge: ${summary.apexStatus}`);
    }
    if (summary.lwcRequired) {
        parts.push(`LWC merge: ${summary.lwcStatus}`);
    }
    if (!parts.length) {
        return 'No merge required for this deployment plan.';
    }
    return parts.join(' · ');
}

get isStage4ParticipationDecisionPending() {
    return isStage4ParticipationUnresolved(this._getDashboardGateState());
}

get showStage4MergeParticipationPanel() {
    return shouldShowStage4ParticipationPanel(this._getDashboardGateState());
}

get mergeParticipationPrimaryActionLabel() {
    return resolvePrimaryParticipationActionLabel({
        apexEligible: this.requiresApexMergeForCurrentPlan,
        lwcEligible: this.requiresLwcMergeForCurrentPlan,
        apexSelected: this.apexMergeParticipationSelected,
        lwcSelected: this.lwcMergeParticipationSelected
    });
}

get showMergeParticipationApexOption() {
    return (
        this.showStage4MergeParticipationPanel &&
        this.requiresApexMergeForCurrentPlan
    );
}

get showMergeParticipationLwcOption() {
    return (
        this.showStage4MergeParticipationPanel &&
        this.requiresLwcMergeForCurrentPlan
    );
}

get mergeParticipationApexCount() {
    return this.eligibleApexMergeRecordsForUi.length;
}

get mergeParticipationLwcCount() {
    return this.eligibleLwcBundlesForMerge.length;
}

get mergeParticipationApexStatusLabel() {
    return this.apexMergeParticipationSelected ? 'Selected' : 'Optional';
}

get mergeParticipationLwcStatusLabel() {
    return this.lwcMergeParticipationSelected ? 'Selected' : 'Optional';
}

get mergeParticipationOptionsClass() {
    const base = 'merge-prep__options';
    const apex = this.showMergeParticipationApexOption;
    const lwc = this.showMergeParticipationLwcOption;
    if (apex && lwc) {
        return `${base} merge-prep__options--dual`;
    }
    if (apex || lwc) {
        return `${base} merge-prep__options--single`;
    }
    return base;
}

get mergeParticipationApexOptionClass() {
    const base = 'merge-prep__card merge-prep__card--apex';
    return this.apexMergeParticipationSelected
        ? `${base} merge-prep__card--selected`
        : base;
}

get mergeParticipationLwcOptionClass() {
    const base = 'merge-prep__card merge-prep__card--lwc';
    return this.lwcMergeParticipationSelected
        ? `${base} merge-prep__card--selected`
        : base;
}

get mergeParticipationFooterSummary() {
    const parts = [];
    if (this.apexMergeParticipationSelected) {
        parts.push('Apex merge');
    }
    if (this.lwcMergeParticipationSelected) {
        parts.push('LWC merge');
    }
    if (!parts.length) {
        return 'No merge steps selected — your deployment still includes all selected metadata.';
    }
    return `Selected for preparation: ${parts.join(' and ')}.`;
}

get showContinueWithoutApexMergeAction() {
    return assessApexAbandonmentEligibility(this._getAbandonmentAssessmentState())
        .allowed;
}

get showContinueWithoutLwcMergeAction() {
    return assessLwcAbandonmentEligibility(this._getAbandonmentAssessmentState())
        .allowed;
}

get showChangeMergeOptionsAction() {
    return (
        this.stage4SubPhase === 'REVIEW' &&
        this.showDeploymentReview &&
        !shouldShowPublicationRecoveryPanel(
            this._getPublicationRecoveryEvaluationState()
        ) &&
        !this.lwcGitMutationInFlight &&
        !this.isAnyMergeGateActive &&
        !this.lwcLiveCompletion &&
        !this.lwcPersistedEnvelope &&
        this.mergePhaseStatus !== 'COMPLETE' &&
        this.lwcMergePhaseStatus !== 'COMPLETE' &&
        (this.requiresApexMergeForCurrentPlan ||
            this.requiresLwcMergeForCurrentPlan)
    );
}

get showStage4ApexMergeWorkspace() {
    return shouldMountApexMergeWorkspace(this._getDashboardGateState());
}

/**
 * Active editable session for child resume (inspection uses completed manifest id).
 */
get apexResumeMergeSessionId() {
    if (this.apexMergeInspectionMode === true) {
        return this.mergeSessionId;
    }
    if (
        this.mergePhaseStatus === 'IN_PROGRESS' &&
        this.activeApexMergeSessionId
    ) {
        return this.activeApexMergeSessionId;
    }
    return null;
}

/**
 * Active editable session for LWC child resume (inspection uses sealed manifest id).
 */
get lwcResumeMergeSessionId() {
    if (this.lwcMergeInspectionMode === true) {
        return this.lwcMergeSessionId;
    }
    if (
        this.lwcMergePhaseStatus === 'IN_PROGRESS' &&
        this.activeLwcMergeSessionId &&
        this.lwcPublicationRecoveryRequired !== true
    ) {
        return this.activeLwcMergeSessionId;
    }
    return null;
}

get showStage4ReviewSection() {
    return (
        this.isStage4Workspace &&
        this.stage4SubPhase === 'REVIEW' &&
        this.showDeploymentReview &&
        !this.isAnyMergeGateActive
    );
}

_getDashboardGateState() {
    return {
        ...this._getLwcBindingEvaluationState(),
        isStage4Workspace: this.isStage4Workspace,
        apexEligible: this.requiresApexMergeForCurrentPlan,
        lwcEligible: this.requiresLwcMergeForCurrentPlan,
        lwcSuppressAutoSessionCreate: this.lwcSuppressAutoSessionCreate,
        lwcValidationBindingStaleForDeploy:
            this.isLwcValidationBindingStaleForDeploy,
        lwcMergeInspectionMode: this.lwcMergeInspectionMode,
        apexMergeInspectionMode: this.apexMergeInspectionMode,
        mergeSessionId: this.mergeSessionId,
        apexMergeManifest: this.apexMergeManifest,
        mergePhaseStatus: this.mergePhaseStatus,
        apexPublicationReverted: this.apexPublicationReverted,
        deployCompleted: this.deployCompleted
    };
}

get showViewApexMergeButton() {
    const gateState = {
        ...this._getDashboardGateState(),
        ...this._getPublicationRecoveryEvaluationState()
    };
    return canShowViewApexMergeAction(gateState);
}

get apexRecreationBlockedByRevertManifestPersistence() {
    return isApexRecreationBlockedByRevertManifestPersistence({
        apexPublicationReverted: this.apexPublicationReverted,
        apexRevertManifestPersistencePending:
            this.apexRevertManifestPersistencePending,
        apexManifestPersistenceUncertain: this.apexManifestPersistenceUncertain
    });
}

get showRemergeApexButton() {
    return canShowRemergeApexAction({
        apexEligible: this.requiresApexMergeForCurrentPlan,
        mergePhaseStatus: this.mergePhaseStatus,
        apexPublicationReverted: this.apexPublicationReverted,
        apexRevertManifestPersistencePending:
            this.apexRevertManifestPersistencePending,
        apexManifestPersistenceUncertain: this.apexManifestPersistenceUncertain,
        apexMergeManifest: this.apexMergeManifest,
        apexMergeInspectionMode: this.apexMergeInspectionMode,
        isAnyMergeGateActive: this.isAnyMergeGateActive,
        deployCompleted: this.deployCompleted,
        lwcGitMutationInFlight: this.lwcGitMutationInFlight
    });
}

get apexPublicationRevertReviewMessage() {
    if (this.apexPublicationReverted !== true) {
        return null;
    }
    if (
        !this.requiresApexMergeForCurrentPlan ||
        mergePhaseSkipped(this.mergePhaseStatus)
    ) {
        return null;
    }
    const admissionState = {
        ...this._getLwcBindingEvaluationState(),
        mergeSessionId: this.mergeSessionId,
        restoredSourceAdmissionContext: this.restoredSourceAdmissionContext,
        apexRevertManifestPersistencePending:
            this.apexRevertManifestPersistencePending
    };
    const lwcRole = resolveLwcRestoredSourceRole(admissionState);
    let lwcClause = '';
    if (lwcRole === RESTORED_SOURCE_ROLE.SURVIVING_PUBLICATION) {
        lwcClause =
            ' Active LWC publication evidence remains available for deployment binding.';
    }
    const persistenceClause =
        this.apexManifestPersistenceUncertain === true ||
        this.apexRevertManifestPersistencePending === true
            ? ' Reverted-state persistence could not be confirmed; deployment remains blocked until storage is verified.'
            : '';
    const continueClause = ` ${buildConfirmedRevertGuidanceMessage(admissionState)}`;
    return `Apex publication was reverted on the source branch.${lwcClause}${continueClause}${persistenceClause}`;
}

get showViewLwcMergeButton() {
    return canShowViewLwcMergeAction(this._getDashboardGateState());
}

get lwcGitMutationBlockedByLifecycle() {
    return isLwcGitMutationBlockedByLifecycle({
        isDeploying: this.isDeploying,
        isLoadingDeploymentValidation: this.isLoadingDeploymentValidation,
        activeValidationId: this.activeValidationId,
        activeDeploymentValidationId: this.activeDeploymentValidationId,
        deployCompleted: this.deployCompleted
    });
}

get showReturnToReviewFromLwcButton() {
    return (
        this.lwcMergeInspectionMode === true &&
        this.stage4SubPhase === 'MERGE' &&
        this.lwcMergePhaseStatus === 'COMPLETE'
    );
}

get showReturnToReviewFromApexButton() {
    return (
        this.apexMergeInspectionMode === true &&
        this.stage4SubPhase === 'MERGE' &&
        this.mergePhaseStatus === 'COMPLETE'
    );
}

get lwcInspectionAuthoritativePersistenceKnown() {
    return this.lwcLiveCompletion?.salesforcePersistenceConfirmed === true;
}

/** Narrows full-workspace ops-overlay ownership for LWC merge E2E diagnostics (no secrets). */
get lwcMergeWorkspaceOverlayDiagnostic() {
    return {
        isDeploying: this.isDeploying === true,
        isLoadingDeploymentValidation: this.isLoadingDeploymentValidation === true,
        isRetrievalInProgress: this.isRetrievalInProgress === true,
        lwcGitMutationInFlight: this.lwcGitMutationInFlight === true
    };
}

handleViewApexMerge() {
    if (!this.showViewApexMergeButton) {
        return;
    }
    const sessionId = resolveHistoricalApexMergeSessionId(
        this.apexMergeManifest,
        this.mergeSessionId
    );
    if (!sessionId) {
        return;
    }
    this.mergeSessionId = sessionId;
    this.lwcMergeInspectionMode = false;
    this.apexMergeInspectionMode = true;
    this.stage4SubPhase = 'MERGE';
}

handleReturnToReviewFromApex() {
    if (!this.showReturnToReviewFromApexButton) {
        return;
    }
    this.apexMergeInspectionMode = false;
    this.stage4SubPhase = 'REVIEW';
    this.showDeploymentReview = true;
}

_applyApexRemergeTransition(transition) {
    this.activeApexMergeSessionId = null;
    this.mergePhaseStatus = transition.mergePhaseStatus;
    this.mergeSessionId = transition.mergeSessionId;
    this.apexMergeInspectionMode = transition.apexMergeInspectionMode;
    this.stage4SubPhase = transition.stage4SubPhase;
    this.showDeploymentReview = transition.showDeploymentReview;
    this.apexMergeManifest = transition.apexMergeManifest;
    this.apexPublicationReverted = transition.apexPublicationReverted;
    this.apexDeploymentReadinessSuspended =
        transition.apexDeploymentReadinessSuspended;
    this.lwcDeploymentReadinessSuspended =
        transition.lwcDeploymentReadinessSuspended;
    this.deploymentPlanPreparedSourceSha =
        transition.deploymentPlanPreparedSourceSha;
    this.validationBindingVersion = transition.validationBindingVersion;
    this._clearLwcValidationBinding();
    this.mergeBindingVersion += 1;
    this._invalidatePostMergeDownstream();
    this._persistMergeParticipationSnapshot({
        mergePhaseStatus: this.mergePhaseStatus
    });
}

handleRemergeApex() {
    if (!this.showRemergeApexButton) {
        return;
    }
    const transition = buildRemergeApexTransition({
        apexMergeManifest: this.apexMergeManifest,
        mergeSessionId: this.mergeSessionId
    });
    this._applyApexRemergeTransition(transition);
}

handleRequestApexRemerge(event) {
    const detail = event?.detail || {};
    if (
        detail.comparisonId &&
        detail.comparisonId !== this.selectedComparison
    ) {
        return;
    }
    if (
        detail.deploymentPlanId &&
        detail.deploymentPlanId !== this.currentDeploymentPlanId
    ) {
        return;
    }
    const manifestSuperseded =
        this.apexMergeManifest?.deploymentEvidenceSuperseded === true;
    const publicationReverted =
        this.apexPublicationReverted === true ||
        (detail.sessionRevertedConfirmed === true && manifestSuperseded === true);
    if (!publicationReverted) {
        return;
    }
    if (
        !canExecuteApexRemergeTransition({
            apexEligible: this.requiresApexMergeForCurrentPlan,
            mergePhaseStatus: this.mergePhaseStatus,
            apexPublicationReverted: true,
            apexRevertManifestPersistencePending:
                this.apexRevertManifestPersistencePending,
            apexManifestPersistenceUncertain:
                this.apexManifestPersistenceUncertain,
            apexMergeManifest: this.apexMergeManifest,
            isAnyMergeGateActive: this.isAnyMergeGateActive,
            deployCompleted: this.deployCompleted,
            lwcGitMutationInFlight: this.lwcGitMutationInFlight
        })
    ) {
        return;
    }
    const transition = buildRemergeApexTransition({
        apexMergeManifest: this.apexMergeManifest,
        mergeSessionId: this.mergeSessionId
    });
    this._applyApexRemergeTransition(transition);
    detail.handled = true;
}

handleViewLwcMerge() {
    if (!this.showViewLwcMergeButton) {
        return;
    }
    const sessionId =
        this.lwcLiveCompletion?.lwcMergeSessionId || this.lwcMergeSessionId;
    if (!sessionId) {
        return;
    }
    this.lwcMergeSessionId = sessionId;
    this.apexMergeInspectionMode = false;
    this.lwcMergeInspectionMode = true;
    this.stage4SubPhase = 'MERGE';
}

handleReturnToReviewFromLwc() {
    if (!this.showReturnToReviewFromLwcButton) {
        return;
    }
    this.lwcMergeInspectionMode = false;
    this.stage4SubPhase = 'REVIEW';
    this.showDeploymentReview = true;
}

_isLwcSourceValidationBlocked() {
    return isLwcSourceValidationBlocked(this._getDashboardGateState());
}

_isLwcDeploymentValidationBlocked() {
    return isLwcDeploymentValidationBlocked(this._getDashboardGateState());
}

_isLwcDeployExecutionBlocked() {
    return isLwcDeployExecutionBlocked(this._getDashboardGateState());
}

_notifyLwcActionBlocked(actionLabel, reason) {
    const gateState = this._getDashboardGateState();
    const resolvedReason =
        reason ||
        resolveLwcDeployActionBlockReason(gateState) ||
        resolveLwcValidationActionBlockReason(gateState);

    if (resolvedReason === LWC_ACTION_BLOCK_REASON.DEPLOY_BINDING_STALE) {
        this._blockLwcValidationBindingDeploy(actionLabel);
        return;
    }

    let title = 'LWC merge required';
    let message = `Deployment ${actionLabel} is blocked until LWC merge publication is verified and current.`;
    let variant = 'warning';

    if (resolvedReason === LWC_ACTION_BLOCK_REASON.MERGE_GATE_ACTIVE) {
        title = 'Merge required';
        message = `Complete required Apex and/or LWC merge before ${actionLabel}.`;
    } else if (resolvedReason === LWC_ACTION_BLOCK_REASON.PARTICIPATION_SELECT) {
        title = 'Merge preparation required';
        message = `Confirm Apex and LWC merge participation in Stage 4 before ${actionLabel}.`;
    } else if (resolvedReason === LWC_ACTION_BLOCK_REASON.GIT_MUTATION) {
        title = 'Git operation in progress';
        message = `${actionLabel} is blocked until the in-flight LWC Git operation completes.`;
    } else if (resolvedReason === LWC_ACTION_BLOCK_REASON.READINESS_SUSPENDED) {
        title = 'Deployment readiness suspended';
        message = `LWC publication verification is required before ${actionLabel}. Use recovery or inspection when available.`;
        variant = 'error';
    } else if (resolvedReason === LWC_ACTION_BLOCK_REASON.BLOCKED_INSPECTION) {
        title = 'LWC merge inspection required';
        message = `Resolve uncertain LWC publication state before ${actionLabel}.`;
        variant = 'error';
    } else if (
        resolvedReason === LWC_ACTION_BLOCK_REASON.PUBLICATION_SAFETY ||
        resolvedReason === LWC_ACTION_BLOCK_REASON.MISSING_LIVE_COMPLETION
    ) {
        title = 'LWC publication verification required';
        message = `Deployment ${actionLabel} is blocked until the current LWC merge publication is verified (complete merge, recovery, or View LWC Merge inspection).`;
        variant = 'error';
    }

    this.dispatchEvent(
        new ShowToastEvent({
            title,
            message,
            variant
        })
    );
}

_blockLwcValidationBindingDeploy(actionLabel) {
    this.dispatchEvent(
        new ShowToastEvent({
            title: 'Validation required',
            message:
                `Deployment ${actionLabel} is blocked until LWC publication and Stage 5 validation binding are current. Run deployment validation again.`,
            variant: 'error',
            mode: 'sticky'
        })
    );
}

_clearLwcValidationBinding() {
    this.lwcValidationBindingVersion = null;
    this.lwcValidationBindingRecord = null;
    this._validationStartContext = null;
}

_clearRestoredSourceAdmissionContext() {
    this.restoredSourceAdmissionContext = null;
    this._pendingApexRestoredSourceRevertEvidence = null;
}

_tryApplyRestoredSourceAdmissionFromRevert(detail = {}) {
    const state = {
        ...this._getLwcBindingEvaluationState(),
        mergeSessionId: this.mergeSessionId,
        restoredSourceAdmissionContext: this.restoredSourceAdmissionContext,
        apexRevertManifestPersistencePending:
            this.apexRevertManifestPersistencePending
    };
    const ctx = buildRestoredSourceAdmissionContext(state, detail);
    if (ctx) {
        this.restoredSourceAdmissionContext = ctx;
        return true;
    }
    return false;
}

_buildRestoredSourceReloadAssessmentState() {
    return {
        ...this._getLwcBindingEvaluationState(),
        savedComparisonResults: this.savedComparisonResults,
        mergeSessionId: this.mergeSessionId,
        apexMergeManifest: this.apexMergeManifest,
        apexPublicationReverted: this.apexPublicationReverted,
        mergePhaseStatus: this.mergePhaseStatus,
        lwcMergePhaseStatus: this.lwcMergePhaseStatus,
        lwcPersistedEnvelope: this.lwcPersistedEnvelope,
        lwcLiveCompletion: this.lwcLiveCompletion,
        lwcMergeSessionId: this.lwcMergeSessionId,
        apexRevertManifestPersistencePending:
            this.apexRevertManifestPersistencePending,
        apexManifestPersistenceUncertain: this.apexManifestPersistenceUncertain,
        lwcGitMutationInFlight: this.lwcGitMutationInFlight
    };
}

_attemptRestoredSourceAdmissionReloadRecovery(comparisonId, deploymentPlanId) {
    if (
        !comparisonId ||
        !deploymentPlanId ||
        this.selectedComparison !== comparisonId ||
        this.currentDeploymentPlanId !== deploymentPlanId
    ) {
        return Promise.resolve();
    }
    if (
        isRestoredSourceDeploymentEligible(this._getLwcBindingEvaluationState())
    ) {
        return Promise.resolve();
    }

    const assessment = assessPersistedRestoredSourceRevertPlan(
        this._buildRestoredSourceReloadAssessmentState()
    );
    if (!assessment.eligibleForRecovery) {
        return Promise.resolve();
    }

    const markerPatch = buildReloadParticipationMarkerPatch(
        this._buildRestoredSourceReloadAssessmentState(),
        assessment
    );
    if (markerPatch.lwcLiveCompletion) {
        this.lwcLiveCompletion = markerPatch.lwcLiveCompletion;
    }

    const requestId = ++this._restoredSourceReloadRecoveryRequestId;
    const recoveryVerificationJson = JSON.stringify(
        buildRestoredSourceSessionRecoveryVerification()
    );
    const readPromise =
        assessment.recoveryTarget === 'APEX'
            ? readApexMergeSessionForRecovery({
                  comparisonId,
                  deploymentPlanId,
                  mergeSessionId: assessment.apexMergeSessionId,
                  recoveryVerificationJson
              })
            : readLwcMergeSessionForRecovery({
                  comparisonId,
                  deploymentPlanId,
                  lwcMergeSessionId: assessment.lwcMergeSessionId,
                  recoveryVerificationJson
              });

    return readPromise
        .then((raw) => {
            if (
                requestId !== this._restoredSourceReloadRecoveryRequestId ||
                this.selectedComparison !== comparisonId ||
                this.currentDeploymentPlanId !== deploymentPlanId
            ) {
                return;
            }
            let payload = null;
            try {
                payload = typeof raw === 'string' ? JSON.parse(raw) : raw;
            } catch {
                return;
            }
            if (!payload || payload.success === false) {
                return;
            }
            const evidence = buildGitRevertVerificationEvidence(payload, {
                salesforcePersistenceConfirmed:
                    assessment.salesforcePersistenceConfirmed === true
            });
            if (this._tryApplyRestoredSourceAdmissionFromRevert(evidence)) {
                this.lwcDeploymentReadinessSuspended = false;
                if (assessment.apexReverted) {
                    this.apexDeploymentReadinessSuspended = false;
                }
                const guidanceState = this._getLwcBindingEvaluationState();
                if (
                    assessment.lwcReverted ||
                    assessment.apexReverted
                ) {
                    this.lwcHydrationMessage =
                        buildConfirmedRevertGuidanceMessage(guidanceState);
                }
            }
        })
        .catch((error) => {
            console.error(
                'Restored-source reload recovery read failed',
                error
            );
        });
}

_clearLwcMergeState() {
    this.activeLwcMergeSessionId = null;
    this.lwcMergePhaseStatus = 'NOT_REQUIRED';
    this.lwcMergeScopeKey = '';
    this.lwcMergeBindingVersion = 0;
    this.lwcMergeInspectionMode = false;
    this.lwcMergeSessionId = null;
    this.lwcManifestId = null;
    this.lwcManifestIntegrityDigest = null;
    this.lwcLiveCompletion = null;
    this._clearLwcValidationBinding();
    this.lwcPersistedEnvelope = null;
    this.lwcPersistedHydration = null;
    this.lwcHydrationMessage = null;
    this.lwcSuppressAutoSessionCreate = false;
    this.lwcMergeEligibilityError = null;
    this.lwcGitMutationInFlight = false;
    this.lwcDeploymentReadinessSuspended = false;
    this.lwcPublicationRecoveryRequired = false;
    this.lwcRecoverySessionId = null;
    this.publicationIntentRecoveryMessage = '';
    this._activeLwcGitMutationOperationSeq = null;
    this._activeLwcGitMutationSessionId = null;
    this._lwcPublicationLifecycleSettledSessionId = null;
}

_reconcileStage4SubPhaseAfterHydration() {
    if (this.isAnyMergeGateActive) {
        this.stage4SubPhase = 'MERGE';
        this.showDeploymentReview = false;
        return;
    }
    this.stage4SubPhase = 'REVIEW';
    this.showDeploymentReview = true;
}

get isMergeBindingStaleForDeploy() {
    if (!this.apexMergeManifest) {
        return false;
    }
    if (this.validationBindingVersion == null) {
        return true;
    }
    return this.validationBindingVersion !== this.mergeBindingVersion;
}

get isLwcValidationBindingStaleForDeploy() {
    return isLwcValidationBindingStaleForDeployState(
        this._getLwcBindingEvaluationState()
    );
}

_getLwcBindingEvaluationState() {
    return {
        savedComparisonResults: this.savedComparisonResults,
        durablePublicationIntent: this.durablePublicationIntent,
        apexMergeManifest: this.apexMergeManifest,
        deploymentPlanPreparedSourceSha: this.deploymentPlanPreparedSourceSha,
        mergePhaseStatus: this.mergePhaseStatus,
        lwcMergePhaseStatus: this.lwcMergePhaseStatus,
        stage4SubPhase: this.stage4SubPhase,
        lwcGitMutationInFlight: this.lwcGitMutationInFlight,
        lwcDeploymentReadinessSuspended: this.lwcDeploymentReadinessSuspended,
        apexDeploymentReadinessSuspended: this.apexDeploymentReadinessSuspended,
        apexPublicationReverted: this.apexPublicationReverted,
        apexManifestPersistenceUncertain: this.apexManifestPersistenceUncertain,
        lwcLiveCompletion: this.lwcLiveCompletion,
        lwcPersistedHydration: this.lwcPersistedHydration,
        lwcPersistedEnvelope: this.lwcPersistedEnvelope,
        lwcValidationBindingVersion: this.lwcValidationBindingVersion,
        lwcMergeBindingVersion: this.lwcMergeBindingVersion,
        lwcValidationBindingRecord: this.lwcValidationBindingRecord,
        lwcMergeSessionId: this.lwcMergeSessionId,
        lwcManifestId: this.lwcManifestId,
        lwcManifestIntegrityDigest: this.lwcManifestIntegrityDigest,
        lwcPublicationRecoveryRequired: this.lwcPublicationRecoveryRequired,
        combinedSourceRecoveryRecord: this.combinedSourceRecoveryRecord,
        combinedSourceVerificationInFlight:
            this.combinedSourceVerificationInFlight,
        currentDeploymentPlanId: this.currentDeploymentPlanId,
        selectedComparison: this.selectedComparison,
        comparisonId: this.selectedComparison,
        deploymentPlanId: this.currentDeploymentPlanId,
        mergeSessionId: this.mergeSessionId,
        restoredSourceAdmissionContext: this.restoredSourceAdmissionContext,
        apexRevertManifestPersistencePending:
            this.apexRevertManifestPersistencePending,
        metadataScopeFingerprint: buildMetadataScopeFingerprint(
            this._buildDeploymentPackageSelectedMetadata()
        )
    };
}

_getAbandonmentAssessmentState() {
    const lwcEvidence = this.lwcWorkspaceEvidence || {};
    const apexEvidence = this.apexWorkspaceEvidence || {};
    return {
        stage4SubPhase: this.stage4SubPhase,
        mergePhaseStatus: this.mergePhaseStatus,
        lwcMergePhaseStatus: this.lwcMergePhaseStatus,
        lwcGitMutationInFlight: this.lwcGitMutationInFlight,
        lwcDeploymentReadinessSuspended: this.lwcDeploymentReadinessSuspended,
        lwcPublicationRecoveryRequired: this.lwcPublicationRecoveryRequired,
        durablePublicationIntent: this.durablePublicationIntent,
        lwcLiveCompletion: this.lwcLiveCompletion,
        lwcPersistedEnvelope: this.lwcPersistedEnvelope,
        apexGitMutationInFlight:
            apexEvidence.isPublishing === true || apexEvidence.isSealing === true,
        apexPublishedCommitSha: apexEvidence.publishedCommitSha || null,
        apexSessionSealed:
            apexEvidence.sessionBackendStatus === 'SEALED' ||
            apexEvidence.sessionBackendStatus === 'COMPLETE',
        apexPublicationUncertain: false,
        lwcWorkspaceSealed: lwcEvidence.sealed === true,
        lwcWorkspacePublishedHint:
            lwcEvidence.publishState === 'PUBLISHED' ||
            lwcEvidence.publishState === 'NO_CHANGES',
        lwcPublicationUncertain: Boolean(lwcEvidence.publicationUncertainMessage),
        lwcPersistInFlight: lwcEvidence.persistInFlight === true
    };
}

_applyStage4HydrationPrecedence(state) {
    const participation = parseParticipationFromReviewJson(
        state?.latestReviewJson
    );
    const hydration = resolveStage4HydrationPrecedence({
        apexEligible: this.requiresApexMergeForCurrentPlan,
        lwcEligible: this.requiresLwcMergeForCurrentPlan,
        hasApexManifest: Boolean(this.apexMergeManifest),
        hasLwcPersistedEnvelope: Boolean(this.lwcPersistedEnvelope),
        lwcHydration: this.lwcPersistedHydration,
        persistedParticipation: participation,
        comparisonId: this.selectedComparison,
        deploymentPlanId: this.currentDeploymentPlanId,
        mergeScopeKey: this.mergeScopeKey,
        lwcMergeScopeKey: this.lwcMergeScopeKey,
        lwcPublicationRecoveryRequired: this.lwcPublicationRecoveryRequired,
        lwcRecoverySessionId: this.lwcRecoverySessionId,
        durablePublicationIntent: this.durablePublicationIntent
    });

    if (hydration.lwcPublicationRecoveryRequired === true) {
        this.lwcPublicationRecoveryRequired = true;
        this.lwcRecoverySessionId =
            participation?.lwcRecoverySessionId || this.lwcRecoverySessionId;
        this.lwcHydrationMessage =
            participation?.lwcRecoveryReason ||
            'LWC publication recovery is required before deployment can continue.';
    }

    if (
        hydration.source === 'lwc_persisted_publication' ||
        hydration.source === 'lwc_hydration_inspection'
    ) {
        return;
    }

    if (hydration.source === 'apex_manifest' && this.apexMergeManifest) {
        return;
    }

    if (hydration.applyPersistedParticipation && participation) {
        if (hydration.mergePhaseStatus) {
            this.mergePhaseStatus = hydration.mergePhaseStatus;
        }
        if (hydration.lwcMergePhaseStatus) {
            this.lwcMergePhaseStatus = hydration.lwcMergePhaseStatus;
        }
        if (hydration.stage4SubPhase) {
            this.stage4SubPhase = hydration.stage4SubPhase;
        }
        if (hydration.showDeploymentReview != null) {
            this.showDeploymentReview = hydration.showDeploymentReview === true;
        }
        return;
    }

    if (hydration.source === 'publication_recovery') {
        this.lwcMergePhaseStatus = hydration.lwcMergePhaseStatus;
        this.stage4SubPhase = hydration.stage4SubPhase;
        this.showDeploymentReview = hydration.showDeploymentReview === true;
        return;
    }

    if (hydration.source === 'initial_untouched') {
        this.stage4SubPhase = hydration.stage4SubPhase;
        this.mergePhaseStatus = hydration.mergePhaseStatus;
        this.lwcMergePhaseStatus = hydration.lwcMergePhaseStatus;
        this.showDeploymentReview = hydration.showDeploymentReview === true;
    }

    this._reconcileOrphanedPublicationRecovery();
}

_reconcileOrphanedPublicationRecovery() {
    const cleared = clearOrphanedPublicationRecoveryFields(
        this._getPublicationRecoveryEvaluationState()
    );
    if (!cleared) {
        return;
    }
    Object.assign(this, cleared);
}

_getPublicationRecoveryEvaluationState() {
    const abandonment = this._getAbandonmentAssessmentState();
    return {
        ...abandonment,
        publicationIntentHydrationLoadFailed:
            this.publicationIntentHydrationLoadFailed,
        lwcRecoverySessionId: this.lwcRecoverySessionId
    };
}

_reconstructMergeScopeKeysForDeploymentPlan(comparisonId, deploymentPlanId) {
    if (!comparisonId || !deploymentPlanId) {
        return;
    }
    this.mergeScopeKey = buildMergeScopeKey(comparisonId, deploymentPlanId);
    this.lwcMergeScopeKey = buildLwcMergeScopeKey(
        comparisonId,
        deploymentPlanId
    );
}

_getActiveMergeSessionCaptureContext() {
    const lwcLive = this.lwcLiveCompletion;
    return {
        comparisonId: this.selectedComparison,
        deploymentPlanId: this.currentDeploymentPlanId,
        mergeScopeKey: this.mergeScopeKey,
        mergeSessionId: this.mergeSessionId,
        acceptedApexSessionId: this.activeApexMergeSessionId,
        acceptedLwcSessionId: this.activeLwcMergeSessionId,
        lwcMergeSessionId: this.lwcMergeSessionId,
        abandonGeneration: this.mergeAbandonGeneration,
        mergePhaseStatus: this.mergePhaseStatus,
        lwcMergeInspectionMode: this.lwcMergeInspectionMode === true,
        lwcLiveCompletionHistoricalSessionId:
            lwcLive?.deploymentEvidenceSuperseded === true
                ? lwcLive.lwcMergeSessionId
                : null,
        lwcLiveCompletionDeploymentEvidenceSuperseded:
            lwcLive?.deploymentEvidenceSuperseded === true,
        apexPublicationReverted: this.apexPublicationReverted === true,
        apexMergeManifestDeploymentEvidenceSuperseded:
            this.apexMergeManifest?.deploymentEvidenceSuperseded === true
    };
}

_clearActiveApexMergeSessionIdentityForChildReset() {
    if (!this.activeApexMergeSessionId) {
        return;
    }
    this.activeApexMergeSessionId = null;
    this._persistMergeParticipationSnapshot();
}

_hydrateActiveMergeSessionIdentityFromParticipation(state, comparisonId) {
    if (
        !state?.latestReviewJson ||
        !this.currentDeploymentPlanId ||
        this.selectedComparison !== comparisonId
    ) {
        this.activeApexMergeSessionId = null;
        this.activeLwcMergeSessionId = null;
        return;
    }

    const participation = parseParticipationFromReviewJson(
        state.latestReviewJson
    );
    const hydrated = resolveHydratedActiveMergeSessionIdentity(
        participation,
        {
            comparisonId: this.selectedComparison,
            deploymentPlanId: this.currentDeploymentPlanId,
            mergeScopeKey: this.mergeScopeKey,
            lwcMergeScopeKey: this.lwcMergeScopeKey,
            mergePhaseStatus: this.mergePhaseStatus,
            lwcMergePhaseStatus: this.lwcMergePhaseStatus,
            apexMergeInspectionMode: this.apexMergeInspectionMode === true,
            lwcMergeInspectionMode: this.lwcMergeInspectionMode === true,
            lwcPublicationRecoveryRequired:
                this.lwcPublicationRecoveryRequired === true
        }
    );
    this.activeApexMergeSessionId = hydrated.activeApexMergeSessionId;
    this.activeLwcMergeSessionId = hydrated.activeLwcMergeSessionId;
}

_captureActiveApexMergeSessionIdentity(sessionId, mergeScopeKey) {
    const normalized = normalizeActiveMergeSessionId(sessionId);
    if (
        !normalized ||
        this.apexMergeInspectionMode === true ||
        this.mergePhaseStatus !== 'IN_PROGRESS'
    ) {
        return false;
    }
    if (
        isActiveMergeWorkspaceDetailStale(
            {
                comparisonId: this.selectedComparison,
                deploymentPlanId: this.currentDeploymentPlanId,
                mergeSessionId: normalized,
                mergeScopeKey
            },
            this._getActiveMergeSessionCaptureContext()
        )
    ) {
        return false;
    }
    if (
        mergeScopeKey &&
        this.mergeScopeKey &&
        mergeScopeKey !== this.mergeScopeKey
    ) {
        return false;
    }
    if (normalized === this.activeApexMergeSessionId) {
        return 'unchanged';
    }
    this.activeApexMergeSessionId = normalized;
    this._persistMergeParticipationSnapshot();
    return 'changed';
}

_captureActiveLwcMergeSessionIdentity(sessionId) {
    const normalized = normalizeActiveMergeSessionId(sessionId);
    if (
        !normalized ||
        this.lwcMergeInspectionMode === true ||
        this.lwcMergePhaseStatus !== 'IN_PROGRESS' ||
        this.lwcPublicationRecoveryRequired === true
    ) {
        return false;
    }
    if (
        isActiveMergeWorkspaceDetailStale(
            {
                comparisonId: this.selectedComparison,
                deploymentPlanId: this.currentDeploymentPlanId,
                lwcMergeSessionId: normalized
            },
            this._getActiveMergeSessionCaptureContext()
        )
    ) {
        return false;
    }
    if (normalized === this.activeLwcMergeSessionId) {
        return 'unchanged';
    }
    this.activeLwcMergeSessionId = normalized;
    this._persistMergeParticipationSnapshot();
    return 'changed';
}

_persistMergeParticipationSnapshot(extra = {}) {
    if (!this.currentDeploymentPlanId) {
        return;
    }
    const comparisonId = this.selectedComparison;
    const deploymentPlanId = this.currentDeploymentPlanId;
    const record = buildPersistedParticipationRecord({
        comparisonId,
        deploymentPlanId,
        mergeScopeKey: this.mergeScopeKey,
        lwcMergeScopeKey: this.lwcMergeScopeKey,
        mergePhaseStatus: extra.mergePhaseStatus || this.mergePhaseStatus,
        lwcMergePhaseStatus:
            extra.lwcMergePhaseStatus || this.lwcMergePhaseStatus,
        lwcPublicationRecoveryRequired: this.lwcPublicationRecoveryRequired,
        lwcRecoverySessionId: this.lwcRecoverySessionId,
        lwcRecoveryReason: extra.lwcRecoveryReason || this.lwcHydrationMessage,
        activeApexMergeSessionId: this.activeApexMergeSessionId,
        activeLwcMergeSessionId: this.activeLwcMergeSessionId,
        ...extra
    });
    const payload = mergeParticipationIntoReviewPayload(
        this.deploymentReviewData,
        record
    );
    const reviewJson = JSON.stringify(payload);
    const status = this.deploymentReviewData ? 'COMPLETED' : 'PARTICIPATION';

    this._mergeParticipationPersistChain = (
        this._mergeParticipationPersistChain || Promise.resolve()
    )
        .then(() =>
            saveLatestReviewSnapshot({
                deploymentPlanId,
                reviewJson,
                status
            })
        )
        .then((result) => {
            if (
                this.selectedComparison !== comparisonId ||
                this.currentDeploymentPlanId !== deploymentPlanId
            ) {
                return result;
            }
            if (!result || result.success !== true) {
                console.error(
                    'Merge participation snapshot save failed:',
                    result ? result.message : 'Unknown error'
                );
                this.dispatchEvent(
                    new ShowToastEvent({
                        title: 'Warning',
                        message:
                            'Merge participation completed, but could not be saved for restore after refresh.',
                        variant: 'warning',
                        mode: 'dismissable'
                    })
                );
            }
            return result;
        })
        .catch((error) => {
            if (
                this.selectedComparison === comparisonId &&
                this.currentDeploymentPlanId === deploymentPlanId
            ) {
                console.error(
                    'Merge participation snapshot save error:',
                    error
                );
                this.dispatchEvent(
                    new ShowToastEvent({
                        title: 'Warning',
                        message:
                            'Merge participation completed, but could not be saved for restore after refresh.',
                        variant: 'warning',
                        mode: 'dismissable'
                    })
                );
            }
            return undefined;
        });

    if (typeof reviewJson === 'string' && reviewJson.length > 0) {
        // eslint-disable-next-line no-console
        console.info(
            'Merge participation snapshot charLength=' + reviewJson.length
        );
    }
}

_getValidationBindingState(extra = {}) {
    return {
        ...this._getLwcBindingEvaluationState(),
        validationRequestGeneration: this.validationRequestGeneration,
        comparisonId: this.selectedComparison,
        deploymentPlanId: this.currentDeploymentPlanId,
        repoUrl: GITHUB_REPO_URL,
        sourceBranch: this.sourceBranch,
        destinationBranch: this.destinationBranch,
        mergeBindingVersion: this.mergeBindingVersion,
        ...extra
    };
}

_assertDeploymentPackageLwcAdmission(deploymentPackage, deploymentMode) {
    const admission = assessDeploymentPackageLwcAdmission(
        deploymentPackage,
        this._getLwcBindingEvaluationState(),
        { deploymentMode }
    );
    if (!admission.admitted) {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Deployment package blocked',
                message:
                    'Required LWC publication binding is missing or incomplete. Complete LWC merge and validation before continuing.',
                variant: 'error',
                mode: 'sticky'
            })
        );
        return null;
    }
    return admission.package;
}

_clearApexMergeState() {
    this.stage4SubPhase = 'REVIEW';
    this.mergePhaseStatus = 'NOT_REQUIRED';
    this.activeApexMergeSessionId = null;
    this.activeLwcMergeSessionId = null;
    this.mergeSessionId = null;
    this.apexMergeManifest = null;
    this.mergeBindingVersion = 0;
    this.validationBindingVersion = null;
    this._clearLwcValidationBinding();
    this.mergeScopeKey = '';
    this.apexMergeParticipationSelected = false;
    this.lwcMergeParticipationSelected = false;
    this.mergeParticipationDecisionScopeKey = '';
    this._clearLwcMergeState();
}

handleApexMergeParticipationChange(event) {
    this.apexMergeParticipationSelected = event.target.checked === true;
}

handleLwcMergeParticipationChange(event) {
    this.lwcMergeParticipationSelected = event.target.checked === true;
}

handleRequestAbandonApexMerge() {
    if (!this.showContinueWithoutApexMergeAction) {
        return;
    }
    this.pendingAbandonMergeSide = 'apex';
    this.showAbandonMergeConfirmation = true;
}

handleRequestAbandonLwcMerge() {
    if (!this.showContinueWithoutLwcMergeAction) {
        return;
    }
    this.pendingAbandonMergeSide = 'lwc';
    this.showAbandonMergeConfirmation = true;
}

handleCancelAbandonMerge() {
    if (this.showAbandonMergeConfirmation !== true) {
        return;
    }
    this.showAbandonMergeConfirmation = false;
    this.pendingAbandonMergeSide = null;
}

handleConfirmAbandonMerge() {
    const side = this.pendingAbandonMergeSide;
    if (!side || this.showAbandonMergeConfirmation !== true) {
        return;
    }

    const assessmentState = this._getAbandonmentAssessmentState();
    const eligibility =
        side === 'apex'
            ? assessApexAbandonmentEligibility(assessmentState)
            : assessLwcAbandonmentEligibility(assessmentState);

    if (!eligibility.allowed) {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Cannot continue without merge',
                message:
                    'Publication or merge activity is still active. Resolve recovery before abandoning.',
                variant: 'warning'
            })
        );
        this.showAbandonMergeConfirmation = false;
        this.pendingAbandonMergeSide = null;
        return;
    }

    this.mergeAbandonGeneration += 1;
    const routing = resolvePostAbandonmentRouting({
        abandonedSide: side,
        mergePhaseStatus: this.mergePhaseStatus,
        lwcMergePhaseStatus: this.lwcMergePhaseStatus,
        lwcEligible: this.requiresLwcMergeForCurrentPlan,
        apexEligible: this.requiresApexMergeForCurrentPlan
    });

    if (!routing) {
        return;
    }

    this.mergePhaseStatus = routing.mergePhaseStatus;
    this.lwcMergePhaseStatus = routing.lwcMergePhaseStatus;
    this.stage4SubPhase = routing.stage4SubPhase;
    this.showDeploymentReview = routing.showDeploymentReview === true;
    this.lwcSuppressAutoSessionCreate = routing.suppressLwcAutoSessionCreate;

    if (routing.clearApexSession) {
        this.mergeSessionId = null;
        this.activeApexMergeSessionId = null;
        this.apexMergeManifest = null;
        this.mergeBindingVersion = 0;
        this.validationBindingVersion = null;
        this.apexWorkspaceEvidence = null;
    }
    if (routing.clearLwcSession) {
        this.activeLwcMergeSessionId = null;
        this.lwcMergeSessionId = null;
        this.lwcMergeInspectionMode = false;
        this.lwcWorkspaceEvidence = null;
    }

    this._reconcileOrphanedPublicationRecovery();
    this._invalidatePostMergeDownstream();
    this._clearLwcValidationBinding();
    this._persistMergeParticipationSnapshot();
    this.showAbandonMergeConfirmation = false;
    this.pendingAbandonMergeSide = null;
}

handleChangeMergeOptions() {
    if (!this.showChangeMergeOptionsAction) {
        return;
    }
    this.stage4SubPhase = 'SELECT';
    this.showDeploymentReview = false;
    this.apexMergeParticipationSelected = false;
    this.lwcMergeParticipationSelected = false;
    this.mergeParticipationDecisionScopeKey =
        buildParticipationDecisionScopeKey(
            this.selectedComparison,
            this.currentDeploymentPlanId
        );
    this._invalidatePostMergeDownstream();
    this._clearLwcValidationBinding();
}

handleApexMergeWorkspaceEvidence(event) {
    const detail = event?.detail || {};
    if (
        isActiveMergeWorkspaceDetailStale(
            detail,
            this._getActiveMergeSessionCaptureContext()
        )
    ) {
        return;
    }
    this.apexWorkspaceEvidence = { ...detail };
    if (detail.mergeSessionId) {
        this._captureActiveApexMergeSessionIdentity(
            detail.mergeSessionId,
            detail.mergeScopeKey
        );
    }
}

handleLwcMergeWorkspaceEvidence(event) {
    const detail = event?.detail || {};
    if (
        isActiveMergeWorkspaceDetailStale(
            detail,
            this._getActiveMergeSessionCaptureContext()
        )
    ) {
        return;
    }
    if (
        this.lwcMergeInspectionMode === true &&
        this.lwcLiveCompletion?.deploymentEvidenceSuperseded === true &&
        detail.lwcMergeSessionId &&
        this.lwcLiveCompletion.lwcMergeSessionId &&
        detail.lwcMergeSessionId !== this.lwcLiveCompletion.lwcMergeSessionId &&
        detail.mutationInFlight !== true &&
        detail.persistInFlight !== true
    ) {
        this._transitionFromRevertedLwcInspectionToActiveMerge(
            detail.lwcMergeSessionId
        );
    }
    this.lwcWorkspaceEvidence = { ...detail };
    if (
        this.lwcMergePhaseStatus === 'COMPLETE' &&
        this._lwcPublicationLifecycleSettledSessionId &&
        detail.lwcMergeSessionId ===
            this._lwcPublicationLifecycleSettledSessionId &&
        (detail.mutationInFlight === true || detail.persistInFlight === true)
    ) {
        return;
    }
    if (
        detail.lwcMergeSessionId &&
        detail.sealed !== true &&
        detail.completionEmitted !== true
    ) {
        this._captureActiveLwcMergeSessionIdentity(detail.lwcMergeSessionId);
    }
    if (
        detail.mutationInFlight === true ||
        detail.persistInFlight === true
    ) {
        this.lwcGitMutationInFlight = true;
        this.lwcDeploymentReadinessSuspended = true;
        if (detail.lwcMergeSessionId) {
            this._activeLwcGitMutationSessionId = detail.lwcMergeSessionId;
        }
    }
}

handleLwcMergePublicationRisk(event) {
    const detail = event?.detail || {};
    if (
        detail.comparisonId &&
        detail.comparisonId !== this.selectedComparison
    ) {
        return;
    }
    if (
        detail.deploymentPlanId &&
        detail.deploymentPlanId !== this.currentDeploymentPlanId
    ) {
        return;
    }

    this.lwcPublicationRecoveryRequired = true;
    this.lwcRecoverySessionId = detail.lwcMergeSessionId || null;
    this.lwcMergePhaseStatus = 'BLOCKED_INSPECTION';
    this.lwcHydrationMessage =
        'Git publication may have completed before Salesforce manifest persistence. Recovery is required before deployment.';
    this.stage4SubPhase = 'MERGE';
    this.showDeploymentReview = false;
    this.lwcSuppressAutoSessionCreate = true;
    this._invalidatePostMergeDownstream();
    this._clearLwcValidationBinding();
    this._persistMergeParticipationSnapshot({
        lwcRecoveryReason: this.lwcHydrationMessage
    });
}

handleConfirmMergeParticipation() {
    if (this.stage4SubPhase !== 'SELECT') {
        return;
    }

    if (
        isParticipationDecisionScopeStale(
            this.mergeParticipationDecisionScopeKey,
            this.selectedComparison,
            this.currentDeploymentPlanId
        )
    ) {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Plan context changed',
                message:
                    'Your deployment plan changed. Reopen merge preparation and try again.',
                variant: 'warning',
                mode: 'dismissable'
            })
        );
        return;
    }

    const apexEligible = this.requiresApexMergeForCurrentPlan;
    const lwcEligible = this.requiresLwcMergeForCurrentPlan;
    const result = resolveParticipationConfirmation({
        apexEligible,
        lwcEligible,
        apexSelected: this.apexMergeParticipationSelected,
        lwcSelected: this.lwcMergeParticipationSelected
    });

    this.stage4SubPhase = result.stage4SubPhase;
    this.mergePhaseStatus = result.mergePhaseStatus;
    this.lwcMergePhaseStatus = result.lwcMergePhaseStatus;
    this.lwcSuppressAutoSessionCreate = result.suppressLwcAutoSessionCreate;
    this.mergeParticipationDecisionScopeKey = '';

    this._invalidatePostMergeDownstream();
    this._clearLwcValidationBinding();

    this._reconcileOrphanedPublicationRecovery();

    if (result.stage4SubPhase === 'REVIEW') {
        this.showDeploymentReview = true;
        this._persistMergeParticipationSnapshot();
        return;
    }

    this.showDeploymentReview = false;
    this._persistMergeParticipationSnapshot();
    if (result.mergePhaseStatus === 'IN_PROGRESS') {
        this.mergeSessionId = null;
        this.activeApexMergeSessionId = null;
        this.apexMergeManifest = null;
        this.mergeBindingVersion = 0;
        this.validationBindingVersion = null;
    }
    if (result.lwcMergePhaseStatus === 'IN_PROGRESS') {
        this.lwcMergeSessionId = null;
        this.activeLwcMergeSessionId = null;
        this.lwcMergeInspectionMode = false;
    }
}

_invalidatePostMergeDownstream() {
    this.deploymentReviewData = null;
    this.deploymentReviewItems = [];
    this.selectedTestClasses = {};
    this.ignoredConflicts = [];
    this.hasIgnoredDependencyConflict = false;
    this.showIgnoredDependencyModal = false;
    this.isLoadingDeploymentReview = false;

    this.sourceValidationData = null;
    this.sourceValidationDisplayItems = [];
    this.isLoadingSourceValidation = false;

    this._clearFailedValidationUiState();
    this.stopValidationPolling();
    this.isLoadingDeploymentValidation = false;
    this.activeValidationId = null;
    this.validationStatusMessage = '';
    this._validationComparisonId = null;
    this._validationDeploymentPlanId = null;
    this._validationLifecycleMembers = [];

    this.stopDeploymentPolling();
    this.activeDeploymentValidationId = null;
    this.deploymentStatusMessage = '';
    this._deploymentComparisonId = null;
    this._deploymentPlanId = null;
    this._deployedLifecycleMembers = null;

    this.deploymentPlannerSelections = {};
    this.plannerRows = [];

    this._clearBoundDeployBinding();
    this.deployCompleted = false;
    this.isDeploying = false;
    this.validationBindingVersion = null;
    this._clearLwcValidationBinding();
}

_configureApexMergePhaseAfterPlanCreate() {
    const apexEligible = this.requiresApexMergeForCurrentPlan;
    const lwcEligible = this.requiresLwcMergeForCurrentPlan;

    this.mergeScopeKey = buildMergeScopeKey(
        this.selectedComparison,
        this.currentDeploymentPlanId
    );
    this.lwcMergeScopeKey = buildLwcMergeScopeKey(
        this.selectedComparison,
        this.currentDeploymentPlanId
    );
    this._clearLwcMergeState();

    this.apexMergeParticipationSelected = false;
    this.lwcMergeParticipationSelected = false;

    const initial = resolveInitialStage4AfterPlanCreate({
        apexEligible,
        lwcEligible
    });

    this.stage4SubPhase = initial.stage4SubPhase;
    this.mergePhaseStatus = initial.mergePhaseStatus;
    this.lwcMergePhaseStatus = initial.lwcMergePhaseStatus;
    this.showDeploymentReview = initial.showDeploymentReview;

    this.mergeSessionId = null;
    this.activeApexMergeSessionId = null;
    this.activeLwcMergeSessionId = null;
    this.apexMergeManifest = null;
    this.mergeBindingVersion = 0;
    this.validationBindingVersion = null;

    if (initial.stage4SubPhase === 'SELECT') {
        this.mergeParticipationDecisionScopeKey =
            buildParticipationDecisionScopeKey(
                this.selectedComparison,
                this.currentDeploymentPlanId
            );
    } else {
        this.mergeParticipationDecisionScopeKey = '';
    }
}

handleApexMergeBindingChange(event) {
    const detail = event?.detail || {};
    if (
        isActiveMergeWorkspaceDetailStale(
            detail,
            this._getActiveMergeSessionCaptureContext()
        )
    ) {
        return;
    }
    if (
        !normalizeActiveMergeSessionId(detail.mergeSessionId) &&
        this.mergePhaseStatus === 'IN_PROGRESS'
    ) {
        this._clearActiveApexMergeSessionIdentityForChildReset();
    } else if (detail.mergeSessionId) {
        this._captureActiveApexMergeSessionIdentity(
            detail.mergeSessionId,
            detail.mergeScopeKey
        );
    }
    const sessionContinuity =
        Boolean(detail.mergeSessionId) &&
        detail.mergeSessionId === this.mergeSessionId;
    const sealedApexAndLwcPublication =
        this.mergePhaseStatus === 'COMPLETE' &&
        Boolean(this.apexMergeManifest) &&
        this.lwcMergePhaseStatus === 'COMPLETE' &&
        Boolean(this.lwcLiveCompletion);

    if (sealedApexAndLwcPublication && sessionContinuity) {
        this.mergeBindingVersion += 1;
        this._invalidatePostMergeDownstream();
        return;
    }

    const preserveSurvivingLwc = shouldPreserveSurvivingLwcOnApexRemergeBinding({
        mergePhaseStatus: this.mergePhaseStatus,
        apexPublicationReverted: this.apexPublicationReverted,
        apexMergeManifest: this.apexMergeManifest,
        lwcMergePhaseStatus: this.lwcMergePhaseStatus,
        lwcLiveCompletion: this.lwcLiveCompletion
    });

    this.mergeBindingVersion += 1;
    this.apexMergeManifest = null;
    this.mergePhaseStatus = 'IN_PROGRESS';
    if (preserveSurvivingLwc) {
        this._invalidatePostMergeDownstream();
        return;
    }
    const lwcMergeParticipating =
        this.lwcMergePhaseStatus === 'IN_PROGRESS' ||
        this.lwcMergePhaseStatus === 'PENDING_APEX' ||
        this.lwcMergePhaseStatus === 'COMPLETE';
    if (lwcMergeParticipating && this.lwcLiveCompletion) {
        this.lwcLiveCompletion = null;
        this.lwcMergeBindingVersion += 1;
        if (this.lwcMergePhaseStatus !== 'PENDING_APEX') {
            this.lwcMergePhaseStatus = 'IN_PROGRESS';
        }
        this.lwcMergeSessionId = null;
        this.lwcMergeInspectionMode = false;
    }
    this._invalidatePostMergeDownstream();
}

handleApexMergeComplete(event) {
    const detail = event?.detail || {};
    this.mergeSessionId = detail.mergeSessionId || this.mergeSessionId;
    this.activeApexMergeSessionId = null;
    this.apexMergeManifest =
        detail.apexMergeManifest || detail.manifest || null;
    this.mergeBindingVersion =
        detail.mergeBindingVersion || this.mergeBindingVersion + 1;
    this.mergePhaseStatus = 'COMPLETE';
    if (detail.preparedSourceCommitSha) {
        this.deploymentPlanPreparedSourceSha = detail.preparedSourceCommitSha;
    }

    const lwcAlreadyPublished =
        this.lwcMergePhaseStatus === 'COMPLETE' &&
        Boolean(this.lwcLiveCompletion);
    const preserveLwcHistorical = shouldPreserveLwcOnPostApexCompletion(
        this.lwcLiveCompletion,
        { lwcMergePhaseStatus: this.lwcMergePhaseStatus }
    );
    if (this.requiresLwcMergeForCurrentPlan && this.lwcLiveCompletion) {
        if (lwcAlreadyPublished && !preserveLwcHistorical) {
            this.lwcLiveCompletion = null;
            this.lwcMergeBindingVersion += 1;
            this.lwcMergePhaseStatus = 'IN_PROGRESS';
            this.lwcMergeSessionId = null;
            this.lwcMergeInspectionMode = false;
        } else if (!preserveLwcHistorical) {
            this.lwcLiveCompletion = null;
            this.lwcMergeBindingVersion += 1;
        } else {
            this.lwcDeploymentReadinessSuspended = true;
        }
    }

    this.apexPublicationReverted = false;
    const needsCombinedRecovery =
        preserveLwcHistorical && this.requiresLwcMergeForCurrentPlan;
    if (needsCombinedRecovery) {
        this.apexDeploymentReadinessSuspended = true;
        this.lwcDeploymentReadinessSuspended = true;
        this.combinedSourceRecoveryRecord = null;
        this._clearRestoredSourceAdmissionContext();
    } else {
        this.apexDeploymentReadinessSuspended = false;
    }

    this._invalidatePostMergeDownstream();

    const priorLwcParticipation = this.lwcMergePhaseStatus;
    const routing = resolvePostApexMergeRouting({
        lwcEligible: this.requiresLwcMergeForCurrentPlan,
        lwcMergePhaseStatus: priorLwcParticipation
    });

    const explicitContinue = detail.explicitContinueToDeploymentReview === true;
    this.stage4SubPhase = routing.stage4SubPhase;
    if (explicitContinue && routing.stage4SubPhase !== 'MERGE') {
        this.showDeploymentReview = true;
    } else {
        this.showDeploymentReview = routing.showDeploymentReview === true;
    }

    if (routing.lwcMergePhaseStatus) {
        this.lwcMergePhaseStatus = routing.lwcMergePhaseStatus;
        this.lwcSuppressAutoSessionCreate = false;
        this.lwcMergeSessionId = null;
        this.lwcMergeInspectionMode = false;
    }

    if (this.apexMergeManifest && this.currentDeploymentPlanId) {
        this._persistCurrentApexMergeManifest()
            .then(() => {
                if (needsCombinedRecovery) {
                    return this._ensureCombinedSourceRecoveryVerified({
                        reason: 'apex_remerge_complete'
                    });
                }
                return undefined;
            })
            .catch(error => {
                console.error('Apex merge manifest save failed', error);
            });
    } else if (needsCombinedRecovery) {
        this._ensureCombinedSourceRecoveryVerified({
            reason: 'apex_remerge_complete'
        }).catch(error => {
            console.error('Combined source verification scheduling failed', error);
        });
    }

    this._persistMergeParticipationSnapshot();
}

async _persistCurrentApexMergeManifest() {
    if (!this.apexMergeManifest || !this.currentDeploymentPlanId) {
        return { success: false };
    }
    const preparedSha =
        this.deploymentPlanPreparedSourceSha ||
        readPreparedShaFromApexManifest(this.apexMergeManifest);
    const manifestJson = JSON.stringify({
        ...this.apexMergeManifest,
        ...(preparedSha ? { preparedSourceCommitSha: preparedSha } : {}),
        mergeSessionId: this.mergeSessionId,
        comparisonId: this.selectedComparison,
        deploymentPlanId: this.currentDeploymentPlanId,
        mergeBindingVersion: this.mergeBindingVersion,
        deploymentEvidenceSupersededMarker: {
            active: false,
            clearedAt: new Date().toISOString(),
            reason: 'APEX_REMERGE_MANIFEST_PERSISTED'
        },
        combinedSourceRecovery: this.combinedSourceRecoveryRecord
    });
    return saveLatestApexMergeManifest({
        deploymentPlanId: this.currentDeploymentPlanId,
        manifestJson
    });
}

async _ensureCombinedSourceRecoveryVerified({ reason } = {}) {
    const gateState = this._getLwcBindingEvaluationState();
    if (!requiresCombinedSourceRecoveryVerification(gateState)) {
        return;
    }
    const existing = readCombinedSourceRecoveryRecord(gateState);
    if (isCombinedSourceRecoveryGrantActive(gateState, existing)) {
        this.combinedSourceRecoveryRecord = existing;
        this.deploymentPlanPreparedSourceSha =
            existing.verifiedDeploymentSourceCommitSha;
        this.apexDeploymentReadinessSuspended = false;
        this.lwcDeploymentReadinessSuspended = false;
        return;
    }
    if (
        existing &&
        isCombinedSourceRecoveryGrantExpired(existing) &&
        this.lwcValidationBindingRecord?.validationId
    ) {
        this.validationBindingVersion = null;
        this._clearLwcValidationBinding();
        this.deploymentValidationData = null;
        this.deploymentValidationDisplay = null;
        this._clearFailedValidationUiState();
    }
    if (this.combinedSourceVerificationInFlight) {
        return;
    }
    await this._runCombinedSourceRecoveryVerification({ reason });
}

async _runCombinedSourceRecoveryVerification({ reason } = {}) {
    const comparisonId = this.selectedComparison;
    const deploymentPlanId = this.currentDeploymentPlanId;
    if (!comparisonId || !deploymentPlanId) {
        return;
    }
    const requestId = ++this.combinedSourceVerificationRequestId;
    this.combinedSourceVerificationInFlight = true;
    this.combinedSourceVerificationStatusMessage =
        'Verifying merged metadata...';

    try {
        let candidatePackage = this._buildDeploymentPackage();
        const candidateSha = resolvePreparedSourceCommitSha(
            this._getLwcBindingEvaluationState()
        );
        if (!candidateSha) {
            throw new Error(
                'Authoritative Apex publication SHA is not available for combined verification.'
            );
        }
        candidatePackage = {
            ...candidatePackage,
            sourceCommitSha: candidateSha,
            comparisonId,
            deploymentPlanId,
            combinedSourceRecovery: buildCombinedSourceRecoveryTransport(
                this._getLwcBindingEvaluationState(),
                candidateSha,
                { includeGrant: false }
            )
        };

        const live = this.lwcLiveCompletion || {};
        const correlation = {
            comparisonId,
            deploymentPlanId,
            mergeSessionId: this.mergeSessionId,
            apexMergeManifestId:
                this.apexMergeManifest?.mergeManifestId ||
                this.apexMergeManifest?.manifestId ||
                null,
            lwcMergeSessionId: live.lwcMergeSessionId,
            lwcPublicationId: live.publicationId,
            candidateSourceCommitSha: candidateSha,
            reason
        };

        const raw = await verifyCombinedDeploymentSource({
            comparisonId,
            deploymentPlanId,
            deploymentPackageJson: JSON.stringify(candidatePackage)
        });
        if (requestId !== this.combinedSourceVerificationRequestId) {
            return;
        }
        if (
            this.currentDeploymentPlanId !== deploymentPlanId ||
            this.selectedComparison !== comparisonId
        ) {
            return;
        }

        const parsed =
            typeof raw === 'string' && raw.trim()
                ? JSON.parse(raw)
                : raw || {};
        const validation = validateCombinedSourceVerificationResponse(
            parsed,
            correlation
        );
        if (!validation.valid) {
            this.apexDeploymentReadinessSuspended = true;
            this.lwcDeploymentReadinessSuspended = true;
            this.combinedSourceVerificationStatusMessage =
                formatCombinedSourceVerificationFailureMessage(parsed);
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Combined source verification failed',
                    message: this.combinedSourceVerificationStatusMessage,
                    variant: 'error',
                    mode: 'sticky'
                })
            );
            return;
        }

        this._applyCombinedSourceVerificationSuccess(
            validation.verification,
            correlation
        );
        await this._persistCurrentApexMergeManifest();
        this.combinedSourceVerificationStatusMessage = '';
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Merged metadata verified',
                message:
                    'Deployment readiness restored. You can run source validation when ready.',
                variant: 'success'
            })
        );
    } catch (error) {
        this.apexDeploymentReadinessSuspended = true;
        this.lwcDeploymentReadinessSuspended = true;
        this.combinedSourceVerificationStatusMessage =
            error?.message ||
            'Combined source verification could not complete.';
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Combined source verification error',
                message: this.combinedSourceVerificationStatusMessage,
                variant: 'error',
                mode: 'sticky'
            })
        );
    } finally {
        if (requestId === this.combinedSourceVerificationRequestId) {
            this.combinedSourceVerificationInFlight = false;
        }
    }
}

_applyCombinedSourceVerificationSuccess(verification, correlation) {
    const historicalB = readHistoricalLwcPublicationCommitSha(
        this._getLwcBindingEvaluationState()
    );
    const record = buildCombinedSourceRecoveryPersistence({
        verification,
        correlation,
        historicalLwcObservedSha: historicalB
    });
    this.combinedSourceRecoveryRecord = record;
    this.deploymentPlanPreparedSourceSha =
        verification.verifiedDeploymentSourceCommitSha;
    this.apexDeploymentReadinessSuspended = false;
    this.lwcDeploymentReadinessSuspended = false;
    this.apexManifestPersistenceUncertain = false;
    this.apexRevertManifestPersistencePending = false;
    this._apexRevertManifestPersistenceKey = null;
    if (this.lwcLiveCompletion) {
        this.lwcLiveCompletion = {
            ...this.lwcLiveCompletion,
            historicalLwcPublicationCommitSha:
                verification.historicalLwcPublicationCommitSha || historicalB,
            preparedSourceCommitSha: null
        };
    }
    this.apexMergeManifest = {
        ...(this.apexMergeManifest || {}),
        combinedSourceRecovery: record,
        deploymentEvidenceSupersededMarker: {
            active: false,
            clearedAt: new Date().toISOString(),
            reason: 'COMBINED_SOURCE_VERIFIED'
        }
    };
}

handleApexMergeError(event) {
    const message =
        event?.detail?.message || 'Apex merge encountered an error.';
    console.error(message);
}

handleLwcMergeComplete(event) {
    const detail = event?.detail || {};
    if (
        isStaleMergeWorkspaceEvent(detail, {
            comparisonId: this.selectedComparison,
            deploymentPlanId: this.currentDeploymentPlanId,
            lwcMergeSessionId: this.lwcMergeSessionId,
            acceptedLwcSessionId: this.lwcMergeSessionId,
            abandonGeneration: this.mergeAbandonGeneration,
            processedEventNonces: new Set(
                Object.keys(this._processedLwcCompletionNonces)
            )
        })
    ) {
        return;
    }
    const validation = validateLwcMergeCompleteEventDetail(detail, {
        comparisonId: this.selectedComparison,
        deploymentPlanId: this.currentDeploymentPlanId,
        activeSessionId: this.lwcMergeSessionId || detail.lwcMergeSessionId
    });

    if (!validation.valid) {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'LWC merge completion rejected',
                message: `Event verification failed: ${validation.reasons.join(', ')}`,
                variant: 'error'
            })
        );
        return;
    }

    if (this.lwcLiveCompletion?.eventNonce === detail.eventNonce) {
        return;
    }
    if (this.lwcMergePhaseStatus === 'SKIPPED') {
        return;
    }

    this._processedLwcCompletionNonces = {
        ...this._processedLwcCompletionNonces,
        [detail.eventNonce]: true
    };

    this.lwcPublicationRecoveryRequired = false;
    this._clearRestoredSourceAdmissionContext();

    if (detail.preparedSourceCommitSha) {
        this.deploymentPlanPreparedSourceSha = detail.preparedSourceCommitSha;
    }
    this.lwcLiveCompletion = {
        ...detail,
        eventNonce: detail.eventNonce || String(Date.now())
    };
    this.lwcMergeSessionId = detail.lwcMergeSessionId;
    this.lwcManifestId = detail.lwcManifestId;
    this.lwcManifestIntegrityDigest = detail.integrityDigest;
    this.lwcMergeBindingVersion += 1;
    this.lwcMergePhaseStatus = 'COMPLETE';
    this.activeLwcMergeSessionId = null;
    this.lwcSuppressAutoSessionCreate = false;
    this.lwcMergeInspectionMode = false;

    const gitWorkspaceHandoff =
        detail?.simplifiedGitWorkspaceHandoff === true ||
        detail?.gitWorkspaceAuthoritative === true;
    const reconciled =
        gitWorkspaceHandoff ||
        (detail?.publicationIntentReconciliation?.success === true &&
            detail?.publicationIntentReconciliation?.intentState ===
                'FULLY_RECONCILED');
    if (reconciled) {
        const sessionId = detail.lwcMergeSessionId || null;
        const operationSeq = detail.gitMutationOperationSeq ?? null;
        const operationMatches =
            operationSeq == null ||
            this._activeLwcGitMutationOperationSeq == null ||
            operationSeq === this._activeLwcGitMutationOperationSeq;
        const sessionMatches =
            !sessionId ||
            !this._activeLwcGitMutationSessionId ||
            sessionId === this._activeLwcGitMutationSessionId ||
            sessionId === this.lwcMergeSessionId;
        if (operationMatches && sessionMatches) {
            this.lwcGitMutationInFlight = false;
            this.lwcDeploymentReadinessSuspended = false;
            this._activeLwcGitMutationOperationSeq = null;
            this._activeLwcGitMutationSessionId = null;
            this._lwcPublicationLifecycleSettledSessionId = sessionId;
        }
        this.durablePublicationIntent = {
            hasUnresolvedIntent: false,
            legacyPlan: false,
            unresolvedByMergeKind: {},
            activeIntent: null
        };
        this.lwcPublicationRecoveryRequired = false;
    }

    this._invalidatePostLwcMergeDownstream();

    if (
        detail.explicitContinueToDeploymentReview === true ||
        !gitWorkspaceHandoff
    ) {
        this.stage4SubPhase = 'REVIEW';
        this.showDeploymentReview = true;
    }

    this._persistMergeParticipationSnapshot();
}

handleLwcMergeGitMutationPending(event) {
    const detail = event?.detail || {};
    if (
        detail.comparisonId &&
        detail.comparisonId !== this.selectedComparison
    ) {
        return;
    }
    if (
        detail.deploymentPlanId &&
        detail.deploymentPlanId !== this.currentDeploymentPlanId
    ) {
        return;
    }
    this.lwcGitMutationInFlight = true;
    this.lwcDeploymentReadinessSuspended = true;
    this._activeLwcGitMutationOperationSeq =
        detail.operationSeq ?? this._activeLwcGitMutationOperationSeq;
    this._activeLwcGitMutationSessionId =
        detail.lwcMergeSessionId || this.lwcMergeSessionId;
}

handleLwcMergePublicationInvalidated(event) {
    const detail = event?.detail || {};
    if (
        detail.comparisonId &&
        detail.comparisonId !== this.selectedComparison
    ) {
        return;
    }
    if (
        detail.deploymentPlanId &&
        detail.deploymentPlanId !== this.currentDeploymentPlanId
    ) {
        return;
    }

    const fromCompletedInspection = this.lwcMergeInspectionMode === true;
    const confirmedRevert =
        detail.revertState === 'REVERTED' ||
        detail.reason === 'revert_confirmed';

    if (detail.pendingReleaseOnly === true) {
        this.lwcGitMutationInFlight = false;
        if (
            this.lwcDeploymentReadinessSuspended &&
            !detail.transportUncertain &&
            !detail.preserveDeploymentSuspension &&
            this.lwcLiveCompletion &&
            !fromCompletedInspection
        ) {
            this.lwcDeploymentReadinessSuspended = false;
        }
        return;
    }

    this.lwcGitMutationInFlight = false;
    this.deploymentPlanPreparedSourceSha = null;
    this.lwcMergeBindingVersion += 1;
    this._clearLwcValidationBinding();
    this._invalidatePostLwcMergeDownstream();

    if (detail.transportUncertain === true || detail.revertUnverified === true) {
        this._clearRestoredSourceAdmissionContext();
    }

    if (fromCompletedInspection && confirmedRevert) {
        this.lwcLiveCompletion = {
            ...supersedeLwcLiveCompletionEvidence(this.lwcLiveCompletion),
            restoredSourceLwcReverted: true,
            apexCascadeSupersededOnly: false
        };
        const restored = this._tryApplyRestoredSourceAdmissionFromRevert(detail);
        this.lwcDeploymentReadinessSuspended = !restored;
        this.lwcHydrationMessage = buildConfirmedRevertGuidanceMessage(
            this._getLwcBindingEvaluationState()
        );
        this.stage4SubPhase = 'MERGE';
        this.showDeploymentReview = false;
        return;
    }

    const priorLiveCompletion = this.lwcLiveCompletion;
    this.lwcDeploymentReadinessSuspended = false;
    this.lwcMergeInspectionMode = false;

    if (confirmedRevert) {
        this.lwcLiveCompletion = priorLiveCompletion
            ? {
                  ...priorLiveCompletion,
                  restoredSourceLwcReverted: true,
                  apexCascadeSupersededOnly: false,
                  deploymentEvidenceSuperseded: true,
                  historicalPublicationOnly: true,
                  deployable: false,
                  preparedSourceCommitSha: null
              }
            : null;
        const restored = this._tryApplyRestoredSourceAdmissionFromRevert(detail);
        this.lwcDeploymentReadinessSuspended = !restored;
        this.lwcHydrationMessage = buildConfirmedRevertGuidanceMessage(
            this._getLwcBindingEvaluationState()
        );
        this.lwcMergePhaseStatus = 'COMPLETE';
        this.lwcSuppressAutoSessionCreate = true;
        this.stage4SubPhase = 'REVIEW';
        this.showDeploymentReview = true;
    } else {
        this._clearRestoredSourceAdmissionContext();
        this.lwcLiveCompletion = null;
        this.lwcDeploymentReadinessSuspended = true;
        this.lwcMergePhaseStatus =
            this.lwcMergePhaseStatus === 'NOT_REQUIRED'
                ? 'NOT_REQUIRED'
                : 'BLOCKED_INSPECTION';
        this.lwcSuppressAutoSessionCreate = true;
        this.lwcHydrationMessage =
            detail.reason ||
            'LWC Git publication state is uncertain; deployment readiness is suspended.';
        this.stage4SubPhase = 'MERGE';
        this.showDeploymentReview = false;
    }
}

_transitionFromRevertedLwcInspectionToActiveMerge(newSessionId) {
    if (!newSessionId) {
        return;
    }
    this.lwcMergeInspectionMode = false;
    this.lwcMergePhaseStatus = 'IN_PROGRESS';
    this.lwcLiveCompletion = null;
    this.lwcMergeSessionId = newSessionId;
    this._captureActiveLwcMergeSessionIdentity(newSessionId);
    this.lwcSuppressAutoSessionCreate = false;
    this.lwcDeploymentReadinessSuspended = true;
    this.stage4SubPhase = 'MERGE';
    this.showDeploymentReview = false;
    this.lwcMergeBindingVersion += 1;
    this._clearLwcValidationBinding();
}

_invalidatePostLwcMergeDownstream() {
    this._invalidatePostMergeDownstream();
    this._clearLwcValidationBinding();
}

_isMergedMetadataName(metadataName, metadataType) {
    if (metadataType !== 'ApexClass' || !metadataName || !this.apexMergeManifest) {
        return false;
    }
    const manifest = this.apexMergeManifest;
    const classes =
        manifest.units ||
        manifest.classes ||
        manifest.entries ||
        manifest.mergedClasses;
    if (!Array.isArray(classes)) {
        return false;
    }
    const normalized = String(metadataName).toLowerCase();
    return classes.some((entry) => {
        const name = entry?.metadataName || entry?.className || entry?.name;
        return (
            name &&
            String(name).toLowerCase() === normalized
        );
    });
}

handleCreateDeploymentPlan() {

    const createComparisonId = this.selectedComparison;

    // Apex reads committed Selected_For_Deployment__c, so the plan must not be
    // created while intent DML is still in flight.
    return this._awaitPendingIntentPersistence()
    .then(intentPersisted => {

        if (!intentPersisted) {
            // Selection state is uncertain — the intent path already reverted
            // the affected rows and reported the failure.
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Deployment Plan Not Created',
                    message:
                        'Deployment Intent could not be saved. Reapply your selection and try again.',
                    variant: 'error',
                    mode: 'dismissable'
                })
            );
            return null;
        }

        if (this.selectedComparison !== createComparisonId) {
            return null;
        }

        return createDeploymentPlan({
            comparisonId: createComparisonId
        });
    })
    .then(planId => {

        if (!planId || this.selectedComparison !== createComparisonId) {
            return;
        }

        // New plan must start empty — do not keep prior plan's Stage 4/5 session UI
        this._clearStage4To5SnapshotSessionState();

        this.currentDeploymentPlanId = planId;
        this._configureApexMergePhaseAfterPlanCreate();

        // The Stage 3 working copy stays authoritative here: a cacheable
        // comparison reload must never re-assert a stale intent over it.
        // Only the comparison-wide lifecycle source is refreshed.
        this._refreshDeploymentLifecycleItems(createComparisonId);

        // Guided navigation — open Stage 4 after successful plan creation.
        if (this.canOpenStage4) {
            this.activeLifecycleStage = 4;
        }

        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Deployment Plan Created',
                message: 'Deployment plan created successfully.',
                variant: 'success'
            })
        );

    })
    .catch(error => {

        console.error(error);

    });

}

get isCreateDeploymentDisabled() {
    return this.selectedFileCount === 0;
}

deploymentReviewData = null;

deploymentReviewItems = [];

/**
 * Phase 2A — Ignored vs required-dependency conflicts (internal only).
 * Populated after Review mapping; cleared on Stage 4–6 reset.
 * No UI / popup / workflow gating in this phase.
 */
ignoredConflicts = [];

hasIgnoredDependencyConflict = false;

/** Phase 2B — informational ignored-dependency modal (UI only). */
showIgnoredDependencyModal = false;

/** Phase 3 — Include Required Metadata in progress. */
isIncludingRequiredMetadata = false;

selectedTestClasses = {};

showDeploymentReview = false;

currentDeploymentPlanId = null;

/** Stage 4A / 4B — merge sub-phase within existing Stage 4 rail step. */
stage4SubPhase = 'REVIEW';

/** Stage 4 optional merge selection (B2) — in-memory until B4 persistence. */
apexMergeParticipationSelected = false;

lwcMergeParticipationSelected = false;

mergeParticipationDecisionScopeKey = '';

lwcPublicationRecoveryRequired = false;

lwcRecoverySessionId = null;

durablePublicationIntent = null;

publicationIntentHydrationLoadFailed = false;

publicationIntentRecoveryInFlight = false;

_activeAdmissionReservationId = null;

_activeAdmissionReservationVersion = null;

deploymentAdmissionBlockedMessage = null;

publicationIntentRecoveryMessage = '';

mergeAbandonGeneration = 0;

showAbandonMergeConfirmation = false;

pendingAbandonMergeSide = null;

apexWorkspaceEvidence = null;

lwcWorkspaceEvidence = null;

_processedLwcCompletionNonces = {};

mergePhaseStatus = 'NOT_REQUIRED';

mergeSessionId = null;

activeApexMergeSessionId = null;

activeLwcMergeSessionId = null;

_mergeParticipationPersistChain = null;

apexMergeManifest = null;

mergeBindingVersion = 0;

validationBindingVersion = null;

mergeScopeKey = '';

lwcMergePhaseStatus = 'NOT_REQUIRED';

lwcMergeScopeKey = '';

lwcMergeBindingVersion = 0;

lwcMergeSessionId = null;

lwcManifestId = null;

lwcManifestIntegrityDigest = null;

lwcLiveCompletion = null;

lwcPersistedEnvelope = null;

lwcPersistedHydration = null;

lwcHydrationMessage = null;

lwcSuppressAutoSessionCreate = false;

lwcMergeEligibilityError = null;

lwcGitMutationInFlight = false;

lwcDeploymentReadinessSuspended = false;

_activeLwcGitMutationOperationSeq = null;

_activeLwcGitMutationSessionId = null;

_lwcPublicationLifecycleSettledSessionId = null;

lwcMergeInspectionMode = false;

apexMergeInspectionMode = false;

apexPublicationReverted = false;

apexDeploymentReadinessSuspended = false;

apexManifestPersistenceUncertain = false;

apexRevertManifestPersistencePending = false;

restoredSourceAdmissionContext = null;

_pendingApexRestoredSourceRevertEvidence = null;

_restoredSourceReloadRecoveryRequestId = 0;

combinedSourceRecoveryRecord = null;

combinedSourceVerificationInFlight = false;

combinedSourceVerificationRequestId = 0;

combinedSourceVerificationStatusMessage = '';

lwcValidationBindingVersion = null;

lwcValidationBindingRecord = null;

_validationStartContext = null;

validationRequestGeneration = 0;

_validationDeploymentPlanId = null;

_validationLifecycleMembers = [];

isLoadingDeploymentReview = false;

sourceValidationData = null;

sourceValidationDisplayItems = [];

isLoadingSourceValidation = false;

deploymentValidationData = null;

deploymentValidationDisplay = null;

/**
 * Phase 17.6.1 — presentation-only deployment intelligence (raw backend reports).
 * Populated from deploymentValidationData; never recalculates backend decisions.
 */
deploymentEnterpriseReport = null;
deploymentFailureClassification = null;
deploymentResolutionReport = null;
deploymentAutoFixReport = null;
deploymentAutoValidationReport = null;
deploymentAiResolutionReport = null;

/** Phase 18.1 — presentation-only SAFE_SKIP report from validation response. */
deploymentSafeSkipReport = null;

/**
 * Phase 18.2 — on-demand AI Resolution result (distinct from validate-path stub).
 */
deploymentOnDemandAiResolution = null;
deploymentOnDemandAiDisplay = null;
onDemandAiProvider = 'gemini';
isResolvingWithAi = false;
onDemandAiErrorMessage = null;

onDemandAiProviderOptions = [
    { label: 'Gemini', value: 'gemini' },
    { label: 'GPT / OpenAI', value: 'openai' }
];

/**
 * Phase 18.3 — Support Bundle (download-only diagnostic).
 * Uses backend validation historyId — not Salesforce record Id.
 */
backendValidationHistoryId = null;
showSupportBundleModal = false;
supportBundleGenerating = false;
supportBundleReady = false;
supportBundleError = null;
supportBundle = null;
supportBundleId = null;
supportBundleFilename = null;

/** Phase 17.6.1 — safe row/KPI view model for Stage 5 HTML. */
deploymentIntelligenceDisplay = null;

/**
 * Phase 11.5 — presentation-only Enterprise Deployment Readiness Report.
 * Built from existing validation response fields. Does not affect deploy logic.
 */
deploymentReadinessReport = null;

/** Shape Formula exclusion opt-in for deployment validation (default off). */
autoExcludeShapeFormulaConflicts = false;

/** Profile-only minimal package opt-in (default off; eligible Profiles only). */
profileOnlyMinimalPackage = false;

/** Async validation_* id eligible for POST /deploy/bound (Profile-only). */
boundDeployValidationId = null;

/** Context fingerprint when boundDeployValidationId was captured. */
boundDeployBindingContext = null;

/** Blocks legacy DEPLOY after bound attempt / uncertain outcome. */
boundDeployLegacyBlocked = false;

/** Presentation-only validation scope / check-only summary. */
deploymentValidationScopeDisplay = null;

/** Generated package / manifest member counts (presentation only). */
generatedPackageSizeDisplay = null;

/** Profile-only permission sanitization summary (presentation only). */
profilePermissionSanitizationDisplay = null;

/** Collapsible Compatibility Warnings section open state. */
readinessWarningsOpen = false;

/**
 * Stage 5 — presentation-only expand/collapse for intelligence sections.
 * Does not affect validation, SAFE_SKIP, AI APIs, planner, or readiness.
 */
isFailureAnalysisExpanded = true;
isResolutionNextActionsExpanded = true;
isSafeSkipAnalysisExpanded = false;
isAiResolutionExpanded = false;

/**
 * Stage 5 — presentation-only active tab for the Validation Details workspace.
 * Changing this only changes which existing detail section is visible.
 */
activeStage5Tab = 'failureResolution';

/**
 * Optional root-level Validation response field from backend.
 * Stored only — not displayed or acted on in this phase.
 */
deploymentPackageProvenance = null;

/**
 * Processing-layer view model: AUTO_INCLUDED provenance members that the user
 * marked Ignore. Consumed by informational popup only.
 */
ignoredAutoIncludedMetadata = [];

/** Informational popup — Ignored metadata auto-included in package. */
showIgnoredAutoIncludedModal = false;

isLoadingDeploymentValidation = false;

/** Async deployment validation transport — dedicated; not retrieval polling. */
validationPollingInterval;
activeValidationId = null;
validationStatusMessage = '';
_validationComparisonId = null;

/** Async deployment execution transport — dedicated; not validation or rollback. */
deploymentPollingInterval;
activeDeploymentValidationId = null;
deploymentStatusMessage = '';
_deploymentComparisonId = null;
_deploymentPlanId = null;
_deployedLifecycleMembers = null;

showDeployConfirmation = false;
isDeploying = false;
deployCompleted = false;

historyRecordId = null;

rollbackDeploymentId = null;
rollbackDeploymentDateTime = null;
rollbackSnapshotId = null;
rollbackSnapshotPersisted = false;
rollbackComponentLabels = [];
isRollingBack = false;
rollbackCompleted = false;
rollbackCompletedAt = null;
rollbackSummaryMessage = null;
rollbackPartialSuccess = false;
rollbackManualRequired = false;
rollbackManualItems = [];
rollbackOutcomeKind = null;
rollbackOperationId = null;
rollbackPollingInterval = null;

/**
 * Reserved for Deployment Planner.
 * Local UI selection map only — not sent to Apex/backend and unused by package build.
 * Keys: primary:<filePath> | dependency:<type>:<name>
 * Values: 'Deploy' | 'Skip'
 */
deploymentPlannerSelections = {};

/**
 * Cached planner table rows. Rebuilt only when validation data or selections change.
 * Must not be produced by a render-time getter — a new array each render causes
 * for:each to rebind lightning-button-menu and collapse an open menu.
 */
plannerRows = [];

/** Phase 10F — AI Deployment Advisor (advisory only; never authoritative). */
aiAdvisorData = null;
aiAdvisorDisplay = null;
isLoadingAiAdvisor = false;
showAiAdvisorDiagnostics = false;
aiAdvisorUnavailableMessage = null;

testExecutionColumns = [
    { label: 'Test Class', fieldName: 'testClass', type: 'text' },
    { label: 'Status', fieldName: 'status', type: 'text' },
    { label: 'Methods Run', fieldName: 'methodsRun', type: 'number' },
    { label: 'Methods Passed', fieldName: 'methodsPassed', type: 'number' },
    { label: 'Methods Failed', fieldName: 'methodsFailed', type: 'number' },
    { label: 'Failed Methods', fieldName: 'failedMethods', type: 'text' }
];

coverageColumns = [
    { label: 'Apex Class', fieldName: 'apexClass', type: 'text' },
    { label: 'Coverage %', fieldName: 'coverage', type: 'number' },
    { label: 'Minimum Required', fieldName: 'minimumRequired', type: 'number' },
    { label: 'Difference', fieldName: 'difference', type: 'number' },
    { label: 'Status', fieldName: 'status', type: 'text' }
];

get showSourceValidationCard() {
    return this.sourceValidationDisplayItems.length > 0;
}

get overallSourceValidationStatus() {

    if (!this.sourceValidationData) {
        return '—';
    }

    const testStatus =
        this.sourceValidationData?.sourceValidation?.overallStatus;

    const coverageStatus =
        this.sourceValidationData?.coverageValidation?.overallStatus;

    if (testStatus === 'PASS' && coverageStatus === 'PASS') {
        return 'PASS';
    }

    if (testStatus === 'FAIL' || coverageStatus === 'FAIL') {
        return 'FAIL';
    }

    return testStatus || coverageStatus || '—';

}

get isCoverageOnlySourceValidationFailure() {
    return isCoverageOnlySourceValidationFailure(
        this.sourceValidationData,
        this.overallSourceValidationStatus
    );
}

get showSourceValidationContinueHint() {
    return shouldShowSourceValidationContinueHint({
        sourceValidationData: this.sourceValidationData,
        overallSourceValidationStatus: this.overallSourceValidationStatus,
        isLoadingSourceValidation: this.isLoadingSourceValidation,
        hasDisplayItems: this.showSourceValidationCard
    });
}

get sourceValidationContinueMessage() {
    return SOURCE_VALIDATION_CONTINUE_MESSAGE;
}

get overallSourceValidationBadgeClass() {
    return this._getPassFailBadgeClass(
        this.overallSourceValidationStatus
    );
}

get sourceValidationQualityGate() {
    return this.overallSourceValidationStatus;
}

get sourceValidationQualityGateBadgeClass() {
    return this.overallSourceValidationBadgeClass;
}

get sourceValidationExecutionTime() {
    return this.sourceValidationData?.sourceValidation?.executionTime || '—';
}

get showDeploymentValidationCard() {
    return !!this.deploymentValidationDisplay;
}

get showDeploymentPlanner() {
    return this.showDeploymentValidationCard &&
        this.plannerRows.length > 0;
}

get showPlannerMenuScrollPad() {
    return this.plannerRows.length >= 9;
}

get deploymentPlannerRows() {
    return this.plannerRows;
}

metadataValidationColumns = [
    { label: 'Metadata', fieldName: 'displayMetadataName', type: 'text' },
    { label: 'Ready', fieldName: 'readyLabel', type: 'text' },
    { label: 'Missing', fieldName: 'missingLabel', type: 'text' },
    { label: 'Invalid', fieldName: 'invalidLabel', type: 'text' }
];

dependencyValidationColumns = [
    { label: 'Dependency', fieldName: 'name', type: 'text' },
    { label: 'Exists', fieldName: 'existsLabel', type: 'text' },
    { label: 'Included in Deployment', fieldName: 'includedLabel', type: 'text' },
    { label: 'Status', fieldName: 'status', type: 'text' }
];

_resolveDependencyExistsDisplay(row) {
    if (row.existsInDestination === true) {
        return {
            existsLabel: 'Already Exists',
            existsBadgeClass: 'slds-badge slds-theme_success'
        };
    }

    if (row.includedInDeploymentPackage === true) {
        return {
            existsLabel: 'Included for Deployment',
            existsBadgeClass: 'slds-badge dependency-exists-badge_included'
        };
    }

    return {
        existsLabel: 'Not Included',
        existsBadgeClass: 'slds-badge slds-theme_error'
    };
}

_initializeDeploymentPlannerSelections(validationData) {
    const rows = this._buildDeploymentPlannerRowDefinitions(validationData);
    const selections = {};

    rows.forEach((row) => {
        selections[row.key] = 'Deploy';
    });

    this.deploymentPlannerSelections = selections;
    this._refreshPlannerRows();
}

_refreshPlannerRows() {
    this.plannerRows = this._buildDeploymentPlannerRows();
}

_buildDeploymentPlannerRows() {
    const definitions = this._buildDeploymentPlannerRowDefinitions(
        this.deploymentValidationData
    );

    return definitions.map((row) => {
        const selection =
            this.deploymentPlannerSelections[row.key] || 'Deploy';
        const isMergedClass =
            row.kind === 'Primary' &&
            this._isMergedMetadataName(row.metadataName, row.metadataType);

        return {
            ...row,
            selection,
            isDeploySelected: selection === 'Deploy',
            isSkipSelected: selection === 'Skip',
            isMergedClass,
            mergedBadgeLabel: isMergedClass ? 'Merged' : null,
            selectionDisabled: row.isMandatory === true,
            categoryBadgeClass: row.isMandatory
                ? 'slds-badge slds-theme_warning'
                : 'slds-badge slds-theme_success',
            categoryLabel: row.isMandatory ? 'Mandatory' : 'Optional',
            statusBadgeClass: row.isMandatory
                ? 'slds-badge dependency-exists-badge_included'
                : 'slds-badge slds-theme_success',
            menuIdentities: [
                {
                    id: `${row.key}::${selection}`,
                    selection
                }
            ]
        };
    });
}

_buildDeploymentPlannerRowDefinitions(validationData) {
    if (!validationData) {
        return [];
    }

    const rows = [];
    const seen = new Set();

    const selectedPrimary = (this.savedComparisonResults || []).filter(
        (file) => file.Selected_For_Deployment__c === true
    );

    selectedPrimary.forEach((file, index) => {
        const filePath = file.File_Path__c || '';
        const key =
            file.Metadata_Type__c === 'Flow'
                ? resolveFlowPlannerKey(file)
                : `primary:${filePath || file.Id || index}`;
        if (seen.has(key)) {
            return;
        }
        seen.add(key);

        const changeType = file.Change_Type__c || '';
        const alreadyExists = changeType === 'MODIFIED';
        const isMandatory = !alreadyExists;
        const metadataNameForRow =
            file.Metadata_Type__c === 'Flow'
                ? resolveFlowDisplayName(file, file.File_Name__c)
                : this._extractMetadataName(file) || file.File_Name__c;

        rows.push({
            key,
            kind: 'Primary',
            metadataType: file.Metadata_Type__c || '—',
            metadataName: this._getDisplayMetadataName(
                metadataNameForRow,
                file.Metadata_Type__c
            ),
            deploymentStatus: alreadyExists
                ? 'Already Exists'
                : 'Will Be Created',
            isMandatory,
            reason: isMandatory
                ? 'Required — not in destination (or new component)'
                : 'Optional — already exists in destination'
        });
    });

    const dependencyResults =
        validationData?.dependencyValidation?.results || [];

    dependencyResults.forEach((dep, index) => {
        const type = dep.type || 'Dependency';
        const name = dep.name || `dependency-${index}`;
        const key = `dependency:${type}:${name}`;
        if (seen.has(key)) {
            return;
        }
        seen.add(key);

        const alreadyExists = dep.existsInDestination === true;
        const isMandatory = !alreadyExists;

        rows.push({
            key,
            kind: 'Dependency',
            metadataType: type,
            metadataName: name,
            deploymentStatus: alreadyExists
                ? 'Already Exists'
                : dep.includedInDeploymentPackage
                    ? 'Included for Deployment'
                    : 'Not Included',
            isMandatory,
            reason: isMandatory
                ? 'Required — not in destination'
                : 'Optional — already exists in destination'
        });
    });

    return rows;
}

handlePlannerSelectionChange(event) {
    const key = event.currentTarget.dataset.key;
    if (!key) {
        return;
    }

    const value = event.detail.value;
    if (value !== 'Deploy' && value !== 'Skip') {
        return;
    }

    const current = this.deploymentPlannerSelections[key];
    const row = this.plannerRows.find((item) => item.key === key);
    if (row && row.isMandatory && value === 'Skip') {
        return;
    }

    if (current === value) {
        return;
    }

    this.deploymentPlannerSelections = {
        ...this.deploymentPlannerSelections,
        [key]: value
    };

    // Update only the changed row. Rebuilding every row remounts sibling
    // lightning-button-menu instances incorrectly or leaves stale labels.
    this.plannerRows = this.plannerRows.map((item) => {
        if (item.key !== key) {
            return item;
        }
        return {
            ...item,
            selection: value,
            isDeploySelected: value === 'Deploy',
            isSkipSelected: value === 'Skip',
            menuIdentities: [
                {
                    id: `${item.key}::${value}`,
                    selection: value
                }
            ]
        };
    });
}

/**
 * Keep the open Deploy/Skip menu inside the planner scrollport.
 * Presentation only — does not change selection or deployment logic.
 */
handlePlannerMenuOpen(event) {
    const scroller = this.template.querySelector('.deployment-planner-scroll');
    const trigger = event.currentTarget;
    if (
        !scroller ||
        !trigger ||
        typeof trigger.getBoundingClientRect !== 'function'
    ) {
        return;
    }

    const menuReservePx = 132;
    const triggerRect = trigger.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    const spaceBelow = scrollerRect.bottom - triggerRect.bottom;
    if (spaceBelow < menuReservePx) {
        scroller.scrollTop += menuReservePx - spaceBelow;
    }
}

requiredDependencyColumns = [
    { label: 'Name', fieldName: 'name', type: 'text' },
    { label: 'Type', fieldName: 'type', type: 'text' },
    {
        label: '',
        fieldName: 'iconName',
        type: 'button-icon',
        typeAttributes: {
            iconName: { fieldName: 'iconName' },
            alternativeText: 'Required',
            disabled: true,
            variant: 'bare'
        },
        fixedWidth: 48
    }
];

optionalDependencyColumns = [
    { label: 'Name', fieldName: 'name', type: 'text' },
    { label: 'Type', fieldName: 'type', type: 'text' }
];

get showDeploymentReviewCard() {
    return this.showDeploymentReview;
}

get showDeploymentReviewContent() {
    return this.deploymentReviewItems.length > 0;
}

get isDeploymentWorkflowBlockedByMergeOrSelection() {
    return (
        this.isAnyMergeGateActive ||
        this.isStage4ParticipationDecisionPending
    );
}

get isReviewDeploymentDisabled() {
    return !this.selectedComparison ||
        this.selectedFileCount === 0 ||
        !this.showDeploymentReview ||
        this.isDeploymentWorkflowBlockedByMergeOrSelection;
}

get showCombinedSourceVerificationStatus() {
    if (!this.showDeploymentReview) {
        return false;
    }
    const gateState = this._getLwcBindingEvaluationState();
    if (!requiresCombinedSourceRecoveryVerification(gateState)) {
        return false;
    }
    return (
        this.combinedSourceVerificationInFlight ||
        !isCombinedSourceRecoveryGrantActive(gateState)
    );
}

get combinedSourceVerificationBannerMessage() {
    if (this.combinedSourceVerificationInFlight) {
        return (
            this.combinedSourceVerificationStatusMessage ||
            'Verifying merged metadata...'
        );
    }
    return (
        this.combinedSourceVerificationStatusMessage ||
        'Combined source verification is required before source validation.'
    );
}

get isValidateSourceDisabled() {
    return (
        !this.showDeploymentReviewContent ||
        this.isLoadingSourceValidation ||
        this.isDeploymentWorkflowBlockedByMergeOrSelection ||
        this.combinedSourceVerificationInFlight ||
        this._isLwcSourceValidationBlocked()
    );
}

get isValidateDeploymentDisabled() {
    return (
        !this.showSourceValidationCard ||
        this.isLoadingDeploymentValidation ||
        this.isDeploying ||
        this.isDeploymentWorkflowBlockedByMergeOrSelection ||
        this.combinedSourceVerificationInFlight ||
        this._isLwcDeploymentValidationBlocked()
    );
}

get showDeployButton() {
    return this._isReadyForDeployment() && this.deployCompleted !== true;
}

get showRollbackPanel() {
    return (
        this.deployCompleted === true &&
        this.rollbackSnapshotPersisted === true &&
        !!this.rollbackSnapshotId &&
        this.rollbackCompleted !== true
    );
}

get showRollbackCompletedSummary() {
    return this.deployCompleted === true && this.rollbackCompleted === true;
}

get isRollbackDisabled() {
    return (
        this.isRollingBack ||
        this.rollbackCompleted ||
        !this.rollbackSnapshotId
    );
}

get rollbackButtonLabel() {
    return this.isRollingBack ? 'Rolling back...' : 'Rollback';
}

get showRollbackOutcomeSection() {
    return (
        this.rollbackOutcomeKind === 'partialSuccess' ||
        this.rollbackOutcomeKind === 'manualRequired'
    );
}

get rollbackOutcomeTitle() {
    if (this.rollbackOutcomeKind === 'partialSuccess') {
        return 'Rollback partially completed';
    }

    if (this.rollbackOutcomeKind === 'manualRequired') {
        return 'Manual rollback required';
    }

    return '';
}

get rollbackOutcomeSummary() {
    if (this.rollbackOutcomeKind === 'partialSuccess') {
        return 'Supported metadata was rolled back automatically. Some items require manual action.';
    }

    if (this.rollbackOutcomeKind === 'manualRequired') {
        return 'No automatic rollback was performed.';
    }

    return '';
}

get rollbackManualItemsDisplay() {
    return formatManualRollbackItemsForDisplay(this.rollbackManualItems);
}

get rollbackDeploymentDateTimeDisplay() {
    return this._formatRollbackDateTimeDisplay(
        this.rollbackDeploymentDateTime
    );
}

get rollbackCompletedAtDisplay() {
    return this._formatRollbackDateTimeDisplay(this.rollbackCompletedAt);
}

_formatRollbackDateTimeDisplay(value) {
    if (!value) {
        return '—';
    }

    const parsed = new Date(value);

    if (Number.isNaN(parsed.getTime())) {
        return value;
    }

    return new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short'
    }).format(parsed);
}

get showDeploymentReadinessReport() {
    return !!this.deploymentReadinessReport;
}

get showDeploymentValidationScopeDisplay() {
    return !!this.deploymentValidationScopeDisplay;
}

get showProfileOnlyMinimalPackageOption() {
    return this._getExplicitUserSelectedMetadataForProfileMode().length > 0;
}

get isProfileOnlyMinimalPackageEligible() {
    return evaluateProfileOnlyMinimalPackageEligibility(
        this._getExplicitUserSelectedMetadataForProfileMode()
    ).eligible;
}

get isProfileOnlyMinimalPackageCheckboxDisabled() {
    return (
        !this.isProfileOnlyMinimalPackageEligible ||
        this.isLoadingDeploymentValidation
    );
}

get profileOnlyMinimalPackageIneligibleHelp() {
    if (!this.showProfileOnlyMinimalPackageOption) {
        return null;
    }
    if (this.isProfileOnlyMinimalPackageEligible) {
        return null;
    }
    return 'Enable only when every item selected for deployment in Stage 3 is a Profile (no Apex classes, Flows, or other types in that selection).';
}

get showGeneratedPackageSizeDisplay() {
    return !!this.generatedPackageSizeDisplay;
}

get showProfilePermissionSanitizationDisplay() {
    return !!this.profilePermissionSanitizationDisplay?.visible;
}

get disabledPermissionDependencyFootnote() {
    return DISABLED_PERMISSION_DEPENDENCY_FOOTNOTE;
}

handleProfileOnlyMinimalPackageChange(event) {
    if (!this.isProfileOnlyMinimalPackageEligible) {
        this.profileOnlyMinimalPackage = false;
        this._clearBoundDeployBinding();
        return;
    }
    this.profileOnlyMinimalPackage = event.target.checked === true;
    this._clearBoundDeployBinding();
}

handleAutoExcludeShapeFormulaConflictsChange(event) {
    this.autoExcludeShapeFormulaConflicts =
        event.target.checked === true;
}

get showDeploymentIntelligence() {
    return !!this.deploymentIntelligenceDisplay?.hasAnySection;
}

get showOnDemandAiResolve() {
    return !!this.deploymentIntelligenceDisplay?.hasFailures;
}

get isResolveWithAiDisabled() {
    return (
        this.isResolvingWithAi ||
        !this.showOnDemandAiResolve ||
        !this.onDemandAiProvider
    );
}

get resolveWithAiButtonLabel() {
    return this.isResolvingWithAi ? 'Analyzing deployment…' : 'Resolve with AI';
}

get showOnDemandAiResult() {
    return !!this.deploymentOnDemandAiDisplay;
}

get showReportIssueButton() {
    return !!this.deploymentIntelligenceDisplay?.hasFailures;
}

get failureAnalysisBodyClass() {
    return this.isFailureAnalysisExpanded
        ? 'stage5-collapse-body'
        : 'stage5-collapse-body stage5-collapse-body_collapsed';
}

get resolutionNextActionsBodyClass() {
    return this.isResolutionNextActionsExpanded
        ? 'stage5-collapse-body'
        : 'stage5-collapse-body stage5-collapse-body_collapsed';
}

get safeSkipAnalysisBodyClass() {
    return this.isSafeSkipAnalysisExpanded
        ? 'stage5-collapse-body'
        : 'stage5-collapse-body stage5-collapse-body_collapsed';
}

get aiResolutionBodyClass() {
    return this.isAiResolutionExpanded
        ? 'stage5-collapse-body'
        : 'stage5-collapse-body stage5-collapse-body_collapsed';
}

get failureAnalysisChevron() {
    return this.isFailureAnalysisExpanded
        ? 'utility:chevrondown'
        : 'utility:chevronright';
}

get resolutionNextActionsChevron() {
    return this.isResolutionNextActionsExpanded
        ? 'utility:chevrondown'
        : 'utility:chevronright';
}

get safeSkipAnalysisChevron() {
    return this.isSafeSkipAnalysisExpanded
        ? 'utility:chevrondown'
        : 'utility:chevronright';
}

get aiResolutionChevron() {
    return this.isAiResolutionExpanded
        ? 'utility:chevrondown'
        : 'utility:chevronright';
}

/**
 * Stage 5 — Validation Details tab definitions.
 * Availability reuses the existing section visibility flags only; no new
 * business conditions are introduced and no data is duplicated.
 */
get stage5TabDefinitions() {
    const intelligence = this.deploymentIntelligenceDisplay;
    const hasIntelligence = this.showDeploymentIntelligence;

    return [
        {
            id: 'metadataValidation',
            label: 'Metadata Validation',
            available: true
        },
        {
            id: 'dependencyValidation',
            label: 'Dependency Validation',
            available: true
        },
        {
            id: 'failureResolution',
            label: 'Failure Analysis & Resolution',
            available: hasIntelligence
        },
        {
            id: 'automationValidation',
            label: 'Automation & Validation',
            available:
                hasIntelligence &&
                (
                    !!intelligence?.hasAutoFixSection ||
                    !!intelligence?.hasAutoValidationSection
                )
        },
        {
            id: 'aiResolution',
            label: 'AI Resolution',
            available: hasIntelligence && !!intelligence?.showAiSection
        },
        {
            id: 'deploymentPlanner',
            label: 'Deployment Planner',
            available: this.showDeploymentPlanner
        },
        {
            id: 'deploymentReadiness',
            label: 'Deployment Readiness',
            available: this.showDeploymentReadinessReport
        },
        {
            id: 'aiAdvisor',
            label: 'AI Deployment Advisor',
            available: this.showAiAdvisorCard || this.isLoadingAiAdvisor
        }
    ];
}

get activeStage5TabId() {
    const availableTabs = this.stage5TabDefinitions.filter((tab) => tab.available);

    if (availableTabs.length === 0) {
        return null;
    }

    const selected = availableTabs.find((tab) => tab.id === this.activeStage5Tab);

    return selected ? selected.id : availableTabs[0].id;
}

get stage5Tabs() {
    const activeId = this.activeStage5TabId;

    return this.stage5TabDefinitions
        .filter((tab) => tab.available)
        .map((tab) => {
            const isActive = tab.id === activeId;

            return {
                id: tab.id,
                label: tab.label,
                ariaSelected: isActive ? 'true' : 'false',
                tabIndex: isActive ? '0' : '-1',
                cssClass: isActive
                    ? 'stage5-tab stage5-tab_active'
                    : 'stage5-tab'
            };
        });
}

get hasStage5Tabs() {
    return this.stage5Tabs.length > 0;
}

get stage5TabPanels() {
    const activeId = this.activeStage5TabId;
    const panels = {};

    this.stage5TabDefinitions.forEach((tab) => {
        const isActive = tab.id === activeId;

        panels[tab.id] = {
            cssClass: isActive
                ? 'stage5-tab-panel stage5-tab-panel_active'
                : 'stage5-tab-panel stage5-tab-panel_hidden',
            ariaHidden: isActive ? 'false' : 'true'
        };
    });

    return panels;
}

/**
 * Metadata Validation renders a lightning-datatable, which cannot size its
 * columns correctly while its container is display:none. It carries no user
 * state, so it is rendered only while its tab is active.
 */
get isMetadataValidationTab() {
    return this.activeStage5TabId === 'metadataValidation';
}

/**
 * Gate for the Stage 5 Ready for Deployment CTA.
 * checkOnlyDeployment.success is the backend's canonical successful check-only
 * deployment validation signal; enterprise summary status, failure counts, and
 * readiness status are not substitutes for it.
 */
get isReadyForDeploymentCtaDisabled() {
    return (
        this.deploymentValidationData?.checkOnlyDeployment?.success !== true
    );
}

handleStage5TabChange(event) {
    const tabId = event.currentTarget?.dataset?.tab;

    if (tabId) {
        this.activeStage5Tab = tabId;
    }
}

get isGenerateSupportBundleDisabled() {
    return this.supportBundleGenerating === true;
}

get generateSupportBundleButtonLabel() {
    return this.supportBundleGenerating
        ? 'Generating support bundle…'
        : 'Generate Support Bundle';
}

get readinessWarningsActiveSection() {
    return this.readinessWarningsOpen ? ['compatibility-warnings'] : [];
}

get isDeployDisabled() {
    return (
        this.isReadyForDeploymentCtaDisabled ||
        this.isDeploying ||
        this.isLoadingDeploymentValidation
    );
}

get deployButtonLabel() {
    return this.isDeploying ? 'Deploying...' : 'Deploy';
}

get deployConfirmMetadataCount() {
    return this.deploymentValidationData?.generatedDeploymentPackage?.summary?.metadataCount ?? 0;
}

get deployConfirmDependencyCount() {
    return this.deploymentValidationData?.generatedDeploymentPackage?.summary?.dependencyCount ?? 0;
}

get showAiAdvisorCard() {
    return this.aiAdvisorDisplay != null ||
        !!this.aiAdvisorUnavailableMessage;
}

get showAiAdvisorContent() {
    return !!this.aiAdvisorDisplay?.showSemanticContent;
}

get showAiAdvisorStatusOnly() {
    return !!this.aiAdvisorDisplay &&
        !this.aiAdvisorDisplay.showSemanticContent &&
        !this.aiAdvisorUnavailableMessage;
}

get aiAdvisorStatusBadgeClass() {
    return this.aiAdvisorDisplay?.statusBadgeClass ||
        'slds-badge ai-advisor-badge_neutral';
}

get aiAdvisorGroundingBadgeClass() {
    return this.aiAdvisorDisplay?.groundingBadgeClass ||
        'slds-badge ai-advisor-badge_neutral';
}

get aiAdvisorValidationWarnings() {
    return this.aiAdvisorDisplay?.validationWarnings || [];
}

get hasAiAdvisorValidationWarnings() {
    return this.aiAdvisorValidationWarnings.length > 0;
}

get aiAdvisorRiskItems() {
    return this.aiAdvisorDisplay?.riskItems || [];
}

get hasAiAdvisorRiskItems() {
    return this.aiAdvisorRiskItems.length > 0;
}

get aiAdvisorRecommendations() {
    return this.aiAdvisorDisplay?.recommendations || [];
}

get hasAiAdvisorRecommendations() {
    return this.aiAdvisorRecommendations.length > 0;
}

get aiAdvisorDiagnosticsJson() {
    return this.aiAdvisorDisplay?.diagnosticsJson || '';
}

handleAiAdvisorDiagnosticsToggle(event) {
    this.showAiAdvisorDiagnostics = event.target.checked === true;
}

_buildDeploymentReviewItems(data) {

    const items = data.deploymentReview || [];

    return items.map((item, index) => {

        const metadataKey =
            item.metadataName || `review-item-${index}`;

        const dependencyAnalysis =
            item.dependencyAnalysis || {};

        const requiredDependencies = (
            dependencyAnalysis.requiredDependencies || []
        ).map((dep, depIndex) => ({
            id: `${metadataKey}-req-${depIndex}`,
            name: dep.name || dep.metadataName || '',
            type: dep.type || dep.metadataType || '',
            iconName: 'utility:lock'
        }));

        const optionalDependencies = (
            dependencyAnalysis.optionalDependencies || []
        ).map((dep, depIndex) => ({
            id: `${metadataKey}-opt-${depIndex}`,
            name: dep.name || dep.metadataName || '',
            type: dep.type || dep.metadataType || ''
        }));

        const recommendedTestClasses = (
            dependencyAnalysis.recommendedTestClasses || []
        ).map((testClass, testIndex) => {

            const name = typeof testClass === 'string'
                ? testClass
                : (testClass.name || testClass.className || '');

            return {
                id: `${metadataKey}-test-${testIndex}`,
                name,
                selected: true
            };

        });

        const apiValidation = item.apiValidation || {};

        const apiVersion =
            apiValidation.apiVersion ||
            apiValidation.sourceApiVersion ||
            apiValidation.version ||
            '—';

        return {
            key: metadataKey,
            accordionLabel:
                `${this._getDisplayMetadataName(
                    item.metadataName,
                    item.metadataType
                )} (${item.metadataType})`,
            metadataName: item.metadataName,
            displayMetadataName: this._getDisplayMetadataName(
                item.metadataName,
                item.metadataType
            ),
            metadataType: item.metadataType,
            status: item.status || '—',
            statusBadgeClass: this._getReviewStatusBadgeClass(item.status),
            apiVersion,
            requiredDependencies,
            optionalDependencies,
            recommendedTestClasses,
            hasOptionalDependencies: optionalDependencies.length > 0,
            hasRecommendedTestClasses: recommendedTestClasses.length > 0
        };

    });

}

_initializeSelectedTestClasses(items) {

    const selectedMap = {};

    items.forEach(item => {

        selectedMap[item.key] = item.recommendedTestClasses
            .filter(testClass => testClass.selected)
            .map(testClass => testClass.name);

    });

    this.selectedTestClasses = selectedMap;

}

/**
 * Phase 2A — Detect Ignored comparison metadata that appears as a
 * required dependency in mapped Review items.
 * Uses Metadata Type + normalized Metadata Name only.
 * Does not alter intent, package, validation, or UI.
 */
_detectIgnoredDependencyConflicts() {

    // Phase 4 — always rebuild from scratch (never append across Reviews)
    this.ignoredConflicts = [];
    this.hasIgnoredDependencyConflict = false;

    const ignoredMetadata = (this.savedComparisonResults || [])
        .filter(
            (file) =>
                this._resolveDeploymentIntent(file) === 'Ignore'
        )
        .map((file) => {
            const type = file.Metadata_Type__c || '';
            const rawName =
                this._extractMetadataName(file) ||
                file.File_Name__c ||
                '';
            const name = this._getDisplayMetadataName(rawName, type) || '';
            return { name, type, matchKey: `${type}::${name}` };
        })
        .filter((entry) => entry.name && entry.type);

    // Phase 4 — unique ignored entries by Type+Name (multiple Ignore rows)
    const uniqueIgnoredByKey = new Map();
    ignoredMetadata.forEach((entry) => {
        if (!uniqueIgnoredByKey.has(entry.matchKey)) {
            uniqueIgnoredByKey.set(entry.matchKey, entry);
        }
    });
    const uniqueIgnoredMetadata = Array.from(uniqueIgnoredByKey.values());

    const conflicts = [];
    const seenConflictKeys = new Set();

    (this.deploymentReviewItems || []).forEach((item) => {
        const requiredByType = item.metadataType || '';
        const requiredByName =
            this._getDisplayMetadataName(
                item.metadataName,
                requiredByType
            ) || '';

        (item.requiredDependencies || []).forEach((dep) => {
            const depType = dep.type || '';
            const depName =
                this._getDisplayMetadataName(dep.name, depType) || '';

            if (!depName || !depType) {
                return;
            }

            const matchKey = `${depType}::${depName}`;
            const ignoredMatch = uniqueIgnoredMetadata.find(
                (ignored) => ignored.matchKey === matchKey
            );

            if (!ignoredMatch) {
                return;
            }

            const conflictKey =
                `${matchKey}<<${requiredByType}::${requiredByName}`;

            if (seenConflictKeys.has(conflictKey)) {
                return;
            }
            seenConflictKeys.add(conflictKey);

            conflicts.push({
                ignoredMetadata: {
                    name: ignoredMatch.name,
                    type: ignoredMatch.type
                },
                requiredBy: {
                    name: requiredByName,
                    type: requiredByType
                },
                reason: 'Required Dependency',
                resolution: 'Pending'
            });
        });
    });

    this.ignoredConflicts = conflicts;
    this.hasIgnoredDependencyConflict = conflicts.length > 0;
}

/**
 * Phase 2B — Flatten ignoredConflicts for lightning-datatable display.
 * Phase 4 — deduplicate display rows (Ignored + Type + Required By).
 */
get ignoredConflictTableRows() {
    const seen = new Set();
    const rows = [];

    (this.ignoredConflicts || []).forEach((conflict, index) => {
        const ignoredMetadata = conflict.ignoredMetadata?.name || '';
        const type = conflict.ignoredMetadata?.type || '';
        const requiredBy = conflict.requiredBy?.name || '';
        const reason = conflict.reason || '';
        const rowKey = `${type}::${ignoredMetadata}<<${requiredBy}`;

        if (seen.has(rowKey)) {
            return;
        }
        seen.add(rowKey);

        rows.push({
            id: `ignored-conflict-${index}`,
            ignoredMetadata,
            type,
            requiredBy,
            reason
        });
    });

    return rows;
}

ignoredConflictColumns = [
    { label: 'Ignored Metadata', fieldName: 'ignoredMetadata', type: 'text' },
    { label: 'Type', fieldName: 'type', type: 'text' },
    { label: 'Required By', fieldName: 'requiredBy', type: 'text' },
    { label: 'Reason', fieldName: 'reason', type: 'text' }
];

/** Phase 4 — disable Include/Cancel while Include or Review is in flight. */
get isIgnoredDependencyActionDisabled() {
    return this.isIncludingRequiredMetadata || this.isLoadingDeploymentReview;
}

closeIgnoredDependencyModal() {
    // Phase 4 — do not dismiss while Include/Review is running
    if (this.isIgnoredDependencyActionDisabled) {
        return;
    }
    this.showIgnoredDependencyModal = false;
}

/**
 * Phase 3 — Resolve Comparison_Result Id for an ignored conflict row.
 * Matches Type + normalized Name only (same helpers as detection).
 * Does not modify conflict detection.
 */
_findIgnoredComparisonResultId(conflict) {
    const ignoredType = conflict?.ignoredMetadata?.type || '';
    const ignoredName = conflict?.ignoredMetadata?.name || '';

    if (!ignoredType || !ignoredName) {
        return null;
    }

    const match = (this.savedComparisonResults || []).find((file) => {
        if (this._resolveDeploymentIntent(file) !== 'Ignore') {
            return false;
        }

        const type = file.Metadata_Type__c || '';
        const rawName =
            this._extractMetadataName(file) ||
            file.File_Name__c ||
            '';
        const name = this._getDisplayMetadataName(rawName, type) || '';

        return type === ignoredType && name === ignoredName;
    });

    return match?.Id || null;
}

/**
 * Phase 3 — Include all ignored conflict metadata as Deploy, refresh
 * comparison from Salesforce, then re-run existing Review Deployment.
 */
handleIncludeRequiredMetadata() {
    if (this.isIncludingRequiredMetadata || this.isLoadingDeploymentReview) {
        return;
    }

    const conflicts = this.ignoredConflicts || [];
    if (!conflicts.length) {
        this.showIgnoredDependencyModal = false;
        return;
    }

    const resultIds = [];
    const seenIds = new Set();

    conflicts.forEach((conflict) => {
        const resultId = this._findIgnoredComparisonResultId(conflict);
        if (resultId && !seenIds.has(resultId)) {
            seenIds.add(resultId);
            resultIds.push(resultId);
        }
    });

    if (!resultIds.length) {
        console.error(
            'Include Required Metadata: no Comparison_Result Ids matched'
        );
        return;
    }

    const includeComparisonId = this.selectedComparison;
    this.isIncludingRequiredMetadata = true;

    Promise.all(
        resultIds.map((resultId) =>
            updateIntent({
                resultId,
                intent: 'Deploy'
            })
        )
    )
        .then(() => {
            if (this.selectedComparison !== includeComparisonId) {
                return null;
            }
            // State always rebuilt from Salesforce after updateIntent
            return this.loadSavedComparisonResults();
        })
        .then(() => {
            if (this.selectedComparison !== includeComparisonId) {
                return null;
            }
            return this.handleReviewDeployment();
        })
        .catch((error) => {
            console.error(error);
        })
        .finally(() => {
            this.isIncludingRequiredMetadata = false;
        });
}

_getReviewStatusBadgeClass(status) {

    const normalized = (status || '').toLowerCase();

    if (normalized === 'ready' || normalized === 'passed') {
        return 'slds-badge slds-theme_success';
    }

    if (normalized === 'blocked' || normalized === 'failed') {
        return 'slds-badge slds-theme_error';
    }

    if (normalized === 'warning') {
        return 'slds-badge slds-theme_warning';
    }

    return 'slds-badge slds-theme_info';

}

handleReviewDeployment() {

    if (!this.selectedComparison) {
        alert('Please select a comparison');
        return Promise.resolve();
    }

    if (this.isAnyMergeGateActive) {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Merge required',
                message:
                    'Complete required Apex and/or LWC merge before running Deployment Review.',
                variant: 'warning'
            })
        );
        return Promise.resolve();
    }

    const reviewComparisonId = this.selectedComparison;
    const reviewPlanId = this.currentDeploymentPlanId;

    const selectedMetadata =
        this.savedComparisonResults
            .filter(
                file =>
                    file.Selected_For_Deployment__c === true
            )
            .map(file =>
                buildFlowSelectionTransport(file, {
                    metadataType: file.Metadata_Type__c,
                    filePath: file.File_Path__c
                })
            );

    this.isLoadingDeploymentReview = true;

    // Phase 4 — clear prior conflict set before rebuild (no accumulation)
    this.ignoredConflicts = [];
    this.hasIgnoredDependencyConflict = false;

    return getDeploymentReview({
        comparisonId: reviewComparisonId,
        selectedMetadataJson: JSON.stringify(selectedMetadata)
    })
    .then(result => {

        // Phase 4 — ignore stale Review if comparison changed mid-flight.
        // Also ignore a prior plan's Review once a newer plan is current.
        if (
            this.selectedComparison !== reviewComparisonId ||
            this.currentDeploymentPlanId !== reviewPlanId
        ) {
            this.isLoadingDeploymentReview = false;
            this.showIgnoredDependencyModal = false;
            this.ignoredConflicts = [];
            this.hasIgnoredDependencyConflict = false;
            return;
        }

        this.deploymentReviewData = JSON.parse(result);

        const items =
            this._buildDeploymentReviewItems(
                this.deploymentReviewData
            );

        this.deploymentReviewItems = items;

        this._detectIgnoredDependencyConflicts();

        if (this.hasIgnoredDependencyConflict) {
            this.showIgnoredDependencyModal = true;
        } else {
            this.showIgnoredDependencyModal = false;
        }

        this._initializeSelectedTestClasses(items);

        this.isLoadingDeploymentReview = false;

        // Persist latest Review snapshot for this plan (non-blocking).
        // Preserves existing session semantics: does not clear Source/Deploy Validation.
        this._persistPlanSnapshot(
            saveLatestReviewSnapshot,
            {
                deploymentPlanId: this.currentDeploymentPlanId,
                reviewJson: result,
                status: this._resolveReviewSnapshotStatus(
                    this.deploymentReviewData
                )
            },
            'Deployment Review'
        );

    })
    .catch(error => {

        console.error(error);

        this.deploymentReviewItems = [];
        this.ignoredConflicts = [];
        this.hasIgnoredDependencyConflict = false;
        this.showIgnoredDependencyModal = false;

        this.isLoadingDeploymentReview = false;

    });

}

handleTestClassSelection(event) {

    const metadataKey = event.target.dataset.metadata;
    const testClassName = event.target.dataset.testclass;
    const checked = event.target.checked;

    this.deploymentReviewItems = this.deploymentReviewItems.map(item => {

        if (item.key !== metadataKey) {
            return item;
        }

        const recommendedTestClasses =
            item.recommendedTestClasses.map(testClass => {

                if (testClass.name === testClassName) {
                    return { ...testClass, selected: checked };
                }

                return testClass;

            });

        return { ...item, recommendedTestClasses };

    });

    const currentSelection =
        this.selectedTestClasses[metadataKey] || [];

    if (checked) {

        this.selectedTestClasses = {
            ...this.selectedTestClasses,
            [metadataKey]: [...currentSelection, testClassName]
        };

    } else {

        this.selectedTestClasses = {
            ...this.selectedTestClasses,
            [metadataKey]: currentSelection.filter(
                name => name !== testClassName
            )
        };

    }

}

handleValidateSource() {

    if (!this.deploymentReviewItems.length) {
        alert('Please run Deployment Review first');
        return;
    }

    if (this.isStage4ParticipationDecisionPending) {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Merge preparation required',
                message:
                    'Confirm Apex and LWC merge participation in Stage 4 before validating source.',
                variant: 'warning'
            })
        );
        return;
    }

    if (this.isAnyMergeGateActive) {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Merge required',
                message:
                    'Complete required Apex and/or LWC merge before validating source.',
                variant: 'warning'
            })
        );
        return;
    }

    if (this._isLwcSourceValidationBlocked()) {
        this._notifyLwcActionBlocked(
            'source validation',
            resolveLwcValidationActionBlockReason(this._getDashboardGateState())
        );
        return;
    }

    if (!this.selectedComparisonDetails?.Source_Org__r) {
        alert('Source org details not available');
        return;
    }

    const sourceOrg =
        this.selectedComparisonDetails.Source_Org__r;

    const deploymentPackage = this._buildDeploymentPackage(undefined, {
        includeProfileOnlyMinimalPackage: false
    });

    const admittedPackage = this._assertDeploymentPackageLwcAdmission(
        deploymentPackage,
        undefined
    );
    if (!admittedPackage) {
        return;
    }

    this.isLoadingSourceValidation = true;

    const sourceAdmissionArgs = this._buildCommittedAdmissionArgsIfRequired(
        'SOURCE_VALIDATION',
        sourceOrg,
        JSON.stringify(admittedPackage)
    );

    const sourceValidationPromise =
        sourceAdmissionArgs != null
            ? this._prepareAndDispatchValidationAdmission(
                  dispatchSourceValidationWithCommittedAdmission,
                  sourceAdmissionArgs
              )
            : validateSource({
                  refreshToken: sourceOrg.Refresh_Token__c,
                  instanceUrl: sourceOrg.Instance_URL__c,
                  orgId: sourceOrg.Org_ID__c,
                  deploymentPackage: JSON.stringify(admittedPackage)
              });

    sourceValidationPromise
    .then(result => {

        this.sourceValidationData = JSON.parse(result);

        this.sourceValidationDisplayItems =
            this._buildSourceValidationDisplayItems(
                this.sourceValidationData
            );

        this.isLoadingSourceValidation = false;

        // Guided navigation — Stage 4 COMPLETE / Stage 5 READY on PASS only.
        // Reuses overallSourceValidationStatus (Overall Validation + Quality Gate).
        if (this.canOpenStage5) {
            this.activeLifecycleStage = 5;
        }

        // Persist latest Source Validation snapshot (non-blocking).
        this._persistPlanSnapshot(
            saveLatestSourceValidationSnapshot,
            {
                deploymentPlanId: this.currentDeploymentPlanId,
                sourceValidationJson: result,
                status: this.overallSourceValidationStatus || 'COMPLETED'
            },
            'Source Validation'
        );

    })
    .catch(error => {

        console.error(error);

        this.sourceValidationData = null;

        this.sourceValidationDisplayItems = [];

        this.isLoadingSourceValidation = false;

    });

}

handleValidateDeployment() {

    if (!this.deploymentReviewItems.length) {
        alert('Please run Deployment Review first');
        return;
    }

    if (!this.selectedComparisonDetails?.Destination_Org__r) {
        alert('Destination org details not available');
        return;
    }

    if (this.isStage4ParticipationDecisionPending) {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Merge preparation required',
                message:
                    'Confirm Apex and LWC merge participation in Stage 4 before validating deployment.',
                variant: 'warning'
            })
        );
        return;
    }

    if (this.isAnyMergeGateActive) {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Merge required',
                message:
                    'Complete required Apex and/or LWC merge before running deployment validation.',
                variant: 'warning'
            })
        );
        return;
    }

    if (this._isLwcDeploymentValidationBlocked()) {
        this._notifyLwcActionBlocked(
            'deployment validation',
            resolveLwcValidationActionBlockReason(this._getDashboardGateState())
        );
        return;
    }

    // Harden: prevent overlapping validation cycles / duplicate popup opens
    if (this.isLoadingDeploymentValidation) {
        return;
    }

    const destinationOrg =
        this.selectedComparisonDetails.Destination_Org__r;

    let deploymentPackage;

    if (this.profileOnlyMinimalPackage === true) {
        const resolved = resolveStage5ValidationDeploymentPackage({
            profileOnlyMinimalPackageEnabled: true,
            explicitPrimaryCandidates:
                this._getExplicitUserSelectedMetadataForProfileMode(),
            repoUrl: GITHUB_REPO_URL,
            sourceBranch: this.sourceBranch,
            destinationBranch: this.destinationBranch
        });

        if (resolved.mode === 'blocked') {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Profile-only validation blocked',
                    message:
                        resolved.message ||
                        buildProfileOnlyValidationBlockedMessage(
                            resolved.reason
                        ),
                    variant: 'error',
                    mode: 'sticky'
                })
            );
            return;
        }

        deploymentPackage = resolved.deploymentPackage;
    } else {
        deploymentPackage = this._buildDeploymentPackage();
    }

    const admittedPackage = this._assertDeploymentPackageLwcAdmission(
        deploymentPackage,
        undefined
    );
    if (!admittedPackage) {
        return;
    }
    deploymentPackage = admittedPackage;

    const validationComparisonId = this.selectedComparison;
    const validationDeploymentPlanId = this.currentDeploymentPlanId;
    const validationLifecycleMembers =
        (deploymentPackage.selectedMetadata || []).map((member) => ({
            ...member
        }));

    // Harden: start each validation run with a clean Stage 5 info-popup cycle
    // (closes any prior popup; prevents reopen from stale view-model mid-flight).
    this.showIgnoredAutoIncludedModal = false;
    this.ignoredAutoIncludedMetadata = [];
    this.deploymentPackageProvenance = null;

    this.stopValidationPolling();
    this.activeValidationId = null;
    this._clearBoundDeployBinding();
    this.validationStatusMessage = 'Starting validation…';
    this._validationComparisonId = validationComparisonId;
    this._validationDeploymentPlanId = validationDeploymentPlanId;
    this._validationLifecycleMembers = validationLifecycleMembers;

    this.validationRequestGeneration += 1;
    this._validationStartContext = buildValidationStartContext(
        this._getValidationBindingState({
            selectedMetadata: validationLifecycleMembers
        })
    );

    this.isLoadingDeploymentValidation = true;
    this._clearAiAdvisor();

    const validationAdmissionArgs = this._buildCommittedAdmissionArgsIfRequired(
        'DEPLOYMENT_VALIDATION',
        destinationOrg,
        JSON.stringify(deploymentPackage)
    );

    const validationStartPromise =
        validationAdmissionArgs != null
            ? this._prepareAndDispatchValidationAdmission(
                  dispatchValidationWithCommittedAdmission,
                  validationAdmissionArgs
              )
            : startDeploymentValidation({
                  refreshToken: destinationOrg.Refresh_Token__c,
                  instanceUrl: destinationOrg.Instance_URL__c,
                  orgId: destinationOrg.Org_ID__c,
                  deploymentPackage: JSON.stringify(deploymentPackage)
              });

    validationStartPromise.then(result => {

        // Discard stale Validation if comparison changed mid-flight
        if (this.selectedComparison !== validationComparisonId) {
            this.stopValidationPolling();
            this.isLoadingDeploymentValidation = false;
            this.activeValidationId = null;
            this.validationStatusMessage = '';
            this.showIgnoredAutoIncludedModal = false;
            this.ignoredAutoIncludedMetadata = [];
            this.deploymentPackageProvenance = null;
            this._validationDeploymentPlanId = null;
            this._validationLifecycleMembers = [];
            return;
        }

        const startResponse = JSON.parse(result);
        const startInterpretation =
            this._interpretAsyncValidationStartResponse(
                startResponse,
                'Unable to start deployment validation.'
            );
        this._applyAdmissionReservationFromStartResponse(startResponse);

        if (!startInterpretation.accepted) {
            this._handleValidationTransportFailure(startInterpretation.message);
            return;
        }

        // Job accepted — keep spinner ON; do not treat as validation success.
        this.activeValidationId = startInterpretation.validationId;
        this.validationStatusMessage = 'Validation running…';
        this._startValidationPolling();

    })
    .catch(error => {

        console.error(error);

        this._handleValidationTransportFailure(
            error?.body?.message ||
                error?.message ||
                'Unable to start deployment validation.'
        );

    });

}

/**
 * Dedicated validation poll cleanup — does not touch retrieval statusPollingInterval.
 */
stopValidationPolling() {
    if (this.validationPollingInterval) {
        clearInterval(this.validationPollingInterval);
        this.validationPollingInterval = null;
    }
}

_startValidationPolling() {
    this.stopValidationPolling();

    // Immediate first status check, then every 5s (same interval as retrieval).
    this.checkValidationStatus();

    // eslint-disable-next-line @lwc/lwc/no-async-operation
    this.validationPollingInterval = setInterval(() => {
        this.checkValidationStatus();
    }, 5000);
}

checkValidationStatus() {
    const validationId = this.activeValidationId;
    if (!validationId || !this.isLoadingDeploymentValidation) {
        return;
    }

    const validationComparisonId = this._validationComparisonId;

    getValidationStatus({ validationId })
        .then(result => {
            if (
                this.selectedComparison !== validationComparisonId ||
                this.activeValidationId !== validationId
            ) {
                return;
            }

            const response = JSON.parse(result);
            const status = response?.status;

            if (status === 'RUNNING') {
                // Keep spinner ON. RUNNING ≠ SUCCESS / canDeploy.
                this.validationStatusMessage = 'Validation running…';
                this.isLoadingDeploymentValidation = true;
                return;
            }

            if (status === 'COMPLETED') {
                this.stopValidationPolling();
                const completedValidationId = this.activeValidationId;
                void this._releaseActiveAdmissionReservation(completedValidationId);
                this.validationStatusMessage = '';
                this.activeValidationId = null;

                const validationResult = response?.result;
                if (!validationResult || typeof validationResult !== 'object') {
                    this._handleValidationTransportFailure(
                        'Validation completed but returned no result.'
                    );
                    return;
                }

                // Pass response.result through the exact existing success path.
                this._applyDeploymentValidationSuccessResponse(
                    validationResult,
                    validationComparisonId,
                    completedValidationId,
                    response
                );
                return;
            }

            if (status === 'FAILED') {
                this.stopValidationPolling();
                void this._releaseActiveAdmissionReservation(validationId);
                this.activeValidationId = null;
                this.validationStatusMessage = '';

                const errorMessage =
                    response?.error ||
                    'Deployment validation failed.';

                // If backend included a partial/full result, surface it via
                // the same processing path without inventing readiness.
                if (
                    response?.result &&
                    typeof response.result === 'object'
                ) {
                    this._applyDeploymentValidationSuccessResponse(
                        response.result,
                        validationComparisonId,
                        null,
                        response
                    );
                } else {
                    this._clearFailedValidationUiState();
                }

                if (requiresLwcMergePhase(this.savedComparisonResults)) {
                    this._clearLwcValidationBinding();
                }

                this.isLoadingDeploymentValidation = false;

                this.dispatchEvent(
                    new ShowToastEvent({
                        title: 'Validation Failed',
                        message: errorMessage,
                        variant: 'error',
                        mode: 'sticky'
                    })
                );
                return;
            }

            // 404 / unknown job / unexpected payload — stop; do not retry forever.
            const notFound =
                response?.success === false ||
                String(response?.error || '')
                    .toLowerCase()
                    .includes('not found') ||
                response?.statusCode === 404;

            if (notFound || !status) {
                this.stopValidationPolling();
                this._handleValidationTransportFailure(
                    response?.error ||
                        'Validation job not found.'
                );
            }
        })
        .catch(error => {
            console.error('Validation status check error', error);

            if (
                this.selectedComparison !== validationComparisonId ||
                this.activeValidationId !== validationId
            ) {
                return;
            }

            this.stopValidationPolling();
            this._handleValidationTransportFailure(
                error?.body?.message ||
                    error?.message ||
                    'Validation status check failed.'
            );
        });
}

/**
 * Existing successful-validation processing path.
 * Async COMPLETED must pass response.result into this exact logic.
 */
_applyDeploymentValidationSuccessResponse(
    response,
    validationComparisonId,
    completedValidationId,
    pollEnvelope
) {
    // Discard stale Validation if comparison changed mid-flight
    if (this.selectedComparison !== validationComparisonId) {
        this.stopValidationPolling();
        this.isLoadingDeploymentValidation = false;
        this.showIgnoredAutoIncludedModal = false;
        this.ignoredAutoIncludedMetadata = [];
        this.deploymentPackageProvenance = null;
        this._validationDeploymentPlanId = null;
        this._validationLifecycleMembers = [];
        return;
    }

    const lifecyclePlanId = this._validationDeploymentPlanId;
    const lifecycleMembers = this._validationLifecycleMembers;
    const checkOnlySuccess = response?.checkOnlyDeployment?.success;
    const validationStartContext = this._validationStartContext;

    if (
        lifecyclePlanId &&
        this.currentDeploymentPlanId !== lifecyclePlanId
    ) {
        this.stopValidationPolling();
        this.isLoadingDeploymentValidation = false;
        this._validationStartContext = null;
        return;
    }

    if (
        validationStartContext &&
        !validationStartContextMatchesActivePlan(
            validationStartContext,
            this._getValidationBindingState({
                selectedMetadata: this._buildDeploymentPackageSelectedMetadata()
            })
        )
    ) {
        this._applyDeploymentValidationUiState(response, {
            openIgnoredAutoIncludedModal: false,
            persistHistory: false,
            requestAi: true,
            persistSnapshot: false,
            skipBindingCapture: true
        });
        this._validationStartContext = null;
        return;
    }

    if (checkOnlySuccess === true) {
        this._persistLatestPlanLifecycleStatus({
            comparisonId: validationComparisonId,
            deploymentPlanId: lifecyclePlanId,
            packageMembers: lifecycleMembers,
            targetStatus: 'Validated'
        });
    } else if (checkOnlySuccess === false) {
        this._persistLatestPlanLifecycleStatus({
            comparisonId: validationComparisonId,
            deploymentPlanId: lifecyclePlanId,
            packageMembers: lifecycleMembers,
            targetStatus: 'Pending'
        });
    }

    this._validationDeploymentPlanId = null;
    this._validationLifecycleMembers = [];

    this._applyDeploymentValidationUiState(response, {
        openIgnoredAutoIncludedModal: true,
        persistHistory: true,
        requestAi: true,
        persistSnapshot: true,
        completedValidationId,
        validationStartContext,
        checkOnlySuccess,
        pollEnvelope
    });

    this._updateBoundDeployBindingAfterSuccessfulValidation(
        completedValidationId,
        response
    );

    this._validationStartContext = null;
}

/**
 * Side-effect-free UI rebuild used by hydration.
 * Does not persist History, request AI, open modals, or save snapshots.
 */
_hydrateDeploymentValidationUiState(response) {
    this._applyDeploymentValidationUiState(response, {
        openIgnoredAutoIncludedModal: false,
        persistHistory: false,
        requestAi: false,
        persistSnapshot: false
    });
}

/**
 * Shared Deployment Validation presentation builder.
 * Live path enables side effects; hydration path keeps them off.
 */
_applyDeploymentValidationUiState(response, options = {}) {
    const openIgnoredAutoIncludedModal =
        options.openIgnoredAutoIncludedModal === true;
    const persistHistory = options.persistHistory === true;
    const requestAi = options.requestAi === true;
    const persistSnapshot = options.persistSnapshot === true;
    const skipBindingCapture = options.skipBindingCapture === true;
    const completedValidationId = options.completedValidationId || null;
    const validationStartContext = options.validationStartContext || null;
    const checkOnlySuccess = options.checkOnlySuccess;
    const pollEnvelope = options.pollEnvelope || null;

    this.deploymentValidationData = response;

    // Store optional provenance only — no UI / planner / package action.
    this.deploymentPackageProvenance =
        response &&
        Object.prototype.hasOwnProperty.call(
            response,
            'deploymentPackageProvenance'
        ) &&
        response.deploymentPackageProvenance != null
            ? response.deploymentPackageProvenance
            : null;

    // Processing layer only — builds ignoredAutoIncludedMetadata view model.
    this._processDeploymentPackageProvenance();

    this.deploymentValidationDisplay =
        this._buildDeploymentValidationDisplay(
            this.deploymentValidationData
        );

    this._applyDeploymentIntelligenceReports(
        this.deploymentValidationData
    );

    this.deploymentReadinessReport =
        this._buildDeploymentReadinessReport(
            this.deploymentValidationData
        );
    this.deploymentValidationScopeDisplay =
        buildDeploymentValidationScopeDisplay(
            this.deploymentValidationData
        );
    this.generatedPackageSizeDisplay = buildGeneratedPackageSizeDisplay(
        this.deploymentValidationData
    );
    this.profilePermissionSanitizationDisplay =
        buildProfilePermissionSanitizationDisplay(
            this.deploymentValidationData,
            { profileOnlyModeActive: this.profileOnlyMinimalPackage === true }
        );
    this.readinessWarningsOpen = false;

    this._initializeDeploymentPlannerSelections(
        this.deploymentValidationData
    );

    this.isLoadingDeploymentValidation = false;

    // Fresh validation unlocks Deploy again after a prior successful deploy.
    this.deployCompleted = false;

    if (this.isCheckOnlyValidationSuccessful && persistSnapshot && !skipBindingCapture) {
        this._resetRollbackPresentationForNewExecutionCycle();
        this._latestDeploymentValidationCompletedAt =
            new Date().toISOString();
        this.validationBindingVersion = this.mergeBindingVersion;

        const bindingState = this._getValidationBindingState({
            selectedMetadata: this._buildDeploymentPackageSelectedMetadata()
        });

        const lwcAuthoritative = evaluateAuthoritativeLwcValidationBinding({
            pollEnvelope,
            validationResult: response,
            validationStartContext,
            completedValidationId,
            state: bindingState,
            checkOnlySuccess
        });

        if (lwcAuthoritative.establish && lwcAuthoritative.record) {
            this.lwcValidationBindingVersion =
                validationStartContext.lwcMergeBindingVersion;
            this.lwcValidationBindingRecord = lwcAuthoritative.record;
        } else if (validationStartContext?.lwcMergeRequired) {
            this._clearLwcValidationBinding();
        }
    }

    // Capture backend in-memory historyId for Support Bundle correlation.
    this.backendValidationHistoryId =
        response?.deploymentHistory?.historyId ||
        response?.deploymentHistory?.id ||
        null;
    this._clearSupportBundleState();

    // Presentation only — open once after live processing; never during hydrate.
    this.showIgnoredAutoIncludedModal = false;
    if (
        openIgnoredAutoIncludedModal &&
        this.hasIgnoredAutoIncludedMetadata
    ) {
        this.showIgnoredAutoIncludedModal = true;
    }

    // Persist deployment history independently — live path only.
    if (persistHistory && response && response.deploymentHistory) {
        this._persistDeploymentHistory(response.deploymentHistory);
    }

    // Phase 10F — advisory only; never on hydrate.
    if (requestAi) {
        this._requestAiAdvisor();
    }

    // Persist latest Deployment Validation snapshot — live path only.
    if (persistSnapshot && response) {
        const bindingMetadata = buildDeploymentBindingMetadata({
            validationStartContext,
            validationId: completedValidationId,
            mergeBindingVersion: this.mergeBindingVersion,
            lwcMergeBindingVersion: this.lwcMergeBindingVersion,
            lwcValidationBindingVersion: this.lwcValidationBindingVersion,
            requestedSourceCommitSha:
                validationStartContext?.requestedSourceCommitSha ||
                this.lwcValidationBindingRecord?.requestedSourceCommitSha,
            backendValidatedSourceCommitSha:
                this.lwcValidationBindingRecord?.backendValidatedSourceCommitSha ||
                null
        });
        const snapshotPayload = embedBindingMetadataInValidationSnapshot(
            response,
            bindingMetadata
        );
        this._persistPlanSnapshot(
            saveLatestDeploymentValidationSnapshot,
            {
                deploymentPlanId: this.currentDeploymentPlanId,
                deploymentValidationJson: JSON.stringify(snapshotPayload),
                status: this._resolveDeploymentValidationSnapshotStatus(
                    response
                )
            },
            'Deployment Validation'
        );
    }
}

_clearFailedValidationUiState() {
    this.deploymentValidationData = null;
    this.deploymentValidationDisplay = null;
    this._clearDeploymentIntelligenceReports();
    this.deploymentReadinessReport = null;
    this.deploymentValidationScopeDisplay = null;
    this.generatedPackageSizeDisplay = null;
    this.profilePermissionSanitizationDisplay = null;
    this.readinessWarningsOpen = false;
    this.backendValidationHistoryId = null;
    this._clearSupportBundleState();
    this.deploymentPackageProvenance = null;
    this.ignoredAutoIncludedMetadata = [];
    this.showIgnoredAutoIncludedModal = false;
    this.deploymentPlannerSelections = {};
    this.plannerRows = [];
    this._clearAiAdvisor();
}

_restoreAdmissionReservationFromHydration(normalized) {
    const reservation = normalized?.deploymentReservation;
    if (
        reservation?.reservationState === 'RESERVED' &&
        reservation?.reservationId
    ) {
        this._activeAdmissionReservationId = reservation.reservationId;
        this._activeAdmissionReservationVersion =
            reservation.reservationVersion;
        this.deploymentAdmissionBlockedMessage =
            'Deployment admission is already reserved for this plan. Polling will reconcile status before a new deployment.';
        this._resumeAdmissionReservationReconciliation(reservation);
    }
}

_resumeAdmissionReservationReconciliation(reservation) {
    const asyncId = reservation?.backendAsyncOperationId;
    if (!asyncId) {
        return;
    }
    const channel = String(reservation?.operationChannel || '').toUpperCase();
    if (channel === 'DEPLOYMENT_EXECUTE') {
        this.activeDeploymentValidationId = asyncId;
        this._deploymentComparisonId = this.selectedComparison;
        this._deploymentPlanId = this.currentDeploymentPlanId;
        this.isDeploying = true;
        this._startDeploymentPolling();
        return;
    }
    if (
        channel === 'DEPLOYMENT_VALIDATION' ||
        channel === 'SOURCE_VALIDATION'
    ) {
        this.activeValidationId = asyncId;
        this._validationComparisonId = this.selectedComparison;
        this.isLoadingDeploymentValidation = true;
        this._startValidationPolling();
    }
}

_releaseActiveAdmissionReservation(validationId) {
    if (
        !this._activeAdmissionReservationId ||
        this._activeAdmissionReservationVersion == null ||
        !this.selectedComparison ||
        !this.currentDeploymentPlanId ||
        !validationId
    ) {
        return Promise.resolve();
    }
    const reservationId = this._activeAdmissionReservationId;
    const reservationVersion = this._activeAdmissionReservationVersion;
    return releaseAdmissionAfterAuthoritativeAsyncStatus({
        comparisonId: this.selectedComparison,
        deploymentPlanId: this.currentDeploymentPlanId,
        reservationId,
        reservationVersion,
        validationId
    }).finally(() => {
        if (this._activeAdmissionReservationId === reservationId) {
            this._activeAdmissionReservationId = null;
            this._activeAdmissionReservationVersion = null;
            this.deploymentAdmissionBlockedMessage = null;
        }
    });
}

async _prepareAndDispatchValidationAdmission(dispatchFn, admissionArgs) {
    const prep = await prepareDeploymentAdmission({
        comparisonId: admissionArgs.comparisonId,
        deploymentPlanId: admissionArgs.deploymentPlanId,
        operationChannel: admissionArgs.operationChannel
    });
    if (prep?.success !== true) {
        return JSON.stringify(prep);
    }
    this._activeAdmissionReservationId = prep.reservationId;
    this._activeAdmissionReservationVersion = prep.reservationVersion;
    return dispatchFn({
        ...admissionArgs,
        reservationId: prep.reservationId,
        reservationVersion: prep.reservationVersion
    });
}

_buildCommittedAdmissionArgsIfRequired(
    operationChannel,
    org,
    deploymentPackageJson,
    scopeOverride = {}
) {
    const comparisonId =
        scopeOverride.comparisonId || this.selectedComparison;
    const deploymentPlanId =
        scopeOverride.deploymentPlanId || this.currentDeploymentPlanId;
    if (!comparisonId || !deploymentPlanId) {
        return null;
    }
    if (
        !shouldUseCommittedDeploymentAdmission(
            this._getLwcBindingEvaluationState()
        )
    ) {
        return null;
    }
    const args = {
        comparisonId,
        deploymentPlanId,
        operationChannel,
        refreshToken: org.Refresh_Token__c,
        instanceUrl: org.Instance_URL__c,
        orgId: org.Org_ID__c,
        ...scopeOverride
    };
    if (deploymentPackageJson != null) {
        args.deploymentPackage = deploymentPackageJson;
    }
    return args;
}

_interpretAsyncValidationStartResponse(startResponse, genericFallback) {
    if (startResponse?.code === 'PUBLICATION_INTENT_CONFLICT') {
        return {
            accepted: false,
            message:
                startResponse?.message ||
                startResponse?.error ||
                'Unresolved publication intent blocks this deployment operation.'
        };
    }
    if (!isAsyncValidationStartAccepted(startResponse)) {
        return {
            accepted: false,
            message: formatAsyncOperationStartFailureMessage(
                startResponse,
                genericFallback
            )
        };
    }
    return {
        accepted: true,
        validationId: String(startResponse.validationId).trim()
    };
}

_applyAdmissionReservationFromStartResponse(startResponse) {
    const admission = startResponse?.admissionReservation;
    if (
        admission?.reservationId &&
        admission?.dispatchAccepted !== false
    ) {
        this._activeAdmissionReservationId = admission.reservationId;
        this._activeAdmissionReservationVersion =
            admission.reservationVersion;
    } else {
        this._activeAdmissionReservationId = null;
        this._activeAdmissionReservationVersion = null;
    }
}

_handleValidationTransportFailure(message) {
    this.stopValidationPolling();
    void this._releaseActiveAdmissionReservation(this.activeValidationId);
    this.activeValidationId = null;
    this.validationStatusMessage = '';
    this._validationComparisonId = null;
    this._validationDeploymentPlanId = null;
    this._validationLifecycleMembers = [];
    this._validationStartContext = null;
    this._clearFailedValidationUiState();
    this.isLoadingDeploymentValidation = false;

    this.dispatchEvent(
        new ShowToastEvent({
            title: 'Validation Error',
            message: message || 'Deployment validation failed.',
            variant: 'error',
            mode: 'sticky'
        })
    );
}

/**
 * True when processing found Ignored + AUTO_INCLUDED members.
 * Used by informational popup only.
 */
get hasIgnoredAutoIncludedMetadata() {
    return (this.ignoredAutoIncludedMetadata || []).length > 0;
}

/**
 * Presentation — flatten ignoredAutoIncludedMetadata for lightning-datatable.
 * Reads view model only; never reads deploymentPackageProvenance.
 */
get ignoredAutoIncludedTableRows() {
    return (this.ignoredAutoIncludedMetadata || []).map((item, index) => ({
        id: `ignored-auto-included-${index}`,
        metadataName: item.metadataName || '',
        metadataType: item.metadataType || '',
        packageRole: item.packageRole || '',
        origins: this._formatIgnoredAutoIncludedOrigins(item.origins)
    }));
}

ignoredAutoIncludedColumns = [
    { label: 'Metadata Name', fieldName: 'metadataName', type: 'text' },
    { label: 'Metadata Type', fieldName: 'metadataType', type: 'text' },
    { label: 'Package Role', fieldName: 'packageRole', type: 'text' },
    { label: 'Origins', fieldName: 'origins', type: 'text', wrapText: true }
];

_formatIgnoredAutoIncludedOrigins(origins) {
    if (!Array.isArray(origins) || !origins.length) {
        return '—';
    }

    const labels = origins
        .map((origin) => {
            if (origin == null) {
                return '';
            }
            if (typeof origin === 'string') {
                return origin;
            }
            if (typeof origin !== 'object') {
                return String(origin);
            }
            return [origin.type, origin.name, origin.reason, origin.source]
                .filter((part) => part != null && String(part).trim() !== '')
                .join(' / ');
        })
        .filter((label) => label);

    return labels.length ? labels.join('; ') : '—';
}

closeIgnoredAutoIncludedModal() {
    this.showIgnoredAutoIncludedModal = false;
}

/**
 * Close info popup and show Stage 5 workspace (Deployment Planner).
 * Does not change planner selections, intent, or validation.
 */
handleOpenDeploymentPlannerFromAutoIncluded() {
    this.showIgnoredAutoIncludedModal = false;
    this.activeLifecycleStage = 5;
}

/**
 * Processing layer: convert deploymentPackageProvenance into a UI view model of
 * members that are AUTO_INCLUDED and Ignore-intent on the current comparison.
 * Does not mutate provenance, package, planner, or deployment decisions.
 */
_processDeploymentPackageProvenance() {
    this.ignoredAutoIncludedMetadata = [];

    const provenance = this.deploymentPackageProvenance;
    if (!provenance || typeof provenance !== 'object') {
        return;
    }

    const members = Array.isArray(provenance.members)
        ? provenance.members
        : [];

    if (!members.length) {
        return;
    }

    const ignoredByKey = new Map();

    (this.savedComparisonResults || []).forEach((file) => {
        if (this._resolveDeploymentIntent(file) !== 'Ignore') {
            return;
        }

        const type = file.Metadata_Type__c || '';
        const rawName =
            this._extractMetadataName(file) ||
            file.File_Name__c ||
            '';
        const name = this._getDisplayMetadataName(rawName, type) || '';

        if (!type || !name) {
            return;
        }

        const key = `${type}::${name}`;
        if (!ignoredByKey.has(key)) {
            ignoredByKey.set(key, { type, name });
        }
    });

    if (!ignoredByKey.size) {
        return;
    }

    const seenKeys = new Set();
    const viewModel = [];

    members.forEach((member) => {
        if (!member || typeof member !== 'object') {
            return;
        }

        if (member.packageRole !== 'AUTO_INCLUDED') {
            return;
        }

        const type = member.metadataType || member.type || '';
        const rawName = member.metadataName || member.name || '';
        const name = this._getDisplayMetadataName(rawName, type) || '';

        if (!type || !name) {
            return;
        }

        const key = `${type}::${name}`;
        if (!ignoredByKey.has(key) || seenKeys.has(key)) {
            return;
        }
        seenKeys.add(key);

        let origins = [];
        if (Array.isArray(member.origins)) {
            origins = member.origins.map((origin) => {
                if (origin == null || typeof origin !== 'object') {
                    return origin;
                }
                return {
                    type: origin.type,
                    name: origin.name,
                    reason: origin.reason,
                    source: origin.source
                };
            });
        }

        viewModel.push({
            metadataType: type,
            metadataName: name,
            packageRole: 'AUTO_INCLUDED',
            origins
        });
    });

    this.ignoredAutoIncludedMetadata = viewModel;
}

_persistDeploymentHistory(deploymentHistory) {
    const enrichedHistory = {
        ...deploymentHistory,
        metadataComparisonId:
            deploymentHistory?.metadataComparisonId || this.selectedComparison,
        deploymentPlanId:
            deploymentHistory?.deploymentPlanId ||
            this.currentDeploymentPlanId,
        destinationOrgId:
            deploymentHistory?.destinationOrgId ||
            this.selectedComparisonDetails?.Destination_Org__r?.Org_ID__c,
        sourceOrgId:
            deploymentHistory?.sourceOrgId ||
            this.selectedComparisonDetails?.Source_Org__r?.Org_ID__c
    };

    saveDeploymentHistory({
        deploymentHistoryJson: JSON.stringify(enrichedHistory)
    })
    .then(result => {

        if (result && result.success === true) {
            this.historyRecordId = result.recordId;
            console.log(
                'Deployment history saved:',
                this.historyRecordId
            );
            return;
        }

        console.error(
            'Deployment history save failed:',
            result ? result.message : 'Unknown error'
        );

        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Warning',
                message: 'Deployment history could not be saved.',
                variant: 'warning',
                mode: 'dismissable'
            })
        );

    })
    .catch(error => {

        console.error('Deployment history save error:', error);

        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Warning',
                message: 'Deployment history could not be saved.',
                variant: 'warning',
                mode: 'dismissable'
            })
        );

    });

}

handleDeploy() {

    if (this.isDeploying || this.deployCompleted) {
        return;
    }

    if (!this.showDeployButton) {
        return;
    }

    if (this._isLwcDeployExecutionBlocked()) {
        this._notifyLwcActionBlocked(
            'initiation',
            resolveLwcDeployActionBlockReason(this._getDashboardGateState())
        );
        return;
    }

    if (this.isLwcValidationBindingStaleForDeploy) {
        this._blockLwcValidationBindingDeploy('initiation');
        return;
    }

    const lwcDeployBlock = isLwcActualDeployBlockedState({
        ...this._getLwcBindingEvaluationState(),
        savedComparisonResults: this.savedComparisonResults
    });
    if (lwcDeployBlock.blocked) {
        this._blockLwcValidationBindingDeploy('initiation');
        return;
    }

    this.showDeployConfirmation = true;

}

/**
 * Stage 5 readiness checkpoint — navigate to Stage 6 only.
 * Does not open confirmation or start deployment.
 */
handleReadinessReportDeploy() {
    this.activeLifecycleStage = 6;
}

/**
 * Phase 11.5 — Cancel when ready (no deploy started).
 */
handleReadinessReportCancel() {
    // Presentation only — no workflow mutation.
}

/**
 * Phase 11.5 — Close when blocked (no deploy started).
 */
handleReadinessReportClose() {
    // Presentation only — no workflow mutation.
}

/**
 * Phase 11.5 — Expand compatibility warnings for blocked reviews.
 */
handleReviewCompatibility() {
    this.readinessWarningsOpen = true;

    // eslint-disable-next-line @lwc/lwc/no-async-operation
    window.setTimeout(() => {
        const el = this.template.querySelector(
            '[data-id="readiness-compatibility-warnings"]'
        );
        if (el && typeof el.scrollIntoView === 'function') {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }, 50);
}

handleReadinessWarningsSectionToggle(event) {
    const openSections = event.detail?.openSections;
    if (Array.isArray(openSections)) {
        this.readinessWarningsOpen =
            openSections.includes('compatibility-warnings');
        return;
    }
    this.readinessWarningsOpen =
        openSections === 'compatibility-warnings';
}

handleOnDemandAiProviderChange(event) {
    const value = event?.detail?.value || event?.target?.value || 'gemini';
    this.onDemandAiProvider =
        value === 'openai' || value === 'gpt' ? value : 'gemini';
}

handleResolveWithAi() {
    if (this.isResolveWithAiDisabled) {
        return;
    }

    const context = this._buildOnDemandAiResolutionContext();
    if (!context) {
        this.onDemandAiErrorMessage =
            'AI Resolution requires a completed deployment validation with failure context.';
        return;
    }

    this.isResolvingWithAi = true;
    this.onDemandAiErrorMessage = null;

    resolveWithAi({
        provider: this.onDemandAiProvider || 'gemini',
        contextJson: JSON.stringify(context)
    })
        .then((result) => {
            let response;
            try {
                response = JSON.parse(result);
            } catch (parseError) {
                console.error(parseError);
                this.onDemandAiErrorMessage =
                    'AI Resolution returned an invalid response.';
                return;
            }

            const report = response?.aiResolutionReport || null;

            if (
                response?.success === false &&
                (!report || report.available !== true)
            ) {
                this.onDemandAiErrorMessage =
                    response?.error ||
                    'AI Resolution is currently unavailable.';
                if (report) {
                    this.deploymentOnDemandAiResolution = report;
                    this.deploymentOnDemandAiDisplay =
                        this._buildOnDemandAiResolutionDisplay(report);
                }
                return;
            }

            if (!report) {
                this.onDemandAiErrorMessage =
                    'AI Resolution is currently unavailable.';
                return;
            }

            this.deploymentOnDemandAiResolution = report;
            this.deploymentOnDemandAiDisplay =
                this._buildOnDemandAiResolutionDisplay(report);

            if (report.available !== true) {
                this.onDemandAiErrorMessage =
                    report.disclaimer ||
                    'AI Resolution is currently unavailable.';
            }
        })
        .catch((error) => {
            console.error(error);
            this.onDemandAiErrorMessage =
                'AI Resolution is currently unavailable. Validation results remain valid.';
        })
        .finally(() => {
            this.isResolvingWithAi = false;
        });
}

/**
 * Build allowed on-demand AI context from stored validation reports only.
 * Uses a slim transport projection — does not mutate deploymentValidationData.
 */
_buildOnDemandAiResolutionContext() {
    return this._buildAiResolutionTransportContext(
        this.deploymentValidationData
    );
}

/**
 * Dedicated slim AI Resolution transport builder.
 * Mirrors backend buildStructuredContext / collectKnownItems consumption.
 */
_buildAiResolutionTransportContext(data) {
    const context = buildAiResolutionTransportContext(data);
    if (!context) {
        return null;
    }

    // DEBUG-ONLY size diagnostic — no tokens / full payload logged.
    try {
        const size = measureAiResolutionRequestSize(
            this.onDemandAiProvider || 'gemini',
            context
        );
        // eslint-disable-next-line no-console
        console.debug(
            '[AI Resolution transport] payloadBytes=' +
                size.payloadBytes +
                ' contextBytes=' +
                size.contextBytes +
                ' factPackComponents=' +
                size.factPackComponentCount +
                ' failures=' +
                size.failureCount
        );
    } catch (_ignore) {
        // Diagnostic only — never block Resolve with AI.
    }

    return context;
}

/**
 * Presentation-only on-demand AI result. Backend SAFE_SKIP / Phase 2A fields
 * remain authoritative — this method only maps them for display.
 */
_buildOnDemandAiResolutionDisplay(report) {
    if (!report || typeof report !== 'object') {
        return null;
    }

    const available = report.available === true;
    const explanations = Array.isArray(report.explanations)
        ? report.explanations
        : [];

    const explanationRows = explanations.map((item, index) => {
        const rowId = `ondemand-ai-${index}`;
        const backendSkip = this._findBackendSafeSkipDecision(
            item.metadataType,
            item.metadataName
        );
        const backendMapped = backendSkip
            ? this._mapSafeSkipDecisionDisplay(backendSkip)
            : null;
        const phase2a = mapPhase2aExplanationDisplay(item, rowId);

        return {
            id: rowId,
            detailId: `stage5-ai-card-detail-${index}`,
            isExpanded: false,
            chevronIcon: 'utility:chevronright',
            detailClass:
                'stage5-ai-card-detail stage5-ai-card-detail_collapsed',
            metadataType: item.metadataType || '—',
            metadataName: item.metadataName || '—',
            severity: item.severity || '—',
            title: item.title || 'Guidance',
            why: item.why || '',
            impact: item.impact || '',
            recommendedAction: item.recommendedAction || '',
            bestPractice: item.bestPractice || '',
            confidence:
                item.confidence != null ? String(item.confidence) : '',
            resolutionCategory: item.resolutionCategory || '—',
            // Phase 2A — backend-authoritative display fields
            fixOwnerLabel: phase2a.fixOwnerLabel,
            showBackendResolution: phase2a.showBackendResolution,
            backendResolution: phase2a.backendResolution,
            sourceFacts: phase2a.sourceFacts,
            destinationFacts: phase2a.destinationFacts,
            conflictDisplay: phase2a.conflictDisplay,
            resolutionDisplay: phase2a.resolutionDisplay,
            showBackendCanAutoFixStatus: phase2a.showBackendCanAutoFixStatus,
            backendCanAutoFixStatus: phase2a.backendCanAutoFixStatus,
            showUserActionRequired: phase2a.showUserActionRequired,
            userActionRequiredBanner: phase2a.userActionRequiredBanner,
            showAiSafeToSkip: phase2a.showAiSafeToSkip,
            aiSafeToSkipLabel: phase2a.aiSafeToSkipLabel,
            // Legacy Yes/No labels retained for older templates/tests
            backendCanAutoFixLabel:
                item.backendCanAutoFix === true
                    ? 'Yes'
                    : item.backendCanAutoFix === false
                      ? 'No'
                      : '—',
            userActionRequiredLabel:
                item.userActionRequired === true
                    ? 'Yes'
                    : item.userActionRequired === false
                      ? 'No'
                      : '—',
            skipGuidance: item.skipGuidance || '',
            authoritativeSafeSkipLabel: backendMapped
                ? backendMapped.decisionLabel
                : 'No backend SAFE_SKIP decision',
            authoritativeSafeSkipBadgeClass: backendMapped
                ? backendMapped.badgeClass
                : 'slds-badge',
            authoritativeSafeSkipGuidance: backendMapped
                ? backendMapped.guidance
                : 'Authoritative SAFE_SKIP status comes from the backend SAFE_SKIP report only.'
        };
    });

    const providerLabel =
        report.provider === 'openai' || report.provider === 'gpt'
            ? 'GPT / OpenAI'
            : report.provider === 'gemini'
              ? 'Gemini'
              : report.provider || this.onDemandAiProvider;

    return {
        available,
        unavailable: !available,
        providerLabel,
        summary: report.summary || null,
        disclaimer: report.disclaimer || null,
        generated: report.generated === true,
        explanationRows,
        hasExplanations: explanationRows.length > 0
    };
}

_findBackendSafeSkipDecision(metadataType, metadataName) {
    const type = String(metadataType || '').toLowerCase();
    const name = String(metadataName || '').toLowerCase();
    if (!type && !name) {
        return null;
    }

    const enterpriseDecisions =
        this.deploymentEnterpriseReport?.safeSkips?.decisions;
    const reportDecisions = this.deploymentSafeSkipReport?.decisions;
    const decisions = Array.isArray(enterpriseDecisions) && enterpriseDecisions.length
        ? enterpriseDecisions
        : Array.isArray(reportDecisions)
          ? reportDecisions
          : [];

    return (
        decisions.find((item) => {
            return (
                String(item.metadataType || '').toLowerCase() === type &&
                String(item.metadataName || '').toLowerCase() === name
            );
        }) || null
    );
}

_clearSupportBundleState() {
    this.showSupportBundleModal = false;
    this.supportBundleGenerating = false;
    this.supportBundleReady = false;
    this.supportBundleError = null;
    this.supportBundle = null;
    this.supportBundleId = null;
    this.supportBundleFilename = null;
}

handleReportIssue() {
    if (!this.showReportIssueButton) {
        return;
    }
    this.supportBundleError = null;
    this.supportBundleReady = false;
    this.supportBundle = null;
    this.supportBundleId = null;
    this.supportBundleFilename = null;
    this.showSupportBundleModal = true;
}

/** Stage 5 — presentation-only section expand/collapse (no data/API side effects). */
toggleFailureAnalysis() {
    this.isFailureAnalysisExpanded = !this.isFailureAnalysisExpanded;
}

toggleResolutionNextActions() {
    this.isResolutionNextActionsExpanded = !this.isResolutionNextActionsExpanded;
}

toggleSafeSkipAnalysis() {
    this.isSafeSkipAnalysisExpanded = !this.isSafeSkipAnalysisExpanded;
}

toggleAiResolution() {
    this.isAiResolutionExpanded = !this.isAiResolutionExpanded;
}

/**
 * Stage 5 — per-card AI Resolution expand/collapse (presentation only).
 * Does not call AI, mutate backend report, or change SAFE_SKIP / planner.
 */
toggleAiResolutionCard(event) {
    const cardId = event?.currentTarget?.dataset?.id;
    const display = this.deploymentOnDemandAiDisplay;
    if (!cardId || !display || !Array.isArray(display.explanationRows)) {
        return;
    }

    this.deploymentOnDemandAiDisplay = {
        ...display,
        explanationRows: display.explanationRows.map((row) => {
            if (row.id !== cardId) {
                return row;
            }
            const isExpanded = row.isExpanded !== true;
            return {
                ...row,
                isExpanded,
                chevronIcon: isExpanded
                    ? 'utility:chevrondown'
                    : 'utility:chevronright',
                detailClass: isExpanded
                    ? 'stage5-ai-card-detail'
                    : 'stage5-ai-card-detail stage5-ai-card-detail_collapsed'
            };
        })
    };
}

closeSupportBundleModal() {
    if (this.supportBundleGenerating) {
        return;
    }
    this.showSupportBundleModal = false;
}

handleGenerateSupportBundle() {
    if (this.supportBundleGenerating) {
        return;
    }

    const validationId = this.backendValidationHistoryId;
    if (!validationId) {
        this.supportBundleError =
            'Your validation result is no longer available. Run validation again and retry.';
        this.supportBundleReady = false;
        return;
    }

    if (!this.deploymentValidationData) {
        this.supportBundleError =
            'Unable to generate the Support Bundle. Validation context is incomplete.';
        this.supportBundleReady = false;
        return;
    }

    const validationContext = this._buildSupportBundleValidationContext();
    if (!validationContext) {
        this.supportBundleError =
            'Unable to generate the Support Bundle. Validation context is incomplete.';
        this.supportBundleReady = false;
        return;
    }

    const requestPayload = {
        validationId,
        validationContext,
        issueSelection: {
            scope: 'ENTIRE_DEPLOYMENT',
            failures: []
        }
    };

    // Include on-demand AI report only if already generated (no AI call here).
    if (
        this.deploymentOnDemandAiResolution &&
        this.deploymentOnDemandAiResolution.generated === true
    ) {
        requestPayload.aiResolutionReport =
            this.deploymentOnDemandAiResolution;
    }

    // Dev/test-only size check — never logs request bodies or secrets.
    try {
        const measureFlag =
            typeof globalThis !== 'undefined' &&
            globalThis.__SUPPORT_BUNDLE_MEASURE_REQUEST_SIZE__ === true;
        if (measureFlag) {
            const size = measureSupportBundleRequestSize(requestPayload);
            // eslint-disable-next-line no-console
            console.info(
                '[SupportBundle] serialized request size (bytes):',
                size.byteLength
            );
        }
    } catch (measureError) {
        // Ignore measurement failures; generation must proceed.
    }

    this.supportBundleGenerating = true;
    this.supportBundleError = null;
    this.supportBundleReady = false;

    createSupportBundle({
        requestJson: JSON.stringify(requestPayload)
    })
        .then((result) => {
            let response;
            try {
                response = JSON.parse(result);
            } catch (parseError) {
                console.error(parseError);
                this.supportBundleError =
                    'Unable to generate the Support Bundle.';
                return;
            }

            if (response?.success !== true || !response?.supportBundle) {
                const msg = String(response?.error || '');
                if (
                    msg.toLowerCase().includes('not found') ||
                    response?.statusCode === 404
                ) {
                    this.supportBundleError =
                        'Your validation result is no longer available. Run validation again and retry.';
                } else {
                    this.supportBundleError =
                        'Support Bundle generation failed. No deployment was changed.';
                }
                return;
            }

            this.supportBundle = response.supportBundle;
            this.supportBundleId =
                response.supportBundle.bundleId || null;
            this.supportBundleFilename =
                response.delivery?.filename ||
                (this.supportBundleId
                    ? `${this.supportBundleId}.json`
                    : 'support-bundle.json');
            this.supportBundleReady = true;
        })
        .catch((error) => {
            console.error(error);
            this.supportBundleError =
                'Unable to generate the Support Bundle.';
        })
        .finally(() => {
            this.supportBundleGenerating = false;
        });
}

/**
 * Curated diagnostic validationContext for Support Bundle (Phase 18.3.2).
 * Preserves Phase 17 reports + slim diagnostics; excludes large arrays/XML/CLI.
 * Does not invent decisions; uses stored backend reports only. No AI call.
 */
_buildSupportBundleValidationContext() {
    return buildCuratedSupportBundleValidationContext(
        this.deploymentValidationData,
        {
            backendValidationHistoryId: this.backendValidationHistoryId,
            onDemandAiResolution: this.deploymentOnDemandAiResolution
        }
    );
}

handleDownloadSupportBundle() {
    if (!this.supportBundle || !this.supportBundleFilename) {
        return;
    }

    try {
        const json = JSON.stringify(this.supportBundle, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = this.supportBundleFilename;
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
        console.error(error);
        this.supportBundleError =
            'Unable to download the Support Bundle.';
    }
}

closeDeployConfirmation() {

    if (this.isDeploying) {
        return;
    }

    this.showDeployConfirmation = false;

}

handleConfirmDeploy() {

    if (this.isDeploying) {
        return;
    }

    if (!this.deploymentReviewItems.length) {
        alert('Please run Deployment Review first');
        return;
    }

    if (!this.selectedComparisonDetails?.Destination_Org__r) {
        alert('Destination org details not available');
        return;
    }

    if (this._isLwcDeployExecutionBlocked()) {
        this._notifyLwcActionBlocked(
            'confirmation',
            resolveLwcDeployActionBlockReason(this._getDashboardGateState())
        );
        return;
    }

    if (this.isMergeBindingStaleForDeploy) {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Validation required',
                message:
                    'Merge manifest changed or validation is stale. Run Stage 5 deployment validation again before deploying.',
                variant: 'error',
                mode: 'sticky'
            })
        );
        return;
    }

    if (this.isLwcValidationBindingStaleForDeploy) {
        this._blockLwcValidationBindingDeploy('confirmation');
        return;
    }

    const lwcDeployBlock = isLwcActualDeployBlockedState({
        ...this._getLwcBindingEvaluationState(),
        savedComparisonResults: this.savedComparisonResults
    });
    if (lwcDeployBlock.blocked) {
        this._blockLwcValidationBindingDeploy('confirmation');
        return;
    }

    this.showDeployConfirmation = false;

    const destinationOrg =
        this.selectedComparisonDetails.Destination_Org__r;

    const deploymentComparisonId = this.selectedComparison;
    const deploymentPlanId = this.currentDeploymentPlanId;

    let deploymentPackage =
        this._buildDeploymentPackage('DEPLOY');
    deploymentPackage = this._assertDeploymentPackageLwcAdmission(
        deploymentPackage,
        'DEPLOY'
    );
    if (!deploymentPackage) {
        return;
    }
    const deployedLifecycleMembers =
        (deploymentPackage.selectedMetadata || []).map((member) => ({
            ...member
        }));

    const deploymentContext = {
        deploymentComparisonId,
        deploymentPlanId,
        deployedLifecycleMembers
    };

    if (this.profileOnlyMinimalPackage === true) {
        if (this.boundDeployLegacyBlocked) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Deploy unavailable',
                    message:
                        'A prior bound deployment attempt is in progress or has an uncertain outcome. Investigate the destination org or re-run Stage 5 validation before deploying.',
                    variant: 'error',
                    mode: 'sticky'
                })
            );
            return;
        }

        if (!this._hasValidBoundDeployBinding()) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Validation required',
                    message:
                        'Profile-only deploy requires a successful Stage 5 validation for the current selection and destination. Run validation again.',
                    variant: 'warning',
                    mode: 'sticky'
                })
            );
            return;
        }

        this._executeBoundDeploy(destinationOrg, deploymentContext);
        return;
    }

    this.isDeploying = true;
    this._deploymentComparisonId = deploymentComparisonId;
    this._deploymentPlanId = deploymentPlanId;
    this._deployedLifecycleMembers = deployedLifecycleMembers;

    const deployAdmissionArgs = this._buildCommittedAdmissionArgsIfRequired(
        'DEPLOYMENT_EXECUTE',
        destinationOrg,
        JSON.stringify(deploymentPackage)
    );

    const deployStartPromise =
        deployAdmissionArgs != null
            ? this._prepareAndDispatchValidationAdmission(
                  dispatchDeployWithCommittedAdmission,
                  deployAdmissionArgs
              )
            : startDeploymentValidation({
                  refreshToken: destinationOrg.Refresh_Token__c,
                  instanceUrl: destinationOrg.Instance_URL__c,
                  orgId: destinationOrg.Org_ID__c,
                  deploymentPackage: JSON.stringify(deploymentPackage)
              });

    deployStartPromise.then(result => {
        if (this.selectedComparison !== deploymentComparisonId) {
            this.stopDeploymentPolling();
            this.activeDeploymentValidationId = null;
            this.deploymentStatusMessage = '';
            this._deploymentComparisonId = null;
            this._deploymentPlanId = null;
            this._deployedLifecycleMembers = null;
            this.isDeploying = false;
            return;
        }

        const startResponse = JSON.parse(result);
        const startInterpretation =
            this._interpretAsyncValidationStartResponse(
                startResponse,
                'Unable to start deployment.'
            );
        this._applyAdmissionReservationFromStartResponse(startResponse);

        if (!startInterpretation.accepted) {
            this._handleDeploymentTransportFailure(startInterpretation.message);
            return;
        }

        this.activeDeploymentValidationId = startInterpretation.validationId;
        this.deploymentStatusMessage = 'Deployment running…';
        this._startDeploymentPolling();
    })
    .catch(error => {
        console.error(error);

        this._handleDeploymentTransportFailure(
            error?.body?.message ||
                error?.message ||
                'Unable to start deployment.'
        );
    });

}

/**
 * Dedicated deployment poll cleanup — does not touch validation or rollback timers.
 */
stopDeploymentPolling() {
    if (this.deploymentPollingInterval) {
        clearInterval(this.deploymentPollingInterval);
        this.deploymentPollingInterval = null;
    }
}

_startDeploymentPolling() {
    this.stopDeploymentPolling();

    this.checkDeploymentStatus();

    // eslint-disable-next-line @lwc/lwc/no-async-operation
    this.deploymentPollingInterval = setInterval(() => {
        this.checkDeploymentStatus();
    }, 5000);
}

checkDeploymentStatus() {
    const validationId = this.activeDeploymentValidationId;
    if (!validationId || !this.isDeploying) {
        return;
    }

    const deploymentComparisonId = this._deploymentComparisonId;
    const deploymentContext = {
        deploymentComparisonId,
        deploymentPlanId: this._deploymentPlanId,
        deployedLifecycleMembers: this._deployedLifecycleMembers
    };

    getValidationStatus({ validationId })
        .then(result => {
            if (
                this.selectedComparison !== deploymentComparisonId ||
                this.activeDeploymentValidationId !== validationId
            ) {
                return;
            }

            const response = JSON.parse(result);
            const responseValidationId = response?.validationId;
            if (
                responseValidationId &&
                responseValidationId !== validationId
            ) {
                return;
            }

            const status = response?.status;

            if (status === 'RUNNING') {
                this.deploymentStatusMessage = 'Deployment running…';
                this.isDeploying = true;
                return;
            }

            if (status === 'COMPLETED') {
                this.stopDeploymentPolling();
                void this._releaseActiveAdmissionReservation(validationId);
                this.activeDeploymentValidationId = null;
                this.deploymentStatusMessage = '';

                const deploymentResult = response?.result;
                if (
                    !deploymentResult ||
                    typeof deploymentResult !== 'object'
                ) {
                    this._handleDeploymentTransportFailure(
                        'Deployment completed but returned no result.'
                    );
                    return;
                }

                this._processDeploymentCompletionResponse(
                    deploymentResult,
                    deploymentContext
                );
                return;
            }

            if (status === 'FAILED') {
                this.stopDeploymentPolling();
                void this._releaseActiveAdmissionReservation(validationId);
                this.activeDeploymentValidationId = null;
                this.deploymentStatusMessage = '';

                const errorMessage =
                    response?.error || 'Deployment failed.';

                if (
                    response?.result &&
                    typeof response.result === 'object'
                ) {
                    this._processDeploymentCompletionResponse(
                        response.result,
                        deploymentContext
                    );
                } else {
                    this.isDeploying = false;
                    this._deploymentComparisonId = null;
                    this._deploymentPlanId = null;
                    this._deployedLifecycleMembers = null;

                    this.dispatchEvent(
                        new ShowToastEvent({
                            title: 'Error',
                            message: errorMessage,
                            variant: 'error',
                            mode: 'dismissable'
                        })
                    );
                }
                return;
            }

            const notFound =
                response?.success === false ||
                String(response?.error || '')
                    .toLowerCase()
                    .includes('not found') ||
                response?.statusCode === 404;

            if (notFound || !status) {
                this._handleDeploymentTransportFailure(
                    response?.error || 'Deployment job not found.'
                );
            }
        })
        .catch(error => {
            console.error('Deployment status check error', error);

            if (
                this.selectedComparison !== deploymentComparisonId ||
                this.activeDeploymentValidationId !== validationId
            ) {
                return;
            }

            this._handleDeploymentTransportFailure(
                error?.body?.message ||
                    error?.message ||
                    'Deployment status check failed.'
            );
        });
}

_processDeploymentCompletionResponse(response, deploymentContext) {
    const {
        deploymentComparisonId,
        deploymentPlanId,
        deployedLifecycleMembers
    } = deploymentContext || {};

    this.isDeploying = false;
    this._deploymentComparisonId = null;
    this._deploymentPlanId = null;
    this._deployedLifecycleMembers = null;

    if (response && response.deploymentHistory) {
        this._persistDeploymentHistory(response.deploymentHistory);
    }

    const deploymentResult =
        response?.deploymentExecution ||
        response?.checkOnlyDeployment;

    const isSuccess =
        deploymentResult?.success === true ||
        response?.deploymentHistory?.status === 'SUCCESS';

    if (response?.deploymentExecution?.success === true) {
        this._persistLatestPlanLifecycleStatus({
            comparisonId: deploymentComparisonId,
            deploymentPlanId,
            packageMembers: deployedLifecycleMembers,
            targetStatus: 'Deployed'
        });
    }

    if (isSuccess) {
        this.deployCompleted = true;
        this._captureRollbackContext(response, deployedLifecycleMembers);
        this.showIgnoredAutoIncludedModal = false;

        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Success',
                message: 'Deployment completed successfully.',
                variant: 'success',
                mode: 'dismissable'
            })
        );
        return;
    }

    console.error(response);

    this.dispatchEvent(
        new ShowToastEvent({
            title: 'Error',
            message:
                deploymentResult?.message ||
                response?.message ||
                'Deployment failed.',
            variant: 'error',
            mode: 'dismissable'
        })
    );
}

_handleDeploymentTransportFailure(message) {
    this.stopDeploymentPolling();
    void this._releaseActiveAdmissionReservation(
        this.activeDeploymentValidationId
    );
    this.activeDeploymentValidationId = null;
    this.deploymentStatusMessage = '';
    this._deploymentComparisonId = null;
    this._deploymentPlanId = null;
    this._deployedLifecycleMembers = null;
    this.isDeploying = false;

    this.dispatchEvent(
        new ShowToastEvent({
            title: 'Error',
            message: message || 'Deployment failed.',
            variant: 'error',
            mode: 'dismissable'
        })
    );
}

_captureRollbackContext(response, deployedMembers) {
    const history = response?.deploymentHistory || {};
    const persistence = response?.snapshotPersistence || {};

    this.rollbackDeploymentId =
        history.historyId || history.deploymentId || null;
    this.rollbackDeploymentDateTime =
        history.completedAt || history.startedAt || null;
    this.rollbackSnapshotPersisted = persistence.success === true;
    this.rollbackSnapshotId = this.rollbackSnapshotPersisted
        ? (persistence.snapshotId || history.snapshotId || null)
        : (history.snapshotId || null);
    this.stopRollbackPolling();
    this.rollbackOperationId = null;
    this.rollbackCompleted = false;
    this._resetRollbackOutcomeState();

    if (this.deploymentReviewItems?.length) {
        this.rollbackComponentLabels = this.deploymentReviewItems.map((item) => ({
            key: item.key,
            label: item.displayMetadataName || item.metadataName
        }));
        return;
    }

    this.rollbackComponentLabels = (deployedMembers || []).map((member, index) => ({
        key: `${member.metadataType || member.type || 'member'}-${
            member.metadataName || member.name || index
        }`,
        label: member.metadataName || member.name || ''
    }));
}

_resetRollbackOutcomeState() {
    this.rollbackPartialSuccess = false;
    this.rollbackManualRequired = false;
    this.rollbackManualItems = [];
    this.rollbackOutcomeKind = null;
}

_resetRollbackPresentationForNewExecutionCycle() {
    this.rollbackCompleted = false;
    this.rollbackCompletedAt = null;
    this.rollbackSummaryMessage = null;
    this._resetRollbackOutcomeState();
}

_parseRollbackResponse(raw) {
    return parseRollbackResponse(raw);
}

_applyRollbackOutcome(outcome) {
    if (!outcome || outcome.kind === 'inProgress') {
        return;
    }

    if (outcome.kind === 'success') {
        this._resetRollbackOutcomeState();
        this.rollbackCompleted = true;
        this.rollbackOutcomeKind = 'success';
        this.rollbackCompletedAt =
            outcome.completedAt || new Date().toISOString();
        this.rollbackSummaryMessage = outcome.message || null;
        this._dispatchRollbackResultToast(outcome);
        return;
    }

    this.rollbackCompleted = false;

    if (outcome.kind === 'partialSuccess') {
        this.rollbackPartialSuccess = true;
        this.rollbackManualRequired = true;
        this.rollbackManualItems = outcome.manualRollbackItems || [];
        this.rollbackOutcomeKind = 'partialSuccess';
        this._dispatchRollbackResultToast(outcome);
        return;
    }

    if (outcome.kind === 'manualRequired') {
        this.rollbackPartialSuccess = false;
        this.rollbackManualRequired = true;
        this.rollbackManualItems = outcome.manualRollbackItems || [];
        this.rollbackOutcomeKind = 'manualRequired';
        this._dispatchRollbackResultToast(outcome);
        return;
    }

    this._resetRollbackOutcomeState();
    this._dispatchRollbackResultToast(outcome);
}

_dispatchRollbackResultToast(outcome) {
    const code = outcome.code || '';
    const message = outcome.message || 'Rollback request completed.';

    if (outcome.kind === 'inProgress') {
        return;
    }

    if (outcome.kind === 'success') {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Rollback complete',
                message:
                    message ||
                    'Rollback completed successfully.',
                variant: 'success',
                mode: 'dismissable'
            })
        );
        return;
    }

    if (outcome.kind === 'partialSuccess') {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Rollback partially completed',
                message:
                    message ||
                    'Manual action is required for some items.',
                variant: 'warning',
                mode: 'sticky'
            })
        );
        return;
    }

    if (outcome.kind === 'manualRequired') {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Manual rollback required',
                message:
                    message ||
                    'No automatic rollback was performed.',
                variant: 'warning',
                mode: 'sticky'
            })
        );
        return;
    }

    if (
        outcome.kind === 'blocked' ||
        code === 'ROLLBACK_ALREADY_COMPLETED' ||
        code === 'ROLLBACK_ALREADY_IN_PROGRESS'
    ) {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Rollback blocked',
                message,
                variant: 'warning',
                mode: 'sticky'
            })
        );
        return;
    }

    this.dispatchEvent(
        new ShowToastEvent({
            title: 'Rollback failed',
            message,
            variant: 'error',
            mode: 'sticky'
        })
    );
}

handleRollback() {
    if (
        !this.showRollbackPanel ||
        this.isRollingBack ||
        this.rollbackCompleted ||
        this.rollbackOperationId
    ) {
        return;
    }

    const destinationOrg =
        this.selectedComparisonDetails?.Destination_Org__r;

    if (!destinationOrg) {
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Rollback failed',
                message: 'Destination org details not available.',
                variant: 'error',
                mode: 'dismissable'
            })
        );
        return;
    }

    this.isRollingBack = true;
    this._resetRollbackOutcomeState();

    startRollbackAsync({
        snapshotId: this.rollbackSnapshotId,
        historyId: this.rollbackDeploymentId,
        refreshToken: destinationOrg.Refresh_Token__c,
        instanceUrl: destinationOrg.Instance_URL__c,
        orgId: destinationOrg.Org_ID__c
    })
    .then((raw) => {
        let parsed = raw;
        if (typeof raw === 'string') {
            try {
                parsed = JSON.parse(raw);
            } catch (error) {
                parsed = null;
            }
        }

        const operationId =
            parsed &&
            typeof parsed === 'object' &&
            typeof parsed.operationId === 'string'
                ? parsed.operationId.trim()
                : '';

        if (!operationId) {
            this.stopRollbackPolling();
            this.rollbackOperationId = null;
            this.isRollingBack = false;
            this._applyRollbackOutcome(this._parseRollbackResponse(raw));
            return;
        }

        this.rollbackOperationId = operationId;
        this.isRollingBack = true;
        this.startRollbackPolling();
    })
    .catch((error) => {
        console.error(error);

        this.stopRollbackPolling();
        this.rollbackOperationId = null;
        this.isRollingBack = false;
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Rollback failed',
                message:
                    error?.body?.message ||
                    error?.message ||
                    'Unable to execute rollback.',
                variant: 'error',
                mode: 'sticky'
            })
        );
    });
}

startRollbackPolling() {
    this.stopRollbackPolling();

    const operationId = this.rollbackOperationId;
    if (!operationId) {
        return;
    }

    this.checkRollbackStatus(operationId);
    this.rollbackPollingInterval = setInterval(() => {
        this.checkRollbackStatus(operationId);
    }, 5000);
}

stopRollbackPolling() {
    if (this.rollbackPollingInterval) {
        clearInterval(this.rollbackPollingInterval);
        this.rollbackPollingInterval = null;
    }
}

checkRollbackStatus(operationId) {
    if (!operationId || operationId !== this.rollbackOperationId) {
        return;
    }

    getRollbackStatus({ operationId })
    .then((raw) => {
        if (operationId !== this.rollbackOperationId) {
            return;
        }

        let responsePayload = raw;
        if (typeof raw === 'string') {
            try {
                responsePayload = JSON.parse(raw);
            } catch (error) {
                responsePayload = null;
            }
        }

        const responseOperationId =
            responsePayload &&
            typeof responsePayload === 'object' &&
            typeof responsePayload.operationId === 'string'
                ? responsePayload.operationId.trim()
                : '';

        if (responseOperationId && responseOperationId !== operationId) {
            return;
        }

        const outcome = this._parseRollbackResponse(raw);
        if (outcome.kind === 'inProgress') {
            this.isRollingBack = true;
            return;
        }

        this.stopRollbackPolling();
        this.isRollingBack = false;
        this._applyRollbackOutcome(outcome);
    })
    .catch((error) => {
        if (operationId !== this.rollbackOperationId) {
            return;
        }

        console.error(error);
        this.stopRollbackPolling();
        this.isRollingBack = false;
        this.dispatchEvent(
            new ShowToastEvent({
                title: 'Rollback failed',
                message:
                    error?.body?.message ||
                    error?.message ||
                    'Unable to retrieve rollback status.',
                variant: 'error',
                mode: 'sticky'
            })
        );
    });
}

_extractMetadataName(file) {

    const fileName = file.File_Name__c || '';
    const filePath = file.File_Path__c || '';
    const metadataType = file.Metadata_Type__c || file.metadataType || '';

    if (metadataType === 'Layout' || fileName.endsWith('.layout-meta.xml')) {
        return getLayoutBaseName(file);
    }

    if (metadataType === 'Flow') {
        const legacyName = extractMetadataNameFromComparisonFile(file);
        return resolveFlowDeploymentMetadataName(file, legacyName);
    }

    const resolvedName = extractMetadataNameFromComparisonFile(file);
    if (resolvedName) {
        return resolvedName;
    }

    if (filePath.includes('/')) {
        const parts = filePath.split('/');
        const base = parts[parts.length - 1];
        return base.split('.')[0];
    }

    return fileName.split('.')[0] || fileName;

}

_buildDeploymentPackage(deploymentMode, packageOptions = {}) {

    const selectedMetadata =
        this._buildDeploymentPackageSelectedMetadata();
    const explicitPrimaryCandidates =
        this._getExplicitUserSelectedMetadataForProfileMode();
    const includeProfileOnlyMinimalPackage =
        packageOptions.includeProfileOnlyMinimalPackage !== false;

    const deploymentPackage = {
        repoUrl: GITHUB_REPO_URL,
        sourceBranch: this.sourceBranch,
        destinationBranch: this.destinationBranch,
        selectedMetadata,
        requiredDependencies:
            this._buildDeploymentPackageRequiredDependencies(),
        selectedTestClasses:
            this._buildDeploymentPackageSelectedTestClasses(),
        // Phase 4.4A transport only — not used by package/deploy logic yet.
        deploymentSelections:
            this._buildDeploymentSelectionsTransport()
    };

    if (deploymentMode) {
        deploymentPackage.deploymentMode = deploymentMode;
    }

    const includeShapeFormulaOptIn = deploymentMode !== 'DEPLOY';

    if (this.apexMergeManifest) {
        deploymentPackage.apexMergeManifest = {
            ...this.apexMergeManifest,
            mergeSessionId: this.mergeSessionId,
            comparisonId: this.selectedComparison,
            deploymentPlanId: this.currentDeploymentPlanId,
            mergeBindingVersion: this.mergeBindingVersion,
            sourceBranch: this.sourceBranch,
            destinationBranch: this.destinationBranch
        };
    }

    const withValidationOptions = applyValidationRequestOptions(
        deploymentPackage,
        {
            autoExcludeShapeFormulaConflicts: includeShapeFormulaOptIn
                ? this.autoExcludeShapeFormulaConflicts === true
                : false
        }
    );

    const profileRequest = resolveProfileOnlyMinimalPackageForRequest({
        userEnabled: this.profileOnlyMinimalPackage,
        explicitPrimaryCandidates,
        includeProfileOnlyMinimalPackage
    });

    const withProfile = applyProfileOnlyMinimalPackageOptions(withValidationOptions, {
        profileOnlyMinimalPackage: profileRequest.requested,
        eligible: profileRequest.eligible,
        explicitPrimarySelectedMetadata: profileRequest.explicitPrimary
    });

    const bindingState = this._getLwcBindingEvaluationState();
    const withSourceTransport = applyDeploymentPackageSourceTransport(
        withProfile,
        bindingState,
        { deploymentMode }
    );
    if (
        isRestoredSourceDeploymentEligible(bindingState) ||
        isOrdinaryCommitPinDeploymentEligible(bindingState)
    ) {
        return withSourceTransport;
    }
    const withLwcBinding = applyLwcFieldsToDeploymentPackage(
        withSourceTransport,
        bindingState,
        { deploymentMode }
    );

    return applyPreparedSourceHandoff(withLwcBinding, bindingState);

}

handleApexMergePublicationReady(event) {
    const detail = event?.detail || {};
    if (detail.preparedSourceCommitSha) {
        this.deploymentPlanPreparedSourceSha = detail.preparedSourceCommitSha;
    }
    this._clearRestoredSourceAdmissionContext();
    this.apexPublicationReverted = false;
    this._invalidatePostMergeDownstream();
}

handleApexMergePublicationInvalidated(event) {
    const detail = event?.detail || {};
    if (
        detail.comparisonId &&
        detail.comparisonId !== this.selectedComparison
    ) {
        return;
    }
    if (
        detail.deploymentPlanId &&
        detail.deploymentPlanId !== this.currentDeploymentPlanId
    ) {
        return;
    }

    const confirmedRevert =
        detail.revertState === 'REVERTED' ||
        detail.reason === 'revert_confirmed' ||
        detail.sessionReverted === true;

    this.deploymentPlanPreparedSourceSha = null;
    this.mergeBindingVersion += 1;
    this.validationBindingVersion = null;
    this._clearLwcValidationBinding();

    if (confirmedRevert) {
        this._pendingApexRestoredSourceRevertEvidence = {
            observedRemoteHeadSha: detail.observedRemoteHeadSha,
            freshRemoteVerification: detail.freshRemoteVerification === true,
            idempotent: detail.idempotent === true,
            salesforcePersistenceConfirmed: false
        };
        this.apexPublicationReverted = true;
        this.apexDeploymentReadinessSuspended = true;
        this.apexMergeManifest = buildSupersededApexManifestPatch(
            detail.apexMergeManifest || this.apexMergeManifest,
            {
                mergeSessionId: this.mergeSessionId,
                revertTerminal: true
            }
        );
    }

    const lwcWasComplete =
        this.lwcMergePhaseStatus === 'COMPLETE' &&
        Boolean(this.lwcLiveCompletion);

    if (lwcWasComplete && !this.lwcLiveCompletion?.restoredSourceLwcReverted) {
        this.lwcMergeBindingVersion += 1;
        this.lwcDeploymentReadinessSuspended = true;
        this.lwcLiveCompletion = {
            ...this.lwcLiveCompletion,
            deploymentEvidenceSuperseded: true,
            historicalPublicationOnly: true,
            deployable: false,
            apexCascadeSupersededOnly: true,
            preparedSourceCommitSha: null
        };
    }

    this._invalidatePostMergeDownstream();

    if (confirmedRevert && this.currentDeploymentPlanId && this.apexMergeManifest) {
        const historicalMergeSessionId = resolveHistoricalApexMergeSessionId(
            this.apexMergeManifest,
            this.mergeSessionId
        );
        const manifestJson = JSON.stringify({
            ...this.apexMergeManifest,
            mergeSessionId: historicalMergeSessionId,
            comparisonId: this.selectedComparison,
            deploymentPlanId: this.currentDeploymentPlanId,
            mergeBindingVersion: this.mergeBindingVersion,
            deploymentEvidenceSuperseded: true,
            preparedSourceCommitSha: null
        });
        const persistenceKey = buildApexRevertManifestPersistenceKey({
            deploymentPlanId: this.currentDeploymentPlanId,
            comparisonId: this.selectedComparison,
            mergeBindingVersion: this.mergeBindingVersion,
            historicalMergeSessionId
        });
        this._apexRevertManifestPersistenceKey = persistenceKey;
        this.apexRevertManifestPersistencePending = true;
        saveLatestApexMergeManifest({
            deploymentPlanId: this.currentDeploymentPlanId,
            manifestJson
        })
            .then(() => {
                this._settleApexRevertManifestPersistence(persistenceKey, {
                    success: true
                });
            })
            .catch((error) => {
                console.error('Apex merge manifest save after revert failed', error);
                this._settleApexRevertManifestPersistence(persistenceKey, {
                    success: false
                });
            });
    }
}

_settleApexRevertManifestPersistence(persistenceKey, outcome) {
    if (this._apexRevertManifestPersistenceKey !== persistenceKey) {
        return;
    }
    this.apexRevertManifestPersistencePending = false;
    this._apexRevertManifestPersistenceKey = null;
    this.apexManifestPersistenceUncertain = outcome?.success !== true;
    if (outcome?.success !== true) {
        this._clearRestoredSourceAdmissionContext();
        return;
    }
    const evidence = {
        ...(this._pendingApexRestoredSourceRevertEvidence || {}),
        salesforcePersistenceConfirmed: true
    };
    if (this._tryApplyRestoredSourceAdmissionFromRevert(evidence)) {
        this.apexDeploymentReadinessSuspended = false;
        if (this.lwcLiveCompletion?.apexCascadeSupersededOnly === true) {
            this.lwcDeploymentReadinessSuspended = false;
        }
    }
}

_syncProfileOnlyMinimalPackageCheckboxFromSelection() {
    if (
        !shouldResetProfileOnlyMinimalPackageEnabled(
            this.profileOnlyMinimalPackage,
            this._getExplicitUserSelectedMetadataForProfileMode()
        )
    ) {
        return;
    }

    this.profileOnlyMinimalPackage = false;
    this._clearBoundDeployBinding();
}

_getCurrentBoundDeployBindingContext() {
    const destinationOrg =
        this.selectedComparisonDetails?.Destination_Org__r;

    return buildBoundDeployBindingContext({
        comparisonId: this.selectedComparison,
        destinationOrgId: destinationOrg?.Org_ID__c || null,
        profileOnlyMinimalPackage: this.profileOnlyMinimalPackage,
        explicitPrimarySelectedMetadata:
            this._getExplicitUserSelectedMetadataForProfileMode()
    });
}

_hasValidBoundDeployBinding() {
    if (
        !this.boundDeployValidationId ||
        typeof this.boundDeployValidationId !== 'string' ||
        !this.boundDeployValidationId.startsWith('validation_')
    ) {
        return false;
    }

    return bindingContextMatches(
        this.boundDeployBindingContext,
        this._getCurrentBoundDeployBindingContext()
    );
}

_clearBoundDeployBinding() {
    this.boundDeployValidationId = null;
    this.boundDeployBindingContext = null;
    this.boundDeployLegacyBlocked = false;
}

_updateBoundDeployBindingAfterSuccessfulValidation(
    completedValidationId,
    response
) {
    if (
        !canRetainBoundDeployBinding({
            profileOnlyMinimalPackage: this.profileOnlyMinimalPackage,
            checkOnlySuccess:
                response?.checkOnlyDeployment?.success === true,
            boundDeployArtifact: response?.boundDeployArtifact,
            asyncValidationId: completedValidationId,
            validationExecutionPath: response?.validationExecutionPath,
            profileOnlyMinimalPackageBlocked:
                response?.profileOnlyMinimalPackageBlocked === true
        })
    ) {
        this._clearBoundDeployBinding();
        return;
    }

    this.boundDeployValidationId = completedValidationId;
    this.boundDeployBindingContext = {
        ...this._getCurrentBoundDeployBindingContext()
    };
    this.boundDeployLegacyBlocked = false;
}

_handleBoundDeployInterpreted(interpretation, deploymentContext, parsed) {
    const resetDeployFlags = () => {
        this.isDeploying = false;
        this._deploymentComparisonId = null;
        this._deploymentPlanId = null;
        this._deployedLifecycleMembers = null;
        this.deploymentStatusMessage = '';
    };

    if (
        interpretation?.processAsDeploymentCompletion === true &&
        parsed
    ) {
        this.deploymentStatusMessage = '';
        this._clearBoundDeployBinding();
        this._processDeploymentCompletionResponse(
            parsed,
            deploymentContext
        );
        return;
    }

    resetDeployFlags();

    if (interpretation?.kind === 'BLOCKED_CONSUMED') {
        this._clearBoundDeployBinding();
    } else if (
        interpretation?.allowLegacyFallback === false &&
        (interpretation.kind === 'BLOCKED_IN_PROGRESS' ||
            interpretation.kind === 'BLOCKED_UNCERTAIN' ||
            interpretation.kind === 'TRANSPORT_UNCERTAIN')
    ) {
        this.boundDeployLegacyBlocked = true;
    }

    const variant =
        interpretation?.kind === 'BLOCKED_IN_PROGRESS'
            ? 'warning'
            : 'error';

    this.dispatchEvent(
        new ShowToastEvent({
            title: interpretation?.title || 'Bound deployment',
            message:
                interpretation?.message ||
                'Bound deployment could not complete.',
            variant,
            mode: 'sticky'
        })
    );
}

_executeBoundDeploy(destinationOrg, deploymentContext) {
    this.isDeploying = true;
    this._deploymentComparisonId =
        deploymentContext.deploymentComparisonId;
    this._deploymentPlanId = deploymentContext.deploymentPlanId;
    this._deployedLifecycleMembers =
        deploymentContext.deployedLifecycleMembers;
    this.deploymentStatusMessage = 'Bound deployment running…';

    const boundAdmissionArgs = this._buildCommittedAdmissionArgsIfRequired(
        'DEPLOYMENT_EXECUTE',
        destinationOrg,
        null,
        {
            comparisonId: deploymentContext.deploymentComparisonId,
            deploymentPlanId: deploymentContext.deploymentPlanId,
            boundValidationId: this.boundDeployValidationId
        }
    );

    const boundDeployPromise =
        boundAdmissionArgs != null
            ? this._prepareAndDispatchValidationAdmission(
                  (args) =>
                      dispatchBoundDeployWithCommittedAdmission({
                          comparisonId: args.comparisonId,
                          deploymentPlanId: args.deploymentPlanId,
                          reservationId: args.reservationId,
                          reservationVersion: args.reservationVersion,
                          boundValidationId: args.boundValidationId,
                          refreshToken: args.refreshToken,
                          instanceUrl: args.instanceUrl,
                          orgId: args.orgId
                      }),
                  {
                      ...boundAdmissionArgs,
                      operationChannel: 'DEPLOYMENT_EXECUTE'
                  }
              )
            : deployBoundValidation({
                  boundValidationId: this.boundDeployValidationId,
                  refreshToken: destinationOrg.Refresh_Token__c,
                  instanceUrl: destinationOrg.Instance_URL__c,
                  orgId: destinationOrg.Org_ID__c
              });

    boundDeployPromise
        .then((result) => {
            if (
                this.selectedComparison !==
                deploymentContext.deploymentComparisonId
            ) {
                this.isDeploying = false;
                this._deploymentComparisonId = null;
                this._deploymentPlanId = null;
                this._deployedLifecycleMembers = null;
                this.deploymentStatusMessage = '';
                return;
            }

            let parsed = null;
            try {
                parsed = JSON.parse(result);
            } catch (parseError) {
                console.error(parseError);
                this._handleBoundDeployInterpreted(
                    interpretBoundDeployResponse({
                        transportError: true
                    }),
                    deploymentContext,
                    null
                );
                return;
            }

            const interpretation = interpretBoundDeployResponse({
                parsed,
                httpStatusCode: parsed?.statusCode
            });

            this._handleBoundDeployInterpreted(
                interpretation,
                deploymentContext,
                parsed
            );
        })
        .catch((error) => {
            console.error(error);

            if (
                this.selectedComparison !==
                deploymentContext.deploymentComparisonId
            ) {
                return;
            }

            this._handleBoundDeployInterpreted(
                interpretBoundDeployResponse({
                    transportError: true
                }),
                deploymentContext,
                null
            );
        });
}

/**
 * Explicit user intent from Stage 3 comparison selection (not dependency review rows).
 */
_getExplicitUserSelectedMetadataForProfileMode() {
    return (this.savedComparisonResults || [])
        .filter((file) => file.Selected_For_Deployment__c === true)
        .map((file) => {
            const legacyName = this._extractMetadataName(file);
            return {
                metadataType: file.Metadata_Type__c,
                metadataName: resolveFlowDeploymentMetadataName(
                    file,
                    legacyName
                )
            };
        })
        .filter((item) => item.metadataType && item.metadataName);
}

/**
 * Convert local planner state into the backend transport model.
 * Does not alter selectedMetadata or requiredDependencies.
 */
_buildDeploymentSelectionsTransport() {
    const rows = this._buildDeploymentPlannerRowDefinitions(
        this.deploymentValidationData
    );

    if (!rows.length) {
        return [];
    }

    return rows
        .map((row) => {
            const metadataType = row.metadataType;
            const metadataName = row.metadataName;
            const choice =
                this.deploymentPlannerSelections[row.key] || 'Deploy';

            if (
                !metadataType ||
                metadataType === '—' ||
                !metadataName
            ) {
                return null;
            }

            return {
                metadataType,
                metadataName,
                choice
            };
        })
        .filter((item) => item !== null);

}

_buildDeploymentPackageSelectedMetadata() {

    return this.savedComparisonResults
        .filter(
            file => file.Selected_For_Deployment__c === true
        )
        .map(file => {
            const legacyName = this._extractMetadataName(file);
            const baseEntry = {
                metadataType: file.Metadata_Type__c,
                metadataName: resolveFlowDeploymentMetadataName(
                    file,
                    legacyName
                ),
                filePath: file.File_Path__c,
                name: resolveFlowDeploymentMetadataName(
                    file,
                    file.File_Name__c
                ),
                type: file.Metadata_Type__c,
                path: file.File_Path__c
            };

            return buildFlowSelectionTransport(file, baseEntry);
        });

}

_buildDeploymentPackageRequiredDependencies() {

    return this.deploymentReviewItems.flatMap(item =>
        item.requiredDependencies.map(dep => ({
            name: dep.name,
            type: dep.type,
            required: true,
            selected: true,
            editable: false
        }))
    );

}

_buildDeploymentPackageSelectedTestClasses() {

    return Object.values(this.selectedTestClasses).flat();

}

/**
 * Phase 10F — Build AI Advisor request from existing deployment review /
 * planner state. Does not reconstruct planner decisions; only forwards
 * objects already present in the UI (or selection transport).
 */
_buildAiAdvisorRequestPayload() {
    const validation = this.deploymentValidationData || {};
    const generatedPackage =
        validation.generatedDeploymentPackage || null;
    const packageSummary = generatedPackage?.summary || null;

    const existingDecisions = Array.isArray(validation.plannerDecisions)
        ? validation.plannerDecisions
        : null;

    const plannerDecisions = existingDecisions ||
        this._buildDeploymentSelectionsTransport().map((selection) => ({
            metadataType: selection.metadataType,
            metadataName: selection.metadataName,
            choice:
                String(selection.choice || 'Deploy').toUpperCase() === 'SKIP'
                    ? 'SKIP'
                    : 'DEPLOY'
        }));

    const plannerCompatibility =
        validation.plannerCompatibilityReport ||
        validation.plannerCompatibility ||
        null;

    const readiness = validation.deploymentReadiness || {};
    const deploymentSummary = {
        overallStatus: readiness.overallStatus || null,
        canDeploy: readiness.canDeploy === true,
        blockingIssueCount: Array.isArray(readiness.blockingIssues)
            ? readiness.blockingIssues.length
            : 0,
        warningCount: Array.isArray(readiness.warnings)
            ? readiness.warnings.length
            : 0
    };

    return {
        plannerDecisions,
        plannerCompatibility,
        generatedDeploymentPackage: generatedPackage,
        packageSummary,
        deploymentSummary,
        request: {
            validationId:
                this.historyRecordId ||
                this.currentDeploymentPlanId ||
                null,
            mode: 'validate'
        },
        options: {
            generatedAt: new Date().toISOString()
        }
    };
}

_requestAiAdvisor() {
    this.isLoadingAiAdvisor = true;
    this.aiAdvisorUnavailableMessage = null;
    this.aiAdvisorData = null;
    this.aiAdvisorDisplay = null;

    const payload = this._buildAiAdvisorRequestPayload();

    getAiAdvisor({
        requestJson: JSON.stringify(payload)
    })
        .then((result) => {
            let response;

            try {
                response = JSON.parse(result);
            } catch (parseError) {
                console.error(parseError);
                this._setAiAdvisorUnavailable();
                return;
            }

            this.aiAdvisorData = response;
            this._applyAiAdvisorResponse(response);
        })
        .catch((error) => {
            console.error(error);
            this._setAiAdvisorUnavailable();
        });
}

_clearAiAdvisor() {
    this.isLoadingAiAdvisor = false;
    this.aiAdvisorData = null;
    this.aiAdvisorDisplay = null;
    this.aiAdvisorUnavailableMessage = null;
}

_setAiAdvisorUnavailable() {
    this.isLoadingAiAdvisor = false;
    this.aiAdvisorData = null;
    this.aiAdvisorDisplay = null;
    this.aiAdvisorUnavailableMessage = 'AI Advisor unavailable.';
}

_applyAiAdvisorResponse(response) {
    this.isLoadingAiAdvisor = false;

    if (!response || typeof response !== 'object') {
        this._setAiAdvisorUnavailable();
        return;
    }

    const status = String(response.advisorStatus || '').toUpperCase();
    const unavailableStatuses = new Set([
        'UNAVAILABLE',
        'AUTH_FAILURE',
        'RATE_LIMITED',
        'TIMEOUT',
        'INVALID_RESPONSE'
    ]);

    if (!status || unavailableStatuses.has(status)) {
        this.aiAdvisorUnavailableMessage = 'AI Advisor unavailable.';
        this.aiAdvisorDisplay = this._buildAiAdvisorDisplay(response, status);
        return;
    }

    this.aiAdvisorUnavailableMessage = null;
    this.aiAdvisorDisplay = this._buildAiAdvisorDisplay(response, status);
}

_buildAiAdvisorDisplay(response, status) {
    const semantic = response?.semanticResponse || null;
    const showSemanticContent =
        (status === 'OK' || status === 'PARTIAL') &&
        semantic != null;

    const groundingScore =
        typeof response?.groundingScore === 'number'
            ? response.groundingScore
            : null;

    const validationWarnings = (
        Array.isArray(response?.validationWarnings)
            ? response.validationWarnings
            : []
    ).map((warning, index) => ({
        id: `ai-warn-${index}`,
        text: String(warning)
    }));

    const riskItems = (
        Array.isArray(semantic?.riskSummary) ? semantic.riskSummary : []
    ).map((item, index) => ({
        id: `ai-risk-${index}`,
        text: String(item)
    }));

    const recommendations = (
        Array.isArray(semantic?.recommendations)
            ? semantic.recommendations
            : []
    ).map((item, index) => ({
        id: `ai-rec-${index}`,
        text: String(item)
    }));

    let diagnosticsJson = '';

    try {
        diagnosticsJson = response?.diagnostics
            ? JSON.stringify(response.diagnostics, null, 2)
            : '';
    } catch (_error) {
        diagnosticsJson = '';
    }

    return {
        advisorStatus: status || '—',
        groundingScore:
            groundingScore == null ? '—' : String(groundingScore),
        statusBadgeClass: this._getAiAdvisorStatusBadgeClass(status),
        groundingBadgeClass: this._getAiAdvisorGroundingBadgeClass(
            groundingScore
        ),
        showSemanticContent,
        executiveSummary: semantic?.executiveSummary || '',
        developerSummary: semantic?.developerSummary || '',
        riskItems,
        recommendations,
        validationWarnings,
        statusMessage: this._getAiAdvisorStatusMessage(status),
        diagnosticsJson
    };
}

_getAiAdvisorStatusBadgeClass(status) {
    switch (status) {
        case 'OK':
            return 'slds-badge slds-theme_success';
        case 'PARTIAL':
            return 'slds-badge slds-theme_warning';
        case 'DISABLED':
            return 'slds-badge ai-advisor-badge_neutral';
        case 'AUTH_FAILURE':
        case 'RATE_LIMITED':
        case 'TIMEOUT':
        case 'UNAVAILABLE':
        case 'INVALID_RESPONSE':
            return 'slds-badge slds-theme_error';
        default:
            return 'slds-badge ai-advisor-badge_neutral';
    }
}

_getAiAdvisorGroundingBadgeClass(score) {
    if (typeof score !== 'number') {
        return 'slds-badge ai-advisor-badge_neutral';
    }

    if (score >= 80) {
        return 'slds-badge slds-theme_success';
    }

    if (score >= 50) {
        return 'slds-badge slds-theme_warning';
    }

    return 'slds-badge slds-theme_error';
}

_getAiAdvisorStatusMessage(status) {
    switch (status) {
        case 'DISABLED':
            return 'AI Advisor is disabled for this environment.';
        case 'PARTIAL':
            return 'AI advisory is partial — some sections were filtered during grounding.';
        case 'OK':
            return 'AI advisory grounded successfully. This is advisory only and does not override the planner.';
        case 'AUTH_FAILURE':
            return 'AI Advisor authentication failed.';
        case 'RATE_LIMITED':
            return 'AI Advisor rate limit reached.';
        case 'TIMEOUT':
            return 'AI Advisor request timed out.';
        case 'INVALID_RESPONSE':
            return 'AI Advisor returned an invalid response.';
        case 'UNAVAILABLE':
            return 'AI Advisor unavailable.';
        default:
            return 'AI Advisor status unknown.';
    }
}

_buildSourceValidationDisplayItems(data) {

    const sourceValidation = data?.sourceValidation || {};
    const coverageValidation = data?.coverageValidation || {};
    const testResults = sourceValidation.results || [];
    const coverageResults = coverageValidation.results || [];

    return this.deploymentReviewItems.map(item => {

        const testClassesForItem =
            this.selectedTestClasses[item.key] || [];

        const testExecutionRows = testClassesForItem.map(testClass => {

            const result = testResults.find(
                row => row.testClass === testClass
            ) || {};

            const status = result.status || '—';

            return {
                id: `${item.key}-${testClass}`,
                testClass,
                status,
                statusBadgeClass:
                    this._getPassFailBadgeClass(status),
                methodsRun: result.methodsRun ?? '—',
                methodsPassed: result.methodsPassed ?? '—',
                methodsFailed: result.methodsFailed ?? '—',
                failedMethods:
                    (result.failedMethods || []).join(', ') || '—'
            };

        });

        const apexClassName =
            item.metadataName?.endsWith('.cls')
                ? item.metadataName.replace('.cls', '')
                : item.metadataName;

        const coverageResult = coverageResults.find(
            row => row.apexClass === apexClassName
        );

        let coverage = null;

        if (coverageResult) {

            const coverageStatus =
                coverageResult.passed ? 'PASS' : 'FAIL';

            coverage = {
                apexClass: coverageResult.apexClass,
                coverage: coverageResult.coverage,
                minimumRequired: coverageResult.minimumRequired,
                difference: coverageResult.difference,
                status: coverageStatus,
                statusBadgeClass:
                    this._getPassFailBadgeClass(coverageStatus)
            };

        }

        const testsPass =
            testExecutionRows.length === 0 ||
            testExecutionRows.every(
                row => row.status === 'PASS'
            );

        const coveragePass =
            !coverage || coverage.status === 'PASS';

        const overallStatus =
            testsPass && coveragePass ? 'PASS' : 'FAIL';

        return {
            key: item.key,
            accordionLabel:
                `${this._getDisplayMetadataName(
                    item.metadataName,
                    item.metadataType
                )} — ${overallStatus}`,
            metadataName: item.metadataName,
            displayMetadataName: this._getDisplayMetadataName(
                item.metadataName,
                item.metadataType
            ),
            overallStatus,
            overallStatusBadgeClass:
                this._getPassFailBadgeClass(overallStatus),
            testExecutionRows,
            hasTestExecution: testExecutionRows.length > 0,
            coverage,
            hasCoverage: !!coverage,
            coverageTableData: coverage ? [coverage] : []
        };

    });

}

_buildDeploymentValidationDisplay(data) {

    const deploymentValidation =
        data?.deploymentValidation || {};

    const metadataValidation =
        data?.metadataValidation || {};

    const dependencyValidation =
        data?.dependencyValidation || {};

    const deploymentReadiness =
        data?.deploymentReadiness || {};

    const connectivityStatus =
        deploymentValidation.status ||
        (deploymentValidation.destinationConnected ? 'PASS' : 'BLOCKED');

    const metadataRows = (metadataValidation.results || []).map(
        (row, index) => {

            const isPass = row.status === 'PASS';
            const isMissing = !row.existsInSource;
            const isInvalid =
                row.existsInSource && !isPass;

            return {
                id: `metadata-${index}`,
                metadataName:
                    row.metadataName || row.metadataType || '—',
                displayMetadataName: this._getDisplayMetadataName(
                    row.metadataName || row.metadataType || '—',
                    row.metadataType
                ),
                readyLabel: isPass ? 'Yes' : 'No',
                missingLabel: isMissing ? 'Yes' : 'No',
                invalidLabel: isInvalid ? 'Yes' : 'No'
            };

        }
    );

    const dependencyRows = (dependencyValidation.results || []).map(
        (row, index) => {
            const existsDisplay =
                this._resolveDependencyExistsDisplay(row);

            return {
                id: `dependency-${index}`,
                name: row.name,
                existsLabel: existsDisplay.existsLabel,
                existsBadgeClass: existsDisplay.existsBadgeClass,
                includedLabel:
                    row.includedInDeploymentPackage ? 'Yes' : 'No',
                status: row.status || '—'
            };
        }
    );

    const readinessStatus =
        deploymentReadiness.overallStatus || 'BLOCKED';

    return {
        destinationConnectivity: {
            status: connectivityStatus,
            statusBadgeClass:
                this._getConnectivityBadgeClass(connectivityStatus),
            message:
                deploymentValidation.message ||
                'Destination connectivity check'
        },
        metadataValidation: {
            overallStatus:
                metadataValidation.overallStatus || '—',
            statusBadgeClass: this._getPassFailBadgeClass(
                metadataValidation.overallStatus
            ),
            rows: metadataRows,
            hasRows: metadataRows.length > 0
        },
        dependencyValidation: {
            overallStatus:
                dependencyValidation.overallStatus || '—',
            statusBadgeClass: this._getPassFailBadgeClass(
                dependencyValidation.overallStatus === 'PASS'
                    ? 'PASS'
                    : 'FAIL'
            ),
            rows: dependencyRows,
            hasRows: dependencyRows.length > 0
        },
        deploymentReadiness: {
            overallStatus: readinessStatus,
            statusBadgeClass:
                this._getReadinessBadgeClass(readinessStatus),
            canDeploy: deploymentReadiness.canDeploy === true,
            readyForDeployment:
                deploymentReadiness.readyForDeployment === true,
            blockingIssuesList:
                deploymentReadiness.blockingIssues || [],
            warnings: deploymentReadiness.warnings || [],
            hasBlockingIssues:
                (deploymentReadiness.blockingIssues || []).length > 0,
            hasWarnings:
                (deploymentReadiness.warnings || []).length > 0
        }
    };

}

/**
 * Phase 17.6.1 — store raw backend intelligence reports (presentation only).
 */
_applyDeploymentIntelligenceReports(data) {
    if (!data || typeof data !== 'object') {
        this._clearDeploymentIntelligenceReports();
        return;
    }

    // Fresh validation clears prior on-demand AI results (stub is not live AI).
    this.deploymentOnDemandAiResolution = null;
    this.deploymentOnDemandAiDisplay = null;
    this.onDemandAiErrorMessage = null;
    this.isResolvingWithAi = false;

    this.deploymentEnterpriseReport =
        data.enterpriseDeploymentReport || null;
    this.deploymentFailureClassification =
        data.failureClassification || null;
    this.deploymentResolutionReport =
        data.resolutionReport || null;
    this.deploymentAutoFixReport =
        data.autoFixReport || null;
    this.deploymentAutoValidationReport =
        data.autoValidationReport || null;
    this.deploymentAiResolutionReport =
        data.aiResolutionReport || null;
    this.deploymentSafeSkipReport =
        data.safeSkipReport ||
        data.enterpriseDeploymentReport?.safeSkips ||
        null;

    this.deploymentIntelligenceDisplay =
        this._buildDeploymentIntelligenceDisplay(data);
}

_clearDeploymentIntelligenceReports() {
    this.deploymentEnterpriseReport = null;
    this.deploymentFailureClassification = null;
    this.deploymentResolutionReport = null;
    this.deploymentAutoFixReport = null;
    this.deploymentAutoValidationReport = null;
    this.deploymentAiResolutionReport = null;
    this.deploymentSafeSkipReport = null;
    this.deploymentOnDemandAiResolution = null;
    this.deploymentOnDemandAiDisplay = null;
    this.onDemandAiErrorMessage = null;
    this.isResolvingWithAi = false;
    this.deploymentIntelligenceDisplay = null;
}

/**
 * Phase 17.6.1 — presentation rows from backend reports. No decision logic.
 */
_buildDeploymentIntelligenceDisplay(data) {
    if (!data || typeof data !== 'object') {
        return null;
    }

    const enterprise = data.enterpriseDeploymentReport || null;
    const failureClassification = data.failureClassification || null;
    const autoFixReport = data.autoFixReport || null;
    const autoValidationReport = data.autoValidationReport || null;
    const aiResolutionReport = data.aiResolutionReport || null;

    const hasEnterprise = !!enterprise;
    const summary = enterprise?.summary || {};
    const statistics = enterprise?.statistics || {};

    const summaryMetrics = this._buildPresentMetrics([
        { key: 'validationAttempts', label: 'Validation Attempts', value: summary.validationAttempts },
        { key: 'totalMetadata', label: 'Total Metadata', value: summary.totalMetadata },
        { key: 'successfulMetadata', label: 'Successful Metadata', value: summary.successfulMetadata },
        { key: 'failedMetadata', label: 'Failed Metadata', value: summary.failedMetadata },
        { key: 'autoFixesApplied', label: 'Auto Fixes Applied', value: summary.autoFixesApplied },
        { key: 'dependencyFailures', label: 'Dependency Failures', value: statistics.dependencyFailures },
        { key: 'compatibilityFailures', label: 'Compatibility Failures', value: statistics.compatibilityFailures },
        { key: 'manualActions', label: 'Manual Actions', value: statistics.manualActions },
        { key: 'autoResolved', label: 'Auto Resolved', value: statistics.autoResolved },
        { key: 'warnings', label: 'Warnings', value: statistics.warnings }
    ]);

    const safeSkipPresentation = this._buildSafeSkipPresentation(data);
    // Surface SAFE_SKIP summary counts in the shared Enterprise KPI strip when backend provides them.
    const combinedSummaryMetrics = summaryMetrics.concat(
        safeSkipPresentation.summaryMetrics
    );

    const overallStatus = enterprise?.overallStatus || null;
    const overallStatusBadgeClass = overallStatus
        ? this._getIntelligenceStatusBadgeClass(overallStatus)
        : 'slds-badge';

    const failureSource = Array.isArray(enterprise?.failures) && enterprise.failures.length
        ? enterprise.failures
        : Array.isArray(failureClassification?.failures)
          ? failureClassification.failures
          : [];

    const failureRows = failureSource.map((item, index) => ({
        id: `intel-failure-${index}`,
        metadataType: item.metadataType || '—',
        metadataName: item.metadataName || '—',
        category: item.category || item.severity || '—',
        reason: item.reason || item.message || '—'
    }));

    const nextActionSource = Array.isArray(enterprise?.nextActions)
        ? enterprise.nextActions
        : [];

    const nextActionRows = nextActionSource.map((item, index) => {
        const completed = item.completed === true;
        const type = String(item.type || '').toUpperCase();
        let statusLabel = completed
            ? 'Completed automatically'
            : 'User action required';
        let statusBadgeClass = completed
            ? 'slds-badge slds-theme_success'
            : 'slds-badge slds-theme_warning';

        // Presentation labels for backend nextActions SAFE_SKIP types only.
        if (type === 'SAFE_SKIP_APPLIED') {
            statusLabel = 'Completed automatically';
            statusBadgeClass = 'slds-badge slds-theme_success';
        } else if (type === 'SAFE_SKIP_AVAILABLE') {
            statusLabel = 'Safe to skip — available';
            statusBadgeClass = 'slds-badge slds-theme_info';
        }

        return {
            id: `intel-action-${index}`,
            priority: item.priority != null ? String(item.priority) : '—',
            type: item.type || '—',
            metadataType: item.metadataType || '—',
            metadataName: item.metadataName || '—',
            message: item.message || '—',
            completed,
            statusLabel,
            statusBadgeClass
        };
    });

    const autoFixSource = Array.isArray(enterprise?.autoFixes) && enterprise.autoFixes.length
        ? enterprise.autoFixes
        : Array.isArray(autoFixReport?.fixes)
          ? autoFixReport.fixes
          : [];

    const autoFixRows = autoFixSource.map((item, index) => {
        const successful = item.successful === true;
        const executed = item.executed === true;
        let outcomeLabel = 'Could not be automatically resolved';
        let outcomeClass = 'slds-badge slds-theme_warning';
        if (successful) {
            outcomeLabel = 'Automatically resolved';
            outcomeClass = 'slds-badge slds-theme_success';
        } else if (executed) {
            outcomeLabel = 'Executed — not successful';
            outcomeClass = 'slds-badge slds-theme_error';
        }

        return {
            id: `intel-autofix-${index}`,
            metadataType: item.metadataType || '—',
            metadataName: item.metadataName || '—',
            fixType: item.fixType || '—',
            action: item.action || item.reason || '—',
            outcomeLabel,
            outcomeClass
        };
    });

    const autoFixAvailable =
        autoFixReport &&
        Object.prototype.hasOwnProperty.call(autoFixReport, 'autoFixAvailable')
            ? autoFixReport.autoFixAvailable === true
            : null;
    const autoFixApplied =
        autoFixReport &&
        Object.prototype.hasOwnProperty.call(autoFixReport, 'autoFixApplied')
            ? autoFixReport.autoFixApplied === true
            : null;

    const remainingFailures = Array.isArray(autoValidationReport?.remainingFailures)
        ? autoValidationReport.remainingFailures
        : [];

    const remainingFailureRows = remainingFailures.map((item, index) => ({
        id: `intel-reval-fail-${index}`,
        metadataType: item.metadataType || item.type || '—',
        metadataName: item.metadataName || item.name || '—',
        reason: item.reason || item.message || '—'
    }));

    const autoValidationMetrics = this._buildPresentMetrics([
        { key: 'attempts', label: 'Attempts', value: autoValidationReport?.attempts },
        { key: 'initialStatus', label: 'Initial Status', value: autoValidationReport?.initialStatus },
        { key: 'finalStatus', label: 'Final Status', value: autoValidationReport?.finalStatus }
    ]);

    const autoValidationFlags = [];
    if (autoValidationReport?.autoValidationExecuted === true) {
        autoValidationFlags.push({
            id: 'av-executed',
            text: 'Automatically revalidated after applying fixes.'
        });
    }
    if (autoValidationReport?.autoFixesApplied === true) {
        autoValidationFlags.push({
            id: 'av-fixes',
            text: 'Auto fixes were applied before revalidation.'
        });
    }
    if (autoValidationReport?.revalidated === true) {
        autoValidationFlags.push({
            id: 'av-revalidated',
            text: 'Revalidation completed.'
        });
    }

    const aiAvailable = aiResolutionReport?.available === true;
    const aiUnavailable =
        !aiResolutionReport ||
        aiResolutionReport.available === false;
    const aiExplanations = Array.isArray(aiResolutionReport?.explanations)
        ? aiResolutionReport.explanations
        : [];

    const aiExplanationRows = aiExplanations.map((item, index) => ({
        id: `intel-ai-${index}`,
        metadataType: item.metadataType || '—',
        metadataName: item.metadataName || '—',
        severity: item.severity || '—',
        title: item.title || 'Guidance',
        why: item.why || '',
        impact: item.impact || '',
        recommendedAction: item.recommendedAction || '',
        bestPractice: item.bestPractice || '',
        confidence: item.confidence != null ? String(item.confidence) : ''
    }));

    const hasAutoValidationSection = !!autoValidationReport;
    const hasAutoFixSection =
        !!autoFixReport || autoFixRows.length > 0;

    // Show AI Resolution controls when enterprise/stub exists or failures are present.
    const showAiSection =
        aiResolutionReport != null ||
        hasEnterprise ||
        failureRows.length > 0;

    return {
        hasAnySection:
            hasEnterprise ||
            failureRows.length > 0 ||
            nextActionRows.length > 0 ||
            hasAutoFixSection ||
            hasAutoValidationSection ||
            aiResolutionReport != null ||
            safeSkipPresentation.hasSafeSkipSection,
        hasEnterprise,
        overallStatus,
        overallStatusBadgeClass,
        generatedAt: enterprise?.generatedAt || null,
        version: enterprise?.version != null ? String(enterprise.version) : null,
        executionMode: summary.executionMode || null,
        summaryMetrics: combinedSummaryMetrics,
        hasSummaryMetrics: combinedSummaryMetrics.length > 0,
        failureRows,
        hasFailures: failureRows.length > 0,
        nextActionRows,
        hasNextActions: nextActionRows.length > 0,
        autoFixAvailable,
        autoFixApplied,
        autoFixAvailableLabel:
            autoFixAvailable === true
                ? 'Yes'
                : autoFixAvailable === false
                  ? 'No'
                  : null,
        autoFixAppliedLabel:
            autoFixApplied === true
                ? 'Yes'
                : autoFixApplied === false
                  ? 'No'
                  : null,
        autoFixRows,
        hasAutoFixRows: autoFixRows.length > 0,
        hasAutoFixSection,
        hasAutoValidationSection,
        autoValidationMetrics,
        hasAutoValidationMetrics: autoValidationMetrics.length > 0,
        autoValidationFlags,
        hasAutoValidationFlags: autoValidationFlags.length > 0,
        remainingFailureRows,
        hasRemainingFailures: remainingFailureRows.length > 0,
        showAiSection,
        aiAvailable,
        aiUnavailable,
        aiSummary: aiResolutionReport?.summary || null,
        aiDisclaimer: aiResolutionReport?.disclaimer || null,
        aiProvider: aiResolutionReport?.provider || null,
        aiExplanationRows,
        hasAiExplanations: aiExplanationRows.length > 0,
        hasSafeSkipSection: safeSkipPresentation.hasSafeSkipSection,
        safeSkipRows: safeSkipPresentation.rows,
        hasSafeSkipRows: safeSkipPresentation.rows.length > 0,
        safeSkipSummaryMetrics: safeSkipPresentation.summaryMetrics,
        hasSafeSkipSummaryMetrics:
            safeSkipPresentation.summaryMetrics.length > 0
    };
}

_buildPresentMetrics(definitions) {
    const rows = [];
    definitions.forEach((def) => {
        if (def.value === null || def.value === undefined || def.value === '') {
            return;
        }
        rows.push({
            id: `metric-${def.key}`,
            label: def.label,
            value: String(def.value)
        });
    });
    return rows;
}

/**
 * Phase 18.1 — presentation-only SAFE_SKIP rows/KPIs from backend reports.
 * Does not invent safeToSkip / decision values.
 */
_buildSafeSkipPresentation(data) {
    const enterpriseSafeSkips =
        data?.enterpriseDeploymentReport?.safeSkips || null;
    const safeSkipReport = data?.safeSkipReport || null;

    // Prefer detailed decisions: enterprise.safeSkips.decisions, else top-level report.
    const enterpriseDecisions = Array.isArray(enterpriseSafeSkips?.decisions)
        ? enterpriseSafeSkips.decisions
        : [];
    const reportDecisions = Array.isArray(safeSkipReport?.decisions)
        ? safeSkipReport.decisions
        : [];
    const decisions =
        enterpriseDecisions.length > 0
            ? enterpriseDecisions
            : reportDecisions;

    const summarySource =
        enterpriseSafeSkips ||
        (safeSkipReport?.summary
            ? {
                  available: safeSkipReport.summary.available,
                  applied: safeSkipReport.summary.applied,
                  blocked: safeSkipReport.summary.blocked,
                  unknown: safeSkipReport.summary.unknown
              }
            : null);

    const summaryMetrics = [];
    if (summarySource && typeof summarySource === 'object') {
        const metricDefs = [
            { key: 'safeSkipAvailable', label: 'SAFE_SKIP Available', prop: 'available' },
            { key: 'safeSkipApplied', label: 'SAFE_SKIP Applied', prop: 'applied' },
            { key: 'safeSkipBlocked', label: 'SAFE_SKIP Blocked', prop: 'blocked' },
            { key: 'safeSkipUnknown', label: 'SAFE_SKIP Unknown', prop: 'unknown' }
        ];
        metricDefs.forEach((def) => {
            if (
                !Object.prototype.hasOwnProperty.call(summarySource, def.prop)
            ) {
                return;
            }
            const value = summarySource[def.prop];
            if (value === null || value === undefined || value === '') {
                return;
            }
            summaryMetrics.push({
                id: `metric-${def.key}`,
                label: def.label,
                value: String(value)
            });
        });
    }

    const rows = decisions.map((item, index) => {
        const mapped = this._mapSafeSkipDecisionDisplay(item);
        return {
            id: `intel-safeskip-${index}`,
            metadataType: item.metadataType || '—',
            metadataName: item.metadataName || '—',
            decision: mapped.decisionLabel,
            decisionBadgeClass: mapped.badgeClass,
            safeToSkipLabel: mapped.safeToSkipLabel,
            appliedLabel: item.applied === true ? 'Yes' : 'No',
            reason: item.reason || '—',
            impact: item.impact || '—',
            guidance: mapped.guidance,
            uiState: mapped.uiState
        };
    });

    const hasSafeSkipSection =
        rows.length > 0 ||
        summaryMetrics.length > 0 ||
        !!safeSkipReport ||
        !!enterpriseSafeSkips;

    return {
        hasSafeSkipSection,
        rows,
        summaryMetrics
    };
}

/**
 * Map backend SAFE_SKIP fields to display labels only.
 * Authority remains on safeToSkip / decision / applied from backend.
 */
_mapSafeSkipDecisionDisplay(item = {}) {
    const applied = item.applied === true;
    const safeToSkip = item.safeToSkip;
    const rawDecision = String(item.decision || '').toUpperCase();

    if (applied || rawDecision === 'SAFE_SKIP_APPLIED') {
        return {
            uiState: 'SAFE_SKIP_APPLIED',
            decisionLabel: 'Skipped automatically',
            safeToSkipLabel: 'Yes',
            badgeClass: 'slds-badge slds-theme_success safe-skip-badge_applied',
            guidance:
                'Component was excluded by the backend and the deployment was revalidated.'
        };
    }

    if (
        safeToSkip === true ||
        rawDecision === 'SAFE_SKIP' ||
        rawDecision === 'SAFE_SKIP_AVAILABLE'
    ) {
        return {
            uiState: 'SAFE_SKIP_AVAILABLE',
            decisionLabel: 'Safe to skip',
            safeToSkipLabel: 'Yes',
            badgeClass: 'slds-badge slds-theme_info safe-skip-badge_available',
            guidance:
                'Backend can safely exclude this component from the deployment package.'
        };
    }

    if (
        safeToSkip === false ||
        rawDecision === 'NOT_SAFE_TO_SKIP'
    ) {
        return {
            uiState: 'NOT_SAFE_TO_SKIP',
            decisionLabel: 'Cannot skip',
            safeToSkipLabel: 'No',
            badgeClass: 'slds-badge slds-theme_error safe-skip-badge_blocked',
            guidance:
                item.reason ||
                'Backend determined that skipping this component is not safe.'
        };
    }

    return {
        uiState: 'UNKNOWN',
        decisionLabel: 'Manual resolution required',
        safeToSkipLabel: 'Unknown',
        badgeClass: 'slds-badge slds-theme_warning safe-skip-badge_unknown',
        guidance:
            'Backend cannot safely determine whether this component can be excluded.'
    };
}

_getIntelligenceStatusBadgeClass(status) {
    const normalized = String(status || '').toUpperCase();
    if (normalized === 'SUCCESS' || normalized === 'SUCCEEDED' || normalized === 'READY') {
        return 'slds-badge slds-theme_success';
    }
    if (normalized === 'FAILED' || normalized === 'BLOCKED' || normalized === 'ERROR') {
        return 'slds-badge slds-theme_error';
    }
    if (normalized === 'WARNING' || normalized === 'PARTIAL') {
        return 'slds-badge slds-theme_warning';
    }
    return 'slds-badge slds-theme_info';
}

/**
 * Phase 11.5 — presentation-only readiness report from existing validation fields.
 * Does not rename backend properties or alter deploy/gate logic.
 */
_buildDeploymentReadinessReport(data) {
    if (!data || typeof data !== 'object') {
        return null;
    }

    const scopeDisplay = buildDeploymentValidationScopeDisplay(data);

    const deploymentReadiness = data.deploymentReadiness || {};
    const summary =
        deploymentReadiness.compatibilitySummary ||
        deploymentReadiness.summary ||
        {};

    const excludedComponents = Array.isArray(data.excludedComponents)
        ? data.excludedComponents
        : Array.isArray(deploymentReadiness.excludedComponents)
          ? deploymentReadiness.excludedComponents
          : [];

    const blockingComponents = Array.isArray(data.blockingComponents)
        ? data.blockingComponents
        : Array.isArray(deploymentReadiness.blockingComponents)
          ? deploymentReadiness.blockingComponents
          : [];

    const compatibilityWarnings = Array.isArray(data.compatibilityWarnings)
        ? data.compatibilityWarnings
        : Array.isArray(
                data.deploymentCompatibilityPlan?.compatibilityWarnings
            )
          ? data.deploymentCompatibilityPlan.compatibilityWarnings
          : [];

    const readyForDeployment = this._resolveReadyForDeployment(
        deploymentReadiness
    );

    const deployableCount =
        summary.deployable ??
        summary.totalDeployable ??
        (Array.isArray(deploymentReadiness.deployableComponents)
            ? deploymentReadiness.deployableComponents.length
            : 0);

    const excludedCount =
        summary.excluded ??
        summary.totalExcluded ??
        excludedComponents.length;

    const blockingCount =
        summary.blocking ??
        summary.totalBlocking ??
        data.blockingSummary?.totalBlocking ??
        blockingComponents.length;

    const warningCount =
        summary.warnings ??
        summary.totalWarnings ??
        compatibilityWarnings.length;

    let statusKey = 'READY';
    if (!readyForDeployment) {
        statusKey = 'BLOCKED';
    } else if (excludedCount > 0) {
        statusKey = 'WARNING';
    }

    const statusPresentation = {
        READY: {
            statusKey: 'READY',
            title: 'Ready for Deployment',
            message: 'All required metadata is deployable.',
            detail: 'Deployment can continue.',
            iconName: 'utility:success',
            iconVariant: 'success',
            cardClass: 'readiness-status-card readiness-status-card_ready',
            badgeClass: 'slds-badge slds-theme_success',
            badgeLabel: 'READY'
        },
        WARNING: {
            statusKey: 'WARNING',
            title: 'Deployment Ready with Exclusions',
            message:
                'Some metadata was automatically excluded because it is incompatible with the destination org.',
            detail: 'Deployment may continue.',
            iconName: 'utility:warning',
            iconVariant: 'warning',
            cardClass: 'readiness-status-card readiness-status-card_warning',
            badgeClass: 'slds-badge slds-theme_warning',
            badgeLabel: 'WARNING'
        },
        BLOCKED: {
            statusKey: 'BLOCKED',
            title: 'Deployment Blocked',
            message:
                data?.lwcValidationBinding?.message ||
                deploymentReadiness.message ||
                deploymentReadiness.reason ||
                'One or more deployable components still depend on excluded components.',
            detail: 'Deployment has been intentionally prevented.',
            iconName: 'utility:error',
            iconVariant: 'error',
            cardClass: 'readiness-status-card readiness-status-card_blocked',
            badgeClass: 'slds-badge slds-theme_error',
            badgeLabel: 'BLOCKED'
        }
    }[statusKey];

    const excludedRows = excludedComponents.map((item, index) => ({
        id: `excluded-${index}`,
        component: item.metadataName || item.name || '—',
        metadataType: item.metadataType || item.type || '—',
        reason: item.reason || item.message || '—',
        category: item.category || '—'
    }));

    const blockingRows = blockingComponents.map((item, index) => {
        const blockedByList = Array.isArray(item.blockedBy)
            ? item.blockedBy
            : [];
        const blockedByLabel = blockedByList
            .map((dep) => dep.metadataName || dep.name || '')
            .filter(Boolean)
            .join(', ');
        const primaryBlockedBy = blockedByList[0] || {};

        return {
            id: `blocking-${index}`,
            component: item.metadataName || item.name || '—',
            blockedBy: blockedByLabel || '—',
            reason:
                primaryBlockedBy.reason ||
                primaryBlockedBy.message ||
                item.reason ||
                'Missing dependency'
        };
    });

    const warningRows = compatibilityWarnings.map((item, index) => ({
        id: `warning-${index}`,
        text:
            item.message ||
            item.reason ||
            [
                item.metadataType,
                item.metadataName,
                item.category
            ]
                .filter(Boolean)
                .join(' — ') ||
            'Compatibility warning'
    }));

    let statusDetail = statusPresentation.detail;
    if (scopeDisplay?.preventsAllValidatedClaim) {
        statusDetail =
            'Review validation scope — not every selected component may have been validated.';
    }

    return {
        readyForDeployment,
        statusKey,
        ...statusPresentation,
        detail: statusDetail,
        isReady: statusKey === 'READY',
        isWarning: statusKey === 'WARNING',
        isBlocked: statusKey === 'BLOCKED',
        kpis: {
            deployable: deployableCount,
            excluded: excludedCount,
            blocking: blockingCount,
            warnings: warningCount
        },
        excludedRows,
        hasExcludedRows: excludedRows.length > 0,
        blockingRows,
        hasBlockingRows: blockingRows.length > 0,
        warningRows,
        hasWarningRows: warningRows.length > 0,
        decisionTitle: readyForDeployment
            ? 'Ready to Deploy'
            : 'Deployment Prevented',
        decisionMessage: readyForDeployment
            ? 'Deployment will include only compatible metadata.'
            : 'No deployment has been started because blocking compatibility issues were detected.',
        decisionClass: readyForDeployment
            ? 'readiness-decision readiness-decision_ready'
            : 'readiness-decision readiness-decision_blocked',
        deploymentSkipped: data.deploymentSkipped === true,
        reason: data.reason || null,
        showDeployActions: readyForDeployment === true,
        showBlockedActions: readyForDeployment !== true
    };
}

_resolveReadyForDeployment(deploymentReadiness = {}) {
    if (
        Object.prototype.hasOwnProperty.call(
            deploymentReadiness,
            'readyForDeployment'
        )
    ) {
        return deploymentReadiness.readyForDeployment === true;
    }
    // Legacy fallback when Phase 11 field is absent.
    return deploymentReadiness.canDeploy === true;
}

_isReadyForDeployment() {
    const readiness =
        this.deploymentValidationData?.deploymentReadiness ||
        this.deploymentValidationDisplay?.deploymentReadiness ||
        {};
    return this._resolveReadyForDeployment(readiness);
}

_getDisplayMetadataName(fileName, metadataType) {

    if (!fileName) {
        return fileName;
    }

    const type = metadataType || '';

    if (type === 'NamedCredential') {
        return fileName
            .replace(/\.namedCredential-meta\.xml$/i, '')
            .replace(/\.namedCredential-meta$/i, '');
    }

    if (type === 'CustomLabel') {
        return fileName.replace(/\.labels-meta\.xml$/i, '');
    }

    if (type === 'CustomMetadata') {
        return fileName.replace(/\.md-meta\.xml$/i, '');
    }

    if (type === 'ApexClass') {
        return fileName.replace(/\.cls$/i, '');
    }

    if (type === 'Flow') {
        return fileName.replace(/\.flow-meta\.xml$/i, '');
    }

    if (type === 'PermissionSet') {
        return fileName.replace(/\.permissionset-meta\.xml$/i, '');
    }

    if (type === 'Layout') {
        return fileName.replace(/\.layout-meta\.xml$/i, '');
    }

    if (type === 'Profile') {
        return fileName.replace(/\.profile-meta\.xml$/i, '');
    }

    const dotIndex = fileName.indexOf('.');

    if (dotIndex > 0) {
        return fileName.substring(0, dotIndex);
    }

    return fileName;

}

_getConnectivityBadgeClass(status) {

    const normalized = (status || '').toUpperCase();

    if (normalized === 'PASS') {
        return 'slds-badge slds-theme_success';
    }

    return 'slds-badge slds-theme_error';

}

_getReadinessBadgeClass(status) {

    const normalized = (status || '').toUpperCase();

    if (normalized === 'READY') {
        return 'slds-badge slds-theme_success';
    }

    if (normalized === 'READY_WITH_WARNINGS') {
        return 'slds-badge slds-theme_warning';
    }

    if (normalized === 'BLOCKED') {
        return 'slds-badge slds-theme_error';
    }

    return 'slds-badge slds-theme_info';

}

_getPassFailBadgeClass(status) {

    const normalized = (status || '').toUpperCase();

    if (normalized === 'PASS') {
        return 'slds-badge slds-theme_success';
    }

    if (normalized === 'FAIL') {
        return 'slds-badge slds-theme_error';
    }

    return 'slds-badge slds-theme_info';

}


}