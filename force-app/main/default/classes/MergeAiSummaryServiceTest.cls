/**
 * HttpCalloutMock tests for MergeAiSummaryService / Controller.
 */
@IsTest
private class MergeAiSummaryServiceTest {

    private static final String MOCK_RT = 'test-refresh-token';
    private static final String COMMIT_SHA =
        'abcdef1234567890abcdef1234567890abcdef12';

    private class MergeAiMock implements HttpCalloutMock {
        Integer statusCode;
        String body;
        String capturedBody;
        String capturedEndpoint;

        MergeAiMock(Integer statusCode, String body) {
            this.statusCode = statusCode;
            this.body = body;
        }

        public HTTPResponse respond(HTTPRequest req) {
            capturedEndpoint = req.getEndpoint();
            capturedBody = req.getBody();
            System.assertEquals('POST', req.getMethod());
            System.assert(
                capturedEndpoint.contains('/api/ai/merge-summary'),
                'Expected merge-summary endpoint'
            );
            System.assert(
                capturedBody.contains('refreshToken'),
                'Body should include server-side credentials'
            );
            System.assertEquals(false, capturedBody.contains('apiKey'));

            HttpResponse res = new HttpResponse();
            res.setHeader('Content-Type', 'application/json');
            res.setStatusCode(statusCode);
            res.setBody(body);
            res.setStatus(statusCode == 200 ? 'OK' : 'Error');
            return res;
        }
    }

    private static String successBody(String scope) {
        return successBodyForMerge('APEX', scope, 'PUBLISH', null);
    }

    private static String successBodyForMerge(
        String mergeKind,
        String scope,
        String analysisTarget,
        Map<String, Object> summaryExtras
    ) {
        Map<String, Object> coverage = coverageFixtureForScope(mergeKind, scope);
        List<Object> reasons = limitationReasonsForScope(mergeKind, scope);
        Boolean contextLimited = !reasons.isEmpty();

        Map<String, Object> facts = new Map<String, Object>{
            'resolvedConflicts' => scope == 'OVERALL' ? 4 : 1,
            'unresolvedConflicts' => 0
        };

        Map<String, Object> summary = new Map<String, Object>{
            'generated' => true,
            'analysisTarget' => analysisTarget,
            'mergeKind' => mergeKind,
            'scope' => scope,
            'provider' => 'gemini',
            'model' => 'gemini-2.5-flash',
            'summaryText' =>
                'Executive Summary:\nProposed merge changes.\n\nFunctional Impact:\nReview carefully.',
            'facts' => facts,
            'contextLimited' => contextLimited,
            'contextCoverage' => coverage,
            'contextLimitationReasons' => reasons,
            'disclaimer' => 'Advisory only. Does not prove deployment success.'
        };

        if (analysisTarget == 'PUBLISH') {
            summary.put('publishedCommitSha', COMMIT_SHA);
        }
        if (mergeKind == 'APEX') {
            summary.put('contentFingerprint', 'apex_fp_' + scope.toLowerCase());
        }
        if (mergeKind == 'LWC') {
            summary.put('contentRevision', 12);
            summary.put('previewIdentity', 'preview_' + scope.toLowerCase());
        }
        if (summaryExtras != null) {
            summary.putAll(summaryExtras);
        }

        return JSON.serialize(
            new Map<String, Object>{
                'success' => true,
                'mergeAiSummary' => summary
            }
        );
    }

    private static Map<String, Object> coverageFixtureForScope(
        String mergeKind,
        String scope
    ) {
        if (mergeKind == 'APEX' && scope == 'OVERALL') {
            return new Map<String, Object>{
                'totalUnits' => 55,
                'includedUnits' => 40,
                'omittedUnits' => 15
            };
        }
        if (mergeKind == 'LWC' && scope == 'OVERALL') {
            return new Map<String, Object>{
                'totalUnits' => 10,
                'includedUnits' => 8,
                'omittedUnits' => 2
            };
        }
        return new Map<String, Object>{
            'totalUnits' => 1,
            'includedUnits' => 1,
            'omittedUnits' => 0
        };
    }

    private static List<Object> limitationReasonsForScope(
        String mergeKind,
        String scope
    ) {
        if (mergeKind == 'APEX' && scope == 'OVERALL') {
            return new List<Object>{
                'CHANGE_FOCUSED_EXCERPTS',
                'PROMPT_SIZE_EXCERPTS_OMITTED',
                'UNIT_CONTEXT_CAPPED'
            };
        }
        if (mergeKind == 'LWC' && scope == 'OVERALL') {
            return new List<Object>{
                'CHANGE_FOCUSED_EXCERPTS',
                'PROMPT_SIZE_EXCERPTS_OMITTED'
            };
        }
        return new List<Object>();
    }

    private static String errorEnvelopeBody(String errorCode, String errorMessage) {
        return JSON.serialize(
            new Map<String, Object>{
                'success' => false,
                'errorCode' => errorCode,
                'error' => errorMessage
            }
        );
    }

