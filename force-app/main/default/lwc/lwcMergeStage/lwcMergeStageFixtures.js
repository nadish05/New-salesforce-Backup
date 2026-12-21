export const ELIGIBLE_BUNDLE = {
    metadataName: 'customerDashboard',
    bundleDirectory: 'force-app/main/default/lwc/customerDashboard',
    selectedFilePaths: [
        'force-app/main/default/lwc/customerDashboard/customerDashboard.js'
    ]
};

export const BUNDLE_IDENTITY =
    'customerDashboard::force-app/main/default/lwc/customerDashboard';

export const MAIN_JS_RELATIVE =
    'force-app/main/default/lwc/customerDashboard/customerDashboard.js';

export function boundedContentReadResponse(options = {}) {
    const revision = options.revision ?? 2;
    const relativePath = options.relativePath || MAIN_JS_RELATIVE;
    return {
        success: true,
        lwcMergeSessionId: options.lwcMergeSessionId || 'lwc_sess_ui_1',
        revision,
        sessionEnvelopeProjection: 'CONTENT_READ_BOUNDED',
        fileContentPreview: {
            bundleId: BUNDLE_IDENTITY,
            relativePath,
            revision,
            fileType: 'javascript',
            changeClassification: 'BOTH_MODIFIED_DIFFERENTLY',
            resolutionStatus: options.resolutionStatus || 'METHOD_MERGE_REQUIRED',
            base: { availability: 'ABSENT', text: null },
            source: {
                availability: 'PRESENT',
                text: options.sourceText || 'source preview'
            },
            destination: {
                availability: 'PRESENT',
                text: options.destinationText || 'destination preview'
            },
            proposed: options.proposed || {
                availability: 'UNRESOLVED',
                text: null
            },
            inspectionScope: options.inspectionScope
        }
    };
}

export const DECL_CALCULATE_TOTAL =
    'class:CustomerDashboard:instance:method:calculateTotal';

export const DECL_LOAD_CUSTOMERS =
    'class:CustomerDashboard:instance:method:loadCustomers';

export const DECL_SOURCE_GAP =
    'module:gap:before:module:export-default-class:CustomerDashboard';

export const DECL_TOTAL_VALUE_GETTER =
    'class:CustomerDashboard:instance:getter:totalValue';

function methodMergePreviewUnresolved() {
    return {
        metadataName: 'customerDashboard',
        relativePath: 'customerDashboard.js',
        unresolvedDeclarationCount: 1,
        deletionPendingCount: 0,
        fullyResolved: false,
        parseFailures: [],
        orderingConflicts: [],
        structuralVerification: {
            verified: false,
            reason: 'Not composed because unresolved declaration conflicts remain.'
        },
        composedContent: null,
        declarations: [
            {
                declarationId: 'module:import:lightning/platformResourceLoader',
                name: 'import lightning/platformResourceLoader',
                kind: 'IMPORT',
                status: 'AUTO_RESOLVED',
                baseText: null,
                sourceText: "import { loadScript } from 'lightning/platformResourceLoader';",
                destText:
                    "import { loadScript } from 'lightning/platformResourceLoader';",
                selectedText:
                    "import { loadScript } from 'lightning/platformResourceLoader';",
                included: true,
                orderRank: 0,
                isGap: false
            },
            {
                declarationId: DECL_SOURCE_GAP,
                name: 'module-gap',
                kind: 'SOURCE_GAP',
                status: 'AUTO_RESOLVED',
                baseText: '',
                sourceText: '\n',
                destText: '\n',
                selectedText: '\n',
                included: true,
                isGap: true,
                orderRank: 1
            },
            {
                declarationId: 'class:CustomerDashboard:class-header',
                name: 'CustomerDashboard',
                kind: 'CLASS_HEADER',
                status: 'AUTO_RESOLVED',
                baseText: null,
                sourceText: 'export default class CustomerDashboard extends LightningElement {',
                destText: 'export default class CustomerDashboard extends LightningElement {',
                selectedText:
                    'export default class CustomerDashboard extends LightningElement {',
                included: true,
                isClassHeader: true,
                orderRank: 2
            },
            {
                declarationId: DECL_CALCULATE_TOTAL,
                name: 'calculateTotal',
                kind: 'METHOD',
                status: 'CONFLICT',
                baseText: '    calculateTotal() { return 1; }',
                sourceText: '    calculateTotal() { return this.sum; }',
                destText: '    calculateTotal() { return this.total; }',
                selectedText: null,
                included: true,
                orderRank: 3
            },
            {
                declarationId: DECL_TOTAL_VALUE_GETTER,
                name: 'totalValue',
                kind: 'GETTER',
                status: 'AUTO_RESOLVED',
                baseText: '    get totalValue() { return 0; }',
                sourceText: '    get totalValue() { return this.sum; }',
                destText: '    get totalValue() { return this.sum; }',
                selectedText: '    get totalValue() { return this.sum; }',
                included: true,
                orderRank: 4
            },
            {
                declarationId: DECL_LOAD_CUSTOMERS,
                name: 'loadCustomers',
                kind: 'METHOD',
                status: 'DELETION_PENDING',
                baseText: '    loadCustomers() { return []; }',
                sourceText: null,
                destText: '    loadCustomers() { return []; }',
                selectedText: null,
                included: false,
                orderRank: 5
            }
        ]
    };
}

