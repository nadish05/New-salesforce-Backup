/**
 * HttpCalloutMock tests for ApexMergeController.
 */
@IsTest
private class ApexMergeControllerTest {

    private static final String MOCK_RT = 'must-never-appear-in-response';

    private virtual class MergeHttpMock implements HttpCalloutMock {
        String method;
        String endpoint;
        String body;
        Integer statusCode;
        String responseBody;

        MergeHttpMock(Integer statusCode, String responseBody) {
            this.statusCode = statusCode;
            this.responseBody = responseBody;
        }

        public HTTPResponse respond(HTTPRequest req) {
            this.method = req.getMethod();
            this.endpoint = req.getEndpoint();
            this.body = req.getBody();

            HttpResponse res = new HttpResponse();
            res.setHeader('Content-Type', 'application/json');
            res.setStatusCode(statusCode);
            res.setBody(responseBody);
            res.setStatus(statusCode >= 200 && statusCode < 300 ? 'OK' : 'Error');
            return res;
        }
    }

    private class MergeCaptureMock extends MergeHttpMock {
        MergeCaptureMock(Integer statusCode, String responseBody) {
            super(statusCode, responseBody);
        }
    }

    @IsTest
    static void createMergeSession_validPlan_postsSessionsEndpoint() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        MergeCaptureMock mock = new MergeCaptureMock(
            200,
            '{"success":true,"mergeSessionId":"sess_1"}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.createMergeSession(
            comparisonId,
            plan.Id,
            '[{"metadataName":"Foo","classFilePath":"classes/Foo.cls"}]'
        );
        Test.stopTest();

