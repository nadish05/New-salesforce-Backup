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

export function verifiedPublishResponse() {
    return {
        success: true,
        lwcMergeSessionId: 'lwc_sess_ui_1',
        revision: 7,
        idempotent: false,
        publication: {
            publishState: 'PUBLISHED',
            revertState: 'NOT_REVERTED',
            publicationId: 'pub-lwc-sess-ui-1',
            lwcMergeSessionId: 'lwc_sess_ui_1',
            publishedCommitSha: 'c0ffeeabc123',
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
    return {
        success: true,
        revision: 8,
        idempotent: false,
        publication: {
            publishState: 'PUBLISHED',
            revertState: 'REVERTED',
            revertCommitSha: 'revert_sha_1',
            freshRemoteVerification: true,
            verificationScope: 'fresh_remote_observation'
        }
    };
}