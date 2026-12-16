@IsTest
private class CombinedSourceVerificationServiceTest {
    private class CaptureMock implements HttpCalloutMock {
        String body;
        String endpoint;

        public HTTPResponse respond(HTTPRequest req) {
            this.endpoint = req.getEndpoint();
            this.body = req.getBody();
            HttpResponse res = new HttpResponse();
            res.setStatusCode(200);
            res.setHeader('Content-Type', 'application/json');
            res.setBody(
                '{"success":true,"combinedSourceVerification":{"status":"VERIFIED","verificationGrantId":"csr_test","verifiedDeploymentSourceCommitSha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}}'
            );
            return res;
        }
    }

    private static Id seedComparisonAndPlan() {
        Connected_Org__c src = new Connected_Org__c(
            Name = 'SrcCsr',
            Org_ID__c = '00Dcsr0000000001',
            Instance_URL__c = 'https://src.example.com',
            Refresh_Token__c = 'rt',
            Active__c = true
        );
        Connected_Org__c dst = new Connected_Org__c(
            Name = 'DstCsr',
            Org_ID__c = '00Dcsr0000000002',
            Instance_URL__c = 'https://dst.example.com',
            Refresh_Token__c = 'rt',
            Active__c = true
        );
        insert new List<Connected_Org__c>{ src, dst };
        Metadata_Comparison__c comparison = new Metadata_Comparison__c(
            Name = 'Cmp Csr',
            Source_Org__c = src.Id,
            Destination_Org__c = dst.Id,
            Source_Branch__c = 'gym',
            Destination_Branch__c = 'agent'
        );
        insert comparison;
        Deployment_Plan__c plan = new Deployment_Plan__c(
            Name = 'Plan Csr',
            Metadata_Comparison__c = comparison.Id
        );
        insert plan;
        return comparison.Id;
    }

    @IsTest
    static void verifyCombinedDeploymentSource_postsEndpointWithCredentials() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
        CaptureMock mock = new CaptureMock();
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String raw = CombinedSourceVerificationService.verifyCombinedDeploymentSource(
            comparisonId,
            plan.Id,
            '{"sourceCommitSha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","combinedSourceRecovery":{"requested":true}}'
        );
        Test.stopTest();

