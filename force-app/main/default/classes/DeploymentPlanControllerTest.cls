/**
 * Unit tests for Deployment Plan create/read and Stage 4/5 snapshot persistence.
 */
@IsTest
private class DeploymentPlanControllerTest {

    private static Connected_Org__c createOrg(String nameSuffix) {
        Connected_Org__c orgRec = new Connected_Org__c(
            Name = 'Org ' + nameSuffix,
            Display_Name__c = 'Org ' + nameSuffix,
            Org_ID__c = '00D' + nameSuffix,
            Instance_URL__c = 'https://example' + nameSuffix + '.my.salesforce.com',
            Refresh_Token__c = 'token-' + nameSuffix,
            Active__c = true
        );
        insert orgRec;
        return orgRec;
    }

    private static Metadata_Comparison__c createComparison(
        Connected_Org__c sourceOrg,
        Connected_Org__c destOrg,
        String name
    ) {
        Metadata_Comparison__c comparison = new Metadata_Comparison__c(
            Name = name,
            Source_Org__c = sourceOrg.Id,
            Destination_Org__c = destOrg.Id
        );
        insert comparison;
        return comparison;
    }

    private static Deployment_Plan__c createPlan(
        Id comparisonId,
        Id sourceOrgId,
        Id destOrgId,
        String name
    ) {
        Deployment_Plan__c plan = new Deployment_Plan__c(
            Name = name,
            Metadata_Comparison__c = comparisonId,
            Source_Org__c = sourceOrgId,
            Destination_Org__c = destOrgId,
            Status__c = 'Draft',
            Selected_Count__c = 0,
            Dependency_Count__c = 0
        );
        insert plan;
        return plan;
    }

    private static void setPlanCreatedDate(
        Deployment_Plan__c plan,
        Datetime createdAt
    ) {
        Test.setCreatedDate(plan.Id, createdAt);
    }

    private static Map<String, String> deploymentStatusByPath(Id planId) {
        Map<String, String> statusByPath = new Map<String, String>();
        for (Deployment_Item__c item : [
            SELECT File_Path__c, Deployment_Status__c
            FROM Deployment_Item__c
            WHERE Deployment_Plan__c = :planId
        ]) {
            statusByPath.put(item.File_Path__c, item.Deployment_Status__c);
        }
        return statusByPath;
    }

    private static Map<String, String> deploymentStatusByFileName(Id planId) {
        Map<String, String> statusByName = new Map<String, String>();
        for (Deployment_Item__c item : [
            SELECT File_Name__c, Deployment_Status__c
            FROM Deployment_Item__c
            WHERE Deployment_Plan__c = :planId
        ]) {
            statusByName.put(item.File_Name__c, item.Deployment_Status__c);
        }
        return statusByName;
    }

    private static Comparison_Result__c createComparisonResult(
        Id comparisonId,
        String fileName,
        String filePath,
        String metadataType,
        Boolean selected
    ) {
        Comparison_Result__c result = new Comparison_Result__c(
            Name = fileName,
            Metadata_Comparison__c = comparisonId,
            Metadata_Type__c = metadataType,
            File_Name__c = fileName,
            File_Path__c = filePath,
            Change_Type__c = 'MODIFIED',
            Selected_For_Deployment__c = selected
        );
        insert result;
        return result;
    }

    private static Deployment_Item__c createDeploymentItem(
        Id planId,
        Id comparisonResultId,
        String fileName,
        String filePath,
        String metadataType,
        String status
    ) {
        Deployment_Item__c item = new Deployment_Item__c(
            Deployment_Plan__c = planId,
            Comparison_Result__c = comparisonResultId,
            Metadata_Type__c = metadataType,
            File_Name__c = fileName,
            File_Path__c = filePath,
            Required__c = false,
            Selected_By_User__c = true,
            Deployment_Status__c = status
        );
        insert item;
        return item;
    }

    @IsTest
    static void testGetLatestDeploymentPlanState_NoPlan() {
        Connected_Org__c sourceOrg = createOrg('A1');
        Connected_Org__c destOrg = createOrg('A2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Empty');

        Test.startTest();
        DeploymentPlanController.DeploymentPlanState state =
            DeploymentPlanController.getLatestDeploymentPlanState(
                comparison.Id
            );
        Test.stopTest();

        System.assertEquals(null, state.deploymentPlanId);
        System.assertEquals(null, state.latestReviewJson);
        System.assertEquals(null, state.latestSourceValidationJson);
        System.assertEquals(null, state.latestDeploymentValidationJson);
        System.assertEquals(null, state.latestLwcMergeManifestJson);
    }

    @IsTest
    static void testGetLatestDeploymentPlanState_NullComparison() {
        Test.startTest();
        DeploymentPlanController.DeploymentPlanState state =
            DeploymentPlanController.getLatestDeploymentPlanState(null);
        Id planId = DeploymentPlanController.getLatestDeploymentPlanId(null);
        Test.stopTest();

        System.assertEquals(null, state.deploymentPlanId);
        System.assertEquals(null, planId);
    }

