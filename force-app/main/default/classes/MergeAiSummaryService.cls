/**
 * POST /api/ai/merge-summary — authorized merge-session AI summaries.
 * Does not persist summaries or perform DML.
 */
public with sharing class MergeAiSummaryService {

    private static final String MERGE_AI_PATH = '/api/ai/merge-summary';
    private static final Integer TIMEOUT_MS = 120000;

    private static final Set<String> ALLOWED_MERGE_KINDS = new Set<String>{
        'APEX',
        'LWC'
    };
    private static final Set<String> ALLOWED_SCOPES = new Set<String>{
        'OVERALL',
        'CLASS',
        'BUNDLE',
        'FILE'
    };
    private static final Set<String> ALLOWED_PROVIDERS = new Set<String>{
        'gemini',
        'openai'
    };
    private static final Set<String> ALLOWED_TARGETS = new Set<String>{
        'PUBLISH',
        'PROPOSED'
    };

    @TestVisible
    private static Boolean isValidCommitSha(String sha) {
        if (String.isBlank(sha)) {
            return false;
        }
        String normalized = sha.trim();
        if (normalized.length() != 40) {
            return false;
        }
        return normalized.replaceAll('[a-fA-F0-9]', '').length() == 0;
    }

  public static String generateMergeAiSummary(
        Id comparisonId,
        Id deploymentPlanId,
        String requestJson
    ) {
        try {
            validatePlanForComparison(comparisonId, deploymentPlanId);

            if (String.isBlank(requestJson)) {
                return failureJson(
                    'Request body is required.',
                    'INVALID_REQUEST'
                );
            }

            Object parsed = JSON.deserializeUntyped(requestJson);
            if (!(parsed instanceof Map<String, Object>)) {
                return failureJson(
                    'Request body must be a JSON object.',
                    'INVALID_REQUEST'
                );
            }
            Map<String, Object> req = (Map<String, Object>) parsed;

            String mergeKind = normalizeToken(req.get('mergeKind'));
            String scope = normalizeToken(req.get('scope'));
            String sessionId = String.valueOf(req.get('sessionId')).trim();
            String provider = normalizeProvider(req.get('provider'));
            String target = normalizeToken(req.get('target'));
            String commitSha = trimOrNull(req.get('commitSha'));
            if (commitSha == null) {
                commitSha = '';
            }
            String metadataName = trimOrNull(req.get('metadataName'));
            String bundleIdentity = trimOrNull(req.get('bundleIdentity'));
            String relativePath = trimOrNull(req.get('relativePath'));
            Integer expectedRevision = parseExpectedRevision(
                req.get('expectedRevision')
            );

            if (!ALLOWED_MERGE_KINDS.contains(mergeKind)) {
                return failureJson(
                    'Unsupported mergeKind.',
                    'INVALID_REQUEST'
                );
            }
            if (!ALLOWED_SCOPES.contains(scope)) {
                return failureJson('Unsupported scope.', 'INVALID_REQUEST');
            }
            if (String.isBlank(sessionId)) {
                return failureJson('sessionId is required.', 'INVALID_REQUEST');
            }
            if (provider == null) {
                return failureJson(
                    'Unsupported provider.',
                    'INVALID_REQUEST'
                );
            }
            if (!ALLOWED_TARGETS.contains(target)) {
                return failureJson(
                    'Unsupported merge AI summary target.',
                    'INVALID_REQUEST'
                );
            }

            Boolean isPublish = target == 'PUBLISH';
            Boolean isProposed = target == 'PROPOSED';

            if (isPublish) {
                if (!isValidCommitSha(commitSha)) {
                    return failureJson(
                        'A valid published commitSha is required.',
                        'INVALID_REQUEST'
                    );
                }
            } else if (isProposed && mergeKind == 'LWC') {
                if (expectedRevision == null) {
                    return failureJson(
                        'expectedRevision is required for proposed LWC summaries.',
                        'INVALID_REQUEST'
                    );
                }
            }

            if (scope == 'CLASS') {
                if (mergeKind != 'APEX' || String.isBlank(metadataName)) {
                    return failureJson(
                        'metadataName is required for CLASS scope.',
                        'INVALID_REQUEST'
                    );
                }
                bundleIdentity = null;
                relativePath = null;
            } else if (scope == 'BUNDLE') {
                if (mergeKind != 'LWC' || String.isBlank(bundleIdentity)) {
                    return failureJson(
                        'bundleIdentity is required for BUNDLE scope.',
                        'INVALID_REQUEST'
                    );
                }
                metadataName = null;
                relativePath = null;
            } else if (scope == 'FILE') {
                if (
                    mergeKind != 'LWC' ||
                    String.isBlank(bundleIdentity) ||
                    String.isBlank(relativePath)
                ) {
                    return failureJson(
                        'bundleIdentity and relativePath are required for FILE scope.',
                        'INVALID_REQUEST'
                    );
                }
                metadataName = null;
            } else {
                metadataName = null;
                bundleIdentity = null;
                relativePath = null;
            }

            Map<String, String> credentials =
                loadDestinationOrgCredentials(comparisonId);
            String orgId = loadDestinationOrgId(comparisonId);

            Map<String, Object> payload = new Map<String, Object>{
                'mergeKind' => mergeKind,
                'scope' => scope,
                'sessionId' => sessionId,
                'comparisonId' => String.valueOf(comparisonId),
                'deploymentPlanId' => String.valueOf(deploymentPlanId),
                'refreshToken' => credentials.get('refreshToken'),
                'instanceUrl' => credentials.get('instanceUrl'),
                'orgId' => orgId,
                'provider' => provider,
                'target' => target
            };
            if (isPublish) {
                payload.put('commitSha', commitSha);
            }
            if (isProposed && mergeKind == 'LWC') {
                payload.put('expectedRevision', expectedRevision);
            }
            if (metadataName != null) {
                payload.put('metadataName', metadataName);
            }
            if (bundleIdentity != null) {
                payload.put('bundleIdentity', bundleIdentity);
            }
            if (relativePath != null) {
                payload.put('relativePath', relativePath);
            }

            HttpRequest httpReq = new HttpRequest();
            httpReq.setEndpoint(
                System.Label.Backend_Base_URL + MERGE_AI_PATH
            );
            httpReq.setMethod('POST');
            httpReq.setHeader('Content-Type', 'application/json');
            httpReq.setBody(JSON.serialize(payload));
            httpReq.setTimeout(TIMEOUT_MS);

            HttpResponse res = new Http().send(httpReq);
            return normalizeHttpBody(res);
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            return failureJson(
                'Unable to generate merge AI summary.',
                'AI_UNAVAILABLE'
            );
        }
    }

    @TestVisible
    private static Integer parseExpectedRevision(Object raw) {
        if (raw == null) {
            return null;
        }
        try {
            String text = String.valueOf(raw).trim();
            if (String.isBlank(text)) {
                return null;
            }
            Integer value = Integer.valueOf(text);
            return value > 0 ? value : null;
        } catch (Exception e) {
            return null;
        }
    }

    @TestVisible
    private static String normalizeProvider(Object raw) {
        if (raw == null) {
            return 'gemini';
        }
        String normalized = String.valueOf(raw).trim().toLowerCase();
        if (normalized == 'gpt') {
            normalized = 'openai';
        }
        if (!ALLOWED_PROVIDERS.contains(normalized)) {
            return null;
        }
        return normalized;
    }

    @TestVisible
    private static String normalizeToken(Object raw) {
        if (raw == null) {
            return '';
        }
        return String.valueOf(raw).trim().toUpperCase();
    }

    @TestVisible
    private static String trimOrNull(Object raw) {
        if (raw == null) {
            return null;
        }
        String value = String.valueOf(raw).trim();
        return String.isBlank(value) ? null : value;
    }

    @TestVisible
    private static void validatePlanForComparison(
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
                'Destination org credentials are not available for merge AI summary.'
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
                'Destination org Id is not available for merge AI summary.'
            );
        }
        return rows[0].Destination_Org__r.Org_ID__c;
    }

    @TestVisible
    private static String normalizeHttpBody(HttpResponse res) {
        if (res.getStatusCode() >= 200 && res.getStatusCode() < 300) {
            return res.getBody();
        }

        String body = res.getBody();
        if (String.isNotBlank(body)) {
            return body;
        }

        return failureJson(res.getStatus(), 'HTTP_' + res.getStatusCode());
    }

    @TestVisible
    private static String failureJson(String message, String errorCode) {
        return JSON.serialize(
            new Map<String, Object>{
                'success' => false,
                'error' => message,
                'errorCode' => errorCode
            }
        );
    }
}