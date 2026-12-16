public with sharing class DeploymentPlanController {

    private static final Integer MAX_INLINE_SNAPSHOT_JSON_LENGTH = 131072;
    private static final Integer SNAPSHOT_CHUNK_SIZE = 100000;
    private static final String SNAPSHOT_STATUS_COMPLETE = 'COMPLETE';
    private static final String ITEM_STATUS_PENDING = 'Pending';
    private static final String ITEM_STATUS_VALIDATED = 'Validated';
    private static final String ITEM_STATUS_DEPLOYED = 'Deployed';

    private static final Integer LWC_MANIFEST_PERSISTENCE_SCHEMA_VERSION = 1;
    private static final Integer LWC_BACKEND_MANIFEST_SCHEMA_VERSION = 1;
    private static final Set<String> LWC_SENSITIVE_JSON_KEYS = new Set<String>{
        'refreshToken',
        'accessToken',
        'refresh_token',
        'access_token',
        'githubToken',
        'github_token',
        'contentBase64',
        'proposedBytes',
        'sealedArtifacts'
    };

    @AuraEnabled
    public static Id createDeploymentPlan(
        Id comparisonId
    ) {

        Metadata_Comparison__c comparison = [

            SELECT
                Id,
                Source_Org__c,
                Destination_Org__c

            FROM Metadata_Comparison__c

            WHERE Id = :comparisonId

            LIMIT 1
        ];

        List<Comparison_Result__c> selectedFiles = [

            SELECT
                Id,
                Metadata_Type__c,
                File_Name__c,
                File_Path__c,
                Selected_For_Deployment__c

            FROM Comparison_Result__c

            WHERE Metadata_Comparison__c = :comparisonId
            AND Selected_For_Deployment__c = true
        ];

        Deployment_Plan__c plan =
            new Deployment_Plan__c(

                Name =
                    'DP-' +
                    Datetime.now().getTime(),

                Metadata_Comparison__c =
                    comparisonId,

                Source_Org__c =
                    comparison.Source_Org__c,

                Destination_Org__c =
                    comparison.Destination_Org__c,

                Status__c =
                    'Draft',

                Selected_Count__c =
                    selectedFiles.size(),

                Dependency_Count__c =
                    0
            );

        insert plan;

        List<Deployment_Item__c> items =
            new List<Deployment_Item__c>();

        for(
            Comparison_Result__c result :
            selectedFiles
        ) {

            items.add(

                new Deployment_Item__c(

                    Deployment_Plan__c =
                        plan.Id,

                    Comparison_Result__c =
                        result.Id,

                    Metadata_Type__c =
                        result.Metadata_Type__c,

                    File_Name__c =
                        result.File_Name__c,

                    File_Path__c =
                        result.File_Path__c,

                    Required__c =
                        false,

                    Selected_By_User__c =
                        true,

                    Deployment_Status__c =
                        'Pending'
                )

            );

        }

        if(!items.isEmpty()) {
            insert items;
        }

        return plan.Id;
    }

    /**
     * Read-only: latest Deployment Plan Id for a Metadata Comparison.
     * Does not create or modify plans.
     * Not cacheable — must reflect plans created earlier in the same session.
     */
    @AuraEnabled
    public static Id getLatestDeploymentPlanId(Id comparisonId) {

        if (comparisonId == null) {
            return null;
        }

        List<Deployment_Plan__c> plans = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            ORDER BY CreatedDate DESC
            LIMIT 1
        ];

        if (plans.isEmpty()) {
            return null;
        }

        return plans[0].Id;
    }

    /**
     * Returns items from the current latest Deployment Plan only.
     * Retained for plan-scoped lifecycle writes and existing callers.
     */
    @AuraEnabled
    public static List<Deployment_Item__c> getLatestDeploymentItems(
        Id comparisonId
    ) {
        Id latestPlanId = getLatestDeploymentPlanId(comparisonId);
        if (latestPlanId == null) {
            return new List<Deployment_Item__c>();
        }

        return [
            SELECT
                Id,
                Deployment_Plan__c,
                Comparison_Result__c,
                Metadata_Type__c,
                File_Name__c,
                File_Path__c,
                Deployment_Status__c
            FROM Deployment_Item__c
            WHERE Deployment_Plan__c = :latestPlanId
            ORDER BY Id
        ];
    }

    /**
     * Comparison-wide, read-only lifecycle source for Stage 3.
     * Only successful lifecycle states contribute to presentation badges.
     */
    @AuraEnabled
    public static List<Deployment_Item__c> getDeploymentLifecycleItems(
        Id comparisonId
    ) {
        if (comparisonId == null) {
            return new List<Deployment_Item__c>();
        }

        Set<String> successfulStatuses = new Set<String>{
            ITEM_STATUS_VALIDATED,
            ITEM_STATUS_DEPLOYED
        };

        return [
            SELECT
                Id,
                Comparison_Result__c,
                File_Path__c,
                Deployment_Status__c
            FROM Deployment_Item__c
            WHERE Deployment_Plan__r.Metadata_Comparison__c = :comparisonId
            AND Deployment_Status__c IN :successfulStatuses
            ORDER BY Id
        ];
    }

    /**
     * Updates lifecycle status for package members on the expected latest plan.
     * Exact path is preferred; metadata type + exact file name is the fallback.
     * Passing Pending only resets matching Validated items and never Deployed.
     */
    @AuraEnabled
    public static List<Deployment_Item__c> updateLatestDeploymentItemStatuses(
        Id comparisonId,
        Id expectedDeploymentPlanId,
        String packageMembersJson,
        String targetStatus
    ) {
        if (
            comparisonId == null ||
            expectedDeploymentPlanId == null ||
            String.isBlank(packageMembersJson)
        ) {
            throw new AuraHandledException(
                'Comparison, deployment plan, and package members are required.'
            );
        }

        if (
            targetStatus != ITEM_STATUS_PENDING &&
            targetStatus != ITEM_STATUS_VALIDATED &&
            targetStatus != ITEM_STATUS_DEPLOYED
        ) {
            throw new AuraHandledException('Unsupported lifecycle status.');
        }

        Id latestPlanId = getLatestDeploymentPlanId(comparisonId);
        if (latestPlanId == null || latestPlanId != expectedDeploymentPlanId) {
            throw new AuraHandledException(
                'The deployment plan is no longer the latest plan.'
            );
        }

        Object parsedMembers;
        try {
            parsedMembers = JSON.deserializeUntyped(packageMembersJson);
        } catch (JSONException error) {
            throw new AuraHandledException('Package members JSON is invalid.');
        }

        if (!(parsedMembers instanceof List<Object>)) {
            throw new AuraHandledException(
                'Package members must be a JSON array.'
            );
        }

        Set<String> packagePaths = new Set<String>();
        Set<String> packageTypeAndNames = new Set<String>();

        for (Object rawMember : (List<Object>) parsedMembers) {
            if (!(rawMember instanceof Map<String, Object>)) {
                continue;
            }

            Map<String, Object> member = (Map<String, Object>) rawMember;
            String path = firstNonBlank(
                stringValue(member.get('filePath')),
                stringValue(member.get('path'))
            );
            String fileName = firstNonBlank(
                stringValue(member.get('name')),
                stringValue(member.get('fileName'))
            );
            String metadataType = firstNonBlank(
                stringValue(member.get('metadataType')),
                stringValue(member.get('type'))
            );

            if (String.isNotBlank(path)) {
                packagePaths.add(path);
            }
            if (
                String.isNotBlank(metadataType) &&
                String.isNotBlank(fileName)
            ) {
                packageTypeAndNames.add(
                    lifecycleTypeAndNameKey(metadataType, fileName)
                );
            }
        }

        List<Deployment_Item__c> items = getLatestDeploymentItems(comparisonId);
        List<Deployment_Item__c> itemsToUpdate =
            new List<Deployment_Item__c>();

        for (Deployment_Item__c item : items) {
            Boolean pathMatch =
                String.isNotBlank(item.File_Path__c) &&
                packagePaths.contains(item.File_Path__c);
            Boolean fallbackMatch =
                !pathMatch &&
                String.isNotBlank(item.Metadata_Type__c) &&
                String.isNotBlank(item.File_Name__c) &&
                packageTypeAndNames.contains(
                    lifecycleTypeAndNameKey(
                        item.Metadata_Type__c,
                        item.File_Name__c
                    )
                );

            if (!pathMatch && !fallbackMatch) {
                continue;
            }

            if (
                targetStatus == ITEM_STATUS_PENDING &&
                item.Deployment_Status__c != ITEM_STATUS_VALIDATED
            ) {
                continue;
            }

            if (
                targetStatus == ITEM_STATUS_VALIDATED &&
                item.Deployment_Status__c == ITEM_STATUS_DEPLOYED
            ) {
                continue;
            }

            if (item.Deployment_Status__c != targetStatus) {
                item.Deployment_Status__c = targetStatus;
                itemsToUpdate.add(item);
            }
        }

        if (!itemsToUpdate.isEmpty()) {
            update itemsToUpdate;
        }

        // The DML above remains latest-plan scoped. Return the comparison-wide
        // read model so Stage 3 retains successful history from older plans.
        return getDeploymentLifecycleItems(comparisonId);
    }

    private static String stringValue(Object value) {
        return value == null ? null : String.valueOf(value).trim();
    }

    private static String firstNonBlank(String first, String second) {
        return String.isNotBlank(first) ? first : second;
    }

    private static String lifecycleTypeAndNameKey(
        String metadataType,
        String fileName
    ) {
        return metadataType + '\u0000' + fileName;
    }

    /**
     * Read-only: latest Deployment Plan plus Stage 4/5 snapshot payloads.
     * Active plan rule: ORDER BY CreatedDate DESC LIMIT 1.
     * Inline Long Text wins when present; otherwise reconstruct COMPLETE chunks.
     */
    @AuraEnabled
    public static DeploymentPlanState getLatestDeploymentPlanState(
        Id comparisonId
    ) {
        DeploymentPlanState state = new DeploymentPlanState();

        if (comparisonId == null) {
            return state;
        }

        List<Deployment_Plan__c> plans = [
            SELECT
                Id,
                Latest_Review_JSON__c,
                Latest_Review_Status__c,
                Latest_Review_Completed_At__c,
                Latest_Source_Validation_JSON__c,
                Latest_Source_Validation_Status__c,
                Latest_Source_Validation_Completed_At__c,
                Latest_Deployment_Validation_JSON__c,
                Latest_Deployment_Validation_Status__c,
                Latest_Deploy_Val_Completed_At__c,
                Apex_Merge_Manifest_JSON__c,
                LWC_Merge_Manifest_JSON__c
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            ORDER BY CreatedDate DESC
            LIMIT 1
        ];

        if (plans.isEmpty()) {
            return state;
        }

        Deployment_Plan__c plan = plans[0];
        state.deploymentPlanId = plan.Id;
        state.latestReviewStatus = plan.Latest_Review_Status__c;
        state.latestReviewCompletedAt = plan.Latest_Review_Completed_At__c;
        state.latestSourceValidationStatus =
            plan.Latest_Source_Validation_Status__c;
        state.latestSourceValidationCompletedAt =
            plan.Latest_Source_Validation_Completed_At__c;
        state.latestDeploymentValidationStatus =
            plan.Latest_Deployment_Validation_Status__c;
        state.latestDeploymentValidationCompletedAt =
            plan.Latest_Deploy_Val_Completed_At__c;

        state.latestReviewJson = resolveSnapshotJson(
            plan.Id,
            SnapshotType.REVIEW,
            plan.Latest_Review_JSON__c
        );
        state.latestSourceValidationJson = resolveSnapshotJson(
            plan.Id,
            SnapshotType.SOURCE_VALIDATION,
            plan.Latest_Source_Validation_JSON__c
        );
        state.latestDeploymentValidationJson = resolveSnapshotJson(
            plan.Id,
            SnapshotType.DEPLOYMENT_VALIDATION,
            plan.Latest_Deployment_Validation_JSON__c
        );
        state.latestApexMergeManifestJson = plan.Apex_Merge_Manifest_JSON__c;
        state.latestLwcMergeManifestJson = resolveLwcMergeManifestJson(
            plan.Id,
            plan.LWC_Merge_Manifest_JSON__c
        );
        return state;
    }

    @AuraEnabled
    public static Map<String, Object> saveLatestReviewSnapshot(
        Id deploymentPlanId,
        String reviewJson,
        String status
    ) {
        return PublicationIntentPersistenceService.persistReviewSnapshotMerged(
            deploymentPlanId,
            reviewJson,
            status
        );
    }

    @AuraEnabled
    public static Map<String, Object> saveLatestSourceValidationSnapshot(
        Id deploymentPlanId,
        String sourceValidationJson,
        String status
    ) {
        return saveSnapshot(
            deploymentPlanId,
            sourceValidationJson,
            status,
            SnapshotType.SOURCE_VALIDATION
        );
    }

    @AuraEnabled
    public static Map<String, Object> saveLatestDeploymentValidationSnapshot(
        Id deploymentPlanId,
        String deploymentValidationJson,
        String status
    ) {
        return saveSnapshot(
            deploymentPlanId,
            deploymentValidationJson,
            status,
            SnapshotType.DEPLOYMENT_VALIDATION
        );
    }

    /**
     * Persists sealed Apex merge manifest against the active deployment plan.
     */
    /**
     * Durable fail-closed marker before Apex Git revert; survives failed post-revert manifest saves.
     */
    @AuraEnabled
    public static Map<String, Object> persistApexSupersededSafetyMarkerBeforeRevert(
        Id deploymentPlanId,
        String mergeSessionId
    ) {
        Map<String, Object> response = new Map<String, Object>{
            'success' => false,
            'message' => 'Unable to persist Apex deployment safety marker.'
        };
        if (deploymentPlanId == null) {
            response.put('message', 'deploymentPlanId is required.');
            return response;
        }
        if (String.isBlank(mergeSessionId)) {
            response.put('message', 'mergeSessionId is required.');
            return response;
        }

        List<Deployment_Plan__c> plans = [
            SELECT Id, Apex_Merge_Manifest_JSON__c
            FROM Deployment_Plan__c
            WHERE Id = :deploymentPlanId
            LIMIT 1
        ];
        if (plans.isEmpty()) {
            response.put('message', 'Deployment Plan was not found.');
            return response;
        }

        Map<String, Object> manifest = new Map<String, Object>();
        String existing = plans[0].Apex_Merge_Manifest_JSON__c;
        if (String.isNotBlank(existing)) {
            try {
                Object parsed = JSON.deserializeUntyped(existing);
                if (parsed instanceof Map<String, Object>) {
                    manifest = (Map<String, Object>) parsed;
                }
            } catch (Exception e) {
                manifest = new Map<String, Object>();
            }
        }

        Map<String, Object> marker = new Map<String, Object>{
            'active' => true,
            'reason' => 'APEX_PUBLICATION_REVERT_PENDING',
            'markedAt' => Datetime.now().formatGMT(
                'yyyy-MM-dd\'T\'HH:mm:ss.SSS\'Z\''
            ),
            'historicalMergeSessionId' => mergeSessionId.trim()
        };
        manifest.put('deploymentEvidenceSupersededMarker', marker);

        String manifestJson = JSON.serialize(manifest);
        if (manifestJson.length() > MAX_INLINE_SNAPSHOT_JSON_LENGTH) {
            response.put(
                'message',
                'Apex safety manifest exceeds inline storage limit.'
            );
            return response;
        }

        try {
            update new Deployment_Plan__c(
                Id = deploymentPlanId,
                Apex_Merge_Manifest_JSON__c = manifestJson
            );
            response.put('success', true);
            response.put('message', null);
            response.put('manifestJson', manifestJson);
            return response;
        } catch (Exception e) {
            response.put('message', e.getMessage());
            return response;
        }
    }

    /**
     * Authoritative reconciliation: callout (session read) then conditional DML.
     * Clears pending marker only when recovery read proves no Git revert mutation.
     */
    @AuraEnabled
    public static Map<String, Object> reconcilePendingApexRevertSafetyMarker(
        Id comparisonId,
        Id deploymentPlanId,
        String mergeSessionId,
        String recoveryVerificationJson
    ) {
        Map<String, Object> response = new Map<String, Object>{
            'success' => false,
            'markerRetained' => true,
            'message' => 'Unable to reconcile pending revert safety marker.'
        };
        if (comparisonId == null || deploymentPlanId == null) {
            response.put('message', 'comparisonId and deploymentPlanId are required.');
            return response;
        }
        if (String.isBlank(mergeSessionId)) {
            response.put('message', 'mergeSessionId is required.');
            return response;
        }
        try {
            String raw = ApexMergeController.readApexMergeSessionForRecovery(
                comparisonId,
                deploymentPlanId,
                mergeSessionId,
                recoveryVerificationJson
            );
            Map<String, Object> assessment =
                PublicationRecoveryService.assessRevertMarkerFromAuthoritativeSessionRead(
                    raw
                );
            if (assessment.get('confirmedRevert') == true) {
                response.put('success', true);
                response.put('confirmedRevert', true);
                response.put('markerRetained', true);
                response.put('message', null);
                return response;
            }
            if (assessment.get('provenNoRevertMutation') != true) {
                response.put('code', 'INSUFFICIENT_EVIDENCE');
                response.put(
                    'message',
                    'Authoritative recovery did not prove revert was not attempted.'
                );
                return response;
            }
            return applyPendingApexRevertSafetyMarkerClearance(
                deploymentPlanId,
                mergeSessionId,
                'AUTHORITATIVE_NO_MUTATION_PROVEN'
            );
        } catch (Exception e) {
            response.put('code', 'RECONCILIATION_ERROR');
            response.put('message', e.getMessage());
            response.put('markerRetained', true);
            return response;
        }
    }

    /**
     * Direct client rollback without authoritative read is not permitted.
     */
    @AuraEnabled
    public static Map<String, Object> rollbackApexRevertSafetyMarkerPending(
        Id deploymentPlanId,
        String mergeSessionId
    ) {
        Map<String, Object> response = new Map<String, Object>{
            'success' => false,
            'markerRetained' => true,
            'code' => 'AUTHORITATIVE_READ_REQUIRED',
            'message' =>
                'Pending revert marker requires authoritative session recovery before clearance.'
        };
        return response;
    }

    @TestVisible
    private static Map<String, Object> applyPendingApexRevertSafetyMarkerClearance(
        Id deploymentPlanId,
        String mergeSessionId,
        String clearReason
    ) {
        Map<String, Object> response = new Map<String, Object>{
            'success' => false,
            'markerRetained' => true,
            'message' => 'Unable to clear Apex revert safety marker.'
        };
        if (deploymentPlanId == null || String.isBlank(mergeSessionId)) {
            response.put('message', 'deploymentPlanId and mergeSessionId are required.');
            return response;
        }
        List<Deployment_Plan__c> plans = [
            SELECT Id, Apex_Merge_Manifest_JSON__c
            FROM Deployment_Plan__c
            WHERE Id = :deploymentPlanId
            LIMIT 1
        ];
        if (plans.isEmpty()) {
            response.put('message', 'Deployment Plan was not found.');
            return response;
        }
        if (String.isBlank(plans[0].Apex_Merge_Manifest_JSON__c)) {
            response.put('success', true);
            response.put('markerRetained', false);
            response.put('markerCleared', true);
            return response;
        }
        try {
            Map<String, Object> manifest = (Map<String, Object>) JSON.deserializeUntyped(
                plans[0].Apex_Merge_Manifest_JSON__c
            );
            Object markerRaw = manifest.get('deploymentEvidenceSupersededMarker');
            if (!(markerRaw instanceof Map<String, Object>)) {
                response.put('success', true);
                response.put('markerRetained', false);
                response.put('markerCleared', false);
                return response;
            }
            Map<String, Object> marker = (Map<String, Object>) markerRaw;
            if (
                marker.get('active') != true ||
                !'APEX_PUBLICATION_REVERT_PENDING'.equals(
                    String.valueOf(marker.get('reason'))
                )
            ) {
                response.put('success', true);
                response.put('markerRetained', false);
                response.put('markerCleared', false);
                return response;
            }
            marker.put('active', false);
            marker.put(
                'clearedAt',
                Datetime.now().formatGMT('yyyy-MM-dd\'T\'HH:mm:ss.SSS\'Z\'')
            );
            marker.put('clearReason', clearReason);
            manifest.put('deploymentEvidenceSupersededMarker', marker);
            update new Deployment_Plan__c(
                Id = deploymentPlanId,
                Apex_Merge_Manifest_JSON__c = JSON.serialize(manifest)
            );
            response.put('success', true);
            response.put('markerRetained', false);
            response.put('markerCleared', true);
            response.put('message', null);
            return response;
        } catch (Exception e) {
            response.put('message', e.getMessage());
            return response;
        }
    }

    @AuraEnabled
    public static Map<String, Object> saveLatestApexMergeManifest(
        Id deploymentPlanId,
        String manifestJson
    ) {
        Map<String, Object> response = new Map<String, Object>{
            'success' => false,
            'message' => 'Unable to save Apex merge manifest.'
        };

        if (deploymentPlanId == null) {
            response.put('message', 'Deployment Plan Id is required.');
            return response;
        }

        if (String.isBlank(manifestJson)) {
            response.put('message', 'Manifest JSON is required.');
            return response;
        }

        if (manifestJson.length() > MAX_INLINE_SNAPSHOT_JSON_LENGTH) {
            response.put(
                'message',
                'Apex merge manifest exceeds inline storage limit.'
            );
            return response;
        }

        try {
            update new Deployment_Plan__c(
                Id = deploymentPlanId,
                Apex_Merge_Manifest_JSON__c = manifestJson
            );
            response.put('success', true);
            response.put('message', null);
            return response;
        } catch (Exception e) {
            System.debug(
                LoggingLevel.ERROR,
                'DeploymentPlanController.saveLatestApexMergeManifest failed: ' +
                e.getMessage()
            );
            response.put('message', e.getMessage());
            return response;
        }
    }

    /**
     * Persists authoritative LWC merge manifest + publication evidence from backend reads.
     * Callouts complete before any DML. Does not perform Git mutations.
     */
    @AuraEnabled
    public static Map<String, Object> saveLwcMergeManifest(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId
    ) {
        Map<String, Object> response = new Map<String, Object>{
            'success' => false,
            'message' => 'Unable to save LWC merge manifest.',
            'gitMutationPerformed' => false
        };

        if (comparisonId == null) {
            response.put('message', 'comparisonId is required.');
            return response;
        }
        if (deploymentPlanId == null) {
            response.put('message', 'deploymentPlanId is required.');
            return response;
        }
        if (String.isBlank(lwcMergeSessionId)) {
            response.put('message', 'lwcMergeSessionId is required.');
            return response;
        }

        try {
            validateDeploymentPlanForComparison(comparisonId, deploymentPlanId);
        } catch (AuraHandledException e) {
            response.put('message', e.getMessage());
            return response;
        }

        Map<String, Object> reads = fetchLwcManifestBackendReadsForPersist(
            comparisonId,
            deploymentPlanId,
            lwcMergeSessionId
        );
        if (reads.get('success') != true) {
            response.put('message', reads.get('message'));
            if (reads.containsKey('code')) {
                response.put('code', reads.get('code'));
            }
            return response;
        }

        return persistLwcMergeManifestFromBackendReads(
            comparisonId,
            deploymentPlanId,
            lwcMergeSessionId.trim(),
            (String) reads.get('manifestReadJson'),
            (String) reads.get('sessionReadJson')
        );
    }

    /**
     * Persists the authoritative LWC manifest then reconciles the durable publication intent
     * in one server-side action (callouts complete before reconciliation DML).
     */
    @AuraEnabled
    public static Map<String, Object> saveLwcMergeManifestAndReconcileIntent(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId,
        String correlationJson
    ) {
        Map<String, Object> manifestResult = saveLwcMergeManifest(
            comparisonId,
            deploymentPlanId,
            lwcMergeSessionId
        );
        manifestResult.put('publicationIntentReconciliation', null);
        if (manifestResult.get('success') != true) {
            return manifestResult;
        }
        if (String.isBlank(correlationJson)) {
            return manifestResult;
        }
        Map<String, Object> correlation = parseBackendJsonPayload(correlationJson);
        String operationType = correlation == null
            ? null
            : String.valueOf(correlation.get('operationType'));
        Map<String, Object> reconcileResult;
        if (
            'REVERT'.equalsIgnoreCase(String.valueOf(operationType).trim())
        ) {
            reconcileResult = PublicationRecoveryService.reconcileLwcRevertIntent(
                correlationJson
            );
        } else {
            reconcileResult =
                PublicationRecoveryService.reconcileLwcPublicationIntent(
                    correlationJson
                );
        }
        manifestResult.put('publicationIntentReconciliation', reconcileResult);
        if (reconcileResult == null || reconcileResult.get('success') != true) {
            manifestResult.put('success', false);
            if (reconcileResult != null) {
                if (reconcileResult.containsKey('code')) {
                    manifestResult.put('code', reconcileResult.get('code'));
                }
                manifestResult.put(
                    'message',
                    reconcileResult.containsKey('message') &&
                        reconcileResult.get('message') != null
                        ? reconcileResult.get('message')
                        : 'Publication intent could not be reconciled after manifest persistence.'
                );
            } else {
                manifestResult.put(
                    'message',
                    'Publication intent could not be reconciled after manifest persistence.'
                );
            }
        }
        return manifestResult;
    }

    /**
     * Backend manifest + session reads only (no DML). Used when intent persistence
     * must not precede callouts in the same transaction.
     */
    @TestVisible
    public static Map<String, Object> fetchLwcManifestBackendReadsForPersist(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId
    ) {
        Map<String, Object> response = new Map<String, Object>{
            'success' => false,
            'message' => 'Unable to retrieve authoritative LWC merge state.',
            'gitMutationPerformed' => false
        };

        if (comparisonId == null) {
            response.put('message', 'comparisonId is required.');
            return response;
        }
        if (deploymentPlanId == null) {
            response.put('message', 'deploymentPlanId is required.');
            return response;
        }
        if (String.isBlank(lwcMergeSessionId)) {
            response.put('message', 'lwcMergeSessionId is required.');
            return response;
        }

        try {
            validateDeploymentPlanForComparison(comparisonId, deploymentPlanId);
        } catch (AuraHandledException e) {
            response.put('message', e.getMessage());
            return response;
        }

        String manifestReadJson;
        String sessionReadJson;
        try {
            manifestReadJson = LwcMergeController.getLwcMergeManifest(
                comparisonId,
                deploymentPlanId,
                lwcMergeSessionId.trim()
            );
            sessionReadJson = LwcMergeController.getLwcMergeSession(
                comparisonId,
                deploymentPlanId,
                lwcMergeSessionId.trim()
            );
        } catch (AuraHandledException e) {
            response.put('message', e.getMessage());
            return response;
        } catch (Exception e) {
            response.put(
                'message',
                'Unable to retrieve authoritative LWC merge state.'
            );
            return response;
        }

        response.put('success', true);
        response.put('message', null);
        response.put('manifestReadJson', manifestReadJson);
        response.put('sessionReadJson', sessionReadJson);
        return response;
    }

    @TestVisible
    public static Map<String, Object> persistLwcMergeManifestFromBackendReads(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId,
        String manifestReadJson,
        String sessionReadJson
    ) {
        Map<String, Object> response = new Map<String, Object>{
            'success' => false,
            'message' => 'Unable to save LWC merge manifest.',
            'gitMutationPerformed' => false
        };

        ManifestPersistBuildResult built = buildLwcManifestEnvelopeFromBackend(
            comparisonId,
            deploymentPlanId,
            lwcMergeSessionId,
            manifestReadJson,
            sessionReadJson
        );
        if (!built.success) {
            response.put('message', built.errorMessage);
            response.put('code', built.errorCode);
            return response;
        }

        Map<String, Object> persistResult = persistValidatedLwcManifestEnvelope(
            deploymentPlanId,
            built.envelopeJson
        );
        persistResult.put('gitMutationPerformed', false);
        return persistResult;
    }

    /**
     * Test-only direct persist of a validated envelope (no backend callout).
     */
    @TestVisible
    private static Map<String, Object> persistValidatedLwcManifestEnvelopeForTest(
        Id comparisonId,
        Id deploymentPlanId,
        String envelopeJson
    ) {
        if (comparisonId == null || deploymentPlanId == null) {
            Map<String, Object> response = new Map<String, Object>{
                'success' => false,
                'message' => 'comparisonId and deploymentPlanId are required.'
            };
            return response;
        }
        try {
            validateDeploymentPlanForComparison(comparisonId, deploymentPlanId);
        } catch (AuraHandledException e) {
            Map<String, Object> response = new Map<String, Object>{
                'success' => false,
                'message' => e.getMessage()
            };
            return response;
        }
        Map<String, Object> envelopeCheck = validateLwcManifestEnvelope(
            comparisonId,
            deploymentPlanId,
            envelopeJson
        );
        if (!(Boolean) envelopeCheck.get('success')) {
            return envelopeCheck;
        }
        Map<String, Object> result = persistValidatedLwcManifestEnvelope(
            deploymentPlanId,
            (String) envelopeCheck.get('sanitizedJson')
        );
        result.put('gitMutationPerformed', false);
        return result;
    }

    private class ManifestPersistBuildResult {
        Boolean success = false;
        String errorMessage;
        String errorCode;
        String envelopeJson;
    }

    @TestVisible
    private static ManifestPersistBuildResult buildLwcManifestEnvelopeFromBackend(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId,
        String manifestReadJson,
        String sessionReadJson
    ) {
        ManifestPersistBuildResult result = new ManifestPersistBuildResult();

        Map<String, Object> manifestPayload = parseBackendJsonPayload(
            manifestReadJson
        );
        if (manifestPayload == null) {
            result.errorMessage =
                'Manifest read response was not valid JSON.';
            result.errorCode = 'INVALID_BACKEND_RESPONSE';
            return result;
        }
        if (isBackendFailure(manifestPayload)) {
            result.errorMessage = backendFailureMessage(manifestPayload);
            result.errorCode = stringValue(manifestPayload.get('code'));
            return result;
        }

        Map<String, Object> sessionPayload = parseBackendJsonPayload(
            sessionReadJson
        );
        if (sessionPayload == null) {
            result.errorMessage =
                'Session read response was not valid JSON.';
            result.errorCode = 'INVALID_BACKEND_RESPONSE';
            return result;
        }
        if (isBackendFailure(sessionPayload)) {
            result.errorMessage = backendFailureMessage(sessionPayload);
            result.errorCode = stringValue(sessionPayload.get('code'));
            return result;
        }

        String responseSessionId = stringValue(
            manifestPayload.get('lwcMergeSessionId')
        );
        if (String.isBlank(responseSessionId)) {
            responseSessionId = stringValue(
                sessionPayload.get('lwcMergeSessionId')
            );
        }
        if (responseSessionId != lwcMergeSessionId) {
            result.errorMessage = 'Backend session id did not match request.';
            result.errorCode = 'CORRELATION_MISMATCH';
            return result;
        }

        Object rawManifest = manifestPayload.get('manifest');
        if (!(rawManifest instanceof Map<String, Object>)) {
            result.errorMessage =
                'Backend did not return a sealed manifest payload.';
            result.errorCode = 'INVALID_MANIFEST';
            return result;
        }

        Map<String, Object> sealedManifest = stripSensitiveJsonFields(
            (Map<String, Object>) rawManifest
        );
        ManifestStructureValidation manifestValidation =
            validateSealedLwcManifestStructure(
                sealedManifest,
                comparisonId,
                deploymentPlanId,
                lwcMergeSessionId
            );
        if (!manifestValidation.success) {
            result.errorMessage = manifestValidation.message;
            result.errorCode = manifestValidation.code;
            return result;
        }

        Object rawPublication = sessionPayload.get('publication');
        Map<String, Object> publicationEvidence = stripSensitiveJsonFields(
            rawPublication instanceof Map<String, Object>
                ? (Map<String, Object>) rawPublication
                : new Map<String, Object>()
        );

        Map<String, Object> gitWorkspaceStatus = null;
        if (sessionPayload.get('gitWorkspaceStatus') instanceof Map<String, Object>) {
            gitWorkspaceStatus = stripSensitiveJsonFields(
                (Map<String, Object>) sessionPayload.get('gitWorkspaceStatus')
            );
        }
        String preparedSourceCommitSha = resolvePreparedSourceFromSessionPayload(
            sessionPayload,
            publicationEvidence,
            gitWorkspaceStatus
        );
        Boolean simplifiedHandoff =
            gitWorkspaceStatus != null &&
            gitWorkspaceStatus.get('remoteVerificationSucceeded') == true &&
            gitWorkspaceStatus.get('historicalResponseOnly') != true;

        Map<String, Object> envelope = new Map<String, Object>{
            'schemaVersion' => LWC_MANIFEST_PERSISTENCE_SCHEMA_VERSION,
            'persistedAt' => Datetime.now().formatGmt(
                'yyyy-MM-dd\'T\'HH:mm:ss.SSS\'Z\''
            ),
            'lwcMergeSessionId' => lwcMergeSessionId,
            'comparisonId' => String.valueOf(comparisonId),
            'deploymentPlanId' => String.valueOf(deploymentPlanId),
            'lwcManifestId' => manifestValidation.lwcManifestId,
            'sealedManifest' => sealedManifest,
            'publicationEvidence' => publicationEvidence,
            'authoritativeBackendRead' => true,
            'gitWorkspaceStatus' => gitWorkspaceStatus,
            'preparedSourceCommitSha' => preparedSourceCommitSha,
            'simplifiedGitWorkspaceHandoff' => simplifiedHandoff
        };

        String envelopeJson = JSON.serialize(envelope);
        Map<String, Object> envelopeValidation = validateLwcManifestEnvelope(
            comparisonId,
            deploymentPlanId,
            envelopeJson
        );
        if (!(Boolean) envelopeValidation.get('success')) {
            result.errorMessage = (String) envelopeValidation.get('message');
            result.errorCode = (String) envelopeValidation.get('code');
            return result;
        }

        result.success = true;
        result.envelopeJson = (String) envelopeValidation.get('sanitizedJson');
        return result;
    }

    @TestVisible
    private static String resolvePreparedSourceFromSessionPayload(
        Map<String, Object> sessionPayload,
        Map<String, Object> publicationEvidence,
        Map<String, Object> gitWorkspaceStatus
    ) {
        List<String> candidates = new List<String>();
        if (gitWorkspaceStatus != null) {
            candidates.add(stringValue(gitWorkspaceStatus.get('publishedCommitSha')));
            candidates.add(stringValue(gitWorkspaceStatus.get('observedRemoteHeadSha')));
        }
        if (publicationEvidence != null) {
            String publishState = stringValue(publicationEvidence.get('publishState'));
            if (publishState == 'NO_CHANGES') {
                candidates.add(
                    stringValue(publicationEvidence.get('observedRemoteHeadSha'))
                );
            } else {
                candidates.add(
                    stringValue(publicationEvidence.get('publishedCommitSha'))
                );
            }
        }
        candidates.add(stringValue(sessionPayload.get('preparedSourceCommitSha')));
        for (String candidate : candidates) {
            if (isValidGitCommitSha40(candidate)) {
                return candidate.toLowerCase();
            }
        }
        return null;
    }

    @TestVisible
    private static Boolean isValidGitCommitSha40(String value) {
        String normalized = String.valueOf(value == null ? '' : value).trim();
        return normalized.length() == 40 && normalized.replaceAll('[^a-fA-F0-9]', '').length() == 40;
    }

    private class ManifestStructureValidation {
        Boolean success = false;
        String message;
        String code;
        String lwcManifestId;
    }

    private static ManifestStructureValidation validateSealedLwcManifestStructure(
        Map<String, Object> manifest,
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId
    ) {
        ManifestStructureValidation result = new ManifestStructureValidation();

        if (manifest == null || manifest.isEmpty()) {
            result.message = 'Sealed manifest is required.';
            result.code = 'INVALID_MANIFEST';
            return result;
        }

        Integer schemaVersion = integerValue(manifest.get('schemaVersion'));
        if (
            schemaVersion == null ||
            schemaVersion != LWC_BACKEND_MANIFEST_SCHEMA_VERSION
        ) {
            result.message = 'Unsupported sealed manifest schemaVersion.';
            result.code = 'INVALID_MANIFEST';
            return result;
        }

        String lwcManifestId = stringValue(manifest.get('lwcManifestId'));
        if (String.isBlank(lwcManifestId)) {
            result.message = 'lwcManifestId is required.';
            result.code = 'INVALID_MANIFEST';
            return result;
        }

        String integrityDigest = stringValue(manifest.get('integrityDigest'));
        if (String.isBlank(integrityDigest)) {
            result.message = 'integrityDigest is required.';
            result.code = 'INVALID_MANIFEST';
            return result;
        }

        if (
            stringValue(manifest.get('lwcMergeSessionId')) != lwcMergeSessionId
        ) {
            result.message = 'Sealed manifest session id mismatch.';
            result.code = 'CORRELATION_MISMATCH';
            return result;
        }

        if (
            stringValue(manifest.get('comparisonId')) !=
            String.valueOf(comparisonId)
        ) {
            result.message = 'Sealed manifest comparison id mismatch.';
            result.code = 'CORRELATION_MISMATCH';
            return result;
        }

        if (
            stringValue(manifest.get('deploymentPlanId')) !=
            String.valueOf(deploymentPlanId)
        ) {
            result.message = 'Sealed manifest deployment plan id mismatch.';
            result.code = 'CORRELATION_MISMATCH';
            return result;
        }

        Object bundles = manifest.get('bundles');
        if (!(bundles instanceof List<Object>)) {
            result.message = 'Sealed manifest bundles are required.';
            result.code = 'INVALID_MANIFEST';
            return result;
        }

        result.success = true;
        result.lwcManifestId = lwcManifestId;
        return result;
    }

    private static Map<String, Object> validateLwcManifestEnvelope(
        Id comparisonId,
        Id deploymentPlanId,
        String envelopeJson
    ) {
        Map<String, Object> response = new Map<String, Object>{
            'success' => false,
            'message' => 'LWC manifest envelope is invalid.'
        };

        if (String.isBlank(envelopeJson)) {
            response.put('message', 'Manifest envelope JSON is required.');
            return response;
        }

        Map<String, Object> envelope;
        try {
            envelope = (Map<String, Object>) JSON.deserializeUntyped(
                envelopeJson
            );
        } catch (Exception e) {
            response.put('message', 'Manifest envelope JSON is not valid.');
            response.put('code', 'INVALID_JSON');
            return response;
        }

        Integer schemaVersion = integerValue(envelope.get('schemaVersion'));
        if (
            schemaVersion == null ||
            schemaVersion != LWC_MANIFEST_PERSISTENCE_SCHEMA_VERSION
        ) {
            response.put('message', 'Unsupported envelope schemaVersion.');
            response.put('code', 'INVALID_MANIFEST');
            return response;
        }

        if (
            stringValue(envelope.get('comparisonId')) !=
            String.valueOf(comparisonId)
        ) {
            response.put('message', 'Envelope comparison id mismatch.');
            response.put('code', 'CORRELATION_MISMATCH');
            return response;
        }

        if (
            stringValue(envelope.get('deploymentPlanId')) !=
            String.valueOf(deploymentPlanId)
        ) {
            response.put('message', 'Envelope deployment plan id mismatch.');
            response.put('code', 'CORRELATION_MISMATCH');
            return response;
        }

        Object sealedObj = envelope.get('sealedManifest');
        if (!(sealedObj instanceof Map<String, Object>)) {
            response.put('message', 'sealedManifest is required.');
            response.put('code', 'INVALID_MANIFEST');
            return response;
        }

        ManifestStructureValidation manifestValidation =
            validateSealedLwcManifestStructure(
                (Map<String, Object>) sealedObj,
                comparisonId,
                deploymentPlanId,
                stringValue(envelope.get('lwcMergeSessionId'))
            );
        if (!manifestValidation.success) {
            response.put('message', manifestValidation.message);
            response.put('code', manifestValidation.code);
            return response;
        }

        Map<String, Object> sanitized = stripSensitiveJsonFields(envelope);
        response.put('success', true);
        response.put('message', null);
        response.put('sanitizedJson', JSON.serialize(sanitized));
        return response;
    }

    private static Map<String, Object> persistValidatedLwcManifestEnvelope(
        Id deploymentPlanId,
        String envelopeJson
    ) {
        Map<String, Object> response = new Map<String, Object>{
            'success' => false,
            'message' => 'Unable to save LWC merge manifest.'
        };

        if (deploymentPlanId == null) {
            response.put('message', 'deploymentPlanId is required.');
            return response;
        }
        if (String.isBlank(envelopeJson)) {
            response.put('message', 'Manifest envelope JSON is required.');
            return response;
        }

        Integer payloadLength = envelopeJson.length();
        if (payloadLength > MAX_INLINE_SNAPSHOT_JSON_LENGTH) {
            return persistChunkedLwcManifest(deploymentPlanId, envelopeJson);
        }

        try {
            update new Deployment_Plan__c(
                Id = deploymentPlanId,
                LWC_Merge_Manifest_JSON__c = envelopeJson
            );
            deleteChunksForType(
                deploymentPlanId,
                SnapshotType.LWC_MERGE_MANIFEST,
                null
            );
            response.put('success', true);
            response.put('message', null);
            response.put('storageMode', 'INLINE');
            response.put('charLength', payloadLength);
            return response;
        } catch (Exception e) {
            System.debug(
                LoggingLevel.ERROR,
                'DeploymentPlanController.persistValidatedLwcManifestEnvelope failed: ' +
                e.getMessage()
            );
            response.put('message', e.getMessage());
            return response;
        }
    }

    private static Map<String, Object> persistChunkedLwcManifest(
        Id deploymentPlanId,
        String envelopeJson
    ) {
        Map<String, Object> response = new Map<String, Object>{
            'success' => false,
            'message' => 'Unable to save LWC merge manifest.'
        };

        String snapshotKey = EncodingUtil.convertToHex(
            Crypto.generateAesKey(128)
        );
        if (snapshotKey.length() > 36) {
            snapshotKey = snapshotKey.substring(0, 36);
        }

        List<String> chunks = splitIntoChunks(
            envelopeJson,
            SNAPSHOT_CHUNK_SIZE
        );
        Integer totalChunks = chunks.size();
        String typeName = snapshotTypeName(SnapshotType.LWC_MERGE_MANIFEST);
        Datetime completedAt = Datetime.now();

        List<Deployment_Plan_Snapshot__c> rows =
            new List<Deployment_Plan_Snapshot__c>();
        for (Integer i = 0; i < totalChunks; i++) {
            rows.add(
                new Deployment_Plan_Snapshot__c(
                    Deployment_Plan__c = deploymentPlanId,
                    Snapshot_Type__c = typeName,
                    Snapshot_Status__c = SNAPSHOT_STATUS_COMPLETE,
                    Snapshot_Key__c = snapshotKey,
                    Chunk_Number__c = i + 1,
                    Total_Chunks__c = totalChunks,
                    Payload_Chunk__c = chunks[i],
                    Completed_At__c = completedAt
                )
            );
        }

        try {
            insert rows;
        } catch (Exception insertError) {
            deleteChunksByKey(
                deploymentPlanId,
                SnapshotType.LWC_MERGE_MANIFEST,
                snapshotKey
            );
            response.put('message', insertError.getMessage());
            return response;
        }

        try {
            update new Deployment_Plan__c(
                Id = deploymentPlanId,
                LWC_Merge_Manifest_JSON__c = null
            );
        } catch (Exception planError) {
            deleteChunksByKey(
                deploymentPlanId,
                SnapshotType.LWC_MERGE_MANIFEST,
                snapshotKey
            );
            response.put('message', planError.getMessage());
            return response;
        }

        deleteChunksForType(
            deploymentPlanId,
            SnapshotType.LWC_MERGE_MANIFEST,
            snapshotKey
        );

        response.put('success', true);
        response.put('message', null);
        response.put('storageMode', 'CHUNKED');
        response.put('charLength', envelopeJson.length());
        return response;
    }

    private static String resolveLwcMergeManifestJson(
        Id deploymentPlanId,
        String inlineJson
    ) {
        if (String.isNotBlank(inlineJson)) {
            return inlineJson;
        }
        return reconstructChunkedSnapshot(
            deploymentPlanId,
            SnapshotType.LWC_MERGE_MANIFEST
        );
    }

    private static void validateDeploymentPlanForComparison(
        Id comparisonId,
        Id deploymentPlanId
    ) {
        if (comparisonId == null) {
            throw new AuraHandledException('comparisonId is required.');
        }
        if (deploymentPlanId == null) {
            throw new AuraHandledException('deploymentPlanId is required.');
        }

        List<Deployment_Plan__c> plans = [
            SELECT Id, Metadata_Comparison__c
            FROM Deployment_Plan__c
            WHERE Id = :deploymentPlanId
            LIMIT 1
        ];

        if (plans.isEmpty()) {
            throw new AuraHandledException('Deployment Plan was not found.');
        }

        if (plans[0].Metadata_Comparison__c != comparisonId) {
            throw new AuraHandledException(
                'Deployment Plan does not belong to the selected comparison.'
            );
        }
    }

    private static Map<String, Object> parseBackendJsonPayload(String json) {
        if (String.isBlank(json)) {
            return null;
        }
        try {
            return (Map<String, Object>) System.JSON.deserializeUntyped(json);
        } catch (Exception e) {
            return null;
        }
    }

    private static Boolean isBackendFailure(Map<String, Object> payload) {
        Object success = payload.get('success');
        if (success == true) {
            return false;
        }
        if (success == false) {
            return true;
        }
        return payload.containsKey('error') || payload.containsKey('code');
    }

    private static String backendFailureMessage(Map<String, Object> payload) {
        String error = stringValue(payload.get('error'));
        if (String.isNotBlank(error)) {
            return error;
        }
        String message = stringValue(payload.get('message'));
        if (String.isNotBlank(message)) {
            return message;
        }
        return 'Backend response did not include authoritative manifest data.';
    }

    private static Map<String, Object> stripSensitiveJsonFields(
        Map<String, Object> node
    ) {
        if (node == null) {
            return new Map<String, Object>();
        }
        Map<String, Object> copy = new Map<String, Object>();
        for (String key : node.keySet()) {
            if (LWC_SENSITIVE_JSON_KEYS.contains(key)) {
                continue;
            }
            Object value = node.get(key);
            if (value instanceof Map<String, Object>) {
                copy.put(
                    key,
                    stripSensitiveJsonFields((Map<String, Object>) value)
                );
            } else if (value instanceof List<Object>) {
                copy.put(key, stripSensitiveList((List<Object>) value));
            } else {
                copy.put(key, value);
            }
        }
        return copy;
    }

    private static List<Object> stripSensitiveList(List<Object> values) {
        List<Object> copy = new List<Object>();
        if (values == null) {
            return copy;
        }
        for (Object item : values) {
            if (item instanceof Map<String, Object>) {
                copy.add(
                    stripSensitiveJsonFields((Map<String, Object>) item)
                );
            } else if (item instanceof List<Object>) {
                copy.add(stripSensitiveList((List<Object>) item));
            } else {
                copy.add(item);
            }
        }
        return copy;
    }

    private static Integer integerValue(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Integer) {
            return (Integer) value;
        }
        if (value instanceof Long) {
            return Integer.valueOf(String.valueOf(value));
        }
        if (value instanceof Decimal) {
            return ((Decimal) value).intValue();
        }
        try {
            return Integer.valueOf(String.valueOf(value));
        } catch (Exception e) {
            return null;
        }
    }

    private enum SnapshotType {
        REVIEW,
        SOURCE_VALIDATION,
        DEPLOYMENT_VALIDATION,
        LWC_MERGE_MANIFEST
    }

    private static Map<String, Object> saveSnapshot(
        Id deploymentPlanId,
        String snapshotJson,
        String status,
        SnapshotType snapshotType
    ) {
        Map<String, Object> response = new Map<String, Object>{
            'success' => false,
            'message' => 'Unable to save deployment plan snapshot.'
        };

        if (deploymentPlanId == null) {
            response.put('message', 'Deployment Plan Id is required.');
            return response;
        }

        if (String.isBlank(snapshotJson)) {
            response.put('message', 'Snapshot JSON is required.');
            return response;
        }

        Integer payloadLength = snapshotJson.length();
        System.debug(
            LoggingLevel.INFO,
            'DeploymentPlanController.saveSnapshot type=' +
            snapshotTypeName(snapshotType) +
            ' charLength=' +
            payloadLength
        );

        List<Deployment_Plan__c> plans = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Id = :deploymentPlanId
            LIMIT 1
        ];

        if (plans.isEmpty()) {
            response.put('message', 'Deployment Plan was not found.');
            return response;
        }

        Datetime completedAt = Datetime.now();
        String normalizedStatus =
            String.isBlank(status) ? 'COMPLETED' : status.trim();

        try {
            if (payloadLength <= MAX_INLINE_SNAPSHOT_JSON_LENGTH) {
                persistInlineSnapshot(
                    deploymentPlanId,
                    snapshotJson,
                    normalizedStatus,
                    completedAt,
                    snapshotType
                );
            } else {
                persistChunkedSnapshot(
                    deploymentPlanId,
                    snapshotJson,
                    normalizedStatus,
                    completedAt,
                    snapshotType
                );
            }

            response.put('success', true);
            response.put('message', null);
            response.put('completedAt', completedAt);
            response.put('charLength', payloadLength);
            response.put(
                'storageMode',
                payloadLength <= MAX_INLINE_SNAPSHOT_JSON_LENGTH
                    ? 'INLINE'
                    : 'CHUNKED'
            );
            return response;
        } catch (Exception e) {
            System.debug(
                LoggingLevel.ERROR,
                'DeploymentPlanController.saveSnapshot failed: ' +
                e.getMessage()
            );
            response.put('message', e.getMessage());
            return response;
        }
    }

    private static void persistInlineSnapshot(
        Id deploymentPlanId,
        String snapshotJson,
        String normalizedStatus,
        Datetime completedAt,
        SnapshotType snapshotType
    ) {
        Deployment_Plan__c plan = new Deployment_Plan__c(
            Id = deploymentPlanId
        );
        applyPlanSnapshotFields(
            plan,
            snapshotJson,
            normalizedStatus,
            completedAt,
            snapshotType
        );
        update plan;
        deleteChunksForType(deploymentPlanId, snapshotType, null);
    }

    private static void persistChunkedSnapshot(
        Id deploymentPlanId,
        String snapshotJson,
        String normalizedStatus,
        Datetime completedAt,
        SnapshotType snapshotType
    ) {
        String snapshotKey = EncodingUtil.convertToHex(
            Crypto.generateAesKey(128)
        );
        if (snapshotKey.length() > 36) {
            snapshotKey = snapshotKey.substring(0, 36);
        }

        List<String> chunks = splitIntoChunks(
            snapshotJson,
            SNAPSHOT_CHUNK_SIZE
        );
        Integer totalChunks = chunks.size();
        String typeName = snapshotTypeName(snapshotType);

        List<Deployment_Plan_Snapshot__c> rows =
            new List<Deployment_Plan_Snapshot__c>();

        for (Integer i = 0; i < totalChunks; i++) {
            rows.add(
                new Deployment_Plan_Snapshot__c(
                    Deployment_Plan__c = deploymentPlanId,
                    Snapshot_Type__c = typeName,
                    Snapshot_Status__c = SNAPSHOT_STATUS_COMPLETE,
                    Snapshot_Key__c = snapshotKey,
                    Chunk_Number__c = i + 1,
                    Total_Chunks__c = totalChunks,
                    Payload_Chunk__c = chunks[i],
                    Completed_At__c = completedAt
                )
            );
        }

        try {
            insert rows;
        } catch (Exception insertError) {
            deleteChunksByKey(deploymentPlanId, snapshotType, snapshotKey);
            throw insertError;
        }

        // Mark plan status only after all chunks exist. Clear inline JSON.
        Deployment_Plan__c plan = new Deployment_Plan__c(
            Id = deploymentPlanId
        );
        applyPlanSnapshotFields(
            plan,
            null,
            normalizedStatus,
            completedAt,
            snapshotType
        );
        try {
            update plan;
        } catch (Exception planError) {
            deleteChunksByKey(deploymentPlanId, snapshotType, snapshotKey);
            throw planError;
        }

        deleteChunksForType(deploymentPlanId, snapshotType, snapshotKey);
    }

    private static void applyPlanSnapshotFields(
        Deployment_Plan__c plan,
        String snapshotJson,
        String normalizedStatus,
        Datetime completedAt,
        SnapshotType snapshotType
    ) {
        switch on snapshotType {
            when REVIEW {
                plan.Latest_Review_JSON__c = snapshotJson;
                plan.Latest_Review_Status__c = truncateStatus(normalizedStatus);
                plan.Latest_Review_Completed_At__c = completedAt;
            }
            when SOURCE_VALIDATION {
                plan.Latest_Source_Validation_JSON__c = snapshotJson;
                plan.Latest_Source_Validation_Status__c =
                    truncateStatus(normalizedStatus);
                plan.Latest_Source_Validation_Completed_At__c = completedAt;
            }
            when DEPLOYMENT_VALIDATION {
                plan.Latest_Deployment_Validation_JSON__c = snapshotJson;
                plan.Latest_Deployment_Validation_Status__c =
                    truncateStatus(normalizedStatus);
                plan.Latest_Deploy_Val_Completed_At__c = completedAt;
            }
        }
    }

    private static String resolveSnapshotJson(
        Id deploymentPlanId,
        SnapshotType snapshotType,
        String inlineJson
    ) {
        if (String.isNotBlank(inlineJson)) {
            return inlineJson;
        }
        return reconstructChunkedSnapshot(deploymentPlanId, snapshotType);
    }

    private static String reconstructChunkedSnapshot(
        Id deploymentPlanId,
        SnapshotType snapshotType
    ) {
        String typeName = snapshotTypeName(snapshotType);

        List<Deployment_Plan_Snapshot__c> rows = [
            SELECT
                Payload_Chunk__c,
                Chunk_Number__c,
                Total_Chunks__c,
                Snapshot_Key__c,
                Completed_At__c
            FROM Deployment_Plan_Snapshot__c
            WHERE Deployment_Plan__c = :deploymentPlanId
            AND Snapshot_Type__c = :typeName
            AND Snapshot_Status__c = :SNAPSHOT_STATUS_COMPLETE
            ORDER BY Completed_At__c DESC, Chunk_Number__c ASC
        ];

        if (rows.isEmpty()) {
            return null;
        }

        String latestKey = rows[0].Snapshot_Key__c;
        Integer expectedTotal = rows[0].Total_Chunks__c == null
            ? null
            : Integer.valueOf(rows[0].Total_Chunks__c);

        if (String.isBlank(latestKey) || expectedTotal == null || expectedTotal < 1) {
            return null;
        }

        Map<Integer, String> chunkByNumber = new Map<Integer, String>();
        for (Deployment_Plan_Snapshot__c row : rows) {
            if (row.Snapshot_Key__c != latestKey) {
                continue;
            }
            if (row.Chunk_Number__c == null) {
                continue;
            }
            Integer chunkNumber = Integer.valueOf(row.Chunk_Number__c);
            if (!chunkByNumber.containsKey(chunkNumber)) {
                chunkByNumber.put(chunkNumber, row.Payload_Chunk__c);
            }
        }

        if (chunkByNumber.size() != expectedTotal) {
            System.debug(
                LoggingLevel.ERROR,
                'Incomplete snapshot chunks for plan=' +
                deploymentPlanId +
                ' type=' +
                typeName +
                ' expected=' +
                expectedTotal +
                ' actual=' +
                chunkByNumber.size()
            );
            return null;
        }

        List<String> ordered = new List<String>();
        for (Integer i = 1; i <= expectedTotal; i++) {
            if (!chunkByNumber.containsKey(i)) {
                return null;
            }
            ordered.add(
                chunkByNumber.get(i) == null ? '' : chunkByNumber.get(i)
            );
        }

        String reconstructed = String.join(ordered, '');
        if (String.isBlank(reconstructed)) {
            return null;
        }

        // Validate JSON shape before returning for hydration.
        try {
            JSON.deserializeUntyped(reconstructed);
        } catch (Exception parseError) {
            System.debug(
                LoggingLevel.ERROR,
                'Reconstructed snapshot JSON invalid for plan=' +
                deploymentPlanId +
                ' type=' +
                typeName
            );
            return null;
        }

        return reconstructed;
    }

    private static List<String> splitIntoChunks(
        String payload,
        Integer chunkSize
    ) {
        List<String> chunks = new List<String>();
        if (String.isBlank(payload)) {
            return chunks;
        }

        Integer startIndex = 0;
        Integer payloadLength = payload.length();
        while (startIndex < payloadLength) {
            Integer endIndex = Math.min(startIndex + chunkSize, payloadLength);
            chunks.add(payload.substring(startIndex, endIndex));
            startIndex = endIndex;
        }
        return chunks;
    }

    private static void deleteChunksForType(
        Id deploymentPlanId,
        SnapshotType snapshotType,
        String keepSnapshotKey
    ) {
        String typeName = snapshotTypeName(snapshotType);
        List<Deployment_Plan_Snapshot__c> stale;

        if (String.isBlank(keepSnapshotKey)) {
            stale = [
                SELECT Id
                FROM Deployment_Plan_Snapshot__c
                WHERE Deployment_Plan__c = :deploymentPlanId
                AND Snapshot_Type__c = :typeName
            ];
        } else {
            stale = [
                SELECT Id
                FROM Deployment_Plan_Snapshot__c
                WHERE Deployment_Plan__c = :deploymentPlanId
                AND Snapshot_Type__c = :typeName
                AND Snapshot_Key__c != :keepSnapshotKey
            ];
        }

        if (!stale.isEmpty()) {
            delete stale;
        }
    }

    private static void deleteChunksByKey(
        Id deploymentPlanId,
        SnapshotType snapshotType,
        String snapshotKey
    ) {
        if (String.isBlank(snapshotKey)) {
            return;
        }
        String typeName = snapshotTypeName(snapshotType);
        List<Deployment_Plan_Snapshot__c> rows = [
            SELECT Id
            FROM Deployment_Plan_Snapshot__c
            WHERE Deployment_Plan__c = :deploymentPlanId
            AND Snapshot_Type__c = :typeName
            AND Snapshot_Key__c = :snapshotKey
        ];
        if (!rows.isEmpty()) {
            delete rows;
        }
    }

    private static String snapshotTypeName(SnapshotType snapshotType) {
        switch on snapshotType {
            when REVIEW {
                return 'REVIEW';
            }
            when SOURCE_VALIDATION {
                return 'SOURCE_VALIDATION';
            }
            when DEPLOYMENT_VALIDATION {
                return 'DEPLOYMENT_VALIDATION';
            }
            when LWC_MERGE_MANIFEST {
                return 'LWC_MERGE_MANIFEST';
            }
        }
        return null;
    }

    private static String truncateStatus(String status) {
        if (status == null) {
            return null;
        }
        return status.length() > 80 ? status.substring(0, 80) : status;
    }

    public class DeploymentPlanState {
        @AuraEnabled public Id deploymentPlanId;
        @AuraEnabled public String latestReviewJson;
        @AuraEnabled public String latestReviewStatus;
        @AuraEnabled public Datetime latestReviewCompletedAt;
        @AuraEnabled public String latestSourceValidationJson;
        @AuraEnabled public String latestSourceValidationStatus;
        @AuraEnabled public Datetime latestSourceValidationCompletedAt;
        @AuraEnabled public String latestDeploymentValidationJson;
        @AuraEnabled public String latestDeploymentValidationStatus;
        @AuraEnabled public Datetime latestDeploymentValidationCompletedAt;
        @AuraEnabled public String latestApexMergeManifestJson;
        @AuraEnabled public String latestLwcMergeManifestJson;
    }


