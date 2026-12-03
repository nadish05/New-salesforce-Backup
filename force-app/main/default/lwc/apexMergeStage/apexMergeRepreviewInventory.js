import {
    METHOD_STATUS,
    buildScopedMethodKey,
    isMethodMergePreview
} from './apexMergeMethodInventory';
import { resolveMethodMergeRootQualifiedName } from './apexMergeNestedInventory';

const DECLARATION_RESOLVED = 'RESOLVED';

/**
 * Backend METHOD preview (previewApexClassMethod / buildMethodPreviewUnit) rebuilds
 * comparison from Git and does not carry forward stored methodResolutions,
 * declarationResolutions, or nestedClassResolutions on the session unit.
 */

export const REPREVIEW_CONSEQUENCE =
    'Re-running method merge preview refreshes the comparison from Git and clears resolution choices stored for this merge session. You will need to reapply any decisions listed below.';

function cloneCountBuckets() {
    return {
        rootMethodResolutions: 0,
        nestedMethodResolutions: 0,
        declarationResolutions: 0,
        nestedClassResolutions: 0
    };
}

function resolvedMethodIdentity(method, rootQualifiedName) {
    const scoped = String(method?.scopedMethodKey || '').trim();
    if (scoped) {
        return scoped;
    }

    const declaring = String(
        method?.declaringClassQualifiedName || rootQualifiedName || ''
    ).trim();
    const methodKey = String(method?.methodKey || '').trim();

    if (declaring && methodKey) {
        return buildScopedMethodKey(declaring, methodKey);
    }

    return methodKey ? `bare:${methodKey}` : '';
}

function countResolvedMethods(methods, rootQualifiedName) {
    const counts = { root: 0, nested: 0 };
    const seen = new Set();

    if (!Array.isArray(methods)) {
        return counts;
    }

    const root = String(rootQualifiedName || '').trim();

    for (const entry of methods) {
        if (entry?.status !== METHOD_STATUS.RESOLVED) {
            continue;
        }

        const identity = resolvedMethodIdentity(entry, root);
        if (!identity || seen.has(identity)) {
            continue;
        }
        seen.add(identity);

        const declaring = String(
            entry.declaringClassQualifiedName || root
        ).trim();

        if (root && declaring === root) {
            counts.root += 1;
        } else {
            counts.nested += 1;
        }
    }

    return counts;
}

function countResolvedDeclarations(declarations) {
    if (!declarations) {
        return 0;
    }

    return [declarations.access, declarations.sharing].filter(
        (entry) => entry?.status === DECLARATION_RESOLVED
    ).length;
}

function countResolvedNestedClasses(nestedClasses) {
    if (!Array.isArray(nestedClasses)) {
        return 0;
    }

    const seen = new Set();
    let count = 0;

    for (const entry of nestedClasses) {
        if (entry?.status !== METHOD_STATUS.RESOLVED) {
            continue;
        }

        const name = String(entry?.qualifiedName || '').trim();
        if (!name || seen.has(name)) {
            continue;
        }
        seen.add(name);
        count += 1;
    }

    return count;
}

/**
 * @returns {{
 *   rootQualifiedName: string,
 *   counts: object,
 *   total: number,
 *   hasAny: boolean,
 *   summaryLines: string[]
 * }}
 */
export function summarizeMethodMergeRepreviewImpact(
    previewData,
    metadataName = '',
    rootQualifiedName = ''
) {
    const empty = {
        rootQualifiedName: '',
        counts: cloneCountBuckets(),
        total: 0,
        hasAny: false,
        summaryLines: []
    };

    if (!isMethodMergePreview(previewData)) {
        return empty;
    }

    const resolvedRoot =
        String(rootQualifiedName || '').trim() ||
        resolveMethodMergeRootQualifiedName(previewData, metadataName) ||
        String(metadataName || '').trim();

    const methodCounts = countResolvedMethods(
        previewData.methods,
        resolvedRoot
    );
    const counts = {
        rootMethodResolutions: methodCounts.root,
        nestedMethodResolutions: methodCounts.nested,
        declarationResolutions: countResolvedDeclarations(
            previewData.declarations
        ),
        nestedClassResolutions: countResolvedNestedClasses(
            previewData.nestedClasses
        )
    };

    const summaryLines = [];

    if (counts.rootMethodResolutions > 0) {
        summaryLines.push(
            `${counts.rootMethodResolutions} root method resolution${
                counts.rootMethodResolutions === 1 ? '' : 's'
            }`
        );
    }
    if (counts.nestedMethodResolutions > 0) {
        summaryLines.push(
            `${counts.nestedMethodResolutions} nested method resolution${
                counts.nestedMethodResolutions === 1 ? '' : 's'
            }`
        );
    }
    if (counts.declarationResolutions > 0) {
        summaryLines.push(
            `${counts.declarationResolutions} class declaration resolution${
                counts.declarationResolutions === 1 ? '' : 's'
            }`
        );
    }
    if (counts.nestedClassResolutions > 0) {
        summaryLines.push(
            `${counts.nestedClassResolutions} nested class resolution${
                counts.nestedClassResolutions === 1 ? '' : 's'
            }`
        );
    }

    const total =
        counts.rootMethodResolutions +
        counts.nestedMethodResolutions +
        counts.declarationResolutions +
        counts.nestedClassResolutions;

    return {
        rootQualifiedName: resolvedRoot,
        counts,
        total,
        hasAny: total > 0,
        summaryLines
    };
}

export function buildMethodRepreviewConfirmationMessage(
    previewData,
    metadataName = '',
    rootQualifiedName = ''
) {
    const impact = summarizeMethodMergeRepreviewImpact(
        previewData,
        metadataName,
        rootQualifiedName
    );

    if (!impact.hasAny) {
        return REPREVIEW_CONSEQUENCE;
    }

    return `${REPREVIEW_CONSEQUENCE} Affected: ${impact.summaryLines.join('; ')}.`;
}

export function previewRequiresRepreviewConfirmation(
    previewData,
    metadataName = '',
    rootQualifiedName = ''
) {
    if (!isMethodMergePreview(previewData)) {
        return false;
    }

    return summarizeMethodMergeRepreviewImpact(
        previewData,
        metadataName,
        rootQualifiedName
    ).hasAny;
}