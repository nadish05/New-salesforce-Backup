export const METHOD_MERGE_MODE = 'METHOD';
export const FULL_MERGE_MODE = 'FULL';

export const CLASS_STATUS = {
    PENDING: 'PENDING',
    PREVIEWING: 'PREVIEWING',
    CONFLICT: 'CONFLICT',
    RESOLVED: 'RESOLVED',
    FAILED: 'FAILED'
};

export const METHOD_STATUS = {
    AUTO_INCLUDED: 'AUTO_INCLUDED',
    AUTO_EXCLUDED: 'AUTO_EXCLUDED',
    CONFLICT: 'CONFLICT',
    RESOLVED: 'RESOLVED'
};

export const METHOD_RESOLUTION_STRATEGY = {
    ACCEPT_SOURCE: 'ACCEPT_SOURCE',
    ACCEPT_TARGET: 'ACCEPT_TARGET'
};

export function formatResolutionLabel(strategy) {
    if (strategy === METHOD_RESOLUTION_STRATEGY.ACCEPT_SOURCE) {
        return 'Accepted Source';
    }
    if (strategy === METHOD_RESOLUTION_STRATEGY.ACCEPT_TARGET) {
        return 'Accepted Destination';
    }
    return strategy ? String(strategy) : '';
}

/**
 * Legacy bare methodKey entry (used when identity is unambiguous in tests/fixtures).
 */
export function buildMethodResolutionEntry(methodKey, strategy) {
    return {
        methodKey: String(methodKey || '').trim(),
        strategy
    };
}

export function buildScopedMethodKey(declaringClassQualifiedName, methodKey) {
    const declaring = String(declaringClassQualifiedName || '').trim();
    const identity = String(methodKey || '').trim();
    if (!declaring || !identity) {
        return '';
    }
    return `${declaring}#${identity}`;
}

export function isAmbiguousBareMethodKey(methodKey, allMethods) {
    const key = String(methodKey || '').trim();
    if (!key || !Array.isArray(allMethods)) {
        return false;
    }

    const matches = allMethods.filter(
        (entry) => String(entry?.methodKey || '').trim() === key
    );

    if (matches.length <= 1) {
        return false;
    }

    const declaringClasses = new Set(
        matches
            .map((entry) => String(entry?.declaringClassQualifiedName || '').trim())
            .filter(Boolean)
    );

    return declaringClasses.size > 1;
}

export function buildMethodResolutionRequestEntry(methodRow, strategy, context = {}) {
    const scopedMethodKey = String(methodRow?.scopedMethodKey || '').trim();

    if (scopedMethodKey) {
        return {
            scopedMethodKey,
            strategy
        };
    }

    const declaringClassQualifiedName = String(
        methodRow?.declaringClassQualifiedName ||
            context.rootQualifiedName ||
            ''
    ).trim();
    const methodKey = String(
        methodRow?.methodKey || methodRow?.signature || ''
    ).trim();

    if (declaringClassQualifiedName && methodKey) {
        return {
            declaringClassQualifiedName,
            methodKey,
            strategy
        };
    }

    if (
        methodKey &&
        !isAmbiguousBareMethodKey(methodKey, context.allMethods)
    ) {
        return {
            methodKey,
            strategy
        };
    }

    return null;
}

export function indexNestedClassStatuses(nestedClasses) {
    const map = new Map();

    if (!Array.isArray(nestedClasses)) {
        return map;
    }

    for (const entry of nestedClasses) {
        const name = String(entry?.qualifiedName || '').trim();
        if (name) {
            map.set(name, entry);
        }
    }

    return map;
}

export function isDeclaringClassEligibleForMethodResolution(
    declaringClassQualifiedName,
    rootQualifiedName,
    nestedStatusByQualifiedName
) {
    const declaring = String(declaringClassQualifiedName || '').trim();
    const root = String(rootQualifiedName || '').trim();

    if (!declaring || !root || declaring === root) {
        return true;
    }

    const nested = nestedStatusByQualifiedName.get(declaring);
    if (!nested) {
        return true;
    }

    return nested.status !== METHOD_STATUS.CONFLICT;
}

export function methodRowAllowsResolution(
    row,
    rootQualifiedName,
    nestedStatusByQualifiedName
) {
    if (!row || row.status !== METHOD_STATUS.CONFLICT) {
        return false;
    }

    if (!row.hasResolutionIdentity) {
        return false;
    }

  return isDeclaringClassEligibleForMethodResolution(
        row.declaringClassQualifiedName,
        rootQualifiedName,
        nestedStatusByQualifiedName
    );
}

export function methodPreviewHasResolvedMethods(previewData) {
    if (!isMethodMergePreview(previewData)) {
        return false;
    }
    const methods = previewData?.methods;
    if (!Array.isArray(methods)) {
        return false;
    }
    return methods.some(
        (entry) => entry?.status === METHOD_STATUS.RESOLVED
    );
}

