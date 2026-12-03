/**
 * LWC merge manifest persistence for DeploymentPlanController (Phase 6.3.2).
 */
@IsTest
private class DeploymentPlanLwcManifestTest {

  private static final String SESSION_ID = 'lwc_sess_persist_1';
  private static final String MANIFEST_ID = 'lwc_manifest_test_1';
  private static final String INTEGRITY = 'deadbeef'.repeat(8);

  @TestVisible
  private static Integer calloutCount = 0;

  private class MultiLwcReadMock implements HttpCalloutMock {
    String manifestBody;
    String sessionBody;
    Integer manifestStatus;
    Integer sessionStatus;

    MultiLwcReadMock(
      String manifestBody,
      String sessionBody,
      Integer manifestStatus,
      Integer sessionStatus
    ) {
      this.manifestBody = manifestBody;
      this.sessionBody = sessionBody;
      this.manifestStatus = manifestStatus == null ? 200 : manifestStatus;
      this.sessionStatus = sessionStatus == null ? 200 : sessionStatus;
    }

    public HTTPResponse respond(HTTPRequest req) {
      calloutCount += 1;
      HttpResponse res = new HttpResponse();
      res.setHeader('Content-Type', 'application/json');
      String endpoint = req.getEndpoint() == null ? '' : req.getEndpoint();
      if (endpoint.contains('/manifest/read')) {
        res.setStatusCode(manifestStatus);
        res.setBody(manifestBody);
      } else {
        res.setStatusCode(sessionStatus);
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
      Name = 'Cmp-' + sourceOrg.Name,
      Source_Org__c = sourceOrg.Id,
      Destination_Org__c = destOrg.Id,
      Source_Branch__c = 'main',
      Destination_Branch__c = 'feature/lwc'
    );
    insert comparison;
    return comparison;
  }

  private static Deployment_Plan__c createPlan(Id comparisonId, String name) {
    Metadata_Comparison__c comparison = [
      SELECT Source_Org__c, Destination_Org__c
      FROM Metadata_Comparison__c
      WHERE Id = :comparisonId
      LIMIT 1
    ];
    Deployment_Plan__c plan = new Deployment_Plan__c(
      Name = name,
      Metadata_Comparison__c = comparisonId,
      Source_Org__c = comparison.Source_Org__c,
      Destination_Org__c = comparison.Destination_Org__c,
      Status__c = 'Draft',
      Selected_Count__c = 0,
      Dependency_Count__c = 0
    );
    insert plan;
    return plan;
  }

  private static void stampPlanCreatedDate(
    Deployment_Plan__c plan,
    Datetime createdAt
  ) {
    Test.setCreatedDate(plan.Id, createdAt);
  }

  private static void assertStoredEnvelopeCoreFields(
    String storedJson,
    Id comparisonId,
    Id planId,
    Map<String, Object> expectedPublication,
    String expectedBulkPadding
  ) {
    System.assertNotEquals(null, storedJson, 'Stored manifest JSON required');
    Map<String, Object> stored = (Map<String, Object>) JSON.deserializeUntyped(
      storedJson
    );
    System.assertEquals(1, stored.get('schemaVersion'));
    System.assertEquals(SESSION_ID, stored.get('lwcMergeSessionId'));
    System.assertEquals(String.valueOf(comparisonId), stored.get('comparisonId'));
    System.assertEquals(String.valueOf(planId), stored.get('deploymentPlanId'));
    System.assertEquals(MANIFEST_ID, stored.get('lwcManifestId'));

    Map<String, Object> sealed = (Map<String, Object>) stored.get(
      'sealedManifest'
    );
    System.assertNotEquals(null, sealed);
    System.assertEquals(INTEGRITY, sealed.get('integrityDigest'));
    System.assertEquals(
      String.valueOf(comparisonId),
      sealed.get('comparisonId')
    );
    System.assertEquals(String.valueOf(planId), sealed.get('deploymentPlanId'));
    if (expectedBulkPadding != null) {
      System.assertEquals(expectedBulkPadding, sealed.get('bulkPadding'));
      System.assertEquals(
        expectedBulkPadding.length(),
        String.valueOf(sealed.get('bulkPadding')).length()
      );
    }

    Map<String, Object> publication = (Map<String, Object>) stored.get(
      'publicationEvidence'
    );
    System.assertNotEquals(null, publication);
    if (expectedPublication != null) {
      for (String key : expectedPublication.keySet()) {
        Object expectedVal = expectedPublication.get(key);
        Object actualVal = publication.get(key);
        if (expectedVal instanceof Map<String, Object>) {
          Map<String, Object> expectedMap = (Map<String, Object>) expectedVal;
          Map<String, Object> actualMap = (Map<String, Object>) actualVal;
          System.assertNotEquals(null, actualMap, 'publicationEvidence.' + key);
          for (String nestedKey : expectedMap.keySet()) {
            System.assertEquals(
              expectedMap.get(nestedKey),
              actualMap.get(nestedKey),
              'publicationEvidence.' + key + '.' + nestedKey
            );
          }
        } else {
          System.assertEquals(
            expectedVal,
            actualVal,
            'publicationEvidence.' + key
          );
        }
      }
    }
    assertIndependentSealedManifestStructure(sealed, comparisonId, planId);
  }

  private static void assertIndependentSealedManifestStructure(
    Map<String, Object> sealed,
    Id comparisonId,
    Id planId
  ) {
    System.assertEquals(1, sealed.get('schemaVersion'));
    System.assertEquals(MANIFEST_ID, sealed.get('lwcManifestId'));
    System.assertEquals(SESSION_ID, sealed.get('lwcMergeSessionId'));
    System.assertEquals(4, sealed.get('sealedRevision'));
    System.assertEquals('preview-1', sealed.get('previewIdentity'));
    System.assertEquals('2026-01-01T00:00:00.000Z', sealed.get('sealedAt'));
    System.assertEquals(INTEGRITY, sealed.get('integrityDigest'));
    System.assertEquals(
      String.valueOf(comparisonId),
      sealed.get('comparisonId')
    );
    System.assertEquals(String.valueOf(planId), sealed.get('deploymentPlanId'));

    Map<String, Object> repository = (Map<String, Object>) sealed.get(
      'repository'
    );
    System.assertNotEquals(null, repository);
    System.assertEquals(
      'https://github.com/example/repo',
      repository.get('repoUrl')
    );
    System.assertEquals('main', repository.get('sourceBranch'));
    System.assertEquals('feature/lwc', repository.get('destinationBranch'));

    Map<String, Object> gitPins = (Map<String, Object>) sealed.get('gitPins');
    System.assertNotEquals(null, gitPins);
    System.assertEquals('sha_src', gitPins.get('sourceHeadSha'));
    System.assertEquals('sha_dst', gitPins.get('destinationHeadSha'));

    List<Object> bundles = (List<Object>) sealed.get('bundles');
    System.assertNotEquals(null, bundles);
    System.assertEquals(1, bundles.size());
    Map<String, Object> bundle = (Map<String, Object>) bundles[0];
    System.assertEquals('customerDashboard', bundle.get('metadataName'));
    System.assertEquals(
      'force-app/main/default/lwc/customerDashboard',
      bundle.get('bundleDirectory')
    );
    System.assertEquals(
      'customerDashboard::force-app/main/default/lwc/customerDashboard',
      bundle.get('bundleIdentity')
    );
    List<Object> files = (List<Object>) bundle.get('files');
    System.assertNotEquals(null, files);
    System.assertEquals(0, files.size());
  }

