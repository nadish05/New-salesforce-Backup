/**
 * HttpCalloutMock tests for LwcMergeController.
 */
@IsTest
private class LwcMergeControllerTest {

    private static final String MOCK_RT = 'must-never-appear-in-response';
    private static final String BUNDLE_ID =
        'customerDashboard::force-app/main/default/lwc/customerDashboard';
    private static final String DECL_ID =
        'class:CustomerDashboard:instance:method:loadCustomers';

    @TestVisible
    private static Integer calloutCount = 0;

    private virtual class LwcHttpMock implements HttpCalloutMock {
        String method;
        String endpoint;
        String body;
        Integer statusCode;
        String responseBody;

        LwcHttpMock(Integer statusCode, String responseBody) {
            this.statusCode = statusCode;
            this.responseBody = responseBody;
        }

        public HTTPResponse respond(HTTPRequest req) {
            calloutCount += 1;
            this.method = req.getMethod();
            this.endpoint = req.getEndpoint();
            this.body = req.getBody();

            HttpResponse res = new HttpResponse();
            res.setHeader('Content-Type', 'application/json');
            res.setStatusCode(statusCode);
            res.setBody(responseBody);
            res.setStatus(
                statusCode >= 200 && statusCode < 300 ? 'OK' : 'Error'
            );
            return res;
        }
    }

    private class LwcCaptureMock extends LwcHttpMock {
        LwcCaptureMock(Integer statusCode, String responseBody) {
            super(statusCode, responseBody);
        }
    }

    private class LwcCalloutExceptionMock implements HttpCalloutMock {
        public HTTPResponse respond(HTTPRequest req) {
            calloutCount += 1;
            throw new CalloutException(
                'Simulated timeout to https://secret.example?refreshToken=x'
            );
        }
    }

    private static void resetCalloutCount() {
        calloutCount = 0;
    }

    private static void assertExactlyCallouts(Integer expected, String context) {
        System.assertEquals(
            expected,
            calloutCount,
            context + ': expected HTTP callout count'
        );
    }

    private static void assertCapturedRequestBody(LwcHttpMock mock, String context) {
        System.assertNotEquals(
            null,
            mock.body,
            context + ': mock request body required after callout'
        );
    }

    private static Map<String, Object> parseCapturedRequest(
        LwcHttpMock mock,
        String context
    ) {
        assertExactlyCallouts(1, context);
        assertCapturedRequestBody(mock, context);
        return (Map<String, Object>) JSON.deserializeUntyped(mock.body);
    }

    private static Map<String, Object> parseControllerJson(
        String json,
        String context
    ) {
        System.assertNotEquals(
            null,
            json,
            context + ': controller response required'
        );
        return (Map<String, Object>) System.JSON.deserializeUntyped(json);
    }

    private static Deployment_Plan__c planFor(Id comparisonId) {
        return [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
    }

    @IsTest
    static void createLwcMergeSession_validPlan_postsWithServerContext() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);

        LwcCaptureMock mock = new LwcCaptureMock(
            201,
            '{"success":true,"lwcMergeSessionId":"lwc_sess_1"}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.createLwcMergeSession(
            comparisonId,
            plan.Id,
            '[{"metadataName":"customerDashboard","bundleDirectory":"force-app/main/default/lwc/customerDashboard","selectedFilePaths":["force-app/main/default/lwc/customerDashboard/customerDashboard.js"]}]'
        );
        Test.stopTest();

        System.assertEquals(1, calloutCount);
        System.assert(result.contains('lwc_sess_1'), result);
        System.assert(mock.endpoint.contains('/api/merge/lwc/sessions'), mock.endpoint);
        System.assertEquals('POST', mock.method);
        System.assert(!result.contains(MOCK_RT), 'Response must not leak credentials');

