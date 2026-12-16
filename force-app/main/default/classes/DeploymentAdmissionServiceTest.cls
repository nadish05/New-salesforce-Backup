/**
 * B5-C5-C deployment admission — entry points, reservation lifecycle, and dispatch.
 */
@IsTest
private class DeploymentAdmissionServiceTest {
  private static final String REFRESH = 'refresh-token';
  private static final String INSTANCE = 'https://example.my.salesforce.com';
  private static final String ORG_ID = '00DAdmission';
  private static final String PACKAGE_JSON = '{}';

  private class ThrowingCalloutMock implements HttpCalloutMock {
    public HTTPResponse respond(HTTPRequest req) {
      throw new System.CalloutException('Simulated callout failure');
    }
  }

  private class AdmissionRouteMock implements HttpCalloutMock {
    private final Map<String, String> bodyByFragment;

    AdmissionRouteMock(Map<String, String> bodyByFragment) {
      this.bodyByFragment = bodyByFragment != null
        ? bodyByFragment
        : new Map<String, String>();
    }

    public HTTPResponse respond(HTTPRequest req) {
      HttpResponse res = new HttpResponse();
      res.setHeader('Content-Type', 'application/json');
      res.setStatusCode(200);
      res.setStatus('OK');
      String body = '{"success":false,"message":"no route matched"}';
      for (String fragment : bodyByFragment.keySet()) {
        if (req.getEndpoint().contains(fragment)) {
          body = bodyByFragment.get(fragment);
          break;
        }
      }
      res.setBody(body);
      return res;
    }
  }

  private static Connected_Org__c createOrg(String suffix) {
    Connected_Org__c orgRec = new Connected_Org__c(
      Name = 'Org ' + suffix,
      Display_Name__c = 'Org ' + suffix,
      Org_ID__c = '00D' + suffix,
      Instance_URL__c = 'https://example' + suffix + '.my.salesforce.com',
      Refresh_Token__c = 'token-' + suffix,
      Active__c = true
    );
    insert orgRec;
    return orgRec;
  }

  private static Metadata_Comparison__c createComparison(
    Connected_Org__c sourceOrg,
    Connected_Org__c destOrg
  ) {
    Metadata_Comparison__c comparison = new Metadata_Comparison__c(
      Name = 'Comparison ' + sourceOrg.Name,
      Source_Org__c = sourceOrg.Id,
      Destination_Org__c = destOrg.Id
    );
    insert comparison;
    return comparison;
  }

  private static Deployment_Plan__c createPlan(
    Metadata_Comparison__c comparison
  ) {
    Deployment_Plan__c plan = new Deployment_Plan__c(
      Name = 'Plan',
      Metadata_Comparison__c = comparison.Id,
      Source_Org__c = comparison.Source_Org__c,
      Destination_Org__c = comparison.Destination_Org__c,
      Status__c = 'Draft',
      Selected_Count__c = 0,
      Dependency_Count__c = 0
    );
    insert plan;
    return plan;
  }