export function previewSessionPayload() {
    return {
        success: true,
        lwcMergeSessionId: 'lwc_sess_ui_1',
        status: 'RESOLVING',
        revision: 2,
        previewIdentity: 'preview_identity_1',
        readiness: {
            readyToSeal: false,
            requirements: {
                unresolvedFiles: 1,
                missingScopeApprovals: 1,
                missingDeletionApprovals: 0,
                bundleRemovalReviews: 0,
                structuralBlockers: 0,
                orderingBlockers: 0
            }
        },
        bundles: [
            {
                bundleIdentity: BUNDLE_IDENTITY,
                metadataName: 'customerDashboard',
                bundleDirectory:
                    'force-app/main/default/lwc/customerDashboard',
                selectedFilePaths: ELIGIBLE_BUNDLE.selectedFilePaths,
                scopeApprovals: [],
                deletionApprovals: [],
                preview: {
                    summary: {
                        requiresBundleRemovalReview: false
                    },
                    files: [
                        {
                            relativePath:
                                'force-app/main/default/lwc/customerDashboard/customerDashboard.css',
                            bundleRelativePath: 'customerDashboard.css',
                            fileType: 'css',
                            selectedForDeployment: true,
                            changeClassification: 'BOTH_MODIFIED_DIFFERENTLY',
                            resolutionStatus: 'UNRESOLVED_CONFLICT',
                            proposedDestinationImpact:
                                'DESTINATION_IMPACT_UNRESOLVED',
                            conflict: {
                                kind: 'TEXT_CONFLICT',
                                message:
                                    'Three-way text merge produced overlapping changes.',
                                previewText: '<<<<<<< conflict',
                                contentRefs: {
                                    source: {
                                        exists: true,
                                        contentKind: 'text',
                                        byteLength: 120,
                                        sha256: 'abc'
                                    },
                                    destination: {
                                        exists: true,
                                        contentKind: 'text',
                                        byteLength: 130,
                                        sha256: 'def'
                                    }
                                }
                            }
                        },
                        {
                            relativePath: MAIN_JS_RELATIVE,
                            bundleRelativePath: 'customerDashboard.js',
                            fileType: 'js',
                            selectedForDeployment: true,
                            changeClassification: 'BOTH_MODIFIED_DIFFERENTLY',
                            resolutionStatus: 'METHOD_MERGE_REQUIRED',
                            requiresMethodMerge: true,
                            methodMergePreview: methodMergePreviewUnresolved(),
                            conflict: {
                                kind: 'METHOD_MERGE_REQUIRED',
                                message:
                                    'Main component JavaScript requires method-level declaration resolution.'
                            }
                        },
                        {
                            relativePath:
                                'force-app/main/default/lwc/customerDashboard/customerDashboardHelper.js',
                            bundleRelativePath: 'customerDashboardHelper.js',
                            fileType: 'js',
                            selectedForDeployment: false,
                            changeClassification: 'SOURCE_MODIFIED',
                            resolutionStatus: 'AUTO_RESOLVED',
                            requiresScopeApproval: true,
                            changedRelativeToSource: true
                        }
                    ]
                }
            }
        ]
    };
}

