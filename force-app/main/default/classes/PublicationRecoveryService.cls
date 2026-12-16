/**
 * B5-C4 — Authoritative publication recovery and intent reconciliation (server-side).
 */
public with sharing class PublicationRecoveryService {
  private static final Set<String> CLIENT_FORBIDDEN_TARGET_STATES = new Set<String>{
    PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED,
    PublicationIntentPersistenceService.STATE_REVERT_CONFIRMED,
    PublicationIntentPersistenceService.STATE_NO_MUTATION_PROVEN,
    PublicationIntentPersistenceService.STATE_SF_MANIFEST_PENDING,
    PublicationIntentPersistenceService.STATE_FULLY_RECONCILED
  };

  private static final String CLASS_FAILED_PROVEN_NO_MUTATION =
    'FAILED_PROVEN_NO_MUTATION';
  private static final String CLASS_CONFIRMED_NO_MUTATION = 'CONFIRMED_NO_MUTATION';

  /**
   * Server-side only — outcomes must not be applied from browser-supplied backend JSON.
   */
  public static Map<String, Object> applyTrustedBackendMutationOutcome(
    String correlationJson,
    String backendResponseJson
  ) {
    Map<String, Object> response = PublicationIntentPersistenceService.baseFailureResponse(
      'Unable to apply backend publication outcome.'
    );
    Map<String, Object> correlation = parseObject(correlationJson);
    Map<String, Object> backend = parseObject(backendResponseJson);
    if (correlation == null || backend == null) {
      response.put('code', 'INVALID_REQUEST');
      return response;
    }
    Map<String, Object> recovery = extractPublicationRecovery(backend);
    if (recovery == null) {
      response.put('code', 'MISSING_PUBLICATION_RECOVERY');
      response.put('message', 'Backend response did not include publicationRecovery.');
      return response;
    }
    String identityError = validateRecoveryIdentityAgreement(recovery, correlation);
    if (identityError != null) {
      response.put('code', 'RECOVERY_IDENTITY_MISMATCH');
      response.put('message', identityError);
      return response;
    }
    OutcomeMap mapped = mapRecoveryToIntentState(recovery, correlation);
    if (mapped == null || mapped.targetState == null) {
      response.put('success', true);
      response.put('code', 'NO_STATE_CHANGE');
      response.put('message', mapped != null ? mapped.note : 'Outcome does not advance intent.');
      return response;
    }
    return PublicationIntentPersistenceService.applyAuthoritativeIntentState(
      correlation,
      mapped.fields,
      mapped.targetState
    );
  }

  @AuraEnabled
  public static Map<String, Object> verifyLwcPublicationIntentRecovery(
    String correlationJson,
    String recoveryVerificationJson
  ) {
    Map<String, Object> correlation = parseObject(correlationJson);
    if (correlation == null) {
      return PublicationIntentPersistenceService.baseFailureResponse(
        'correlationJson is invalid.'
      );
    }
    Id comparisonId = idValue(correlation.get('comparisonId'));
    Id deploymentPlanId = idValue(correlation.get('deploymentPlanId'));
    String sessionId = stringValue(correlation.get('mergeSessionId'));
    if (comparisonId == null || deploymentPlanId == null || String.isBlank(sessionId)) {
      Map<String, Object> bad = PublicationIntentPersistenceService.baseFailureResponse(
        'Correlation scope is incomplete.'
      );
      bad.put('code', 'INVALID_REQUEST');
      return bad;
    }
    String raw = LwcMergeController.readLwcMergeSessionForRecovery(
      comparisonId,
      deploymentPlanId,
      sessionId,
      recoveryVerificationJson
    );
    return applyTrustedBackendMutationOutcome(correlationJson, raw);
  }

  @AuraEnabled
  public static Map<String, Object> verifyApexPublicationIntentRecovery(
    String correlationJson,
    String recoveryVerificationJson
  ) {
    Map<String, Object> correlation = parseObject(correlationJson);
    if (correlation == null) {
      return PublicationIntentPersistenceService.baseFailureResponse(
        'correlationJson is invalid.'
      );
    }
    Id comparisonId = idValue(correlation.get('comparisonId'));
    Id deploymentPlanId = idValue(correlation.get('deploymentPlanId'));
    String sessionId = stringValue(correlation.get('mergeSessionId'));
    if (comparisonId == null || deploymentPlanId == null || String.isBlank(sessionId)) {
      Map<String, Object> bad = PublicationIntentPersistenceService.baseFailureResponse(
        'Correlation scope is incomplete.'
      );
      bad.put('code', 'INVALID_REQUEST');
      return bad;
    }
    String raw = ApexMergeController.readApexMergeSessionForRecovery(
      comparisonId,
      deploymentPlanId,
      sessionId,
      recoveryVerificationJson
    );
    Map<String, Object> backend = parseObject(raw);
    if (backend == null) {
      Map<String, Object> fail = PublicationIntentPersistenceService.baseFailureResponse(
        'Recovery read response was invalid.'
      );
      fail.put('code', 'INVALID_BACKEND_RESPONSE');
      return fail;
    }
    Map<String, Object> recovery = extractApexPublicationRecovery(backend, correlation);
    if (recovery == null) {
      Map<String, Object> fail = PublicationIntentPersistenceService.baseFailureResponse(
        'No matching Apex recovery operation was found.'
      );
      fail.put('code', 'RECOVERY_OPERATION_NOT_FOUND');
      return fail;
    }
    Map<String, Object> normalized = normalizeApexOperationRecovery(recovery);
    OutcomeMap mapped = mapRecoveryToIntentState(normalized, correlation);
    if (mapped == null || mapped.targetState == null) {
      Map<String, Object> ok = new Map<String, Object>{
        'success' => true,
        'code' => 'NO_STATE_CHANGE',
        'message' => 'Recovery did not produce an authoritative state change.'
      };
      return ok;
    }
    return PublicationIntentPersistenceService.applyAuthoritativeIntentState(
      correlation,
      mapped.fields,
      mapped.targetState
    );
  }

  @AuraEnabled
  public static Map<String, Object> completeLwcPublicationIntentRecovery(
    String correlationJson,
    String recoveryVerificationJson
  ) {
    Map<String, Object> correlation = parseObject(correlationJson);
    if (correlation == null) {
      return PublicationIntentPersistenceService.baseFailureResponse(
        'correlationJson is invalid.'
      );
    }
    Id comparisonId = idValue(correlation.get('comparisonId'));
    Id deploymentPlanId = idValue(correlation.get('deploymentPlanId'));
    String sessionId = stringValue(correlation.get('mergeSessionId'));
  String operationType = upperString(correlation.get('operationType'));
    if (comparisonId == null || deploymentPlanId == null || String.isBlank(sessionId)) {
      Map<String, Object> bad = PublicationIntentPersistenceService.baseFailureResponse(
        'Correlation scope is incomplete.'
      );
      bad.put('code', 'INVALID_REQUEST');
      return bad;
    }

    String raw = LwcMergeController.readLwcMergeSessionForRecovery(
      comparisonId,
      deploymentPlanId,
      sessionId,
      recoveryVerificationJson
    );
    Map<String, Object> backend = parseObject(raw);
    if (backend == null) {
      Map<String, Object> fail = PublicationIntentPersistenceService.baseFailureResponse(
        'Recovery read response was invalid.'
      );
      fail.put('code', 'INVALID_BACKEND_RESPONSE');
      return fail;
    }

    Map<String, Object> recovery = extractPublicationRecovery(backend);
  String identityError = validateRecoveryIdentityAgreement(recovery, correlation);
    if (identityError != null) {
      Map<String, Object> identityFail = PublicationIntentPersistenceService.baseFailureResponse(
        identityError
      );
      identityFail.put('code', 'RECOVERY_IDENTITY_MISMATCH');
      return identityFail;
    }
    OutcomeMap plannedOutcome = mapRecoveryToIntentState(recovery, correlation);
    Boolean manifestReconcilableOutcome =
      plannedOutcome != null &&
      plannedOutcome.targetState != null &&
      (plannedOutcome.targetState ==
        PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED ||
        plannedOutcome.targetState ==
          PublicationIntentPersistenceService.STATE_REVERT_CONFIRMED);

    if (!manifestReconcilableOutcome) {
      return applyTrustedBackendMutationOutcome(correlationJson, raw);
    }

    if (!isLwcManifestRecoveryEligible(recovery, operationType)) {
      Map<String, Object> blockedOutcome = applyTrustedBackendMutationOutcome(
        correlationJson,
        raw
      );
      blockedOutcome.put('manifestRecoveryBlocked', true);
      blockedOutcome.put('code', 'BINDING_EVIDENCE_INSUFFICIENT');
      blockedOutcome.put(
        'message',
        'Publication history is preserved but current binding eligibility is insufficient for deployment readiness.'
      );
      return blockedOutcome;
    }

    Map<String, Object> backendReads =
      DeploymentPlanController.fetchLwcManifestBackendReadsForPersist(
        comparisonId,
        deploymentPlanId,
        sessionId
      );

    Map<String, Object> outcomeResult = applyTrustedBackendMutationOutcome(
      correlationJson,
      raw
    );
    if (outcomeResult.get('success') != true) {
      return outcomeResult;
    }
    if (outcomeResult.containsKey('intentVersion')) {
      correlation.put('intentVersion', outcomeResult.get('intentVersion'));
    }
    if (outcomeResult.containsKey('backendOperationId')) {
      correlation.put(
        'backendOperationId',
        outcomeResult.get('backendOperationId')
      );
    }

    String intentState = stringValue(outcomeResult.get('intentState'));
    if (
      intentState != PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED &&
      intentState != PublicationIntentPersistenceService.STATE_REVERT_CONFIRMED
    ) {
      outcomeResult.put(
        'message',
        outcomeResult.containsKey('message')
          ? outcomeResult.get('message')
          : 'Verification did not reach a manifest-reconcilable outcome.'
      );
      return outcomeResult;
    }

    Map<String, Object> manifestResult;
    if (backendReads.get('success') != true) {
      manifestResult = backendReads;
    } else {
      manifestResult = DeploymentPlanController.persistLwcMergeManifestFromBackendReads(
        comparisonId,
        deploymentPlanId,
        sessionId,
        (String) backendReads.get('manifestReadJson'),
        (String) backendReads.get('sessionReadJson')
      );
    }
    if (manifestResult.get('success') != true) {
      Map<String, Object> pending = PublicationIntentPersistenceService.applyAuthoritativeIntentState(
        correlation,
        new Map<String, Object>{
          'authoritativeManifestReference' => 'LWC_Merge_Manifest_JSON__c',
          'freshVerificationStatus' => 'MANIFEST_PERSIST_FAILED'
        },
        PublicationIntentPersistenceService.STATE_SF_MANIFEST_PENDING
      );
      pending.put('manifestPersistError', manifestResult.get('message'));
      if (manifestResult.containsKey('code')) {
        pending.put('manifestPersistCode', manifestResult.get('code'));
      }
      return pending;
    }

    String refreshedCorrelationJson = JSON.serialize(correlation);
    if (operationType == PublicationIntentPersistenceService.OPERATION_REVERT) {
      return reconcileLwcRevertIntent(refreshedCorrelationJson);
    }
    return reconcileLwcPublicationIntent(refreshedCorrelationJson);
  }

  @AuraEnabled
  public static Map<String, Object> completeApexPublicationIntentRecovery(
    String correlationJson,
    String recoveryVerificationJson
  ) {
    Map<String, Object> verifyResult = verifyApexPublicationIntentRecovery(
      correlationJson,
      recoveryVerificationJson
    );
    if (verifyResult.get('success') != true) {
      return verifyResult;
    }
    Map<String, Object> correlation = parseObject(correlationJson);
    if (verifyResult.containsKey('intentVersion')) {
      correlation.put('intentVersion', verifyResult.get('intentVersion'));
    }
    if (verifyResult.containsKey('backendOperationId')) {
      correlation.put(
        'backendOperationId',
        verifyResult.get('backendOperationId')
      );
    }
    String refreshedCorrelationJson = JSON.serialize(correlation);
    String operationType = upperString(correlation.get('operationType'));
    String intentState = stringValue(verifyResult.get('intentState'));
    if (
      intentState ==
      PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED
    ) {
      return reconcileApexOperationIntent(refreshedCorrelationJson);
    }
    if (
      intentState == PublicationIntentPersistenceService.STATE_REVERT_CONFIRMED ||
      operationType == PublicationIntentPersistenceService.OPERATION_REVERT
    ) {
      return reconcileApexRevertIntent(refreshedCorrelationJson);
    }
    return verifyResult;
  }

  public static String enrichMutationResponseWithIntentOutcome(
    Id comparisonId,
    Id deploymentPlanId,
    String requestJson,
    String rawBackendResponse
  ) {
    if (String.isBlank(rawBackendResponse)) {
      return rawBackendResponse;
    }
    Map<String, Object> request = parseObject(requestJson);
    String salesforceIntentId = request == null
      ? null
      : stringValue(request.get('salesforceIntentId'));
    if (String.isBlank(salesforceIntentId)) {
      return rawBackendResponse;
    }

    Map<String, Object> correlationResult =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparisonId,
        deploymentPlanId,
        salesforceIntentId
      );
    if (correlationResult.get('success') != true) {
      return rawBackendResponse;
    }
    Map<String, Object> correlation = mapValue(correlationResult.get('correlation'));
    Map<String, Object> intentUpdate = applyTrustedBackendMutationOutcome(
      JSON.serialize(correlation),
      rawBackendResponse
    );

    Map<String, Object> envelope = parseObject(rawBackendResponse);
    if (envelope == null) {
      envelope = new Map<String, Object>();
    }
    envelope.put('publicationIntentUpdate', intentUpdate);
    return JSON.serialize(envelope);
  }

  @AuraEnabled
  public static Map<String, Object> reconcileLwcPublicationIntent(
    String correlationJson
  ) {
    return reconcileLwcManifestIntentInternal(
      correlationJson,
      PublicationIntentPersistenceService.OPERATION_PUBLISH,
      'MANIFEST_PERSISTED',
      null
    );
  }

  @AuraEnabled
  public static Map<String, Object> reconcileLwcRevertIntent(String correlationJson) {
    return reconcileLwcManifestIntentInternal(
      correlationJson,
      PublicationIntentPersistenceService.OPERATION_REVERT,
      'REVERT_MANIFEST_RECONCILED',
      'LWC_SESSION_REVERT'
    );
  }

  @TestVisible
  private static Map<String, Object> reconcileLwcManifestIntentInternal(
    String correlationJson,
    String operationType,
    String freshVerificationStatus,
    String operationScope
  ) {
    Map<String, Object> correlation = parseObject(correlationJson);
    if (correlation == null) {
      Map<String, Object> invalid = PublicationIntentPersistenceService.baseFailureResponse(
        'correlationJson is invalid.'
      );
      invalid.put('code', 'INVALID_REQUEST');
      return invalid;
    }
    Map<String, Object> refreshed = refreshAuthoritativeLwcCorrelation(correlation);
    if (refreshed.get('success') != true) {
      return refreshed;
    }
    correlation = mapValue(refreshed.get('correlation'));

    Id comparisonId = idValue(correlation.get('comparisonId'));
    Id deploymentPlanId = idValue(correlation.get('deploymentPlanId'));
    String intentId = stringValue(correlation.get('intentId'));
    String sessionId = stringValue(correlation.get('mergeSessionId'));

    Map<String, Object> eligibility =
      PublicationIntentPersistenceService.evaluateLwcIntentReconciliationEligibility(
        comparisonId,
        deploymentPlanId,
        intentId,
        sessionId,
        operationType
      );
    if (eligibility.get('success') == true && eligibility.get('idempotent') == true) {
      return eligibility;
    }
    if (eligibility.get('success') != true) {
      return eligibility;
    }

    Map<String, Object> fields = new Map<String, Object>{
      'authoritativeManifestReference' => 'LWC_Merge_Manifest_JSON__c',
      'freshVerificationStatus' => freshVerificationStatus
    };
    if (String.isNotBlank(operationScope)) {
      fields.put('operationScope', operationScope);
    }
    Map<String, Object> applied =
      PublicationIntentPersistenceService.applyAuthoritativeIntentState(
        correlation,
        fields,
        PublicationIntentPersistenceService.STATE_FULLY_RECONCILED
      );
    if (
      applied.get('success') != true &&
      applied.get('code') == 'STALE_INTENT_VERSION'
    ) {
      Map<String, Object> retryRefresh = refreshAuthoritativeLwcCorrelation(
        correlation
      );
      if (retryRefresh.get('success') == true) {
        return PublicationIntentPersistenceService.applyAuthoritativeIntentState(
          mapValue(retryRefresh.get('correlation')),
          fields,
          PublicationIntentPersistenceService.STATE_FULLY_RECONCILED
        );
      }
    }
    return applied;
  }

  @TestVisible
  private static Map<String, Object> refreshAuthoritativeLwcCorrelation(
    Map<String, Object> correlation
  ) {
    Map<String, Object> fail = PublicationIntentPersistenceService.baseFailureResponse(
      'Unable to refresh publication intent correlation.'
    );
    if (correlation == null) {
      fail.put('code', 'INVALID_REQUEST');
      return fail;
    }
    Id comparisonId = idValue(correlation.get('comparisonId'));
    Id deploymentPlanId = idValue(correlation.get('deploymentPlanId'));
    String intentId = stringValue(correlation.get('intentId'));
    String clientSessionId = stringValue(correlation.get('mergeSessionId'));
    if (
      comparisonId == null ||
      deploymentPlanId == null ||
      String.isBlank(intentId)
    ) {
      fail.put('code', 'INVALID_REQUEST');
      return fail;
    }
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparisonId,
        deploymentPlanId,
        intentId
      );
    if (built.get('success') != true) {
      return built;
    }
    Map<String, Object> authoritative = mapValue(built.get('correlation'));
    if (
      String.isNotBlank(clientSessionId) &&
      clientSessionId != stringValue(authoritative.get('mergeSessionId'))
    ) {
      Map<String, Object> mismatch = PublicationIntentPersistenceService.baseFailureResponse(
        'Publication intent session identity does not match durable correlation.'
      );
      mismatch.put('code', 'IDENTITY_MISMATCH');
      PublicationIntentPersistenceService.enrichAuthoritativeFailureMessage(
        mismatch
      );
      return mismatch;
    }
    built.put('correlation', authoritative);
    return built;
  }

  @AuraEnabled
  public static Map<String, Object> reconcileApexOperationIntent(
    String correlationJson
  ) {
    Map<String, Object> correlation = parseObject(correlationJson);
    if (correlation == null) {
      return PublicationIntentPersistenceService.baseFailureResponse(
        'correlationJson is invalid.'
      );
    }
    Map<String, Object> fields = new Map<String, Object>{
      'outcomeClassification' => 'APEX_OPERATION_RECONCILED'
    };
    fields.put('operationScope', 'APEX_CLASS_PUBLICATION');
    return PublicationIntentPersistenceService.applyAuthoritativeIntentState(
      correlation,
      fields,
      PublicationIntentPersistenceService.STATE_FULLY_RECONCILED
    );
  }

  @AuraEnabled
  public static Map<String, Object> reconcileApexRevertIntent(
    String correlationJson
  ) {
    Map<String, Object> correlation = parseObject(correlationJson);
    if (correlation == null) {
      return PublicationIntentPersistenceService.baseFailureResponse(
        'correlationJson is invalid.'
      );
    }
    Map<String, Object> fields = new Map<String, Object>{
      'outcomeClassification' => 'APEX_SESSION_REVERT_RECONCILED',
      'operationScope' => 'APEX_SESSION_REVERT'
    };
    return PublicationIntentPersistenceService.applyAuthoritativeIntentState(
      correlation,
      fields,
      PublicationIntentPersistenceService.STATE_FULLY_RECONCILED
    );
  }

  public static Boolean isClientForbiddenTargetState(String state) {
    return state != null && CLIENT_FORBIDDEN_TARGET_STATES.contains(state);
  }

  public class OutcomeMap {
    public String targetState;
    public Map<String, Object> fields = new Map<String, Object>();
    public String note;
  }

  @TestVisible
  public static OutcomeMap mapRecoveryToIntentState(
    Map<String, Object> recovery,
    Map<String, Object> correlation
  ) {
    OutcomeMap result = new OutcomeMap();
    Map<String, Object> outcome = mapValue(recovery.get('outcome'));
    String classification = upperString(outcome.get('classification'));
    if (String.isBlank(classification) || classification == 'NOT_ATTEMPTED') {
      result.note = 'NOT_ATTEMPTED does not prove Git state; intent remains unresolved.';
      return result;
    }

    String backendOperationId = stringValue(recovery.get('backendOperationId'));
    if (String.isBlank(backendOperationId)) {
      backendOperationId = stringValue(outcome.get('backendOperationId'));
    }
    Integer operationAttempt = integerValue(recovery.get('operationAttempt'));
    if (operationAttempt == null) {
      operationAttempt = integerValue(outcome.get('operationAttempt'));
    }

    result.fields.put('backendOperationId', backendOperationId);
    result.fields.put('operationAttempt', operationAttempt);
    result.fields.put('outcomeClassification', classification);
    result.fields.put('verificationScope', stringValue(recovery.get('verificationScope')));
    result.fields.put(
      'freshVerificationStatus',
      recovery.get('freshRemoteVerification') == true
        ? 'FRESH_REMOTE'
        : 'CACHED_OR_HISTORICAL'
    );
    result.fields.put('publicationRecovery', recovery);
    copyIfPresent(result.fields, outcome, 'publicationId');
    copyIfPresent(result.fields, outcome, 'publishedCommitSha');
    copyIfPresent(result.fields, outcome, 'revertedCommitSha');
    copyIfPresent(result.fields, outcome, 'observedRemoteHeadSha');

    if (classification == 'IN_PROGRESS') {
      result.targetState = PublicationIntentPersistenceService.STATE_BACKEND_IN_PROGRESS;
      return result;
    }
    if (classification == 'UNCERTAIN') {
      result.targetState = PublicationIntentPersistenceService.STATE_OUTCOME_UNCERTAIN;
      return result;
    }
    if (classification == CLASS_CONFIRMED_NO_MUTATION) {
      result.fields.put('noChangesPublication', true);
      result.note =
        'CONFIRMED_NO_MUTATION preserves publication lifecycle; binding rules still apply.';
      result.targetState =
        PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED;
      return result;
    }
    if (classification == CLASS_FAILED_PROVEN_NO_MUTATION) {
      if (!explicitNoRemoteMutationProven(recovery, classification)) {
        result.note =
          'Terminal no-mutation proof requires explicit backend classification.';
        return result;
      }
      if (!recoveryIdentityMatches(correlation, recovery, outcome)) {
        result.note = 'Recovery operation does not match durable intent identity.';
        return result;
      }
      if (recovery.get('delayedDispatchFencingGuaranteed') == true) {
        result.fields.put('delayedDispatchFencingGuaranteed', true);
      } else {
        result.fields.put('delayedDispatchFencingGuaranteed', false);
      }
      result.targetState = PublicationIntentPersistenceService.STATE_NO_MUTATION_PROVEN;
      return result;
    }
    if (classification == 'CONFIRMED_PUBLICATION') {
      result.targetState = PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED;
      return result;
    }
    if (classification == 'CONFIRMED_REVERT') {
      result.targetState = PublicationIntentPersistenceService.STATE_REVERT_CONFIRMED;
      return result;
    }
    result.note = 'Unhandled classification: ' + classification;
    return result;
  }

  @TestVisible
  private static Boolean isLwcManifestRecoveryEligible(
    Map<String, Object> recovery,
    String operationType
  ) {
    if (recovery == null) {
      return false;
    }
    if (
      recovery.get('bindablePublicationEvidence') == true &&
      recovery.get('freshRemoteVerification') == true
    ) {
      return true;
    }
    String bindingEligibility = stringValue(recovery.get('bindingEligibility'));
    if (
      operationType == PublicationIntentPersistenceService.OPERATION_REVERT &&
      'REVERT_HISTORICAL_EVIDENCE'.equalsIgnoreCase(bindingEligibility)
    ) {
      return true;
    }
    Map<String, Object> outcome = mapValue(recovery.get('outcome'));
    String classification = upperString(outcome.get('classification'));
    if (
      classification == 'CONFIRMED_REVERT' &&
      operationType == PublicationIntentPersistenceService.OPERATION_REVERT
    ) {
      return true;
    }
    if (
      classification == 'CONFIRMED_PUBLICATION' &&
      recovery.get('freshRemoteVerification') == true
    ) {
      return true;
    }
    return false;
  }

  /**
   * Authoritative read assessment for pending Apex revert safety markers.
   * Does not mutate Salesforce state.
   */
  @AuraEnabled
  public static Map<String, Object> assessRevertMarkerFromAuthoritativeSessionRead(
    String backendReadResponseJson
  ) {
    Map<String, Object> response = new Map<String, Object>{
      'confirmedRevert' => false,
      'provenNoRevertMutation' => false
    };
    Map<String, Object> backend = parseObject(backendReadResponseJson);
    if (backend == null) {
      return response;
    }
    String sessionStatus = upperString(backend.get('status'));
    if ('REVERTED'.equals(sessionStatus)) {
      response.put('confirmedRevert', true);
      return response;
    }
    Map<String, Object> revert = mapValue(backend.get('revert'));
    if ('REVERTED'.equals(upperString(revert.get('revertState')))) {
      response.put('confirmedRevert', true);
      return response;
    }
    Map<String, Object> recovery = extractPublicationRecovery(backend);
    if (recovery == null) {
      return response;
    }
    Map<String, Object> outcome = mapValue(recovery.get('outcome'));
    String classification = upperString(outcome.get('classification'));
    if ('CONFIRMED_REVERT'.equals(classification)) {
      response.put('confirmedRevert', true);
      return response;
    }
    if (
      CLASS_FAILED_PROVEN_NO_MUTATION.equals(classification) &&
      explicitNoRemoteMutationProven(recovery, classification)
    ) {
      response.put('provenNoRevertMutation', true);
    }
    return response;
  }

  @TestVisible
  private static Map<String, Object> extractPublicationRecovery(
    Map<String, Object> backend
  ) {
    if (backend == null) {
      return null;
    }
    Object raw = backend.get('publicationRecovery');
    if (raw instanceof Map<String, Object>) {
      return (Map<String, Object>) raw;
    }
    return null;
  }

  @TestVisible
  private static Map<String, Object> extractApexPublicationRecovery(
    Map<String, Object> backend,
    Map<String, Object> correlation
  ) {
    Object raw = backend.get('publicationRecovery');
    if (!(raw instanceof Map<String, Object>)) {
      return null;
    }
    Map<String, Object> recoveryRoot = (Map<String, Object>) raw;
    Object ops = recoveryRoot.get('operations');
    if (!(ops instanceof List<Object>)) {
      return null;
    }
    String intentId = stringValue(correlation.get('intentId'));
    String backendOperationId = stringValue(correlation.get('backendOperationId'));
    Integer operationAttempt = integerValue(correlation.get('operationAttempt'));

    Map<String, Object> byIntent = null;
    Map<String, Object> byOperation = null;

    for (Object item : (List<Object>) ops) {
      if (!(item instanceof Map<String, Object>)) {
        continue;
      }
      Map<String, Object> op = (Map<String, Object>) item;
      if (
        String.isNotBlank(intentId) &&
        intentId == stringValue(op.get('salesforceIntentId'))
      ) {
        byIntent = op;
      }
      if (
        String.isNotBlank(backendOperationId) &&
        backendOperationId == stringValue(op.get('backendOperationId'))
      ) {
        if (
          operationAttempt != null &&
          integerValue(op.get('operationAttempt')) != operationAttempt
        ) {
          continue;
        }
        byOperation = op;
      }
    }
    if (byIntent != null && byOperation != null) {
      if (
        stringValue(byIntent.get('backendOperationId')) !=
        stringValue(byOperation.get('backendOperationId'))
      ) {
        return null;
      }
      return byIntent;
    }
    return byIntent != null ? byIntent : byOperation;
  }

  @TestVisible
  private static Map<String, Object> normalizeApexOperationRecovery(
    Map<String, Object> op
  ) {
    Map<String, Object> normalized = new Map<String, Object>(op);
    if (normalized.get('outcome') == null) {
      String classification = stringValue(op.get('outcomeClassification'));
      normalized.put(
        'outcome',
        new Map<String, Object>{ 'classification' => classification }
      );
    }
    return normalized;
  }

  @TestVisible
  private static Boolean explicitNoRemoteMutationProven(
    Map<String, Object> recovery,
    String classification
  ) {
    if (recovery == null) {
      return false;
    }
    if (recovery.get('explicitNoRemoteMutationProven') == true) {
      return true;
    }
    return classification == CLASS_FAILED_PROVEN_NO_MUTATION;
  }

  @TestVisible
  private static Boolean recoveryIdentityMatches(
    Map<String, Object> correlation,
    Map<String, Object> recovery,
    Map<String, Object> outcome
  ) {
    String correlationIntentId = stringValue(correlation.get('intentId'));
    String recoveryIntentId = stringValue(recovery.get('salesforceIntentId'));
    if (stringValue(outcome.get('salesforceIntentId')) != null) {
      recoveryIntentId = stringValue(outcome.get('salesforceIntentId'));
    }
    if (
      String.isNotBlank(correlationIntentId) &&
      String.isNotBlank(recoveryIntentId) &&
      correlationIntentId != recoveryIntentId
    ) {
      return false;
    }
    String correlationOp = stringValue(correlation.get('backendOperationId'));
    String recoveryOp = stringValue(recovery.get('backendOperationId'));
    if (String.isBlank(recoveryOp)) {
      recoveryOp = stringValue(outcome.get('backendOperationId'));
    }
    if (
      String.isNotBlank(correlationOp) &&
      String.isNotBlank(recoveryOp) &&
      correlationOp != recoveryOp
    ) {
      return false;
    }
    return true;
  }

  @TestVisible
  private static String validateRecoveryIdentityAgreement(
    Map<String, Object> recovery,
    Map<String, Object> correlation
  ) {
    if (recovery == null || correlation == null) {
      return null;
    }
    Map<String, Object> outcome = mapValue(recovery.get('outcome'));
    if (!recoveryIdentityMatches(correlation, recovery, outcome)) {
      return 'Recovery identity does not match durable intent correlation.';
    }
    return null;
  }

  private static Map<String, Object> parseObject(String jsonPayload) {
    if (String.isBlank(jsonPayload)) {
      return null;
    }
    try {
      Object parsed = System.JSON.deserializeUntyped(jsonPayload);
      if (parsed instanceof Map<String, Object>) {
        return (Map<String, Object>) parsed;
      }
    } catch (Exception e) {
      return null;
    }
    return null;
  }

  private static Map<String, Object> mapValue(Object value) {
    if (value instanceof Map<String, Object>) {
      return (Map<String, Object>) value;
    }
    return new Map<String, Object>();
  }

  private static void copyIfPresent(
    Map<String, Object> target,
    Map<String, Object> source,
    String key
  ) {
    if (source != null && source.containsKey(key) && source.get(key) != null) {
      target.put(key, source.get(key));
    }
  }

  private static String stringValue(Object value) {
    return value == null ? null : String.valueOf(value).trim();
  }

  private static String upperString(Object value) {
    String s = stringValue(value);
    return s == null ? null : s.toUpperCase();
  }

  private static Integer integerValue(Object value) {
    if (value == null) {
      return null;
    }
    if (value instanceof Integer) {
      return (Integer) value;
    }
    try {
      return Integer.valueOf(String.valueOf(value));
    } catch (Exception e) {
      return null;
    }
  }

  private static Id idValue(Object value) {
    if (value == null) {
      return null;
    }
    try {
      return (Id) String.valueOf(value);
    } catch (Exception e) {
      return null;
    }
  }
}