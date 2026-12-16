/**
 * Durable Stage 4 publication intent (B5-C3).
 * Stored in Latest_Review_JSON__c sidecar with server-side atomic merge.
 */
public with sharing class PublicationIntentPersistenceService {
    public static final String REVIEW_SIDECAR_KEY = '_stage4PublicationIntent';
    public static final String PARTICIPATION_SIDECAR_KEY =
        '_stage4MergeParticipation';

    public static final Integer CONTRACT_SCHEMA_VERSION = 1;
    public static final Integer MAX_INLINE_REVIEW_JSON_LENGTH = 131072;
    public static final Integer REVIEW_CHUNK_SIZE = 100000;
    public static final Integer MAX_INTENT_RECORDS = 64;
    public static final Integer MAX_RECONCILED_POINTER_IDS = 32;
    public static final Integer MAX_APEX_OPERATION_EVIDENCE = 32;

    public static final String MERGE_KIND_APEX = 'APEX';
    public static final String MERGE_KIND_LWC = 'LWC';
    public static final String OPERATION_PUBLISH = 'PUBLISH';
    public static final String OPERATION_REVERT = 'REVERT';

    public static final String STATE_INTENT_SAVED = 'INTENT_SAVED';
    public static final String STATE_BACKEND_IN_PROGRESS = 'BACKEND_IN_PROGRESS';
    public static final String STATE_PUBLICATION_CONFIRMED = 'PUBLICATION_CONFIRMED';
    public static final String STATE_REVERT_CONFIRMED = 'REVERT_CONFIRMED';
    public static final String STATE_NO_MUTATION_PROVEN = 'NO_MUTATION_PROVEN';
    public static final String STATE_OUTCOME_UNCERTAIN = 'OUTCOME_UNCERTAIN';
    public static final String STATE_SF_MANIFEST_PENDING = 'SF_MANIFEST_PENDING';
    public static final String STATE_FULLY_RECONCILED = 'FULLY_RECONCILED';

    public static final String RESERVATION_STATE_RESERVED = 'RESERVED';
    public static final String RESERVATION_STATE_RELEASED = 'RELEASED';

  private static final String SNAPSHOT_TYPE_REVIEW = 'REVIEW';
  private static final String SNAPSHOT_STATUS_COMPLETE = 'COMPLETE';
  private static final String REVIEW_STATUS_PARTICIPATION = 'PARTICIPATION';

  private static final Set<String> UNRESOLVED_STATES = new Set<String>{
    STATE_INTENT_SAVED,
    STATE_BACKEND_IN_PROGRESS,
    STATE_PUBLICATION_CONFIRMED,
    STATE_REVERT_CONFIRMED,
    STATE_OUTCOME_UNCERTAIN,
    STATE_SF_MANIFEST_PENDING
  };

  private static final Map<String, Set<String>> ALLOWED_TRANSITIONS =
    buildAllowedTransitions();

  private static Map<String, Set<String>> buildAllowedTransitions() {
    Map<String, Set<String>> transitionMap = new Map<String, Set<String>>();
    transitionMap.put(
      STATE_INTENT_SAVED,
      new Set<String>{
        STATE_BACKEND_IN_PROGRESS,
        STATE_NO_MUTATION_PROVEN,
        STATE_OUTCOME_UNCERTAIN
      }
    );
    transitionMap.put(
      STATE_BACKEND_IN_PROGRESS,
      new Set<String>{
        STATE_PUBLICATION_CONFIRMED,
        STATE_REVERT_CONFIRMED,
        STATE_NO_MUTATION_PROVEN,
        STATE_OUTCOME_UNCERTAIN,
        STATE_SF_MANIFEST_PENDING
      }
    );
    transitionMap.put(
      STATE_PUBLICATION_CONFIRMED,
      new Set<String>{
        STATE_SF_MANIFEST_PENDING,
        STATE_OUTCOME_UNCERTAIN,
        STATE_FULLY_RECONCILED
      }
    );
    transitionMap.put(
      STATE_REVERT_CONFIRMED,
      new Set<String>{
        STATE_SF_MANIFEST_PENDING,
        STATE_OUTCOME_UNCERTAIN,
        STATE_FULLY_RECONCILED
      }
    );
    transitionMap.put(
      STATE_SF_MANIFEST_PENDING,
      new Set<String>{
        STATE_FULLY_RECONCILED,
        STATE_OUTCOME_UNCERTAIN
      }
    );
    transitionMap.put(
      STATE_OUTCOME_UNCERTAIN,
      new Set<String>{
        STATE_BACKEND_IN_PROGRESS,
        STATE_PUBLICATION_CONFIRMED,
        STATE_REVERT_CONFIRMED,
        STATE_NO_MUTATION_PROVEN,
        STATE_SF_MANIFEST_PENDING
      }
    );
    return transitionMap;
  }

  public static Boolean isUnresolvedIntentState(String state) {
    return state != null && UNRESOLVED_STATES.contains(state);
  }

  /**
   * Merged review snapshot save preserving server-owned sidecars.
   */
  public static Map<String, Object> persistReviewSnapshotMerged(
    Id deploymentPlanId,
    String incomingReviewJson,
    String status
  ) {
    Map<String, Object> response = baseFailure(
      'Unable to save deployment review snapshot.'
    );
    if (deploymentPlanId == null) {
      response.put('message', 'Deployment Plan Id is required.');
      return response;
    }
    if (String.isBlank(incomingReviewJson)) {
      response.put('message', 'Snapshot JSON is required.');
      return response;
    }

    Savepoint sp = Database.setSavepoint();
    try {
      Deployment_Plan__c locked = lockPlanForReview(deploymentPlanId);
      String currentJson = loadReviewJsonFromLockedPlan(locked.Id);
      Map<String, Object> incoming = parseJsonObject(incomingReviewJson);
      if (incoming == null) {
        response.put('message', 'Review JSON is not valid.');
        return response;
      }
      Map<String, Object> merged = mergeIncomingReviewPreserveServerSidecars(
        currentJson,
        incoming
      );
      String mergedJson = JSON.serialize(merged);
      if (mergedJson.length() > MAX_INLINE_REVIEW_JSON_LENGTH) {
        Database.rollback(sp);
        response.put(
          'code',
          'REVIEW_SNAPSHOT_TOO_LARGE'
        );
        response.put(
          'message',
          'Review snapshot exceeds inline capacity; cannot preserve publication intent.'
        );
        return response;
      }
      String normalizedStatus = String.isBlank(status)
        ? 'COMPLETED'
        : status.trim();
      Datetime completedAt = Datetime.now();
      persistReviewJsonInline(locked.Id, mergedJson, normalizedStatus, completedAt);
      deleteReviewChunks(locked.Id, null);
      response.put('success', true);
      response.put('message', null);
      response.put('completedAt', completedAt);
      response.put('charLength', mergedJson.length());
      response.put('storageMode', 'INLINE');
      return response;
    } catch (Exception e) {
      Database.rollback(sp);
      response.put('message', e.getMessage());
      return response;
    }
  }

  @AuraEnabled
  public static Map<String, Object> createPublicationIntent(
    String requestJson
  ) {
    Map<String, Object> response = baseFailure(
      'Unable to create publication intent.'
    );
    Map<String, Object> request = parseJsonObject(requestJson);
    if (request == null) {
      response.put('code', 'INVALID_REQUEST');
      response.put('message', 'requestJson is required and must be valid JSON.');
      return response;
    }

    Id comparisonId = idValue(request.get('comparisonId'));
    Id deploymentPlanId = idValue(request.get('deploymentPlanId'));
    Id destinationOrgId = idValue(request.get('destinationOrgId'));
    String mergeKind = upperString(request.get('mergeKind'));
    String operationType = upperString(request.get('operationType'));
    String mergeSessionId = stringValue(request.get('mergeSessionId'));

    ScopeValidation scope = validateScope(
      comparisonId,
      deploymentPlanId,
      destinationOrgId
    );
    if (!scope.valid) {
      response.put('code', scope.code);
      response.put('message', scope.message);
      return response;
    }

    List<String> validationErrors = validateCreateIdentity(request);
    if (!validationErrors.isEmpty()) {
      response.put('code', 'INVALID_REQUEST');
      response.put('message', validationErrors[0]);
      return response;
    }

    if (!isValidMergeKind(mergeKind)) {
      response.put('code', 'INVALID_MERGE_KIND');
      response.put('message', 'mergeKind must be APEX or LWC.');
      return response;
    }
    if (!isValidOperationType(operationType)) {
      response.put('code', 'INVALID_OPERATION_TYPE');
      response.put('message', 'operationType must be PUBLISH or REVERT.');
      return response;
    }
    if (String.isBlank(mergeSessionId)) {
      response.put('code', 'MISSING_SESSION');
      response.put('message', 'mergeSessionId is required.');
      return response;
    }

    Savepoint sp = Database.setSavepoint();
    try {
      Deployment_Plan__c locked = lockPlanForReview(deploymentPlanId);
      ScopeValidation lockedScope = validateLockedPlanScope(
        locked,
        comparisonId,
        destinationOrgId
      );
      if (!lockedScope.valid) {
        Database.rollback(sp);
        response.put('code', lockedScope.code);
        response.put('message', lockedScope.message);
        return response;
      }

      String reviewJson = loadReviewJsonFromLockedPlan(locked.Id);
      Map<String, Object> reviewRoot = ensureReviewRoot(reviewJson);
      Map<String, Object> container = ensureIntentContainer(reviewRoot);

      String requestedIntentId = stringValue(request.get('intentId'));
      if (
        String.isNotBlank(requestedIntentId) &&
        intentRecord(container, requestedIntentId) != null
      ) {
        Database.rollback(sp);
        response.put('code', 'DUPLICATE_INTENT_ID');
        response.put('message', 'intentId already exists for this plan.');
        return response;
      }

      String activeId = findPlanWideActiveUnresolvedIntentId(container);
      if (String.isNotBlank(activeId)) {
        Database.rollback(sp);
        response.put('code', 'CONFLICTING_UNRESOLVED_INTENT');
        response.put(
          'message',
          'An unresolved publication intent already exists for this deployment plan.'
        );
        response.put('conflictingIntentId', activeId);
        return response;
      }

      if (hasConflictingReservation(container, mergeKind)) {
        Database.rollback(sp);
        response.put('code', 'RESERVATION_CONFLICT');
        response.put(
          'message',
          'An active deployment admission reservation blocks publication intent creation.'
        );
        return response;
      }

      Integer nextVersion = nextIntentVersion(container);
      String intentId = String.isNotBlank(requestedIntentId)
        ? requestedIntentId.trim()
        : generateIntentId();

      Map<String, Object> record = buildIntentRecordFromCreateRequest(
        request,
        intentId,
        nextVersion,
        comparisonId,
        deploymentPlanId,
        destinationOrgId,
        mergeKind,
        operationType,
        mergeSessionId
      );

      if (countIntentRecords(container) >= MAX_INTENT_RECORDS) {
        if (!canAcceptNewIntentRecord(container)) {
          Database.rollback(sp);
          response.put('code', 'CAPACITY_EXCEEDED');
          response.put(
            'message',
            'Publication intent capacity reached; unresolved evidence cannot be evicted.'
          );
          return response;
        }
      }

      putIntentRecord(container, record);
      setPlanWideActiveUnresolved(container, intentId);
      container.put('nextIntentVersion', nextVersion + 1);
      reviewRoot.put(REVIEW_SIDECAR_KEY, container);

      String mergedJson = JSON.serialize(reviewRoot);
      capacityCheckOrThrow(mergedJson);

      persistReviewJsonInline(
        locked.Id,
        mergedJson,
        resolveReviewStatusAfterIntent(reviewRoot),
        Datetime.now()
      );
      deleteReviewChunks(locked.Id, null);

      response.put('success', true);
      response.put('code', null);
      response.put('message', null);
      response.put('intentId', intentId);
      response.put('intentVersion', nextVersion);
      response.put('intentState', STATE_INTENT_SAVED);
      response.put('salesforceIntentId', intentId);
      response.put('persistedAt', Datetime.now());
      return response;
    } catch (Exception e) {
      Database.rollback(sp);
      response.put('code', 'PERSISTENCE_FAILED');
      response.put('message', e.getMessage());
      response.put('success', false);
      return response;
    }
  }

  @AuraEnabled
  public static Map<String, Object> applyPublicationIntentProgress(
    String requestJson
  ) {
    Map<String, Object> response = baseFailure(
      'Unable to update publication intent.'
    );
    Map<String, Object> request = parseJsonObject(requestJson);
    if (request == null) {
      response.put('code', 'INVALID_REQUEST');
      response.put('message', 'requestJson is required and must be valid JSON.');
      return response;
    }

    Id comparisonId = idValue(request.get('comparisonId'));
    Id deploymentPlanId = idValue(request.get('deploymentPlanId'));
    String intentId = stringValue(request.get('intentId'));
    Integer intentVersion = integerValue(request.get('intentVersion'));
    String mergeKind = upperString(request.get('mergeKind'));
    String operationType = upperString(request.get('operationType'));
    String mergeSessionId = stringValue(request.get('mergeSessionId'));
    String targetState = upperString(request.get('intentState'));

    if (comparisonId == null || deploymentPlanId == null) {
      response.put('code', 'INVALID_REQUEST');
      response.put('message', 'comparisonId and deploymentPlanId are required.');
      return response;
    }
    if (String.isBlank(intentId) || intentVersion == null) {
      response.put('code', 'MISSING_IDENTITY');
      response.put(
        'message',
        'intentId and intentVersion are required for updates.'
      );
      return response;
    }
    if (!isValidMergeKind(mergeKind) || !isValidOperationType(operationType)) {
      response.put('code', 'INVALID_REQUEST');
      response.put('message', 'mergeKind and operationType are invalid.');
      return response;
    }
    if (String.isBlank(mergeSessionId) || String.isBlank(targetState)) {
      response.put('code', 'INVALID_REQUEST');
      response.put('message', 'mergeSessionId and intentState are required.');
      return response;
    }
    if (PublicationRecoveryService.isClientForbiddenTargetState(targetState)) {
      response.put('code', 'CLIENT_TERMINAL_FORBIDDEN');
      response.put(
        'message',
        'Terminal or authoritative outcomes must be applied through server-side recovery.'
      );
      return response;
    }

    Savepoint sp = Database.setSavepoint();
    try {
      Deployment_Plan__c locked = lockPlanForReview(deploymentPlanId);
      if (locked.Metadata_Comparison__c != comparisonId) {
        Database.rollback(sp);
        response.put('code', 'SCOPE_MISMATCH');
        response.put('message', 'comparisonId does not match deployment plan.');
        return response;
      }

      String reviewJson = loadReviewJsonFromLockedPlan(locked.Id);
      Map<String, Object> reviewRoot = ensureReviewRoot(reviewJson);
      Map<String, Object> container = ensureIntentContainer(reviewRoot);
      Map<String, Object> record = intentRecord(container, intentId);
      if (record == null) {
        Database.rollback(sp);
        response.put('code', 'INTENT_NOT_FOUND');
        response.put('message', 'Publication intent was not found.');
        return response;
      }

      if (!identityMatches(record, request)) {
        Database.rollback(sp);
        response.put('code', 'IDENTITY_MISMATCH');
        response.put('message', 'Intent identity does not match persisted record.');
        return response;
      }

      Integer currentVersion = integerValue(record.get('intentVersion'));
      if (currentVersion != intentVersion) {
        Database.rollback(sp);
        response.put('code', 'STALE_INTENT_VERSION');
        response.put('message', 'intentVersion does not match authoritative value.');
        response.put('expectedIntentVersion', currentVersion);
        return response;
      }

      String activeId = activeUnresolvedIntentId(container, mergeKind);
      if (activeId != intentId && isUnresolvedIntentState(stringValue(record.get('intentState')))) {
        Database.rollback(sp);
        response.put('code', 'NOT_ACTIVE_INTENT');
        response.put('message', 'Intent is not the active unresolved record.');
        return response;
      }

      String currentState = stringValue(record.get('intentState'));
      if (!isAllowedTransition(currentState, targetState)) {
        Database.rollback(sp);
        response.put('code', 'INVALID_STATE_TRANSITION');
        response.put(
          'message',
          'Transition from ' + currentState + ' to ' + targetState + ' is not allowed.'
        );
        return response;
      }

      if (!validateProgressPayload(request, targetState, record)) {
        Database.rollback(sp);
        response.put('code', 'INSUFFICIENT_EVIDENCE');
        response.put(
          'message',
          'Update does not satisfy evidence requirements for the target state.'
        );
        return response;
      }

      applyProgressFields(record, request, targetState);
      Integer newVersion = currentVersion + 1;
      record.put('intentVersion', newVersion);
      record.put('updatedAt', Datetime.now().formatGmt('yyyy-MM-dd\'T\'HH:mm:ss.SSS\'Z\''));
      putIntentRecord(container, record);

      if (isUnresolvedIntentState(targetState)) {
        setPlanWideActiveUnresolved(container, intentId);
      } else {
        clearPlanWideActiveUnresolved(container, intentId);
        appendReconciledPointer(container, intentId);
        preserveApexOperationEvidence(container, record);
      }

      container.put('nextIntentVersion', Math.max(nextIntentVersion(container), newVersion + 1));
      reviewRoot.put(REVIEW_SIDECAR_KEY, container);

      String mergedJson = JSON.serialize(reviewRoot);
      capacityCheckOrThrow(mergedJson);
      persistReviewJsonInline(
        locked.Id,
        mergedJson,
        resolveReviewStatusAfterIntent(reviewRoot),
        Datetime.now()
      );
      deleteReviewChunks(locked.Id, null);

      response.put('success', true);
      response.put('code', null);
      response.put('message', null);
      response.put('intentId', intentId);
      response.put('intentVersion', newVersion);
      response.put('intentState', targetState);
      return response;
    } catch (Exception e) {
      Database.rollback(sp);
      response.put('code', 'PERSISTENCE_FAILED');
      response.put('message', e.getMessage());
      response.put('success', false);
      return response;
    }
  }

  @AuraEnabled
  public static Map<String, Object> readPublicationIntentHydration(
    Id comparisonId,
    Id deploymentPlanId
  ) {
    Map<String, Object> response = new Map<String, Object>{
      'success' => false,
      'message' => 'Unable to read publication intent state.',
      'hasSidecar' => false
    };
    if (comparisonId == null || deploymentPlanId == null) {
      response.put('message', 'comparisonId and deploymentPlanId are required.');
      return response;
    }

    List<Deployment_Plan__c> plans = [
      SELECT
        Id,
        Metadata_Comparison__c,
        Destination_Org__c,
        Latest_Review_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :deploymentPlanId
      LIMIT 1
    ];
    if (plans.isEmpty() || plans[0].Metadata_Comparison__c != comparisonId) {
      response.put('code', 'SCOPE_MISMATCH');
      response.put('message', 'Deployment plan scope mismatch.');
      return response;
    }

    String reviewJson = loadReviewJsonForPlan(deploymentPlanId, plans[0].Latest_Review_JSON__c);
    Map<String, Object> summary = buildHydrationSummary(reviewJson);
    response.put('success', true);
    response.put('message', null);
    response.put('hasSidecar', summary.get('hasSidecar') == true);
    response.put('hydration', summary);
    return response;
  }

  @AuraEnabled
  public static Map<String, Object> createDeploymentAdmissionReservation(
    String requestJson
  ) {
    Map<String, Object> response = baseFailure(
      'Unable to create deployment admission reservation.'
    );
    Map<String, Object> request = parseJsonObject(requestJson);
    if (request == null) {
      response.put('code', 'INVALID_REQUEST');
      return response;
    }

    Id comparisonId = idValue(request.get('comparisonId'));
    Id deploymentPlanId = idValue(request.get('deploymentPlanId'));
    ScopeValidation scope = validateScope(comparisonId, deploymentPlanId, null);
    if (!scope.valid) {
      response.put('code', scope.code);
      response.put('message', scope.message);
      return response;
    }

    String operationChannel = upperString(request.get('operationChannel'));
    if (String.isBlank(operationChannel)) {
      response.put('code', 'INVALID_REQUEST');
      response.put('message', 'operationChannel is required.');
      return response;
    }

    Savepoint sp = Database.setSavepoint();
    try {
      Deployment_Plan__c locked = lockPlanForReview(deploymentPlanId);
      if (locked.Metadata_Comparison__c != comparisonId) {
        Database.rollback(sp);
        response.put('code', 'SCOPE_MISMATCH');
        return response;
      }

      String reviewJson = loadReviewJsonFromLockedPlan(locked.Id);
      Map<String, Object> reviewRoot = ensureReviewRoot(reviewJson);
      Map<String, Object> container = ensureIntentContainer(reviewRoot);
      Map<String, Object> existing = reservation(container);
      if (
        existing != null &&
        stringValue(existing.get('reservationState')) ==
        RESERVATION_STATE_RESERVED
      ) {
        Database.rollback(sp);
        response.put('code', 'RESERVATION_CONFLICT');
        response.put('message', 'An unresolved reservation already exists.');
        return response;
      }
      if (String.isNotBlank(findPlanWideActiveUnresolvedIntentId(container))) {
        Database.rollback(sp);
        response.put('code', 'PUBLICATION_INTENT_CONFLICT');
        response.put(
          'message',
          'Unresolved publication intent blocks deployment reservation.'
        );
        return response;
      }

      String reservationId = generateIntentId();
      Integer reservationVersion = 1;
      Map<String, Object> reservation = new Map<String, Object>{
        'schemaVersion' => CONTRACT_SCHEMA_VERSION,
        'reservationId' => reservationId,
        'reservationVersion' => reservationVersion,
        'operationChannel' => operationChannel,
        'reservationState' => RESERVATION_STATE_RESERVED,
        'ownerClientId' => stringValue(request.get('ownerClientId')),
        'capturedAt' => Datetime.now().formatGmt('yyyy-MM-dd\'T\'HH:mm:ss.SSS\'Z\''),
        'linkedIntentId' => stringValue(request.get('linkedIntentId'))
      };
      container.put('deploymentReservation', reservation);
      reviewRoot.put(REVIEW_SIDECAR_KEY, container);
      String mergedJson = JSON.serialize(reviewRoot);
      capacityCheckOrThrow(mergedJson);
      persistReviewJsonInline(
        locked.Id,
        mergedJson,
        resolveReviewStatusAfterIntent(reviewRoot),
        Datetime.now()
      );
      deleteReviewChunks(locked.Id, null);

      response.put('success', true);
      response.put('message', null);
      response.put('reservationId', reservationId);
      response.put('reservationVersion', reservationVersion);
      return response;
    } catch (Exception e) {
      Database.rollback(sp);
      response.put('code', 'PERSISTENCE_FAILED');
      response.put('message', e.getMessage());
      return response;
    }
  }

  @AuraEnabled
  public static Map<String, Object> releaseDeploymentAdmissionReservation(
    String requestJson
  ) {
    Map<String, Object> response = baseFailure(
      'Unable to release deployment admission reservation.'
    );
    Map<String, Object> request = parseJsonObject(requestJson);
    if (request == null) {
      response.put('code', 'INVALID_REQUEST');
      return response;
    }

    Id comparisonId = idValue(request.get('comparisonId'));
    Id deploymentPlanId = idValue(request.get('deploymentPlanId'));
    String reservationId = stringValue(request.get('reservationId'));
    Integer reservationVersion = integerValue(request.get('reservationVersion'));

    Savepoint sp = Database.setSavepoint();
    try {
      Deployment_Plan__c locked = lockPlanForReview(deploymentPlanId);
      if (locked.Metadata_Comparison__c != comparisonId) {
        Database.rollback(sp);
        response.put('code', 'SCOPE_MISMATCH');
        return response;
      }

      String reviewJson = loadReviewJsonFromLockedPlan(locked.Id);
      Map<String, Object> reviewRoot = ensureReviewRoot(reviewJson);
      Map<String, Object> container = ensureIntentContainer(reviewRoot);
      Map<String, Object> existing = reservation(container);
      if (existing == null) {
        Database.rollback(sp);
        response.put('code', 'RESERVATION_NOT_FOUND');
        return response;
      }
      if (stringValue(existing.get('reservationId')) != reservationId) {
        Database.rollback(sp);
        response.put('code', 'IDENTITY_MISMATCH');
        return response;
      }
      Integer currentVersion = integerValue(existing.get('reservationVersion'));
      if (currentVersion != reservationVersion) {
        Database.rollback(sp);
        response.put('code', 'STALE_RESERVATION_VERSION');
        response.put('expectedReservationVersion', currentVersion);
        return response;
      }

      existing.put('reservationState', RESERVATION_STATE_RELEASED);
      existing.put('reservationVersion', currentVersion + 1);
      existing.put(
        'releasedAt',
        Datetime.now().formatGmt('yyyy-MM-dd\'T\'HH:mm:ss.SSS\'Z\'')
      );
      container.put('deploymentReservation', existing);
      reviewRoot.put(REVIEW_SIDECAR_KEY, container);
      String mergedJson = JSON.serialize(reviewRoot);
      capacityCheckOrThrow(mergedJson);
      persistReviewJsonInline(
        locked.Id,
        mergedJson,
        resolveReviewStatusAfterIntent(reviewRoot),
        Datetime.now()
      );
      deleteReviewChunks(locked.Id, null);

      response.put('success', true);
      response.put('message', null);
      response.put('reservationVersion', currentVersion + 1);
      return response;
    } catch (Exception e) {
      Database.rollback(sp);
      response.put('code', 'PERSISTENCE_FAILED');
      response.put('message', e.getMessage());
      return response;
    }
  }

  public static Map<String, Object> buildHydrationSummary(String reviewJson) {
    Map<String, Object> summary = new Map<String, Object>{
      'hasSidecar' => false,
      'schemaVersion' => null,
      'unresolvedByMergeKind' => new Map<String, Object>(),
      'hasUnresolvedIntent' => false,
      'legacyPlan' => true
    };
    Map<String, Object> root = parseJsonObject(reviewJson);
    if (root == null) {
      return summary;
    }
    Object rawSidecar = root.get(REVIEW_SIDECAR_KEY);
    if (!(rawSidecar instanceof Map<String, Object>)) {
      return summary;
    }
    Map<String, Object> container = (Map<String, Object>) rawSidecar;
    summary.put('hasSidecar', true);
    summary.put('legacyPlan', false);
    summary.put(
      'schemaVersion',
      integerValue(container.get('schemaVersion'))
    );

    Map<String, Object> unresolvedByKind = new Map<String, Object>();
    Boolean hasUnresolved = false;
    String planWideActive = findPlanWideActiveUnresolvedIntentId(container);
    if (String.isNotBlank(planWideActive)) {
      Map<String, Object> record = intentRecord(container, planWideActive);
      if (record != null && isUnresolvedIntentState(stringValue(record.get('intentState')))) {
        hasUnresolved = true;
        String kind = upperString(record.get('mergeKind'));
        if (kind != null) {
          unresolvedByKind.put(kind, sanitizeIntentForClient(record));
        }
        summary.put('activeIntentId', planWideActive);
        summary.put('activeIntent', sanitizeIntentForClient(record));
      }
    }
    summary.put('unresolvedByMergeKind', unresolvedByKind);
    summary.put('hasUnresolvedIntent', hasUnresolved);

    Map<String, Object> res = reservation(container);
    if (res != null) {
      summary.put(
        'deploymentReservation',
        new Map<String, Object>{
          'reservationId' => res.get('reservationId'),
          'reservationVersion' => res.get('reservationVersion'),
          'reservationState' => res.get('reservationState'),
          'operationChannel' => res.get('operationChannel'),
          'backendAsyncOperationId' => res.get('backendAsyncOperationId')
        }
      );
    }
    return summary;
  }

  @TestVisible
  private static Map<String, Object> mergeIncomingReviewPreserveServerSidecars(
    String currentJson,
    Map<String, Object> incoming
  ) {
    Map<String, Object> currentRoot = ensureReviewRoot(currentJson);
    Map<String, Object> merged = new Map<String, Object>();
    merged.putAll(incoming);

    Object serverIntent = currentRoot.get(REVIEW_SIDECAR_KEY);
    if (serverIntent != null) {
      merged.put(REVIEW_SIDECAR_KEY, serverIntent);
    } else {
      merged.remove(REVIEW_SIDECAR_KEY);
    }

    Object incomingParticipation = incoming.get(PARTICIPATION_SIDECAR_KEY);
    Object serverParticipation = currentRoot.get(PARTICIPATION_SIDECAR_KEY);
    if (incomingParticipation != null) {
      merged.put(PARTICIPATION_SIDECAR_KEY, incomingParticipation);
    } else if (serverParticipation != null) {
      merged.put(PARTICIPATION_SIDECAR_KEY, serverParticipation);
    }
    return merged;
  }

  private static Boolean validateProgressPayload(
    Map<String, Object> request,
    String targetState,
    Map<String, Object> record
  ) {
    if (targetState == STATE_FULLY_RECONCILED) {
      return false;
    }
    if (
      targetState == STATE_BACKEND_IN_PROGRESS ||
      targetState == STATE_PUBLICATION_CONFIRMED ||
      targetState == STATE_REVERT_CONFIRMED ||
      targetState == STATE_SF_MANIFEST_PENDING ||
      targetState == STATE_OUTCOME_UNCERTAIN
    ) {
      String backendOperationId = stringValue(request.get('backendOperationId'));
      if (String.isBlank(backendOperationId)) {
        return false;
      }
      String persistedOpId = stringValue(record.get('backendOperationId'));
      if (
        String.isNotBlank(persistedOpId) &&
        persistedOpId != backendOperationId
      ) {
        return false;
      }
    }
    if (targetState == STATE_NO_MUTATION_PROVEN) {
      String classification = stringValue(request.get('outcomeClassification'));
      return String.isNotBlank(classification);
    }
    if (
      targetState == STATE_PUBLICATION_CONFIRMED ||
      targetState == STATE_REVERT_CONFIRMED
    ) {
      String classification = stringValue(request.get('outcomeClassification'));
      return String.isNotBlank(classification);
    }
    return true;
  }

  private static void applyProgressFields(
    Map<String, Object> record,
    Map<String, Object> request,
    String targetState
  ) {
    record.put('intentState', targetState);
    copyIfPresent(record, request, 'backendOperationId');
    copyIfPresent(record, request, 'operationAttempt');
    copyIfPresent(record, request, 'publicationId');
    copyIfPresent(record, request, 'publishedCommitSha');
    copyIfPresent(record, request, 'revertedCommitSha');
    copyIfPresent(record, request, 'observedRemoteHeadSha');
    copyIfPresent(record, request, 'outcomeClassification');
    copyIfPresent(record, request, 'verificationScope');
    copyIfPresent(record, request, 'freshVerificationStatus');
    copyIfPresent(record, request, 'authoritativeManifestReference');
    copyIfPresent(record, request, 'publicationRecovery');
    if (request.containsKey('reconciledIntentVersion')) {
      record.put(
        'reconciledIntentVersion',
        integerValue(request.get('reconciledIntentVersion'))
      );
    }
  }

  private static Boolean isAllowedTransition(
    String fromState,
    String toState
  ) {
    if (String.isBlank(fromState) || String.isBlank(toState)) {
      return false;
    }
    if (fromState == toState) {
      return false;
    }
    if (
      fromState == STATE_NO_MUTATION_PROVEN ||
      fromState == STATE_FULLY_RECONCILED
    ) {
      return false;
    }
    Set<String> allowed = ALLOWED_TRANSITIONS.get(fromState);
    return allowed != null && allowed.contains(toState);
  }

  private static Boolean identityMatches(
    Map<String, Object> record,
    Map<String, Object> request
  ) {
    return stringValue(record.get('deploymentPlanId')) ==
      String.valueOf(idValue(request.get('deploymentPlanId'))) &&
      stringValue(record.get('comparisonId')) ==
      String.valueOf(idValue(request.get('comparisonId'))) &&
      upperString(record.get('mergeKind')) ==
      upperString(request.get('mergeKind')) &&
      upperString(record.get('operationType')) ==
      upperString(request.get('operationType')) &&
      stringValue(record.get('mergeSessionId')) ==
      stringValue(request.get('mergeSessionId'));
  }

  private static Map<String, Object> buildIntentRecordFromCreateRequest(
    Map<String, Object> request,
    String intentId,
    Integer intentVersion,
    Id comparisonId,
    Id deploymentPlanId,
    Id destinationOrgId,
    String mergeKind,
    String operationType,
    String mergeSessionId
  ) {
    String nowIso = Datetime.now().formatGmt('yyyy-MM-dd\'T\'HH:mm:ss.SSS\'Z\'');
    Map<String, Object> record = new Map<String, Object>{
      'schemaVersion' => CONTRACT_SCHEMA_VERSION,
      'intentId' => intentId,
      'intentVersion' => intentVersion,
      'deploymentPlanId' => String.valueOf(deploymentPlanId),
      'comparisonId' => String.valueOf(comparisonId),
      'destinationOrgId' => String.valueOf(destinationOrgId),
      'mergeKind' => mergeKind,
      'operationType' => operationType,
      'mergeSessionId' => mergeSessionId,
      'repoUrl' => stringValue(request.get('repoUrl')),
      'sourceBranch' => stringValue(request.get('sourceBranch')),
      'destinationBranch' => stringValue(request.get('destinationBranch')),
      'expectedSourceHeadSha' => stringValue(
        request.get('expectedSourceHeadSha')
      ),
      'requestedAt' => nowIso,
      'intentState' => STATE_INTENT_SAVED,
      'salesforceIntentId' => intentId
    };
    copyIfPresent(record, request, 'lwcManifestId');
    copyIfPresent(record, request, 'manifestDigest');
    copyIfPresent(record, request, 'expectedSessionRevision');
    copyIfPresent(record, request, 'destinationPin');
    copyIfPresent(record, request, 'publicationId');
    copyIfPresent(record, request, 'publishedCommitSha');
    copyIfPresent(record, request, 'metadataNames');
    copyIfPresent(record, request, 'apexArtifactIdentity');
    copyIfPresent(record, request, 'apexSourcePin');
    return record;
  }

  private static List<String> validateCreateIdentity(Map<String, Object> request) {
    List<String> errors = new List<String>();
    if (MERGE_KIND_LWC == upperString(request.get('mergeKind'))) {
      if (
        OPERATION_PUBLISH == upperString(request.get('operationType')) &&
        integerValue(request.get('expectedSessionRevision')) == null
      ) {
        errors.add('expectedSessionRevision is required for LWC PUBLISH.');
      }
    }
    if (MERGE_KIND_APEX == upperString(request.get('mergeKind'))) {
      if (
        OPERATION_PUBLISH == upperString(request.get('operationType')) &&
        request.get('metadataNames') == null
      ) {
        errors.add('metadataNames is required for Apex PUBLISH.');
      }
    }
    return errors;
  }

  private static void preserveApexOperationEvidence(
    Map<String, Object> container,
    Map<String, Object> record
  ) {
    if (upperString(record.get('mergeKind')) != MERGE_KIND_APEX) {
      return;
    }
    List<Object> evidence = apexOperationEvidence(container);
    Map<String, Object> item = new Map<String, Object>{
      'intentId' => record.get('intentId'),
      'operationType' => record.get('operationType'),
      'intentState' => record.get('intentState'),
      'metadataNames' => record.get('metadataNames'),
      'publishedCommitSha' => record.get('publishedCommitSha'),
      'backendOperationId' => record.get('backendOperationId'),
      'capturedAt' => Datetime.now().formatGmt('yyyy-MM-dd\'T\'HH:mm:ss.SSS\'Z\'')
    };
    evidence.add(item);
    trimApexOperationEvidenceSummary(container, evidence);
    container.put('apexOperationEvidence', evidence);
  }

  private static void trimApexOperationEvidenceSummary(
    Map<String, Object> container,
    List<Object> evidence
  ) {
    while (evidence.size() > MAX_APEX_OPERATION_EVIDENCE) {
      Object removed = evidence.remove(0);
      if (!(removed instanceof Map<String, Object>)) {
        continue;
      }
      String removedIntentId = stringValue(
        ((Map<String, Object>) removed).get('intentId')
      );
      Map<String, Object> authoritative = intentRecord(container, removedIntentId);
      if (
        authoritative != null &&
        isUnresolvedIntentState(stringValue(authoritative.get('intentState')))
      ) {
        evidence.add(0, removed);
        throw new AuraHandledException(
          'Publication intent evidence capacity reached; unresolved evidence cannot be trimmed.'
        );
      }
    }
  }

  private static List<Object> apexOperationEvidence(Map<String, Object> container) {
    Object raw = container.get('apexOperationEvidence');
    if (raw instanceof List<Object>) {
      return (List<Object>) raw;
    }
    return new List<Object>();
  }

  private static Map<String, Object> sanitizeIntentForClient(
    Map<String, Object> record
  ) {
    Map<String, Object> copy = new Map<String, Object>();
    for (String key : new List<String>{
      'intentId',
      'intentVersion',
      'mergeKind',
      'operationType',
      'mergeSessionId',
      'intentState',
      'salesforceIntentId',
      'backendOperationId',
      'operationAttempt',
      'publicationId',
      'publishedCommitSha',
      'requestedAt',
      'updatedAt'
    }) {
      if (record.containsKey(key)) {
        copy.put(key, record.get(key));
      }
    }
    return copy;
  }

  private class ScopeValidation {
    public Boolean valid;
    public String code;
    public String message;
  }

  private static ScopeValidation validateScope(
    Id comparisonId,
    Id deploymentPlanId,
    Id destinationOrgId
  ) {
    ScopeValidation result = new ScopeValidation();
    result.valid = false;
    if (comparisonId == null || deploymentPlanId == null) {
      result.code = 'INVALID_REQUEST';
      result.message = 'comparisonId and deploymentPlanId are required.';
      return result;
    }
    List<Deployment_Plan__c> plans = [
      SELECT Id, Metadata_Comparison__c, Destination_Org__c
      FROM Deployment_Plan__c
      WHERE Id = :deploymentPlanId
      LIMIT 1
    ];
    if (plans.isEmpty()) {
      result.code = 'PLAN_NOT_FOUND';
      result.message = 'Deployment Plan was not found.';
      return result;
    }
    if (plans[0].Metadata_Comparison__c != comparisonId) {
      result.code = 'SCOPE_MISMATCH';
      result.message = 'comparisonId does not match deployment plan.';
      return result;
    }
    Id planDestination = plans[0].Destination_Org__c;
    if (planDestination == null) {
      result.code = 'DESTINATION_SCOPE_MISSING';
      result.message = 'Deployment plan destination org is not configured.';
      return result;
    }
    if (destinationOrgId == null) {
      destinationOrgId = planDestination;
    }
    if (planDestination != destinationOrgId) {
      result.code = 'DESTINATION_SCOPE_MISMATCH';
      result.message = 'destinationOrgId does not match deployment plan.';
      return result;
    }
    result.valid = true;
    return result;
  }

  private static ScopeValidation validateLockedPlanScope(
    Deployment_Plan__c locked,
    Id comparisonId,
    Id destinationOrgId
  ) {
    ScopeValidation result = new ScopeValidation();
    result.valid = false;
    if (locked.Metadata_Comparison__c != comparisonId) {
      result.code = 'SCOPE_MISMATCH';
      result.message = 'comparisonId does not match deployment plan.';
      return result;
    }
    if (locked.Destination_Org__c == null) {
      result.code = 'DESTINATION_SCOPE_MISSING';
      result.message = 'Deployment plan destination org is not configured.';
      return result;
    }
    if (destinationOrgId == null) {
      destinationOrgId = locked.Destination_Org__c;
    }
    if (locked.Destination_Org__c != destinationOrgId) {
      result.code = 'DESTINATION_SCOPE_MISMATCH';
      result.message = 'destinationOrgId does not match deployment plan.';
      return result;
    }
    result.valid = true;
    return result;
  }

  private static Deployment_Plan__c lockPlanForReview(Id deploymentPlanId) {
    List<Deployment_Plan__c> plans = [
      SELECT
        Id,
        Metadata_Comparison__c,
        Destination_Org__c,
        Latest_Review_JSON__c,
        Latest_Review_Status__c,
        Latest_Review_Completed_At__c
      FROM Deployment_Plan__c
      WHERE Id = :deploymentPlanId
      FOR UPDATE
    ];
    if (plans.isEmpty()) {
      throw new AuraHandledException('Deployment Plan was not found.');
    }
    return plans[0];
  }

  private static String loadReviewJsonFromLockedPlan(Id deploymentPlanId) {
    Deployment_Plan__c row = [
      SELECT Latest_Review_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :deploymentPlanId
      LIMIT 1
    ];
    return loadReviewJsonForPlan(deploymentPlanId, row.Latest_Review_JSON__c);
  }

  private static String loadReviewJsonForPlan(
    Id deploymentPlanId,
    String inlineJson
  ) {
    if (String.isNotBlank(inlineJson)) {
      return inlineJson;
    }
    List<Deployment_Plan_Snapshot__c> chunks = [
      SELECT Payload_Chunk__c, Chunk_Number__c
      FROM Deployment_Plan_Snapshot__c
      WHERE
        Deployment_Plan__c = :deploymentPlanId
        AND Snapshot_Type__c = :SNAPSHOT_TYPE_REVIEW
      ORDER BY Chunk_Number__c ASC
    ];
    if (chunks.isEmpty()) {
      return null;
    }
    List<String> parts = new List<String>();
    for (Deployment_Plan_Snapshot__c chunk : chunks) {
      parts.add(chunk.Payload_Chunk__c);
    }
    return String.join(parts, '');
  }

  private static void persistReviewJsonInline(
    Id deploymentPlanId,
    String reviewJson,
    String normalizedStatus,
    Datetime completedAt
  ) {
    update new Deployment_Plan__c(
      Id = deploymentPlanId,
      Latest_Review_JSON__c = reviewJson,
      Latest_Review_Status__c = truncateStatus(normalizedStatus),
      Latest_Review_Completed_At__c = completedAt
    );
  }

  private static void deleteReviewChunks(Id deploymentPlanId, String exceptKey) {
    List<Deployment_Plan_Snapshot__c> rows = [
      SELECT Id, Snapshot_Key__c
      FROM Deployment_Plan_Snapshot__c
      WHERE
        Deployment_Plan__c = :deploymentPlanId
        AND Snapshot_Type__c = :SNAPSHOT_TYPE_REVIEW
    ];
    if (rows.isEmpty()) {
      return;
    }
    List<Deployment_Plan_Snapshot__c> toDelete = new List<Deployment_Plan_Snapshot__c>();
    for (Deployment_Plan_Snapshot__c row : rows) {
      if (exceptKey != null && row.Snapshot_Key__c == exceptKey) {
        continue;
      }
      toDelete.add(row);
    }
    if (!toDelete.isEmpty()) {
      delete toDelete;
    }
  }

  private static Map<String, Object> ensureReviewRoot(String reviewJson) {
    Map<String, Object> root = parseJsonObject(reviewJson);
    if (root == null) {
      root = new Map<String, Object>{
        'deploymentReview' => new List<Object>()
      };
    }
    if (!root.containsKey('deploymentReview')) {
      root.put('deploymentReview', new List<Object>());
    }
    return root;
  }

  private static Map<String, Object> ensureIntentContainer(
    Map<String, Object> reviewRoot
  ) {
    Object raw = reviewRoot.get(REVIEW_SIDECAR_KEY);
    if (raw instanceof Map<String, Object>) {
      return (Map<String, Object>) raw;
    }
    return new Map<String, Object>{
      'schemaVersion' => CONTRACT_SCHEMA_VERSION,
      'nextIntentVersion' => 1,
      'records' => new Map<String, Object>(),
      'activeUnresolvedIntentId' => null,
      'activeUnresolvedByMergeKind' => new Map<String, Object>(),
      'reconciledIntentIds' => new List<Object>(),
      'apexOperationEvidence' => new List<Object>()
    };
  }

  private static Map<String, Object> intentRecord(
    Map<String, Object> container,
    String intentId
  ) {
    Map<String, Object> records = intentRecords(container);
    Object raw = records.get(intentId);
    if (raw instanceof Map<String, Object>) {
      return (Map<String, Object>) raw;
    }
    return null;
  }

  private static void putIntentRecord(
    Map<String, Object> container,
    Map<String, Object> record
  ) {
    Map<String, Object> records = intentRecords(container);
    records.put(stringValue(record.get('intentId')), record);
    container.put('records', records);
  }

  private static Map<String, Object> intentRecords(Map<String, Object> container) {
    Object raw = container.get('records');
    if (raw instanceof Map<String, Object>) {
      return (Map<String, Object>) raw;
    }
    return new Map<String, Object>();
  }

  private static Integer countIntentRecords(Map<String, Object> container) {
    return intentRecords(container).size();
  }

  private static Boolean canAcceptNewIntentRecord(Map<String, Object> container) {
    for (String intentId : intentRecords(container).keySet()) {
      Map<String, Object> record = intentRecord(container, intentId);
      if (record != null && isUnresolvedIntentState(stringValue(record.get('intentState')))) {
        return false;
      }
    }
    return true;
  }

  private static Integer nextIntentVersion(Map<String, Object> container) {
    Integer next = integerValue(container.get('nextIntentVersion'));
    return next != null ? next : 1;
  }

  private static String activeUnresolvedIntentId(
    Map<String, Object> container,
    String mergeKind
  ) {
    Map<String, Object> active = activeMap(container);
    return stringValue(active.get(mergeKind));
  }

  private static void setActiveUnresolved(
    Map<String, Object> container,
    String mergeKind,
    String intentId
  ) {
    Map<String, Object> active = activeMap(container);
    active.put(mergeKind, intentId);
    container.put('activeUnresolvedByMergeKind', active);
  }

  private static void clearActiveUnresolved(
    Map<String, Object> container,
    String mergeKind,
    String intentId
  ) {
    Map<String, Object> active = activeMap(container);
    if (stringValue(active.get(mergeKind)) == intentId) {
      active.remove(mergeKind);
    }
    container.put('activeUnresolvedByMergeKind', active);
  }

  private static Map<String, Object> activeMap(Map<String, Object> container) {
    Object raw = container.get('activeUnresolvedByMergeKind');
    if (raw instanceof Map<String, Object>) {
      return (Map<String, Object>) raw;
    }
    return new Map<String, Object>();
  }

  private static void appendReconciledPointer(
    Map<String, Object> container,
    String intentId
  ) {
    List<Object> ids = reconciledIds(container);
    ids.add(intentId);
    while (ids.size() > MAX_RECONCILED_POINTER_IDS) {
      ids.remove(0);
    }
    container.put('reconciledIntentIds', ids);
  }

  private static List<Object> reconciledIds(Map<String, Object> container) {
    Object raw = container.get('reconciledIntentIds');
    if (raw instanceof List<Object>) {
      return (List<Object>) raw;
    }
    return new List<Object>();
  }

  private static Map<String, Object> reservation(Map<String, Object> container) {
    Object raw = container.get('deploymentReservation');
    if (raw instanceof Map<String, Object>) {
      return (Map<String, Object>) raw;
    }
    return null;
  }

  private static Boolean hasConflictingReservation(
    Map<String, Object> container,
    String mergeKind
  ) {
    Map<String, Object> res = reservation(container);
    if (res == null) {
      return false;
    }
    return stringValue(res.get('reservationState')) == RESERVATION_STATE_RESERVED;
  }

  private static String resolveReviewStatusAfterIntent(
    Map<String, Object> reviewRoot
  ) {
    Object review = reviewRoot.get('deploymentReview');
    if (review instanceof List<Object> && !((List<Object>) review).isEmpty()) {
      return 'COMPLETED';
    }
    return REVIEW_STATUS_PARTICIPATION;
  }

  private static void capacityCheckOrThrow(String mergedJson) {
    if (mergedJson.length() > MAX_INLINE_REVIEW_JSON_LENGTH) {
      throw new AuraHandledException(
        'Publication intent storage exceeds review JSON inline capacity.'
      );
    }
  }

  private static String generateIntentId() {
    Blob digest = Crypto.generateDigest('SHA-256', Blob.valueOf(String.valueOf(Crypto.getRandomLong())));
    String hex = EncodingUtil.convertToHex(digest);
    return hex.substring(0, 32);
  }

  private static Map<String, Object> baseFailure(String message) {
    return new Map<String, Object>{
      'success' => false,
      'message' => message,
      'code' => null
    };
  }

  private static Boolean isValidMergeKind(String kind) {
    return kind == MERGE_KIND_APEX || kind == MERGE_KIND_LWC;
  }

  private static Boolean isValidOperationType(String op) {
    return op == OPERATION_PUBLISH || op == OPERATION_REVERT;
  }

  private static void copyIfPresent(
    Map<String, Object> target,
    Map<String, Object> source,
    String key
  ) {
    if (source.containsKey(key) && source.get(key) != null) {
      target.put(key, source.get(key));
    }
  }

  private static Map<String, Object> parseJsonObject(String jsonPayload) {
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

  private static Integer integerValue(Object value) {
    if (value == null) {
      return null;
    }
    if (value instanceof Integer) {
      return (Integer) value;
    }
    if (value instanceof Long) {
      return Integer.valueOf((Long) value);
    }
    if (value instanceof Decimal) {
      return ((Decimal) value).intValue();
    }
    try {
      return Integer.valueOf(String.valueOf(value));
    } catch (Exception e) {
      return null;
    }
  }

  private static String truncateStatus(String status) {
    if (status == null) {
      return null;
    }
    return status.length() > 80 ? status.substring(0, 80) : status;
  }

  public static Map<String, Object> baseFailureResponse(String message) {
    return baseFailure(message);
  }

  /**
   * Pre-reconcile gate: manifest persistence alone does not prove Git publication.
   * Returns idempotent success when already FULLY_RECONCILED with matching session identity.
   */
  public static Map<String, Object> evaluateLwcIntentReconciliationEligibility(
    Id comparisonId,
    Id deploymentPlanId,
    String intentId,
    String expectedMergeSessionId,
    String operationType
  ) {
    Map<String, Object> response = baseFailure(
      'Unable to evaluate publication intent reconciliation eligibility.'
    );
    if (
      comparisonId == null ||
      deploymentPlanId == null ||
      String.isBlank(intentId)
    ) {
      response.put('code', 'INVALID_REQUEST');
      enrichAuthoritativeFailureMessage(response);
      return response;
    }
    String op = upperString(operationType);
    List<Deployment_Plan__c> plans = [
      SELECT
        Id,
        Metadata_Comparison__c,
        LWC_Merge_Manifest_JSON__c,
        Latest_Review_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :deploymentPlanId
      LIMIT 1
    ];
    if (plans.isEmpty() || plans[0].Metadata_Comparison__c != comparisonId) {
      response.put('code', 'SCOPE_MISMATCH');
      enrichAuthoritativeFailureMessage(response);
      return response;
    }
    String reviewJson = loadReviewJsonForPlan(
      deploymentPlanId,
      plans[0].Latest_Review_JSON__c
    );
    Map<String, Object> reviewRoot = ensureReviewRoot(reviewJson);
    Map<String, Object> container = ensureIntentContainer(reviewRoot);
    Map<String, Object> record = intentRecord(container, intentId.trim());
    if (record == null) {
      response.put('code', 'INTENT_NOT_FOUND');
      enrichAuthoritativeFailureMessage(response);
      return response;
    }
    String sessionId = stringValue(record.get('mergeSessionId'));
    if (
      String.isNotBlank(expectedMergeSessionId) &&
      sessionId != expectedMergeSessionId
    ) {
      response.put('code', 'IDENTITY_MISMATCH');
      enrichAuthoritativeFailureMessage(response);
      return response;
    }
    String currentState = stringValue(record.get('intentState'));
    Integer currentVersion = integerValue(record.get('intentVersion'));
    if (currentState == STATE_FULLY_RECONCILED) {
      response.put('success', true);
      response.put('message', null);
      response.put('code', 'ALREADY_RECONCILED');
      response.put('idempotent', true);
      response.put('intentId', intentId);
      response.put('intentVersion', currentVersion);
      response.put('intentState', currentState);
      return response;
    }
    Set<String> reconcilable = new Set<String>{
      STATE_PUBLICATION_CONFIRMED,
      STATE_REVERT_CONFIRMED,
      STATE_SF_MANIFEST_PENDING
    };
    if (!reconcilable.contains(currentState)) {
      response.put('code', 'MISSING_TRUSTED_PUBLICATION_EVIDENCE');
      response.put('currentIntentState', currentState);
      enrichAuthoritativeFailureMessage(response);
      return response;
    }
    if (op == OPERATION_REVERT && currentState == STATE_PUBLICATION_CONFIRMED) {
      response.put('code', 'INVALID_STATE_TRANSITION');
      response.put('currentIntentState', currentState);
      response.put('targetIntentState', STATE_FULLY_RECONCILED);
      enrichAuthoritativeFailureMessage(response);
      return response;
    }
    if (op == OPERATION_PUBLISH && currentState == STATE_REVERT_CONFIRMED) {
      response.put('code', 'INVALID_STATE_TRANSITION');
      response.put('currentIntentState', currentState);
      response.put('targetIntentState', STATE_FULLY_RECONCILED);
      enrichAuthoritativeFailureMessage(response);
      return response;
    }
    if (String.isBlank(plans[0].LWC_Merge_Manifest_JSON__c)) {
      response.put('code', 'MANIFEST_NOT_PERSISTED');
      enrichAuthoritativeFailureMessage(response);
      return response;
    }
    if (
      (currentState == STATE_PUBLICATION_CONFIRMED ||
        currentState == STATE_REVERT_CONFIRMED) &&
      String.isBlank(stringValue(record.get('backendOperationId')))
    ) {
      response.put('code', 'INSUFFICIENT_PUBLICATION_EVIDENCE');
      response.put('currentIntentState', currentState);
      enrichAuthoritativeFailureMessage(response);
      return response;
    }
    response.put('success', true);
    response.put('message', null);
    response.put('ready', true);
    response.put('intentId', intentId);
    response.put('intentVersion', currentVersion);
    response.put('intentState', currentState);
    return response;
  }

  public static void enrichAuthoritativeFailureMessage(
    Map<String, Object> response
  ) {
    if (response == null || response.get('success') == true) {
      return;
    }
    String code = stringValue(response.get('code'));
    if (String.isBlank(code)) {
      return;
    }
    if (
      code != 'INVALID_STATE_TRANSITION' &&
      code != 'STALE_INTENT_VERSION' &&
      code != 'IDENTITY_MISMATCH' &&
      code != 'SCOPE_MISMATCH' &&
      code != 'INTENT_NOT_FOUND' &&
      code != 'MISSING_TRUSTED_PUBLICATION_EVIDENCE' &&
      code != 'MANIFEST_NOT_PERSISTED' &&
      code != 'INSUFFICIENT_PUBLICATION_EVIDENCE' &&
      code != 'INVALID_REQUEST'
    ) {
      return;
    }
    String currentState = stringValue(response.get('currentIntentState'));
    String targetState = stringValue(response.get('targetIntentState'));
    Integer expectedVersion = integerValue(response.get('expectedIntentVersion'));
    Integer suppliedVersion = integerValue(response.get('suppliedIntentVersion'));
    String detailMessage;
    if (code == 'INVALID_STATE_TRANSITION') {
      detailMessage =
        'Publication intent cannot move from ' +
        (String.isNotBlank(currentState) ? currentState : '(unknown)') +
        ' to ' +
        (String.isNotBlank(targetState) ? targetState : STATE_FULLY_RECONCILED) +
        ' without authoritative Git publication evidence.';
    } else if (code == 'STALE_INTENT_VERSION') {
      detailMessage =
        'Publication intent version is stale' +
        (suppliedVersion != null && expectedVersion != null
          ? ' (supplied ' +
            String.valueOf(suppliedVersion) +
            ', authoritative ' +
            String.valueOf(expectedVersion) +
            ').'
          : '.') +
        ' Refresh correlation from the durable intent record and retry reconciliation.';
    } else if (code == 'IDENTITY_MISMATCH') {
      detailMessage =
        'Publication intent identity does not match the active merge session or operation.';
    } else if (code == 'SCOPE_MISMATCH') {
      detailMessage =
        'Publication intent reconciliation scope does not match the deployment plan.';
    } else if (code == 'INTENT_NOT_FOUND') {
      detailMessage = 'Durable publication intent was not found for reconciliation.';
    } else if (code == 'MISSING_TRUSTED_PUBLICATION_EVIDENCE') {
      detailMessage =
        'Manifest persistence alone does not prove Git publication succeeded. ' +
        'Current intent state ' +
        (String.isNotBlank(currentState) ? currentState : '(unknown)') +
        ' must reach PUBLICATION_CONFIRMED, REVERT_CONFIRMED, or SF_MANIFEST_PENDING with trusted backend evidence before reconciliation.';
    } else if (code == 'MANIFEST_NOT_PERSISTED') {
      detailMessage =
        'LWC merge manifest is not present on the deployment plan; reconciliation requires a persisted authoritative manifest.';
    } else if (code == 'INSUFFICIENT_PUBLICATION_EVIDENCE') {
      detailMessage =
        'Trusted backend operation evidence is missing on the durable publication intent.';
    } else if (code == 'INVALID_REQUEST') {
      detailMessage =
        stringValue(response.get('message')) != null
          ? stringValue(response.get('message'))
          : 'Publication intent reconciliation request is invalid.';
    } else {
      detailMessage = stringValue(response.get('message'));
    }
    if (String.isNotBlank(detailMessage)) {
      response.put('message', detailMessage);
    }
  }

  /**
   * Authoritative server-side intent mutation (recovery/reconciliation).
   */
  public static Map<String, Object> applyAuthoritativeIntentState(
    Map<String, Object> correlation,
    Map<String, Object> outcomeFields,
    String targetState
  ) {
    Map<String, Object> response = baseFailure(
      'Unable to apply authoritative intent state.'
    );
    if (correlation == null || String.isBlank(targetState)) {
      response.put('code', 'INVALID_REQUEST');
      enrichAuthoritativeFailureMessage(response);
      return response;
    }
    Id comparisonId = idValue(correlation.get('comparisonId'));
    Id deploymentPlanId = idValue(correlation.get('deploymentPlanId'));
    String intentId = stringValue(correlation.get('intentId'));
    Integer intentVersion = integerValue(correlation.get('intentVersion'));
    String mergeSessionId = stringValue(correlation.get('mergeSessionId'));
    String mergeKind = upperString(correlation.get('mergeKind'));
    String operationType = upperString(correlation.get('operationType'));

    if (
      comparisonId == null ||
      deploymentPlanId == null ||
      String.isBlank(intentId) ||
      intentVersion == null
    ) {
      response.put('code', 'INVALID_REQUEST');
      enrichAuthoritativeFailureMessage(response);
      return response;
    }

    Savepoint sp = Database.setSavepoint();
    try {
      Deployment_Plan__c locked = lockPlanForReview(deploymentPlanId);
      if (locked.Metadata_Comparison__c != comparisonId) {
        Database.rollback(sp);
        response.put('code', 'SCOPE_MISMATCH');
        enrichAuthoritativeFailureMessage(response);
        return response;
      }
      String reviewJson = loadReviewJsonFromLockedPlan(locked.Id);
      Map<String, Object> reviewRoot = ensureReviewRoot(reviewJson);
      Map<String, Object> container = ensureIntentContainer(reviewRoot);
      Map<String, Object> record = intentRecord(container, intentId);
      if (record == null) {
        Database.rollback(sp);
        response.put('code', 'INTENT_NOT_FOUND');
        enrichAuthoritativeFailureMessage(response);
        return response;
      }
      Integer currentVersion = integerValue(record.get('intentVersion'));
      if (stringValue(record.get('mergeSessionId')) != mergeSessionId) {
        Database.rollback(sp);
        response.put('code', 'IDENTITY_MISMATCH');
        enrichAuthoritativeFailureMessage(response);
        return response;
      }
      String currentState = stringValue(record.get('intentState'));
      if (
        targetState == STATE_FULLY_RECONCILED &&
        currentState == STATE_FULLY_RECONCILED
      ) {
        response.put('success', true);
        response.put('message', null);
        response.put('code', 'ALREADY_RECONCILED');
        response.put('idempotent', true);
        response.put('intentId', intentId);
        response.put('intentVersion', currentVersion);
        response.put('intentState', currentState);
        return response;
      }
      if (currentVersion != intentVersion) {
        Database.rollback(sp);
        response.put('code', 'STALE_INTENT_VERSION');
        response.put('expectedIntentVersion', currentVersion);
        response.put('suppliedIntentVersion', intentVersion);
        enrichAuthoritativeFailureMessage(response);
        return response;
      }
      if (!isAllowedTransition(currentState, targetState)) {
        Database.rollback(sp);
        response.put('code', 'INVALID_STATE_TRANSITION');
        response.put('currentIntentState', currentState);
        response.put('targetIntentState', targetState);
        enrichAuthoritativeFailureMessage(response);
        return response;
      }
      if (outcomeFields != null) {
        for (String key : outcomeFields.keySet()) {
          record.put(key, outcomeFields.get(key));
        }
      }
      record.put('intentState', targetState);
      record.put('intentVersion', currentVersion + 1);
      record.put(
        'updatedAt',
        Datetime.now().formatGmt('yyyy-MM-dd\'T\'HH:mm:ss.SSS\'Z\'')
      );
      putIntentRecord(container, record);
      if (isUnresolvedIntentState(targetState)) {
        setPlanWideActiveUnresolved(container, intentId);
      } else {
        clearPlanWideActiveUnresolved(container, intentId);
        appendReconciledPointer(container, intentId);
        preserveApexOperationEvidence(container, record);
      }
      container.put(
        'nextIntentVersion',
        Math.max(nextIntentVersion(container), currentVersion + 2)
      );
      reviewRoot.put(REVIEW_SIDECAR_KEY, container);
      String mergedJson = JSON.serialize(reviewRoot);
      capacityCheckOrThrow(mergedJson);
      persistReviewJsonInline(
        locked.Id,
        mergedJson,
        resolveReviewStatusAfterIntent(reviewRoot),
        Datetime.now()
      );
      deleteReviewChunks(locked.Id, null);
      response.put('success', true);
      response.put('message', null);
      response.put('intentId', intentId);
      response.put('intentVersion', currentVersion + 1);
      response.put('intentState', targetState);
      return response;
    } catch (Exception e) {
      Database.rollback(sp);
      response.put('code', 'PERSISTENCE_FAILED');
      response.put('message', e.getMessage());
      return response;
    }
  }

  private static String findPlanWideActiveUnresolvedIntentId(
    Map<String, Object> container
  ) {
    String direct = stringValue(container.get('activeUnresolvedIntentId'));
    if (String.isNotBlank(direct)) {
      Map<String, Object> record = intentRecord(container, direct);
      if (
        record != null &&
        isUnresolvedIntentState(stringValue(record.get('intentState')))
      ) {
        return direct;
      }
    }
    Map<String, Object> legacy = activeMap(container);
    for (String kind : legacy.keySet()) {
      String legacyId = stringValue(legacy.get(kind));
      Map<String, Object> record = intentRecord(container, legacyId);
      if (
        record != null &&
        isUnresolvedIntentState(stringValue(record.get('intentState')))
      ) {
        return legacyId;
      }
    }
    for (String intentId : intentRecords(container).keySet()) {
      Map<String, Object> record = intentRecord(container, intentId);
      if (
        record != null &&
        isUnresolvedIntentState(stringValue(record.get('intentState')))
      ) {
        return intentId;
      }
    }
    return null;
  }

  private static void setPlanWideActiveUnresolved(
    Map<String, Object> container,
    String intentId
  ) {
    container.put('activeUnresolvedIntentId', intentId);
    Map<String, Object> record = intentRecord(container, intentId);
    Map<String, Object> legacy = activeMap(container);
    legacy.clear();
    if (record != null) {
      String kind = upperString(record.get('mergeKind'));
      if (kind != null) {
        legacy.put(kind, intentId);
      }
    }
    container.put('activeUnresolvedByMergeKind', legacy);
  }

  private static void clearPlanWideActiveUnresolved(
    Map<String, Object> container,
    String intentId
  ) {
    if (stringValue(container.get('activeUnresolvedIntentId')) == intentId) {
      container.put('activeUnresolvedIntentId', null);
    }
    Map<String, Object> legacy = activeMap(container);
    for (String kind : new List<String>(legacy.keySet())) {
      if (stringValue(legacy.get(kind)) == intentId) {
        legacy.remove(kind);
      }
    }
    container.put('activeUnresolvedByMergeKind', legacy);
  }

  /**
   * Associates an async backend operation id with an active admission reservation.
   * Call only after reservation creation committed and backend dispatch accepted.
   */
  public static void attachBackendOperationToReservation(
    Id comparisonId,
    Id deploymentPlanId,
    String reservationId,
    Integer reservationVersion,
    String backendAsyncOperationId
  ) {
    if (
      comparisonId == null ||
      deploymentPlanId == null ||
      String.isBlank(reservationId) ||
      reservationVersion == null ||
      String.isBlank(backendAsyncOperationId)
    ) {
      return;
    }

    Savepoint sp = Database.setSavepoint();
    try {
      Deployment_Plan__c locked = lockPlanForReview(deploymentPlanId);
      if (locked.Metadata_Comparison__c != comparisonId) {
        Database.rollback(sp);
        return;
      }
      String reviewJson = loadReviewJsonFromLockedPlan(locked.Id);
      Map<String, Object> reviewRoot = ensureReviewRoot(reviewJson);
      Map<String, Object> container = ensureIntentContainer(reviewRoot);
      Map<String, Object> existing = reservation(container);
      if (existing == null) {
        Database.rollback(sp);
        return;
      }
      if (stringValue(existing.get('reservationId')) != reservationId) {
        Database.rollback(sp);
        return;
      }
      if (integerValue(existing.get('reservationVersion')) != reservationVersion) {
        Database.rollback(sp);
        return;
      }
      if (
        stringValue(existing.get('reservationState')) !=
        RESERVATION_STATE_RESERVED
      ) {
        Database.rollback(sp);
        return;
      }

      existing.put('backendAsyncOperationId', backendAsyncOperationId.trim());
      existing.put('reservationVersion', reservationVersion + 1);
      existing.put(
        'backendOperationLinkedAt',
        Datetime.now().formatGmt('yyyy-MM-dd\'T\'HH:mm:ss.SSS\'Z\'')
      );
      container.put('deploymentReservation', existing);
      reviewRoot.put(REVIEW_SIDECAR_KEY, container);
      String mergedJson = JSON.serialize(reviewRoot);
      capacityCheckOrThrow(mergedJson);
      persistReviewJsonInline(
        locked.Id,
        mergedJson,
        resolveReviewStatusAfterIntent(reviewRoot),
        Datetime.now()
      );
      deleteReviewChunks(locked.Id, null);
    } catch (Exception e) {
      Database.rollback(sp);
    }
  }

  public static Map<String, Object> assertCommittedAdmissionReservation(
    Id comparisonId,
    Id deploymentPlanId,
    String reservationId,
    Integer reservationVersion,
    String operationChannel
  ) {
    Map<String, Object> response = baseFailureResponse(
      'Deployment admission reservation is not active.'
    );
    if (
      comparisonId == null ||
      deploymentPlanId == null ||
      String.isBlank(reservationId) ||
      reservationVersion == null
    ) {
      response.put('code', 'INVALID_REQUEST');
      return response;
    }
    List<Deployment_Plan__c> plans = [
      SELECT Id, Metadata_Comparison__c, Latest_Review_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :deploymentPlanId
      LIMIT 1
    ];
    if (plans.isEmpty() || plans[0].Metadata_Comparison__c != comparisonId) {
      response.put('code', 'SCOPE_MISMATCH');
      return response;
    }
    String reviewJson = loadReviewJsonForPlan(
      deploymentPlanId,
      plans[0].Latest_Review_JSON__c
    );
    Map<String, Object> container = ensureIntentContainer(
      ensureReviewRoot(reviewJson)
    );
    Map<String, Object> existing = reservation(container);
    if (existing == null) {
      response.put('code', 'RESERVATION_NOT_FOUND');
      return response;
    }
    if (stringValue(existing.get('reservationId')) != reservationId) {
      response.put('code', 'IDENTITY_MISMATCH');
      return response;
    }
    if (integerValue(existing.get('reservationVersion')) != reservationVersion) {
      response.put('code', 'STALE_RESERVATION_VERSION');
      response.put(
        'expectedReservationVersion',
        integerValue(existing.get('reservationVersion'))
      );
      return response;
    }
    if (
      stringValue(existing.get('reservationState')) != RESERVATION_STATE_RESERVED
    ) {
      response.put('code', 'RESERVATION_NOT_ACTIVE');
      return response;
    }
    if (
      String.isNotBlank(operationChannel) &&
      upperString(existing.get('operationChannel')) != upperString(operationChannel)
    ) {
      response.put('code', 'RESERVATION_CHANNEL_MISMATCH');
      return response;
    }
    if (String.isNotBlank(findPlanWideActiveUnresolvedIntentId(container))) {
      response.put('code', 'PUBLICATION_INTENT_CONFLICT');
      return response;
    }
    if (
      String.isNotBlank(operationChannel) &&
      String.isNotBlank(stringValue(existing.get('backendAsyncOperationId')))
    ) {
      response.put('code', 'DISPATCH_ALREADY_BOUND');
      response.put(
        'message',
        'Reservation already has a bound backend operation; duplicate dispatch is not allowed.'
      );
      response.put(
        'backendAsyncOperationId',
        stringValue(existing.get('backendAsyncOperationId'))
      );
      return response;
    }
    response.put('success', true);
    response.put('message', null);
    response.put('reservationId', reservationId);
    response.put('reservationVersion', reservationVersion);
    return response;
  }

  public static Map<String, Object> buildCorrelationForIntent(
    Id comparisonId,
    Id deploymentPlanId,
    String intentId
  ) {
    Map<String, Object> response = baseFailureResponse(
      'Unable to build publication intent correlation.'
    );
    if (
      comparisonId == null ||
      deploymentPlanId == null ||
      String.isBlank(intentId)
    ) {
      response.put('code', 'INVALID_REQUEST');
      return response;
    }
    List<Deployment_Plan__c> plans = [
      SELECT Id, Metadata_Comparison__c, Latest_Review_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :deploymentPlanId
      LIMIT 1
    ];
    if (plans.isEmpty() || plans[0].Metadata_Comparison__c != comparisonId) {
      response.put('code', 'SCOPE_MISMATCH');
      return response;
    }
    String reviewJson = loadReviewJsonForPlan(
      deploymentPlanId,
      plans[0].Latest_Review_JSON__c
    );
    Map<String, Object> reviewRoot = ensureReviewRoot(reviewJson);
    Map<String, Object> container = ensureIntentContainer(reviewRoot);
    Map<String, Object> record = intentRecord(container, intentId.trim());
    if (record == null) {
      response.put('code', 'INTENT_NOT_FOUND');
      return response;
    }
    Map<String, Object> correlation = new Map<String, Object>{
      'comparisonId' => comparisonId,
      'deploymentPlanId' => deploymentPlanId,
      'intentId' => intentId,
      'intentVersion' => integerValue(record.get('intentVersion')),
      'mergeKind' => upperString(record.get('mergeKind')),
      'operationType' => upperString(record.get('operationType')),
      'mergeSessionId' => stringValue(record.get('mergeSessionId')),
      'backendOperationId' => stringValue(record.get('backendOperationId')),
      'operationAttempt' => integerValue(record.get('operationAttempt'))
    };
    response.put('success', true);
    response.put('message', null);
    response.put('correlation', correlation);
    return response;
  }
}