        System.assert(result.contains('sess_1'), result);
        System.assert(
            mock.endpoint.contains('/api/merge/apex/sessions'),
            mock.endpoint
        );
        System.assertEquals('POST', mock.method);
        System.assert(
            !result.contains(MOCK_RT),
            'Response must not leak credentials'
        );
        Map<String, Object> req =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        System.assert(req.containsKey('comparisonId'));
        System.assert(req.containsKey('deploymentPlanId'));
        System.assert(req.containsKey('repoUrl'));
        System.assert(req.containsKey('classes'));
        System.assert(req.containsKey('eligibleClasses'));
        System.assert(req.containsKey('refreshToken'), mock.body);
        System.assert(req.containsKey('instanceUrl'), mock.body);
        System.assert(req.containsKey('orgId'), mock.body);
    }

    @IsTest
    static void createMergeSession_wrongComparison_throws() {
        Id comparisonId = seedComparisonAndPlan();
        Id otherComparisonId = seedComparisonOnly();

        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        Boolean thrown = false;
        try {
            ApexMergeController.createMergeSession(
                otherComparisonId,
                plan.Id,
                '[]'
            );
        } catch (AuraHandledException e) {
            thrown = true;
        }
        System.assert(thrown, 'Expected plan/comparison mismatch to throw');
    }

    @IsTest
    static void previewClassMerge_postsPreviewSubresource() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        MergeCaptureMock mock = new MergeCaptureMock(
            200,
            '{"success":true,"status":"PREVIEWED"}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.previewClassMerge(
            comparisonId,
            plan.Id,
            'sess_preview',
            '{"metadataName":"Foo","mode":"FULL"}'
        );
        Test.stopTest();

        System.assert(result.contains('PREVIEWED'), result);
        System.assert(
            mock.endpoint.endsWith('/sess_preview/preview'),
            mock.endpoint
        );
    }

    @IsTest
    static void resolveClassMerge_postsResolveSubresource() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        MergeCaptureMock mock = new MergeCaptureMock(
            200,
            '{"success":true,"status":"RESOLVED"}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.resolveClassMerge(
            comparisonId,
            plan.Id,
            'sess_resolve',
            '{"metadataName":"Foo","mode":"FULL","resolutionStrategy":"ACCEPT_SOURCE"}'
        );
        Test.stopTest();

        System.assert(result.contains('RESOLVED'), result);
        System.assert(
            mock.endpoint.endsWith('/sess_resolve/resolve'),
            mock.endpoint
        );
        System.assertEquals('POST', mock.method);
    }

    @IsTest
    static void publishClassMerge_success_postsPublishSubresource() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        String backendResponse =
            '{"success":true,"publishState":"PUBLISHED","publishedCommitSha":"abc123def456",' +
            '"publishedAt":"2026-11-17T10:00:00.000Z",' +
            '"publishedClasses":[{"metadataName":"WeatherService","filePath":"force-app/main/default/classes/WeatherService.cls"}],' +
            '"inputMergePins":{"sourceHeadSha":"abc123def456","destinationHeadSha":"dst000"}}';

        MergeCaptureMock mock = new MergeCaptureMock(200, backendResponse);
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.publishClassMerge(
            comparisonId,
            plan.Id,
            'sess_publish',
            '{"metadataNames":["WeatherService"]}'
        );
        Test.stopTest();

        System.assert(
            mock.endpoint.endsWith('/sess_publish/publish'),
            'Publish endpoint: ' + mock.endpoint
        );
        System.assertEquals('POST', mock.method);

        Map<String, Object> req =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        System.assertEquals(String.valueOf(comparisonId), req.get('comparisonId'));
        System.assertEquals(String.valueOf(plan.Id), req.get('deploymentPlanId'));
        List<Object> names = (List<Object>) req.get('metadataNames');
        System.assertEquals(1, names.size());
        System.assertEquals('WeatherService', names[0]);
        System.assert(
            !req.containsKey('refreshToken'),
            'Publish must not attach destination credentials'
        );
        System.assert(
            !req.containsKey('repoUrl'),
            'Publish must not accept client repoUrl'
        );

        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals(true, parsed.get('success'));
        System.assertEquals('PUBLISHED', parsed.get('publishState'));
        System.assertEquals(
            'abc123def456',
            parsed.get('publishedCommitSha'),
            'publishedCommitSha must reach caller'
        );
        System.assert(
            result.contains('WeatherService'),
            'publishedClasses must be preserved'
        );
    }

    @IsTest
    static void publishClassMerge_staleSourceHead_returnsBackendErrorBody() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        String errorBody =
            '{"success":false,"code":"STALE_GIT_PINS","error":"Git branch HEAD SHAs changed since session creation."}';
        MergeCaptureMock mock = new MergeCaptureMock(409, errorBody);
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.publishClassMerge(
            comparisonId,
            plan.Id,
            'sess_stale',
            '{"metadataNames":["WeatherService"]}'
        );
        Test.stopTest();

        System.assert(result.contains('STALE_GIT_PINS'), result);
        System.assert(result.contains('HEAD SHAs changed'), result);
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertNotEquals(true, parsed.get('success'));
    }

    @IsTest
    static void publishClassMerge_unresolvedConflict_returnsBackendErrorBody() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        String errorBody =
            '{"success":false,"code":"UNRESOLVED_CONFLICT","error":"Missing resolution for WeatherService."}';
        MergeCaptureMock mock = new MergeCaptureMock(400, errorBody);
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.publishClassMerge(
            comparisonId,
            plan.Id,
            'sess_unresolved',
            '{"metadataNames":["WeatherService"]}'
        );
        Test.stopTest();

        System.assert(result.contains('UNRESOLVED_CONFLICT'), result);
        System.assert(
            !result.contains('"success":true'),
            'Must not report success on unresolved conflict'
        );
    }

    @IsTest
    static void publishClassMerge_backendHttpError_preservesStatus() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        MergeCaptureMock mock = new MergeCaptureMock(
            503,
            '{"success":false,"error":"Backend unavailable"}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.publishClassMerge(
            comparisonId,
            plan.Id,
            'sess_503',
            '{"metadataNames":["WeatherService"]}'
        );
        Test.stopTest();

        System.assert(result.contains('Backend unavailable'), result);
    }

    @IsTest
    static void publishClassMerge_backendHttpError_emptyBody_returnsFallbackJson() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        MergeCaptureMock mock = new MergeCaptureMock(502, '');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.publishClassMerge(
            comparisonId,
            plan.Id,
            'sess_502',
            '{"metadataNames":["WeatherService"]}'
        );
        Test.stopTest();

        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals(false, parsed.get('success'));
        System.assertEquals(502, parsed.get('statusCode'));
    }

    @IsTest
    static void publishClassMerge_wrongComparison_throws() {
        Id comparisonId = seedComparisonAndPlan();
        Id otherComparisonId = seedComparisonOnly();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        Boolean thrown = false;
        try {
            ApexMergeController.publishClassMerge(
                otherComparisonId,
                plan.Id,
                'sess_bad',
                '{"metadataNames":["WeatherService"]}'
            );
        } catch (AuraHandledException e) {
            thrown = true;
        }
        System.assert(thrown, 'Expected plan/comparison mismatch to throw');
    }

    @IsTest
    static void publishClassMerge_blankSessionId_returnsFailureJson() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        Test.startTest();
        String result = ApexMergeController.publishClassMerge(
            comparisonId,
            plan.Id,
            '',
            '{"metadataNames":["WeatherService"]}'
        );
        Test.stopTest();

        System.assert(result.contains('mergeSessionId is required'), result);
    }

    @IsTest
    static void revertPublishedMerge_success_postsRevertPublishSubresource() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        String backendResponse =
            '{"success":true,"mergeSessionId":"sess_revert","revertState":"REVERTED",' +
            '"revertCommitSha":"rev123","revertedAt":"2026-11-23T10:00:00.000Z",' +
            '"revertedClasses":[{"metadataName":"WeatherService","filePath":"classes/WeatherService.cls"}]}';

        MergeCaptureMock mock = new MergeCaptureMock(200, backendResponse);
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.revertPublishedMerge(
            comparisonId,
            plan.Id,
            'sess_revert',
            '{}'
        );
        Test.stopTest();

        System.assert(
            mock.endpoint.endsWith('/sess_revert/revert-publish'),
            'Revert endpoint: ' + mock.endpoint
        );
        System.assertEquals('POST', mock.method);

        Map<String, Object> req =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        System.assertEquals(String.valueOf(comparisonId), req.get('comparisonId'));
        System.assertEquals(String.valueOf(plan.Id), req.get('deploymentPlanId'));

        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals(true, parsed.get('success'));
        System.assertEquals('REVERTED', parsed.get('revertState'));
        System.assertEquals('rev123', parsed.get('revertCommitSha'));
    }

    @IsTest
    static void revertPublishedMerge_notEligible_returnsBackendErrorBody() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        String errorBody =
            '{"success":false,"code":"REVERT_NOT_ELIGIBLE","error":"Merge session has not been successfully published."}';
        MergeCaptureMock mock = new MergeCaptureMock(400, errorBody);
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.revertPublishedMerge(
            comparisonId,
            plan.Id,
            'sess_no_publish',
            '{}'
        );
        Test.stopTest();

        System.assert(result.contains('REVERT_NOT_ELIGIBLE'), result);
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertNotEquals(true, parsed.get('success'));
    }

    @IsTest
    static void revertPublishedMerge_blankSessionId_returnsFailureJson() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        Test.startTest();
        String result = ApexMergeController.revertPublishedMerge(
            comparisonId,
            plan.Id,
            '',
            '{}'
        );
        Test.stopTest();

        System.assert(result.contains('mergeSessionId is required'), result);
    }

    @IsTest
    static void revertPublishedMerge_wrongComparison_throws() {
        Id comparisonId = seedComparisonAndPlan();
        Id otherComparisonId = seedComparisonOnly();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        Boolean thrown = false;
        try {
            ApexMergeController.revertPublishedMerge(
                otherComparisonId,
                plan.Id,
                'sess_bad',
                '{}'
            );
        } catch (AuraHandledException e) {
            thrown = true;
        }
        System.assert(thrown, 'Expected plan/comparison mismatch to throw');
    }

    @IsTest
    static void revertPublishedMerge_backendHttpError_emptyBody_returnsFallbackJson() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        MergeCaptureMock mock = new MergeCaptureMock(502, '');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.revertPublishedMerge(
            comparisonId,
            plan.Id,
            'sess_revert_502',
            '{}'
        );
        Test.stopTest();

        System.assert(
            mock.endpoint.endsWith('/sess_revert_502/revert-publish'),
            mock.endpoint
        );
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals(false, parsed.get('success'));
        System.assertEquals(502, parsed.get('statusCode'));
    }

    @IsTest
    static void getMergeSessionStatus_success_getsSessionEndpoint() {
        String backendResponse =
            '{"success":true,"status":"RESOLVED","publish":{"publishState":"PUBLISHED"}}';

        MergeCaptureMock mock = new MergeCaptureMock(200, backendResponse);
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.getMergeSessionStatus('sess_status_1');
        Test.stopTest();

        System.assertEquals('GET', mock.method);
        System.assert(
            mock.endpoint.contains('/api/merge/apex/sessions/'),
            mock.endpoint
        );
        System.assert(
            mock.endpoint.endsWith('sess_status_1'),
            'Encoded session id path: ' + mock.endpoint
        );
        System.assert(String.isBlank(mock.body), 'GET must not send a body');
        System.assert(result.contains('RESOLVED'), result);
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals(true, parsed.get('success'));
    }

    @IsTest
    static void getMergeSessionStatus_revertedSession_returnsBackendBody() {
        String backendResponse =
            '{"success":true,"status":"REVERTED","revert":{"revertState":"REVERTED"}}';

        MergeCaptureMock mock = new MergeCaptureMock(200, backendResponse);
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.getMergeSessionStatus(' ms_reverted ');
        Test.stopTest();

        System.assert(result.contains('REVERTED'), result);
        System.assert(
            mock.endpoint.endsWith('ms_reverted'),
            'Trimmed session id: ' + mock.endpoint
        );
    }

    @IsTest
    static void getMergeSessionStatus_blankSessionId_returnsFailureJson() {
        Test.startTest();
        String result = ApexMergeController.getMergeSessionStatus('');
        Test.stopTest();

        System.assert(result.contains('mergeSessionId is required'), result);
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals(false, parsed.get('success'));
    }

    @IsTest
    static void getMergeSessionStatus_backendHttpError_preservesErrorBody() {
        String errorBody =
            '{"success":false,"code":"SESSION_NOT_FOUND","error":"Unknown session."}';
        MergeCaptureMock mock = new MergeCaptureMock(404, errorBody);
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.getMergeSessionStatus('sess_missing');
        Test.stopTest();

        System.assert(result.contains('SESSION_NOT_FOUND'), result);
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertNotEquals(true, parsed.get('success'));
    }

    @IsTest
    static void sealMergeManifest_blankSessionId_returnsFailureJson() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        Test.startTest();
        String result = ApexMergeController.sealMergeManifest(
            comparisonId,
            plan.Id,
            ''
        );
        Test.stopTest();

        System.assert(result.contains('mergeSessionId is required'), result);
    }

    @IsTest
    static void sealMergeManifest_postsSealSubresource() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        MergeCaptureMock mock = new MergeCaptureMock(
            200,
            '{"success":true,"apexMergeManifest":{"mergeManifestId":"man_1"},"mergeManifestId":"man_1"}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.sealMergeManifest(
            comparisonId,
            plan.Id,
            'sess_seal'
        );
        Test.stopTest();

        System.assert(result.contains('man_1'), result);
        System.assert(
            mock.endpoint.endsWith('/sess_seal/seal'),
            mock.endpoint
        );
    }

    @IsTest
    static void readApexMergeSessionForRecovery_postsReadWithOAuth() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        MergeCaptureMock mock = new MergeCaptureMock(
            200,
            '{"success":true,"publicationRecovery":{"operations":[]}}'
        );
        Test.setMock(HttpCalloutMock.class, mock);
        Test.startTest();
        String result = ApexMergeController.readApexMergeSessionForRecovery(
            comparisonId,
            plan.Id,
            'sess_read',
            '{"salesforceIntentId":"intent-1"}'
        );
        Test.stopTest();
        System.assert(result.contains('success'), result);
        System.assert(mock.endpoint.contains('/read'), mock.endpoint);
        Map<String, Object> body =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        System.assert(body.containsKey('refreshToken'), mock.body);
        System.assert(body.containsKey('instanceUrl'), mock.body);
        System.assertEquals('00Ddst0000000002', body.get('orgId'));
    }

    @IsTest
    static void readApexMergeSessionForRecovery_blankSessionId_returnsFailureJson() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        Test.startTest();
        String result = ApexMergeController.readApexMergeSessionForRecovery(
            comparisonId,
            plan.Id,
            '',
            '{"salesforceIntentId":"intent-1"}'
        );
        Test.stopTest();
        System.assert(result.contains('mergeSessionId is required'), result);
    }

    @IsTest
    static void readApexMergeSessionForRecovery_invalidRecoveryJson_returnsFailureJson() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        Test.startTest();
        String blank = ApexMergeController.readApexMergeSessionForRecovery(
            comparisonId,
            plan.Id,
            'sess_read',
            ''
        );
        String emptyObj = ApexMergeController.readApexMergeSessionForRecovery(
            comparisonId,
            plan.Id,
            'sess_read',
            '{}'
        );
        Test.stopTest();
        System.assert(blank.contains('recoveryVerificationJson is invalid'), blank);
        System.assert(emptyObj.contains('recoveryVerificationJson is invalid'), emptyObj);
    }

    private static final String GIT_SHA40 =
        'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

    @IsTest
    static void buildSanitizedSessionReadExtensions_filtersAllowedKeysOnly() {
        Map<String, Object> allowed = ApexMergeController.buildSanitizedSessionReadExtensions(
            '{"publishedFileReview":{"mode":"list","target":"PUBLISH"},' +
                '"gitOperationConfirmation":{"requested":true,"target":"PUBLISH"},' +
                '"recoveryVerification":{"intentId":"i1"},' +
                '"inspection":{"requested":true,"metadataName":"Foo"},' +
                '"activeWorkspace":{"requested":true},' +
                '"contentRequest":{"forbidden":true},"unknownKey":1}'
        );
        System.assertNotEquals(null, allowed);
        System.assert(allowed.containsKey('publishedFileReview'));
        System.assert(allowed.containsKey('gitOperationConfirmation'));
        System.assert(allowed.containsKey('recoveryVerification'));
        System.assert(allowed.containsKey('inspection'));
        System.assert(allowed.containsKey('activeWorkspace'));
        System.assert(!allowed.containsKey('contentRequest'));
        System.assert(!allowed.containsKey('unknownKey'));

        System.assertEquals(
            null,
            ApexMergeController.buildSanitizedSessionReadExtensions('')
        );
        System.assertEquals(
            null,
            ApexMergeController.buildSanitizedSessionReadExtensions('[]')
        );
        System.assertEquals(
            null,
            ApexMergeController.buildSanitizedSessionReadExtensions('{}')
        );
    }

    @IsTest
    static void readApexMergeSession_postsAuthorizedReadWithOAuth() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        MergeCaptureMock mock = new MergeCaptureMock(
            200,
            '{"success":true,"status":"RESOLVED"}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.readApexMergeSession(
            comparisonId,
            plan.Id,
            'sess_read_main',
            null
        );
        Test.stopTest();

        System.assert(result.contains('RESOLVED'), result);
        System.assertEquals('POST', mock.method);
        System.assert(
            mock.endpoint.endsWith('/sess_read_main/read'),
            mock.endpoint
        );
        Map<String, Object> body =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        System.assertEquals(String.valueOf(comparisonId), body.get('comparisonId'));
        System.assertEquals(String.valueOf(plan.Id), body.get('deploymentPlanId'));
        System.assert(body.containsKey('refreshToken'), mock.body);
        System.assert(body.containsKey('instanceUrl'), mock.body);
        System.assert(body.containsKey('orgId'), mock.body);
        System.assertEquals('00Ddst0000000002', body.get('orgId'));
        System.assert(
            !body.containsKey('publishedFileReview'),
            'Blank extensions must not be forwarded'
        );
        System.assert(!result.contains(MOCK_RT), result);
    }

    @IsTest
    static void readApexMergeSession_completedInspection_postsAuthWithExtensions() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        String inspectionResponse =
            '{"success":true,"completedApexInspection":{"inspectionScope":"COMPLETED_SEALED",' +
            '"status":"SEALED","classes":[{"metadataName":"Foo","mergeMode":"FULL","status":"RESOLVED"}],' +
            '"deploymentEvidence":{"deployable":true}}}';
        MergeCaptureMock mock = new MergeCaptureMock(200, inspectionResponse);
        Test.setMock(HttpCalloutMock.class, mock);

        String extensions =
            '{"inspection":{"requested":true,"metadataName":"Foo"}}';

        Test.startTest();
        String result = ApexMergeController.readApexMergeSession(
            comparisonId,
            plan.Id,
            'sess_inspect',
            extensions
        );
        Test.stopTest();

        System.assert(result.contains('completedApexInspection'), result);
        Map<String, Object> body =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        System.assert(body.containsKey('refreshToken'), mock.body);
        System.assert(body.containsKey('instanceUrl'), mock.body);
        System.assertEquals('00Ddst0000000002', body.get('orgId'));
        System.assert(body.containsKey('inspection'), mock.body);
        Map<String, Object> inspection =
            (Map<String, Object>) body.get('inspection');
        System.assertEquals(true, inspection.get('requested'));
        System.assertEquals('Foo', inspection.get('metadataName'));
        System.assertEquals(String.valueOf(comparisonId), body.get('comparisonId'));
        System.assertEquals(String.valueOf(plan.Id), body.get('deploymentPlanId'));
        System.assert(!result.contains(MOCK_RT), result);
    }

    @IsTest
    static void readApexMergeSession_activeWorkspace_postsAuthWithExtensions() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        String activeResponse =
            '{"success":true,"activeWorkspace":{"mergeSessionId":"sess_active",' +
            '"status":"IN_PROGRESS","classes":[]}}';
        MergeCaptureMock mock = new MergeCaptureMock(200, activeResponse);
        Test.setMock(HttpCalloutMock.class, mock);

        String extensions = '{"activeWorkspace":{"requested":true}}';

        Test.startTest();
        String result = ApexMergeController.readApexMergeSession(
            comparisonId,
            plan.Id,
            'sess_active',
            extensions
        );
        Test.stopTest();

        System.assert(result.contains('activeWorkspace'), result);
        Map<String, Object> body =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        System.assert(body.containsKey('activeWorkspace'), mock.body);
        Map<String, Object> activeWorkspace =
            (Map<String, Object>) body.get('activeWorkspace');
        System.assertEquals(true, activeWorkspace.get('requested'));
        System.assertEquals(String.valueOf(comparisonId), body.get('comparisonId'));
        System.assertEquals(String.valueOf(plan.Id), body.get('deploymentPlanId'));
        System.assert(body.containsKey('refreshToken'), mock.body);
        System.assert(!body.containsKey('inspection'), mock.body);
    }

    @IsTest
    static void readApexMergeSession_activeWorkspaceRequiresExplicitRequest() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        MergeCaptureMock mock = new MergeCaptureMock(
            200,
            '{"success":true,"status":"IN_PROGRESS"}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        String extensions = '{"activeWorkspace":{"requested":false}}';

        Test.startTest();
        ApexMergeController.readApexMergeSession(
            comparisonId,
            plan.Id,
            'sess_no_active',
            extensions
        );
        Test.stopTest();

        Map<String, Object> body =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        System.assert(
            !body.containsKey('activeWorkspace'),
            'activeWorkspace must not forward unless requested is true'
        );
    }

    @IsTest
    static void readApexMergeSession_missingDestinationOrgId_throwsBeforeCallout() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);
        Metadata_Comparison__c row = [
            SELECT Destination_Org__c
            FROM Metadata_Comparison__c
            WHERE Id = :comparisonId
            LIMIT 1
        ];
        update new Connected_Org__c(
            Id = row.Destination_Org__c,
            Org_ID__c = null
        );

        Boolean thrown = false;
        Test.startTest();
        try {
            ApexMergeController.readApexMergeSession(
                comparisonId,
                plan.Id,
                'sess_no_org',
                '{"inspection":{"requested":true}}'
            );
        } catch (AuraHandledException e) {
            thrown = true;
        }
        Test.stopTest();
        System.assertEquals(true, thrown);
    }

    @IsTest
    static void readApexMergeSession_publishedFileReviewList_forwardsContract() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        String listResponse =
            '{"success":true,"publishedFileReview":{"files":[' +
            '{"relativePath":"force-app/main/default/classes/Foo.cls"}]}}';
        MergeCaptureMock mock = new MergeCaptureMock(200, listResponse);
        Test.setMock(HttpCalloutMock.class, mock);

        String extensions =
            '{"publishedFileReview":{"requested":true,"mode":"list",' +
            '"target":"PUBLISH","commitSha":"' +
            GIT_SHA40 +
            '"}}';

        Test.startTest();
        String result = ApexMergeController.readApexMergeSession(
            comparisonId,
            plan.Id,
            'sess_list',
            extensions
        );
        Test.stopTest();

        Map<String, Object> body =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        Map<String, Object> review = (Map<String, Object>) body.get(
            'publishedFileReview'
        );
        System.assertNotEquals(null, review);
        System.assertEquals('list', review.get('mode'));
        System.assertEquals('PUBLISH', review.get('target'));
        System.assertEquals(GIT_SHA40, review.get('commitSha'));
        System.assert(result.contains('Foo.cls'), result);
    }

    @IsTest
    static void readApexMergeSession_publishedFileReviewContent_forwardsContract() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        String contentResponse =
            '{"success":true,"publishedFileReview":{"content":"public class Foo {}"}}';
        MergeCaptureMock mock = new MergeCaptureMock(200, contentResponse);
        Test.setMock(HttpCalloutMock.class, mock);

        String path = 'force-app/main/default/classes/Foo.cls';
        String extensions =
            '{"publishedFileReview":{"requested":true,"mode":"content",' +
            '"target":"PUBLISH","relativePath":"' +
            path +
            '","commitSha":"' +
            GIT_SHA40 +
            '"}}';

        Test.startTest();
        String result = ApexMergeController.readApexMergeSession(
            comparisonId,
            plan.Id,
            'sess_content',
            extensions
        );
        Test.stopTest();

        Map<String, Object> body =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        Map<String, Object> review = (Map<String, Object>) body.get(
            'publishedFileReview'
        );
        System.assertEquals('content', review.get('mode'));
        System.assertEquals(path, review.get('relativePath'));
        System.assert(result.contains('public class Foo'), result);
    }

    @IsTest
    static void readApexMergeSession_revertTarget_forwardsRestoredFileReview() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        MergeCaptureMock mock = new MergeCaptureMock(
            200,
            '{"success":true,"publishedFileReview":{"files":[' +
            '{"relativePath":"classes/Foo.cls"}]}}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        String revertSha = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
        String extensions =
            '{"publishedFileReview":{"requested":true,"mode":"list",' +
            '"target":"REVERT","commitSha":"' +
            revertSha +
            '"}}';

        Test.startTest();
        String result = ApexMergeController.readApexMergeSession(
            comparisonId,
            plan.Id,
            'sess_revert_review',
            extensions
        );
        Test.stopTest();

        Map<String, Object> body =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        Map<String, Object> review = (Map<String, Object>) body.get(
            'publishedFileReview'
        );
        System.assertEquals('REVERT', review.get('target'));
        System.assertEquals(revertSha, review.get('commitSha'));
        System.assert(result.contains('Foo.cls'), result);
    }

    @IsTest
    static void readApexMergeSession_gitOperationConfirmation_publish() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        MergeCaptureMock mock = new MergeCaptureMock(
            200,
            '{"success":true,"gitOperationConfirmation":{' +
            '"outcome":"CONFIRMED_PUBLICATION","publishState":"PUBLISHED"}}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        String extensions =
            '{"gitOperationConfirmation":{"requested":true,"target":"PUBLISH",' +
            '"backendOperationId":"op-pub-1","operationAttempt":2}}';

        Test.startTest();
        String result = ApexMergeController.readApexMergeSession(
            comparisonId,
            plan.Id,
            'sess_confirm_pub',
            extensions
        );
        Test.stopTest();

        Map<String, Object> body =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        Map<String, Object> confirm = (Map<String, Object>) body.get(
            'gitOperationConfirmation'
        );
        System.assertEquals('PUBLISH', confirm.get('target'));
        System.assertEquals('op-pub-1', confirm.get('backendOperationId'));
        System.assert(result.contains('CONFIRMED_PUBLICATION'), result);
    }

    @IsTest
    static void readApexMergeSession_gitOperationConfirmation_revert() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        MergeCaptureMock mock = new MergeCaptureMock(
            200,
            '{"success":true,"gitOperationConfirmation":{' +
            '"outcome":"CONFIRMED_REVERT","revertState":"REVERTED"}}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        String extensions =
            '{"gitOperationConfirmation":{"requested":true,"target":"REVERT",' +
            '"backendOperationId":"op-rev-9"}}';

        Test.startTest();
        String result = ApexMergeController.readApexMergeSession(
            comparisonId,
            plan.Id,
            'sess_confirm_rev',
            extensions
        );
        Test.stopTest();

        Map<String, Object> body =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        Map<String, Object> confirm = (Map<String, Object>) body.get(
            'gitOperationConfirmation'
        );
        System.assertEquals('REVERT', confirm.get('target'));
        System.assert(result.contains('CONFIRMED_REVERT'), result);
    }

    @IsTest
    static void readApexMergeSession_blankSessionId_returnsFailureJson() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        Test.startTest();
        String result = ApexMergeController.readApexMergeSession(
            comparisonId,
            plan.Id,
            '',
            '{}'
        );
        Test.stopTest();

        System.assert(result.contains('mergeSessionId is required'), result);
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals(false, parsed.get('success'));
    }

    @IsTest
    static void readApexMergeSession_wrongComparison_throws() {
        Id comparisonId = seedComparisonAndPlan();
        Id otherComparisonId = seedComparisonOnly();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        Boolean thrown = false;
        try {
            ApexMergeController.readApexMergeSession(
                otherComparisonId,
                plan.Id,
                'sess_bad',
                '{}'
            );
        } catch (AuraHandledException e) {
            thrown = true;
        }
        System.assert(thrown, 'Expected plan/comparison mismatch to throw');
    }

    @IsTest
    static void readApexMergeSession_backendRejected_preservesErrorBody() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        String errorBody =
            '{"success":false,"code":"SESSION_ACCESS_DENIED","error":"Session not authorized."}';
        MergeCaptureMock mock = new MergeCaptureMock(403, errorBody);
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.readApexMergeSession(
            comparisonId,
            plan.Id,
            'sess_denied',
            '{}'
        );
        Test.stopTest();

        System.assert(result.contains('SESSION_ACCESS_DENIED'), result);
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertNotEquals(true, parsed.get('success'));
    }

    @IsTest
    static void readApexMergeSession_backendHttpError_emptyBody_returnsFallbackJson() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        MergeCaptureMock mock = new MergeCaptureMock(502, '');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = ApexMergeController.readApexMergeSession(
            comparisonId,
            plan.Id,
            'sess_502',
            '{"publishedFileReview":{"requested":true,"mode":"list","target":"PUBLISH"}}'
        );
        Test.stopTest();

        System.assert(
            mock.endpoint.endsWith('/sess_502/read'),
            mock.endpoint
        );
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals(false, parsed.get('success'));
        System.assertEquals(502, parsed.get('statusCode'));
    }

    @IsTest
    static void readApexMergeSession_trimsSessionIdInEndpoint() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        MergeCaptureMock mock = new MergeCaptureMock(200, '{"success":true}');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        ApexMergeController.readApexMergeSession(
            comparisonId,
            plan.Id,
            ' trim_id ',
            null
        );
        Test.stopTest();

        System.assert(
            mock.endpoint.endsWith('/trim_id/read'),
            'Trimmed session id path: ' + mock.endpoint
        );
    }

    private static Deployment_Plan__c planForComparison(Id comparisonId) {
        return [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
    }

    private static Id seedComparisonOnly() {
        Connected_Org__c src = new Connected_Org__c(
            Name = 'Src',
            Org_ID__c = '00Dsrc0000000099',
            Instance_URL__c = 'https://src.example.com',
            Refresh_Token__c = MOCK_RT,
            Active__c = true
        );
        Connected_Org__c dst = new Connected_Org__c(
            Name = 'Dst',
            Org_ID__c = '00Ddst0000000098',
            Instance_URL__c = 'https://dst.example.com',
            Refresh_Token__c = MOCK_RT,
            Active__c = true
        );
        insert new List<Connected_Org__c>{ src, dst };

        Metadata_Comparison__c comparison = new Metadata_Comparison__c(
            Name = 'Cmp Other',
            Source_Org__c = src.Id,
            Destination_Org__c = dst.Id,
            Source_Branch__c = 'gym',
            Destination_Branch__c = 'agent'
        );
        insert comparison;
        return comparison.Id;
    }

    private static Id seedComparisonAndPlan() {
        Connected_Org__c src = new Connected_Org__c(
            Name = 'Src',
            Org_ID__c = '00Dsrc0000000001',
            Instance_URL__c = 'https://src.example.com',
            Refresh_Token__c = MOCK_RT,
            Active__c = true
        );
        Connected_Org__c dst = new Connected_Org__c(
            Name = 'Dst',
            Org_ID__c = '00Ddst0000000002',
            Instance_URL__c = 'https://dst.example.com',
            Refresh_Token__c = MOCK_RT,
            Active__c = true
        );
        insert new List<Connected_Org__c>{ src, dst };

        Metadata_Comparison__c comparison = new Metadata_Comparison__c(
            Name = 'Cmp Merge',
            Source_Org__c = src.Id,
            Destination_Org__c = dst.Id,
            Source_Branch__c = 'gym',
            Destination_Branch__c = 'agent'
        );
        insert comparison;

        insert new Deployment_Plan__c(
            Name = 'DP-Merge-Test',
            Metadata_Comparison__c = comparison.Id,
            Source_Org__c = src.Id,
            Destination_Org__c = dst.Id,
            Status__c = 'Draft'
        );

        return comparison.Id;
    }
}