        System.assert(raw.contains('VERIFIED'), raw);
        System.assert(
            mock.endpoint.contains('/api/deployment/combined-source-verification'),
            mock.endpoint
        );
        System.assert(mock.body.contains('refreshToken'), mock.body);
        System.assert(!mock.body.contains('must-never-appear-in-response'), mock.body);
    }

    private class StatusBodyMock implements HttpCalloutMock {
        Integer statusCode;
        String body;
        Boolean invoked = false;

        StatusBodyMock(Integer statusCode, String body) {
            this.statusCode = statusCode;
            this.body = body;
        }

        public HTTPResponse respond(HTTPRequest req) {
            invoked = true;
            HttpResponse res = new HttpResponse();
            res.setStatusCode(statusCode);
            res.setHeader('Content-Type', 'application/json');
            res.setBody(body);
            return res;
        }
    }

    private class ThrowingCalloutMock implements HttpCalloutMock {
        public HTTPResponse respond(HTTPRequest req) {
            throw new System.CalloutException('Simulated combined verification failure');
        }
    }

    private static Deployment_Plan__c planForComparison(Id comparisonId) {
        return [
            SELECT Id
            FROM Deployment_Plan__c
            WHERE Metadata_Comparison__c = :comparisonId
            LIMIT 1
        ];
    }

    private static Map<String, Object> parseResult(String raw) {
        return (Map<String, Object>) JSON.deserializeUntyped(raw);
    }

  private static final String VALID_PACKAGE_JSON =
    '{"sourceCommitSha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","combinedSourceRecovery":{"requested":true}}';

    @IsTest
    static void verifyCombinedDeploymentSource_requiresInputs() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        Map<String, Object> missingComparison = parseResult(
            CombinedSourceVerificationService.verifyCombinedDeploymentSource(
                null,
                plan.Id,
                VALID_PACKAGE_JSON
            )
        );
        Map<String, Object> missingPlan = parseResult(
            CombinedSourceVerificationService.verifyCombinedDeploymentSource(
                comparisonId,
                null,
                VALID_PACKAGE_JSON
            )
        );
        Map<String, Object> missingPackage = parseResult(
            CombinedSourceVerificationService.verifyCombinedDeploymentSource(
                comparisonId,
                plan.Id,
                ' '
            )
        );

        System.assertEquals(false, missingComparison.get('success'));
        System.assertEquals(false, missingPlan.get('success'));
        System.assertEquals(false, missingPackage.get('success'));
        System.assert(
            String.valueOf(missingComparison.get('message')).contains('comparisonId')
        );
        System.assert(
            String.valueOf(missingPlan.get('message')).contains('deploymentPlanId')
        );
        System.assert(
            String.valueOf(missingPackage.get('message')).contains('deploymentPackage')
        );
    }

    @IsTest
    static void verifyCombinedDeploymentSource_rejectsMismatchedDeploymentPlan() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        Connected_Org__c otherSrc = new Connected_Org__c(
            Name = 'Other Src Csr',
            Org_ID__c = '00Dcsr0000000101',
            Instance_URL__c = 'https://other-src.example.com',
            Refresh_Token__c = 'rt',
            Active__c = true
        );
        Connected_Org__c otherDst = new Connected_Org__c(
            Name = 'Other Dst Csr',
            Org_ID__c = '00Dcsr0000000102',
            Instance_URL__c = 'https://other-dst.example.com',
            Refresh_Token__c = 'rt',
            Active__c = true
        );
        insert new List<Connected_Org__c>{ otherSrc, otherDst };
        Metadata_Comparison__c otherComparison = new Metadata_Comparison__c(
            Name = 'Cmp Csr Other',
            Source_Org__c = otherSrc.Id,
            Destination_Org__c = otherDst.Id,
            Source_Branch__c = 'main',
            Destination_Branch__c = 'main'
        );
        insert otherComparison;
        Deployment_Plan__c otherPlan = new Deployment_Plan__c(
            Name = 'Plan Csr Other',
            Metadata_Comparison__c = otherComparison.Id
        );
        insert otherPlan;

        Boolean sawMismatch = false;
        try {
            CombinedSourceVerificationService.verifyCombinedDeploymentSource(
                comparisonId,
                otherPlan.Id,
                VALID_PACKAGE_JSON
            );
        } catch (AuraHandledException e) {
            sawMismatch = true;
        }
        System.assertEquals(true, sawMismatch);

        Id orphanPlanId = plan.Id;
        delete plan;
        Boolean sawMissingPlan = false;
        try {
            CombinedSourceVerificationService.verifyCombinedDeploymentSource(
                comparisonId,
                orphanPlanId,
                VALID_PACKAGE_JSON
            );
        } catch (AuraHandledException e) {
            sawMissingPlan = true;
        }
        System.assertEquals(true, sawMissingPlan);
    }

    @IsTest
    static void verifyCombinedDeploymentSource_rejectsMissingDestinationAuthorization() {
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
            Refresh_Token__c = null
        );

        Boolean sawMissingCredentials = false;
        try {
            CombinedSourceVerificationService.verifyCombinedDeploymentSource(
                comparisonId,
                plan.Id,
                VALID_PACKAGE_JSON
            );
        } catch (AuraHandledException e) {
            sawMissingCredentials = true;
        }
        System.assertEquals(true, sawMissingCredentials);
    }

    @IsTest
    static void verifyCombinedDeploymentSource_rejectsMissingDestinationOrgId() {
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

        Boolean sawMissingOrgId = false;
        try {
            CombinedSourceVerificationService.verifyCombinedDeploymentSource(
                comparisonId,
                plan.Id,
                VALID_PACKAGE_JSON
            );
        } catch (AuraHandledException e) {
            sawMissingOrgId = true;
        }
        System.assertEquals(true, sawMissingOrgId);
    }

    @IsTest
    static void verifyCombinedDeploymentSource_invalidPackageJson_returnsFailure() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);

        String raw =
            CombinedSourceVerificationService.verifyCombinedDeploymentSource(
                comparisonId,
                plan.Id,
                'not-valid-json'
            );
        Map<String, Object> result = parseResult(raw);
        System.assertEquals(false, result.get('success'));
        System.assert(
            String.valueOf(result.get('message')).contains(
                'Unable to verify combined deployment source'
            )
        );
    }

    @IsTest
    static void verifyCombinedDeploymentSource_returnsBackendRejectionBody() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);
        StatusBodyMock mock = new StatusBodyMock(
            400,
            '{"success":false,"message":"Recovery package is incomplete"}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String raw =
            CombinedSourceVerificationService.verifyCombinedDeploymentSource(
                comparisonId,
                plan.Id,
                VALID_PACKAGE_JSON
            );
        Test.stopTest();

        System.assertEquals(true, mock.invoked, 'HttpCalloutMock must handle the verify callout.');
        System.assert(
            !raw.contains('uncommitted work pending'),
            'Callout must not be blocked by fixture DML: ' + raw
        );
        System.assert(raw.contains('Recovery package is incomplete'), raw);
        System.assert(raw.contains('"success":false'), raw);
    }

    @IsTest
    static void verifyCombinedDeploymentSource_emptyHttpBody_returnsFailureJson() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);
        StatusBodyMock mock = new StatusBodyMock(502, '');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        String raw =
            CombinedSourceVerificationService.verifyCombinedDeploymentSource(
                comparisonId,
                plan.Id,
                VALID_PACKAGE_JSON
            );
        Test.stopTest();

        System.assertEquals(true, mock.invoked, 'HttpCalloutMock must handle the verify callout.');
        Map<String, Object> result = parseResult(raw);
        System.assertEquals(false, result.get('success'));
        System.assert(
            !String.valueOf(result.get('message')).contains('uncommitted work pending'),
            'Callout must not be blocked by fixture DML.'
        );
        System.assert(
            String.valueOf(result.get('message')).contains('HTTP 502'),
            String.valueOf(result.get('message'))
        );
    }

    @IsTest
    static void verifyCombinedDeploymentSource_calloutException_returnsFailureJson() {
        Id comparisonId = seedComparisonAndPlan();
        Deployment_Plan__c plan = planForComparison(comparisonId);
        Test.setMock(HttpCalloutMock.class, new ThrowingCalloutMock());

        String raw =
            CombinedSourceVerificationService.verifyCombinedDeploymentSource(
                comparisonId,
                plan.Id,
                VALID_PACKAGE_JSON
            );
        Map<String, Object> result = parseResult(raw);
        System.assertEquals(false, result.get('success'));
        System.assert(
            String.valueOf(result.get('message')).contains(
                'Unable to verify combined deployment source'
            )
        );
    }
}