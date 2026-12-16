/**
 * LWC Merge backend proxy. Does not perform merge logic or expose credentials to LWC.
 */
public with sharing class LwcMergeController {

    private static final Integer SHORT_TIMEOUT_MS = 20000;
    private static final Integer LONG_TIMEOUT_MS = 120000;
    private static final String SESSIONS_PATH = '/api/merge/lwc/sessions';

    private static final String STRATEGY_ACCEPT_SOURCE = 'ACCEPT_SOURCE';
    private static final String STRATEGY_ACCEPT_DESTINATION = 'ACCEPT_DESTINATION';

    private static final String KIND_FILE_DELETION = 'FILE_DELETION';
    private static final String KIND_DECLARATION_DELETION = 'DECLARATION_DELETION';
    private static final String KIND_BUNDLE_REMOVAL = 'BUNDLE_REMOVAL';

    private static final String TRANSPORT_OUTCOME_UNKNOWN = 'UNKNOWN';

    @AuraEnabled
    public static String createLwcMergeSession(
        Id comparisonId,
        Id deploymentPlanId,
        String eligibleBundlesJson
    ) {
        try {
            validatePlanForComparison(comparisonId, deploymentPlanId);
            Map<String, Object> comparisonCtx = loadComparisonContext(comparisonId);
            Map<String, String> credentials =
                loadDestinationOrgCredentials(comparisonId);

            CreateBundlesResult bundleResult = buildCreateBundles(
                eligibleBundlesJson
            );
            if (!bundleResult.success) {
                return failureJson(bundleResult.errorMessage);
            }
            List<Object> bundles = bundleResult.bundles;

            Map<String, Object> payload = new Map<String, Object>{
                'comparisonId' => String.valueOf(comparisonId),
                'deploymentPlanId' => String.valueOf(deploymentPlanId),
                'repoUrl' => System.Label.GitHub_Repo_URL,
                'sourceBranch' => comparisonCtx.get('sourceBranch'),
                'destinationBranch' => comparisonCtx.get('destinationBranch'),
                'bundles' => bundles,
                'refreshToken' => credentials.get('refreshToken'),
                'instanceUrl' => credentials.get('instanceUrl'),
                'orgId' => credentials.get('orgId')
            };

            return sendJson(
                'POST',
                System.Label.Backend_Base_URL + SESSIONS_PATH,
                payload,
                LONG_TIMEOUT_MS,
                false
            );
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            return failureJson('Unable to create LWC merge session.');
        }
    }

    /**
     * Apex-only convenience overload (not exposed to LWC — avoids @AuraEnabled overload ambiguity).
     */
    public static String getLwcMergeSession(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId
    ) {
        return getLwcMergeSession(
            comparisonId,
            deploymentPlanId,
            lwcMergeSessionId,
            null
        );
    }

    @AuraEnabled
    public static String getLwcMergeSession(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId,
        String contentRequestJson
    ) {
        try {
            validatePlanForComparison(comparisonId, deploymentPlanId);
            Map<String, Object> contentRequest =
                buildSanitizedContentRequest(contentRequestJson);
            if (
                String.isNotBlank(contentRequestJson) &&
                contentRequest == null
            ) {
                return failureJson(
                    'contentRequest requires bundleId, relativePath, and expectedRevision.'
                );
            }
            return invokeSessionRead(
                comparisonId,
                deploymentPlanId,
                lwcMergeSessionId,
                'read',
                SHORT_TIMEOUT_MS,
                contentRequest
            );
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            return failureJson('Unable to retrieve LWC merge session.');
        }
    }

    @AuraEnabled
    public static String previewLwcMerge(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId,
        String requestJson
    ) {
        try {
            validatePlanForComparison(comparisonId, deploymentPlanId);
            return invokeSessionSubresource(
                comparisonId,
                deploymentPlanId,
                lwcMergeSessionId,
                'preview',
                buildPreviewBody(comparisonId, deploymentPlanId),
                LONG_TIMEOUT_MS,
                false
            );
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            return failureJson('Unable to process LWC merge preview request.');
        }
    }

    @AuraEnabled
    public static String resolveLwcMerge(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId,
        String requestJson
    ) {
        try {
            validatePlanForComparison(comparisonId, deploymentPlanId);
            RequestBuildResult built = buildResolveBody(requestJson);
            if (!built.success) {
                return failureJson(built.errorMessage);
            }
            return invokeSessionSubresource(
                comparisonId,
                deploymentPlanId,
                lwcMergeSessionId,
                'resolve',
                built.body,
                LONG_TIMEOUT_MS,
                false
            );
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            return failureJson('Unable to process LWC merge resolve request.');
        }
    }

    @AuraEnabled
    public static String approveLwcMerge(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId,
        String requestJson
    ) {
        try {
            validatePlanForComparison(comparisonId, deploymentPlanId);
            RequestBuildResult built = buildApproveBody(requestJson);
            if (!built.success) {
                return failureJson(built.errorMessage);
            }
            return invokeSessionSubresource(
                comparisonId,
                deploymentPlanId,
                lwcMergeSessionId,
                'approve',
                built.body,
                LONG_TIMEOUT_MS,
                false
            );
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            return failureJson('Unable to process LWC merge approve request.');
        }
    }

    @AuraEnabled
    public static String sealLwcMergeSession(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId,
        String requestJson
    ) {
        try {
            validatePlanForComparison(comparisonId, deploymentPlanId);
            RequestBuildResult built = buildSealBody(requestJson);
            if (!built.success) {
                return failureJson(built.errorMessage);
            }
            return invokeSessionSubresource(
                comparisonId,
                deploymentPlanId,
                lwcMergeSessionId,
                'seal',
                built.body,
                LONG_TIMEOUT_MS,
                false
            );
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            return failureJson('Unable to seal LWC merge session.');
        }
    }

    @AuraEnabled
    public static String getLwcMergeManifest(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId
    ) {
        try {
            validatePlanForComparison(comparisonId, deploymentPlanId);
            return invokeSessionRead(
                comparisonId,
                deploymentPlanId,
                lwcMergeSessionId,
                'manifest/read',
                LONG_TIMEOUT_MS,
                null
            );
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            return failureJson('Unable to retrieve LWC merge manifest.');
        }
    }

    @AuraEnabled
    public static String getLwcMergeArtifact(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId,
        String artifactId
    ) {
        try {
            validatePlanForComparison(comparisonId, deploymentPlanId);
            if (String.isBlank(artifactId)) {
                return failureJson('artifactId is required.');
            }
            return invokeArtifactRead(
                comparisonId,
                deploymentPlanId,
                lwcMergeSessionId,
                artifactId.trim(),
                LONG_TIMEOUT_MS
            );
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            return failureJson('Unable to retrieve LWC merge artifact.');
        }
    }

    @AuraEnabled
    public static String publishLwcMergeSession(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId,
        String requestJson
    ) {
        try {
            validatePlanForComparison(comparisonId, deploymentPlanId);
            RequestBuildResult built = buildPublishBody(requestJson);
            if (!built.success) {
                return failureJson(built.errorMessage);
            }
            String raw = invokeSessionSubresource(
                comparisonId,
                deploymentPlanId,
                lwcMergeSessionId,
                'publish',
                built.body,
                LONG_TIMEOUT_MS,
                true
            );
            return PublicationRecoveryService.enrichMutationResponseWithIntentOutcome(
                comparisonId,
                deploymentPlanId,
                requestJson,
                raw
            );
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            return uncertainMutationFailureJson(
                'publish',
                'Unable to process LWC merge publish request.'
            );
        }
    }

    @AuraEnabled
    public static String readLwcMergeSessionForRecovery(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId,
        String recoveryVerificationJson
    ) {
        try {
            validatePlanForComparison(comparisonId, deploymentPlanId);
            Map<String, Object> verification = parseRequestObject(
                recoveryVerificationJson
            );
            if (verification == null || verification.isEmpty()) {
                return failureJson('recoveryVerificationJson is invalid.');
            }
            Map<String, Object> bodyExtras = new Map<String, Object>{
                'recoveryVerification' => verification
            };
            return invokeSessionRead(
                comparisonId,
                deploymentPlanId,
                lwcMergeSessionId,
                'read',
                LONG_TIMEOUT_MS,
                bodyExtras
            );
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            return failureJson('Unable to read LWC merge session for recovery.');
        }
    }

    @AuraEnabled
    public static String revertLwcMergePublication(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId,
        String requestJson
    ) {
        try {
            validatePlanForComparison(comparisonId, deploymentPlanId);
            RequestBuildResult built = buildRevertBody(requestJson);
            if (!built.success) {
                return failureJson(built.errorMessage);
            }
            String raw = invokeSessionSubresource(
                comparisonId,
                deploymentPlanId,
                lwcMergeSessionId,
                'revert-publish',
                built.body,
                LONG_TIMEOUT_MS,
                true
            );
            return PublicationRecoveryService.enrichMutationResponseWithIntentOutcome(
                comparisonId,
                deploymentPlanId,
                requestJson,
                raw
            );
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            return uncertainMutationFailureJson(
                'revert',
                'Unable to process LWC revert publish request.'
            );
        }
    }

    @TestVisible
    private class RequestBuildResult {
        public Boolean success = false;
        public String errorMessage;
        public Map<String, Object> body = new Map<String, Object>();
    }

    @TestVisible
    private class CreateBundlesResult {
        public Boolean success = false;
        public String errorMessage;
        public List<Object> bundles = new List<Object>();
    }

    @TestVisible
    private static CreateBundlesResult buildCreateBundles(String eligibleBundlesJson) {
        CreateBundlesResult result = new CreateBundlesResult();
        Object parsed = parseJsonArray(eligibleBundlesJson);
        if (!(parsed instanceof List<Object>)) {
            result.errorMessage =
                'At least one eligible bundle selection is required.';
            return result;
        }

        List<Object> input = (List<Object>) parsed;
        if (input.isEmpty()) {
            result.errorMessage =
                'At least one eligible bundle selection is required.';
            return result;
        }

        List<Object> bundles = new List<Object>();

        for (Object item : input) {
            if (!(item instanceof Map<String, Object>)) {
                result.errorMessage = 'Each bundle selection must be a JSON object.';
                return result;
            }
            Map<String, Object> raw = (Map<String, Object>) item;

            String metadataName = stringValue(raw.get('metadataName'));
            String bundleDirectory = stringValue(raw.get('bundleDirectory'));

            if (String.isBlank(metadataName) || String.isBlank(bundleDirectory)) {
                result.errorMessage =
                    'Each bundle requires metadataName and bundleDirectory.';
                return result;
            }

            List<String> selectedFilePaths = new List<String>();
            Object paths = raw.get('selectedFilePaths');
            if (paths instanceof List<Object>) {
                for (Object pathEntry : (List<Object>) paths) {
                    String pathValue = stringValue(pathEntry);
                    if (String.isNotBlank(pathValue)) {
                        selectedFilePaths.add(pathValue);
                    }
                }
            } else if (paths != null) {
                result.errorMessage =
                    'selectedFilePaths must be an array when provided.';
                return result;
            }

            bundles.add(
                new Map<String, Object>{
                    'metadataName' => metadataName,
                    'bundleDirectory' => bundleDirectory,
                    'selectedFilePaths' => selectedFilePaths
                }
            );
        }

        result.bundles = bundles;
        result.success = true;
        return result;
    }

    @TestVisible
    private static Map<String, Object> buildPreviewBody(
        Id comparisonId,
        Id deploymentPlanId
    ) {
        Map<String, Object> body = new Map<String, Object>();
        attachCorrelationAndCredentials(comparisonId, deploymentPlanId, body);
        return body;
    }

    @TestVisible
    private static RequestBuildResult buildResolveBody(String requestJson) {
        RequestBuildResult result = new RequestBuildResult();
        Map<String, Object> parsed = parseRequestObject(requestJson);
        if (parsed == null) {
            result.errorMessage = 'Resolve request JSON is invalid.';
            return result;
        }

        Integer revision = parseRequiredRevision(parsed.get('expectedRevision'));
        if (revision == null) {
            result.errorMessage =
                'expectedRevision is required and must be a positive integer.';
            return result;
        }

        List<Object> fileResolutions = listValue(parsed.get('fileResolutions'));
        List<Object> fileChoices = listValue(parsed.get('fileChoices'));

        if (!fileResolutions.isEmpty() && !fileChoices.isEmpty()) {
            result.errorMessage =
                'Provide either fileChoices or fileResolutions, not both.';
            return result;
        }

        List<Object> fileInput =
            !fileChoices.isEmpty() ? fileChoices : fileResolutions;
        List<Object> sanitizedFiles = sanitizeFileChoices(fileInput);
        if (fileInput.size() > 0 && sanitizedFiles.isEmpty()) {
            result.errorMessage =
                'File choices contain no valid bundleIdentity, relativePath, and strategy values.';
            return result;
        }

        List<Object> declarationInput = listValue(
            parsed.get('declarationChoices')
        );
        List<Object> sanitizedDeclarations = sanitizeDeclarationChoices(
            declarationInput
        );
        if (declarationInput.size() > 0 && sanitizedDeclarations.isEmpty()) {
            result.errorMessage =
                'Declaration choices contain no valid bundleIdentity, relativePath, declarationId, and strategy values.';
            return result;
        }

        if (sanitizedFiles.isEmpty() && sanitizedDeclarations.isEmpty()) {
            result.errorMessage =
                'At least one file or declaration choice is required.';
            return result;
        }

        result.body.put('expectedRevision', revision);
        result.body.put('fileChoices', sanitizedFiles);
        result.body.put('declarationChoices', sanitizedDeclarations);
        result.success = true;
        return result;
    }

    @TestVisible
    private static RequestBuildResult buildApproveBody(String requestJson) {
        RequestBuildResult result = new RequestBuildResult();
        Map<String, Object> parsed = parseRequestObject(requestJson);
        if (parsed == null) {
            result.errorMessage = 'Approve request JSON is invalid.';
            return result;
        }

        Integer revision = parseRequiredRevision(parsed.get('expectedRevision'));
        if (revision == null) {
            result.errorMessage =
                'expectedRevision is required and must be a positive integer.';
            return result;
        }

        List<Object> scopeApprovals = sanitizeScopeApprovals(
            listValue(parsed.get('scopeApprovals'))
        );
        List<Object> deletionApprovals = sanitizeDeletionApprovals(
            listValue(parsed.get('deletionApprovals'))
        );

        if (scopeApprovals.isEmpty() && deletionApprovals.isEmpty()) {
            result.errorMessage =
                'At least one scope or deletion approval is required.';
            return result;
        }

        result.body.put('expectedRevision', revision);
        result.body.put('scopeApprovals', scopeApprovals);
        result.body.put('deletionApprovals', deletionApprovals);
        result.success = true;
        return result;
    }

    @TestVisible
    private static RequestBuildResult buildSealBody(String requestJson) {
        RequestBuildResult result = new RequestBuildResult();
        Map<String, Object> parsed = parseRequestObject(requestJson);
        if (parsed == null) {
            result.errorMessage = 'Seal request JSON is invalid.';
            return result;
        }

        Integer revision = parseRequiredRevision(parsed.get('expectedRevision'));
        if (revision == null) {
            result.errorMessage =
                'expectedRevision is required and must be a positive integer.';
            return result;
        }

        result.body.put('expectedRevision', revision);
        result.success = true;
        return result;
    }

    @TestVisible
    private static RequestBuildResult buildPublishBody(String requestJson) {
        RequestBuildResult result = new RequestBuildResult();
        Map<String, Object> parsed = parseRequestObject(requestJson);
        if (parsed == null) {
            result.errorMessage = 'Publish request JSON is invalid.';
            return result;
        }

        Integer revision = parseRequiredRevision(parsed.get('expectedRevision'));
        if (revision == null) {
            result.errorMessage =
                'expectedRevision is required and must be a positive integer.';
            return result;
        }

        result.body.put('expectedRevision', revision);

        String integrityDigest = stringValue(parsed.get('integrityDigest'));
        String manifestDigest = stringValue(parsed.get('manifestDigest'));

        if (
            String.isNotBlank(integrityDigest) &&
            String.isNotBlank(manifestDigest) &&
            integrityDigest != manifestDigest
        ) {
            result.errorMessage =
                'integrityDigest and manifestDigest must match when both are provided.';
            return result;
        }

        if (String.isNotBlank(integrityDigest)) {
            result.body.put('integrityDigest', integrityDigest);
        } else if (String.isNotBlank(manifestDigest)) {
            result.body.put('manifestDigest', manifestDigest);
        }

        String salesforceIntentId = stringValue(parsed.get('salesforceIntentId'));
        if (String.isNotBlank(salesforceIntentId)) {
            result.body.put('salesforceIntentId', salesforceIntentId);
        }

        result.success = true;
        return result;
    }

    @TestVisible
    private static RequestBuildResult buildRevertBody(String requestJson) {
        RequestBuildResult result = new RequestBuildResult();
        Map<String, Object> parsed = parseRequestObject(requestJson);
        if (parsed == null) {
            result.errorMessage = 'Revert request JSON is invalid.';
            return result;
        }

        Integer revision = parseRequiredRevision(parsed.get('expectedRevision'));
        if (revision == null) {
            result.errorMessage =
                'expectedRevision is required and must be a positive integer.';
            return result;
        }

        result.body.put('expectedRevision', revision);

        String salesforceIntentId = stringValue(parsed.get('salesforceIntentId'));
        if (String.isNotBlank(salesforceIntentId)) {
            result.body.put('salesforceIntentId', salesforceIntentId);
        }

        result.success = true;
        return result;
    }

    @TestVisible
    private static List<Object> sanitizeFileChoices(List<Object> input) {
        List<Object> sanitized = new List<Object>();
        Set<String> seen = new Set<String>();

        for (Object item : input) {
            if (!(item instanceof Map<String, Object>)) {
                continue;
            }
            Map<String, Object> raw = (Map<String, Object>) item;
            String bundleIdentity = bundleIdentityValue(raw);
            String relativePath = stringValue(raw.get('relativePath'));
            String strategy = normalizeStrategy(
                raw.containsKey('strategy')
                    ? raw.get('strategy')
                    : raw.get('choice')
            );

            if (
                String.isBlank(bundleIdentity) ||
                String.isBlank(relativePath) ||
                String.isBlank(strategy)
            ) {
                continue;
            }

            String key = bundleIdentity + '::' + relativePath;
            if (seen.contains(key)) {
                continue;
            }
            seen.add(key);

            sanitized.add(
                new Map<String, Object>{
                    'bundleIdentity' => bundleIdentity,
                    'relativePath' => relativePath,
                    'strategy' => strategy
                }
            );
        }

        return sanitized;
    }

    @TestVisible
    private static List<Object> sanitizeDeclarationChoices(List<Object> input) {
        List<Object> sanitized = new List<Object>();
        Set<String> seen = new Set<String>();

        for (Object item : input) {
            if (!(item instanceof Map<String, Object>)) {
                continue;
            }
            Map<String, Object> raw = (Map<String, Object>) item;
            String bundleIdentity = bundleIdentityValue(raw);
            String relativePath = stringValue(raw.get('relativePath'));
            String declarationId = stringValue(raw.get('declarationId'));
            String strategy = normalizeStrategy(
                raw.containsKey('strategy')
                    ? raw.get('strategy')
                    : raw.get('choice')
            );

            if (
                String.isBlank(bundleIdentity) ||
                String.isBlank(relativePath) ||
                String.isBlank(declarationId) ||
                String.isBlank(strategy)
            ) {
                continue;
            }

            String key =
                bundleIdentity +
                '::' +
                relativePath +
                '::' +
                declarationId;
            if (seen.contains(key)) {
                continue;
            }
            seen.add(key);

            sanitized.add(
                new Map<String, Object>{
                    'bundleIdentity' => bundleIdentity,
                    'relativePath' => relativePath,
                    'declarationId' => declarationId,
                    'strategy' => strategy
                }
            );
        }

        return sanitized;
    }

    @TestVisible
    private static List<Object> sanitizeScopeApprovals(List<Object> input) {
        List<Object> sanitized = new List<Object>();
        Set<String> seen = new Set<String>();

        for (Object item : input) {
            if (!(item instanceof Map<String, Object>)) {
                continue;
            }
            Map<String, Object> raw = (Map<String, Object>) item;
            String bundleIdentity = bundleIdentityValue(raw);
            String relativePath = stringValue(raw.get('relativePath'));

            if (String.isBlank(bundleIdentity) || String.isBlank(relativePath)) {
                continue;
            }

            String key = bundleIdentity + '::' + relativePath;
            if (seen.contains(key)) {
                continue;
            }
            seen.add(key);

            sanitized.add(
                new Map<String, Object>{
                    'bundleIdentity' => bundleIdentity,
                    'relativePath' => relativePath
                }
            );
        }

        return sanitized;
    }

    @TestVisible
    private static List<Object> sanitizeDeletionApprovals(List<Object> input) {
        List<Object> sanitized = new List<Object>();
        Set<String> seen = new Set<String>();

        for (Object item : input) {
            if (!(item instanceof Map<String, Object>)) {
                continue;
            }
            Map<String, Object> raw = (Map<String, Object>) item;
            String bundleIdentity = bundleIdentityValue(raw);
            if (String.isBlank(bundleIdentity)) {
                continue;
            }

            String kind = stringValue(raw.get('kind')).toUpperCase();
            String relativePath = stringValue(raw.get('relativePath'));
            String declarationId = stringValue(raw.get('declarationId'));

            if (kind == KIND_BUNDLE_REMOVAL) {
                String key = bundleIdentity + '::BUNDLE_REMOVAL';
                if (seen.contains(key)) {
                    continue;
                }
                seen.add(key);
                sanitized.add(
                    new Map<String, Object>{
                        'bundleIdentity' => bundleIdentity,
                        'kind' => KIND_BUNDLE_REMOVAL
                    }
                );
                continue;
            }

            if (String.isNotBlank(declarationId)) {
                if (String.isBlank(relativePath)) {
                    continue;
                }
                String declKind = String.isBlank(kind)
                    ? KIND_DECLARATION_DELETION
                    : kind;
                if (declKind != KIND_DECLARATION_DELETION) {
                    continue;
                }
                String key =
                    bundleIdentity +
                    '::' +
                    relativePath +
                    '::' +
                    declarationId;
                if (seen.contains(key)) {
                    continue;
                }
                seen.add(key);
                sanitized.add(
                    new Map<String, Object>{
                        'bundleIdentity' => bundleIdentity,
                        'relativePath' => relativePath,
                        'declarationId' => declarationId,
                        'kind' => KIND_DECLARATION_DELETION
                    }
                );
                continue;
            }

            if (String.isBlank(relativePath)) {
                continue;
            }

            String fileKind = String.isBlank(kind) ? KIND_FILE_DELETION : kind;
            if (fileKind != KIND_FILE_DELETION) {
                continue;
            }

            String fileKey = bundleIdentity + '::' + relativePath;
            if (seen.contains(fileKey)) {
                continue;
            }
            seen.add(fileKey);
            sanitized.add(
                new Map<String, Object>{
                    'bundleIdentity' => bundleIdentity,
                    'relativePath' => relativePath,
                    'kind' => KIND_FILE_DELETION
                }
            );
        }

        return sanitized;
    }

    @TestVisible
    private static Integer parseRequiredRevision(Object value) {
        if (value == null) {
            return null;
        }

        Integer revision;
        if (value instanceof Integer) {
            revision = (Integer) value;
        } else if (value instanceof Long) {
            revision = Integer.valueOf((Long) value);
        } else if (value instanceof Decimal) {
            Decimal dec = (Decimal) value;
            if (dec.scale() > 0) {
                return null;
            }
            revision = dec.intValue();
        } else if (value instanceof String) {
            String text = ((String) value).trim();
            if (!Pattern.matches('^[0-9]+$', text)) {
                return null;
            }
            revision = Integer.valueOf(text);
        } else {
            return null;
        }

        if (revision == null || revision < 1) {
            return null;
        }

        return revision;
    }

    private static String bundleIdentityValue(Map<String, Object> raw) {
        String bundleIdentity = stringValue(raw.get('bundleIdentity'));
        if (String.isNotBlank(bundleIdentity)) {
            return bundleIdentity;
        }
        return stringValue(raw.get('bundle'));
    }

    private static String normalizeStrategy(Object value) {
        String strategy = stringValue(value).toUpperCase();
        if (
            strategy == STRATEGY_ACCEPT_SOURCE ||
            strategy == STRATEGY_ACCEPT_DESTINATION
        ) {
            return strategy;
        }
        return null;
    }

    private static Map<String, Object> parseRequestObject(String requestJson) {
        if (String.isBlank(requestJson)) {
            return new Map<String, Object>();
        }
        try {
            Object parsed = JSON.deserializeUntyped(requestJson);
            if (parsed instanceof Map<String, Object>) {
                return (Map<String, Object>) parsed;
            }
            return null;
        } catch (Exception e) {
            return null;
        }
    }

    private static List<Object> listValue(Object value) {
        if (!(value instanceof List<Object>)) {
            return new List<Object>();
        }
        return (List<Object>) value;
    }

    private static String stringValue(Object value) {
        if (value == null) {
            return '';
        }
        return String.valueOf(value).trim();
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
    private static Map<String, Object> loadComparisonContext(Id comparisonId) {
        List<Metadata_Comparison__c> rows = [
            SELECT Source_Branch__c, Destination_Branch__c
            FROM Metadata_Comparison__c
            WHERE Id = :comparisonId
            LIMIT 1
        ];

        if (rows.isEmpty()) {
            throw new AuraHandledException('Metadata Comparison was not found.');
        }

        return new Map<String, Object>{
            'sourceBranch' => rows[0].Source_Branch__c,
            'destinationBranch' => rows[0].Destination_Branch__c
        };
    }

    @TestVisible
    private static Map<String, String> loadDestinationOrgCredentials(
        Id comparisonId
    ) {
        List<Metadata_Comparison__c> rows = [
            SELECT
                Destination_Org__r.Refresh_Token__c,
                Destination_Org__r.Instance_URL__c,
                Destination_Org__r.Org_ID__c
            FROM Metadata_Comparison__c
            WHERE Id = :comparisonId
            LIMIT 1
        ];

        if (rows.isEmpty()) {
            throw new AuraHandledException('Metadata Comparison was not found.');
        }

        String refreshToken = rows[0].Destination_Org__r.Refresh_Token__c;
        String instanceUrl = rows[0].Destination_Org__r.Instance_URL__c;
        String orgId = rows[0].Destination_Org__r.Org_ID__c;

        if (
            String.isBlank(refreshToken) ||
            String.isBlank(instanceUrl) ||
            String.isBlank(orgId)
        ) {
            throw new AuraHandledException(
                'Destination org credentials are not available for LWC merge.'
            );
        }

        return new Map<String, String>{
            'refreshToken' => refreshToken,
            'instanceUrl' => instanceUrl,
            'orgId' => orgId
        };
    }

    private static String invokeSessionSubresource(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId,
        String subresource,
        Map<String, Object> body,
        Integer timeoutMs,
        Boolean gitMutation
    ) {
        if (String.isBlank(lwcMergeSessionId)) {
            return failureJson('lwcMergeSessionId is required.');
        }

        try {
            attachCorrelationAndCredentials(comparisonId, deploymentPlanId, body);

            String encodedSession = EncodingUtil.urlEncode(
                lwcMergeSessionId.trim(),
                'UTF-8'
            );
            return sendJson(
                'POST',
                System.Label.Backend_Base_URL +
                    SESSIONS_PATH +
                    '/' +
                    encodedSession +
                    '/' +
                    subresource,
                body,
                timeoutMs,
                gitMutation
            );
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            if (gitMutation == true) {
                return uncertainMutationFailureJson(
                    subresource == 'revert-publish' ? 'revert' : subresource,
                    'Unable to process LWC merge ' + subresource + ' request.'
                );
            }
            return failureJson(
                'Unable to process LWC merge ' + subresource + ' request.'
            );
        }
    }

    private static String invokeSessionRead(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId,
        String readSubresource,
        Integer timeoutMs,
        Map<String, Object> contentRequest
    ) {
        if (String.isBlank(lwcMergeSessionId)) {
            return failureJson('lwcMergeSessionId is required.');
        }

        Map<String, Object> body = new Map<String, Object>();
        attachCorrelationAndCredentials(comparisonId, deploymentPlanId, body);
        if (contentRequest != null && !contentRequest.isEmpty()) {
            if (usesTopLevelSessionReadExtensions(contentRequest)) {
                for (String key : contentRequest.keySet()) {
                    body.put(key, contentRequest.get(key));
                }
            } else {
                body.put('contentRequest', contentRequest);
            }
        }

        String encodedSession = EncodingUtil.urlEncode(
            lwcMergeSessionId.trim(),
            'UTF-8'
        );
        return sendJson(
            'POST',
            System.Label.Backend_Base_URL +
                SESSIONS_PATH +
                '/' +
                encodedSession +
                '/' +
                readSubresource,
            body,
            timeoutMs,
            false
        );
    }

    @TestVisible
    private static Boolean usesTopLevelSessionReadExtensions(
        Map<String, Object> parsed
    ) {
        if (parsed == null || parsed.isEmpty()) {
            return false;
        }
        return parsed.containsKey('recoveryVerification')
            || parsed.containsKey('publishedFileReview')
            || parsed.containsKey('gitOperationConfirmation');
    }

    private static Map<String, Object> buildSanitizedContentRequest(
        String contentRequestJson
    ) {
        if (String.isBlank(contentRequestJson)) {
            return null;
        }
        Map<String, Object> parsed = parseRequestObject(contentRequestJson);
        if (parsed == null || parsed.isEmpty()) {
            return null;
        }

        if (usesTopLevelSessionReadExtensions(parsed)) {
            Map<String, Object> extensions = new Map<String, Object>();
            if (parsed.containsKey('recoveryVerification')) {
                extensions.put(
                    'recoveryVerification',
                    parsed.get('recoveryVerification')
                );
            }
            if (parsed.containsKey('publishedFileReview')) {
                extensions.put(
                    'publishedFileReview',
                    parsed.get('publishedFileReview')
                );
            }
            if (parsed.containsKey('gitOperationConfirmation')) {
                extensions.put(
                    'gitOperationConfirmation',
                    parsed.get('gitOperationConfirmation')
                );
            }
            Object nested = parsed.get('contentRequest');
            if (nested instanceof Map<String, Object>) {
                Map<String, Object> sanitizedNested = sanitizeBundleContentRequest(
                    (Map<String, Object>) nested
                );
                if (sanitizedNested != null) {
                    extensions.put('contentRequest', sanitizedNested);
                }
            }
            return extensions.isEmpty() ? null : extensions;
        }

        return sanitizeBundleContentRequest(parsed);
    }

  @TestVisible
    private static Map<String, Object> sanitizeBundleContentRequest(
        Map<String, Object> parsed
    ) {
        if (parsed == null || parsed.isEmpty()) {
            return null;
        }

        String bundleId = stringValue(parsed.get('bundleId'));
        if (String.isBlank(bundleId)) {
            bundleId = bundleIdentityValue(parsed);
        }
        String relativePath = stringValue(parsed.get('relativePath'));
        Integer revision = parseRequiredRevision(parsed.get('expectedRevision'));

        if (
            String.isBlank(bundleId) ||
            String.isBlank(relativePath) ||
            revision == null
        ) {
            return null;
        }

        return new Map<String, Object>{
            'bundleId' => bundleId,
            'relativePath' => relativePath,
            'expectedRevision' => revision
        };
    }

    private static String invokeArtifactRead(
        Id comparisonId,
        Id deploymentPlanId,
        String lwcMergeSessionId,
        String artifactId,
        Integer timeoutMs
    ) {
        if (String.isBlank(lwcMergeSessionId)) {
            return failureJson('lwcMergeSessionId is required.');
        }

        Map<String, Object> body = new Map<String, Object>();
        attachCorrelationAndCredentials(comparisonId, deploymentPlanId, body);

        String encodedSession = EncodingUtil.urlEncode(
            lwcMergeSessionId.trim(),
            'UTF-8'
        );
        String encodedArtifact = EncodingUtil.urlEncode(artifactId, 'UTF-8');
        return sendJson(
            'POST',
            System.Label.Backend_Base_URL +
                SESSIONS_PATH +
                '/' +
                encodedSession +
                '/artifacts/' +
                encodedArtifact +
                '/read',
            body,
            timeoutMs,
            false
        );
    }

    @TestVisible
    private static void attachCorrelationAndCredentials(
        Id comparisonId,
        Id deploymentPlanId,
        Map<String, Object> body
    ) {
        Map<String, String> credentials =
            loadDestinationOrgCredentials(comparisonId);

        body.put('comparisonId', String.valueOf(comparisonId));
        body.put('deploymentPlanId', String.valueOf(deploymentPlanId));
        body.put('refreshToken', credentials.get('refreshToken'));
        body.put('instanceUrl', credentials.get('instanceUrl'));
        body.put('orgId', credentials.get('orgId'));
    }

    private static Object parseJsonArray(String jsonValue) {
        if (String.isBlank(jsonValue)) {
            return new List<Object>();
        }
        return JSON.deserializeUntyped(jsonValue);
    }

    private static String sendJson(
        String method,
        String endpoint,
        Map<String, Object> payload,
        Integer timeoutMs,
        Boolean gitMutation
    ) {
        HttpRequest req = new HttpRequest();
        req.setEndpoint(endpoint);
        req.setMethod(method);
        req.setHeader('Content-Type', 'application/json');
        req.setTimeout(timeoutMs);

        if (payload != null) {
            req.setBody(JSON.serialize(payload));
        }

        HttpResponse res;
        try {
            res = new Http().send(req);
        } catch (Exception e) {
            if (gitMutation == true) {
                return uncertainMutationFailureJson(
                    gitMutationOperation(endpoint),
                    'The merge request did not complete. The Git mutation outcome is uncertain.'
                );
            }
            return failureJson(
                'Backend callout failed. Please try again.'
            );
        }

        return normalizeHttpBody(res, gitMutation, endpoint);
    }

    private static String gitMutationOperation(String endpoint) {
        if (endpoint != null && endpoint.endsWith('/revert-publish')) {
            return 'revert';
        }
        if (endpoint != null && endpoint.endsWith('/publish')) {
            return 'publish';
        }
        return 'mutation';
    }

    @TestVisible
    private static String normalizeHttpBody(
        HttpResponse res,
        Boolean gitMutation,
        String endpoint
    ) {
        Integer statusCode = res.getStatusCode();
        String body = res.getBody();

        if (statusCode >= 200 && statusCode < 300) {
            if (String.isBlank(body)) {
                if (gitMutation == true) {
                    return uncertainMutationFailureJson(
                        gitMutationOperation(endpoint),
                        'The merge request returned an empty response. The Git mutation outcome is uncertain.'
                    );
                }
                return invalidResponseFailureJson(
                    'Backend returned an empty successful response.'
                );
            }

            if (!isJsonResponse(body)) {
                if (gitMutation == true) {
                    return uncertainMutationFailureJson(
                        gitMutationOperation(endpoint),
                        'The merge request returned an unexpected response. The Git mutation outcome is uncertain.'
                    );
                }
                return invalidResponseFailureJson(
                    'Backend returned a non-JSON response.'
                );
            }

            return body;
        }

        if (gitMutation == true) {
            return normalizeGitMutationErrorBody(body, statusCode, endpoint);
        }

        if (String.isNotBlank(body)) {
            if (isJsonResponse(body)) {
                return enrichErrorResponse(body, statusCode);
            }

            return failureJson(
                'Backend request failed.',
                statusCode,
                null,
                null
            );
        }

        return failureJson(
            res.getStatus(),
            statusCode,
            null,
            null
        );
    }

    @TestVisible
    private static String normalizeGitMutationErrorBody(
        String body,
        Integer statusCode,
        String endpoint
    ) {
        String operation = gitMutationOperation(endpoint);
        String uncertainMessage =
            'The merge request did not complete. The Git mutation outcome is uncertain.';

        if (String.isBlank(body) || !isJsonResponse(body)) {
            return uncertainMutationFailureJson(
                operation,
                uncertainMessage,
                statusCode
            );
        }

        try {
            Map<String, Object> parsed =
                (Map<String, Object>) JSON.deserializeUntyped(body);
            if (parsed != null && parsed.containsKey('code')) {
                return enrichErrorResponse(body, statusCode);
            }
        } catch (Exception e) {
            return uncertainMutationFailureJson(
                operation,
                uncertainMessage,
                statusCode
            );
        }

        if (statusCode == 502 || statusCode == 504) {
            return uncertainMutationFailureJson(
                operation,
                uncertainMessage,
                statusCode
            );
        }

        if (String.isNotBlank(body)) {
            return enrichErrorResponse(body, statusCode);
        }

        return uncertainMutationFailureJson(
            operation,
            uncertainMessage,
            statusCode
        );
    }

    @TestVisible
    private static Boolean isJsonResponse(String body) {
        if (String.isBlank(body)) {
            return false;
        }
        String trimmed = body.trim();
        return trimmed.startsWith('{') || trimmed.startsWith('[');
    }

    @TestVisible
    private static String enrichErrorResponse(String body, Integer statusCode) {
        try {
            Map<String, Object> parsed =
                (Map<String, Object>) JSON.deserializeUntyped(body);
            if (!parsed.containsKey('statusCode')) {
                parsed.put('statusCode', statusCode);
            }
            return JSON.serialize(parsed);
        } catch (Exception e) {
            return failureJson(
                'Backend request failed.',
                statusCode,
                null,
                null
            );
        }
    }

    @TestVisible
    private static String uncertainMutationFailureJson(
        String operation,
        String message
    ) {
        return uncertainMutationFailureJson(operation, message, null);
    }

    @TestVisible
    private static String uncertainMutationFailureJson(
        String operation,
        String message,
        Integer statusCode
    ) {
        Map<String, Object> payload = new Map<String, Object>{
            'success' => false,
            'transportOutcome' => TRANSPORT_OUTCOME_UNKNOWN,
            'mutationOutcomeUnknown' => true,
            'operation' => operation,
            'error' => message
        };
        if (statusCode != null) {
            payload.put('statusCode', statusCode);
        }
        return JSON.serialize(payload);
    }

    @TestVisible
    private static String invalidResponseFailureJson(String message) {
        return JSON.serialize(
            new Map<String, Object>{
                'success' => false,
                'transportOutcome' => 'INVALID_RESPONSE',
                'error' => message
            }
        );
    }

    @TestVisible
    private static String failureJson(String message) {
        return failureJson(message, null, null, null);
    }

    @TestVisible
    private static String failureJson(
        String message,
        Integer statusCode,
        String transportOutcome,
        String operation
    ) {
        Map<String, Object> payload = new Map<String, Object>{
            'success' => false,
            'error' => message
        };
        if (statusCode != null) {
            payload.put('statusCode', statusCode);
        }
        if (String.isNotBlank(transportOutcome)) {
            payload.put('transportOutcome', transportOutcome);
        }
        if (String.isNotBlank(operation)) {
            payload.put('operation', operation);
        }
        return JSON.serialize(payload);
    }
}