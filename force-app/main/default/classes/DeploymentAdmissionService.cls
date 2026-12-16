/**
 * B5-C5-C — Deployment admission with committed reservation before backend dispatch.
 * Each prepare* method runs in its own transaction (separate Aura request).
 */
public with sharing class DeploymentAdmissionService {
  private static final String CHANNEL_VALIDATION = 'DEPLOYMENT_VALIDATION';
  private static final String CHANNEL_DEPLOY = 'DEPLOYMENT_EXECUTE';
  private static final String CHANNEL_SOURCE_VALIDATION = 'SOURCE_VALIDATION';

  @AuraEnabled
  public static Map<String, Object> prepareDeploymentAdmission(
    Id comparisonId,
    Id deploymentPlanId,
    String operationChannel
  ) {
    return PublicationIntentPersistenceService.createDeploymentAdmissionReservation(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparisonId,
          'deploymentPlanId' => deploymentPlanId,
          'operationChannel' => operationChannel,
          'ownerClientId' => UserInfo.getUserId()
        }
      )
    );
  }

  @AuraEnabled
  public static String dispatchValidationWithCommittedAdmission(
    Id comparisonId,
    Id deploymentPlanId,
    String reservationId,
    Integer reservationVersion,
    String refreshToken,
    String instanceUrl,
    String orgId,
    String deploymentPackage
  ) {
    Map<String, Object> admission =
      PublicationIntentPersistenceService.assertCommittedAdmissionReservation(
        comparisonId,
        deploymentPlanId,
        reservationId,
        reservationVersion,
        CHANNEL_VALIDATION
      );
    if (admission.get('success') != true) {
      return JSON.serialize(admission);
    }

    String raw;
    try {
      raw = DeploymentValidationController.startValidation(
        refreshToken,
        instanceUrl,
        orgId,
        deploymentPackage
      );
    } catch (Exception e) {
      return serializeUncertainDispatchFailure(
        reservationId,
        reservationVersion,
        'VALIDATION_CALLOUT_UNCERTAIN',
        e.getMessage()
      );
    }

    Map<String, Object> parsed = parseObject(raw);
    Boolean dispatchAccepted = isAsyncValidationStartAccepted(parsed);
    if (!dispatchAccepted) {
      releaseReservationOnProvenDispatchFailure(
        comparisonId,
        deploymentPlanId,
        reservationId,
        reservationVersion,
        'VALIDATION_START_REJECTED'
      );
    } else {
      String validationId = stringValue(parsed.get('validationId'));
      if (String.isNotBlank(validationId)) {
        PublicationIntentPersistenceService.attachBackendOperationToReservation(
          comparisonId,
          deploymentPlanId,
          reservationId,
          reservationVersion,
          validationId
        );
        reservationVersion = reservationVersion + 1;
      }
    }

    Map<String, Object> envelope = parsed != null
      ? parsed
      : new Map<String, Object>{ 'success' => false, 'raw' => raw };
    envelope.put(
      'admissionReservation',
      buildClientReservationView(
        reservationId,
        reservationVersion,
        dispatchAccepted
      )
    );
    return JSON.serialize(envelope);
  }

  @AuraEnabled
  public static String dispatchDeployWithCommittedAdmission(
    Id comparisonId,
    Id deploymentPlanId,
    String reservationId,
    Integer reservationVersion,
    String refreshToken,
    String instanceUrl,
    String orgId,
    String deploymentPackage
  ) {
    Map<String, Object> admission =
      PublicationIntentPersistenceService.assertCommittedAdmissionReservation(
        comparisonId,
        deploymentPlanId,
        reservationId,
        reservationVersion,
        CHANNEL_DEPLOY
      );
    if (admission.get('success') != true) {
      return JSON.serialize(admission);
    }

    String raw;
    try {
      raw = DeploymentValidationController.startValidation(
        refreshToken,
        instanceUrl,
        orgId,
        deploymentPackage
      );
    } catch (Exception e) {
      return serializeUncertainDispatchFailure(
        reservationId,
        reservationVersion,
        'DEPLOY_CALLOUT_UNCERTAIN',
        e.getMessage()
      );
    }

    Map<String, Object> parsed = parseObject(raw);
    Boolean dispatchAccepted = isAsyncValidationStartAccepted(parsed);
    if (!dispatchAccepted) {
      releaseReservationOnProvenDispatchFailure(
        comparisonId,
        deploymentPlanId,
        reservationId,
        reservationVersion,
        'DEPLOY_START_REJECTED'
      );
    } else {
      String validationId = stringValue(parsed.get('validationId'));
      if (String.isNotBlank(validationId)) {
        PublicationIntentPersistenceService.attachBackendOperationToReservation(
          comparisonId,
          deploymentPlanId,
          reservationId,
          reservationVersion,
          validationId
        );
        reservationVersion = reservationVersion + 1;
      }
    }

    Map<String, Object> envelope = parsed != null
      ? parsed
      : new Map<String, Object>{ 'success' => false };
    envelope.put(
      'admissionReservation',
      buildClientReservationView(
        reservationId,
        reservationVersion,
        dispatchAccepted
      )
    );
    return JSON.serialize(envelope);
  }

  @AuraEnabled
  public static String dispatchSourceValidationWithCommittedAdmission(
    Id comparisonId,
    Id deploymentPlanId,
    String reservationId,
    Integer reservationVersion,
    String refreshToken,
    String instanceUrl,
    String orgId,
    String deploymentPackage
  ) {
    Map<String, Object> admission =
      PublicationIntentPersistenceService.assertCommittedAdmissionReservation(
        comparisonId,
        deploymentPlanId,
        reservationId,
        reservationVersion,
        CHANNEL_SOURCE_VALIDATION
      );
    if (admission.get('success') != true) {
      return JSON.serialize(admission);
    }

    String raw;
    try {
      raw = SourceValidationController.validateDeployment(
        refreshToken,
        instanceUrl,
        orgId,
        deploymentPackage
      );
    } catch (Exception e) {
      return serializeUncertainDispatchFailure(
        reservationId,
        reservationVersion,
        'SOURCE_VALIDATION_CALLOUT_UNCERTAIN',
        e.getMessage()
      );
    }

    Map<String, Object> parsed = parseObject(raw);
    Boolean dispatchAccepted = isSourceValidationDispatchAccepted(parsed);
    if (!dispatchAccepted) {
      releaseReservationOnProvenDispatchFailure(
        comparisonId,
        deploymentPlanId,
        reservationId,
        reservationVersion,
        'SOURCE_VALIDATION_REJECTED'
      );
    }

    Map<String, Object> envelope = parsed != null
      ? parsed
      : new Map<String, Object>{ 'success' => false, 'raw' => raw };
    envelope.put(
      'admissionReservation',
      buildClientReservationView(
        reservationId,
        reservationVersion,
        dispatchAccepted
      )
    );
    return JSON.serialize(envelope);
  }

  @AuraEnabled
  public static String dispatchBoundDeployWithCommittedAdmission(
    Id comparisonId,
    Id deploymentPlanId,
    String reservationId,
    Integer reservationVersion,
    String boundValidationId,
    String refreshToken,
    String instanceUrl,
    String orgId
  ) {
    Map<String, Object> admission =
      PublicationIntentPersistenceService.assertCommittedAdmissionReservation(
        comparisonId,
        deploymentPlanId,
        reservationId,
        reservationVersion,
        CHANNEL_DEPLOY
      );
    if (admission.get('success') != true) {
      return JSON.serialize(admission);
    }

    String raw = DeploymentValidationController.deployBoundValidation(
      boundValidationId,
      refreshToken,
      instanceUrl,
      orgId
    );
    Map<String, Object> parsed = parseObject(raw);
    Boolean dispatchAccepted = isBoundDeployDispatchAccepted(parsed);
    if (!dispatchAccepted) {
      releaseReservationOnProvenDispatchFailure(
        comparisonId,
        deploymentPlanId,
        reservationId,
        reservationVersion,
        'BOUND_DEPLOY_REJECTED'
      );
    } else {
      String asyncId = extractAsyncOperationId(parsed);
      if (String.isNotBlank(asyncId)) {
        PublicationIntentPersistenceService.attachBackendOperationToReservation(
          comparisonId,
          deploymentPlanId,
          reservationId,
          reservationVersion,
          asyncId
        );
        reservationVersion = reservationVersion + 1;
      }
    }

    Map<String, Object> envelope = parsed != null
      ? parsed
      : new Map<String, Object>{ 'success' => false };
    envelope.put(
      'admissionReservation',
      buildClientReservationView(
        reservationId,
        reservationVersion,
        dispatchAccepted
      )
    );
    return JSON.serialize(envelope);
  }

  /**
   * Legacy combined entry — cannot commit reservation before callout in one transaction.
   * Returns guidance to use prepare + dispatch in separate requests.
   */
  @AuraEnabled
  public static String startValidationWithPublicationAdmission(
    Id comparisonId,
    Id deploymentPlanId,
    String refreshToken,
    String instanceUrl,
    String orgId,
    String deploymentPackage
  ) {
    return JSON.serialize(
      new Map<String, Object>{
        'success' => false,
        'code' => 'REQUIRES_COMMITTED_ADMISSION_SEQUENCE',
        'message' => 'Call prepareDeploymentAdmission then dispatchValidationWithCommittedAdmission in separate requests.'
      }
    );
  }

  @AuraEnabled
  public static String startDeployWithPublicationAdmission(
    Id comparisonId,
    Id deploymentPlanId,
    String refreshToken,
    String instanceUrl,
    String orgId,
    String deploymentPackage
  ) {
    return JSON.serialize(
      new Map<String, Object>{
        'success' => false,
        'code' => 'REQUIRES_COMMITTED_ADMISSION_SEQUENCE'
      }
    );
  }

  @AuraEnabled
  public static String validateSourceWithPublicationAdmission(
    Id comparisonId,
    Id deploymentPlanId,
    String refreshToken,
    String instanceUrl,
    String orgId,
    String deploymentPackage
  ) {
    return JSON.serialize(
      new Map<String, Object>{
        'success' => false,
        'code' => 'REQUIRES_COMMITTED_ADMISSION_SEQUENCE'
      }
    );
  }

  @AuraEnabled
  public static String deployBoundWithPublicationAdmission(
    Id comparisonId,
    Id deploymentPlanId,
    String boundValidationId,
    String refreshToken,
    String instanceUrl,
    String orgId
  ) {
    return JSON.serialize(
      new Map<String, Object>{
        'success' => false,
        'code' => 'REQUIRES_COMMITTED_ADMISSION_SEQUENCE'
      }
    );
  }

  @AuraEnabled
  public static Map<String, Object> releaseAdmissionAfterAuthoritativeAsyncStatus(
    Id comparisonId,
    Id deploymentPlanId,
    String reservationId,
    Integer reservationVersion,
    String validationId
  ) {
    if (
      comparisonId == null ||
      deploymentPlanId == null ||
      String.isBlank(reservationId) ||
      reservationVersion == null ||
      String.isBlank(validationId)
    ) {
      return PublicationIntentPersistenceService.baseFailureResponse(
        'comparisonId, deploymentPlanId, reservationId, reservationVersion and validationId are required.'
      );
    }

    String raw = DeploymentValidationController.getValidationStatus(
      validationId.trim()
    );
    Map<String, Object> parsed = parseObject(raw);
    if (parsed == null) {
      Map<String, Object> fail = PublicationIntentPersistenceService.baseFailureResponse(
        'Unable to read authoritative validation status.'
      );
      fail.put('code', 'INVALID_BACKEND_RESPONSE');
      return fail;
    }

    String responseValidationId = stringValue(parsed.get('validationId'));
    if (
      String.isNotBlank(responseValidationId) &&
      responseValidationId != validationId.trim()
    ) {
      Map<String, Object> fail = PublicationIntentPersistenceService.baseFailureResponse(
        'Validation status response does not match the requested operation id.'
      );
      fail.put('code', 'ASYNC_OPERATION_MISMATCH');
      return fail;
    }

    String status = upperString(parsed.get('status'));
    Set<String> terminal = new Set<String>{
      'COMPLETED',
      'FAILED',
      'CANCELLED',
      'SUCCEEDED',
      'ERROR'
    };
    if (String.isBlank(status) || !terminal.contains(status)) {
      Map<String, Object> noop = new Map<String, Object>{
        'success' => true,
        'code' => 'NOT_TERMINAL',
        'message' => 'Reservation retained until terminal async evidence is observed.'
      };
      return noop;
    }

    Map<String, Object> assertActive =
      PublicationIntentPersistenceService.assertCommittedAdmissionReservation(
        comparisonId,
        deploymentPlanId,
        reservationId,
        reservationVersion,
        null
      );
    if (assertActive.get('success') != true) {
      return assertActive;
    }

    return PublicationIntentPersistenceService.releaseDeploymentAdmissionReservation(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparisonId,
          'deploymentPlanId' => deploymentPlanId,
          'reservationId' => reservationId,
          'reservationVersion' => reservationVersion,
          'terminalStatus' => status,
          'authoritativeValidationId' => validationId.trim()
        }
      )
    );
  }

  @AuraEnabled
  public static Map<String, Object> releaseAdmissionOnTerminalAsyncOutcome(
    Id comparisonId,
    Id deploymentPlanId,
    String reservationId,
    Integer reservationVersion,
    String terminalStatus
  ) {
    Map<String, Object> fail = PublicationIntentPersistenceService.baseFailureResponse(
      'Client-supplied terminal status is not authoritative. Use releaseAdmissionAfterAuthoritativeAsyncStatus.'
    );
    fail.put('code', 'AUTHORITATIVE_STATUS_REQUIRED');
    return fail;
  }

  private static void releaseReservationOnProvenDispatchFailure(
    Id comparisonId,
    Id deploymentPlanId,
    String reservationId,
    Integer reservationVersion,
    String reasonCode
  ) {
    PublicationIntentPersistenceService.releaseDeploymentAdmissionReservation(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparisonId,
          'deploymentPlanId' => deploymentPlanId,
          'reservationId' => reservationId,
          'reservationVersion' => reservationVersion,
          'releaseReason' => reasonCode,
          'provenDispatchFailure' => true
        }
      )
    );
  }

  private static Map<String, Object> buildClientReservationView(
    String reservationId,
    Integer reservationVersion,
    Boolean dispatchAccepted
  ) {
    return new Map<String, Object>{
      'reservationId' => reservationId,
      'reservationVersion' => reservationVersion,
      'dispatchAccepted' => dispatchAccepted,
      'reservationState' => dispatchAccepted == true ? 'RESERVED' : 'RELEASED'
    };
  }

  private static Boolean isAsyncValidationStartAccepted(
    Map<String, Object> parsed
  ) {
    if (parsed == null || parsed.get('success') == false) {
      return false;
    }
    String validationId = stringValue(parsed.get('validationId'));
    if (String.isBlank(validationId)) {
      return false;
    }
    String status = stringValue(parsed.get('status'));
    return String.isBlank(status) || status.toUpperCase() == 'RUNNING';
  }

  private static Boolean isSourceValidationDispatchAccepted(
    Map<String, Object> parsed
  ) {
    if (parsed == null) {
      return false;
    }
    if (parsed.containsKey('success')) {
      return parsed.get('success') != false;
    }
    return true;
  }

  private static Boolean isBoundDeployDispatchAccepted(Map<String, Object> parsed) {
    if (parsed == null || parsed.get('success') == false) {
      return false;
    }
    Object boundDeploy = parsed.get('boundDeploy');
    if (boundDeploy instanceof Map<String, Object>) {
      Map<String, Object> bd = (Map<String, Object>) boundDeploy;
      String status = stringValue(bd.get('status'));
      return status != 'BLOCKED';
    }
    return true;
  }

  private static String extractAsyncOperationId(Map<String, Object> parsed) {
    if (parsed == null) {
      return null;
    }
    String validationId = stringValue(parsed.get('validationId'));
    if (String.isNotBlank(validationId)) {
      return validationId;
    }
    Object boundDeploy = parsed.get('boundDeploy');
    if (boundDeploy instanceof Map<String, Object>) {
      return stringValue(((Map<String, Object>) boundDeploy).get('deploymentId'));
    }
    return null;
  }

  private static String serializeUncertainDispatchFailure(
    String reservationId,
    Integer reservationVersion,
    String code,
    String errorMessage
  ) {
    return JSON.serialize(
      new Map<String, Object>{
        'success' => false,
        'code' => code,
        'error' => errorMessage,
        'dispatchUncertainty' => true,
        'admissionReservation' => buildRetainedReservationView(
          reservationId,
          reservationVersion
        )
      }
    );
  }

  private static Map<String, Object> buildRetainedReservationView(
    String reservationId,
    Integer reservationVersion
  ) {
    return new Map<String, Object>{
      'reservationId' => reservationId,
      'reservationVersion' => reservationVersion,
      'dispatchAccepted' => false,
      'reservationState' =>
        PublicationIntentPersistenceService.RESERVATION_STATE_RESERVED
    };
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

  private static String stringValue(Object value) {
    return value == null ? null : String.valueOf(value).trim();
  }

  private static String upperString(Object value) {
    String s = stringValue(value);
    return s == null ? null : s.toUpperCase();
  }
}