export function classHasUnresolvedNestedClassConflicts(previewData) {
    if (!isMethodMergePreview(previewData)) {
        return false;
    }

    if (typeof previewData.nestedClassConflictCount === 'number') {
        return previewData.nestedClassConflictCount > 0;
    }

    return false;
}

export function classHasUnresolvedMethodConflicts(previewData) {
    if (!isMethodMergePreview(previewData)) {
        return false;
    }

    if (classHasUnresolvedNestedClassConflicts(previewData)) {
        return true;
    }

    if (typeof previewData.conflictCount === 'number') {
        return previewData.conflictCount > 0;
    }
    if (previewData.resolved === true) {
        return false;
    }
    return previewData.hasConflicts === true;
}

const METHOD_STATUS_LABELS = {
    [METHOD_STATUS.AUTO_INCLUDED]: 'Auto included',
    [METHOD_STATUS.AUTO_EXCLUDED]: 'Auto excluded',
    [METHOD_STATUS.CONFLICT]: 'Conflict',
    [METHOD_STATUS.RESOLVED]: 'Resolved'
};

const METHOD_STATUS_BADGE_CLASS = {
    [METHOD_STATUS.AUTO_INCLUDED]: 'slds-badge slds-theme_success',
    [METHOD_STATUS.AUTO_EXCLUDED]: 'slds-badge slds-theme_warning',
    [METHOD_STATUS.CONFLICT]: 'slds-badge slds-theme_error',
    [METHOD_STATUS.RESOLVED]: 'slds-badge slds-theme_success'
};

const IMPLEMENTATION_PLACEHOLDER = '(Not available)';

export function formatImplementationText(value) {
    if (value === null || value === undefined) {
        return IMPLEMENTATION_PLACEHOLDER;
    }
    const text = String(value);
    if (!text.trim()) {
        return '(Empty)';
    }
    return text;
}