@AuraEnabled
public static void analyzeDependencies(
    Id deploymentPlanId
) {

    List<Deployment_Item__c> items = [

        SELECT
            Id,
            Metadata_Type__c,
            File_Name__c,
            File_Path__c

        FROM Deployment_Item__c

        WHERE Deployment_Plan__c =
            :deploymentPlanId

    ];

    for(
        Deployment_Item__c item :
        items
    ) {

        if(
            item.Metadata_Type__c ==
            'ApexClass'
        ) {

            String testClass1 =
                item.File_Name__c.replace('.cls', '') +
                'Test';

            String testClass2 =
                'Test' +
                item.File_Name__c.replace('.cls', '');

            Integer countClasses = [

                SELECT Count()

                FROM ApexClass

                WHERE Name = :testClass1
                OR Name = :testClass2

            ];

            Boolean hasTestClass =
                countClasses > 0;

            DependencyReviewResult result =
                new DependencyReviewResult();

            if(hasTestClass) {

                result.status = 'Ready';

                result.validations.add(
                    'Test Class Found'
                );

            }
            else {

                result.status = 'Blocked';

                result.validations.add(
                    'No Test Class Found'
                );

            }

            result.dependencies.add(
                'Apex Class Review'
            );

            item.Dependency_Source__c =

                String.join(
                    result.dependencies,
                    ', '
                );

            item.Dependency_Count__c =

                result.dependencies.size();

            item.Validation_Status__c =

                result.status;

            item.Validation_Result__c =

                String.join(
                    result.validations,
                    ', '
                );

            item.Coverage_Percentage__c =

                result.coveragePercentage;

        }
        else {

            item.Dependency_Source__c =
                'Dependency analysis pending';

            item.Dependency_Count__c =
                0;

        }

    }

    if(!items.isEmpty()) {

        update items;

    }

}

@AuraEnabled
public static void validateDeploymentPlan(
    Id deploymentPlanId
) {

    List<Deployment_Item__c> items = [

        SELECT
            Id,
            File_Name__c,
            Metadata_Type__c

        FROM Deployment_Item__c

        WHERE Deployment_Plan__c =
            :deploymentPlanId

    ];

    List<Deployment_Item__c> itemsToUpdate =
        new List<Deployment_Item__c>();

    for(
    Deployment_Item__c item :
    items
) {

    item.Validation_Status__c =
        'Ready';

    item.Validation_Result__c =
        'Test';

    item.Dependency_Count__c =
        0;

    itemsToUpdate.add(item);

}

    if(
        !itemsToUpdate.isEmpty()
    ) {

        update itemsToUpdate;

    }

}

}