        Map<String, Object> req =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        System.assertEquals(String.valueOf(comparisonId), req.get('comparisonId'));
        System.assertEquals('00Ddst0000000002', req.get('orgId'));
        List<Object> bundles = (List<Object>) req.get('bundles');
        Map<String, Object> bundle = (Map<String, Object>) bundles[0];
        System.assertEquals('customerDashboard', bundle.get('metadataName'));
        System.assert(!bundle.containsKey('gitPins'));
    }

    @IsTest
    static void createLwcMergeSession_stripsUnknownNestedBundleFields() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);

        LwcCaptureMock mock = new LwcCaptureMock(201, '{"success":true}');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        LwcMergeController.createLwcMergeSession(
            comparisonId,
            plan.Id,
            '[{"metadataName":"customerDashboard","bundleDirectory":"force-app/main/default/lwc/customerDashboard","gitPins":{"source":"abc"},"inventory":{"files":[]},"selectedFilePaths":[],"evilNested":true}]'
        );
        Test.stopTest();

        Map<String, Object> req =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        Map<String, Object> bundle =
            (Map<String, Object>) ((List<Object>) req.get('bundles'))[0];
        System.assertEquals(3, bundle.keySet().size());
        System.assert(!bundle.containsKey('gitPins'));
        System.assert(!bundle.containsKey('inventory'));
        System.assert(!bundle.containsKey('evilNested'));
    }

    @IsTest
    static void createLwcMergeSession_mixedValidAndInvalid_rejectsWithoutCallout() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        Test.setMock(HttpCalloutMock.class, new LwcCaptureMock(201, '{}'));

        Test.startTest();
        String result = LwcMergeController.createLwcMergeSession(
            comparisonId,
            plan.Id,
            '[' +
                '{"metadataName":"customerDashboard","bundleDirectory":"force-app/main/default/lwc/customerDashboard","selectedFilePaths":[]},' +
                '{"metadataName":"","bundleDirectory":"force-app/main/default/lwc/bad"}' +
            ']'
        );
        Test.stopTest();

        System.assertEquals(0, calloutCount);
        System.assert(
            result.contains('metadataName and bundleDirectory'),
            result
        );
    }

    @IsTest
    static void createLwcMergeSession_emptyBundles_rejectsWithoutCallout() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        Test.setMock(HttpCalloutMock.class, new LwcCaptureMock(201, '{}'));

        Test.startTest();
        String result = LwcMergeController.createLwcMergeSession(
            comparisonId,
            plan.Id,
            '[]'
        );
        Test.stopTest();

        System.assertEquals(0, calloutCount);
        System.assert(result.contains('At least one eligible bundle'), result);
    }

    @IsTest
    static void createLwcMergeSession_wrongComparison_throwsNoCallout() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Id otherComparisonId = seedComparisonOnly();
        Deployment_Plan__c plan = planFor(comparisonId);

        Boolean thrown = false;
        try {
            LwcMergeController.createLwcMergeSession(otherComparisonId, plan.Id, '[]');
        } catch (AuraHandledException e) {
            thrown = true;
        }
        System.assert(thrown);
        System.assertEquals(0, calloutCount);
    }

    @IsTest
    static void createLwcMergeSession_nullComparison_throws() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        Boolean thrown = false;
        try {
            LwcMergeController.createLwcMergeSession(null, plan.Id, '[]');
        } catch (AuraHandledException e) {
            thrown = true;
        }
        System.assert(thrown);
    }

    @IsTest
    static void createLwcMergeSession_missingDestinationCredentials_throws() {
        Connected_Org__c dst = new Connected_Org__c(
            Name = 'DstNoCreds',
            Org_ID__c = '',
            Instance_URL__c = '',
            Refresh_Token__c = '',
            Active__c = true
        );
        Connected_Org__c src = new Connected_Org__c(
            Name = 'Src',
            Org_ID__c = '00Dsrc',
            Instance_URL__c = 'https://src.example.com',
            Refresh_Token__c = 'rt',
            Active__c = true
        );
        insert new List<Connected_Org__c>{ src, dst };
        Metadata_Comparison__c comparison = new Metadata_Comparison__c(
            Name = 'Cmp No Creds',
            Source_Org__c = src.Id,
            Destination_Org__c = dst.Id,
            Source_Branch__c = 'main',
            Destination_Branch__c = 'feat'
        );
        insert comparison;
        insert new Deployment_Plan__c(
            Name = 'DP-No-Creds',
            Metadata_Comparison__c = comparison.Id,
            Source_Org__c = src.Id,
            Destination_Org__c = dst.Id,
            Status__c = 'Draft'
        );

        Boolean thrown = false;
        try {
            LwcMergeController.createLwcMergeSession(
                comparison.Id,
                planFor(comparison.Id).Id,
                '[{"metadataName":"x","bundleDirectory":"force-app/main/default/lwc/x","selectedFilePaths":[]}]'
            );
        } catch (AuraHandledException e) {
            thrown = true;
        }
        System.assert(thrown);
    }

    @IsTest
    static void getLwcMergeSession_usesPostReadAlias() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            200,
            '{"success":true,"lwcMergeSessionId":"lwc_read","revision":2}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        LwcMergeController.getLwcMergeSession(comparisonId, plan.Id, 'lwc_read');
        Test.stopTest();

        System.assertEquals(1, calloutCount);
        System.assert(mock.endpoint.endsWith('/lwc_read/read'), mock.endpoint);
        Map<String, Object> req =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        System.assertEquals(5, req.keySet().size());
        System.assert(!req.containsKey('expectedRevision'));
    }

    @IsTest
    static void getLwcMergeSession_forwardsContentRequest() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            200,
            '{"success":true,"lwcMergeSessionId":"lwc_read","revision":3,"sessionEnvelopeProjection":"CONTENT_READ_BOUNDED","fileContentPreview":{"bundleId":"' +
                BUNDLE_ID +
                '","relativePath":"force-app/main/default/lwc/customerDashboard/customerDashboard.js","revision":3}}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        String requestJson =
            '{"bundleId":"' +
            BUNDLE_ID +
            '","relativePath":"force-app/main/default/lwc/customerDashboard/customerDashboard.js","expectedRevision":3}';

        Test.startTest();
        String result = LwcMergeController.getLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_read',
            requestJson
        );
        Test.stopTest();

        System.assertEquals(1, calloutCount);
        System.assert(result.contains('CONTENT_READ_BOUNDED'), result);
        Map<String, Object> req =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        System.assert(req.containsKey('contentRequest'), mock.body);
        Map<String, Object> contentRequest =
            (Map<String, Object>) req.get('contentRequest');
        System.assertEquals(BUNDLE_ID, contentRequest.get('bundleId'));
        System.assertEquals(
            'force-app/main/default/lwc/customerDashboard/customerDashboard.js',
            contentRequest.get('relativePath')
        );
        System.assertEquals(3, contentRequest.get('expectedRevision'));
        System.assert(!result.contains(MOCK_RT), 'Response must not leak credentials');
    }

    @IsTest
    static void getLwcMergeSession_invalidContentRequest_rejectedLocally() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        resetCalloutCount();

        Test.startTest();
        String result = LwcMergeController.getLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_read',
            '{"bundleId":"","relativePath":"x.js"}'
        );
        Test.stopTest();

        System.assertEquals(0, calloutCount);
        System.assert(result.contains('contentRequest requires'), result);
    }

    @IsTest
    static void getLwcMergeSession_backend404_preservesBody() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            404,
            '{"success":false,"code":"LWC_SESSION_NOT_FOUND","error":"Unknown session."}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.getLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_missing'
        );
        Test.stopTest();
        System.assert(result.contains('LWC_SESSION_NOT_FOUND'), result);
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals(404, parsed.get('statusCode'));
    }

    @IsTest
    static void getLwcMergeSession_http400_preservesBody() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            400,
            '{"success":false,"code":"LWC_INVALID_REQUEST","error":"Invalid."}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.getLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_400'
        );
        Test.stopTest();
        System.assert(result.contains('LWC_INVALID_REQUEST'), result);
    }

    @IsTest
    static void getLwcMergeSession_http410_preservesBody() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            410,
            '{"success":false,"code":"LWC_SESSION_EXPIRED","error":"Expired."}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.getLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_410'
        );
        Test.stopTest();
        System.assert(result.contains('LWC_SESSION_EXPIRED'), result);
    }

    @IsTest
    static void getLwcMergeSession_empty200_invalidResponse() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(200, '');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.getLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_empty'
        );
        Test.stopTest();
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals(false, parsed.get('success'));
        System.assertEquals('INVALID_RESPONSE', parsed.get('transportOutcome'));
    }

    @IsTest
    static void previewLwcMerge_ignoresUnsupportedClientFields() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(200, '{"success":true}');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        LwcMergeController.previewLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_prev',
            '{"expectedRevision":1,"refreshToken":"evil","repoUrl":"https://evil","fileChoices":[]}'
        );
        Test.stopTest();

        Map<String, Object> req =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        System.assert(!req.containsKey('expectedRevision'));
        System.assert(!req.containsKey('fileChoices'));
        System.assert(!req.containsKey('repoUrl'));
        System.assertEquals(MOCK_RT, req.get('refreshToken'));
        System.assertEquals(1, calloutCount);
    }

    @IsTest
    static void previewLwcMerge_backend401_preservesBody() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            401,
            '{"success":false,"code":"LWC_DESTINATION_AUTH_FAILED","error":"Auth failed."}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.previewLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_401',
            '{}'
        );
        Test.stopTest();
        System.assert(result.contains('LWC_DESTINATION_AUTH_FAILED'), result);
    }

    @IsTest
    static void previewLwcMerge_http422_preservesBody() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            422,
            '{"success":false,"code":"LWC_UNRESOLVED_CONFLICT","error":"Conflict."}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.previewLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_422',
            '{}'
        );
        Test.stopTest();
        System.assert(result.contains('LWC_UNRESOLVED_CONFLICT'), result);
    }

    @IsTest
    static void previewLwcMerge_invalidJsonResponse() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(200, 'not-json');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.previewLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_badjson',
            '{}'
        );
        Test.stopTest();
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals('INVALID_RESPONSE', parsed.get('transportOutcome'));
    }

    @IsTest
    static void previewLwcMerge_htmlResponse() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(200, '<html><body>error</body></html>');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.previewLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_html',
            '{}'
        );
        Test.stopTest();
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals('INVALID_RESPONSE', parsed.get('transportOutcome'));
        System.assert(
            !result.contains('refreshToken'),
            'Must not echo response body'
        );
    }

    @IsTest
    static void previewLwcMerge_calloutException_safeMessage() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        Test.setMock(HttpCalloutMock.class, new LwcCalloutExceptionMock());

        Test.startTest();
        String result = LwcMergeController.previewLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_timeout',
            '{}'
        );
        Test.stopTest();
        System.assert(result.contains('Backend callout failed'), result);
        System.assert(
            !result.contains('refreshToken'),
            'Must not expose sensitive exception text'
        );
    }

    @IsTest
    static void resolveLwcMerge_postsContractFaithfulBody() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(200, '{"success":true}');
        Test.setMock(HttpCalloutMock.class, mock);

        String requestJson =
            '{"expectedRevision":2,"fileChoices":[{"bundleIdentity":"' +
            BUNDLE_ID +
            '","relativePath":"customerDashboard.js","strategy":"ACCEPT_SOURCE"}],"declarationChoices":[],"unexpected":true}';

        Test.startTest();
        LwcMergeController.resolveLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_res',
            requestJson
        );
        Test.stopTest();

        Map<String, Object> req = parseCapturedRequest(mock, 'resolveContract');
        System.assert(!req.containsKey('unexpected'));
        System.assertEquals(2, req.get('expectedRevision'));
        List<Object> choices = (List<Object>) req.get('fileChoices');
        Map<String, Object> choice = (Map<String, Object>) choices[0];
        System.assertEquals(BUNDLE_ID, choice.get('bundleIdentity'));
        System.assertEquals('customerDashboard.js', choice.get('relativePath'));
        System.assertEquals('ACCEPT_SOURCE', choice.get('strategy'));
    }

    @IsTest
    static void resolveLwcMerge_declarationChoice_contract() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(200, '{"success":true}');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        LwcMergeController.resolveLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_decl',
            '{"expectedRevision":3,"fileChoices":[],"declarationChoices":[{"bundleIdentity":"' +
                BUNDLE_ID +
                '","relativePath":"customerDashboard.js","declarationId":"' +
                DECL_ID +
                '","strategy":"ACCEPT_DESTINATION"}]}'
        );
        Test.stopTest();

        Map<String, Object> req =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        List<Object> decls = (List<Object>) req.get('declarationChoices');
        Map<String, Object> entry = (Map<String, Object>) decls[0];
        System.assertEquals(DECL_ID, entry.get('declarationId'));
        System.assertEquals('ACCEPT_DESTINATION', entry.get('strategy'));
    }

    @IsTest
    static void resolveLwcMerge_rejectsAcceptMerged_noCallout() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        Test.setMock(HttpCalloutMock.class, new LwcCaptureMock(200, '{}'));

        Test.startTest();
        String result = LwcMergeController.resolveLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_res',
            '{"expectedRevision":2,"fileChoices":[{"bundleIdentity":"' +
                BUNDLE_ID +
                '","relativePath":"customerDashboard.js","strategy":"ACCEPT_MERGED"}]}'
        );
        Test.stopTest();
        System.assertEquals(0, calloutCount);
        Map<String, Object> parsed = parseControllerJson(result, 'rejectAcceptMerged');
        System.assertEquals(false, parsed.get('success'), result);
        String err = String.valueOf(parsed.get('error'));
        System.assert(
            err.contains('no valid bundleIdentity') ||
                err.contains('strategy'),
            'Expected invalid file choice rejection: ' + err
        );
    }

    @IsTest
    static void resolveLwcMerge_rejectsBothFileAliases_noCallout() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        Test.setMock(HttpCalloutMock.class, new LwcCaptureMock(200, '{}'));

        Test.startTest();
        String result = LwcMergeController.resolveLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_res',
            '{"expectedRevision":2,"fileChoices":[{"bundleIdentity":"' +
                BUNDLE_ID +
                '","relativePath":"customerDashboard.js","strategy":"ACCEPT_SOURCE"}],"fileResolutions":[{"bundleIdentity":"x","relativePath":"y.js","strategy":"ACCEPT_SOURCE"}]}'
        );
        Test.stopTest();
        System.assertEquals(0, calloutCount);
        System.assert(result.contains('either fileChoices or fileResolutions'), result);
    }

    @IsTest
    static void resolveLwcMerge_missingRevision_noCallout() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        Test.setMock(HttpCalloutMock.class, new LwcCaptureMock(200, '{}'));

        Test.startTest();
        String result = LwcMergeController.resolveLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_res',
            '{"fileChoices":[{"bundleIdentity":"' +
                BUNDLE_ID +
                '","relativePath":"customerDashboard.js","strategy":"ACCEPT_SOURCE"}]}'
        );
        Test.stopTest();
        System.assertEquals(0, calloutCount);
        System.assert(result.contains('expectedRevision'), result);
    }

    @IsTest
    static void resolveLwcMerge_fractionalRevision_noCallout() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        Test.setMock(HttpCalloutMock.class, new LwcCaptureMock(200, '{}'));

        Test.startTest();
        String result = LwcMergeController.resolveLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_res',
            '{"expectedRevision":2.5,"fileChoices":[{"bundleIdentity":"' +
                BUNDLE_ID +
                '","relativePath":"customerDashboard.js","strategy":"ACCEPT_SOURCE"}]}'
        );
        Test.stopTest();
        System.assertEquals(0, calloutCount);
        System.assert(result.contains('expectedRevision'), result);
    }

    @IsTest
    static void approveLwcMerge_scopeContract() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(200, '{"success":true}');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        LwcMergeController.approveLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_app',
            '{"expectedRevision":3,"scopeApprovals":[{"bundleIdentity":"' +
                BUNDLE_ID +
                '","relativePath":"customerDashboard.css","approvalKey":"evil"}],"deletionApprovals":[]}'
        );
        Test.stopTest();

        Map<String, Object> req =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        List<Object> scopes = (List<Object>) req.get('scopeApprovals');
        Map<String, Object> scope = (Map<String, Object>) scopes[0];
        System.assertEquals(BUNDLE_ID, scope.get('bundleIdentity'));
        System.assertEquals('customerDashboard.css', scope.get('relativePath'));
        System.assert(!scope.containsKey('approvalKey'));
    }

    @IsTest
    static void approveLwcMerge_fileDeletionContract() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(200, '{"success":true}');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        LwcMergeController.approveLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_app_del',
            '{"expectedRevision":4,"scopeApprovals":[],"deletionApprovals":[{"bundleIdentity":"' +
                BUNDLE_ID +
                '","relativePath":"customerDashboard.css","kind":"FILE_DELETION"}]}'
        );
        Test.stopTest();

        Map<String, Object> req =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        Map<String, Object> del =
            (Map<String, Object>) ((List<Object>) req.get('deletionApprovals'))[0];
        System.assertEquals('FILE_DELETION', del.get('kind'));
    }

    @IsTest
    static void approveLwcMerge_declarationDeletionContract() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(200, '{"success":true}');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        LwcMergeController.approveLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_app_decl',
            '{"expectedRevision":5,"scopeApprovals":[],"deletionApprovals":[{"bundleIdentity":"' +
                BUNDLE_ID +
                '","relativePath":"customerDashboard.js","declarationId":"' +
                DECL_ID +
                '","kind":"DECLARATION_DELETION"}]}'
        );
        Test.stopTest();

        Map<String, Object> del =
            (Map<String, Object>)
                ((List<Object>)
                    ((Map<String, Object>) JSON.deserializeUntyped(mock.body))
                        .get('deletionApprovals'))[0];
        System.assertEquals(DECL_ID, del.get('declarationId'));
    }

    @IsTest
    static void approveLwcMerge_bundleRemovalContract() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(200, '{"success":true}');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        LwcMergeController.approveLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_app_bundle',
            '{"expectedRevision":6,"scopeApprovals":[],"deletionApprovals":[{"bundleIdentity":"' +
                BUNDLE_ID +
                '","kind":"BUNDLE_REMOVAL"}]}'
        );
        Test.stopTest();

        Map<String, Object> del =
            (Map<String, Object>)
                ((List<Object>)
                    ((Map<String, Object>) JSON.deserializeUntyped(mock.body))
                        .get('deletionApprovals'))[0];
        System.assertEquals('BUNDLE_REMOVAL', del.get('kind'));
        System.assert(!del.containsKey('relativePath'));
    }

    @IsTest
    static void approveLwcMerge_empty_noCallout() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        Test.setMock(HttpCalloutMock.class, new LwcCaptureMock(200, '{}'));

        Test.startTest();
        String result = LwcMergeController.approveLwcMerge(
            comparisonId,
            plan.Id,
            'lwc_app',
            '{"expectedRevision":1,"scopeApprovals":[],"deletionApprovals":[]}'
        );
        Test.stopTest();
        System.assertEquals(0, calloutCount);
        System.assert(result.contains('At least one scope or deletion'), result);
    }

    @IsTest
    static void sealLwcMergeSession_postsSeal() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            200,
            '{"success":true,"manifest":{"mergeManifestId":"man_lwc"}}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.sealLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_seal',
            '{"expectedRevision":4}'
        );
        Test.stopTest();
        System.assert(result.contains('man_lwc'), result);
        Map<String, Object> req =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        System.assertEquals(4, req.get('expectedRevision'));
        System.assertEquals(6, req.keySet().size());
    }

    @IsTest
    static void sealLwcMergeSession_missingRevision_noCallout() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        Test.setMock(HttpCalloutMock.class, new LwcCaptureMock(200, '{}'));

        Test.startTest();
        String result = LwcMergeController.sealLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_seal',
            '{}'
        );
        Test.stopTest();
        System.assertEquals(0, calloutCount);
        System.assert(result.contains('expectedRevision'), result);
    }

    @IsTest
    static void getLwcMergeManifest_usesPostManifestRead() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            200,
            '{"success":true,"manifest":{"mergeManifestId":"man_1"}}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.getLwcMergeManifest(
            comparisonId,
            plan.Id,
            'lwc_man'
        );
        Test.stopTest();
        System.assert(result.contains('man_1'), result);
        System.assert(mock.endpoint.endsWith('/lwc_man/manifest/read'), mock.endpoint);
    }

    @IsTest
    static void getLwcMergeArtifact_usesPostArtifactRead() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            200,
            '{"success":true,"artifactId":"art1","contentBase64":"YQ=="}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.getLwcMergeArtifact(
            comparisonId,
            plan.Id,
            'lwc_art',
            'art1'
        );
        Test.stopTest();
        System.assert(result.contains('art1'), result);
        System.assert(mock.endpoint.contains('/artifacts/art1/read'), mock.endpoint);
    }

    @IsTest
    static void publishLwcMergeSession_success_preservesBackendBody() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        String backendResponse =
            '{"success":true,"publication":{"publishState":"PUBLISHED","publishedCommitSha":"sha123","freshRemoteVerification":true},"revision":5}';
        LwcCaptureMock mock = new LwcCaptureMock(200, backendResponse);
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.publishLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_pub',
            '{"expectedRevision":5}'
        );
        Test.stopTest();
        assertExactlyCallouts(1, 'publishSuccess');
        Map<String, Object> parsed = parseControllerJson(result, 'publishSuccess');
        System.assertNotEquals(null, parsed.get('publication'), result);
        Map<String, Object> publication =
            (Map<String, Object>) parsed.get('publication');
        System.assertEquals('PUBLISHED', publication.get('publishState'));
    }

    @IsTest
    static void publishLwcMergeSession_noChanges_preservesBackendBody() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            200,
            '{"success":true,"publication":{"publishState":"NO_CHANGES"},"revision":6}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.publishLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_pub_nc',
            '{"expectedRevision":6}'
        );
        Test.stopTest();
        System.assert(result.contains('NO_CHANGES'), result);
    }

    @IsTest
    static void publishLwcMergeSession_historicalIdempotent() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            200,
            '{"success":true,"idempotent":true,"publication":{"publishState":"PUBLISHED","freshRemoteVerification":false,"verificationScope":"historical_stored_evidence"},"revision":7}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.publishLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_pub_hist',
            '{"expectedRevision":7}'
        );
        Test.stopTest();
        System.assert(result.contains('historical_stored_evidence'), result);
        System.assert(result.contains('freshRemoteVerification'), result);
    }

    @IsTest
    static void publishLwcMergeSession_forwardsManifestDigest() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(200, '{"success":true}');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        LwcMergeController.publishLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_pub_digest',
            '{"expectedRevision":1,"manifestDigest":"abc123digest"}'
        );
        Test.stopTest();
        Map<String, Object> req =
            (Map<String, Object>) JSON.deserializeUntyped(mock.body);
        System.assertEquals('abc123digest', req.get('manifestDigest'));
    }

    @IsTest
    static void publishLwcMergeSession_conflictingDigests_noCallout() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        Test.setMock(HttpCalloutMock.class, new LwcCaptureMock(200, '{}'));

        Test.startTest();
        String result = LwcMergeController.publishLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_pub_bad',
            '{"expectedRevision":1,"integrityDigest":"a","manifestDigest":"b"}'
        );
        Test.stopTest();
        System.assertEquals(0, calloutCount);
        System.assert(result.contains('integrityDigest and manifestDigest'), result);
    }

    @IsTest
    static void publishLwcMergeSession_notAuthorized_preserves403Body() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            403,
            '{"success":false,"code":"LWC_PUBLISH_NOT_AUTHORIZED","error":"Repository is not authorized for publication.","details":{"reason":"TRUSTED_REPOSITORY_WRITE_UNAVAILABLE"}}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.publishLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_pub_denied',
            '{"expectedRevision":1}'
        );
        Test.stopTest();
        System.assert(result.contains('LWC_PUBLISH_NOT_AUTHORIZED'), result);
        System.assert(result.contains('TRUSTED_REPOSITORY_WRITE_UNAVAILABLE'), result);
    }

    @IsTest
    static void publishLwcMergeSession_outcomeUnknown_preserves502Body() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            502,
            '{"success":false,"code":"LWC_PUBLISH_OUTCOME_UNKNOWN","error":"Publish outcome could not be confirmed."}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.publishLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_pub_unknown',
            '{"expectedRevision":1}'
        );
        Test.stopTest();
        System.assert(result.contains('LWC_PUBLISH_OUTCOME_UNKNOWN'), result);
    }

    @IsTest
    static void publishLwcMergeSession_calloutException_uncertainNoRetry() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        Test.setMock(HttpCalloutMock.class, new LwcCalloutExceptionMock());

        Test.startTest();
        String result = LwcMergeController.publishLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_pub_timeout',
            '{"expectedRevision":1}'
        );
        Test.stopTest();
        System.assertEquals(1, calloutCount);
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals(true, parsed.get('mutationOutcomeUnknown'));
        System.assertEquals('UNKNOWN', parsed.get('transportOutcome'));
        System.assertEquals('publish', parsed.get('operation'));
        System.assert(
            !result.contains('refreshToken'),
            'Must not expose exception details'
        );
    }

    @IsTest
    static void publishLwcMergeSession_empty502_uncertainWithStatus() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(502, '');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.publishLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_pub_502',
            '{"expectedRevision":1}'
        );
        Test.stopTest();
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals(true, parsed.get('mutationOutcomeUnknown'));
        System.assertEquals(502, parsed.get('statusCode'));
        System.assert(
            !parsed.containsKey('code'),
            'Must not fabricate backend codes'
        );
    }

    @IsTest
    static void publishLwcMergeSession_empty504_uncertainWithStatus() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(504, '');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.publishLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_pub_504',
            '{"expectedRevision":1}'
        );
        Test.stopTest();
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals(true, parsed.get('mutationOutcomeUnknown'));
        System.assertEquals(504, parsed.get('statusCode'));
    }

    @IsTest
    static void publishLwcMergeSession_malformed502_uncertainWithStatus() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(502, '{not-json');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.publishLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_pub_502_bad',
            '{"expectedRevision":1}'
        );
        Test.stopTest();
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals('UNKNOWN', parsed.get('transportOutcome'));
        System.assertEquals(502, parsed.get('statusCode'));
    }

    @IsTest
    static void publishLwcMergeSession_html502_uncertainWithStatus() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            502,
            '<html><body>Bad Gateway</body></html>'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.publishLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_pub_502_html',
            '{"expectedRevision":1}'
        );
        Test.stopTest();
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals(true, parsed.get('mutationOutcomeUnknown'));
        System.assertEquals(502, parsed.get('statusCode'));
    }

    @IsTest
    static void revertLwcMergePublication_empty502_uncertainWithStatus() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(502, '');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.revertLwcMergePublication(
            comparisonId,
            plan.Id,
            'lwc_rev_502',
            '{"expectedRevision":1}'
        );
        Test.stopTest();
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals('revert', parsed.get('operation'));
        System.assertEquals(true, parsed.get('mutationOutcomeUnknown'));
        System.assertEquals(502, parsed.get('statusCode'));
    }

    @IsTest
    static void publishLwcMergeSession_empty200_uncertain() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(200, '');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.publishLwcMergeSession(
            comparisonId,
            plan.Id,
            'lwc_pub_empty',
            '{"expectedRevision":1}'
        );
        Test.stopTest();
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals(true, parsed.get('mutationOutcomeUnknown'));
    }

    @IsTest
    static void revertLwcMergePublication_success_preservesPublicationShape() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        String backendResponse =
            '{"success":true,"lwcMergeSessionId":"lwc_rev","publication":{"revertState":"REVERTED","revertCommitSha":"rev123","publishState":"PUBLISHED"},"revision":8}';
        LwcCaptureMock mock = new LwcCaptureMock(200, backendResponse);
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.revertLwcMergePublication(
            comparisonId,
            plan.Id,
            'lwc_rev',
            '{"expectedRevision":8}'
        );
        Test.stopTest();
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        Map<String, Object> publication =
            (Map<String, Object>) parsed.get('publication');
        System.assertEquals('REVERTED', publication.get('revertState'));
        System.assertEquals('rev123', publication.get('revertCommitSha'));
        System.assertEquals(8, parsed.get('revision'));
    }

    @IsTest
    static void revertLwcMergePublication_outcomeUnknown_preserves502() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        LwcCaptureMock mock = new LwcCaptureMock(
            502,
            '{"success":false,"code":"LWC_REVERT_OUTCOME_UNKNOWN","error":"Revert outcome is unknown."}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = LwcMergeController.revertLwcMergePublication(
            comparisonId,
            plan.Id,
            'lwc_rev_unknown',
            '{"expectedRevision":2}'
        );
        Test.stopTest();
        System.assert(result.contains('LWC_REVERT_OUTCOME_UNKNOWN'), result);
    }

    @IsTest
    static void revertLwcMergePublication_calloutException_uncertainNoRetry() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planFor(comparisonId);
        Test.setMock(HttpCalloutMock.class, new LwcCalloutExceptionMock());

        Test.startTest();
        String result = LwcMergeController.revertLwcMergePublication(
            comparisonId,
            plan.Id,
            'lwc_rev_timeout',
            '{"expectedRevision":1}'
        );
        Test.stopTest();
        System.assertEquals(1, calloutCount);
        Map<String, Object> parsed =
            (Map<String, Object>) JSON.deserializeUntyped(result);
        System.assertEquals('revert', parsed.get('operation'));
        System.assertEquals(true, parsed.get('mutationOutcomeUnknown'));
    }

    @IsTest
    static void nullDeploymentPlanId_throwsBeforeCallout() {
        resetCalloutCount();
        Id comparisonId = seedComparisonAndPlan();
        Boolean thrown = false;
        try {
            LwcMergeController.publishLwcMergeSession(
                comparisonId,
                null,
                'lwc_x',
                '{"expectedRevision":1}'
            );
        } catch (AuraHandledException e) {
            thrown = true;
        }
        System.assert(thrown);
        System.assertEquals(0, calloutCount);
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
            Name = 'Cmp LWC',
            Source_Org__c = src.Id,
            Destination_Org__c = dst.Id,
            Source_Branch__c = 'gym',
            Destination_Branch__c = 'agent'
        );
        insert comparison;

        insert new Deployment_Plan__c(
            Name = 'DP-LWC-Test',
            Metadata_Comparison__c = comparison.Id,
            Source_Org__c = src.Id,
            Destination_Org__c = dst.Id,
            Status__c = 'Draft'
        );

        return comparison.Id;
    }
}