export function previewAfterDeclarationAcceptSource() {
    const base = previewSessionPayload();
    const bundle = base.bundles[0];
    const mainJs = bundle.preview.files.find(
        (file) => file.relativePath === MAIN_JS_RELATIVE
    );
    mainJs.methodMergePreview = {
        ...mainJs.methodMergePreview,
        unresolvedDeclarationCount: 0,
        fullyResolved: false,
        declarations: mainJs.methodMergePreview.declarations.map((entry) => {
            if (entry.declarationId !== DECL_CALCULATE_TOTAL) {
                return entry;
            }
            return {
                ...entry,
                status: 'RESOLVED',
                selectedText: entry.sourceText,
                selectedSide: 'SOURCE'
            };
        })
    };
    return { ...base, revision: 3 };
}

export function previewAfterDeletionBranchResolve() {
    const base = previewAfterDeclarationAcceptSource();
    const bundle = base.bundles[0];
    const mainJs = bundle.preview.files.find(
        (file) => file.relativePath === MAIN_JS_RELATIVE
    );

    mainJs.methodMergePreview.declarations =
        mainJs.methodMergePreview.declarations.map((entry) => {
            if (entry.declarationId !== DECL_LOAD_CUSTOMERS) {
                return entry;
            }
            return {
                ...entry,
                status: 'RESOLVED',
                included: false,
                selectedText: null,
                selectedSide: 'SOURCE',
                requiresDeletionApproval: true
            };
        });

    mainJs.methodMergePreview.composedContent =
        'import { loadScript } from \'lightning/platformResourceLoader\';\nexport default class CustomerDashboard extends LightningElement {\n    calculateTotal() { return this.sum; }\n}';

    mainJs.methodMergePreview.fullyResolved = false;
    base.readiness.requirements.missingDeletionApprovals = 1;

    return { ...base, revision: 4 };
}

export function previewStructuralBlocked() {
    const base = previewSessionPayload();
    const mainJs = base.bundles[0].preview.files.find(
        (file) => file.relativePath === MAIN_JS_RELATIVE
    );
    mainJs.methodMergePreview.declarations =
        mainJs.methodMergePreview.declarations.map((entry) =>
            entry.declarationId === DECL_CALCULATE_TOTAL
                ? { ...entry, status: 'RESOLVED', selectedText: entry.sourceText }
                : entry
        );
    mainJs.methodMergePreview.unresolvedDeclarationCount = 0;
    mainJs.methodMergePreview.fullyResolved = false;
    mainJs.methodMergePreview.structuralVerification = {
        verified: false,
        reason: 'Composed JavaScript is missing declaration.'
    };
    return base;
}

export const OBSERVED_REMOTE_HEAD_SHA =
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

export const SEALED_MANIFEST = {
    lwcManifestId: 'lwc_manifest_ui_1',
    integrityDigest:
        'a665a45920422f9d417e4867efdc4fb8a04a1f3fff1fa07e998e86f7f7a27ae3',
    changedPathCount: 3
};

export function previewReadyToSeal() {
    const base = previewSessionPayload();
    return {
        ...base,
        revision: 5,
        readiness: {
            readyToSeal: true,
            requirements: {
                unresolvedFiles: 0,
                missingScopeApprovals: 0,
                missingDeletionApprovals: 0,
                bundleRemovalReviews: 0,
                structuralBlockers: 0,
                orderingBlockers: 0
            }
        }
    };
}

