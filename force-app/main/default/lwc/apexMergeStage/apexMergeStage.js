import { LightningElement, api, track } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import createMergeSession from '@salesforce/apex/ApexMergeController.createMergeSession';
import previewClassMerge from '@salesforce/apex/ApexMergeController.previewClassMerge';
import resolveClassMerge from '@salesforce/apex/ApexMergeController.resolveClassMerge';
import publishClassMerge from '@salesforce/apex/ApexMergeController.publishClassMerge';
import revertPublishedMerge from '@salesforce/apex/ApexMergeController.revertPublishedMerge';
import getMergeSessionStatus from '@salesforce/apex/ApexMergeController.getMergeSessionStatus';
import sealMergeManifest from '@salesforce/apex/ApexMergeController.sealMergeManifest';
import {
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
    isRevertOutcomeAmbiguous,
    isRevertResponseConfirmed,
    isSessionPublishConfirmed,
    isSessionReverted,
    resolveMergeModeFromResponse,
    sessionRequiresMethodPublish,
    SESSION_STATUS
} from './apexMergePublishLifecycle';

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

const CLASS_STATUS = {
    PENDING: 'PENDING',
    PREVIEWING: 'PREVIEWING',
    CONFLICT: 'CONFLICT',
    RESOLVED: 'RESOLVED',
    FAILED: 'FAILED'
};

export default class ApexMergeStage extends LightningElement {
    @api comparisonId;
    @api deploymentPlanId;
    @api mergeScopeKey;

    _eligibleRecords = [];

    @api
    get eligibleRecords() {
        return this._eligibleRecords;
    }