  private static String validationStartBody(String validationId) {
    return JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'validationId' => validationId,
        'status' => 'RUNNING'
      }
    );
  }

  private static Map<String, Object> prepare(
    Id comparisonId,
    Id planId,
    String channel
  ) {
    return DeploymentAdmissionService.prepareDeploymentAdmission(
      comparisonId,
      planId,
      channel
    );
  }

  private static Map<String, Object> parseJson(String raw) {
    return (Map<String, Object>) JSON.deserializeUntyped(raw);
  }

  @IsTest
  static void legacyCombinedValidationEntryRequiresCommittedSequence() {
    String raw = DeploymentAdmissionService.startValidationWithPublicationAdmission(
      null,
      null,
      REFRESH,
      INSTANCE,
      ORG_ID,
      PACKAGE_JSON
    );
    Map<String, Object> parsed = parseJson(raw);
    System.assertEquals(false, parsed.get('success'));
    System.assertEquals(
      'REQUIRES_COMMITTED_ADMISSION_SEQUENCE',
      parsed.get('code')
    );
  }

  @IsTest
  static void legacyCombinedDeployAndBoundDeployRequireCommittedSequence() {
    String deploy = DeploymentAdmissionService.startDeployWithPublicationAdmission(
      null,
      null,
      REFRESH,
      INSTANCE,
      ORG_ID,
      PACKAGE_JSON
    );
    System.assertEquals(
      'REQUIRES_COMMITTED_ADMISSION_SEQUENCE',
      parseJson(deploy).get('code')
    );
    String bound = DeploymentAdmissionService.deployBoundWithPublicationAdmission(
      null,
      null,
      'bound-id',
      REFRESH,
      INSTANCE,
      ORG_ID
    );
    System.assertEquals(
      'REQUIRES_COMMITTED_ADMISSION_SEQUENCE',
      parseJson(bound).get('code')
    );
    String source = DeploymentAdmissionService.validateSourceWithPublicationAdmission(
      null,
      null,
      REFRESH,
      INSTANCE,
      ORG_ID,
      PACKAGE_JSON
    );
    System.assertEquals(
      'REQUIRES_COMMITTED_ADMISSION_SEQUENCE',
      parseJson(source).get('code')
    );
  }

  @IsTest
  static void clientTerminalReleaseRequiresAuthoritativeStatus() {
    Map<String, Object> result =
      DeploymentAdmissionService.releaseAdmissionOnTerminalAsyncOutcome(
        null,
        null,
        'res-1',
        1,
        'COMPLETED'
      );
    System.assertEquals(false, result.get('success'));
    System.assertEquals('AUTHORITATIVE_STATUS_REQUIRED', result.get('code'));
  }

  @IsTest
  static void preparePersistsReservationAndBlocksDuplicatePrepare() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('pa'),
      createOrg('pb')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> prep = prepare(
      comparison.Id,
      plan.Id,
      'DEPLOYMENT_VALIDATION'
    );
    System.assertEquals(true, prep.get('success'));
    System.assertNotEquals(null, prep.get('reservationId'));
    System.assertEquals(1, prep.get('reservationVersion'));

    Map<String, Object> second = prepare(
      comparison.Id,
      plan.Id,
      'DEPLOYMENT_VALIDATION'
    );
    System.assertEquals('RESERVATION_CONFLICT', second.get('code'));
  }

  @IsTest
  static void unresolvedPublicationIntentBlocksPrepare() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('pc'),
      createOrg('pd')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    PublicationIntentPersistenceService.createPublicationIntent(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'destinationOrgId' => comparison.Destination_Org__c,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'sess',
          'repoUrl' => 'https://github.com/x/y',
          'sourceBranch' => 'a',
          'destinationBranch' => 'main',
          'expectedSessionRevision' => 1
        }
      )
    );
    Map<String, Object> prep = prepare(
      comparison.Id,
      plan.Id,
      'DEPLOYMENT_VALIDATION'
    );
    System.assertEquals('PUBLICATION_INTENT_CONFLICT', prep.get('code'));
  }

  @IsTest
  static void dispatchValidationAttachesAsyncIdAndBumpsVersion() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('pe'),
      createOrg('pf')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> prep = prepare(
      comparison.Id,
      plan.Id,
      'DEPLOYMENT_VALIDATION'
    );
    String reservationId = (String) prep.get('reservationId');
    Integer reservationVersion = (Integer) prep.get('reservationVersion');

    Test.setMock(
      HttpCalloutMock.class,
      new AdmissionRouteMock(
        new Map<String, String>{
          '/api/deployment/validate/start' => validationStartBody('val-dispatch-1')
        }
      )
    );
    Test.startTest();
    String raw = DeploymentAdmissionService.dispatchValidationWithCommittedAdmission(
      comparison.Id,
      plan.Id,
      reservationId,
      reservationVersion,
      REFRESH,
      INSTANCE,
      ORG_ID,
      PACKAGE_JSON
    );
    Test.stopTest();

    Map<String, Object> envelope = parseJson(raw);
    System.assertEquals('val-dispatch-1', envelope.get('validationId'));
    Map<String, Object> admission = (Map<String, Object>) envelope.get(
      'admissionReservation'
    );
    System.assertEquals(reservationId, admission.get('reservationId'));
    System.assertEquals(2, admission.get('reservationVersion'));
    System.assertEquals(true, admission.get('dispatchAccepted'));
  }

  @IsTest
  static void duplicateDispatchRejectedWhenOperationAlreadyBound() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('pg'),
      createOrg('ph')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> prep = prepare(
      comparison.Id,
      plan.Id,
      'DEPLOYMENT_VALIDATION'
    );
    String reservationId = (String) prep.get('reservationId');
    Integer reservationVersion = (Integer) prep.get('reservationVersion');

    Test.setMock(
      HttpCalloutMock.class,
      new AdmissionRouteMock(
        new Map<String, String>{
          '/api/deployment/validate/start' => validationStartBody('val-bound')
        }
      )
    );
    Test.startTest();
    DeploymentAdmissionService.dispatchValidationWithCommittedAdmission(
      comparison.Id,
      plan.Id,
      reservationId,
      reservationVersion,
      REFRESH,
      INSTANCE,
      ORG_ID,
      PACKAGE_JSON
    );
    String secondRaw =
      DeploymentAdmissionService.dispatchValidationWithCommittedAdmission(
        comparison.Id,
        plan.Id,
        reservationId,
        2,
        REFRESH,
        INSTANCE,
        ORG_ID,
        PACKAGE_JSON
      );
    Test.stopTest();
    Map<String, Object> rejected = parseJson(secondRaw);
    System.assertEquals('DISPATCH_ALREADY_BOUND', rejected.get('code'));
  }

  @IsTest
  static void dispatchRejectionReleasesReservation() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('pi'),
      createOrg('pj')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> prep = prepare(
      comparison.Id,
      plan.Id,
      'DEPLOYMENT_EXECUTE'
    );
    String reservationId = (String) prep.get('reservationId');
    Integer reservationVersion = (Integer) prep.get('reservationVersion');

    Test.setMock(
      HttpCalloutMock.class,
      new AdmissionRouteMock(
        new Map<String, String>{
          '/api/deployment/validate/start' => JSON.serialize(
            new Map<String, Object>{ 'success' => false, 'message' => 'rejected' }
          )
        }
      )
    );
    Test.startTest();
    String raw = DeploymentAdmissionService.dispatchDeployWithCommittedAdmission(
      comparison.Id,
      plan.Id,
      reservationId,
      reservationVersion,
      REFRESH,
      INSTANCE,
      ORG_ID,
      PACKAGE_JSON
    );
    Test.stopTest();
    Map<String, Object> envelope = parseJson(raw);
    Map<String, Object> admission = (Map<String, Object>) envelope.get(
      'admissionReservation'
    );
    System.assertEquals(false, admission.get('dispatchAccepted'));
    System.assertEquals('RELEASED', admission.get('reservationState'));
  }

  @IsTest
  static void dispatchSourceValidationAccepted() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('pk'),
      createOrg('pl')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> prep = prepare(
      comparison.Id,
      plan.Id,
      'SOURCE_VALIDATION'
    );
    Test.setMock(
      HttpCalloutMock.class,
      new AdmissionRouteMock(
        new Map<String, String>{
          '/api/deployment/source-validation' => JSON.serialize(
            new Map<String, Object>{ 'success' => true, 'accepted' => true }
          )
        }
      )
    );
    Test.startTest();
    String raw =
      DeploymentAdmissionService.dispatchSourceValidationWithCommittedAdmission(
        comparison.Id,
        plan.Id,
        (String) prep.get('reservationId'),
        (Integer) prep.get('reservationVersion'),
        REFRESH,
        INSTANCE,
        ORG_ID,
        PACKAGE_JSON
      );
    Test.stopTest();
    Map<String, Object> envelope = parseJson(raw);
    System.assertEquals(true, envelope.get('success'));
  }

  @IsTest
  static void dispatchBoundDeployAttachesDeploymentId() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('pm'),
      createOrg('pn')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> prep = prepare(
      comparison.Id,
      plan.Id,
      'DEPLOYMENT_EXECUTE'
    );
    Test.setMock(
      HttpCalloutMock.class,
      new AdmissionRouteMock(
        new Map<String, String>{
          '/api/deployment/deploy/bound' => JSON.serialize(
            new Map<String, Object>{
              'success' => true,
              'boundDeploy' => new Map<String, Object>{
                'deploymentId' => 'async-deploy-9',
                'status' => 'RUNNING'
              }
            }
          )
        }
      )
    );
    Test.startTest();
    String raw =
      DeploymentAdmissionService.dispatchBoundDeployWithCommittedAdmission(
        comparison.Id,
        plan.Id,
        (String) prep.get('reservationId'),
        (Integer) prep.get('reservationVersion'),
        'prior-validation',
        REFRESH,
        INSTANCE,
        ORG_ID
      );
    Test.stopTest();
    Map<String, Object> envelope = parseJson(raw);
    Map<String, Object> admission = (Map<String, Object>) envelope.get(
      'admissionReservation'
    );
    System.assertEquals(2, admission.get('reservationVersion'));
    System.assertEquals(true, admission.get('dispatchAccepted'));
  }

  @IsTest
  static void authoritativeReleaseRetainsReservationUntilTerminal() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('po'),
      createOrg('pp')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> prep = prepare(
      comparison.Id,
      plan.Id,
      'DEPLOYMENT_VALIDATION'
    );
    String reservationId = (String) prep.get('reservationId');
    PublicationIntentPersistenceService.attachBackendOperationToReservation(
      comparison.Id,
      plan.Id,
      reservationId,
      1,
      'val-running'
    );
    Test.setMock(
      HttpCalloutMock.class,
      new AdmissionRouteMock(
        new Map<String, String>{
          '/api/deployment/validate/status/' => JSON.serialize(
            new Map<String, Object>{
              'success' => true,
              'validationId' => 'val-running',
              'status' => 'RUNNING'
            }
          )
        }
      )
    );
    Test.startTest();
    Map<String, Object> retained =
      DeploymentAdmissionService.releaseAdmissionAfterAuthoritativeAsyncStatus(
        comparison.Id,
        plan.Id,
        reservationId,
        2,
        'val-running'
      );
    Test.stopTest();
    System.assertEquals(true, retained.get('success'));
    System.assertEquals('NOT_TERMINAL', retained.get('code'));
  }

  @IsTest
  static void authoritativeReleaseOnCompletedTerminal() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('pq'),
      createOrg('pr')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> prep = prepare(
      comparison.Id,
      plan.Id,
      'DEPLOYMENT_VALIDATION'
    );
    String reservationId = (String) prep.get('reservationId');
    PublicationIntentPersistenceService.attachBackendOperationToReservation(
      comparison.Id,
      plan.Id,
      reservationId,
      1,
      'val-done'
    );
    Test.setMock(
      HttpCalloutMock.class,
      new AdmissionRouteMock(
        new Map<String, String>{
          '/api/deployment/validate/status/' => JSON.serialize(
            new Map<String, Object>{
              'success' => true,
              'validationId' => 'val-done',
              'status' => 'COMPLETED'
            }
          )
        }
      )
    );
    Test.startTest();
    Map<String, Object> released =
      DeploymentAdmissionService.releaseAdmissionAfterAuthoritativeAsyncStatus(
        comparison.Id,
        plan.Id,
        reservationId,
        2,
        'val-done'
      );
    Test.stopTest();
    System.assertEquals(
      true,
      released.get('success'),
      'release response code=' +
        String.valueOf(released.get('code')) +
        ' message=' +
        String.valueOf(released.get('message'))
    );
    Map<String, Object> hydration =
      PublicationIntentPersistenceService.readPublicationIntentHydration(
        comparison.Id,
        plan.Id
      );
    Map<String, Object> summary = (Map<String, Object>) hydration.get('hydration');
    Map<String, Object> reservation = (Map<String, Object>) summary.get(
      'deploymentReservation'
    );
    System.assertEquals('RELEASED', reservation.get('reservationState'));
  }

  @IsTest
  static void dispatchRejectsStaleReservationVersion() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('ps'),
      createOrg('pt')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> prep = prepare(
      comparison.Id,
      plan.Id,
      'DEPLOYMENT_VALIDATION'
    );
    Test.setMock(HttpCalloutMock.class, new AdmissionRouteMock(null));
    Test.startTest();
    String raw = DeploymentAdmissionService.dispatchValidationWithCommittedAdmission(
      comparison.Id,
      plan.Id,
      (String) prep.get('reservationId'),
      99,
      REFRESH,
      INSTANCE,
      ORG_ID,
      PACKAGE_JSON
    );
    Test.stopTest();
    System.assertEquals('STALE_RESERVATION_VERSION', parseJson(raw).get('code'));
  }

  @IsTest
  static void dispatchValidationCalloutFailureRetainsReservation() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('pw'),
      createOrg('px')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> prep = prepare(
      comparison.Id,
      plan.Id,
      'DEPLOYMENT_VALIDATION'
    );
    Test.setMock(HttpCalloutMock.class, new ThrowingCalloutMock());
    Test.startTest();
    String raw = DeploymentAdmissionService.dispatchValidationWithCommittedAdmission(
      comparison.Id,
      plan.Id,
      (String) prep.get('reservationId'),
      (Integer) prep.get('reservationVersion'),
      REFRESH,
      INSTANCE,
      ORG_ID,
      PACKAGE_JSON
    );
    Test.stopTest();
    Map<String, Object> envelope = parseJson(raw);
    System.assertEquals(false, envelope.get('success'));
    System.assertEquals(true, envelope.get('dispatchUncertainty'));
    System.assertEquals(
      'VALIDATION_CALLOUT_UNCERTAIN',
      envelope.get('code')
    );
    Object admissionRaw = envelope.get('admissionReservation');
    System.assertNotEquals(
      null,
      admissionRaw,
      'admissionReservation missing from uncertain dispatch response'
    );
    Map<String, Object> admission = (Map<String, Object>) admissionRaw;
    System.assertEquals('RESERVED', admission.get('reservationState'));
    Map<String, Object> hydration =
      PublicationIntentPersistenceService.readPublicationIntentHydration(
        comparison.Id,
        plan.Id
      );
    Map<String, Object> summary = (Map<String, Object>) hydration.get('hydration');
    Map<String, Object> reservation = (Map<String, Object>) summary.get(
      'deploymentReservation'
    );
    System.assertEquals(
      'RESERVED',
      reservation.get('reservationState'),
      'persisted reservation must remain active after uncertain callout'
    );
  }

  @IsTest
  static void authoritativeReleaseRejectsMismatchedValidationId() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('py'),
      createOrg('pz')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> prep = prepare(
      comparison.Id,
      plan.Id,
      'DEPLOYMENT_VALIDATION'
    );
    String reservationId = (String) prep.get('reservationId');
    PublicationIntentPersistenceService.attachBackendOperationToReservation(
      comparison.Id,
      plan.Id,
      reservationId,
      1,
      'val-expected'
    );
    Test.setMock(
      HttpCalloutMock.class,
      new AdmissionRouteMock(
        new Map<String, String>{
          '/api/deployment/validate/status/' => JSON.serialize(
            new Map<String, Object>{
              'success' => true,
              'validationId' => 'val-other',
              'status' => 'COMPLETED'
            }
          )
        }
      )
    );
    Test.startTest();
    Map<String, Object> result =
      DeploymentAdmissionService.releaseAdmissionAfterAuthoritativeAsyncStatus(
        comparison.Id,
        plan.Id,
        reservationId,
        2,
        'val-expected'
      );
    Test.stopTest();
    System.assertEquals('ASYNC_OPERATION_MISMATCH', result.get('code'));
  }

  @IsTest
  static void hydrationIncludesReservationAfterPrepare() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('pu'),
      createOrg('pv')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> prep = prepare(
      comparison.Id,
      plan.Id,
      'DEPLOYMENT_VALIDATION'
    );
    Map<String, Object> hydration =
      PublicationIntentPersistenceService.readPublicationIntentHydration(
        comparison.Id,
        plan.Id
      );
    Map<String, Object> summary = (Map<String, Object>) hydration.get('hydration');
    Map<String, Object> reservation = (Map<String, Object>) summary.get(
      'deploymentReservation'
    );
    System.assertEquals(prep.get('reservationId'), reservation.get('reservationId'));
    System.assertEquals('RESERVED', reservation.get('reservationState'));
  }
}