    private static void assertServerAuthFields(
        Map<String, Object> outbound,
        Id comparisonId,
        Id deploymentPlanId
    ) {
        System.assertEquals(MOCK_RT, outbound.get('refreshToken'));
        System.assertEquals('https://dst.example.com', outbound.get('instanceUrl'));
        System.assertEquals('00Ddst0000000002', outbound.get('orgId'));
        System.assertEquals(
            String.valueOf(comparisonId),
            outbound.get('comparisonId')
        );
        System.assertEquals(
            String.valueOf(deploymentPlanId),
            outbound.get('deploymentPlanId')
        );
        System.assertEquals(false, outbound.containsKey('apiKey'));
    }

    private static void assertMergeAiSummaryPassthrough(
        String rawResult,
        String mergeKind,
        String scope
    ) {
        Map<String, Object> parsed = (Map<String, Object>) JSON.deserializeUntyped(
            rawResult
        );
        System.assertEquals(true, parsed.get('success'));
        Map<String, Object> summary = (Map<String, Object>) parsed.get(
            'mergeAiSummary'
        );
        System.assertNotEquals(null, summary);
        System.assertEquals(true, summary.get('generated'));
        System.assertEquals('PROPOSED', summary.get('analysisTarget'));
        System.assertEquals(mergeKind, summary.get('mergeKind'));
        System.assertEquals(scope, summary.get('scope'));
        System.assertEquals('gemini', summary.get('provider'));
        System.assertEquals('gemini-2.5-flash', summary.get('model'));
        System.assertNotEquals(null, summary.get('summaryText'));
        System.assertNotEquals(null, summary.get('facts'));
        System.assertNotEquals(null, summary.get('disclaimer'));

        Map<String, Object> coverage = (Map<String, Object>) summary.get(
            'contextCoverage'
        );
        Map<String, Object> expectedCoverage = coverageFixtureForScope(
            mergeKind,
            scope
        );
        System.assertEquals(
            expectedCoverage.get('totalUnits'),
            coverage.get('totalUnits')
        );
        System.assertEquals(
            expectedCoverage.get('includedUnits'),
            coverage.get('includedUnits')
        );
        System.assertEquals(
            expectedCoverage.get('omittedUnits'),
            coverage.get('omittedUnits')
        );

        List<Object> reasons = (List<Object>) summary.get(
            'contextLimitationReasons'
        );
        List<Object> expectedReasons = limitationReasonsForScope(
            mergeKind,
            scope
        );
        System.assertEquals(
            expectedReasons.size() > 0,
            summary.get('contextLimited')
        );
        System.assertEquals(expectedReasons.size(), reasons.size());
        if (mergeKind == 'APEX' && scope == 'OVERALL') {
            System.assertEquals(
                'CHANGE_FOCUSED_EXCERPTS',
                reasons[0]
            );
            System.assertEquals(
                'PROMPT_SIZE_EXCERPTS_OMITTED',
                reasons[1]
            );
            System.assertEquals('UNIT_CONTEXT_CAPPED', reasons[2]);
        }

        if (mergeKind == 'APEX') {
            System.assertNotEquals(
                null,
                summary.get('contentFingerprint'),
                'Expected Apex contentFingerprint passthrough'
            );
        }
        if (mergeKind == 'LWC') {
            System.assertNotEquals(
                null,
                summary.get('contentRevision'),
                'Expected LWC contentRevision passthrough'
            );
            System.assertNotEquals(
                null,
                summary.get('previewIdentity'),
                'Expected LWC previewIdentity passthrough'
            );
        }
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
            Name = 'Cmp Merge AI',
            Source_Org__c = src.Id,
            Destination_Org__c = dst.Id,
            Source_Branch__c = 'gym',
            Destination_Branch__c = 'agent'
        );
        insert comparison;

        insert new Deployment_Plan__c(
            Name = 'DP-Merge-AI',
            Metadata_Comparison__c = comparison.Id,
            Source_Org__c = src.Id,
            Destination_Org__c = dst.Id,
            Status__c = 'Draft'
        );