    set eligibleRecords(value) {
        this._eligibleRecords = Array.isArray(value) ? value : [];
        this._syncClassRows();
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
    @track sessionPublishConfirmed = false;
    @track sessionReverted = false;
    @track sessionBackendStatus;
    @track showRevertPublishedConfirm = false;
    @track isReverting = false;
    @track liveRegionMessage = '';
    @track structuralInventoryExpanded = false;
    @track mergedMethodPreviewExpanded = false;

    _continueOperationInFlight = false;
    _sessionInitPromise = null;
    _classPreviewStateByKey = Object.create(null);

    statusPollingInterval;

    connectedCallback() {
        void this._ensureMergeSession();
    }

    disconnectedCallback() {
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

    get isContinueDisabled() {
        return (
            !this.allClassesSealed ||
            this.isInitializing ||
            this.isSealing ||
            this.isPublishing ||
            this.isReverting ||
            this.isLoadingPreview ||
            this.isResolving ||
            this._continueOperationInFlight ||
            this.sessionReverted ||
            this.isSessionMutationBlocked
        );
    }

    get showPublishStatus() {
        return (
            this.sessionPublishConfirmed &&
            Boolean(this.publishedCommitSha) &&
            !this.sessionReverted
        );
    }

    get showRevertedStatus() {
        return this.sessionReverted;
    }

    get revertedStatusLabel() {
        return 'REVERTED';
    }

    get revertedStatusMessage() {
        return 'Published changes have been restored to the Source GitHub branch. Start a new merge session to continue.';
    }

    get showRevertMergeAction() {
        return (
            this.sessionPublishConfirmed &&
            !this.sessionReverted &&
            this.sessionBackendStatus !== SESSION_STATUS.SEALED &&
            sessionRequiresMethodPublish(this.classRows) &&
            Boolean(this.mergeSessionId) &&
            !this.isReverting &&
            !this.isPublishing &&
            !this.isSealing &&
            !this._continueOperationInFlight
        );
    }

    get publishStatusLabel() {
        if (!this.showPublishStatus) {
            return '';
        }
        const shortSha = String(this.publishedCommitSha).slice(0, 7);
        return `Published to Source (${shortSha})`;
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

    get isMethodPreviewActionDisabled() {
        return (
            this.isLoadingPreview ||
            this.isResolving ||
            this.isMergeWorkspaceLocked
        );
    }

    get isPreviewFullMergeDisabled() {
        return this.isLoadingPreview || this.isMergeWorkspaceLocked;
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
        if (
            this.sessionPublishConfirmed &&
            sessionRequiresMethodPublish(this.classRows) &&
            this.sessionBackendStatus !== SESSION_STATUS.SEALED
        ) {
            return 'Published to Source. Revert the merge or continue again to open Deployment Review.';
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
            )
        };
    }

    _restoreClassWorkspaceFromCache(classKey) {
        const cached = this._classPreviewStateByKey[classKey];
        if (cached?.previewData) {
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
    _resetMergeStageForNewSession() {
        this.stopStatusPolling();
        this.mergeSessionId = undefined;
        this.sessionReverted = false;
        this.sessionPublishConfirmed = false;
        this.publishedCommitSha = null;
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
        this._clearClassPreviewCache();
        this._syncClassRows();
        this._resetWorkspacePresentation();
        this._dispatchBindingChange();
    }

    _finalizeSuccessfulRevert() {
        this._dispatchMergeSuccess(
            'Published Apex merge successfully reverted. The original Source GitHub Apex files have been restored.'
        );
        this._resetMergeStageForNewSession();
    }

    async _ensureMergeSession() {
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

        if (!this._sessionInitPromise) {
            this._sessionInitPromise = this.initializeSession();
        }

        try {
            await this._sessionInitPromise;
        } catch (e) {
            return false;
        }

        return Boolean(this.mergeSessionId);
    }

    handleToggleStructuralInventory() {
        this.structuralInventoryExpanded = !this.structuralInventoryExpanded;
        this._persistActiveWorkspaceDisclosureToCache();
    }

    handleToggleMergedMethodPreview() {
        this.mergedMethodPreviewExpanded = !this.mergedMethodPreviewExpanded;
        this._persistActiveWorkspaceDisclosureToCache();
    }

    _syncClassRows() {
        this.classRows = this._eligibleRecords.map((record) => {
            const metadataName = resolveApexClassIdentity(record);
            return {
                key: metadataName || record.Id,
                recordId: record.Id,
                metadataName,
                filePath: record.File_Path__c,
                status: CLASS_STATUS.PENDING,
                statusLabel: 'Pending',
                badgeClass: 'slds-badge slds-theme_warning',
                errorMessage: null,
                mergeMode: null
            };
        });

        if (this.classRows.length && !this.selectedClassKey) {
            this.selectedClassKey = this.classRows[0].key;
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
            this.mergeSessionId = parsed.mergeSessionId;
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
            this._applyPreviewRowStatus(classKey, parsed, effectiveMode);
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
            this._applyPreviewRowStatus(classKey, parsed, effectiveMode);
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
            this._applyPreviewRowStatus(classKey, parsed, effectiveMode);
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
            this._applyPreviewRowStatus(classKey, parsed, effectiveMode);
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
                mergeMode: mode
            });
            return;
        }

        this._setRowStatus(classKey, CLASS_STATUS.RESOLVED, null, {
            mergeMode: mode
        });
        this._dispatchBindingChange();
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

        try {
            const raw = await revertPublishedMerge({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: this.mergeSessionId,
                requestJson: JSON.stringify({})
            });
            parsed = this._parseJson(raw);

            if (isRevertResponseConfirmed(parsed)) {
                this._finalizeSuccessfulRevert();
                return;
            }

            if (parsed?.success === false) {
                const reconciled = await this._reconcileRevertViaSessionStatus();
                if (reconciled) {
                    return;
                }
                throw new Error(
                    parsed.error ||
                        parsed.code ||
                        'Unable to revert published merge.'
                );
            }

            const reconciled = await this._reconcileRevertViaSessionStatus();
            if (!reconciled) {
                throw new Error(
                    'Revert did not complete. Session status is unavailable or inconclusive.'
                );
            }
        } catch (error) {
            if (isRevertOutcomeAmbiguous(error, parsed)) {
                const reconciled = await this._reconcileRevertViaSessionStatus();
                if (reconciled) {
                    return;
                }
                throw new Error(
                    'Revert outcome is unknown. Could not confirm revert from the merge session.'
                );
            }

            const reconciled = await this._reconcileRevertViaSessionStatus();
            if (reconciled) {
                return;
            }

            this._dispatchMergeError(this._errorText(error));
        } finally {
            this.isReverting = false;
        }
    }

    async handleContinueToReview() {
        if (
            !this.allClassesSealed ||
            this._continueOperationInFlight ||
            this.sessionReverted ||
            this.isSessionMutationBlocked
        ) {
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

            const methodPublishNames =
                collectMethodPublishMetadataNames(this.classRows);
            const requiresPublish = methodPublishNames.length > 0;
            const publishPending =
                requiresPublish && !this.sessionPublishConfirmed;

            if (publishPending) {
                await this._ensureMethodPublishComplete(methodPublishNames);
                if (this.sessionPublishConfirmed) {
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

    async _ensureMethodPublishComplete(metadataNames) {
        if (!metadataNames?.length) {
            return;
        }

        if (this.sessionPublishConfirmed) {
            return;
        }

        this.isPublishing = true;

        let parsed = null;

        try {
            const raw = await publishClassMerge({
                comparisonId: this.comparisonId,
                deploymentPlanId: this.deploymentPlanId,
                mergeSessionId: this.mergeSessionId,
                requestJson: JSON.stringify({
                    metadataNames
                })
            });
            parsed = this._parseJson(raw);

            if (isPublishResponseConfirmed(parsed)) {
                this._markSessionPublished(parsed.publishedCommitSha);
                this._dispatchMergeSuccess(
                    'Method merge published to the Source branch.'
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
    }

    async _sealMergeSessionAndComplete() {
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

            this.dispatchEvent(
                new CustomEvent('mergecomplete', {
                    detail: {
                        mergeSessionId: this.mergeSessionId,
                        apexMergeManifest: manifest,
                        mergeManifestId:
                            manifest?.mergeManifestId ||
                            parsed.mergeManifestId,
                        mergeBindingVersion:
                            manifest?.mergeBindingVersion ||
                            parsed.mergeBindingVersion ||
                            Date.now()
                    }
                })
            );
        } finally {
            this.isSealing = false;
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

            return {
                ...row,
                status,
                statusLabel: meta.label,
                badgeClass: `slds-badge ${meta.cls}`,
                errorMessage: errorMessage || null,
                mergeMode
            };
        });
    }

    _dispatchBindingChange() {
        this.dispatchEvent(
            new CustomEvent('mergebindingchange', {
                detail: {
                    mergeSessionId: this.mergeSessionId,
                    mergeScopeKey: this.mergeScopeKey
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