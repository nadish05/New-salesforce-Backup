/**
 * B5-C3 durable publication intent persistence tests.
 */
@IsTest
private class PublicationIntentPersistenceServiceTest {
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
      Name = 'Comparison',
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

  private static String createIntentRequest(
    Metadata_Comparison__c comparison,
    Deployment_Plan__c plan,
    String mergeKind,
    String operationType,
    String sessionId,
    Map<String, Object> extra
  ) {
    Map<String, Object> body = new Map<String, Object>{
      'comparisonId' => comparison.Id,
      'deploymentPlanId' => plan.Id,
      'destinationOrgId' => comparison.Destination_Org__c,
      'mergeKind' => mergeKind,
      'operationType' => operationType,
      'mergeSessionId' => sessionId,
      'repoUrl' => 'https://github.com/example/repo',
      'sourceBranch' => 'feature/x',
      'destinationBranch' => 'main',
      'expectedSessionRevision' => 3
    };
    if (mergeKind == 'APEX' && operationType == 'PUBLISH') {
      body.put('metadataNames', new List<String>{ 'Foo' });
    }
    if (extra != null) {
      body.putAll(extra);
    }
    return JSON.serialize(body);
  }

  @IsTest
  static void createsIntentWithPersistenceAcknowledgement() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s1'),
      createOrg('d1')
    );
    Deployment_Plan__c plan = createPlan(comparison);

    Test.startTest();
    Map<String, Object> result = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'LWC',
        'PUBLISH',
        'lwc-session-1',
        null
      )
    );
    Test.stopTest();

    System.assertEquals(true, result.get('success'));
    System.assertNotEquals(null, result.get('intentId'));
    System.assertEquals(1, result.get('intentVersion'));
    System.assertEquals('INTENT_SAVED', result.get('intentState'));

    Deployment_Plan__c stored = [
      SELECT Latest_Review_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :plan.Id
    ];
    System.assert(String.isNotBlank(stored.Latest_Review_JSON__c));
    System.assert(
      stored.Latest_Review_JSON__c.contains(
        PublicationIntentPersistenceService.REVIEW_SIDECAR_KEY
      )
    );
  }

  @IsTest
  static void rejectsUnauthorizedPlanAndScopeMismatches() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s2'),
      createOrg('d2')
    );
    Metadata_Comparison__c otherComparison = createComparison(
      createOrg('s3'),
      createOrg('d3')
    );
    Deployment_Plan__c plan = createPlan(comparison);

    Map<String, Object> wrongComparison = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        otherComparison,
        plan,
        'LWC',
        'PUBLISH',
        'sess',
        null
      )
    );
    System.assertEquals(false, wrongComparison.get('success'));
    System.assertEquals('SCOPE_MISMATCH', wrongComparison.get('code'));

    Connected_Org__c wrongDest = createOrg('wrong');
    Map<String, Object> wrongDestResult = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'LWC',
        'PUBLISH',
        'sess',
        new Map<String, Object>{ 'destinationOrgId' => wrongDest.Id }
      )
    );
    System.assertEquals(false, wrongDestResult.get('success'));
    System.assertEquals(
      'DESTINATION_SCOPE_MISMATCH',
      wrongDestResult.get('code')
    );

    Map<String, Object> missingPlan = PublicationIntentPersistenceService.createPublicationIntent(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => 'a00000000000000AAA',
          'destinationOrgId' => comparison.Destination_Org__c,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'sess',
          'expectedSessionRevision' => 1
        }
      )
    );
    System.assertEquals(false, missingPlan.get('success'));
  }

  @IsTest
  static void rejectsInvalidOperationMergeKindAndMissingIdentity() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s4'),
      createOrg('d4')
    );
    Deployment_Plan__c plan = createPlan(comparison);

    Map<String, Object> badKind = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'BAD',
        'PUBLISH',
        'sess',
        null
      )
    );
    System.assertEquals('INVALID_MERGE_KIND', badKind.get('code'));

    Map<String, Object> badOp = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'LWC',
        'RESET',
        'sess',
        null
      )
    );
    System.assertEquals('INVALID_OPERATION_TYPE', badOp.get('code'));

    Map<String, Object> missingSession = PublicationIntentPersistenceService.createPublicationIntent(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'destinationOrgId' => comparison.Destination_Org__c,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'expectedSessionRevision' => 1
        }
      )
    );
    System.assertEquals('MISSING_SESSION', missingSession.get('code'));
  }

  @IsTest
  static void lwcUnresolvedIntentBlocksApexIntent() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s5b'),
      createOrg('d5b')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    System.assertEquals(
      true,
      PublicationIntentPersistenceService.createPublicationIntent(
        createIntentRequest(
          comparison,
          plan,
          'LWC',
          'PUBLISH',
          'lwc-sess',
          null
        )
      )
        .get('success')
    );
    Map<String, Object> apexAttempt = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'APEX',
        'PUBLISH',
        'apex-sess',
        new Map<String, Object>{
          'metadataNames' => new List<String>{ 'Foo' }
        }
      )
    );
    System.assertEquals(false, apexAttempt.get('success'));
    System.assertEquals(
      'CONFLICTING_UNRESOLVED_INTENT',
      apexAttempt.get('code')
    );
  }

  @IsTest
  static void clientCannotSetTerminalStateDirectly() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s5c'),
      createOrg('d5c')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> created = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'LWC',
        'PUBLISH',
        'sess',
        null
      )
    );
    Map<String, Object> blocked = PublicationIntentPersistenceService.applyPublicationIntentProgress(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => created.get('intentId'),
          'intentVersion' => 1,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'sess',
          'intentState' => 'PUBLICATION_CONFIRMED',
          'backendOperationId' => 'op',
          'outcomeClassification' => 'CONFIRMED_PUBLICATION'
        }
      )
    );
    System.assertEquals('CLIENT_TERMINAL_FORBIDDEN', blocked.get('code'));
  }

  @IsTest
  static void rejectsConflictingAndDuplicateIntents() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s5'),
      createOrg('d5')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    String intentId = '11111111111111111111111111111111';
    String request = createIntentRequest(
      comparison,
      plan,
      'LWC',
      'PUBLISH',
      'sess-1',
      new Map<String, Object>{ 'intentId' => intentId }
    );
    System.assertEquals(
      true,
      PublicationIntentPersistenceService.createPublicationIntent(request)
        .get('success')
    );

    Map<String, Object> duplicate = PublicationIntentPersistenceService.createPublicationIntent(
      request
    );
    System.assertEquals('DUPLICATE_INTENT_ID', duplicate.get('code'));

    Map<String, Object> conflict = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'LWC',
        'PUBLISH',
        'sess-2',
        null
      )
    );
    System.assertEquals('CONFLICTING_UNRESOLVED_INTENT', conflict.get('code'));
  }

  @IsTest
  static void applyProgressRequiresExactIdentityAndVersion() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s6'),
      createOrg('d6')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> created = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'LWC',
        'PUBLISH',
        'sess-a',
        null
      )
    );
    String intentId = (String) created.get('intentId');

    Map<String, Object> stale = PublicationIntentPersistenceService.applyPublicationIntentProgress(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => intentId,
          'intentVersion' => 99,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'sess-a',
          'intentState' => 'BACKEND_IN_PROGRESS',
          'backendOperationId' => 'op-1'
        }
      )
    );
    System.assertEquals('STALE_INTENT_VERSION', stale.get('code'));

    Map<String, Object> wrongSession = PublicationIntentPersistenceService.applyPublicationIntentProgress(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => intentId,
          'intentVersion' => 1,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'other-session',
          'intentState' => 'BACKEND_IN_PROGRESS',
          'backendOperationId' => 'op-1'
        }
      )
    );
    System.assertEquals('IDENTITY_MISMATCH', wrongSession.get('code'));

    Map<String, Object> clientTerminal = PublicationIntentPersistenceService.applyPublicationIntentProgress(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => intentId,
          'intentVersion' => 1,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'sess-a',
          'intentState' => 'FULLY_RECONCILED',
          'backendOperationId' => 'op-1'
        }
      )
    );
    System.assertEquals('CLIENT_TERMINAL_FORBIDDEN', clientTerminal.get('code'));

    Map<String, Object> illegalTransition = PublicationIntentPersistenceService.applyPublicationIntentProgress(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => intentId,
          'intentVersion' => 1,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'sess-a',
          'intentState' => 'INTENT_SAVED',
          'backendOperationId' => 'op-1'
        }
      )
    );
    System.assertEquals('INVALID_STATE_TRANSITION', illegalTransition.get('code'));

    Map<String, Object> noEvidence = PublicationIntentPersistenceService.applyPublicationIntentProgress(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => intentId,
          'intentVersion' => 1,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'sess-a',
          'intentState' => 'BACKEND_IN_PROGRESS'
        }
      )
    );
    System.assertEquals('INSUFFICIENT_EVIDENCE', noEvidence.get('code'));

    Map<String, Object> progressed = PublicationIntentPersistenceService.applyPublicationIntentProgress(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => intentId,
          'intentVersion' => 1,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'sess-a',
          'intentState' => 'BACKEND_IN_PROGRESS',
          'backendOperationId' => 'op-1',
          'operationAttempt' => 1
        }
      )
    );
    System.assertEquals(true, progressed.get('success'));
    System.assertEquals(2, progressed.get('intentVersion'));
    System.assertEquals(
      false,
      PublicationIntentPersistenceService.applyPublicationIntentProgress(
        JSON.serialize(
          new Map<String, Object>{
            'comparisonId' => comparison.Id,
            'deploymentPlanId' => plan.Id,
            'intentId' => intentId,
            'intentVersion' => 1,
            'mergeKind' => 'LWC',
            'operationType' => 'PUBLISH',
            'mergeSessionId' => 'sess-a',
            'intentState' => 'PUBLICATION_CONFIRMED',
            'backendOperationId' => 'op-1',
            'outcomeClassification' => 'PUBLISHED'
          }
        )
      )
      .get('success')
    );
  }

  @IsTest
  static void clientCannotMarkFullyReconciled() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s7'),
      createOrg('d7')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> created = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'LWC',
        'PUBLISH',
        'sess',
        null
      )
    );
    String intentId = (String) created.get('intentId');
    PublicationIntentPersistenceService.applyPublicationIntentProgress(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => intentId,
          'intentVersion' => 1,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'sess',
          'intentState' => 'BACKEND_IN_PROGRESS',
          'backendOperationId' => 'op'
        }
      )
    );
    Map<String, Object> reconcileAttempt = PublicationIntentPersistenceService.applyPublicationIntentProgress(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => intentId,
          'intentVersion' => 2,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'sess',
          'intentState' => 'FULLY_RECONCILED',
          'backendOperationId' => 'op'
        }
      )
    );
    System.assertEquals('CLIENT_TERMINAL_FORBIDDEN', reconcileAttempt.get('code'));
  }

  @IsTest
  static void reviewAndParticipationSavesPreserveUnresolvedIntent() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s8'),
      createOrg('d8')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'LWC',
        'PUBLISH',
        'sess',
        null
      )
    );

    String participationPayload = JSON.serialize(
      new Map<String, Object>{
        'deploymentReview' => new List<Object>(),
        '_stage4MergeParticipation' => new Map<String, Object>{
          'version' => 1,
          'scopeKey' => 'scope',
          'mergePhaseStatus' => 'IN_PROGRESS',
          'lwcMergePhaseStatus' => 'IN_PROGRESS'
        }
      }
    );
    System.assertEquals(
      true,
      DeploymentPlanController.saveLatestReviewSnapshot(
        plan.Id,
        participationPayload,
        'PARTICIPATION'
      )
      .get('success')
    );

    String reviewPayload = JSON.serialize(
      new Map<String, Object>{
        'deploymentReview' => new List<Object>{
          new Map<String, Object>{ 'metadataName' => 'X', 'status' => 'Ready' }
        },
        'overallStatus' => 'Ready'
      }
    );
    System.assertEquals(
      true,
      DeploymentPlanController.saveLatestReviewSnapshot(
        plan.Id,
        reviewPayload,
        'COMPLETED'
      )
      .get('success')
    );

    Map<String, Object> hydration = PublicationIntentPersistenceService.readPublicationIntentHydration(
      comparison.Id,
      plan.Id
    );
    System.assertEquals(true, hydration.get('hasSidecar'));
    Map<String, Object> summary = (Map<String, Object>) hydration.get('hydration');
    System.assertEquals(true, summary.get('hasUnresolvedIntent'));
  }

  private static String diagnosticResponse(Map<String, Object> response) {
    return 'code=' +
      String.valueOf(response.get('code')) +
      ' message=' +
      String.valueOf(response.get('message')) +
      ' success=' +
      String.valueOf(response.get('success'));
  }

  private static Integer progressApexBackend(
    Metadata_Comparison__c comparison,
    Deployment_Plan__c plan,
    String intentId,
    Integer intentVersion,
    String sessionId,
    String backendOperationId
  ) {
    Map<String, Object> progressed = PublicationIntentPersistenceService.applyPublicationIntentProgress(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => intentId,
          'intentVersion' => intentVersion,
          'mergeKind' => 'APEX',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => sessionId,
          'intentState' => 'BACKEND_IN_PROGRESS',
          'backendOperationId' => backendOperationId
        }
      )
    );
    System.assertEquals(
      true,
      progressed.get('success'),
      'BACKEND_IN_PROGRESS: ' + diagnosticResponse(progressed)
    );
    return (Integer) progressed.get('intentVersion');
  }

  private static Integer authoritativeNoMutationProven(
    Metadata_Comparison__c comparison,
    Deployment_Plan__c plan,
    String intentId,
    Integer intentVersion,
    String sessionId,
    String backendOperationId
  ) {
    Map<String, Object> result =
      PublicationIntentPersistenceService.applyAuthoritativeIntentState(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => intentId,
          'intentVersion' => intentVersion,
          'mergeKind' => 'APEX',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => sessionId
        },
        new Map<String, Object>{
          'backendOperationId' => backendOperationId,
          'outcomeClassification' => 'NO_CHANGE'
        },
        PublicationIntentPersistenceService.STATE_NO_MUTATION_PROVEN
      );
    System.assertEquals(
      true,
      result.get('success'),
      'NO_MUTATION_PROVEN: ' + diagnosticResponse(result)
    );
    return (Integer) result.get('intentVersion');
  }

  private static Integer authoritativeIntentVersion(
    Id comparisonId,
    Id planId,
    String intentId
  ) {
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparisonId,
        planId,
        intentId
      );
    System.assertEquals(
      true,
      built.get('success'),
      'buildCorrelation: ' + diagnosticResponse(built)
    );
    Map<String, Object> correlation = (Map<String, Object>) built.get(
      'correlation'
    );
    return (Integer) correlation.get('intentVersion');
  }

  @IsTest
  static void apexPartialEvidenceAndRevertPreserveHistory() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s9'),
      createOrg('d9')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> first = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'APEX',
        'PUBLISH',
        'apex-sess',
        new Map<String, Object>{
          'metadataNames' => new List<String>{ 'ClassA' }
        }
      )
    );
    System.assertEquals(
      true,
      first.get('success'),
      'first publish create: ' + diagnosticResponse(first)
    );
    String firstId = (String) first.get('intentId');
    Integer firstVersion = authoritativeIntentVersion(
      comparison.Id,
      plan.Id,
      firstId
    );
    firstVersion = progressApexBackend(
      comparison,
      plan,
      firstId,
      firstVersion,
      'apex-sess',
      'op-a'
    );
    firstVersion = authoritativeNoMutationProven(
      comparison,
      plan,
      firstId,
      firstVersion,
      'apex-sess',
      'op-a'
    );

    Map<String, Object> second = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'APEX',
        'PUBLISH',
        'apex-sess',
        new Map<String, Object>{
          'metadataNames' => new List<String>{ 'ClassB' }
        }
      )
    );
    System.assertEquals(
      true,
      second.get('success'),
      'second publish create: ' + diagnosticResponse(second)
    );
    String secondId = (String) second.get('intentId');
    Integer secondVersion = authoritativeIntentVersion(
      comparison.Id,
      plan.Id,
      secondId
    );
    secondVersion = progressApexBackend(
      comparison,
      plan,
      secondId,
      secondVersion,
      'apex-sess',
      'op-b'
    );
    secondVersion = authoritativeNoMutationProven(
      comparison,
      plan,
      secondId,
      secondVersion,
      'apex-sess',
      'op-b'
    );

    Map<String, Object> revert = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'APEX',
        'REVERT',
        'apex-sess',
        new Map<String, Object>{
          'publishedCommitSha' => 'abc123'
        }
      )
    );
    System.assertEquals(
      true,
      revert.get('success'),
      'revert create: ' + diagnosticResponse(revert)
    );

    Deployment_Plan__c stored = [
      SELECT Latest_Review_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :plan.Id
    ];
    System.assert(stored.Latest_Review_JSON__c.contains('apexOperationEvidence'));
    System.assert(stored.Latest_Review_JSON__c.contains('ClassA'));
  }

  @IsTest
  static void legacyPlanReadAndManifestFieldIndependent() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s10'),
      createOrg('d10')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    update new Deployment_Plan__c(
      Id = plan.Id,
      Latest_Review_JSON__c = JSON.serialize(
        new Map<String, Object>{
          'deploymentReview' => new List<Object>(),
          'overallStatus' => 'Ready'
        }
      ),
      LWC_Merge_Manifest_JSON__c = '{"schemaVersion":1}'
    );

    Map<String, Object> hydration = PublicationIntentPersistenceService.readPublicationIntentHydration(
      comparison.Id,
      plan.Id
    );
    System.assertEquals(true, hydration.get('success'));
    Map<String, Object> summary = (Map<String, Object>) hydration.get('hydration');
    System.assertEquals(true, summary.get('legacyPlan'));
    System.assertEquals(false, summary.get('hasUnresolvedIntent'));
  }

  @IsTest
  static void reservationPrimitivesPersistAndRelease() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s11'),
      createOrg('d11')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> created = PublicationIntentPersistenceService.createDeploymentAdmissionReservation(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'operationChannel' => 'DEPLOYMENT_VALIDATION',
          'ownerClientId' => 'tab-1'
        }
      )
    );
    System.assertEquals(true, created.get('success'));
    String reservationId = (String) created.get('reservationId');

    Map<String, Object> intentBlocked = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'LWC',
        'PUBLISH',
        'sess',
        null
      )
    );
    System.assertEquals('RESERVATION_CONFLICT', intentBlocked.get('code'));

    Map<String, Object> released = PublicationIntentPersistenceService.releaseDeploymentAdmissionReservation(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'reservationId' => reservationId,
          'reservationVersion' => 1
        }
      )
    );
    System.assertEquals(true, released.get('success'));
  }

  @IsTest
  static void unknownOutcomeRemainsUnresolved() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s12'),
      createOrg('d12')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> created = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'LWC',
        'PUBLISH',
        'sess',
        null
      )
    );
    String intentId = (String) created.get('intentId');
    PublicationIntentPersistenceService.applyPublicationIntentProgress(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => intentId,
          'intentVersion' => 1,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'sess',
          'intentState' => 'OUTCOME_UNCERTAIN',
          'backendOperationId' => 'op-uncertain',
          'outcomeClassification' => 'UNKNOWN'
        }
      )
    );
    Map<String, Object> hydration = PublicationIntentPersistenceService.readPublicationIntentHydration(
      comparison.Id,
      plan.Id
    );
    Map<String, Object> summary = (Map<String, Object>) hydration.get('hydration');
    System.assertEquals(true, summary.get('hasUnresolvedIntent'));
  }

  @IsTest
  static void assertCommittedReservationRejectsDispatchAlreadyBound() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s13'),
      createOrg('d13')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> created =
      PublicationIntentPersistenceService.createDeploymentAdmissionReservation(
        JSON.serialize(
          new Map<String, Object>{
            'comparisonId' => comparison.Id,
            'deploymentPlanId' => plan.Id,
            'operationChannel' => 'DEPLOYMENT_VALIDATION',
            'ownerClientId' => 'client'
          }
        )
      );
    String reservationId = (String) created.get('reservationId');
    PublicationIntentPersistenceService.attachBackendOperationToReservation(
      comparison.Id,
      plan.Id,
      reservationId,
      1,
      'async-1'
    );
    Map<String, Object> blocked =
      PublicationIntentPersistenceService.assertCommittedAdmissionReservation(
        comparison.Id,
        plan.Id,
        reservationId,
        2,
        'DEPLOYMENT_VALIDATION'
      );
    System.assertEquals('DISPATCH_ALREADY_BOUND', blocked.get('code'));
  }

  @IsTest
  static void buildCorrelationReturnsAuthoritativeIdentity() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s14'),
      createOrg('d14')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> created = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'LWC',
        'PUBLISH',
        'sess-corr',
        null
      )
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        (String) created.get('intentId')
      );
    System.assertEquals(true, built.get('success'));
    Map<String, Object> correlation = (Map<String, Object>) built.get(
      'correlation'
    );
    System.assertEquals('sess-corr', correlation.get('mergeSessionId'));
    System.assertEquals('LWC', correlation.get('mergeKind'));
  }

  @IsTest
  static void authoritativeApplyEnforcesVersionAndTransition() {
    Metadata_Comparison__c comparison = createComparison(
      createOrg('s15'),
      createOrg('d15')
    );
    Deployment_Plan__c plan = createPlan(comparison);
    Map<String, Object> created = PublicationIntentPersistenceService.createPublicationIntent(
      createIntentRequest(
        comparison,
        plan,
        'LWC',
        'PUBLISH',
        'sess-auth',
        null
      )
    );
    String intentId = (String) created.get('intentId');
    Map<String, Object> stale =
      PublicationIntentPersistenceService.applyAuthoritativeIntentState(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => intentId,
          'intentVersion' => 99,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'sess-auth'
        },
        new Map<String, Object>(),
        PublicationIntentPersistenceService.STATE_NO_MUTATION_PROVEN
      );
    System.assertEquals('STALE_INTENT_VERSION', stale.get('code'));
  }
}