  private static Map<String, Object> buildSealedManifest(
    Id comparisonId,
    Id deploymentPlanId
  ) {
    return new Map<String, Object>{
      'schemaVersion' => 1,
      'lwcManifestId' => MANIFEST_ID,
      'lwcMergeSessionId' => SESSION_ID,
      'sealedRevision' => 4,
      'previewIdentity' => 'preview-1',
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
      'deploymentPlanId' => String.valueOf(deploymentPlanId),
      'bundles' => new List<Object>{
        new Map<String, Object>{
          'metadataName' => 'customerDashboard',
          'bundleDirectory' => 'force-app/main/default/lwc/customerDashboard',
          'bundleIdentity' => 'customerDashboard::force-app/main/default/lwc/customerDashboard',
          'files' => new List<Object>()
        }
      },
      'sealedAt' => '2026-01-01T00:00:00.000Z',
      'integrityDigest' => INTEGRITY
    };
  }

  private static String buildEnvelopeJson(
    Id comparisonId,
    Id deploymentPlanId,
    Map<String, Object> publicationEvidence
  ) {
    Map<String, Object> envelope = new Map<String, Object>{
      'schemaVersion' => 1,
      'persistedAt' => '2026-01-01T00:00:00.000Z',
      'lwcMergeSessionId' => SESSION_ID,
      'comparisonId' => String.valueOf(comparisonId),
      'deploymentPlanId' => String.valueOf(deploymentPlanId),
      'lwcManifestId' => MANIFEST_ID,
      'sealedManifest' => buildSealedManifest(comparisonId, deploymentPlanId),
      'publicationEvidence' => publicationEvidence,
      'authoritativeBackendRead' => true
    };
    return JSON.serialize(envelope);
  }