export function sealSuccessPayload() {
    return {
        success: true,
        lwcMergeSessionId: 'lwc_sess_ui_1',
        status: 'SEALED',
        revision: 6,
        manifest: { ...SEALED_MANIFEST }
    };
}

/** Live-like post-seal session: SEALED, readyToSeal still true, revision 4. */
export function sealSuccessPayloadLiveLike() {
    return {
        success: true,
        lwcMergeSessionId: 'lwc_sess_ui_1',
        status: 'SEALED',
        revision: 4,
        manifest: { ...SEALED_MANIFEST }
    };
}

export function verifiedPublishResponse() {
    return {
        success: true,
        lwcMergeSessionId: 'lwc_sess_ui_1',
        revision: 7,
        idempotent: false,
        publishOperationId: 'lwc_pub_op_test',
        publication: {
            publishState: 'PUBLISHED',
            revertState: 'NOT_REVERTED',
            publicationId: 'pub-lwc-sess-ui-1',
            lwcMergeSessionId: 'lwc_sess_ui_1',
            publishedCommitSha: OBSERVED_REMOTE_HEAD_SHA,
            observedRemoteHeadSha: OBSERVED_REMOTE_HEAD_SHA,
            manifestDigest: SEALED_MANIFEST.integrityDigest,
            currentPathsVerified: true,
            freshRemoteVerification: true,
            verificationScope: 'fresh_remote_observation',
            destinationPinDrift: { status: 'unchanged', expected: 'd1', actual: 'd1' },
            reconciliation: {
                currentPathsVerified: true,
                destinationPinDrift: { status: 'unchanged' }
            }
        },
        gitWorkspaceStatus: {
            mergeKind: 'LWC',
            sourceBranch: 'Gym',
            publishOutcome: 'PUBLISHED',
            publishedCommitSha: OBSERVED_REMOTE_HEAD_SHA,
            observedRemoteHeadSha: OBSERVED_REMOTE_HEAD_SHA,
            affectedPathCount: 1,
            gitCommitCreated: true,
            remoteVerificationSucceeded: true,
            historicalResponseOnly: false
        }
    };
}

export function verifiedNoChangesResponse() {
    return {
        success: true,
        lwcMergeSessionId: 'lwc_sess_ui_1',
        revision: 7,
        idempotent: false,
        publication: {
            publishState: 'NO_CHANGES',
            revertState: 'NOT_REVERTED',
            publicationId: 'pub-lwc-no-changes',
            lwcMergeSessionId: 'lwc_sess_ui_1',
            publishedCommitSha: null,
            observedRemoteHeadSha: OBSERVED_REMOTE_HEAD_SHA,
            manifestDigest: SEALED_MANIFEST.integrityDigest,
            currentPathsVerified: true,
            freshRemoteVerification: true,
            verificationScope: 'fresh_remote_observation',
            destinationPinDrift: { status: 'unchanged' },
            reconciliation: {
                currentPathsVerified: true,
                destinationPinDrift: { status: 'unchanged' }
            }
        },
        gitWorkspaceStatus: {
            mergeKind: 'LWC',
            publishOutcome: 'NO_CHANGES',
            noGitChangesRequired: true,
            remoteVerificationSucceeded: true,
            observedRemoteHeadSha: OBSERVED_REMOTE_HEAD_SHA,
            historicalResponseOnly: false
        }
    };
}

export function historicalIdempotentPublishResponse() {
    return {
        success: true,
        revision: 7,
        idempotent: true,
        publication: {
            publishState: 'PUBLISHED',
            revertState: 'NOT_REVERTED',
            publishedCommitSha: 'c0ffeeabc123',
            currentPathsVerified: true,
            freshRemoteVerification: false,
            verificationScope: 'historical_stored_evidence'
        }
    };
}