    @IsTest
    static void testLatestPlanSelectedByCreatedDateDesc() {
        Connected_Org__c sourceOrg = createOrg('B1');
        Connected_Org__c destOrg = createOrg('B2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Multi');

        Deployment_Plan__c older = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Older'
        );
        // Ensure distinct CreatedDate ordering in the same transaction when possible
        Deployment_Plan__c newer = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Newer'
        );
        setPlanCreatedDate(
            older,
            Datetime.newInstance(2024, 6, 1, 12, 0, 0)
        );
        setPlanCreatedDate(
            newer,
            Datetime.newInstance(2024, 6, 2, 12, 0, 0)
        );

        Test.startTest();
        Id latestId =
            DeploymentPlanController.getLatestDeploymentPlanId(comparison.Id);
        DeploymentPlanController.DeploymentPlanState state =
            DeploymentPlanController.getLatestDeploymentPlanState(
                comparison.Id
            );
        Test.stopTest();

        System.assertEquals(newer.Id, latestId);
        System.assertEquals(newer.Id, state.deploymentPlanId);
        System.assertNotEquals(older.Id, state.deploymentPlanId);
    }

    @IsTest
    static void testComparisonsDoNotCrossContaminate() {
        Connected_Org__c sourceOrg = createOrg('C1');
        Connected_Org__c destOrg = createOrg('C2');
        Metadata_Comparison__c comparisonA =
            createComparison(sourceOrg, destOrg, 'Cmp A');
        Metadata_Comparison__c comparisonB =
            createComparison(sourceOrg, destOrg, 'Cmp B');

        Deployment_Plan__c planA = createPlan(
            comparisonA.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-A'
        );
        Deployment_Plan__c planB = createPlan(
            comparisonB.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-B'
        );

        Map<String, Object> saveA =
            DeploymentPlanController.saveLatestReviewSnapshot(
                planA.Id,
                '{"comparison":"A","deploymentReview":[]}',
                'READY'
            );
        Map<String, Object> saveB =
            DeploymentPlanController.saveLatestReviewSnapshot(
                planB.Id,
                '{"comparison":"B","deploymentReview":[]}',
                'READY'
            );

        System.assertEquals(true, saveA.get('success'));
        System.assertEquals(true, saveB.get('success'));

        Test.startTest();
        DeploymentPlanController.DeploymentPlanState stateA =
            DeploymentPlanController.getLatestDeploymentPlanState(
                comparisonA.Id
            );
        DeploymentPlanController.DeploymentPlanState stateB =
            DeploymentPlanController.getLatestDeploymentPlanState(
                comparisonB.Id
            );
        Test.stopTest();

        System.assertEquals(planA.Id, stateA.deploymentPlanId);
        System.assertEquals(planB.Id, stateB.deploymentPlanId);
        System.assert(
            stateA.latestReviewJson.contains('"comparison":"A"'),
            'Comparison A must not receive B review JSON'
        );
        System.assert(
            stateB.latestReviewJson.contains('"comparison":"B"'),
            'Comparison B must not receive A review JSON'
        );
    }

    @IsTest
    static void testSaveAndReadReviewSnapshot() {
        Connected_Org__c sourceOrg = createOrg('D1');
        Connected_Org__c destOrg = createOrg('D2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Review');
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Review'
        );

        String reviewJson =
            '{"success":true,"deploymentReview":[{"metadataName":"Foo","status":"Ready"}]}';

        Test.startTest();
        Map<String, Object> saveResult =
            DeploymentPlanController.saveLatestReviewSnapshot(
                plan.Id,
                reviewJson,
                'Ready'
            );
        DeploymentPlanController.DeploymentPlanState state =
            DeploymentPlanController.getLatestDeploymentPlanState(
                comparison.Id
            );
        Test.stopTest();

        System.assertEquals(true, saveResult.get('success'));
        Map<String, Object> storedReview = (Map<String, Object>) JSON.deserializeUntyped(
            state.latestReviewJson
        );
        System.assertEquals(true, storedReview.get('success'));
        List<Object> reviewItems = (List<Object>) storedReview.get('deploymentReview');
        System.assertEquals(1, reviewItems.size());
        Map<String, Object> firstItem = (Map<String, Object>) reviewItems[0];
        System.assertEquals('Foo', firstItem.get('metadataName'));
        System.assertEquals('Ready', firstItem.get('status'));
        System.assertEquals('Ready', state.latestReviewStatus);
        System.assertNotEquals(null, state.latestReviewCompletedAt);
        System.assertEquals(null, state.latestSourceValidationJson);
        System.assertEquals(null, state.latestDeploymentValidationJson);
    }

    @IsTest
    static void testSaveAndReadSourceValidationSnapshot() {
        Connected_Org__c sourceOrg = createOrg('E1');
        Connected_Org__c destOrg = createOrg('E2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Source');
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Source'
        );

        String sourceJson =
            '{"sourceValidation":{"overallStatus":"PASS"},"coverageValidation":{"overallStatus":"PASS"}}';

        Test.startTest();
        Map<String, Object> saveResult =
            DeploymentPlanController.saveLatestSourceValidationSnapshot(
                plan.Id,
                sourceJson,
                'PASS'
            );
        DeploymentPlanController.DeploymentPlanState state =
            DeploymentPlanController.getLatestDeploymentPlanState(
                comparison.Id
            );
        Test.stopTest();

        System.assertEquals(true, saveResult.get('success'));
        System.assertEquals(sourceJson, state.latestSourceValidationJson);
        System.assertEquals('PASS', state.latestSourceValidationStatus);
        System.assertNotEquals(null, state.latestSourceValidationCompletedAt);
    }

    @IsTest
    static void testSaveAndReadDeploymentValidationSnapshot() {
        Connected_Org__c sourceOrg = createOrg('F1');
        Connected_Org__c destOrg = createOrg('F2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp DeployVal');
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-DeployVal'
        );

        String validationJson =
            '{"deploymentReadiness":{"overallStatus":"READY","canDeploy":true}}';

        Test.startTest();
        Map<String, Object> saveResult =
            DeploymentPlanController.saveLatestDeploymentValidationSnapshot(
                plan.Id,
                validationJson,
                'READY'
            );
        DeploymentPlanController.DeploymentPlanState state =
            DeploymentPlanController.getLatestDeploymentPlanState(
                comparison.Id
            );
        Test.stopTest();

        System.assertEquals(true, saveResult.get('success'));
        System.assertEquals(
            validationJson,
            state.latestDeploymentValidationJson
        );
        System.assertEquals('READY', state.latestDeploymentValidationStatus);
        System.assertNotEquals(
            null,
            state.latestDeploymentValidationCompletedAt
        );
    }

    @IsTest
    static void testOverwriteKeepsLatestExecutionOnly() {
        Connected_Org__c sourceOrg = createOrg('G1');
        Connected_Org__c destOrg = createOrg('G2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Overwrite');
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Overwrite'
        );

        DeploymentPlanController.saveLatestReviewSnapshot(
            plan.Id,
            '{"run":1}',
            'Ready'
        );
        DeploymentPlanController.saveLatestReviewSnapshot(
            plan.Id,
            '{"run":2}',
            'Ready'
        );

        DeploymentPlanController.DeploymentPlanState state =
            DeploymentPlanController.getLatestDeploymentPlanState(
                comparison.Id
            );

        System.assertEquals('{"run":2}', state.latestReviewJson);
    }

    @IsTest
    static void testNewerPlanDoesNotInheritOlderSnapshots() {
        Connected_Org__c sourceOrg = createOrg('H1');
        Connected_Org__c destOrg = createOrg('H2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Isolate');

        Deployment_Plan__c plan1 = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-1'
        );
        DeploymentPlanController.saveLatestReviewSnapshot(
            plan1.Id,
            '{"plan":1,"review":true}',
            'Ready'
        );
        DeploymentPlanController.saveLatestDeploymentValidationSnapshot(
            plan1.Id,
            '{"plan":1,"validation":true}',
            'READY'
        );

        Deployment_Plan__c plan2 = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-2'
        );
        setPlanCreatedDate(
            plan1,
            Datetime.newInstance(2024, 5, 1, 8, 0, 0)
        );
        setPlanCreatedDate(
            plan2,
            Datetime.newInstance(2024, 5, 2, 8, 0, 0)
        );

        Test.startTest();
        DeploymentPlanController.DeploymentPlanState state =
            DeploymentPlanController.getLatestDeploymentPlanState(
                comparison.Id
            );
        Test.stopTest();

        System.assertEquals(plan2.Id, state.deploymentPlanId);
        System.assertEquals(
            null,
            state.latestReviewJson,
            'New plan must start with empty Review snapshot'
        );
        System.assertEquals(
            null,
            state.latestDeploymentValidationJson,
            'New plan must not inherit older Validation snapshot'
        );
    }

    @IsTest
    static void testLargeDeploymentValidationPersistsAndHydrates() {
        Connected_Org__c sourceOrg = createOrg('I1');
        Connected_Org__c destOrg = createOrg('I2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Size');
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Size'
        );

        // Valid JSON larger than Long Text inline limit (131072)
        String filler = '';
        while (filler.length() < 140000) {
            filler += 'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX';
        }
        String largeJson =
            '{"deploymentReadiness":{"overallStatus":"READY"},"bulk":"' +
            filler +
            '"}';

        System.assert(
            largeJson.length() > 131072,
            'Test payload must exceed inline Long Text limit'
        );

        Test.startTest();
        Map<String, Object> saveResult =
            DeploymentPlanController.saveLatestDeploymentValidationSnapshot(
                plan.Id,
                largeJson,
                'READY'
            );
        DeploymentPlanController.DeploymentPlanState state =
            DeploymentPlanController.getLatestDeploymentPlanState(
                comparison.Id
            );
        Test.stopTest();

        System.assertEquals(true, saveResult.get('success'));
        System.assertEquals('CHUNKED', saveResult.get('storageMode'));
        System.assertEquals(largeJson, state.latestDeploymentValidationJson);
        System.assertEquals('READY', state.latestDeploymentValidationStatus);
        System.assertNotEquals(
            null,
            state.latestDeploymentValidationCompletedAt
        );

        Deployment_Plan__c planAfter = [
            SELECT Latest_Deployment_Validation_JSON__c
            FROM Deployment_Plan__c
            WHERE Id = :plan.Id
        ];
        System.assertEquals(
            null,
            planAfter.Latest_Deployment_Validation_JSON__c,
            'Large payloads must not be truncated into the inline Long Text field'
        );

        Integer chunkCount = [
            SELECT COUNT()
            FROM Deployment_Plan_Snapshot__c
            WHERE Deployment_Plan__c = :plan.Id
            AND Snapshot_Type__c = 'DEPLOYMENT_VALIDATION'
            AND Snapshot_Status__c = 'COMPLETE'
        ];
        System.assert(chunkCount > 1, 'Large payload must create multiple chunks');
    }

    @IsTest
    static void testChunkedReplaceKeepsLatestOnly() {
        Connected_Org__c sourceOrg = createOrg('J1');
        Connected_Org__c destOrg = createOrg('J2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp ReplaceLarge');
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-ReplaceLarge'
        );

        String fillerA = '';
        while (fillerA.length() < 140000) {
            fillerA += 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
        }
        String jsonA = '{"run":1,"bulk":"' + fillerA + '"}';

        String fillerB = '';
        while (fillerB.length() < 140000) {
            fillerB += 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
        }
        String jsonB = '{"run":2,"bulk":"' + fillerB + '"}';

        DeploymentPlanController.saveLatestDeploymentValidationSnapshot(
            plan.Id,
            jsonA,
            'READY'
        );
        DeploymentPlanController.saveLatestDeploymentValidationSnapshot(
            plan.Id,
            jsonB,
            'READY'
        );

        DeploymentPlanController.DeploymentPlanState state =
            DeploymentPlanController.getLatestDeploymentPlanState(
                comparison.Id
            );

        System.assertEquals(jsonB, state.latestDeploymentValidationJson);
        System.assert(
            state.latestDeploymentValidationJson.contains('"run":2'),
            'Latest execution must win'
        );
        System.assert(
            !state.latestDeploymentValidationJson.contains('"run":1'),
            'Prior large snapshot must not remain after replace'
        );
    }

    @IsTest
    static void testIncompleteChunksAreNotHydrated() {
        Connected_Org__c sourceOrg = createOrg('K1');
        Connected_Org__c destOrg = createOrg('K2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Incomplete');
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Incomplete'
        );

        insert new Deployment_Plan_Snapshot__c(
            Deployment_Plan__c = plan.Id,
            Snapshot_Type__c = 'DEPLOYMENT_VALIDATION',
            Snapshot_Status__c = 'COMPLETE',
            Snapshot_Key__c = 'partial-key-0001',
            Chunk_Number__c = 1,
            Total_Chunks__c = 2,
            Payload_Chunk__c = '{"incomplete":true',
            Completed_At__c = Datetime.now()
        );

        plan.Latest_Deployment_Validation_Status__c = 'READY';
        plan.Latest_Deploy_Val_Completed_At__c = Datetime.now();
        update plan;

        DeploymentPlanController.DeploymentPlanState state =
            DeploymentPlanController.getLatestDeploymentPlanState(
                comparison.Id
            );

        System.assertEquals(
            null,
            state.latestDeploymentValidationJson,
            'Partial chunk sets must never hydrate'
        );
    }

    @IsTest
    static void testSaveRequiresPlanIdAndJson() {
        Map<String, Object> missingPlan =
            DeploymentPlanController.saveLatestReviewSnapshot(
                null,
                '{"ok":true}',
                'Ready'
            );
        Map<String, Object> missingJson =
            DeploymentPlanController.saveLatestSourceValidationSnapshot(
                UserInfo.getUserId(),
                '',
                'PASS'
            );

        System.assertEquals(false, missingPlan.get('success'));
        System.assertEquals(false, missingJson.get('success'));
    }

    @IsTest
    static void testCreatePlanItemsStartPending() {
        Connected_Org__c sourceOrg = createOrg('L1');
        Connected_Org__c destOrg = createOrg('L2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Pending');
        Comparison_Result__c selected = createComparisonResult(
            comparison.Id,
            'AccountController.cls',
            'force-app/main/default/classes/AccountController.cls',
            'ApexClass',
            true
        );
        createComparisonResult(
            comparison.Id,
            'Ignored.cls',
            'force-app/main/default/classes/Ignored.cls',
            'ApexClass',
            false
        );

        Test.startTest();
        Id planId =
            DeploymentPlanController.createDeploymentPlan(comparison.Id);
        List<Deployment_Item__c> items =
            DeploymentPlanController.getLatestDeploymentItems(comparison.Id);
        Test.stopTest();

        System.assertEquals(1, items.size());
        System.assertEquals(planId, items[0].Deployment_Plan__c);
        System.assertEquals(selected.Id, items[0].Comparison_Result__c);
        System.assertEquals('Pending', items[0].Deployment_Status__c);
    }

    @IsTest
    static void testLatestPlanItemReadIsIsolated() {
        Connected_Org__c sourceOrg = createOrg('M1');
        Connected_Org__c destOrg = createOrg('M2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Plan Isolation');
        Comparison_Result__c result = createComparisonResult(
            comparison.Id,
            'Isolated.cls',
            'force-app/main/default/classes/Isolated.cls',
            'ApexClass',
            true
        );
        Deployment_Plan__c planA = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-A-Lifecycle'
        );
        Test.setCreatedDate(planA.Id, Datetime.now().addMinutes(-5));
        createDeploymentItem(
            planA.Id,
            result.Id,
            result.File_Name__c,
            result.File_Path__c,
            result.Metadata_Type__c,
            'Validated'
        );
        Deployment_Plan__c planB = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-B-Lifecycle'
        );
        createDeploymentItem(
            planB.Id,
            result.Id,
            result.File_Name__c,
            result.File_Path__c,
            result.Metadata_Type__c,
            'Pending'
        );

        List<Deployment_Item__c> items =
            DeploymentPlanController.getLatestDeploymentItems(comparison.Id);

        System.assertEquals(1, items.size());
        System.assertEquals(planB.Id, items[0].Deployment_Plan__c);
        System.assertEquals('Pending', items[0].Deployment_Status__c);
    }

    @IsTest
    static void testComparisonWideLifecycleRead() {
        Connected_Org__c sourceOrg = createOrg('M5');
        Connected_Org__c destOrg = createOrg('M6');
        Metadata_Comparison__c comparisonA =
            createComparison(sourceOrg, destOrg, 'Cmp Lifecycle A');
        Metadata_Comparison__c comparisonB =
            createComparison(sourceOrg, destOrg, 'Cmp Lifecycle B');

        Comparison_Result__c account = createComparisonResult(
            comparisonA.Id,
            'Account.cls',
            'force-app/main/default/classes/Account.cls',
            'ApexClass',
            true
        );
        Comparison_Result__c contact = createComparisonResult(
            comparisonA.Id,
            'Contact.cls',
            'force-app/main/default/classes/Contact.cls',
            'ApexClass',
            true
        );
        Comparison_Result__c opportunity = createComparisonResult(
            comparisonA.Id,
            'Opportunity.cls',
            'force-app/main/default/classes/Opportunity.cls',
            'ApexClass',
            true
        );
        Comparison_Result__c sourceFile = createComparisonResult(
            comparisonA.Id,
            'Foo.cls',
            'force-app/main/default/classes/Foo.cls',
            'ApexClass',
            true
        );
        Comparison_Result__c metaFile = createComparisonResult(
            comparisonA.Id,
            'Foo.cls-meta.xml',
            'force-app/main/default/classes/Foo.cls-meta.xml',
            'ApexClass',
            true
        );
        Comparison_Result__c otherComparisonAccount = createComparisonResult(
            comparisonB.Id,
            'Account.cls',
            account.File_Path__c,
            'ApexClass',
            true
        );

        Deployment_Plan__c planA1 = createPlan(
            comparisonA.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-A-1'
        );
        Deployment_Item__c accountValidated = createDeploymentItem(
            planA1.Id,
            account.Id,
            account.File_Name__c,
            account.File_Path__c,
            account.Metadata_Type__c,
            'Validated'
        );
        Deployment_Item__c contactValidated = createDeploymentItem(
            planA1.Id,
            contact.Id,
            contact.File_Name__c,
            contact.File_Path__c,
            contact.Metadata_Type__c,
            'Validated'
        );
        Deployment_Item__c sourceValidated = createDeploymentItem(
            planA1.Id,
            sourceFile.Id,
            sourceFile.File_Name__c,
            sourceFile.File_Path__c,
            sourceFile.Metadata_Type__c,
            'Validated'
        );

        Deployment_Plan__c planA2 = createPlan(
            comparisonA.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-A-2'
        );
        Deployment_Item__c accountDeployed = createDeploymentItem(
            planA2.Id,
            account.Id,
            account.File_Name__c,
            account.File_Path__c,
            account.Metadata_Type__c,
            'Deployed'
        );
        Deployment_Item__c opportunityValidated = createDeploymentItem(
            planA2.Id,
            opportunity.Id,
            opportunity.File_Name__c,
            opportunity.File_Path__c,
            opportunity.Metadata_Type__c,
            'Validated'
        );
        Deployment_Item__c metaPending = createDeploymentItem(
            planA2.Id,
            metaFile.Id,
            metaFile.File_Name__c,
            metaFile.File_Path__c,
            metaFile.Metadata_Type__c,
            'Pending'
        );

        Deployment_Plan__c planB = createPlan(
            comparisonB.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-B-1'
        );
        Deployment_Item__c otherComparisonDeployed = createDeploymentItem(
            planB.Id,
            otherComparisonAccount.Id,
            otherComparisonAccount.File_Name__c,
            otherComparisonAccount.File_Path__c,
            otherComparisonAccount.Metadata_Type__c,
            'Deployed'
        );

        Test.startTest();
        List<Deployment_Item__c> lifecycleItems =
            DeploymentPlanController.getDeploymentLifecycleItems(
                comparisonA.Id
            );
        Test.stopTest();

        Set<Id> returnedIds = new Set<Id>();
        Set<String> returnedPaths = new Set<String>();
        for (Deployment_Item__c item : lifecycleItems) {
            returnedIds.add(item.Id);
            returnedPaths.add(item.File_Path__c);
        }

        System.assertEquals(5, lifecycleItems.size());
        System.assert(returnedIds.contains(accountValidated.Id));
        System.assert(returnedIds.contains(contactValidated.Id));
        System.assert(returnedIds.contains(sourceValidated.Id));
        System.assert(returnedIds.contains(accountDeployed.Id));
        System.assert(returnedIds.contains(opportunityValidated.Id));
        System.assert(
            !returnedIds.contains(metaPending.Id),
            'Pending source metadata must not produce a lifecycle badge'
        );
        System.assert(
            !returnedIds.contains(otherComparisonDeployed.Id),
            'Successful items from another comparison must not leak'
        );
        System.assert(
            returnedPaths.contains(contact.File_Path__c),
            'A newer plan must not hide an older successful file'
        );
        System.assert(
            !returnedPaths.contains(metaFile.File_Path__c),
            'The .meta.xml path remains independent'
        );
        System.assertEquals(
            0,
            [
                SELECT COUNT()
                FROM Deployment_Item__c
                WHERE Id IN :returnedIds
                AND Deployment_Plan__r.Metadata_Comparison__c != :comparisonA.Id
            ],
            'Items from another comparison must never leak'
        );
    }

    @IsTest
    static void testOlderPlanCannotReceiveLifecycleUpdate() {
        Connected_Org__c sourceOrg = createOrg('M3');
        Connected_Org__c destOrg = createOrg('M4');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Stale Plan');
        Comparison_Result__c result = createComparisonResult(
            comparison.Id,
            'Stale.cls',
            'force-app/main/default/classes/Stale.cls',
            'ApexClass',
            true
        );
        Deployment_Plan__c planA = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Stale-A'
        );
        Test.setCreatedDate(planA.Id, Datetime.now().addMinutes(-5));
        createDeploymentItem(
            planA.Id,
            result.Id,
            result.File_Name__c,
            result.File_Path__c,
            result.Metadata_Type__c,
            'Pending'
        );
        Deployment_Plan__c planB = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Stale-B'
        );
        createDeploymentItem(
            planB.Id,
            result.Id,
            result.File_Name__c,
            result.File_Path__c,
            result.Metadata_Type__c,
            'Pending'
        );

        Boolean rejected = false;
        Test.startTest();
        try {
            DeploymentPlanController.updateLatestDeploymentItemStatuses(
                comparison.Id,
                planA.Id,
                JSON.serialize(new List<Object>{
                    new Map<String, Object>{
                        'filePath' => result.File_Path__c
                    }
                }),
                'Validated'
            );
        } catch (AuraHandledException error) {
            rejected = true;
        }
        Test.stopTest();

        System.assertEquals(
            true,
            rejected,
            'A response for an older plan must be rejected'
        );
        System.assertEquals(
            0,
            [
                SELECT COUNT()
                FROM Deployment_Item__c
                WHERE Deployment_Status__c = 'Validated'
            ]
        );
    }

    @IsTest
    static void testValidatedUpdateUsesPathAndIgnoresUnmatchedMembers() {
        Connected_Org__c sourceOrg = createOrg('N1');
        Connected_Org__c destOrg = createOrg('N2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Validate Match');
        Comparison_Result__c jsResult = createComparisonResult(
            comparison.Id,
            'sample.js',
            'force-app/main/default/lwc/sample/sample.js',
            'LWC',
            true
        );
        Comparison_Result__c htmlResult = createComparisonResult(
            comparison.Id,
            'sample.html',
            'force-app/main/default/lwc/sample/sample.html',
            'LWC',
            true
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Validate-Match'
        );
        createDeploymentItem(
            plan.Id,
            jsResult.Id,
            jsResult.File_Name__c,
            jsResult.File_Path__c,
            jsResult.Metadata_Type__c,
            'Pending'
        );
        createDeploymentItem(
            plan.Id,
            htmlResult.Id,
            htmlResult.File_Name__c,
            htmlResult.File_Path__c,
            htmlResult.Metadata_Type__c,
            'Pending'
        );

        String membersJson = JSON.serialize(new List<Object>{
            new Map<String, Object>{
                'filePath' => jsResult.File_Path__c,
                'name' => jsResult.File_Name__c,
                'metadataType' => jsResult.Metadata_Type__c
            },
            new Map<String, Object>{
                'filePath' => 'force-app/main/default/classes/Unmatched.cls',
                'name' => 'Unmatched.cls',
                'metadataType' => 'ApexClass'
            }
        });

        Test.startTest();
        List<Deployment_Item__c> items =
            DeploymentPlanController.updateLatestDeploymentItemStatuses(
                comparison.Id,
                plan.Id,
                membersJson,
                'Validated'
            );
        Test.stopTest();

        Map<String, String> statusByPath = new Map<String, String>();
        for (Deployment_Item__c item : items) {
            statusByPath.put(item.File_Path__c, item.Deployment_Status__c);
        }
        System.assertEquals(
            'Validated',
            statusByPath.get(jsResult.File_Path__c)
        );
        System.assertEquals(
            null,
            statusByPath.get(htmlResult.File_Path__c),
            'Pending items are omitted from lifecycle read model'
        );
        Map<String, String> persisted = deploymentStatusByPath(plan.Id);
        System.assertEquals(
            'Validated',
            persisted.get(jsResult.File_Path__c)
        );
        System.assertEquals(
            'Pending',
            persisted.get(htmlResult.File_Path__c),
            'LWC files must remain independently matched'
        );
    }

    @IsTest
    static void testFileNameAndTypeFallbackDoesNotConfuseMetaFile() {
        Connected_Org__c sourceOrg = createOrg('O1');
        Connected_Org__c destOrg = createOrg('O2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Fallback');
        Comparison_Result__c classResult = createComparisonResult(
            comparison.Id,
            'Foo.cls',
            'force-app/main/default/classes/Foo.cls',
            'ApexClass',
            true
        );
        Comparison_Result__c metaResult = createComparisonResult(
            comparison.Id,
            'Foo.cls-meta.xml',
            'force-app/main/default/classes/Foo.cls-meta.xml',
            'ApexClass',
            true
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Fallback'
        );
        createDeploymentItem(
            plan.Id,
            classResult.Id,
            classResult.File_Name__c,
            classResult.File_Path__c,
            classResult.Metadata_Type__c,
            'Pending'
        );
        createDeploymentItem(
            plan.Id,
            metaResult.Id,
            metaResult.File_Name__c,
            metaResult.File_Path__c,
            metaResult.Metadata_Type__c,
            'Pending'
        );

        String membersJson = JSON.serialize(new List<Object>{
            new Map<String, Object>{
                'name' => classResult.File_Name__c,
                'metadataType' => classResult.Metadata_Type__c
            }
        });

        Test.startTest();
        List<Deployment_Item__c> items =
            DeploymentPlanController.updateLatestDeploymentItemStatuses(
                comparison.Id,
                plan.Id,
                membersJson,
                'Validated'
            );
        Test.stopTest();

        Map<String, String> statusByPath = new Map<String, String>();
        for (Deployment_Item__c item : items) {
            statusByPath.put(item.File_Path__c, item.Deployment_Status__c);
        }
        System.assertEquals(
            'Validated',
            statusByPath.get(classResult.File_Path__c)
        );
        System.assertEquals(
            null,
            statusByPath.get(metaResult.File_Path__c),
            'Pending meta file omitted from lifecycle read model'
        );
        Map<String, String> persisted = deploymentStatusByFileName(plan.Id);
        System.assertEquals('Validated', persisted.get('Foo.cls'));
        System.assertEquals('Pending', persisted.get('Foo.cls-meta.xml'));
    }

    @IsTest
    static void testFailedValidationResetsValidatedButPreservesDeployed() {
        Connected_Org__c sourceOrg = createOrg('P1');
        Connected_Org__c destOrg = createOrg('P2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Reset');
        Comparison_Result__c validatedResult = createComparisonResult(
            comparison.Id,
            'Validated.cls',
            'force-app/main/default/classes/Validated.cls',
            'ApexClass',
            true
        );
        Comparison_Result__c deployedResult = createComparisonResult(
            comparison.Id,
            'Deployed.cls',
            'force-app/main/default/classes/Deployed.cls',
            'ApexClass',
            true
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Reset'
        );
        createDeploymentItem(
            plan.Id,
            validatedResult.Id,
            validatedResult.File_Name__c,
            validatedResult.File_Path__c,
            validatedResult.Metadata_Type__c,
            'Validated'
        );
        createDeploymentItem(
            plan.Id,
            deployedResult.Id,
            deployedResult.File_Name__c,
            deployedResult.File_Path__c,
            deployedResult.Metadata_Type__c,
            'Deployed'
        );
        String membersJson = JSON.serialize(new List<Object>{
            new Map<String, Object>{
                'filePath' => validatedResult.File_Path__c
            },
            new Map<String, Object>{
                'filePath' => deployedResult.File_Path__c
            }
        });

        Test.startTest();
        List<Deployment_Item__c> items =
            DeploymentPlanController.updateLatestDeploymentItemStatuses(
                comparison.Id,
                plan.Id,
                membersJson,
                'Pending'
            );
        Test.stopTest();

        Map<String, String> statusByPath = new Map<String, String>();
        for (Deployment_Item__c item : items) {
            statusByPath.put(item.File_Path__c, item.Deployment_Status__c);
        }
        System.assertEquals(
            null,
            statusByPath.get(validatedResult.File_Path__c),
            'Pending reset is not returned by lifecycle read model'
        );
        System.assertEquals(
            'Deployed',
            statusByPath.get(deployedResult.File_Path__c)
        );
        Map<String, String> persisted = deploymentStatusByPath(plan.Id);
        System.assertEquals(
            'Pending',
            persisted.get(validatedResult.File_Path__c),
            'Validated item must reset to Pending in database'
        );
        System.assertEquals(
            'Deployed',
            persisted.get(deployedResult.File_Path__c)
        );
    }

    @IsTest
    static void testSuccessfulDeploymentMarksOnlyMatchingLatestPlanItem() {
        Connected_Org__c sourceOrg = createOrg('Q1');
        Connected_Org__c destOrg = createOrg('Q2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Deploy');
        Comparison_Result__c included = createComparisonResult(
            comparison.Id,
            'Included.cls',
            'force-app/main/default/classes/Included.cls',
            'ApexClass',
            true
        );
        Comparison_Result__c excluded = createComparisonResult(
            comparison.Id,
            'Excluded.cls',
            'force-app/main/default/classes/Excluded.cls',
            'ApexClass',
            true
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Deploy'
        );
        createDeploymentItem(
            plan.Id,
            included.Id,
            included.File_Name__c,
            included.File_Path__c,
            included.Metadata_Type__c,
            'Validated'
        );
        createDeploymentItem(
            plan.Id,
            excluded.Id,
            excluded.File_Name__c,
            excluded.File_Path__c,
            excluded.Metadata_Type__c,
            'Validated'
        );

        List<Deployment_Item__c> items =
            DeploymentPlanController.updateLatestDeploymentItemStatuses(
                comparison.Id,
                plan.Id,
                JSON.serialize(new List<Object>{
                    new Map<String, Object>{
                        'filePath' => included.File_Path__c
                    }
                }),
                'Deployed'
            );

        Map<String, String> statusByPath = new Map<String, String>();
        for (Deployment_Item__c item : items) {
            statusByPath.put(item.File_Path__c, item.Deployment_Status__c);
        }
        System.assertEquals(
            'Deployed',
            statusByPath.get(included.File_Path__c)
        );
        System.assertEquals(
            'Validated',
            statusByPath.get(excluded.File_Path__c)
        );
    }

    @IsTest
    static void testSaveDeploymentValidationSnapshotStructured() {
        Connected_Org__c sourceOrg = createOrg('DV1');
        Connected_Org__c destOrg = createOrg('DV2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Deploy Val');
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-DeployVal'
        );
        String payload = JSON.serialize(
            new Map<String, Object>{
                'success' => true,
                'validationId' => 'val-1',
                'canDeploy' => true
            }
        );
        Test.startTest();
        Map<String, Object> saved =
            DeploymentPlanController.saveLatestDeploymentValidationSnapshot(
                plan.Id,
                payload,
                'COMPLETED'
            );
        DeploymentPlanController.DeploymentPlanState state =
            DeploymentPlanController.getLatestDeploymentPlanState(
                comparison.Id
            );
        Test.stopTest();
        System.assertEquals(true, saved.get('success'));
        Map<String, Object> stored = (Map<String, Object>) JSON.deserializeUntyped(
            state.latestDeploymentValidationJson
        );
        System.assertEquals('val-1', stored.get('validationId'));
        System.assertEquals(true, stored.get('canDeploy'));
        System.assertEquals('COMPLETED', state.latestDeploymentValidationStatus);
    }

    @IsTest
    static void testAnalyzeDependencies_marksApexWithoutTestClassBlocked() {
        Connected_Org__c sourceOrg = createOrg('AD1');
        Connected_Org__c destOrg = createOrg('AD2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Deps');
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Deps'
        );
        Comparison_Result__c result = createComparisonResult(
            comparison.Id,
            'NoTestCompanion.cls',
            'classes/NoTestCompanion.cls',
            'ApexClass',
            true
        );
        createDeploymentItem(
            plan.Id,
            result.Id,
            'NoTestCompanion.cls',
            'classes/NoTestCompanion.cls',
            'ApexClass',
            'Validated'
        );

        Test.startTest();
        DeploymentPlanController.analyzeDependencies(plan.Id);
        Test.stopTest();

        Deployment_Item__c item = [
            SELECT Validation_Status__c, Validation_Result__c
            FROM Deployment_Item__c
            WHERE Deployment_Plan__c = :plan.Id
            LIMIT 1
        ];
        System.assertEquals('Blocked', item.Validation_Status__c);
        System.assert(item.Validation_Result__c.contains('No Test Class'));
    }

    @IsTest
    static void testValidateDeploymentPlan_marksItemsReady() {
        Connected_Org__c sourceOrg = createOrg('VD1');
        Connected_Org__c destOrg = createOrg('VD2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Validate');
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Validate'
        );
        Comparison_Result__c result = createComparisonResult(
            comparison.Id,
            'Foo.cls',
            'classes/Foo.cls',
            'ApexClass',
            true
        );
        createDeploymentItem(
            plan.Id,
            result.Id,
            'Foo.cls',
            'classes/Foo.cls',
            'ApexClass',
            'Pending'
        );

        Test.startTest();
        DeploymentPlanController.validateDeploymentPlan(plan.Id);
        Test.stopTest();

        Deployment_Item__c item = [
            SELECT Validation_Status__c, Validation_Result__c
            FROM Deployment_Item__c
            WHERE Deployment_Plan__c = :plan.Id
            LIMIT 1
        ];
        System.assertEquals('Ready', item.Validation_Status__c);
        System.assertEquals('Test', item.Validation_Result__c);
    }

    @IsTest
    static void testSaveLatestApexMergeManifest_persistsInline() {
        Connected_Org__c sourceOrg = createOrg('AX1');
        Connected_Org__c destOrg = createOrg('AX2');
        Metadata_Comparison__c comparison =
            createComparison(sourceOrg, destOrg, 'Cmp Apex Man');
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-ApexMan'
        );
        String manifest = JSON.serialize(
            new Map<String, Object>{
                'schemaVersion' => 1,
                'mergeManifestId' => 'man-1'
            }
        );
        Test.startTest();
        Map<String, Object> saved =
            DeploymentPlanController.saveLatestApexMergeManifest(plan.Id, manifest);
        DeploymentPlanController.DeploymentPlanState state =
            DeploymentPlanController.getLatestDeploymentPlanState(comparison.Id);
        Test.stopTest();
        System.assertEquals(true, saved.get('success'));
        System.assert(state.latestApexMergeManifestJson.contains('man-1'));
    }

    // --- LWC manifest + publication reconcile (Phase 8.3.7 coverage) ---

    private static final String LWC_SESSION_ID = 'lwc_sess_dpc_reconcile_1';
    private static final String LWC_MANIFEST_ID = 'lwc_manifest_dpc_1';
    private static final String LWC_INTEGRITY = 'cafebabe'.repeat(8);

    private class LwcManifestPersistReadMock implements HttpCalloutMock {
        String manifestBody;
        String sessionBody;
        Integer manifestStatus;
        Integer sessionStatus;

        LwcManifestPersistReadMock(
            String manifestBody,
            String sessionBody,
            Integer manifestStatus,
            Integer sessionStatus
        ) {
            this.manifestBody = manifestBody;
            this.sessionBody = sessionBody;
            this.manifestStatus = manifestStatus == null ? 200 : manifestStatus;
            this.sessionStatus = sessionStatus == null ? 200 : sessionStatus;
        }

        public HTTPResponse respond(HTTPRequest req) {
            HttpResponse res = new HttpResponse();
            res.setHeader('Content-Type', 'application/json');
            String endpoint = req.getEndpoint() == null ? '' : req.getEndpoint();
            if (endpoint.contains('/manifest/read')) {
                res.setStatusCode(manifestStatus);
                res.setBody(manifestBody);
            } else {
                res.setStatusCode(sessionStatus);
                res.setBody(sessionBody);
            }
            res.setStatus(
                res.getStatusCode() >= 200 && res.getStatusCode() < 300
                    ? 'OK'
                    : 'Error'
            );
            return res;
        }
    }

    private static Map<String, Object> lwcSealedManifestForTest(
        Id comparisonId,
        Id deploymentPlanId
    ) {
        return new Map<String, Object>{
            'schemaVersion' => 1,
            'lwcManifestId' => LWC_MANIFEST_ID,
            'lwcMergeSessionId' => LWC_SESSION_ID,
            'sealedRevision' => 2,
            'previewIdentity' => 'preview-dpc',
            'repository' => new Map<String, Object>{
                'repoUrl' => 'https://github.com/example/repo',
                'sourceBranch' => 'main',
                'destinationBranch' => 'feature/lwc'
            },
            'gitPins' => new Map<String, Object>{
                'sourceHeadSha' => 'sha_src',
                'destinationHeadSha' => 'sha_dst'
            },
            'comparisonId' => String.valueOf(comparisonId),
            'deploymentPlanId' => String.valueOf(deploymentPlanId),
            'bundles' => new List<Object>{
                new Map<String, Object>{
                    'metadataName' => 'customerDashboard',
                    'bundleDirectory' =>
                        'force-app/main/default/lwc/customerDashboard',
                    'bundleIdentity' =>
                        'customerDashboard::force-app/main/default/lwc/customerDashboard',
                    'files' => new List<Object>()
                }
            },
            'sealedAt' => '2026-01-01T00:00:00.000Z',
            'integrityDigest' => LWC_INTEGRITY
        };
    }

    private static String lwcManifestReadJson(
        Id comparisonId,
        Id deploymentPlanId
    ) {
        return JSON.serialize(
            new Map<String, Object>{
                'success' => true,
                'lwcMergeSessionId' => LWC_SESSION_ID,
                'manifest' => lwcSealedManifestForTest(
                    comparisonId,
                    deploymentPlanId
                )
            }
        );
    }

    private static String lwcSessionReadJson(Map<String, Object> publication) {
        return JSON.serialize(
            new Map<String, Object>{
                'success' => true,
                'lwcMergeSessionId' => LWC_SESSION_ID,
                'status' => 'SEALED',
                'publication' => publication
            }
        );
    }

    private static void installLwcManifestReadMock(
        Id comparisonId,
        Id deploymentPlanId,
        Integer manifestStatus,
        Integer sessionStatus
    ) {
        Map<String, Object> publication = new Map<String, Object>{
            'publishState' => 'PUBLISHED',
            'revertState' => 'NOT_REVERTED'
        };
        Test.setMock(
            HttpCalloutMock.class,
            new LwcManifestPersistReadMock(
                lwcManifestReadJson(comparisonId, deploymentPlanId),
                lwcSessionReadJson(publication),
                manifestStatus,
                sessionStatus
            )
        );
    }

    private static String seedLwcIntentInProgressForPlan(
        Id comparisonId,
        Id planId,
        Id destOrgId,
        String sessionId,
        String operationType
    ) {
        Map<String, Object> created =
            PublicationIntentPersistenceService.createPublicationIntent(
                JSON.serialize(
                    new Map<String, Object>{
                        'comparisonId' => comparisonId,
                        'deploymentPlanId' => planId,
                        'destinationOrgId' => destOrgId,
                        'mergeKind' => 'LWC',
                        'operationType' => operationType,
                        'mergeSessionId' => sessionId,
                        'repoUrl' => 'https://github.com/x/y',
                        'sourceBranch' => 'a',
                        'destinationBranch' => 'main',
                        'expectedSessionRevision' => 1
                    }
                )
            );
        System.assertEquals(true, created.get('success'), String.valueOf(created));
        String intentId = (String) created.get('intentId');
        Integer intentVersion = (Integer) created.get('intentVersion');
        Map<String, Object> progressed =
            PublicationIntentPersistenceService.applyPublicationIntentProgress(
                JSON.serialize(
                    new Map<String, Object>{
                        'comparisonId' => comparisonId,
                        'deploymentPlanId' => planId,
                        'intentId' => intentId,
                        'intentVersion' => intentVersion,
                        'mergeKind' => 'LWC',
                        'operationType' => operationType,
                        'mergeSessionId' => sessionId,
                        'intentState' => 'BACKEND_IN_PROGRESS',
                        'backendOperationId' => 'op-lwc-dpc-1',
                        'operationAttempt' => 1
                    }
                )
            );
        System.assertEquals(true, progressed.get('success'), String.valueOf(progressed));
        return intentId;
    }

    private static Map<String, Object> buildLwcCorrelation(
        Id comparisonId,
        Id planId,
        String intentId
    ) {
        Map<String, Object> built =
            PublicationIntentPersistenceService.buildCorrelationForIntent(
                comparisonId,
                planId,
                intentId
            );
        System.assertEquals(true, built.get('success'), String.valueOf(built));
        return (Map<String, Object>) built.get('correlation');
    }

    private static void advanceLwcIntentToPublicationConfirmed(
        Map<String, Object> correlation
    ) {
        Map<String, Object> confirmed =
            PublicationIntentPersistenceService.applyAuthoritativeIntentState(
                correlation,
                new Map<String, Object>{
                    'backendOperationId' => 'op-lwc-dpc-1',
                    'outcomeClassification' => 'CONFIRMED_PUBLICATION'
                },
                PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED
            );
        System.assertEquals(true, confirmed.get('success'), String.valueOf(confirmed));
    }

    private static void advanceLwcIntentToRevertConfirmed(
        Map<String, Object> correlation
    ) {
        Map<String, Object> confirmed =
            PublicationIntentPersistenceService.applyAuthoritativeIntentState(
                correlation,
                new Map<String, Object>{
                    'backendOperationId' => 'op-lwc-dpc-1',
                    'outcomeClassification' => 'CONFIRMED_REVERT'
                },
                PublicationIntentPersistenceService.STATE_REVERT_CONFIRMED
            );
        System.assertEquals(true, confirmed.get('success'), String.valueOf(confirmed));
    }

    @IsTest
    static void saveLwcMergeManifestAndReconcileIntent_publishSuccess() {
        Connected_Org__c sourceOrg = createOrg('LWC1');
        Connected_Org__c destOrg = createOrg('LWC2');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-LWC-Reconcile'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-LWC-Reconcile'
        );
        String intentId = seedLwcIntentInProgressForPlan(
            comparison.Id,
            plan.Id,
            destOrg.Id,
            LWC_SESSION_ID,
            'PUBLISH'
        );
        Map<String, Object> correlation = buildLwcCorrelation(
            comparison.Id,
            plan.Id,
            intentId
        );
        advanceLwcIntentToPublicationConfirmed(correlation);
        correlation = buildLwcCorrelation(comparison.Id, plan.Id, intentId);
        correlation.put('operationType', 'PUBLISH');

        installLwcManifestReadMock(comparison.Id, plan.Id, 200, 200);

        Test.startTest();
        Map<String, Object> result =
            DeploymentPlanController.saveLwcMergeManifestAndReconcileIntent(
                comparison.Id,
                plan.Id,
                LWC_SESSION_ID,
                JSON.serialize(correlation)
            );
        Test.stopTest();

        System.assertEquals(true, result.get('success'), String.valueOf(result));
        System.assertEquals(false, result.get('gitMutationPerformed'));
        Map<String, Object> reconciliation = (Map<String, Object>) result.get(
            'publicationIntentReconciliation'
        );
        System.assertNotEquals(null, reconciliation);
        System.assertEquals(true, reconciliation.get('success'));
        System.assertEquals(
            PublicationIntentPersistenceService.STATE_FULLY_RECONCILED,
            reconciliation.get('intentState')
        );
    }

    @IsTest
    static void saveLwcMergeManifestAndReconcileIntent_blankCorrelationSkipsReconcile() {
        Connected_Org__c sourceOrg = createOrg('LWC3');
        Connected_Org__c destOrg = createOrg('LWC4');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-LWC-BlankCorr'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-LWC-BlankCorr'
        );
        installLwcManifestReadMock(comparison.Id, plan.Id, 200, 200);

        Test.startTest();
        Map<String, Object> result =
            DeploymentPlanController.saveLwcMergeManifestAndReconcileIntent(
                comparison.Id,
                plan.Id,
                LWC_SESSION_ID,
                null
            );
        Test.stopTest();

        System.assertEquals(true, result.get('success'));
        System.assertEquals(null, result.get('publicationIntentReconciliation'));
    }

    @IsTest
    static void saveLwcMergeManifestAndReconcileIntent_manifestPersistFailsEarly() {
        Connected_Org__c sourceOrg = createOrg('LWC5');
        Connected_Org__c destOrg = createOrg('LWC6');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-LWC-ManifestFail'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-LWC-ManifestFail'
        );
        Map<String, Object> publication = new Map<String, Object>{
            'publishState' => 'NOT_PUBLISHED',
            'revertState' => 'NOT_REVERTED'
        };
        Test.setMock(
            HttpCalloutMock.class,
            new LwcManifestPersistReadMock(
                '{"success":false,"code":"LWC_INVALID_REQUEST","error":"Manifest read failed."}',
                lwcSessionReadJson(publication),
                400,
                200
            )
        );

        Test.startTest();
        Map<String, Object> result =
            DeploymentPlanController.saveLwcMergeManifestAndReconcileIntent(
                comparison.Id,
                plan.Id,
                LWC_SESSION_ID,
                null
            );
        Test.stopTest();

        System.assertNotEquals(true, result.get('success'), String.valueOf(result));
        System.assertEquals(
            'LWC_INVALID_REQUEST',
            String.valueOf(result.get('code'))
        );
        System.assertEquals(null, result.get('publicationIntentReconciliation'));
        Deployment_Plan__c stored = [
            SELECT LWC_Merge_Manifest_JSON__c
            FROM Deployment_Plan__c
            WHERE Id = :plan.Id
        ];
        System.assertEquals(null, stored.LWC_Merge_Manifest_JSON__c);
    }

    @IsTest
    static void saveLwcMergeManifestAndReconcileIntent_reconcileFailureAfterPersist() {
        Connected_Org__c sourceOrg = createOrg('LWC7');
        Connected_Org__c destOrg = createOrg('LWC8');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-LWC-ReconcileFail'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-LWC-ReconcileFail'
        );
        String intentId = seedLwcIntentInProgressForPlan(
            comparison.Id,
            plan.Id,
            destOrg.Id,
            LWC_SESSION_ID,
            'PUBLISH'
        );
        Map<String, Object> correlation = buildLwcCorrelation(
            comparison.Id,
            plan.Id,
            intentId
        );
        correlation.put('operationType', 'PUBLISH');
        installLwcManifestReadMock(comparison.Id, plan.Id, 200, 200);

        Test.startTest();
        Map<String, Object> result =
            DeploymentPlanController.saveLwcMergeManifestAndReconcileIntent(
                comparison.Id,
                plan.Id,
                LWC_SESSION_ID,
                JSON.serialize(correlation)
            );
        Test.stopTest();

        System.assertEquals(false, result.get('success'), String.valueOf(result));
        System.assertEquals(
            'MISSING_TRUSTED_PUBLICATION_EVIDENCE',
            result.get('code')
        );
        Map<String, Object> reconciliation = (Map<String, Object>) result.get(
            'publicationIntentReconciliation'
        );
        System.assertEquals(false, reconciliation.get('success'));
        DeploymentPlanController.DeploymentPlanState state =
            DeploymentPlanController.getLatestDeploymentPlanState(comparison.Id);
        System.assertNotEquals(null, state.latestLwcMergeManifestJson);
    }

    @IsTest
    static void saveLwcMergeManifestAndReconcileIntent_identityMismatch() {
        Connected_Org__c sourceOrg = createOrg('LWC9');
        Connected_Org__c destOrg = createOrg('LWC10');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-LWC-Identity'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-LWC-Identity'
        );
        String intentId = seedLwcIntentInProgressForPlan(
            comparison.Id,
            plan.Id,
            destOrg.Id,
            LWC_SESSION_ID,
            'PUBLISH'
        );
        Map<String, Object> correlation = buildLwcCorrelation(
            comparison.Id,
            plan.Id,
            intentId
        );
        advanceLwcIntentToPublicationConfirmed(correlation);
        correlation = buildLwcCorrelation(comparison.Id, plan.Id, intentId);
        correlation.put('operationType', 'PUBLISH');
        correlation.put('mergeSessionId', 'wrong-session-id');
        installLwcManifestReadMock(comparison.Id, plan.Id, 200, 200);

        Test.startTest();
        Map<String, Object> result =
            DeploymentPlanController.saveLwcMergeManifestAndReconcileIntent(
                comparison.Id,
                plan.Id,
                LWC_SESSION_ID,
                JSON.serialize(correlation)
            );
        Test.stopTest();

        System.assertEquals(false, result.get('success'));
        System.assertEquals('IDENTITY_MISMATCH', result.get('code'));
    }

    @IsTest
    static void saveLwcMergeManifestAndReconcileIntent_idempotentAlreadyReconciled() {
        Connected_Org__c sourceOrg = createOrg('LWC11');
        Connected_Org__c destOrg = createOrg('LWC12');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-LWC-Idempotent'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-LWC-Idempotent'
        );
        String intentId = seedLwcIntentInProgressForPlan(
            comparison.Id,
            plan.Id,
            destOrg.Id,
            LWC_SESSION_ID,
            'PUBLISH'
        );
        Map<String, Object> correlation = buildLwcCorrelation(
            comparison.Id,
            plan.Id,
            intentId
        );
        advanceLwcIntentToPublicationConfirmed(correlation);
        correlation = buildLwcCorrelation(comparison.Id, plan.Id, intentId);
        correlation.put('operationType', 'PUBLISH');
        String staleCorrelationJson = JSON.serialize(correlation);

        update new Deployment_Plan__c(
            Id = plan.Id,
            LWC_Merge_Manifest_JSON__c = '{"schemaVersion":1,"evidence":"pre-reconciled"}'
        );
        Map<String, Object> authoritativeCorrelation = buildLwcCorrelation(
            comparison.Id,
            plan.Id,
            intentId
        );
        Map<String, Object> initialReconcile =
            PublicationRecoveryService.reconcileLwcPublicationIntent(
                JSON.serialize(authoritativeCorrelation)
            );
        System.assertEquals(
            true,
            initialReconcile.get('success'),
            String.valueOf(initialReconcile)
        );
        System.assertEquals(
            PublicationIntentPersistenceService.STATE_FULLY_RECONCILED,
            initialReconcile.get('intentState')
        );
        Integer authoritativeIntentVersion = (Integer) initialReconcile.get(
            'intentVersion'
        );
        System.assertNotEquals(null, authoritativeIntentVersion);

        installLwcManifestReadMock(comparison.Id, plan.Id, 200, 200);

        Test.startTest();
        Map<String, Object> combined =
            DeploymentPlanController.saveLwcMergeManifestAndReconcileIntent(
                comparison.Id,
                plan.Id,
                LWC_SESSION_ID,
                staleCorrelationJson
            );
        Test.stopTest();

        System.assertEquals(true, combined.get('success'), String.valueOf(combined));
        System.assertEquals(false, combined.get('gitMutationPerformed'));
        Map<String, Object> reconciliation = (Map<String, Object>) combined.get(
            'publicationIntentReconciliation'
        );
        System.assertNotEquals(null, reconciliation, String.valueOf(combined));
        System.assertEquals(true, reconciliation.get('success'));
        System.assertEquals('ALREADY_RECONCILED', reconciliation.get('code'));
        System.assertEquals(true, reconciliation.get('idempotent'));
        System.assertEquals(
            PublicationIntentPersistenceService.STATE_FULLY_RECONCILED,
            reconciliation.get('intentState')
        );
        System.assertEquals(
            authoritativeIntentVersion,
            reconciliation.get('intentVersion'),
            'Idempotent reconciliation must not advance intent version.'
        );

        Map<String, Object> duplicateReconcile =
            PublicationRecoveryService.reconcileLwcPublicationIntent(
                staleCorrelationJson
            );
        System.assertEquals(true, duplicateReconcile.get('success'));
        System.assertEquals('ALREADY_RECONCILED', duplicateReconcile.get('code'));
        System.assertEquals(
            authoritativeIntentVersion,
            duplicateReconcile.get('intentVersion')
        );
    }

    @IsTest
    static void saveLwcMergeManifestAndReconcileIntent_revertUsesRevertReconcile() {
        Connected_Org__c sourceOrg = createOrg('LWC13');
        Connected_Org__c destOrg = createOrg('LWC14');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-LWC-Revert'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-LWC-Revert'
        );
        String intentId = seedLwcIntentInProgressForPlan(
            comparison.Id,
            plan.Id,
            destOrg.Id,
            LWC_SESSION_ID,
            'REVERT'
        );
        Map<String, Object> correlation = buildLwcCorrelation(
            comparison.Id,
            plan.Id,
            intentId
        );
        advanceLwcIntentToRevertConfirmed(correlation);
        correlation = buildLwcCorrelation(comparison.Id, plan.Id, intentId);
        correlation.put('operationType', 'REVERT');
        installLwcManifestReadMock(comparison.Id, plan.Id, 200, 200);

        Test.startTest();
        Map<String, Object> result =
            DeploymentPlanController.saveLwcMergeManifestAndReconcileIntent(
                comparison.Id,
                plan.Id,
                LWC_SESSION_ID,
                JSON.serialize(correlation)
            );
        Test.stopTest();

        System.assertEquals(true, result.get('success'), String.valueOf(result));
        Map<String, Object> reconciliation = (Map<String, Object>) result.get(
            'publicationIntentReconciliation'
        );
        System.assertEquals(
            PublicationIntentPersistenceService.STATE_FULLY_RECONCILED,
            reconciliation.get('intentState')
        );
    }

    @IsTest
    static void saveLwcMergeManifest_rejectsMissingScope() {
        Connected_Org__c sourceOrg = createOrg('LWC15');
        Connected_Org__c destOrg = createOrg('LWC16');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-LWC-Missing'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-LWC-Missing'
        );

        Map<String, Object> noComparison = DeploymentPlanController.saveLwcMergeManifest(
            null,
            plan.Id,
            LWC_SESSION_ID
        );
        Map<String, Object> noPlan = DeploymentPlanController.saveLwcMergeManifest(
            comparison.Id,
            null,
            LWC_SESSION_ID
        );
        Map<String, Object> noSession = DeploymentPlanController.saveLwcMergeManifest(
            comparison.Id,
            plan.Id,
            '  '
        );

        System.assertNotEquals(true, noComparison.get('success'));
        System.assertNotEquals(true, noPlan.get('success'));
        System.assertNotEquals(true, noSession.get('success'));
    }

    @IsTest
    static void fetchLwcManifestBackendReadsForPersist_success() {
        Connected_Org__c sourceOrg = createOrg('LWC17');
        Connected_Org__c destOrg = createOrg('LWC18');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-LWC-Fetch'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-LWC-Fetch'
        );
        installLwcManifestReadMock(comparison.Id, plan.Id, 200, 200);

        Test.startTest();
        Map<String, Object> reads =
            DeploymentPlanController.fetchLwcManifestBackendReadsForPersist(
                comparison.Id,
                plan.Id,
                LWC_SESSION_ID
            );
        Test.stopTest();

        System.assertEquals(true, reads.get('success'), String.valueOf(reads));
        System.assertNotEquals(null, reads.get('manifestReadJson'));
        System.assertNotEquals(null, reads.get('sessionReadJson'));
    }

    @IsTest
    static void persistLwcMergeManifestFromBackendReads_persistsEnvelope() {
        Connected_Org__c sourceOrg = createOrg('LWC19');
        Connected_Org__c destOrg = createOrg('LWC20');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-LWC-PersistReads'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-LWC-PersistReads'
        );
        String manifestRead = lwcManifestReadJson(comparison.Id, plan.Id);
        String sessionRead = lwcSessionReadJson(
            new Map<String, Object>{
                'publishState' => 'PUBLISHED',
                'revertState' => 'NOT_REVERTED'
            }
        );

        Test.startTest();
        Map<String, Object> persisted =
            DeploymentPlanController.persistLwcMergeManifestFromBackendReads(
                comparison.Id,
                plan.Id,
                LWC_SESSION_ID,
                manifestRead,
                sessionRead
            );
        Test.stopTest();

        System.assertEquals(true, persisted.get('success'), String.valueOf(persisted));
        System.assertEquals(false, persisted.get('gitMutationPerformed'));
        DeploymentPlanController.DeploymentPlanState state =
            DeploymentPlanController.getLatestDeploymentPlanState(comparison.Id);
        System.assertNotEquals(null, state.latestLwcMergeManifestJson);
    }

    @IsTest
    static void saveLatestApexMergeManifest_rejectsInvalidInput() {
        Connected_Org__c sourceOrg = createOrg('ApexVal1');
        Connected_Org__c destOrg = createOrg('ApexVal2');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-Apex-Val'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Apex-Val'
        );

        Map<String, Object> missingPlan =
            DeploymentPlanController.saveLatestApexMergeManifest(null, '{}');
        Map<String, Object> missingJson =
            DeploymentPlanController.saveLatestApexMergeManifest(plan.Id, '  ');

        System.assertNotEquals(true, missingPlan.get('success'));
        System.assertNotEquals(true, missingJson.get('success'));
        System.assert(
            String.valueOf(missingPlan.get('message'))
                .contains('Deployment Plan Id is required.')
        );
        System.assert(
            String.valueOf(missingJson.get('message')).contains('Manifest JSON is required.')
        );
    }

    private class RevertRecoveryReadMock implements HttpCalloutMock {
        String responseBody;

        RevertRecoveryReadMock(String responseBody) {
            this.responseBody = responseBody;
        }

        public HTTPResponse respond(HTTPRequest req) {
            HttpResponse res = new HttpResponse();
            res.setStatusCode(200);
            res.setHeader('Content-Type', 'application/json');
            res.setBody(responseBody);
            return res;
        }
    }

    private static final String REVERT_SESSION_ID = 'sess_revert_safety_marker';
    private static final String REVERT_RECOVERY_JSON =
        '{"salesforceIntentId":"intent-revert-marker"}';

    @IsTest
    static void persistApexSupersededSafetyMarkerBeforeRevert_persistsActiveMarker() {
        Connected_Org__c sourceOrg = createOrg('RevMk1');
        Connected_Org__c destOrg = createOrg('RevMk2');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-Rev-Marker'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Rev-Marker'
        );

        Test.startTest();
        Map<String, Object> result =
            DeploymentPlanController.persistApexSupersededSafetyMarkerBeforeRevert(
                plan.Id,
                REVERT_SESSION_ID
            );
        Test.stopTest();

        System.assertEquals(true, result.get('success'), String.valueOf(result));
        Deployment_Plan__c updated = [
            SELECT Apex_Merge_Manifest_JSON__c
            FROM Deployment_Plan__c
            WHERE Id = :plan.Id
        ];
        Map<String, Object> manifest = (Map<String, Object>) JSON.deserializeUntyped(
            updated.Apex_Merge_Manifest_JSON__c
        );
        Map<String, Object> marker = (Map<String, Object>) manifest.get(
            'deploymentEvidenceSupersededMarker'
        );
        System.assertEquals(true, marker.get('active'));
        System.assertEquals(
            'APEX_PUBLICATION_REVERT_PENDING',
            marker.get('reason')
        );
        System.assertEquals(REVERT_SESSION_ID, marker.get('historicalMergeSessionId'));
    }

    @IsTest
    static void persistApexSupersededSafetyMarkerBeforeRevert_rejectsMissingInputs() {
        Connected_Org__c sourceOrg = createOrg('RevMk3');
        Connected_Org__c destOrg = createOrg('RevMk4');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-Rev-Marker-Val'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Rev-Marker-Val'
        );

        Map<String, Object> missingPlan =
            DeploymentPlanController.persistApexSupersededSafetyMarkerBeforeRevert(
                null,
                REVERT_SESSION_ID
            );
        Map<String, Object> missingSession =
            DeploymentPlanController.persistApexSupersededSafetyMarkerBeforeRevert(
                plan.Id,
                '  '
            );

        System.assertNotEquals(true, missingPlan.get('success'));
        System.assertNotEquals(true, missingSession.get('success'));
        System.assert(
            String.valueOf(missingPlan.get('message')).contains('deploymentPlanId')
        );
        System.assert(
            String.valueOf(missingSession.get('message')).contains('mergeSessionId')
        );
    }

    @IsTest
    static void rollbackApexRevertSafetyMarkerPending_requiresAuthoritativeRead() {
        Connected_Org__c sourceOrg = createOrg('RevRb1');
        Connected_Org__c destOrg = createOrg('RevRb2');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-Rev-Rollback'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Rev-Rollback'
        );

        Map<String, Object> result =
            DeploymentPlanController.rollbackApexRevertSafetyMarkerPending(
                plan.Id,
                REVERT_SESSION_ID
            );

        System.assertNotEquals(true, result.get('success'));
        System.assertEquals(true, result.get('markerRetained'));
        System.assertEquals(
            'AUTHORITATIVE_READ_REQUIRED',
            result.get('code')
        );
    }

    @IsTest
    static void reconcilePendingApexRevertSafetyMarker_confirmedRevertRetainsMarker() {
        Connected_Org__c sourceOrg = createOrg('RevRec1');
        Connected_Org__c destOrg = createOrg('RevRec2');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-Rev-Reconcile-Confirmed'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Rev-Reconcile-Confirmed'
        );
        DeploymentPlanController.persistApexSupersededSafetyMarkerBeforeRevert(
            plan.Id,
            REVERT_SESSION_ID
        );
        Test.setMock(
            HttpCalloutMock.class,
            new RevertRecoveryReadMock('{"status":"REVERTED"}')
        );

        Test.startTest();
        Map<String, Object> result =
            DeploymentPlanController.reconcilePendingApexRevertSafetyMarker(
                comparison.Id,
                plan.Id,
                REVERT_SESSION_ID,
                REVERT_RECOVERY_JSON
            );
        Test.stopTest();

        System.assertEquals(true, result.get('success'));
        System.assertEquals(true, result.get('confirmedRevert'));
        System.assertEquals(true, result.get('markerRetained'));
        Deployment_Plan__c updated = [
            SELECT Apex_Merge_Manifest_JSON__c
            FROM Deployment_Plan__c
            WHERE Id = :plan.Id
        ];
        Map<String, Object> manifest = (Map<String, Object>) JSON.deserializeUntyped(
            updated.Apex_Merge_Manifest_JSON__c
        );
        Map<String, Object> marker = (Map<String, Object>) manifest.get(
            'deploymentEvidenceSupersededMarker'
        );
        System.assertEquals(true, marker.get('active'));
    }

    @IsTest
    static void reconcilePendingApexRevertSafetyMarker_insufficientEvidenceRetainsMarker() {
        Connected_Org__c sourceOrg = createOrg('RevRec3');
        Connected_Org__c destOrg = createOrg('RevRec4');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-Rev-Reconcile-Insufficient'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Rev-Reconcile-Insufficient'
        );
        Test.setMock(
            HttpCalloutMock.class,
            new RevertRecoveryReadMock(
                '{"success":true,"publicationRecovery":{"operations":[]}}'
            )
        );

        Test.startTest();
        Map<String, Object> result =
            DeploymentPlanController.reconcilePendingApexRevertSafetyMarker(
                comparison.Id,
                plan.Id,
                REVERT_SESSION_ID,
                REVERT_RECOVERY_JSON
            );
        Test.stopTest();

        System.assertNotEquals(true, result.get('success'));
        System.assertEquals(true, result.get('markerRetained'));
        System.assertEquals('INSUFFICIENT_EVIDENCE', result.get('code'));
    }

    @IsTest
    static void reconcilePendingApexRevertSafetyMarker_provenNoMutationClearsMarker() {
        Connected_Org__c sourceOrg = createOrg('RevRec5');
        Connected_Org__c destOrg = createOrg('RevRec6');
        Metadata_Comparison__c comparison = createComparison(
            sourceOrg,
            destOrg,
            'Cmp-Rev-Reconcile-Clear'
        );
        Deployment_Plan__c plan = createPlan(
            comparison.Id,
            sourceOrg.Id,
            destOrg.Id,
            'DP-Rev-Reconcile-Clear'
        );
        DeploymentPlanController.persistApexSupersededSafetyMarkerBeforeRevert(
            plan.Id,
            REVERT_SESSION_ID
        );
        Test.setMock(
            HttpCalloutMock.class,
            new RevertRecoveryReadMock(
                '{"publicationRecovery":{"explicitNoRemoteMutationProven":true,"outcome":{"classification":"FAILED_PROVEN_NO_MUTATION"}}}'
            )
        );

        Test.startTest();
        Map<String, Object> result =
            DeploymentPlanController.reconcilePendingApexRevertSafetyMarker(
                comparison.Id,
                plan.Id,
                REVERT_SESSION_ID,
                REVERT_RECOVERY_JSON
            );
        Test.stopTest();

        System.assertEquals(true, result.get('success'));
        System.assertEquals(true, result.get('markerCleared'));
        System.assertEquals(false, result.get('markerRetained'));
        Deployment_Plan__c updated = [
            SELECT Apex_Merge_Manifest_JSON__c
            FROM Deployment_Plan__c
            WHERE Id = :plan.Id
        ];
        Map<String, Object> manifest = (Map<String, Object>) JSON.deserializeUntyped(
            updated.Apex_Merge_Manifest_JSON__c
        );
        Map<String, Object> marker = (Map<String, Object>) manifest.get(
            'deploymentEvidenceSupersededMarker'
        );
        System.assertEquals(false, marker.get('active'));
        System.assertEquals(
            'AUTHORITATIVE_NO_MUTATION_PROVEN',
            marker.get('clearReason')
        );
    }

    @IsTest
    static void reconcilePendingApexRevertSafetyMarker_rejectsMissingIds() {
        Map<String, Object> result =
            DeploymentPlanController.reconcilePendingApexRevertSafetyMarker(
                null,
                null,
                '',
                REVERT_RECOVERY_JSON
            );
        System.assertNotEquals(true, result.get('success'));
        System.assertEquals(true, result.get('markerRetained'));
        System.assert(
            String.valueOf(result.get('message')).contains('comparisonId')
        );
    }
}