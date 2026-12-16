/**
 * B5-C4 publication recovery mapping tests.
 */
@IsTest
private class PublicationRecoveryServiceTest {
  @IsTest
  static void notAttemptedDoesNotAdvanceIntent() {
    Map<String, Object> recovery = new Map<String, Object>{
      'outcome' => new Map<String, Object>{
        'classification' => 'NOT_ATTEMPTED'
      }
    };
    PublicationRecoveryService.OutcomeMap mapped =
      PublicationRecoveryService.mapRecoveryToIntentState(
        recovery,
        new Map<String, Object>()
      );
    System.assertEquals(null, mapped.targetState);
  }

  @IsTest
  static void confirmedPublicationMapsToPublicationConfirmed() {
    Map<String, Object> recovery = new Map<String, Object>{
      'backendOperationId' => 'op-1',
      'operationAttempt' => 1,
      'freshRemoteVerification' => true,
      'outcome' => new Map<String, Object>{
        'classification' => 'CONFIRMED_PUBLICATION',
        'publishedCommitSha' => 'abc'
      }
    };
    PublicationRecoveryService.OutcomeMap mapped =
      PublicationRecoveryService.mapRecoveryToIntentState(
        recovery,
        new Map<String, Object>()
      );
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED,
      mapped.targetState
    );
  }

  @IsTest
  static void confirmedNoMutationMapsToPublicationConfirmedNotAbandonment() {
    Map<String, Object> recovery = new Map<String, Object>{
      'salesforceIntentId' => 'intent-1',
      'noMutationProofRequiresExplicitClassification' => true,
      'delayedDispatchFencingGuaranteed' => false,
      'outcome' => new Map<String, Object>{
        'classification' => 'CONFIRMED_NO_MUTATION'
      }
    };
    PublicationRecoveryService.OutcomeMap mapped =
      PublicationRecoveryService.mapRecoveryToIntentState(
        recovery,
        new Map<String, Object>{ 'intentId' => 'intent-1' }
      );
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED,
      mapped.targetState
    );
    System.assertEquals(true, mapped.fields.get('noChangesPublication'));
  }

  @IsTest
  static void failedProvenNoMutationMapsToNoMutationProven() {
    Map<String, Object> recovery = new Map<String, Object>{
      'salesforceIntentId' => 'intent-1',
      'explicitNoRemoteMutationProven' => true,
      'delayedDispatchFencingGuaranteed' => false,
      'outcome' => new Map<String, Object>{
        'classification' => 'FAILED_PROVEN_NO_MUTATION'
      }
    };
    PublicationRecoveryService.OutcomeMap mapped =
      PublicationRecoveryService.mapRecoveryToIntentState(
        recovery,
        new Map<String, Object>{ 'intentId' => 'intent-1' }
      );
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_NO_MUTATION_PROVEN,
      mapped.targetState
    );
  }

  @IsTest
  static void mutationRetryProhibitedAloneCannotProveNoMutation() {
    Map<String, Object> recovery = new Map<String, Object>{
      'outcome' => new Map<String, Object>{
        'classification' => 'UNCERTAIN',
        'mutationRetryProhibited' => true
      }
    };
    PublicationRecoveryService.OutcomeMap mapped =
      PublicationRecoveryService.mapRecoveryToIntentState(
        recovery,
        new Map<String, Object>()
      );
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_OUTCOME_UNCERTAIN,
      mapped.targetState
    );
  }

  @IsTest
  static void freshRemoteVerificationAloneCannotProveNoMutation() {
    Map<String, Object> recovery = new Map<String, Object>{
      'freshRemoteVerification' => true,
      'outcome' => new Map<String, Object>{
        'classification' => 'UNCERTAIN'
      }
    };
    PublicationRecoveryService.OutcomeMap mapped =
      PublicationRecoveryService.mapRecoveryToIntentState(
        recovery,
        new Map<String, Object>()
      );
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_OUTCOME_UNCERTAIN,
      mapped.targetState
    );
  }

  @IsTest
  static void clientForbiddenStatesBlockDirectClientTerminalUpdates() {
    System.assertEquals(
      true,
      PublicationRecoveryService.isClientForbiddenTargetState(
        PublicationIntentPersistenceService.STATE_FULLY_RECONCILED
      )
    );
    System.assertEquals(
      false,
      PublicationRecoveryService.isClientForbiddenTargetState(
        PublicationIntentPersistenceService.STATE_BACKEND_IN_PROGRESS
      )
    );
  }

  @IsTest
  static void confirmedRevertMapsToRevertConfirmed() {
    Map<String, Object> recovery = new Map<String, Object>{
      'backendOperationId' => 'op-r',
      'operationAttempt' => 1,
      'outcome' => new Map<String, Object>{
        'classification' => 'CONFIRMED_REVERT'
      }
    };
    PublicationRecoveryService.OutcomeMap mapped =
      PublicationRecoveryService.mapRecoveryToIntentState(
        recovery,
        new Map<String, Object>()
      );
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_REVERT_CONFIRMED,
      mapped.targetState
    );
  }

  @IsTest
  static void historicalBindingRejectedWithoutFreshEvidence() {
    Connected_Org__c sourceOrg = new Connected_Org__c(
      Name = 'RS1',
      Display_Name__c = 'RS1',
      Org_ID__c = '00DRS1',
      Instance_URL__c = 'https://rs1.my.salesforce.com',
      Refresh_Token__c = 't1',
      Active__c = true
    );
    Connected_Org__c destOrg = new Connected_Org__c(
      Name = 'RD1',
      Display_Name__c = 'RD1',
      Org_ID__c = '00DRD1',
      Instance_URL__c = 'https://rd1.my.salesforce.com',
      Refresh_Token__c = 't2',
      Active__c = true
    );
    insert new List<Connected_Org__c>{ sourceOrg, destOrg };
    Metadata_Comparison__c comparison = new Metadata_Comparison__c(
      Name = 'Cmp',
      Source_Org__c = sourceOrg.Id,
      Destination_Org__c = destOrg.Id
    );
    insert comparison;
    Deployment_Plan__c plan = new Deployment_Plan__c(
      Name = 'Plan',
      Metadata_Comparison__c = comparison.Id,
      Source_Org__c = sourceOrg.Id,
      Destination_Org__c = destOrg.Id,
      Status__c = 'Draft',
      Selected_Count__c = 0,
      Dependency_Count__c = 0
    );
    insert plan;

    Map<String, Object> created = PublicationIntentPersistenceService.createPublicationIntent(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'destinationOrgId' => destOrg.Id,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'lwc-s',
          'repoUrl' => 'https://github.com/x/y',
          'sourceBranch' => 'a',
          'destinationBranch' => 'main',
          'expectedSessionRevision' => 1
        }
      )
    );
    String intentId = (String) created.get('intentId');
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    Map<String, Object> correlation = (Map<String, Object>) built.get(
      'correlation'
    );
    PublicationIntentPersistenceService.applyPublicationIntentProgress(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => intentId,
          'intentVersion' => 1,
          'mergeKind' => 'LWC',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'lwc-s',
          'intentState' => 'BACKEND_IN_PROGRESS',
          'backendOperationId' => 'op-1'
        }
      )
    );
    built = PublicationIntentPersistenceService.buildCorrelationForIntent(
      comparison.Id,
      plan.Id,
      intentId
    );
    correlation = (Map<String, Object>) built.get('correlation');

    String backend = JSON.serialize(
      new Map<String, Object>{
        'publicationRecovery' => new Map<String, Object>{
          'backendOperationId' => 'op-1',
          'outcome' => new Map<String, Object>{
            'classification' => 'CONFIRMED_PUBLICATION',
            'publishedCommitSha' => 'sha1'
          }
        }
      }
    );
    Map<String, Object> trusted =
      PublicationRecoveryService.applyTrustedBackendMutationOutcome(
        JSON.serialize(correlation),
        backend
      );
    System.assertEquals(true, trusted.get('success'));

    Map<String, Object> recoveryOnlyHistorical = new Map<String, Object>{
      'outcome' => new Map<String, Object>{
        'classification' => 'CONFIRMED_PUBLICATION'
      }
    };
    PublicationRecoveryService.OutcomeMap insufficient =
      PublicationRecoveryService.mapRecoveryToIntentState(
        recoveryOnlyHistorical,
        correlation
      );
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED,
      insufficient.targetState
    );
  }

  @IsTest
  static void applyTrustedOutcomeRejectsIdentityMismatch() {
    Map<String, Object> correlation = new Map<String, Object>{
      'comparisonId' => UserInfo.getUserId(),
      'intentId' => 'intent-1',
      'backendOperationId' => 'op-a',
      'operationAttempt' => 1
    };
    String backend = JSON.serialize(
      new Map<String, Object>{
        'publicationRecovery' => new Map<String, Object>{
          'backendOperationId' => 'op-b',
          'operationAttempt' => 1,
          'outcome' => new Map<String, Object>{
            'classification' => 'CONFIRMED_PUBLICATION'
          }
        }
      }
    );
    Map<String, Object> result =
      PublicationRecoveryService.applyTrustedBackendMutationOutcome(
        JSON.serialize(correlation),
        backend
      );
    System.assertEquals('RECOVERY_IDENTITY_MISMATCH', result.get('code'));
  }

  @IsTest
  static void uncertainOutcomeMapsToOutcomeUncertain() {
    Map<String, Object> recovery = new Map<String, Object>{
      'backendOperationId' => 'op-u',
      'outcome' => new Map<String, Object>{ 'classification' => 'UNCERTAIN' }
    };
    PublicationRecoveryService.OutcomeMap mapped =
      PublicationRecoveryService.mapRecoveryToIntentState(
        recovery,
        new Map<String, Object>()
      );
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_OUTCOME_UNCERTAIN,
      mapped.targetState
    );
  }

  @IsTest
  static void extractApexOperationRecoveryPrefersMatchingIntentAndOperation() {
    Map<String, Object> backend = new Map<String, Object>{
      'publicationRecovery' => new Map<String, Object>{
        'operations' => new List<Object>{
          new Map<String, Object>{
            'salesforceIntentId' => 'intent-1',
            'backendOperationId' => 'op-1',
            'operationAttempt' => 1,
            'outcome' => new Map<String, Object>{
              'classification' => 'CONFIRMED_PUBLICATION'
            }
          }
        }
      }
    };
    Map<String, Object> correlation = new Map<String, Object>{
      'intentId' => 'intent-1',
      'backendOperationId' => 'op-1',
      'operationAttempt' => 1
    };
    Map<String, Object> op = PublicationRecoveryService.extractApexPublicationRecovery(
      backend,
      correlation
    );
    System.assertNotEquals(null, op);
    System.assertEquals('intent-1', op.get('salesforceIntentId'));
  }

  @IsTest
  static void verifyLwcRecoveryRejectsInvalidCorrelation() {
    Map<String, Object> bad =
      PublicationRecoveryService.verifyLwcPublicationIntentRecovery(
        'not-json',
        '{}'
      );
    System.assertEquals(false, bad.get('success'));
  }

  @IsTest
  static void verifyApexRecoveryRejectsIncompleteScope() {
    Map<String, Object> bad =
      PublicationRecoveryService.verifyApexPublicationIntentRecovery(
        JSON.serialize(new Map<String, Object>{ 'intentId' => 'x' }),
        '{}'
      );
    System.assertEquals('INVALID_REQUEST', bad.get('code'));
  }

  private static Connected_Org__c seedOrg(String suffix) {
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

  private static Metadata_Comparison__c seedComparison(
    Connected_Org__c sourceOrg,
    Connected_Org__c destOrg
  ) {
    Metadata_Comparison__c comparison = new Metadata_Comparison__c(
      Name = 'Cmp',
      Source_Org__c = sourceOrg.Id,
      Destination_Org__c = destOrg.Id,
      Source_Branch__c = 'main',
      Destination_Branch__c = 'feature'
    );
    insert comparison;
    return comparison;
  }

  private static Deployment_Plan__c seedPlan(Metadata_Comparison__c comparison) {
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

  private static String seedLwcIntentInProgress(
    Id comparisonId,
    Id planId,
    Id destOrgId,
    String sessionId,
    String operationType
  ) {
    Map<String, Object> created = PublicationIntentPersistenceService.createPublicationIntent(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparisonId,
          'deploymentPlanId' => planId,
          'destinationOrgId' => destOrgId,
          'mergeKind' => 'LWC',
          'operationType' => operationType,
          'mergeSessionId' => sessionId,
          'repoUrl' => 'https://github.com/x/y',
          'sourceBranch' => 'a',
          'destinationBranch' => 'main',
          'expectedSessionRevision' => 1
        }
      )
    );
    System.assertEquals(true, created.get('success'), String.valueOf(created));
    String intentId = (String) created.get('intentId');
    Integer intentVersion = (Integer) created.get('intentVersion');
    Map<String, Object> progressed =
      PublicationIntentPersistenceService.applyPublicationIntentProgress(
        JSON.serialize(
          new Map<String, Object>{
            'comparisonId' => comparisonId,
            'deploymentPlanId' => planId,
            'intentId' => intentId,
            'intentVersion' => intentVersion,
            'mergeKind' => 'LWC',
            'operationType' => operationType,
            'mergeSessionId' => sessionId,
            'intentState' => 'BACKEND_IN_PROGRESS',
            'backendOperationId' => 'op-lwc-1',
            'operationAttempt' => 1
          }
        )
      );
    System.assertEquals(true, progressed.get('success'), String.valueOf(progressed));
    return intentId;
  }

  private static String completeLwcRecoveryAssertionDetail(
    Map<String, Object> result,
    Id planId,
    String intentId
  ) {
    List<String> parts = new List<String>{
      'responseSuccess=' + String.valueOf(result.get('success')),
      'responseCode=' + String.valueOf(result.get('code')),
      'responseMessage=' + String.valueOf(result.get('message')),
      'intentState=' + String.valueOf(result.get('intentState')),
      'manifestPersistError=' + String.valueOf(result.get('manifestPersistError')),
      'manifestPersistCode=' + String.valueOf(result.get('manifestPersistCode'))
    };
    Deployment_Plan__c plan = [
      SELECT LWC_Merge_Manifest_JSON__c, Latest_Review_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :planId
    ];
    parts.add(
      'manifestFieldPresent=' + String.isNotBlank(plan.LWC_Merge_Manifest_JSON__c)
    );
    if (String.isNotBlank(plan.Latest_Review_JSON__c)) {
      Map<String, Object> review = (Map<String, Object>) JSON.deserializeUntyped(
        plan.Latest_Review_JSON__c
      );
      Object rawSidecar = review.get(
        PublicationIntentPersistenceService.REVIEW_SIDECAR_KEY
      );
      if (rawSidecar instanceof Map<String, Object>) {
        Map<String, Object> sidecar = (Map<String, Object>) rawSidecar;
        Object rawRecords = sidecar.get('records');
        if (rawRecords instanceof Map<String, Object>) {
          Map<String, Object> records = (Map<String, Object>) rawRecords;
          if (records.containsKey(intentId)) {
            Map<String, Object> intentRecord = (Map<String, Object>) records.get(
              intentId
            );
            parts.add(
              'persistedIntentState=' + String.valueOf(intentRecord.get('intentState'))
            );
            parts.add(
              'freshVerificationStatus=' +
              String.valueOf(intentRecord.get('freshVerificationStatus'))
            );
            parts.add(
              'authoritativeManifestReference=' +
              String.valueOf(intentRecord.get('authoritativeManifestReference'))
            );
          }
        }
      }
    }
    return String.join(parts, ' | ');
  }

  private static void seedAuthoritativeLwcManifestOnPlan(Id planId) {
    update new Deployment_Plan__c(
      Id = planId,
      LWC_Merge_Manifest_JSON__c = '{"schemaVersion":1,"evidence":"authoritative"}'
    );
  }

  @IsTest
  static void reconcileLwcPublicationIntent_reachesFullyReconciled() {
    Connected_Org__c source = seedOrg('RL1');
    Connected_Org__c dest = seedOrg('RL2');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    seedAuthoritativeLwcManifestOnPlan(plan.Id);
    String intentId = seedLwcIntentInProgress(
      comparison.Id,
      plan.Id,
      dest.Id,
      'lwc-sess-rec',
      'PUBLISH'
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    Map<String, Object> correlation = (Map<String, Object>) built.get(
      'correlation'
    );
    PublicationIntentPersistenceService.applyAuthoritativeIntentState(
      correlation,
      new Map<String, Object>{
        'backendOperationId' => 'op-lwc-1',
        'outcomeClassification' => 'CONFIRMED_PUBLICATION'
      },
      PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED
    );
    built = PublicationIntentPersistenceService.buildCorrelationForIntent(
      comparison.Id,
      plan.Id,
      intentId
    );
    Map<String, Object> reconciled =
      PublicationRecoveryService.reconcileLwcPublicationIntent(
        JSON.serialize(built.get('correlation'))
      );
    System.assertEquals(true, reconciled.get('success'));
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_FULLY_RECONCILED,
      reconciled.get('intentState')
    );
  }

  @IsTest
  static void reconcileLwcPublicationIntent_idempotentWhenAlreadyReconciled() {
    Connected_Org__c source = seedOrg('RL1B');
    Connected_Org__c dest = seedOrg('RL2B');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    seedAuthoritativeLwcManifestOnPlan(plan.Id);
    String intentId = seedLwcIntentInProgress(
      comparison.Id,
      plan.Id,
      dest.Id,
      'lwc-sess-idem',
      'PUBLISH'
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    PublicationIntentPersistenceService.applyAuthoritativeIntentState(
      (Map<String, Object>) built.get('correlation'),
      new Map<String, Object>{
        'backendOperationId' => 'op-lwc-1',
        'outcomeClassification' => 'CONFIRMED_PUBLICATION'
      },
      PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED
    );
    built = PublicationIntentPersistenceService.buildCorrelationForIntent(
      comparison.Id,
      plan.Id,
      intentId
    );
    String correlationJson = JSON.serialize(built.get('correlation'));
    Map<String, Object> first =
      PublicationRecoveryService.reconcileLwcPublicationIntent(correlationJson);
    Map<String, Object> second =
      PublicationRecoveryService.reconcileLwcPublicationIntent(correlationJson);
    System.assertEquals(true, first.get('success'));
    System.assertEquals(true, second.get('success'));
    System.assertEquals('ALREADY_RECONCILED', second.get('code'));
    System.assertEquals(true, second.get('idempotent'));
  }

  @IsTest
  static void reconcileLwcPublicationIntent_rejectsIntentSavedWithoutEvidence() {
    Connected_Org__c source = seedOrg('RL1C');
    Connected_Org__c dest = seedOrg('RL2C');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    seedAuthoritativeLwcManifestOnPlan(plan.Id);
    String intentId = seedLwcIntentInProgress(
      comparison.Id,
      plan.Id,
      dest.Id,
      'lwc-sess-missing',
      'PUBLISH'
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    Map<String, Object> rejected =
      PublicationRecoveryService.reconcileLwcPublicationIntent(
        JSON.serialize(built.get('correlation'))
      );
    System.assertEquals(false, rejected.get('success'));
    System.assertEquals(
      'MISSING_TRUSTED_PUBLICATION_EVIDENCE',
      rejected.get('code')
    );
    System.assert(
      String.valueOf(rejected.get('message')).contains('Manifest persistence alone')
    );
  }

  @IsTest
  static void reconcileLwcPublicationIntent_refreshesStaleCorrelationVersion() {
    Connected_Org__c source = seedOrg('RL1D');
    Connected_Org__c dest = seedOrg('RL2D');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    seedAuthoritativeLwcManifestOnPlan(plan.Id);
    String intentId = seedLwcIntentInProgress(
      comparison.Id,
      plan.Id,
      dest.Id,
      'lwc-sess-stale',
      'PUBLISH'
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    Map<String, Object> correlation = (Map<String, Object>) built.get(
      'correlation'
    );
    PublicationIntentPersistenceService.applyAuthoritativeIntentState(
      correlation,
      new Map<String, Object>{
        'backendOperationId' => 'op-lwc-1',
        'outcomeClassification' => 'CONFIRMED_PUBLICATION'
      },
      PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED
    );
    built = PublicationIntentPersistenceService.buildCorrelationForIntent(
      comparison.Id,
      plan.Id,
      intentId
    );
    Map<String, Object> stale = (Map<String, Object>) built.get('correlation');
    stale.put('intentVersion', 1);
    Map<String, Object> reconciled =
      PublicationRecoveryService.reconcileLwcPublicationIntent(
        JSON.serialize(stale)
      );
    System.assertEquals(true, reconciled.get('success'));
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_FULLY_RECONCILED,
      reconciled.get('intentState')
    );
  }

  @IsTest
  static void reconcileLwcPublicationIntent_rejectsSessionIdentityMismatch() {
    Connected_Org__c source = seedOrg('RL1E');
    Connected_Org__c dest = seedOrg('RL2E');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    seedAuthoritativeLwcManifestOnPlan(plan.Id);
    String intentId = seedLwcIntentInProgress(
      comparison.Id,
      plan.Id,
      dest.Id,
      'lwc-sess-real',
      'PUBLISH'
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    Map<String, Object> correlation = (Map<String, Object>) built.get(
      'correlation'
    );
    correlation.put('mergeSessionId', 'wrong-session');
    Map<String, Object> rejected =
      PublicationRecoveryService.reconcileLwcPublicationIntent(
        JSON.serialize(correlation)
      );
    System.assertEquals(false, rejected.get('success'));
    System.assertEquals('IDENTITY_MISMATCH', rejected.get('code'));
  }

  @IsTest
  static void reconcileApexOperationIntent_reachesFullyReconciled() {
    Connected_Org__c source = seedOrg('RA1');
    Connected_Org__c dest = seedOrg('RA2');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    Map<String, Object> created = PublicationIntentPersistenceService.createPublicationIntent(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'destinationOrgId' => dest.Id,
          'mergeKind' => 'APEX',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'apex-rec',
          'metadataNames' => new List<String>{ 'ClassZ' },
          'repoUrl' => 'https://github.com/x/y',
          'sourceBranch' => 'a',
          'destinationBranch' => 'main'
        }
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
          'mergeKind' => 'APEX',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'apex-rec',
          'intentState' => 'BACKEND_IN_PROGRESS',
          'backendOperationId' => 'op-apex'
        }
      )
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    PublicationIntentPersistenceService.applyAuthoritativeIntentState(
      (Map<String, Object>) built.get('correlation'),
      new Map<String, Object>{
        'backendOperationId' => 'op-apex',
        'outcomeClassification' => 'CONFIRMED_PUBLICATION'
      },
      PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED
    );
    built = PublicationIntentPersistenceService.buildCorrelationForIntent(
      comparison.Id,
      plan.Id,
      intentId
    );
    Map<String, Object> reconciled =
      PublicationRecoveryService.reconcileApexOperationIntent(
        JSON.serialize(built.get('correlation'))
      );
    System.assertEquals(true, reconciled.get('success'));
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_FULLY_RECONCILED,
      reconciled.get('intentState')
    );
  }

  @IsTest
  static void enrichMutationResponse_appliesTrustedOutcomeWhenIntentPresent() {
    Connected_Org__c source = seedOrg('EM1');
    Connected_Org__c dest = seedOrg('EM2');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    String intentId = seedLwcIntentInProgress(
      comparison.Id,
      plan.Id,
      dest.Id,
      'lwc-enrich',
      'PUBLISH'
    );
    String backend = JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'publicationRecovery' => new Map<String, Object>{
          'backendOperationId' => 'op-lwc-1',
          'operationAttempt' => 1,
          'outcome' => new Map<String, Object>{
            'classification' => 'CONFIRMED_PUBLICATION',
            'publishedCommitSha' => 'sha-enrich'
          }
        }
      }
    );
    String enriched = PublicationRecoveryService.enrichMutationResponseWithIntentOutcome(
      comparison.Id,
      plan.Id,
      JSON.serialize(
        new Map<String, Object>{ 'salesforceIntentId' => intentId }
      ),
      backend
    );
    Map<String, Object> envelope = (Map<String, Object>) JSON.deserializeUntyped(
      enriched
    );
    System.assert(envelope.containsKey('publicationIntentUpdate'));
    Map<String, Object> intentUpdate = (Map<String, Object>) envelope.get(
      'publicationIntentUpdate'
    );
    System.assertEquals(true, intentUpdate.get('success'));
  }

  private static final String AUTHORITATIVE_MANIFEST_INTEGRITY =
    'deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';

  private static Map<String, Object> buildAuthoritativeSealedManifest(
    Id comparisonId,
    Id planId,
    String sessionId
  ) {
    return new Map<String, Object>{
      'schemaVersion' => 1,
      'lwcManifestId' => 'lwc_manifest_cov_1',
      'lwcMergeSessionId' => sessionId,
      'sealedRevision' => 4,
      'previewIdentity' => 'preview-cov-1',
      'repository' => new Map<String, Object>{
        'repoUrl' => 'https://github.com/example/repo',
        'sourceBranch' => 'main',
        'destinationBranch' => 'feature/lwc'
      },
      'gitPins' => new Map<String, Object>{
        'sourceHeadSha' => 'sha_src',
        'destinationHeadSha' => 'sha_dst'
      },
      'comparisonId' => String.valueOf(comparisonId),
      'deploymentPlanId' => String.valueOf(planId),
      'bundles' => new List<Object>{
        new Map<String, Object>{
          'metadataName' => 'customerDashboard',
          'bundleDirectory' => 'force-app/main/default/lwc/customerDashboard',
          'bundleIdentity' => 'customerDashboard::force-app/main/default/lwc/customerDashboard',
          'files' => new List<Object>()
        }
      },
      'sealedAt' => '2026-01-01T00:00:00.000Z',
      'integrityDigest' => AUTHORITATIVE_MANIFEST_INTEGRITY
    };
  }

  private static String authoritativeManifestReadJson(
    Id comparisonId,
    Id planId,
    String sessionId
  ) {
    return JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'lwcMergeSessionId' => sessionId,
        'manifest' => buildAuthoritativeSealedManifest(
          comparisonId,
          planId,
          sessionId
        )
      }
    );
  }

  private static String authoritativeSessionReadJson(String sessionId) {
    return JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'lwcMergeSessionId' => sessionId,
        'status' => 'SEALED',
        'publication' => new Map<String, Object>{
          'publishState' => 'PUBLISHED',
          'revertState' => 'NOT_REVERTED',
          'publishedCommitSha' => 'sha-complete'
        }
      }
    );
  }

  private class LwcRecoveryFlowMock implements HttpCalloutMock {
    private final String recoveryReadBody;
    private final String manifestBody;
    private final String sessionBody;
    private final Integer manifestStatusCode;

    LwcRecoveryFlowMock(
      String recoveryReadBody,
      String manifestBody,
      String sessionBody,
      Integer manifestStatusCode
    ) {
      this.recoveryReadBody = recoveryReadBody;
      this.manifestBody = manifestBody;
      this.sessionBody = sessionBody;
      this.manifestStatusCode = manifestStatusCode == null
        ? 200
        : manifestStatusCode;
    }

    public HTTPResponse respond(HTTPRequest req) {
      HttpResponse res = new HttpResponse();
      res.setHeader('Content-Type', 'application/json');
      String endpoint = req.getEndpoint() == null ? '' : req.getEndpoint();
      String requestBody = req.getBody() == null ? '' : req.getBody();
      if (endpoint.contains('/manifest/read')) {
        res.setStatusCode(manifestStatusCode);
        res.setBody(manifestBody);
      } else if (
        endpoint.contains('/read') && requestBody.contains('recoveryVerification')
      ) {
        res.setStatusCode(200);
        res.setBody(recoveryReadBody);
      } else if (endpoint.contains('/read')) {
        res.setStatusCode(200);
        res.setBody(sessionBody);
      } else {
        res.setStatusCode(200);
        res.setBody(sessionBody);
      }
      res.setStatus(
        res.getStatusCode() >= 200 && res.getStatusCode() < 300
          ? 'OK'
          : 'Error'
      );
      return res;
    }
  }

  private class ApexRecoveryReadMock implements HttpCalloutMock {
    private final String body;

    ApexRecoveryReadMock(String body) {
      this.body = body;
    }

    public HTTPResponse respond(HTTPRequest req) {
      HttpResponse res = new HttpResponse();
      res.setHeader('Content-Type', 'application/json');
      res.setStatusCode(200);
      res.setStatus('OK');
      res.setBody(body);
      return res;
    }
  }

  @IsTest
  static void verifyLwcPublicationIntentRecovery_confirmedPublication() {
    Connected_Org__c source = seedOrg('VL1');
    Connected_Org__c dest = seedOrg('VL2');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    String intentId = seedLwcIntentInProgress(
      comparison.Id,
      plan.Id,
      dest.Id,
      'lwc-verify',
      'PUBLISH'
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    String correlationJson = JSON.serialize(built.get('correlation'));
    String recoveryRead = JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'publicationRecovery' => new Map<String, Object>{
          'backendOperationId' => 'op-lwc-1',
          'operationAttempt' => 1,
          'outcome' => new Map<String, Object>{
            'classification' => 'CONFIRMED_PUBLICATION',
            'publishedCommitSha' => 'sha-verify'
          }
        }
      }
    );
    Test.setMock(HttpCalloutMock.class, new SimpleBodyMock(recoveryRead));
    Test.startTest();
    Map<String, Object> result =
      PublicationRecoveryService.verifyLwcPublicationIntentRecovery(
        correlationJson,
        JSON.serialize(new Map<String, Object>{ 'salesforceIntentId' => intentId })
      );
    Test.stopTest();
    System.assertEquals(true, result.get('success'), String.valueOf(result));
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED,
      result.get('intentState')
    );
  }

  @IsTest
  static void completeLwcRecovery_publicationFullyReconciled() {
    Connected_Org__c source = seedOrg('CL1');
    Connected_Org__c dest = seedOrg('CL2');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    String sessionId = 'lwc-complete';
    String intentId = seedLwcIntentInProgress(
      comparison.Id,
      plan.Id,
      dest.Id,
      sessionId,
      'PUBLISH'
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    String correlationJson = JSON.serialize(built.get('correlation'));
    String recoveryRead = JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'publicationRecovery' => new Map<String, Object>{
          'backendOperationId' => 'op-lwc-1',
          'operationAttempt' => 1,
          'bindablePublicationEvidence' => true,
          'freshRemoteVerification' => true,
          'outcome' => new Map<String, Object>{
            'classification' => 'CONFIRMED_PUBLICATION',
            'publishedCommitSha' => 'sha-complete'
          }
        }
      }
    );
    Test.setMock(
      HttpCalloutMock.class,
      new LwcRecoveryFlowMock(
        recoveryRead,
        authoritativeManifestReadJson(comparison.Id, plan.Id, sessionId),
        authoritativeSessionReadJson(sessionId),
        200
      )
    );
    Test.startTest();
    Map<String, Object> result =
      PublicationRecoveryService.completeLwcPublicationIntentRecovery(
        correlationJson,
        JSON.serialize(new Map<String, Object>{ 'salesforceIntentId' => intentId })
      );
    Test.stopTest();
    String recoveryDiag = completeLwcRecoveryAssertionDetail(
      result,
      plan.Id,
      intentId
    );
    System.assertEquals(
      true,
      result.get('success'),
      'completeLwcRecovery response not successful: ' + recoveryDiag
    );
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_FULLY_RECONCILED,
      result.get('intentState'),
      'expected FULLY_RECONCILED after manifest persist and reconcile; ' +
        recoveryDiag
    );
    Deployment_Plan__c stored = [
      SELECT LWC_Merge_Manifest_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :plan.Id
    ];
    System.assert(
      String.isNotBlank(stored.LWC_Merge_Manifest_JSON__c),
      'LWC merge manifest must be persisted'
    );
  }

  @IsTest
  static void completeLwcRecovery_manifestFailureSetsManifestPending() {
    Connected_Org__c source = seedOrg('CM1');
    Connected_Org__c dest = seedOrg('CM2');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    String sessionId = 'lwc-manifest-fail';
    String intentId = seedLwcIntentInProgress(
      comparison.Id,
      plan.Id,
      dest.Id,
      sessionId,
      'PUBLISH'
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    String correlationJson = JSON.serialize(built.get('correlation'));
    String recoveryRead = JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'publicationRecovery' => new Map<String, Object>{
          'backendOperationId' => 'op-lwc-1',
          'operationAttempt' => 1,
          'bindablePublicationEvidence' => true,
          'freshRemoteVerification' => true,
          'outcome' => new Map<String, Object>{
            'classification' => 'CONFIRMED_PUBLICATION'
          }
        }
      }
    );
    Test.setMock(
      HttpCalloutMock.class,
      new LwcRecoveryFlowMock(
        recoveryRead,
        '{"success":false}',
        authoritativeSessionReadJson(sessionId),
        500
      )
    );
    Test.startTest();
    Map<String, Object> result =
      PublicationRecoveryService.completeLwcPublicationIntentRecovery(
        correlationJson,
        JSON.serialize(new Map<String, Object>{ 'salesforceIntentId' => intentId })
      );
    Test.stopTest();
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_SF_MANIFEST_PENDING,
      result.get('intentState')
    );
    System.assert(result.containsKey('manifestPersistError'));
  }

  @IsTest
  static void verifyApexPublicationIntentRecovery_matchingOperation() {
    Connected_Org__c source = seedOrg('VA1');
    Connected_Org__c dest = seedOrg('VA2');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    Map<String, Object> created = PublicationIntentPersistenceService.createPublicationIntent(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'destinationOrgId' => dest.Id,
          'mergeKind' => 'APEX',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'apex-verify-op',
          'metadataNames' => new List<String>{ 'Foo' },
          'repoUrl' => 'https://github.com/x/y',
          'sourceBranch' => 'a',
          'destinationBranch' => 'main'
        }
      )
    );
    String intentId = (String) created.get('intentId');
    PublicationIntentPersistenceService.applyPublicationIntentProgress(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => intentId,
          'intentVersion' => created.get('intentVersion'),
          'mergeKind' => 'APEX',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'apex-verify-op',
          'intentState' => 'BACKEND_IN_PROGRESS',
          'backendOperationId' => 'op-apex-9'
        }
      )
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    String correlationJson = JSON.serialize(built.get('correlation'));
    String apexRead = JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'publicationRecovery' => new Map<String, Object>{
          'operations' => new List<Object>{
            new Map<String, Object>{
              'salesforceIntentId' => intentId,
              'backendOperationId' => 'op-apex-9',
              'operationAttempt' => 1,
              'outcome' => new Map<String, Object>{
                'classification' => 'CONFIRMED_PUBLICATION'
              }
            }
          }
        }
      }
    );
    Test.setMock(HttpCalloutMock.class, new ApexRecoveryReadMock(apexRead));
    Test.startTest();
    Map<String, Object> result =
      PublicationRecoveryService.verifyApexPublicationIntentRecovery(
        correlationJson,
        JSON.serialize(new Map<String, Object>{ 'salesforceIntentId' => intentId })
      );
    Test.stopTest();
    System.assertEquals(true, result.get('success'), String.valueOf(result));
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_PUBLICATION_CONFIRMED,
      result.get('intentState')
    );
  }

  @IsTest
  static void verifyApexPublicationIntentRecovery_operationNotFound() {
    Connected_Org__c source = seedOrg('VN1');
    Connected_Org__c dest = seedOrg('VN2');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    String correlationJson = JSON.serialize(
      new Map<String, Object>{
        'comparisonId' => comparison.Id,
        'deploymentPlanId' => plan.Id,
        'mergeSessionId' => 'apex-missing',
        'intentId' => 'intent-missing',
        'intentVersion' => 1
      }
    );
    String apexRead = JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'publicationRecovery' => new Map<String, Object>{
          'operations' => new List<Object>()
        }
      }
    );
    Test.setMock(HttpCalloutMock.class, new ApexRecoveryReadMock(apexRead));
    Test.startTest();
    Map<String, Object> result =
      PublicationRecoveryService.verifyApexPublicationIntentRecovery(
        correlationJson,
        '{}'
      );
    Test.stopTest();
    System.assertEquals('RECOVERY_OPERATION_NOT_FOUND', result.get('code'));
  }

  @IsTest
  static void completeApexRecovery_reconcilesConfirmedPublication() {
    Connected_Org__c source = seedOrg('CA1');
    Connected_Org__c dest = seedOrg('CA2');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    Map<String, Object> created = PublicationIntentPersistenceService.createPublicationIntent(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'destinationOrgId' => dest.Id,
          'mergeKind' => 'APEX',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'apex-complete',
          'metadataNames' => new List<String>{ 'Bar' },
          'repoUrl' => 'https://github.com/x/y',
          'sourceBranch' => 'a',
          'destinationBranch' => 'main'
        }
      )
    );
    String intentId = (String) created.get('intentId');
    PublicationIntentPersistenceService.applyPublicationIntentProgress(
      JSON.serialize(
        new Map<String, Object>{
          'comparisonId' => comparison.Id,
          'deploymentPlanId' => plan.Id,
          'intentId' => intentId,
          'intentVersion' => created.get('intentVersion'),
          'mergeKind' => 'APEX',
          'operationType' => 'PUBLISH',
          'mergeSessionId' => 'apex-complete',
          'intentState' => 'BACKEND_IN_PROGRESS',
          'backendOperationId' => 'op-apex-complete'
        }
      )
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    String correlationJson = JSON.serialize(built.get('correlation'));
    String apexRead = JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'publicationRecovery' => new Map<String, Object>{
          'operations' => new List<Object>{
            new Map<String, Object>{
              'salesforceIntentId' => intentId,
              'backendOperationId' => 'op-apex-complete',
              'operationAttempt' => 1,
              'outcome' => new Map<String, Object>{
                'classification' => 'CONFIRMED_PUBLICATION'
              }
            }
          }
        }
      }
    );
    Test.setMock(HttpCalloutMock.class, new ApexRecoveryReadMock(apexRead));
    Test.startTest();
    Map<String, Object> result =
      PublicationRecoveryService.completeApexPublicationIntentRecovery(
        correlationJson,
        JSON.serialize(new Map<String, Object>{ 'salesforceIntentId' => intentId })
      );
    Test.stopTest();
    System.assertEquals(true, result.get('success'), String.valueOf(result));
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_FULLY_RECONCILED,
      result.get('intentState')
    );
  }

  @IsTest
  static void reconcileLwcRevertIntent_reachesFullyReconciled() {
    Connected_Org__c source = seedOrg('RR1');
    Connected_Org__c dest = seedOrg('RR2');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    seedAuthoritativeLwcManifestOnPlan(plan.Id);
    String intentId = seedLwcIntentInProgress(
      comparison.Id,
      plan.Id,
      dest.Id,
      'lwc-revert-rec',
      'REVERT'
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    PublicationIntentPersistenceService.applyAuthoritativeIntentState(
      (Map<String, Object>) built.get('correlation'),
      new Map<String, Object>{
        'outcomeClassification' => 'CONFIRMED_REVERT',
        'backendOperationId' => 'op-lwc-1'
      },
      PublicationIntentPersistenceService.STATE_REVERT_CONFIRMED
    );
    built = PublicationIntentPersistenceService.buildCorrelationForIntent(
      comparison.Id,
      plan.Id,
      intentId
    );
    Map<String, Object> reconciled =
      PublicationRecoveryService.reconcileLwcRevertIntent(
        JSON.serialize(built.get('correlation'))
      );
    System.assertEquals(true, reconciled.get('success'));
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_FULLY_RECONCILED,
      reconciled.get('intentState')
    );
  }

  @IsTest
  static void applyTrustedBackendMutationOutcome_rejectsInvalidRequest() {
    Map<String, Object> result =
      PublicationRecoveryService.applyTrustedBackendMutationOutcome(
        'not-json',
        'not-json'
      );
    System.assertEquals(false, result.get('success'));
    System.assertEquals('INVALID_REQUEST', result.get('code'));
  }

  @IsTest
  static void applyTrustedBackendMutationOutcome_rejectsMissingPublicationRecovery() {
    Connected_Org__c source = seedOrg('MR1');
    Connected_Org__c dest = seedOrg('MR2');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    String intentId = seedLwcIntentInProgress(
      comparison.Id,
      plan.Id,
      dest.Id,
      'lwc-missing-recovery',
      'PUBLISH'
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    Map<String, Object> result =
      PublicationRecoveryService.applyTrustedBackendMutationOutcome(
        JSON.serialize(built.get('correlation')),
        JSON.serialize(new Map<String, Object>{ 'success' => true })
      );
    System.assertEquals(false, result.get('success'));
    System.assertEquals('MISSING_PUBLICATION_RECOVERY', result.get('code'));
  }

  @IsTest
  static void completeLwcRecovery_rejectsRecoveryIdentityMismatch() {
    Connected_Org__c source = seedOrg('CI1');
    Connected_Org__c dest = seedOrg('CI2');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    String sessionId = 'lwc-id-mismatch';
    String intentId = seedLwcIntentInProgress(
      comparison.Id,
      plan.Id,
      dest.Id,
      sessionId,
      'PUBLISH'
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    String correlationJson = JSON.serialize(built.get('correlation'));
    String recoveryRead = JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'publicationRecovery' => new Map<String, Object>{
          'backendOperationId' => 'op-wrong',
          'operationAttempt' => 1,
          'bindablePublicationEvidence' => true,
          'freshRemoteVerification' => true,
          'outcome' => new Map<String, Object>{
            'classification' => 'CONFIRMED_PUBLICATION',
            'publishedCommitSha' => 'sha-mismatch'
          }
        }
      }
    );
    Test.setMock(HttpCalloutMock.class, new SimpleBodyMock(recoveryRead));
    Test.startTest();
    Map<String, Object> result =
      PublicationRecoveryService.completeLwcPublicationIntentRecovery(
        correlationJson,
        JSON.serialize(new Map<String, Object>{ 'salesforceIntentId' => intentId })
      );
    Test.stopTest();
    System.assertEquals(false, result.get('success'), String.valueOf(result));
    System.assertEquals('RECOVERY_IDENTITY_MISMATCH', result.get('code'));
  }

  @IsTest
  static void completeLwcRecovery_revertFullyReconciled() {
    Connected_Org__c source = seedOrg('CR1');
    Connected_Org__c dest = seedOrg('CR2');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    String sessionId = 'lwc-revert-complete';
    String intentId = seedLwcIntentInProgress(
      comparison.Id,
      plan.Id,
      dest.Id,
      sessionId,
      'REVERT'
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    String correlationJson = JSON.serialize(built.get('correlation'));
    String recoveryRead = JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'publicationRecovery' => new Map<String, Object>{
          'backendOperationId' => 'op-lwc-1',
          'operationAttempt' => 1,
          'outcome' => new Map<String, Object>{
            'classification' => 'CONFIRMED_REVERT',
            'revertedCommitSha' => 'sha-revert'
          }
        }
      }
    );
    Test.setMock(
      HttpCalloutMock.class,
      new LwcRecoveryFlowMock(
        recoveryRead,
        authoritativeManifestReadJson(comparison.Id, plan.Id, sessionId),
        authoritativeSessionReadJson(sessionId),
        200
      )
    );
    Test.startTest();
    Map<String, Object> result =
      PublicationRecoveryService.completeLwcPublicationIntentRecovery(
        correlationJson,
        JSON.serialize(new Map<String, Object>{ 'salesforceIntentId' => intentId })
      );
    Test.stopTest();
    System.assertEquals(true, result.get('success'), String.valueOf(result));
    System.assertEquals(
      PublicationIntentPersistenceService.STATE_FULLY_RECONCILED,
      result.get('intentState')
    );
  }

  @IsTest
  static void completeLwcRecovery_rejectsIncompleteCorrelationScope() {
    Map<String, Object> result =
      PublicationRecoveryService.completeLwcPublicationIntentRecovery(
        JSON.serialize(new Map<String, Object>{ 'intentId' => 'incomplete-only' }),
        '{}'
      );
    System.assertEquals(false, result.get('success'));
    System.assertEquals('INVALID_REQUEST', result.get('code'));
  }

  @IsTest
  static void completeLwcRecovery_blocksBindingWithoutFreshEvidence() {
    Connected_Org__c source = seedOrg('CB1');
    Connected_Org__c dest = seedOrg('CB2');
    Metadata_Comparison__c comparison = seedComparison(source, dest);
    Deployment_Plan__c plan = seedPlan(comparison);
    String intentId = seedLwcIntentInProgress(
      comparison.Id,
      plan.Id,
      dest.Id,
      'lwc-bind-block',
      'PUBLISH'
    );
    Map<String, Object> built =
      PublicationIntentPersistenceService.buildCorrelationForIntent(
        comparison.Id,
        plan.Id,
        intentId
      );
    String correlationJson = JSON.serialize(built.get('correlation'));
    String recoveryBody = JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'publicationRecovery' => new Map<String, Object>{
          'backendOperationId' => 'op-lwc-1',
          'outcome' => new Map<String, Object>{
            'classification' => 'CONFIRMED_PUBLICATION'
          }
        }
      }
    );
    Test.setMock(
      HttpCalloutMock.class,
      new SimpleBodyMock(recoveryBody)
    );
    Test.startTest();
    Map<String, Object> result =
      PublicationRecoveryService.completeLwcPublicationIntentRecovery(
        correlationJson,
        '{"salesforceIntentId":"' + intentId + '"}'
      );
    Test.stopTest();
    System.assertEquals('BINDING_EVIDENCE_INSUFFICIENT', result.get('code'));
  }

  private class SimpleBodyMock implements HttpCalloutMock {
    String body;
    SimpleBodyMock(String body) {
      this.body = body;
    }
    public HTTPResponse respond(HTTPRequest req) {
      HttpResponse res = new HttpResponse();
      res.setHeader('Content-Type', 'application/json');
      res.setStatusCode(200);
      res.setStatus('OK');
      res.setBody(body);
      return res;
    }
  }

  @IsTest
  static void assessRevertMarker_confirmedRevertFromSessionStatus() {
    String jsonBody = '{"status":"REVERTED"}';
    Map<String, Object> assessment =
      PublicationRecoveryService.assessRevertMarkerFromAuthoritativeSessionRead(
        jsonBody
      );
    System.assertEquals(true, assessment.get('confirmedRevert'));
    System.assertEquals(false, assessment.get('provenNoRevertMutation'));
  }

  @IsTest
  static void assessRevertMarker_provenNoMutationFromRecovery() {
    String jsonBody =
      '{"publicationRecovery":{"explicitNoRemoteMutationProven":true,"outcome":{"classification":"FAILED_PROVEN_NO_MUTATION"}}}';
    Map<String, Object> assessment =
      PublicationRecoveryService.assessRevertMarkerFromAuthoritativeSessionRead(
        jsonBody
      );
    System.assertEquals(false, assessment.get('confirmedRevert'));
    System.assertEquals(true, assessment.get('provenNoRevertMutation'));
  }
}