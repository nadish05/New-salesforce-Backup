/**
 * Server-side proxy for combined Apex+LWC source verification after Apex re-merge.
 */
public with sharing class CombinedSourceVerificationService {
    private static final Integer SHORT_TIMEOUT_MS = 30000;
    private static final String PATH =
        '/api/deployment/combined-source-verification';

    @AuraEnabled
    public static String verifyCombinedDeploymentSource(
        Id comparisonId,
        Id deploymentPlanId,
        String deploymentPackageJson
    ) {
        if (comparisonId == null) {
            return failureJson('comparisonId is required.');
        }
        if (deploymentPlanId == null) {
            return failureJson('deploymentPlanId is required.');
        }
        if (String.isBlank(deploymentPackageJson)) {
            return failureJson('deploymentPackage is required.');
        }

        try {
            validatePlanForComparison(comparisonId, deploymentPlanId);
            Map<String, String> credentials = loadDestinationOrgCredentials(
                comparisonId
            );
            String orgId = loadDestinationOrgId(comparisonId);

            Map<String, Object> payload = new Map<String, Object>{
                'refreshToken' => credentials.get('refreshToken'),
                'instanceUrl' => credentials.get('instanceUrl'),
                'orgId' => orgId,
                'deploymentPackage' => JSON.deserializeUntyped(
                    deploymentPackageJson
                )
            };

            HttpRequest req = new HttpRequest();
            req.setEndpoint(System.Label.Backend_Base_URL + PATH);
            req.setMethod('POST');
            req.setHeader('Content-Type', 'application/json');
            req.setBody(JSON.serialize(payload));
            req.setTimeout(SHORT_TIMEOUT_MS);

            HttpResponse res = new Http().send(req);
            return normalizeHttpBody(res);
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            return failureJson(
                'Unable to verify combined deployment source: ' + e.getMessage()
            );
        }
    }

    @TestVisible
    private static void validatePlanForComparison(
        Id comparisonId,
        Id deploymentPlanId
    ) {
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

  @TestVisible
    private static Map<String, String> loadDestinationOrgCredentials(
        Id comparisonId
    ) {
        List<Metadata_Comparison__c> rows = [
            SELECT
                Destination_Org__r.Refresh_Token__c,
                Destination_Org__r.Instance_URL__c
            FROM Metadata_Comparison__c
            WHERE Id = :comparisonId
            LIMIT 1
        ];
        if (rows.isEmpty()) {
            throw new AuraHandledException('Metadata Comparison was not found.');
        }
        String refreshToken = rows[0].Destination_Org__r.Refresh_Token__c;
        String instanceUrl = rows[0].Destination_Org__r.Instance_URL__c;
        if (String.isBlank(refreshToken) || String.isBlank(instanceUrl)) {
            throw new AuraHandledException(
                'Destination org credentials are not available.'
            );
        }
        return new Map<String, String>{
            'refreshToken' => refreshToken,
            'instanceUrl' => instanceUrl
        };
    }

    @TestVisible
    private static String loadDestinationOrgId(Id comparisonId) {
        List<Metadata_Comparison__c> rows = [
            SELECT Destination_Org__r.Org_ID__c
            FROM Metadata_Comparison__c
            WHERE Id = :comparisonId
            LIMIT 1
        ];
        if (rows.isEmpty() || String.isBlank(rows[0].Destination_Org__r.Org_ID__c)) {
            throw new AuraHandledException(
                'Destination org Id is not available.'
            );
        }
        return rows[0].Destination_Org__r.Org_ID__c;
    }

    private static String normalizeHttpBody(HttpResponse res) {
        if (res == null) {
            return failureJson('Empty response from verification service.');
        }
        String body = res.getBody();
        if (String.isBlank(body)) {
            return failureJson(
                'Verification service returned HTTP ' + res.getStatusCode() + '.'
            );
        }
        return body;
    }

    private static String failureJson(String message) {
        return JSON.serialize(
            new Map<String, Object>{
                'success' => false,
                'message' => message
            }
        );
    }
}