        return comparison.Id;
    }

  @IsTest
    static void apexOverall_postsAuthorizedPayload() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        MergeAiMock mock = new MergeAiMock(200, successBody('OVERALL'));
        Test.setMock(HttpCalloutMock.class, mock);

        String requestJson = JSON.serialize(
            new Map<String, Object>{
                'mergeKind' => 'APEX',
                'scope' => 'OVERALL',
                'sessionId' => 'apex-session-1',
                'provider' => 'gemini',
                'target' => 'PUBLISH',
                'commitSha' => COMMIT_SHA
            }
        );

        Test.startTest();
        String result = MergeAiSummaryController.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            requestJson
        );
        Test.stopTest();

        Map<String, Object> parsed = (Map<String, Object>) JSON.deserializeUntyped(
            result
        );
        System.assertEquals(true, parsed.get('success'));
        Map<String, Object> body = (Map<String, Object>) JSON.deserializeUntyped(
            mock.capturedBody
        );
        System.assertEquals('APEX', body.get('mergeKind'));
        System.assertEquals('OVERALL', body.get('scope'));
        System.assertEquals(MOCK_RT, body.get('refreshToken'));
        System.assertEquals('00Ddst0000000002', body.get('orgId'));
    }

    @IsTest
    static void apexClass_requiresMetadataName() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        String requestJson = JSON.serialize(
            new Map<String, Object>{
                'mergeKind' => 'APEX',
                'scope' => 'CLASS',
                'sessionId' => 'apex-session-1',
                'provider' => 'openai',
                'target' => 'PUBLISH',
                'commitSha' => COMMIT_SHA
            }
        );

        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            requestJson
        );
        Map<String, Object> parsed = (Map<String, Object>) JSON.deserializeUntyped(
            result
        );
        System.assertEquals(false, parsed.get('success'));
        System.assertEquals('INVALID_REQUEST', parsed.get('errorCode'));
    }

    @IsTest
    static void lwcBundle_openAiProvider() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        MergeAiMock mock = new MergeAiMock(200, successBody('BUNDLE'));
        Test.setMock(HttpCalloutMock.class, mock);

        String requestJson = JSON.serialize(
            new Map<String, Object>{
                'mergeKind' => 'LWC',
                'scope' => 'BUNDLE',
                'sessionId' => 'lwc-session-1',
                'provider' => 'openai',
                'target' => 'PUBLISH',
                'commitSha' => COMMIT_SHA,
                'bundleIdentity' => 'lwc/myBundle'
            }
        );

        Test.startTest();
        String result = MergeAiSummaryController.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            requestJson
        );
        Test.stopTest();

        Map<String, Object> parsed = (Map<String, Object>) JSON.deserializeUntyped(
            result
        );
        System.assertEquals(true, parsed.get('success'));
        Map<String, Object> body = (Map<String, Object>) JSON.deserializeUntyped(
            mock.capturedBody
        );
        System.assertEquals('openai', body.get('provider'));
        System.assertEquals('lwc/myBundle', body.get('bundleIdentity'));
    }

    @IsTest
    static void rejectsRevertTarget() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        String requestJson = JSON.serialize(
            new Map<String, Object>{
                'mergeKind' => 'APEX',
                'scope' => 'OVERALL',
                'sessionId' => 'apex-session-1',
                'provider' => 'gemini',
                'target' => 'REVERT',
                'commitSha' => COMMIT_SHA
            }
        );

        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            requestJson
        );
        Map<String, Object> parsed = (Map<String, Object>) JSON.deserializeUntyped(
            result
        );
        System.assertEquals(false, parsed.get('success'));
    }

    @IsTest
    static void preservesBackendErrorEnvelope() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        String errorBody = JSON.serialize(
            new Map<String, Object>{
                'success' => false,
                'errorCode' => 'AI_RATE_LIMITED',
                'error' => 'Rate limited'
            }
        );
        MergeAiMock mock = new MergeAiMock(429, errorBody);
        Test.setMock(HttpCalloutMock.class, mock);

        String requestJson = JSON.serialize(
            new Map<String, Object>{
                'mergeKind' => 'APEX',
                'scope' => 'OVERALL',
                'sessionId' => 'apex-session-1',
                'provider' => 'gemini',
                'target' => 'PUBLISH',
                'commitSha' => COMMIT_SHA
            }
        );

        Test.startTest();
        String result = MergeAiSummaryController.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            requestJson
        );
        Test.stopTest();

        System.assertEquals(errorBody, result);
    }

    @IsTest
    static void rejectsBlankRequestJson() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            ''
        );
        Map<String, Object> parsed = (Map<String, Object>) JSON.deserializeUntyped(
            result
        );
        System.assertEquals(false, parsed.get('success'));
        System.assertEquals('INVALID_REQUEST', parsed.get('errorCode'));
        System.assertEquals(
            'Request body is required.',
            parsed.get('error')
        );
    }

    @IsTest
    static void rejectsNonObjectRequestJson() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            '["not","an","object"]'
        );
        Map<String, Object> parsed = (Map<String, Object>) JSON.deserializeUntyped(
            result
        );
        System.assertEquals(false, parsed.get('success'));
        System.assertEquals('INVALID_REQUEST', parsed.get('errorCode'));
    }

    @IsTest
    static void rejectsUnsupportedMergeKindAndScope() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        Map<String, Object> base = new Map<String, Object>{
            'mergeKind' => 'APEX',
            'scope' => 'OVERALL',
            'sessionId' => 'apex-session-1',
            'provider' => 'gemini',
            'target' => 'PUBLISH',
            'commitSha' => COMMIT_SHA
        };

        Map<String, Object> badKindReq = new Map<String, Object>(base);
        badKindReq.put('mergeKind', 'FLOW');
        String badKind = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(badKindReq)
        );
        Map<String, Object> kindParsed = (Map<String, Object>) JSON.deserializeUntyped(
            badKind
        );
        System.assertEquals(false, kindParsed.get('success'));
        System.assertEquals('INVALID_REQUEST', kindParsed.get('errorCode'));

        Map<String, Object> badScopeReq = new Map<String, Object>(base);
        badScopeReq.put('scope', 'FILE');
        String badScope = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(badScopeReq)
        );
        Map<String, Object> scopeParsed = (Map<String, Object>) JSON.deserializeUntyped(
            badScope
        );
        System.assertEquals(false, scopeParsed.get('success'));
        System.assertEquals('INVALID_REQUEST', scopeParsed.get('errorCode'));
    }

    @IsTest
    static void rejectsMissingSessionAndUnsupportedProvider() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        Map<String, Object> base = new Map<String, Object>{
            'mergeKind' => 'APEX',
            'scope' => 'OVERALL',
            'sessionId' => 'apex-session-1',
            'provider' => 'gemini',
            'target' => 'PUBLISH',
            'commitSha' => COMMIT_SHA
        };

        Map<String, Object> noSessionReq = new Map<String, Object>(base);
        noSessionReq.put('sessionId', '   ');
        String noSession = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(noSessionReq)
        );
        Map<String, Object> sessionParsed = (Map<String, Object>) JSON.deserializeUntyped(
            noSession
        );
        System.assertEquals(false, sessionParsed.get('success'));
        System.assertEquals('sessionId is required.', sessionParsed.get('error'));

        Map<String, Object> badProviderReq = new Map<String, Object>(base);
        badProviderReq.put('provider', 'claude');
        String badProvider = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(badProviderReq)
        );
        Map<String, Object> providerParsed = (Map<String, Object>) JSON.deserializeUntyped(
            badProvider
        );
        System.assertEquals(false, providerParsed.get('success'));
        System.assertEquals('Unsupported provider.', providerParsed.get('error'));
    }

    @IsTest
    static void rejectsInvalidCommitSha() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(
                new Map<String, Object>{
                    'mergeKind' => 'APEX',
                    'scope' => 'OVERALL',
                    'sessionId' => 'apex-session-1',
                    'provider' => 'gemini',
                    'target' => 'PUBLISH',
                    'commitSha' => 'not-a-valid-sha'
                }
            )
        );
        Map<String, Object> parsed = (Map<String, Object>) JSON.deserializeUntyped(
            result
        );
        System.assertEquals(false, parsed.get('success'));
        System.assertEquals('INVALID_REQUEST', parsed.get('errorCode'));
        System.assert(
            String.valueOf(parsed.get('error'))
                .contains('commitSha'),
            'Expected commitSha validation message'
        );
    }

    @IsTest
    static void rejectsBundleScopeWithoutIdentityAndWrongKindPairings() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        String missingBundle = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(
                new Map<String, Object>{
                    'mergeKind' => 'LWC',
                    'scope' => 'BUNDLE',
                    'sessionId' => 'lwc-session-1',
                    'provider' => 'gemini',
                    'target' => 'PUBLISH',
                    'commitSha' => COMMIT_SHA
                }
            )
        );
        Map<String, Object> bundleParsed = (Map<String, Object>) JSON.deserializeUntyped(
            missingBundle
        );
        System.assertEquals(false, bundleParsed.get('success'));
        System.assertEquals('bundleIdentity is required for BUNDLE scope.', bundleParsed.get('error'));

        String apexBundle = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(
                new Map<String, Object>{
                    'mergeKind' => 'APEX',
                    'scope' => 'BUNDLE',
                    'sessionId' => 'apex-session-1',
                    'provider' => 'gemini',
                    'target' => 'PUBLISH',
                    'commitSha' => COMMIT_SHA,
                    'bundleIdentity' => 'lwc/myBundle'
                }
            )
        );
        Map<String, Object> apexBundleParsed = (Map<String, Object>) JSON.deserializeUntyped(
            apexBundle
        );
        System.assertEquals(false, apexBundleParsed.get('success'));

        String lwcClass = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(
                new Map<String, Object>{
                    'mergeKind' => 'LWC',
                    'scope' => 'CLASS',
                    'sessionId' => 'lwc-session-1',
                    'provider' => 'gemini',
                    'target' => 'PUBLISH',
                    'commitSha' => COMMIT_SHA,
                    'metadataName' => 'AccountService'
                }
            )
        );
        Map<String, Object> lwcClassParsed = (Map<String, Object>) JSON.deserializeUntyped(
            lwcClass
        );
        System.assertEquals(false, lwcClassParsed.get('success'));
        System.assertEquals(
            'metadataName is required for CLASS scope.',
            lwcClassParsed.get('error')
        );
    }

    @IsTest
    static void gptProviderAliasAndDefaultProvider_postToBackend() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        Map<String, Object> req = new Map<String, Object>{
            'mergeKind' => 'APEX',
            'scope' => 'OVERALL',
            'sessionId' => 'apex-session-1',
            'provider' => 'gpt',
            'target' => 'PUBLISH',
            'commitSha' => COMMIT_SHA
        };

        MergeAiMock gptMock = new MergeAiMock(200, successBody('OVERALL'));
        Test.setMock(HttpCalloutMock.class, gptMock);

        Test.startTest();
        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(req)
        );

        req.remove('provider');
        MergeAiMock defaultMock = new MergeAiMock(200, successBody('OVERALL'));
        Test.setMock(HttpCalloutMock.class, defaultMock);
        String defaultResult = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(req)
        );
        Test.stopTest();

        Map<String, Object> parsed = (Map<String, Object>) JSON.deserializeUntyped(
            result
        );
        System.assertEquals(true, parsed.get('success'));
        Map<String, Object> body = (Map<String, Object>) JSON.deserializeUntyped(
            gptMock.capturedBody
        );
        System.assertEquals('openai', body.get('provider'));

        Map<String, Object> defaultParsed = (Map<String, Object>) JSON.deserializeUntyped(
            defaultResult
        );
        System.assertEquals(true, defaultParsed.get('success'));
        Map<String, Object> defaultBody = (Map<String, Object>) JSON.deserializeUntyped(
            defaultMock.capturedBody
        );
        System.assertEquals('gemini', defaultBody.get('provider'));
    }

    @IsTest
    static void apexClass_includesMetadataNameInCallout() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        MergeAiMock mock = new MergeAiMock(200, successBody('CLASS'));
        Test.setMock(HttpCalloutMock.class, mock);

        String requestJson = JSON.serialize(
            new Map<String, Object>{
                'mergeKind' => 'APEX',
                'scope' => 'CLASS',
                'sessionId' => 'apex-session-1',
                'provider' => 'gemini',
                'target' => 'PUBLISH',
                'commitSha' => COMMIT_SHA,
                'metadataName' => 'AccountService'
            }
        );

        Test.startTest();
        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            requestJson
        );
        Test.stopTest();

        System.assertEquals(true, ((Map<String, Object>) JSON.deserializeUntyped(
            result
        ))
            .get('success'));
        Map<String, Object> body = (Map<String, Object>) JSON.deserializeUntyped(
            mock.capturedBody
        );
        System.assertEquals('AccountService', body.get('metadataName'));
        System.assertEquals(false, body.containsKey('bundleIdentity'));
    }

    @IsTest
    static void validatePlan_requiresIdsAndMatchingComparison() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        Boolean sawNullComparison = false;
        try {
            MergeAiSummaryService.generateMergeAiSummary(
                null,
                plan.Id,
                '{}'
            );
        } catch (AuraHandledException e) {
            sawNullComparison = true;
        }
        System.assertEquals(
            true,
            sawNullComparison,
            'Expected AuraHandledException when comparisonId is null'
        );

        Boolean sawNullPlan = false;
        try {
            MergeAiSummaryService.generateMergeAiSummary(comparisonId, null, '{}');
        } catch (AuraHandledException e) {
            sawNullPlan = true;
        }
        System.assertEquals(
            true,
            sawNullPlan,
            'Expected AuraHandledException when deploymentPlanId is null'
        );

        Id orphanPlanId = plan.Id;
        delete plan;
        Boolean sawMissingPlan = false;
        try {
            MergeAiSummaryService.generateMergeAiSummary(
                comparisonId,
                orphanPlanId,
                '{}'
            );
        } catch (AuraHandledException e) {
            sawMissingPlan = true;
        }
        System.assertEquals(
            true,
            sawMissingPlan,
            'Expected AuraHandledException when deployment plan is missing'
        );

        Metadata_Comparison__c seededComparison = [
            SELECT Source_Org__c, Destination_Org__c
            FROM Metadata_Comparison__c
            WHERE Id = :comparisonId
            LIMIT 1
        ];
        plan = new Deployment_Plan__c(
            Name = 'DP-Merge-AI-Other',
            Metadata_Comparison__c = comparisonId,
            Source_Org__c = seededComparison.Source_Org__c,
            Destination_Org__c = seededComparison.Destination_Org__c,
            Status__c = 'Draft'
        );
        insert plan;

        Connected_Org__c otherSrc = new Connected_Org__c(
            Name = 'OtherSrc',
            Org_ID__c = '00Dsrc0000000099',
            Instance_URL__c = 'https://other-src.example.com',
            Refresh_Token__c = MOCK_RT,
            Active__c = true
        );
        Connected_Org__c otherDst = new Connected_Org__c(
            Name = 'OtherDst',
            Org_ID__c = '00Ddst0000000098',
            Instance_URL__c = 'https://other-dst.example.com',
            Refresh_Token__c = MOCK_RT,
            Active__c = true
        );
        insert new List<Connected_Org__c>{ otherSrc, otherDst };

        Metadata_Comparison__c otherComparison = new Metadata_Comparison__c(
            Name = 'Other Cmp',
            Source_Org__c = otherSrc.Id,
            Destination_Org__c = otherDst.Id,
            Source_Branch__c = 'main',
            Destination_Branch__c = 'release'
        );
        insert otherComparison;

        Boolean sawMismatch = false;
        try {
            MergeAiSummaryService.generateMergeAiSummary(
                otherComparison.Id,
                plan.Id,
                '{}'
            );
        } catch (AuraHandledException e) {
            sawMismatch = true;
        }
        System.assertEquals(
            true,
            sawMismatch,
            'Expected AuraHandledException when plan does not belong to comparison'
        );
    }

    @IsTest
    static void rejectsMissingDestinationCredentials() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        Metadata_Comparison__c comparison = [
            SELECT Destination_Org__c
            FROM Metadata_Comparison__c
            WHERE Id = :comparisonId
            LIMIT 1
        ];
        Connected_Org__c dest = [
            SELECT Id
            FROM Connected_Org__c
            WHERE Id = :comparison.Destination_Org__c
            LIMIT 1
        ];
        dest.Refresh_Token__c = null;
        update dest;

        MergeAiMock mock = new MergeAiMock(200, successBody('OVERALL'));
        Test.setMock(HttpCalloutMock.class, mock);

        Boolean sawCredentials = false;
        try {
            MergeAiSummaryService.generateMergeAiSummary(
                comparisonId,
                plan.Id,
                JSON.serialize(
                    new Map<String, Object>{
                        'mergeKind' => 'APEX',
                        'scope' => 'OVERALL',
                        'sessionId' => 'apex-session-1',
                        'provider' => 'gemini',
                        'target' => 'PUBLISH',
                        'commitSha' => COMMIT_SHA
                    }
                )
            );
        } catch (AuraHandledException e) {
            sawCredentials = true;
        }
        System.assertEquals(
            true,
            sawCredentials,
            'Expected AuraHandledException when destination refresh token is missing'
        );
        System.assertEquals(
            null,
            mock.capturedBody,
            'Must not POST to merge-summary when credentials are unavailable'
        );
    }

    @IsTest
    static void rejectsMissingDestinationOrgId() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        Metadata_Comparison__c comparison = [
            SELECT Destination_Org__c
            FROM Metadata_Comparison__c
            WHERE Id = :comparisonId
            LIMIT 1
        ];
        Connected_Org__c dest = [
            SELECT Id
            FROM Connected_Org__c
            WHERE Id = :comparison.Destination_Org__c
            LIMIT 1
        ];
        dest.Org_ID__c = null;
        update dest;

        MergeAiMock mock = new MergeAiMock(200, successBody('OVERALL'));
        Test.setMock(HttpCalloutMock.class, mock);

        Boolean sawOrgId = false;
        try {
            MergeAiSummaryService.generateMergeAiSummary(
                comparisonId,
                plan.Id,
                JSON.serialize(
                    new Map<String, Object>{
                        'mergeKind' => 'APEX',
                        'scope' => 'OVERALL',
                        'sessionId' => 'apex-session-1',
                        'provider' => 'gemini',
                        'target' => 'PUBLISH',
                        'commitSha' => COMMIT_SHA
                    }
                )
            );
        } catch (AuraHandledException e) {
            sawOrgId = true;
        }
        System.assertEquals(
            true,
            sawOrgId,
            'Expected AuraHandledException when destination org Id is missing'
        );
        System.assertEquals(
            null,
            mock.capturedBody,
            'Must not POST to merge-summary when destination org Id is unavailable'
        );
    }

    private class ThrowingCalloutMock implements HttpCalloutMock {
        public HTTPResponse respond(HTTPRequest req) {
            throw new CalloutException('Simulated callout failure');
        }
    }

    @IsTest
    static void calloutException_returnsAiUnavailable() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        Test.setMock(HttpCalloutMock.class, new ThrowingCalloutMock());

        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(
                new Map<String, Object>{
                    'mergeKind' => 'APEX',
                    'scope' => 'OVERALL',
                    'sessionId' => 'apex-session-1',
                    'provider' => 'gemini',
                    'target' => 'PUBLISH',
                    'commitSha' => COMMIT_SHA
                }
            )
        );
        Map<String, Object> parsed = (Map<String, Object>) JSON.deserializeUntyped(
            result
        );
        System.assertEquals(false, parsed.get('success'));
        System.assertEquals('AI_UNAVAILABLE', parsed.get('errorCode'));
    }

    @IsTest
    static void httpErrorWithEmptyBody_returnsSyntheticFailureJson() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        MergeAiMock mock = new MergeAiMock(502, '');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(
                new Map<String, Object>{
                    'mergeKind' => 'APEX',
                    'scope' => 'OVERALL',
                    'sessionId' => 'apex-session-1',
                    'provider' => 'gemini',
                    'target' => 'PUBLISH',
                    'commitSha' => COMMIT_SHA
                }
            )
        );
        Test.stopTest();

        Map<String, Object> parsed = (Map<String, Object>) JSON.deserializeUntyped(
            result
        );
        System.assertEquals(false, parsed.get('success'));
        System.assertEquals('HTTP_502', parsed.get('errorCode'));
    }

    @IsTest
    static void lwcProposedFile_postsExpectedRevisionWithoutCommitSha() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        MergeAiMock mock = new MergeAiMock(
            200,
            successBodyForMerge('LWC', 'FILE', 'PROPOSED', null)
        );
        Test.setMock(HttpCalloutMock.class, mock);

        String relativePath = 'force-app/main/default/lwc/demo/demo.js';
        Map<String, Object> req = new Map<String, Object>{
            'mergeKind' => 'LWC',
            'scope' => 'FILE',
            'target' => 'PROPOSED',
            'sessionId' => 'lwc-session-1',
            'provider' => 'gemini',
            'expectedRevision' => 12,
            'bundleIdentity' => 'demo::dir',
            'relativePath' => relativePath
        };

        Test.startTest();
        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(req)
        );
        Test.stopTest();

        Map<String, Object> parsed = (Map<String, Object>) JSON.deserializeUntyped(
            result
        );
        System.assertEquals(
            true,
            parsed.get('success'),
            'Expected PROPOSED LWC FILE success. result=' + result
        );
        Map<String, Object> body = (Map<String, Object>) JSON.deserializeUntyped(
            mock.capturedBody
        );
        System.assertEquals('PROPOSED', body.get('target'));
        System.assertEquals(12, body.get('expectedRevision'));
        System.assertEquals(false, body.containsKey('commitSha'));
        System.assertEquals('demo::dir', body.get('bundleIdentity'));
        System.assertEquals(relativePath, body.get('relativePath'));
        System.assertEquals(false, body.containsKey('metadataName'));
        assertServerAuthFields(body, comparisonId, plan.Id);
        assertMergeAiSummaryPassthrough(result, 'LWC', 'FILE');
    }

    @IsTest
    static void apexProposedOverall_doesNotRequireCommitSha() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        MergeAiMock mock = new MergeAiMock(
            200,
            successBodyForMerge('APEX', 'OVERALL', 'PROPOSED', null)
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(
                new Map<String, Object>{
                    'mergeKind' => 'APEX',
                    'scope' => 'OVERALL',
                    'target' => 'PROPOSED',
                    'sessionId' => 'apex-session-1',
                    'provider' => 'gemini'
                }
            )
        );
        Test.stopTest();

        Map<String, Object> outbound = (Map<String, Object>) JSON.deserializeUntyped(
            mock.capturedBody
        );
        System.assertEquals('APEX', outbound.get('mergeKind'));
        System.assertEquals('OVERALL', outbound.get('scope'));
        System.assertEquals('PROPOSED', outbound.get('target'));
        System.assertEquals('apex-session-1', outbound.get('sessionId'));
        System.assertEquals('gemini', outbound.get('provider'));
        System.assertEquals(false, outbound.containsKey('commitSha'));
        System.assertEquals(false, outbound.containsKey('metadataName'));
        System.assertEquals(false, outbound.containsKey('bundleIdentity'));
        System.assertEquals(false, outbound.containsKey('relativePath'));
        assertServerAuthFields(outbound, comparisonId, plan.Id);
        assertMergeAiSummaryPassthrough(result, 'APEX', 'OVERALL');
    }

    @IsTest
    static void apexProposedClass_postsMetadataNameWithoutCommitSha() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        MergeAiMock mock = new MergeAiMock(
            200,
            successBodyForMerge('APEX', 'CLASS', 'PROPOSED', null)
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = MergeAiSummaryController.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(
                new Map<String, Object>{
                    'mergeKind' => 'APEX',
                    'scope' => 'CLASS',
                    'target' => 'PROPOSED',
                    'sessionId' => 'apex-class-session',
                    'provider' => 'openai',
                    'metadataName' => 'AccountService'
                }
            )
        );
        Test.stopTest();

        Map<String, Object> outbound = (Map<String, Object>) JSON.deserializeUntyped(
            mock.capturedBody
        );
        System.assertEquals('APEX', outbound.get('mergeKind'));
        System.assertEquals('CLASS', outbound.get('scope'));
        System.assertEquals('PROPOSED', outbound.get('target'));
        System.assertEquals('apex-class-session', outbound.get('sessionId'));
        System.assertEquals('openai', outbound.get('provider'));
        System.assertEquals('AccountService', outbound.get('metadataName'));
        System.assertEquals(false, outbound.containsKey('commitSha'));
        System.assertEquals(false, outbound.containsKey('bundleIdentity'));
        System.assertEquals(false, outbound.containsKey('relativePath'));
        assertServerAuthFields(outbound, comparisonId, plan.Id);
        assertMergeAiSummaryPassthrough(result, 'APEX', 'CLASS');
    }

    @IsTest
    static void lwcProposedOverall_postsExpectedRevisionWithoutCommitSha() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        MergeAiMock mock = new MergeAiMock(
            200,
            successBodyForMerge('LWC', 'OVERALL', 'PROPOSED', null)
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(
                new Map<String, Object>{
                    'mergeKind' => 'LWC',
                    'scope' => 'OVERALL',
                    'target' => 'PROPOSED',
                    'sessionId' => 'lwc-overall-session',
                    'provider' => 'gemini',
                    'expectedRevision' => 7
                }
            )
        );
        Test.stopTest();

        Map<String, Object> outbound = (Map<String, Object>) JSON.deserializeUntyped(
            mock.capturedBody
        );
        System.assertEquals('LWC', outbound.get('mergeKind'));
        System.assertEquals('OVERALL', outbound.get('scope'));
        System.assertEquals('PROPOSED', outbound.get('target'));
        System.assertEquals('lwc-overall-session', outbound.get('sessionId'));
        System.assertEquals(7, outbound.get('expectedRevision'));
        System.assertEquals(false, outbound.containsKey('commitSha'));
        System.assertEquals(false, outbound.containsKey('metadataName'));
        System.assertEquals(false, outbound.containsKey('bundleIdentity'));
        System.assertEquals(false, outbound.containsKey('relativePath'));
        assertServerAuthFields(outbound, comparisonId, plan.Id);
        assertMergeAiSummaryPassthrough(result, 'LWC', 'OVERALL');
    }

    @IsTest
    static void lwcProposedBundle_postsBundleIdentityWithoutCommitSha() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        MergeAiMock mock = new MergeAiMock(
            200,
            successBodyForMerge('LWC', 'BUNDLE', 'PROPOSED', null)
        );
        Test.setMock(HttpCalloutMock.class, mock);

        String bundleIdentity = 'lwc::myBundle';
        Test.startTest();
        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(
                new Map<String, Object>{
                    'mergeKind' => 'LWC',
                    'scope' => 'BUNDLE',
                    'target' => 'PROPOSED',
                    'sessionId' => 'lwc-bundle-session',
                    'provider' => 'gemini',
                    'expectedRevision' => 9,
                    'bundleIdentity' => bundleIdentity
                }
            )
        );
        Test.stopTest();

        Map<String, Object> outbound = (Map<String, Object>) JSON.deserializeUntyped(
            mock.capturedBody
        );
        System.assertEquals('LWC', outbound.get('mergeKind'));
        System.assertEquals('BUNDLE', outbound.get('scope'));
        System.assertEquals('PROPOSED', outbound.get('target'));
        System.assertEquals(bundleIdentity, outbound.get('bundleIdentity'));
        System.assertEquals(9, outbound.get('expectedRevision'));
        System.assertEquals(false, outbound.containsKey('commitSha'));
        System.assertEquals(false, outbound.containsKey('metadataName'));
        System.assertEquals(false, outbound.containsKey('relativePath'));
        assertServerAuthFields(outbound, comparisonId, plan.Id);
        assertMergeAiSummaryPassthrough(result, 'LWC', 'BUNDLE');
    }

    @IsTest
    static void publishLwcFile_requiresRelativePath() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];

        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(
                new Map<String, Object>{
                    'mergeKind' => 'LWC',
                    'scope' => 'FILE',
                    'target' => 'PUBLISH',
                    'sessionId' => 'lwc-session-1',
                    'provider' => 'gemini',
                    'commitSha' => COMMIT_SHA,
                    'bundleIdentity' => 'demo::dir'
                }
            )
        );
        Map<String, Object> parsed = (Map<String, Object>) JSON.deserializeUntyped(
            result
        );
        System.assertEquals(false, parsed.get('success'));
        System.assertEquals('INVALID_REQUEST', parsed.get('errorCode'));
    }

    @IsTest
    static void proposedLwcWithoutRevision_rejectsRequest() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        MergeAiMock mock = new MergeAiMock(200, successBody('OVERALL'));
        Test.setMock(HttpCalloutMock.class, mock);

        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(
                new Map<String, Object>{
                    'mergeKind' => 'LWC',
                    'scope' => 'OVERALL',
                    'target' => 'PROPOSED',
                    'sessionId' => 'lwc-session-1',
                    'provider' => 'gemini'
                }
            )
        );
        Map<String, Object> parsed = (Map<String, Object>) JSON.deserializeUntyped(
            result
        );
        System.assertEquals(false, parsed.get('success'));
        System.assertEquals('INVALID_REQUEST', parsed.get('errorCode'));
        System.assertEquals(
            null,
            mock.capturedBody,
            'Invalid PROPOSED LWC request must not POST to merge-summary'
        );
    }

    @IsTest
    static void backendError_aiTimeout_passthroughEnvelope() {
        assertBackendErrorPassthrough(
            'AI_TIMEOUT',
            'AI generation timed out.',
            504
        );
    }

    @IsTest
    static void backendError_proposedObsolete_passthroughEnvelope() {
        assertBackendErrorPassthrough(
            'PROPOSED_OBSOLETE',
            'Proposed merge content changed.',
            409
        );
    }

    @IsTest
    static void backendError_contextUnavailable_passthroughEnvelope() {
        assertBackendErrorPassthrough(
            'MERGE_AI_SUMMARY_CONTEXT_UNAVAILABLE',
            'Merge context unavailable.',
            503
        );
    }

    @IsTest
    static void backendError_contextPrepTimeout_passthroughEnvelope() {
        assertBackendErrorPassthrough(
            'MERGE_AI_SUMMARY_CONTEXT_PREP_TIMEOUT',
            'Merge context preparation timed out.',
            504
        );
    }

    private static void assertBackendErrorPassthrough(
        String errorCode,
        String errorMessage,
        Integer statusCode
    ) {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        String errorBody = errorEnvelopeBody(errorCode, errorMessage);
        MergeAiMock mock = new MergeAiMock(statusCode, errorBody);
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(
                new Map<String, Object>{
                    'mergeKind' => 'LWC',
                    'scope' => 'OVERALL',
                    'target' => 'PROPOSED',
                    'sessionId' => 'lwc-session-err',
                    'provider' => 'gemini',
                    'expectedRevision' => 3
                }
            )
        );
        Test.stopTest();

        System.assertEquals(
            errorBody,
            result,
            'Backend error envelope should pass through unchanged'
        );
        System.assertNotEquals(null, mock.capturedBody);
    }

    @IsTest
    static void successHttp_malformedJsonBody_passthroughUnchanged() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        String malformed = '{not-valid-json';
        MergeAiMock mock = new MergeAiMock(200, malformed);
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String result = MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            plan.Id,
            JSON.serialize(
                new Map<String, Object>{
                    'mergeKind' => 'APEX',
                    'scope' => 'OVERALL',
                    'target' => 'PROPOSED',
                    'sessionId' => 'apex-session-malformed',
                    'provider' => 'gemini'
                }
            )
        );
        Test.stopTest();

        System.assertEquals(
            malformed,
            result,
            'Successful HTTP bodies pass through without Apex normalization'
        );
    }
}