  private static String manifestReadResponse(
    Id comparisonId,
    Id deploymentPlanId
  ) {
    return JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'lwcMergeSessionId' => SESSION_ID,
        'manifest' => buildSealedManifest(comparisonId, deploymentPlanId)
      }
    );
  }

  private static String sessionReadResponse(Map<String, Object> publication) {
    return JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'lwcMergeSessionId' => SESSION_ID,
        'status' => 'SEALED',
        'publication' => publication
      }
    );
  }

  @IsTest
  static void saveLwcMergeManifest_authoritativeInlineSuccess() {
    calloutCount = 0;
    Connected_Org__c source = createOrg('LW1');
    Connected_Org__c dest = createOrg('LW2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-LWC-1');

    Map<String, Object> publication = new Map<String, Object>{
      'publishState' => 'NOT_PUBLISHED',
      'revertState' => 'NOT_REVERTED'
    };

    Test.setMock(
      HttpCalloutMock.class,
      new MultiLwcReadMock(
        manifestReadResponse(comparison.Id, plan.Id),
        sessionReadResponse(publication),
        200,
        200
      )
    );

    Test.startTest();
    Map<String, Object> saveResult = DeploymentPlanController.saveLwcMergeManifest(
      comparison.Id,
      plan.Id,
      SESSION_ID
    );
    DeploymentPlanController.DeploymentPlanState state =
      DeploymentPlanController.getLatestDeploymentPlanState(comparison.Id);
    Test.stopTest();

    System.assertEquals(true, saveResult.get('success'), String.valueOf(saveResult));
    System.assertEquals('INLINE', saveResult.get('storageMode'));
    System.assertEquals(false, saveResult.get('gitMutationPerformed'));
    System.assertEquals(2, calloutCount);

    System.assertNotEquals(null, state.latestLwcMergeManifestJson);
    Map<String, Object> stored = (Map<String, Object>) JSON.deserializeUntyped(
      state.latestLwcMergeManifestJson
    );
    System.assertEquals(
      'NOT_PUBLISHED',
      ((Map<String, Object>) stored.get('publicationEvidence')).get(
        'publishState'
      )
    );
    System.assertEquals(INTEGRITY, ((Map<String, Object>) stored.get('sealedManifest')).get('integrityDigest'));
  }

  @IsTest
  static void saveLwcMergeManifest_missingIds() {
    Connected_Org__c source = createOrg('M1');
    Connected_Org__c dest = createOrg('M2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-Missing');

    Map<String, Object> noComparison =
      DeploymentPlanController.saveLwcMergeManifest(null, plan.Id, SESSION_ID);
    Map<String, Object> noPlan =
      DeploymentPlanController.saveLwcMergeManifest(
        comparison.Id,
        null,
        SESSION_ID
      );
    Map<String, Object> noSession =
      DeploymentPlanController.saveLwcMergeManifest(
        comparison.Id,
        plan.Id,
        ''
      );

    System.assertEquals(false, noComparison.get('success'));
    System.assertEquals(false, noPlan.get('success'));
    System.assertEquals(false, noSession.get('success'));
  }

  @IsTest
  static void saveLwcMergeManifest_planComparisonMismatch() {
    calloutCount = 0;
    Connected_Org__c source = createOrg('MM1');
    Connected_Org__c dest = createOrg('MM2');
    Metadata_Comparison__c comparisonA = createComparison(source, dest);
    Metadata_Comparison__c comparisonB = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparisonA.Id, 'DP-Mismatch');
    Deployment_Plan__c controlPlan = createPlan(comparisonA.Id, 'DP-Mismatch-OK');

    plan = [
      SELECT Id, Metadata_Comparison__c, LWC_Merge_Manifest_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :plan.Id
    ];
    System.assertEquals(comparisonA.Id, plan.Metadata_Comparison__c);
    System.assertNotEquals(comparisonB.Id, plan.Metadata_Comparison__c);

    Map<String, Object> controlResult =
      DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
        comparisonA.Id,
        controlPlan.Id,
        buildEnvelopeJson(
          comparisonA.Id,
          controlPlan.Id,
          new Map<String, Object>{
            'publishState' => 'NOT_PUBLISHED',
            'revertState' => 'NOT_REVERTED'
          }
        )
      );
    System.assertEquals(
      true,
      controlResult.get('success'),
      'Control plan must accept valid comparison correlation'
    );

    Test.setMock(
      HttpCalloutMock.class,
      new MultiLwcReadMock(
        manifestReadResponse(comparisonB.Id, plan.Id),
        sessionReadResponse(
          new Map<String, Object>{
            'publishState' => 'NOT_PUBLISHED',
            'revertState' => 'NOT_REVERTED'
          }
        ),
        200,
        200
      )
    );

    Map<String, Object> result = DeploymentPlanController.saveLwcMergeManifest(
      comparisonB.Id,
      plan.Id,
      SESSION_ID
    );
    System.assertEquals(false, result.get('success'));
    String mismatchMessage = String.valueOf(result.get('message'));
    System.assertEquals(
      'Script-thrown exception',
      mismatchMessage,
      'Apex surfaces AuraHandledException as Script-thrown in this context'
    );
    System.assertEquals(0, calloutCount, 'Mismatch validation precedes callouts');

    Deployment_Plan__c stored = [
      SELECT LWC_Merge_Manifest_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :plan.Id
    ];
    System.assertEquals(
      null,
      stored.LWC_Merge_Manifest_JSON__c,
      'Invalid correlation must not persist manifest'
    );
    Integer chunkCount = [
      SELECT COUNT()
      FROM Deployment_Plan_Snapshot__c
      WHERE Deployment_Plan__c = :plan.Id
      AND Snapshot_Type__c = 'LWC_MERGE_MANIFEST'
    ];
    System.assertEquals(
      0,
      chunkCount,
      'Mismatch must not create manifest snapshot chunks'
    );
  }

  @IsTest
  static void saveLwcMergeManifest_backendManifestFailureNoDml() {
    calloutCount = 0;
    Connected_Org__c source = createOrg('BF1');
    Connected_Org__c dest = createOrg('BF2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-BF');

    Test.setMock(
      HttpCalloutMock.class,
      new MultiLwcReadMock(
        '{"success":false,"code":"LWC_INVALID_REQUEST","error":"Not sealed."}',
        sessionReadResponse(
          new Map<String, Object>{
            'publishState' => 'NOT_PUBLISHED',
            'revertState' => 'NOT_REVERTED'
          }
        ),
        400,
        200
      )
    );

    Test.startTest();
    Map<String, Object> result = DeploymentPlanController.saveLwcMergeManifest(
      comparison.Id,
      plan.Id,
      SESSION_ID
    );
    Test.stopTest();
    System.assertEquals(false, result.get('success'));
    System.assertEquals(
      2,
      calloutCount,
      'Authoritative manifest read and session read both execute before build validation'
    );
    System.assertEquals(false, result.get('gitMutationPerformed'));
    System.assertEquals(
      'LWC_INVALID_REQUEST',
      String.valueOf(result.get('code')),
      'Manifest backend failure code must surface'
    );

    Deployment_Plan__c stored = [
      SELECT LWC_Merge_Manifest_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :plan.Id
    ];
    System.assertEquals(null, stored.LWC_Merge_Manifest_JSON__c);
    Integer chunkCount = [
      SELECT COUNT()
      FROM Deployment_Plan_Snapshot__c
      WHERE Deployment_Plan__c = :plan.Id
      AND Snapshot_Type__c = 'LWC_MERGE_MANIFEST'
    ];
    System.assertEquals(0, chunkCount, 'Failed save must not create chunks');
  }

  @IsTest
  static void saveLwcMergeManifest_sessionBackendFailureNoDml() {
    calloutCount = 0;
    Connected_Org__c source = createOrg('SF1');
    Connected_Org__c dest = createOrg('SF2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-SF');

    Test.setMock(
      HttpCalloutMock.class,
      new MultiLwcReadMock(
        manifestReadResponse(comparison.Id, plan.Id),
        '{"success":false,"code":"LWC_SESSION_NOT_FOUND","error":"Unknown session."}',
        200,
        404
      )
    );

    Test.startTest();
    Map<String, Object> result = DeploymentPlanController.saveLwcMergeManifest(
      comparison.Id,
      plan.Id,
      SESSION_ID
    );
    Test.stopTest();

    System.assertEquals(false, result.get('success'));
    System.assertEquals(
      2,
      calloutCount,
      'Manifest read completes before session failure is evaluated'
    );
    System.assertEquals(
      'LWC_SESSION_NOT_FOUND',
      String.valueOf(result.get('code'))
    );
    System.assertEquals(false, result.get('gitMutationPerformed'));

    Deployment_Plan__c stored = [
      SELECT LWC_Merge_Manifest_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :plan.Id
    ];
    System.assertEquals(null, stored.LWC_Merge_Manifest_JSON__c);
  }

  @IsTest
  static void persistForTest_invalidJson() {
    Connected_Org__c source = createOrg('IJ1');
    Connected_Org__c dest = createOrg('IJ2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-IJ');

    Map<String, Object> result =
      DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
        comparison.Id,
        plan.Id,
        '{bad-json'
      );
    System.assertEquals(false, result.get('success'));
    System.assertEquals('INVALID_JSON', result.get('code'));
  }

  @IsTest
  static void persistForTest_missingIntegrityDigest() {
    Connected_Org__c source = createOrg('MD1');
    Connected_Org__c dest = createOrg('MD2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-MD');

    Map<String, Object> manifest = buildSealedManifest(comparison.Id, plan.Id);
    manifest.remove('integrityDigest');
    String envelope = JSON.serialize(
      new Map<String, Object>{
        'schemaVersion' => 1,
        'lwcMergeSessionId' => SESSION_ID,
        'comparisonId' => String.valueOf(comparison.Id),
        'deploymentPlanId' => String.valueOf(plan.Id),
        'lwcManifestId' => MANIFEST_ID,
        'sealedManifest' => manifest,
        'publicationEvidence' => new Map<String, Object>()
      }
    );

    Map<String, Object> result =
      DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
        comparison.Id,
        plan.Id,
        envelope
      );
    System.assertEquals(false, result.get('success'));
    System.assertEquals('INVALID_MANIFEST', result.get('code'));
  }

  @IsTest
  static void persistForTest_correlationMismatch() {
    Connected_Org__c source = createOrg('CM1');
    Connected_Org__c dest = createOrg('CM2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-CM');

    Map<String, Object> manifest = buildSealedManifest(comparison.Id, plan.Id);
    manifest.put('comparisonId', 'wrong-comparison');

    String envelope = JSON.serialize(
      new Map<String, Object>{
        'schemaVersion' => 1,
        'lwcMergeSessionId' => SESSION_ID,
        'comparisonId' => String.valueOf(comparison.Id),
        'deploymentPlanId' => String.valueOf(plan.Id),
        'lwcManifestId' => MANIFEST_ID,
        'sealedManifest' => manifest,
        'publicationEvidence' => new Map<String, Object>()
      }
    );

    Map<String, Object> result =
      DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
        comparison.Id,
        plan.Id,
        envelope
      );
    System.assertEquals(false, result.get('success'));
    System.assertEquals('CORRELATION_MISMATCH', result.get('code'));
  }

  @IsTest
  static void persistForTest_stripsSensitiveFields() {
    Connected_Org__c source = createOrg('SF1');
    Connected_Org__c dest = createOrg('SF2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-SF');

    Map<String, Object> manifest = buildSealedManifest(comparison.Id, plan.Id);
    manifest.put('refreshToken', 'must-not-persist');
    manifest.put(
      'bundles',
      new List<Object>{
        new Map<String, Object>{
          'contentBase64' => 'abc',
          'metadataName' => 'x',
          'bundleDirectory' => 'force-app/main/default/lwc/x',
          'bundleIdentity' => 'x::force-app/main/default/lwc/x',
          'files' => new List<Object>()
        }
      }
    );

    String envelope = JSON.serialize(
      new Map<String, Object>{
        'schemaVersion' => 1,
        'lwcMergeSessionId' => SESSION_ID,
        'comparisonId' => String.valueOf(comparison.Id),
        'deploymentPlanId' => String.valueOf(plan.Id),
        'lwcManifestId' => MANIFEST_ID,
        'sealedManifest' => manifest,
        'publicationEvidence' => new Map<String, Object>{
          'accessToken' => 'secret'
        }
      }
    );

    Map<String, Object> result =
      DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
        comparison.Id,
        plan.Id,
        envelope
      );
    System.assertEquals(true, result.get('success'));

    Deployment_Plan__c row = [
      SELECT LWC_Merge_Manifest_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :plan.Id
    ];
    System.assert(!row.LWC_Merge_Manifest_JSON__c.contains('must-not-persist'));
    System.assert(!row.LWC_Merge_Manifest_JSON__c.contains('contentBase64'));
    System.assert(!row.LWC_Merge_Manifest_JSON__c.contains('accessToken'));
  }

  @IsTest
  static void independence_savingLwcPreservesApexManifest() {
    Connected_Org__c source = createOrg('IN1');
    Connected_Org__c dest = createOrg('IN2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-IN');

    String apexJson = '{"mergeManifestId":"apex-1","mergeSessionId":"apex-sess"}';
    DeploymentPlanController.saveLatestApexMergeManifest(plan.Id, apexJson);

    Map<String, Object> result =
      DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
        comparison.Id,
        plan.Id,
        buildEnvelopeJson(
          comparison.Id,
          plan.Id,
          new Map<String, Object>{
            'publishState' => 'NOT_PUBLISHED',
            'revertState' => 'NOT_REVERTED'
          }
        )
      );
    System.assertEquals(true, result.get('success'));

    Deployment_Plan__c row = [
      SELECT Apex_Merge_Manifest_JSON__c, LWC_Merge_Manifest_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :plan.Id
    ];
    System.assertEquals(apexJson, row.Apex_Merge_Manifest_JSON__c);
    System.assertNotEquals(null, row.LWC_Merge_Manifest_JSON__c);
  }

  @IsTest
  static void independence_savingApexPreservesLwcManifest() {
    Connected_Org__c source = createOrg('IN3');
    Connected_Org__c dest = createOrg('IN4');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-IN2');

    Map<String, Object> lwcSave =
      DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
        comparison.Id,
        plan.Id,
        buildEnvelopeJson(
          comparison.Id,
          plan.Id,
          new Map<String, Object>{
            'publishState' => 'NOT_PUBLISHED',
            'revertState' => 'NOT_REVERTED'
          }
        )
      );
    System.assertEquals(true, lwcSave.get('success'));

  String lwcBefore = [
      SELECT LWC_Merge_Manifest_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :plan.Id
    ]
      .LWC_Merge_Manifest_JSON__c;

    DeploymentPlanController.saveLatestApexMergeManifest(
      plan.Id,
      '{"mergeManifestId":"apex-keep"}'
    );

    String lwcAfter = [
      SELECT LWC_Merge_Manifest_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :plan.Id
    ]
      .LWC_Merge_Manifest_JSON__c;
    System.assertEquals(lwcBefore, lwcAfter);
  }

  @IsTest
  static void retrieval_apexOnlyLwcOnlyMixedAndEmpty() {
    Connected_Org__c source = createOrg('RT1');
    Connected_Org__c dest = createOrg('RT2');
    Metadata_Comparison__c comparison = createComparison(source, dest);

    Deployment_Plan__c planNone = createPlan(comparison.Id, 'DP-RT0');
    stampPlanCreatedDate(
      planNone,
      Datetime.newInstance(2024, 3, 1, 10, 0, 0)
    );
    DeploymentPlanController.DeploymentPlanState emptyState =
      DeploymentPlanController.getLatestDeploymentPlanState(comparison.Id);
    System.assertEquals(null, emptyState.latestLwcMergeManifestJson);

    planNone.Apex_Merge_Manifest_JSON__c = '{"apexOnly":true}';
    update planNone;
    DeploymentPlanController.DeploymentPlanState apexOnly =
      DeploymentPlanController.getLatestDeploymentPlanState(comparison.Id);
    System.assertNotEquals(null, apexOnly.latestApexMergeManifestJson);
    System.assertEquals(null, apexOnly.latestLwcMergeManifestJson);

    Deployment_Plan__c planLwc = createPlan(comparison.Id, 'DP-RT-LWC');
    stampPlanCreatedDate(
      planLwc,
      Datetime.newInstance(2024, 3, 2, 10, 0, 0)
    );
    DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
      comparison.Id,
      planLwc.Id,
      buildEnvelopeJson(
        comparison.Id,
        planLwc.Id,
        new Map<String, Object>{
          'publishState' => 'NOT_PUBLISHED',
          'revertState' => 'NOT_REVERTED'
        }
      )
    );

    DeploymentPlanController.DeploymentPlanState lwcOnly =
      DeploymentPlanController.getLatestDeploymentPlanState(comparison.Id);
    System.assertNotEquals(null, lwcOnly.latestLwcMergeManifestJson);
    System.assertEquals(null, lwcOnly.latestApexMergeManifestJson);

    planLwc.Apex_Merge_Manifest_JSON__c = '{"mixed":true}';
    update planLwc;
    DeploymentPlanController.DeploymentPlanState mixed =
      DeploymentPlanController.getLatestDeploymentPlanState(comparison.Id);
    System.assertNotEquals(null, mixed.latestApexMergeManifestJson);
    System.assertNotEquals(null, mixed.latestLwcMergeManifestJson);
  }

  @IsTest
  static void publicationEvidence_variantsStoredAsReturned() {
    Connected_Org__c source = createOrg('PE1');
    Connected_Org__c dest = createOrg('PE2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan;

    List<Map<String, Object>> cases = new List<Map<String, Object>>{
      new Map<String, Object>{
        'publishState' => 'NOT_PUBLISHED',
        'revertState' => 'NOT_REVERTED'
      },
      new Map<String, Object>{
        'publishState' => 'PUBLISHED',
        'revertState' => 'NOT_REVERTED',
        'publishedCommitSha' => 'sha_pub',
        'manifestDigest' => INTEGRITY,
        'changedPathCount' => 2
      },
      new Map<String, Object>{
        'publishState' => 'NO_CHANGES',
        'revertState' => 'NOT_REVERTED'
      },
      new Map<String, Object>{
        'publishState' => 'PUBLISHED',
        'revertState' => 'NOT_REVERTED',
        'verificationScope' => 'historical_stored_evidence',
        'freshRemoteVerification' => false
      },
      new Map<String, Object>{
        'publishState' => 'PUBLISHED',
        'revertState' => 'NOT_REVERTED',
        'reconciliation' => new Map<String, Object>{
          'currentPathsVerified' => false
        }
      },
      new Map<String, Object>{
        'publishState' => 'PUBLISH_OUTCOME_UNKNOWN',
        'revertState' => 'NOT_REVERTED'
      },
      new Map<String, Object>{
        'publishState' => 'PUBLISHED',
        'revertState' => 'REVERT_OUTCOME_UNKNOWN'
      },
      new Map<String, Object>{
        'publishState' => 'PUBLISHED',
        'revertState' => 'REVERTED',
        'revertCommitSha' => 'sha_rev'
      }
    };

    Integer i = 0;
    for (Map<String, Object> publication : cases) {
      plan = createPlan(comparison.Id, 'DP-PE-' + i);
      stampPlanCreatedDate(
        plan,
        Datetime.newInstance(2024, 4, 1, 0, 0, 0).addHours(i)
      );
      Map<String, Object> result =
        DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
          comparison.Id,
          plan.Id,
          buildEnvelopeJson(comparison.Id, plan.Id, publication)
        );
      System.assertEquals(
        true,
        result.get('success'),
        'variant ' + i + ' persistence: ' + String.valueOf(result)
      );
      System.assertEquals(
        'INLINE',
        result.get('storageMode'),
        'variant ' + i + ' storage mode'
      );

      Deployment_Plan__c storedRow = [
        SELECT LWC_Merge_Manifest_JSON__c
        FROM Deployment_Plan__c
        WHERE Id = :plan.Id
      ];
      System.assertNotEquals(
        null,
        storedRow.LWC_Merge_Manifest_JSON__c,
        'variant ' + i + ': stored inline manifest required on plan ' + plan.Id
      );
      assertStoredEnvelopeCoreFields(
        storedRow.LWC_Merge_Manifest_JSON__c,
        comparison.Id,
        plan.Id,
        publication,
        null
      );
      i += 1;
    }
  }

  @IsTest
  static void saveLwc_clientPublicationCannotOverrideAuthoritativeRead() {
    calloutCount = 0;
    Connected_Org__c source = createOrg('CL1');
    Connected_Org__c dest = createOrg('CL2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-CL');

    Test.setMock(
      HttpCalloutMock.class,
      new MultiLwcReadMock(
        manifestReadResponse(comparison.Id, plan.Id),
        sessionReadResponse(
          new Map<String, Object>{
            'publishState' => 'NOT_PUBLISHED',
            'revertState' => 'NOT_REVERTED'
          }
        ),
        200,
        200
      )
    );

    Test.startTest();
    DeploymentPlanController.saveLwcMergeManifest(
      comparison.Id,
      plan.Id,
      SESSION_ID
    );
    Test.stopTest();

    Deployment_Plan__c row = [
      SELECT LWC_Merge_Manifest_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :plan.Id
    ];
    Map<String, Object> stored = (Map<String, Object>) JSON.deserializeUntyped(
      row.LWC_Merge_Manifest_JSON__c
    );
    Map<String, Object> evidence =
      (Map<String, Object>) stored.get('publicationEvidence');
    System.assertEquals('NOT_PUBLISHED', evidence.get('publishState'));
    System.assertEquals(true, stored.get('authoritativeBackendRead'));
  }

  @IsTest
  static void saveLwc_productionWriteRejectionBlocksPersist() {
    calloutCount = 0;
    Connected_Org__c source = createOrg('PR1');
    Connected_Org__c dest = createOrg('PR2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-PR');

    Test.setMock(
      HttpCalloutMock.class,
      new MultiLwcReadMock(
        manifestReadResponse(comparison.Id, plan.Id),
        '{"success":false,"code":"LWC_PUBLISH_NOT_AUTHORIZED","error":"Fail closed."}',
        200,
        403
      )
    );

    Test.startTest();
    Map<String, Object> result = DeploymentPlanController.saveLwcMergeManifest(
      comparison.Id,
      plan.Id,
      SESSION_ID
    );
    Test.stopTest();
    System.assertEquals(false, result.get('success'));
    System.assertEquals(2, calloutCount, 'Manifest and session read callouts required');
    System.assertEquals(false, result.get('gitMutationPerformed'));
  }

  @IsTest
  static void chunking_largeRoundTrip() {
    Connected_Org__c source = createOrg('CH1');
    Connected_Org__c dest = createOrg('CH2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-CH');

    String filler = '';
    while (filler.length() < 140000) {
      filler += 'Y';
    }
    Map<String, Object> manifest = buildSealedManifest(comparison.Id, plan.Id);
    manifest.put('bulkPadding', filler);

    String envelope = JSON.serialize(
      new Map<String, Object>{
        'schemaVersion' => 1,
        'persistedAt' => '2026-01-01T00:00:00.000Z',
        'lwcMergeSessionId' => SESSION_ID,
        'comparisonId' => String.valueOf(comparison.Id),
        'deploymentPlanId' => String.valueOf(plan.Id),
        'lwcManifestId' => MANIFEST_ID,
        'sealedManifest' => manifest,
        'publicationEvidence' => new Map<String, Object>{
          'publishState' => 'NOT_PUBLISHED',
          'revertState' => 'NOT_REVERTED'
        },
        'authoritativeBackendRead' => true
      }
    );
    System.assert(
      envelope.length() > 131072,
      'Envelope must exceed inline limit'
    );

    Test.startTest();
    Map<String, Object> saveResult =
      DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
        comparison.Id,
        plan.Id,
        envelope
      );
    DeploymentPlanController.DeploymentPlanState state =
      DeploymentPlanController.getLatestDeploymentPlanState(comparison.Id);
    Test.stopTest();

    System.assertEquals(true, saveResult.get('success'));
    System.assertEquals('CHUNKED', saveResult.get('storageMode'));
    System.assertEquals(
      envelope.length(),
      state.latestLwcMergeManifestJson.length(),
      'Reconstructed payload length must match stored envelope'
    );
    assertStoredEnvelopeCoreFields(
      state.latestLwcMergeManifestJson,
      comparison.Id,
      plan.Id,
      new Map<String, Object>{
        'publishState' => 'NOT_PUBLISHED',
        'revertState' => 'NOT_REVERTED'
      },
      filler
    );

    Deployment_Plan__c row = [
      SELECT LWC_Merge_Manifest_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :plan.Id
    ];
    System.assertEquals(null, row.LWC_Merge_Manifest_JSON__c);

    Integer chunkCount = [
      SELECT COUNT()
      FROM Deployment_Plan_Snapshot__c
      WHERE Deployment_Plan__c = :plan.Id
      AND Snapshot_Type__c = 'LWC_MERGE_MANIFEST'
    ];
    System.assert(chunkCount > 1, 'Expected multiple LWC chunks');
  }

  @IsTest
  static void chunking_replaceLargerWithSmallerClearsStaleChunks() {
    Connected_Org__c source = createOrg('CH2');
    Connected_Org__c dest = createOrg('CH3');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-CH2');

    String filler = '';
    while (filler.length() < 140000) {
      filler += 'Z';
    }
    Map<String, Object> manifestLarge = buildSealedManifest(
      comparison.Id,
      plan.Id
    );
    manifestLarge.put('bulkPadding', filler);
    String largeEnvelope = JSON.serialize(
      new Map<String, Object>{
        'schemaVersion' => 1,
        'lwcMergeSessionId' => SESSION_ID,
        'comparisonId' => String.valueOf(comparison.Id),
        'deploymentPlanId' => String.valueOf(plan.Id),
        'lwcManifestId' => MANIFEST_ID,
        'sealedManifest' => manifestLarge,
        'publicationEvidence' => new Map<String, Object>()
      }
    );
    DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
      comparison.Id,
      plan.Id,
      largeEnvelope
    );

    String smallEnvelope = buildEnvelopeJson(
      comparison.Id,
      plan.Id,
      new Map<String, Object>{
        'publishState' => 'NOT_PUBLISHED',
        'revertState' => 'NOT_REVERTED'
      }
    );
    DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
      comparison.Id,
      plan.Id,
      smallEnvelope
    );

    Integer chunkCount = [
      SELECT COUNT()
      FROM Deployment_Plan_Snapshot__c
      WHERE Deployment_Plan__c = :plan.Id
      AND Snapshot_Type__c = 'LWC_MERGE_MANIFEST'
    ];
    System.assertEquals(
      0,
      chunkCount,
      'Inline replace must delete stale LWC chunks'
    );

    Deployment_Plan__c row = [
      SELECT LWC_Merge_Manifest_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :plan.Id
    ];
    assertStoredEnvelopeCoreFields(
      row.LWC_Merge_Manifest_JSON__c,
      comparison.Id,
      plan.Id,
      new Map<String, Object>{
        'publishState' => 'NOT_PUBLISHED',
        'revertState' => 'NOT_REVERTED'
      },
      null
    );
  }

  @IsTest
  static void chunking_incompleteLwcChunksNotHydrated() {
    Connected_Org__c source = createOrg('CH4');
    Connected_Org__c dest = createOrg('CH5');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-CH3');

    insert new Deployment_Plan_Snapshot__c(
      Deployment_Plan__c = plan.Id,
      Snapshot_Type__c = 'LWC_MERGE_MANIFEST',
      Snapshot_Status__c = 'COMPLETE',
      Snapshot_Key__c = 'lwc-partial',
      Chunk_Number__c = 1,
      Total_Chunks__c = 2,
      Payload_Chunk__c = '{"incomplete":true',
      Completed_At__c = Datetime.now()
    );

    DeploymentPlanController.DeploymentPlanState state =
      DeploymentPlanController.getLatestDeploymentPlanState(comparison.Id);
    System.assertEquals(null, state.latestLwcMergeManifestJson);
  }

  @IsTest
  static void chunking_lwcIndependentFromDeploymentValidationChunks() {
    Connected_Org__c source = createOrg('CH6');
    Connected_Org__c dest = createOrg('CH7');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-CH4');

    String filler = '';
    while (filler.length() < 140000) {
      filler += 'V';
    }
    DeploymentPlanController.saveLatestDeploymentValidationSnapshot(
      plan.Id,
      '{"bulk":"' + filler + '"}',
      'READY'
    );

    Map<String, Object> manifest = buildSealedManifest(comparison.Id, plan.Id);
    manifest.put('bulkPadding', filler);
    String lwcEnvelope = JSON.serialize(
      new Map<String, Object>{
        'schemaVersion' => 1,
        'lwcMergeSessionId' => SESSION_ID,
        'comparisonId' => String.valueOf(comparison.Id),
        'deploymentPlanId' => String.valueOf(plan.Id),
        'lwcManifestId' => MANIFEST_ID,
        'sealedManifest' => manifest,
        'publicationEvidence' => new Map<String, Object>()
      }
    );
    DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
      comparison.Id,
      plan.Id,
      lwcEnvelope
    );

    Integer validationChunks = [
      SELECT COUNT()
      FROM Deployment_Plan_Snapshot__c
      WHERE Deployment_Plan__c = :plan.Id
      AND Snapshot_Type__c = 'DEPLOYMENT_VALIDATION'
    ];
    Integer lwcChunks = [
      SELECT COUNT()
      FROM Deployment_Plan_Snapshot__c
      WHERE Deployment_Plan__c = :plan.Id
      AND Snapshot_Type__c = 'LWC_MERGE_MANIFEST'
    ];
    System.assert(validationChunks > 1);
    System.assert(lwcChunks > 1);

    DeploymentPlanController.DeploymentPlanState state =
      DeploymentPlanController.getLatestDeploymentPlanState(comparison.Id);
    System.assertNotEquals(null, state.latestDeploymentValidationJson);
    System.assertNotEquals(null, state.latestLwcMergeManifestJson);
  }

  @IsTest
  static void persistenceFailureDoesNotImplyGitMutation() {
    Connected_Org__c source = createOrg('PF1');
    Connected_Org__c dest = createOrg('PF2');
    Metadata_Comparison__c comparison = createComparison(source, dest);

    Map<String, Object> bogusPlanResult =
      DeploymentPlanController.saveLwcMergeManifest(
        comparison.Id,
        UserInfo.getUserId(),
        SESSION_ID
      );
    System.assertEquals(false, bogusPlanResult.get('success'));
    System.assertEquals(false, bogusPlanResult.get('gitMutationPerformed'));
  }

  private static void assertPlanHasNoLwcManifest(Id planId) {
    Deployment_Plan__c row = [
      SELECT LWC_Merge_Manifest_JSON__c
      FROM Deployment_Plan__c
      WHERE Id = :planId
    ];
    System.assertEquals(null, row.LWC_Merge_Manifest_JSON__c);
    Integer chunkCount = [
      SELECT COUNT()
      FROM Deployment_Plan_Snapshot__c
      WHERE Deployment_Plan__c = :planId
      AND Snapshot_Type__c = 'LWC_MERGE_MANIFEST'
    ];
    System.assertEquals(0, chunkCount);
  }

  @IsTest
  static void persistForTest_requiresCorrelationIds() {
    Map<String, Object> missingComparison =
      DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
        null,
        UserInfo.getUserId(),
        '{}'
      );
    Map<String, Object> missingPlan =
      DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
        UserInfo.getUserId(),
        null,
        '{}'
      );
    System.assertEquals(false, missingComparison.get('success'));
    System.assertEquals(false, missingPlan.get('success'));
    System.assert(
      String.valueOf(missingComparison.get('message'))
        .contains('comparisonId and deploymentPlanId'),
      String.valueOf(missingComparison.get('message'))
    );
  }

  @IsTest
  static void persistForTest_planComparisonMismatchReturnsFailureMap() {
    Connected_Org__c source = createOrg('PM1');
    Connected_Org__c dest = createOrg('PM2');
    Metadata_Comparison__c comparisonA = createComparison(source, dest);
    Metadata_Comparison__c comparisonB = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparisonA.Id, 'DP-PM');

    Map<String, Object> result =
      DeploymentPlanController.persistValidatedLwcManifestEnvelopeForTest(
        comparisonB.Id,
        plan.Id,
        buildEnvelopeJson(
          comparisonA.Id,
          plan.Id,
          new Map<String, Object>{
            'publishState' => 'NOT_PUBLISHED',
            'revertState' => 'NOT_REVERTED'
          }
        )
      );
    System.assertEquals(false, result.get('success'));
    System.assertEquals(
      'Script-thrown exception',
      String.valueOf(result.get('message'))
    );
    assertPlanHasNoLwcManifest(plan.Id);
  }

  @IsTest
  static void saveLwc_authoritativeManifestNonJsonNoDml() {
    calloutCount = 0;
    Connected_Org__c source = createOrg('NJ1');
    Connected_Org__c dest = createOrg('NJ2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-NJ1');

    Test.setMock(
      HttpCalloutMock.class,
      new MultiLwcReadMock(
        'not-json-manifest',
        sessionReadResponse(
          new Map<String, Object>{
            'publishState' => 'NOT_PUBLISHED',
            'revertState' => 'NOT_REVERTED'
          }
        ),
        200,
        200
      )
    );

    Test.startTest();
    Map<String, Object> result = DeploymentPlanController.saveLwcMergeManifest(
      comparison.Id,
      plan.Id,
      SESSION_ID
    );
    Test.stopTest();

    System.assertEquals(false, result.get('success'));
    System.assertEquals(2, calloutCount);
    System.assertEquals(
      'Backend returned a non-JSON response.',
      String.valueOf(result.get('message')),
      'Manifest read non-JSON is normalized before buildLwcManifestEnvelopeFromBackend'
    );
    System.assertEquals(
      null,
      result.get('code'),
      'LwcMergeController invalid-response envelopes omit backend code fields'
    );
    System.assertEquals(false, result.get('gitMutationPerformed'));
    assertPlanHasNoLwcManifest(plan.Id);
  }

  @IsTest
  static void saveLwc_authoritativeSessionNonJsonNoDml() {
    calloutCount = 0;
    Connected_Org__c source = createOrg('NJ2');
    Connected_Org__c dest = createOrg('NJ3');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-NJ2');

    Test.setMock(
      HttpCalloutMock.class,
      new MultiLwcReadMock(
        manifestReadResponse(comparison.Id, plan.Id),
        'not-json-session',
        200,
        200
      )
    );

    Test.startTest();
    Map<String, Object> result = DeploymentPlanController.saveLwcMergeManifest(
      comparison.Id,
      plan.Id,
      SESSION_ID
    );
    Test.stopTest();

    System.assertEquals(false, result.get('success'));
    System.assertEquals(2, calloutCount);
    System.assertEquals(
      'Backend returned a non-JSON response.',
      String.valueOf(result.get('message')),
      'Session read non-JSON is normalized after valid manifest read'
    );
    System.assertEquals(
      null,
      result.get('code'),
      'LwcMergeController invalid-response envelopes omit backend code fields'
    );
    System.assertEquals(false, result.get('gitMutationPerformed'));
    assertPlanHasNoLwcManifest(plan.Id);
  }

  @IsTest
  static void saveLwc_backendMissingSealedManifestNoDml() {
    calloutCount = 0;
    Connected_Org__c source = createOrg('MS1');
    Connected_Org__c dest = createOrg('MS2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-MS');

    Test.setMock(
      HttpCalloutMock.class,
      new MultiLwcReadMock(
        '{"success":true,"lwcMergeSessionId":"' +
          SESSION_ID +
          '"}',
        sessionReadResponse(
          new Map<String, Object>{
            'publishState' => 'NOT_PUBLISHED',
            'revertState' => 'NOT_REVERTED'
          }
        ),
        200,
        200
      )
    );

    Test.startTest();
    Map<String, Object> result = DeploymentPlanController.saveLwcMergeManifest(
      comparison.Id,
      plan.Id,
      SESSION_ID
    );
    Test.stopTest();

    System.assertEquals(false, result.get('success'));
    System.assertEquals(
      'INVALID_MANIFEST',
      String.valueOf(result.get('code'))
    );
    assertPlanHasNoLwcManifest(plan.Id);
  }

  @IsTest
  static void saveLwc_backendSealedManifestMissingDigestNoDml() {
    calloutCount = 0;
    Connected_Org__c source = createOrg('MD1');
    Connected_Org__c dest = createOrg('MD2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-MDG');

    Map<String, Object> manifest = buildSealedManifest(comparison.Id, plan.Id);
    manifest.remove('integrityDigest');
    String manifestBody = JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'lwcMergeSessionId' => SESSION_ID,
        'manifest' => manifest
      }
    );

    Test.setMock(
      HttpCalloutMock.class,
      new MultiLwcReadMock(
        manifestBody,
        sessionReadResponse(
          new Map<String, Object>{
            'publishState' => 'NOT_PUBLISHED',
            'revertState' => 'NOT_REVERTED'
          }
        ),
        200,
        200
      )
    );

    Test.startTest();
    Map<String, Object> result = DeploymentPlanController.saveLwcMergeManifest(
      comparison.Id,
      plan.Id,
      SESSION_ID
    );
    Test.stopTest();

    System.assertEquals(false, result.get('success'));
    System.assertEquals(
      'INVALID_MANIFEST',
      String.valueOf(result.get('code'))
    );
    System.assert(
      String.valueOf(result.get('message')).contains('integrityDigest'),
      String.valueOf(result.get('message'))
    );
    assertPlanHasNoLwcManifest(plan.Id);
  }

  @IsTest
  static void saveLwc_backendSealedManifestBundlesRequiredNoDml() {
    calloutCount = 0;
    Connected_Org__c source = createOrg('BN1');
    Connected_Org__c dest = createOrg('BN2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-BND');

    Map<String, Object> manifest = buildSealedManifest(comparison.Id, plan.Id);
    manifest.remove('bundles');
    String manifestBody = JSON.serialize(
      new Map<String, Object>{
        'success' => true,
        'lwcMergeSessionId' => SESSION_ID,
        'manifest' => manifest
      }
    );

    Test.setMock(
      HttpCalloutMock.class,
      new MultiLwcReadMock(
        manifestBody,
        sessionReadResponse(
          new Map<String, Object>{
            'publishState' => 'NOT_PUBLISHED',
            'revertState' => 'NOT_REVERTED'
          }
        ),
        200,
        200
      )
    );

    Test.startTest();
    Map<String, Object> result = DeploymentPlanController.saveLwcMergeManifest(
      comparison.Id,
      plan.Id,
      SESSION_ID
    );
    Test.stopTest();

    System.assertEquals(false, result.get('success'));
    System.assertEquals(
      'INVALID_MANIFEST',
      String.valueOf(result.get('code'))
    );
    System.assert(
      String.valueOf(result.get('message')).contains('bundles'),
      String.valueOf(result.get('message'))
    );
    assertPlanHasNoLwcManifest(plan.Id);
  }

  @IsTest
  static void saveLwc_backendFailureMessageOnlyNoDml() {
    calloutCount = 0;
    Connected_Org__c source = createOrg('FM1');
    Connected_Org__c dest = createOrg('FM2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-FM');

    Test.setMock(
      HttpCalloutMock.class,
      new MultiLwcReadMock(
        '{"success":false,"message":"Authoritative manifest unavailable."}',
        sessionReadResponse(
          new Map<String, Object>{
            'publishState' => 'NOT_PUBLISHED',
            'revertState' => 'NOT_REVERTED'
          }
        ),
        200,
        200
      )
    );

    Test.startTest();
    Map<String, Object> result = DeploymentPlanController.saveLwcMergeManifest(
      comparison.Id,
      plan.Id,
      SESSION_ID
    );
    Test.stopTest();

    System.assertEquals(false, result.get('success'));
    System.assertEquals(
      'Authoritative manifest unavailable.',
      String.valueOf(result.get('message'))
    );
    assertPlanHasNoLwcManifest(plan.Id);
  }

  @IsTest
  static void saveLwc_backendCodeWithoutExplicitSuccessNoDml() {
    calloutCount = 0;
    Connected_Org__c source = createOrg('FC1');
    Connected_Org__c dest = createOrg('FC2');
    Metadata_Comparison__c comparison = createComparison(source, dest);
    Deployment_Plan__c plan = createPlan(comparison.Id, 'DP-FC');

    Test.setMock(
      HttpCalloutMock.class,
      new MultiLwcReadMock(
        '{"code":"LWC_READ_INCOMPLETE","error":"Incomplete payload."}',
        sessionReadResponse(
          new Map<String, Object>{
            'publishState' => 'NOT_PUBLISHED',
            'revertState' => 'NOT_REVERTED'
          }
        ),
        200,
        200
      )
    );

    Test.startTest();
    Map<String, Object> result = DeploymentPlanController.saveLwcMergeManifest(
      comparison.Id,
      plan.Id,
      SESSION_ID
    );
    Test.stopTest();

    System.assertEquals(false, result.get('success'));
    System.assertEquals(
      'LWC_READ_INCOMPLETE',
      String.valueOf(result.get('code'))
    );
    System.assertEquals(
      'Incomplete payload.',
      String.valueOf(result.get('message'))
    );
    assertPlanHasNoLwcManifest(plan.Id);
  }
}