export function resolveMethodDisplayName(methodKey) {
    if (!methodKey) {
        return '';
    }
    const match = String(methodKey).match(/^([^(]+)/);
    return match ? match[1].trim() : String(methodKey);
}

export function isMethodMergePreview(previewData) {
    return previewData?.mergeMode === METHOD_MERGE_MODE;
}

export function isFullMergePreview(previewData) {
    if (!previewData) {
        return false;
    }
    return previewData.mergeMode !== METHOD_MERGE_MODE;
}

export function buildMethodInventoryRows(methods, options = {}) {
    if (!Array.isArray(methods)) {
        return [];
    }

    const rootQualifiedName = String(options.rootQualifiedName || '').trim();
    const allMethods = options.allMethods || methods;
    const nestedStatusByQualifiedName = indexNestedClassStatuses(
        options.nestedClasses
    );
    const seenScopedKeys = new Set();

    return methods
        .map((entry, index) => {
        const methodKey = entry?.methodKey || '';
        const declaringClassQualifiedName =
            String(entry?.declaringClassQualifiedName || rootQualifiedName || '').trim() ||
            rootQualifiedName;
        let scopedMethodKey = String(entry?.scopedMethodKey || '').trim();

        if (!scopedMethodKey && declaringClassQualifiedName && methodKey) {
            scopedMethodKey = buildScopedMethodKey(
                declaringClassQualifiedName,
                methodKey
            );
        }

        if (scopedMethodKey && seenScopedKeys.has(scopedMethodKey)) {
            return null;
        }

        if (scopedMethodKey) {
            seenScopedKeys.add(scopedMethodKey);
        }

        const status = entry?.status || '';
        const isConflict = status === METHOD_STATUS.CONFLICT;
        const isResolved = status === METHOD_STATUS.RESOLVED;
        const isRootDeclaring =
            Boolean(rootQualifiedName) &&
            declaringClassQualifiedName === rootQualifiedName;
        const statusLabel =
            METHOD_STATUS_LABELS[status] || status || 'Unknown';
        const badgeClass =
            METHOD_STATUS_BADGE_CLASS[status] ||
            'slds-badge';
        const resolutionLabel = formatResolutionLabel(entry?.resolution);
        const showInclusionHint =
            entry?.included === false ||
            status === METHOD_STATUS.AUTO_EXCLUDED;

        let rowClass = 'method-inventory-row';
        if (isConflict) {
            rowClass += ' method-inventory-row_conflict';
        } else if (isResolved) {
            rowClass += ' method-inventory-row_resolved';
        }

        const rowForIdentity = {
            ...entry,
            methodKey,
            scopedMethodKey,
            declaringClassQualifiedName
        };

        const resolutionRequest = buildMethodResolutionRequestEntry(
            rowForIdentity,
            METHOD_RESOLUTION_STRATEGY.ACCEPT_SOURCE,
            { rootQualifiedName, allMethods }
        );
        const hasResolutionIdentity = Boolean(resolutionRequest);
        const row = {
            ...entry,
            methodKey,
            scopedMethodKey,
            declaringClassQualifiedName,
            isRootDeclaring,
            _key: scopedMethodKey || methodKey || `method-${index}`,
            methodName: resolveMethodDisplayName(methodKey),
            signature: methodKey,
            status,
            statusLabel,
            badgeClass,
            isConflict,
            isResolved,
            resolutionLabel,
            hasResolutionIdentity,
            showResolutionChoice: Boolean(resolutionLabel),
            showResolveActions:
                isConflict &&
                hasResolutionIdentity &&
                isDeclaringClassEligibleForMethodResolution(
                    declaringClassQualifiedName,
                    rootQualifiedName,
                    nestedStatusByQualifiedName
                ),
            showInclusionHint,
            inclusionHint: showInclusionHint
                ? 'Excluded from merged class composition'
                : '',
            rowClass,
            showImplementations: isConflict,
            baseImplementationText: formatImplementationText(
                entry?.baseImplementation
            ),
            sourceImplementationText: formatImplementationText(
                entry?.sourceImplementation
            ),
            destinationImplementationText: formatImplementationText(
                entry?.destinationImplementation
            ),
            declaringClassBlocked:
                isConflict &&
                hasResolutionIdentity &&
                !isDeclaringClassEligibleForMethodResolution(
                    declaringClassQualifiedName,
                    rootQualifiedName,
                    nestedStatusByQualifiedName
                )
        };

        return row;
    })
        .filter(Boolean);
}

export function partitionMethodRowsByDeclaringClass(
    methodRows,
    rootQualifiedName,
    nestedQualifiedNames = new Set()
) {
    const root = String(rootQualifiedName || '').trim();
    const rootMethods = [];
    const methodsByDeclaringClass = new Map();
    const unassignedMethods = [];

    for (const row of methodRows || []) {
        const declaring = String(row.declaringClassQualifiedName || '').trim();

        if (!declaring) {
            unassignedMethods.push(row);
            continue;
        }

        if (root && declaring === root) {
            rootMethods.push(row);
            continue;
        }

        if (nestedQualifiedNames.has(declaring)) {
            if (!methodsByDeclaringClass.has(declaring)) {
                methodsByDeclaringClass.set(declaring, []);
            }
            methodsByDeclaringClass.get(declaring).push(row);
            continue;
        }

        unassignedMethods.push(row);
    }

    const sortBySignature = (a, b) =>
        String(a.signature || '').localeCompare(String(b.signature || ''));

    rootMethods.sort(sortBySignature);
    unassignedMethods.sort(sortBySignature);
    for (const group of methodsByDeclaringClass.values()) {
        group.sort(sortBySignature);
    }

    return {
        rootMethods,
        methodsByDeclaringClass,
        unassignedMethods
    };
}

/**
 * METHOD merge method presentation: root methods, nested-attached groups, and unassigned fallbacks.
 */
export function buildMethodMergePresentation(
    previewData,
    metadataName = '',
    rootQualifiedName = ''
) {
    const resolvedRoot =
        String(rootQualifiedName || '').trim() ||
        String(metadataName || '').trim();
    const nestedQualifiedNames = new Set(
        (previewData?.nestedClasses || [])
            .map((entry) => String(entry?.qualifiedName || '').trim())
            .filter(Boolean)
    );
    const methodRows = buildMethodInventoryRows(previewData?.methods, {
        rootQualifiedName: resolvedRoot,
        allMethods: previewData?.methods,
        nestedClasses: previewData?.nestedClasses
    });
    const partitioned = partitionMethodRowsByDeclaringClass(
        methodRows,
        resolvedRoot,
        nestedQualifiedNames
    );

    return {
        rootQualifiedName: resolvedRoot,
        methodRows,
        rootMethods: partitioned.rootMethods,
        methodsByDeclaringClass: partitioned.methodsByDeclaringClass,
        unassignedMethods: partitioned.unassignedMethods
    };
}

export function attachMethodsToNestedInventoryRows(
    nestedInventoryRows,
    methodsByDeclaringClass
) {
    if (!Array.isArray(nestedInventoryRows)) {
        return [];
    }

    const byClass =
        methodsByDeclaringClass instanceof Map
            ? methodsByDeclaringClass
            : new Map();

    return nestedInventoryRows.map((row) => {
        const methods = byClass.get(row.qualifiedName) || [];
        return {
            ...row,
            methodRows: methods,
            hasMethods: methods.length > 0
        };
    });
}

export function findMethodRowInPresentation(
    presentation,
    nestedRowsWithMethods,
    scopedMethodKey
) {
    const key = String(scopedMethodKey || '').trim();
    if (!key) {
        return null;
    }

    for (const row of presentation?.rootMethods || []) {
        if (row.scopedMethodKey === key || row._key === key) {
            return row;
        }
    }

    for (const nested of nestedRowsWithMethods || []) {
        for (const row of nested.methodRows || []) {
            if (row.scopedMethodKey === key || row._key === key) {
                return row;
            }
        }
    }

    for (const row of presentation?.unassignedMethods || []) {
        if (row.scopedMethodKey === key || row._key === key) {
            return row;
        }
    }

    return null;
}