export function publishPathsUnverifiedResponse() {
    return {
        success: true,
        revision: 7,
        publication: {
            publishState: 'PUBLISHED',
            publishedCommitSha: 'c0ffeeabc123',
            currentPathsVerified: false,
            freshRemoteVerification: true,
            verificationScope: 'fresh_remote_observation',
            reconciliation: { currentPathsVerified: false }
        }
    };
}

export function publishDestinationPinDriftResponse() {
    return {
        success: true,
        revision: 7,
        publication: {
            publishState: 'PUBLISHED',
            publishedCommitSha: 'c0ffeeabc123',
            currentPathsVerified: true,
            freshRemoteVerification: true,
            verificationScope: 'fresh_remote_observation',
            reconciliation: { currentPathsVerified: true },
            destinationPinDrift: { status: 'drifted' }
        }
    };
}

export function publishAuthBlockedResponse() {
    return {
        success: false,
        statusCode: 403,
        code: 'LWC_PUBLISH_NOT_AUTHORIZED',
        error: 'Production Git write is not authorized.'
    };
}

export function publishOutcomeUncertainResponse() {
    return {
        success: false,
        mutationOutcomeUnknown: true,
        transportOutcome: 'UNKNOWN',
        operation: 'publish',
        error: 'Publication outcome unknown.'
    };
}

export function revertVerifiedResponse() {
    const revertSha = 'cccccccccccccccccccccccccccccccccccccccc';
    return {
        success: true,
        revision: 8,
        idempotent: false,
        publication: {
            publishState: 'PUBLISHED',
            revertState: 'REVERTED',
            revertCommitSha: revertSha,
            observedRemoteHeadSha: revertSha,
            freshRemoteVerification: true,
            verificationScope: 'fresh_remote_observation'
        },
        gitWorkspaceStatus: {
            mergeKind: 'LWC',
            publishOutcome: 'REVERTED',
            publishedCommitSha: revertSha,
            remoteVerificationSucceeded: true,
            historicalResponseOnly: false
        }
    };
}

export const E2E_BUNDLE_IDENTITY =
    'lwcMergeE2ETest::force-app/main/default/lwc/lwcMergeE2ETest';

export const E2E_JS_RELATIVE =
    'force-app/main/default/lwc/lwcMergeE2ETest/lwcMergeE2ETest.js';

export const E2E_COMPOSED_JS = `import { LightningElement } from 'lwc';

export default class LwcMergeE2ETest extends LightningElement {
    count = 0;
    message = 'Welcome';

    handleGreeting() {
        this.message = 'Hello from Source Org!';
    }

    handleIncrement() {
        this.count += 5;
    }

    handleReset() {
        this.count = 0;
        this.message = 'Welcome';
    }
}`;

export function e2eJsContentPreview(previewOverrides = {}) {
    const fileContentPreview = {
        bundleId: E2E_BUNDLE_IDENTITY,
        relativePath: E2E_JS_RELATIVE,
        revision: 3,
        fileType: 'javascript',
        changeClassification: 'BOTH_ADDED_DIFFERENTLY',
        resolutionStatus: 'RESOLVED',
        base: {
            availability: 'ABSENT',
            encoding: null,
            text: null
        },
        source: {
            availability: 'PRESENT',
            encoding: 'utf-8',
            text: "handleGreeting() { this.message = 'Hello from Source Org!'; }"
        },
        destination: {
            availability: 'PRESENT',
            encoding: 'utf-8',
            text: "handleGreeting() { this.message = 'Hello User'; }"
        },
        proposed: {
            availability: 'PRESENT',
            encoding: 'utf-8',
            text: E2E_COMPOSED_JS
        },
        ...previewOverrides
    };

    return {
        success: true,
        lwcMergeSessionId: 'lwc_sess_e2e',
        revision: 3,
        sessionEnvelopeProjection: 'CONTENT_READ_BOUNDED',
        fileContentPreview
    };
}

export function e2ePreviewSessionPayload() {
    return {
        success: true,
        lwcMergeSessionId: 'lwc_sess_e2e',
        revision: 3,
        previewIdentity: 'preview-e2e',
        bundles: [
            {
                bundleIdentity: E2E_BUNDLE_IDENTITY,
                metadataName: 'lwcMergeE2ETest',
                bundleDirectory: 'force-app/main/default/lwc/lwcMergeE2ETest',
                preview: {
                    files: [
                        {
                            relativePath: E2E_JS_RELATIVE,
                            bundleRelativePath: 'lwcMergeE2ETest.js',
                            fileType: 'javascript',
                            changeClassification: 'BOTH_ADDED_DIFFERENTLY',
                            resolutionStatus: 'METHOD_MERGE_REQUIRED',
                            requiresMethodMerge: true,
                            methodMergePreview: {
                                baseAbsent: true,
                                baseAvailability: 'ABSENT',
                                unresolvedDeclarationCount: 2,
                                deletionPendingCount: 0,
                                fullyResolved: false,
                                declarations: [
                                    {
                                        declarationId: 'class:LwcMergeE2ETest:instance:method:handleGreeting',
                                        name: 'handleGreeting',
                                        kind: 'METHOD',
                                        status: 'CONFLICT',
                                        baseAbsent: true,
                                        baseAvailability: 'ABSENT',
                                        baseText: null,
                                        sourceText:
                                            "    handleGreeting() {\n        this.message = 'Hello from Source Org!';\n    }",
                                        destText:
                                            "    handleGreeting() {\n        this.message = 'Hello User';\n    }",
                                        selectedText: null,
                                        included: true
                                    },
                                    {
                                        declarationId:
                                            'class:LwcMergeE2ETest:instance:method:handleIncrement',
                                        name: 'handleIncrement',
                                        kind: 'METHOD',
                                        status: 'CONFLICT',
                                        baseAbsent: true,
                                        baseText: null,
                                        sourceText:
                                            '    handleIncrement() {\n        this.count += 1;\n    }',
                                        destText:
                                            '    handleIncrement() {\n        this.count += 5;\n    }',
                                        selectedText: null,
                                        included: true
                                    },
                                    {
                                        declarationId:
                                            'class:LwcMergeE2ETest:instance:method:handleReset',
                                        name: 'handleReset',
                                        kind: 'METHOD',
                                        status: 'AUTO_RESOLVED',
                                        baseAbsent: true,
                                        baseText: null,
                                        sourceText:
                                            "    handleReset() {\n        this.count = 0;\n        this.message = 'Welcome';\n    }",
                                        destText:
                                            "    handleReset() {\n        this.count = 0;\n        this.message = 'Welcome';\n    }",
                                        selectedText:
                                            "    handleReset() {\n        this.count = 0;\n        this.message = 'Welcome';\n    }",
                                        included: true
                                    }
                                ]
                            }
                        }
                    ]
                }
            }
        ],
        readiness: { readyToSeal: false }
    };
}

export const FULLY_RECONCILED_INTENT = {
    success: true,
    intentId: 'test-intent-id',
    intentVersion: 2,
    intentState: 'FULLY_RECONCILED'
};

/** Editable session created but not yet previewed. */
export function activeLwcWorkspaceCreatedPayload(
    sessionId = 'lwc_active_created'
) {
    return {
        success: true,
        lwcMergeSessionId: sessionId,
        status: 'CREATED',
        revision: 1,
        previewIdentity: null,
        readiness: {
            readyToSeal: false,
            requirements: {
                unresolvedFiles: 0,
                missingScopeApprovals: 0,
                missingDeletionApprovals: 0,
                bundleRemovalReviews: 0,
                structuralBlockers: 0,
                orderingBlockers: 0
            }
        },
        bundles: []
    };
}

export function activeLwcWorkspacePreviewPayload(
    sessionId = 'lwc_active_preview',
    overrides = {}
) {
    const base = previewSessionPayload();
    return {
        ...base,
        lwcMergeSessionId: sessionId,
        ...overrides
    };
}