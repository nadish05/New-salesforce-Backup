import {
    METHOD_STATUS,
    METHOD_RESOLUTION_STRATEGY,
    formatResolutionLabel
} from './apexMergeMethodInventory';

/**
 * Backend mapNestedClassesForClient shape (METHOD merge preview).
 * Root outer class is not included; direct children use parentQualifiedName === root qualified name.
 */

function cloneNestedClassEntry(entry) {
    if (!entry || typeof entry !== 'object') {
        return entry;
    }

    const shell = entry.structuralShell;
    const clonedShell =
        shell && typeof shell === 'object'
            ? {
                  base: shell.base,
                  source: shell.source,
                  destination: shell.destination
              }
            : entry.structuralShell;

    return {
        ...entry,
        structuralShell: clonedShell
    };
}

function normalizeQualifiedName(value) {
    if (value === null || value === undefined) {
        return '';
    }
    return String(value).trim();
}

function isResolvableParent(parentQName, rootQualifiedName, knownQualifiedNames) {
    if (!parentQName) {
        return false;
    }
    const root = normalizeQualifiedName(rootQualifiedName);
    if (root && parentQName === root) {
        return true;
    }
    return knownQualifiedNames.has(parentQName);
}

function wouldCreateParentCycle(childName, parentName, nodeByName) {
    let current = parentName;
    const visited = new Set();

    while (current) {
        if (current === childName) {
            return true;
        }
        if (visited.has(current)) {
            return true;
        }
        visited.add(current);
        const parentNode = nodeByName.get(current);
        if (!parentNode) {
            return false;
        }
        const nextParent = normalizeQualifiedName(parentNode.parentQualifiedName);
        if (
            !nextParent ||
            nextParent === normalizeQualifiedName(parentNode.rootQualifiedName)
        ) {
            return false;
        }
        if (!nodeByName.has(nextParent)) {
            return false;
        }
        current = nextParent;
    }

    return false;
}

function computeNodeDepth(node, nodeByName, rootQualifiedName, cache, inStack) {
    const key = node.qualifiedName;
    if (cache.has(key)) {
        return cache.get(key);
    }

    if (inStack.has(key)) {
        return 0;
    }

    inStack.add(key);
    const root = normalizeQualifiedName(rootQualifiedName);
    const parentQName = normalizeQualifiedName(node.parentQualifiedName);

    let depth;
    if (!parentQName || (root && parentQName === root)) {
        depth = root ? 1 : 0;
    } else {
        const parentNode = nodeByName.get(parentQName);
        if (!parentNode) {
            depth = 0;
        } else {
            depth = computeNodeDepth(
                parentNode,
                nodeByName,
                rootQualifiedName,
                cache,
                inStack
            ) + 1;
        }
    }

    inStack.delete(key);
    cache.set(key, depth);
    return depth;
}

/**
 * @param {object[]} nestedClasses - backend nestedClasses inventory
 * @param {string} [rootQualifiedName] - outer class qualified name (e.g. primaryClassName); not interchangeable with metadataName unless verified equal
 * @returns {{
 *   rootQualifiedName: string,
 *   roots: object[],
 *   orphans: object[],
 *   duplicates: object[],
 *   malformed: object[],
 *   nodesByQualifiedName: Map<string, object>
 * }}
 */
export function buildNestedClassHierarchy(nestedClasses, rootQualifiedName = '') {
    const root = normalizeQualifiedName(rootQualifiedName);
    const result = {
        rootQualifiedName: root,
        roots: [],
        orphans: [],
        duplicates: [],
        malformed: [],
        nodesByQualifiedName: new Map()
    };

    if (!Array.isArray(nestedClasses) || nestedClasses.length === 0) {
        return result;
    }

    const canonicalByName = new Map();
    const entrySnapshots = [];

    nestedClasses.forEach((raw, sourceIndex) => {
        const entry = cloneNestedClassEntry(raw);
        entrySnapshots.push({ entry, sourceIndex });
        const qualifiedName = normalizeQualifiedName(entry?.qualifiedName);

        if (!qualifiedName) {
            result.malformed.push({
                sourceIndex,
                entry,
                reason: 'missing_qualified_name'
            });
            return;
        }

        if (canonicalByName.has(qualifiedName)) {
            result.duplicates.push({
                sourceIndex,
                qualifiedName,
                entry,
                reason: 'duplicate_qualified_name'
            });
            return;
        }

        canonicalByName.set(qualifiedName, { entry, sourceIndex });
    });

    const knownQualifiedNames = new Set(canonicalByName.keys());

    for (const [qualifiedName, { entry, sourceIndex }] of canonicalByName) {
        const parentQualifiedName = normalizeQualifiedName(entry.parentQualifiedName);
        const node = {
            qualifiedName,
            parentQualifiedName: parentQualifiedName || null,
            depth: 0,
            children: [],
            entry,
            sourceIndex,
            isOrphan: false,
            isCircular: false,
            hasChildren: false,
            rootQualifiedName: root
        };
        result.nodesByQualifiedName.set(qualifiedName, node);
    }

    for (const node of result.nodesByQualifiedName.values()) {
        const parentQName = normalizeQualifiedName(node.parentQualifiedName);
        const parentResolvable = isResolvableParent(
            parentQName,
            root,
            knownQualifiedNames
        );

        if (!parentResolvable) {
            node.isOrphan = true;
            result.orphans.push(node);
            continue;
        }

        if (parentQName && parentQName !== root) {
            if (wouldCreateParentCycle(node.qualifiedName, parentQName, result.nodesByQualifiedName)) {
                node.isOrphan = true;
                node.isCircular = true;
                result.orphans.push(node);
                continue;
            }

            const parentNode = result.nodesByQualifiedName.get(parentQName);
            parentNode.children.push(node);
        }
    }

    const depthCache = new Map();
    for (const node of result.nodesByQualifiedName.values()) {
        node.depth = computeNodeDepth(
            node,
            result.nodesByQualifiedName,
            root,
            depthCache,
            new Set()
        );
        node.hasChildren = node.children.length > 0;
    }

    const roots = [];
    for (const node of result.nodesByQualifiedName.values()) {
        if (node.isOrphan) {
            continue;
        }

        const parentQName = normalizeQualifiedName(node.parentQualifiedName);
        if (!parentQName || (root && parentQName === root)) {
            roots.push(node);
        }
    }

    const sortByQualifiedName = (a, b) =>
        a.qualifiedName.localeCompare(b.qualifiedName);

    function sortChildrenRecursive(node) {
        node.children.sort(sortByQualifiedName);
        node.children.forEach(sortChildrenRecursive);
    }

    roots.sort(sortByQualifiedName);
    roots.forEach(sortChildrenRecursive);

    for (const orphan of result.orphans) {
        orphan.children = [];
        orphan.hasChildren = false;
    }

    result.roots = roots;
    return result;
}

function flattenHierarchyDepthFirst(roots, includeOrphans, orphans) {
    const rows = [];

    function visit(node) {
        rows.push(node);
        for (const child of node.children) {
            visit(child);
        }
    }

    for (const root of roots) {
        visit(root);
    }

    if (includeOrphans && Array.isArray(orphans)) {
        const sortedOrphans = [...orphans].sort((a, b) =>
            a.qualifiedName.localeCompare(b.qualifiedName)
        );
        for (const orphan of sortedOrphans) {
            rows.push(orphan);
        }
    }

    return rows;
}

function nestedNodeToRow(node) {
    const entry = node.entry || {};
    const status = entry.status || '';
    const structuralShell = entry.structuralShell;

    return {
        _key: node.qualifiedName,
        qualifiedName: node.qualifiedName,
        parentQualifiedName: node.parentQualifiedName,
        depth: node.depth,
        status,
        resolution: entry.resolution ?? null,
        included: entry.included !== false,
        basePresent: entry.basePresent,
        sourcePresent: entry.sourcePresent,
        destinationPresent: entry.destinationPresent,
        structuralShell: structuralShell
            ? {
                  base: structuralShell.base,
                  source: structuralShell.source,
                  destination: structuralShell.destination
              }
            : structuralShell,
        isOrphan: Boolean(node.isOrphan),
        isCircular: Boolean(node.isCircular),
        hasChildren: Boolean(node.hasChildren),
        isConflict: status === METHOD_STATUS.CONFLICT,
        sourceIndex: node.sourceIndex
    };
}

/**
 * Flat, template-ready rows in deterministic depth-first order (siblings sorted by qualifiedName).
 * Orphans are appended after the forest, also sorted by qualifiedName.
 */
export function buildNestedClassInventoryRows(
    nestedClasses,
    rootQualifiedName = ''
) {
    const hierarchy = buildNestedClassHierarchy(nestedClasses, rootQualifiedName);
    const orderedNodes = flattenHierarchyDepthFirst(
        hierarchy.roots,
        true,
        hierarchy.orphans
    );

    const rows = orderedNodes.map(nestedNodeToRow);
    const malformedRows = buildMalformedNestedInventoryRows(hierarchy.malformed);

    return [...rows, ...malformedRows];
}

const NESTED_STATUS_LABELS = {
    [METHOD_STATUS.AUTO_INCLUDED]: 'Auto included',
    [METHOD_STATUS.AUTO_EXCLUDED]: 'Auto excluded',
    [METHOD_STATUS.CONFLICT]: 'Conflict',
    [METHOD_STATUS.RESOLVED]: 'Resolved'
};

const NESTED_STATUS_BADGE_CLASS = {
    [METHOD_STATUS.AUTO_INCLUDED]: 'slds-badge slds-theme_success',
    [METHOD_STATUS.AUTO_EXCLUDED]: 'slds-badge slds-theme_warning',
    [METHOD_STATUS.CONFLICT]: 'slds-badge slds-theme_error',
    [METHOD_STATUS.RESOLVED]: 'slds-badge slds-theme_success'
};

export function formatNestedClassPresence(value) {
    if (value === true) {
        return 'Present';
    }
    if (value === false) {
        return 'Absent';
    }
    return 'Unknown';
}

export function buildNestedClassResolutionEntry(qualifiedName, strategy) {
    return {
        qualifiedName: String(qualifiedName || '').trim(),
        strategy
    };
}

/**
 * Derive outer-class qualified name for nested parent links without assuming metadataName.
 */
function isPlausibleOuterRootQualifiedName(name) {
    const normalized = normalizeQualifiedName(name);
    if (!normalized) {
        return false;
    }

    // Backend root declaring class is the outer Apex type name (no nested suffix).
    return !normalized.includes('.');
}

function pickInferredRootFromParents(externalParentCounts, metadataName) {
    const metadata = normalizeQualifiedName(metadataName);
    const plausible = [...externalParentCounts.entries()].filter(([parent]) =>
        isPlausibleOuterRootQualifiedName(parent)
    );

    if (metadata && plausible.some(([parent]) => parent === metadata)) {
        return metadata;
    }

    if (plausible.length === 1) {
        return plausible[0][0];
    }

    if (plausible.length > 1) {
        const sorted = plausible.sort((a, b) => {
            if (b[1] !== a[1]) {
                return b[1] - a[1];
            }
            return a[0].localeCompare(b[0]);
        });
        return sorted[0][0];
    }

    return '';
}

export function resolveMethodMergeRootQualifiedName(previewData, metadataName = '') {
    const nested = previewData?.nestedClasses;
    const methods = previewData?.methods;
    const nestedQualified = new Set();

    if (Array.isArray(nested)) {
        for (const entry of nested) {
            const name = normalizeQualifiedName(entry?.qualifiedName);
            if (name) {
                nestedQualified.add(name);
            }
        }
    }

    if (Array.isArray(nested) && nested.length) {
        const externalParentCounts = new Map();

        for (const entry of nested) {
            const parent = normalizeQualifiedName(entry?.parentQualifiedName);
            if (!parent) {
                continue;
            }
            if (nestedQualified.has(parent)) {
                continue;
            }
            externalParentCounts.set(
                parent,
                (externalParentCounts.get(parent) || 0) + 1
            );
        }

        const inferredRoot = pickInferredRootFromParents(
            externalParentCounts,
            metadataName
        );
        if (inferredRoot) {
            return inferredRoot;
        }
    }

    if (Array.isArray(methods) && methods.length) {
        const declaring = new Set(
            methods
                .map((entry) =>
                    normalizeQualifiedName(entry?.declaringClassQualifiedName)
                )
                .filter(Boolean)
        );

        if (declaring.size === 1) {
            return [...declaring][0];
        }
    }

    const metadata = normalizeQualifiedName(metadataName);
    if (
        metadata &&
        Array.isArray(nested) &&
        nested.length &&
        nested.every(
            (entry) =>
                normalizeQualifiedName(entry?.parentQualifiedName) === metadata
        )
    ) {
        return metadata;
    }

    return metadata;
}

export function nestedClassRowAllowsResolution(row) {
    if (!row || row.isMalformed || row.isOrphan) {
        return false;
    }

    const qualifiedName = normalizeQualifiedName(row.qualifiedName);
    if (!qualifiedName) {
        return false;
    }

    return row.status === METHOD_STATUS.CONFLICT;
}

function enrichNestedRowForDisplay(row) {
    const status = row.status || '';
    const isConflict = status === METHOD_STATUS.CONFLICT;
    const isResolved = status === METHOD_STATUS.RESOLVED;
    const depth = typeof row.depth === 'number' ? row.depth : 0;
    const cappedDepth = Math.min(Math.max(depth, 0), 8);

    let rowClass = 'method-inventory-row nested-inventory-row';
    if (row.isMalformed || row.isOrphan) {
        rowClass += ' nested-inventory-row_warning';
    } else if (isConflict) {
        rowClass += ' method-inventory-row_conflict';
    } else if (isResolved) {
        rowClass += ' method-inventory-row_resolved';
    }

    const resolutionLabel = formatResolutionLabel(row.resolution);

    return {
        ...row,
        statusLabel: NESTED_STATUS_LABELS[status] || status || 'Unknown',
        badgeClass: NESTED_STATUS_BADGE_CLASS[status] || 'slds-badge',
        rowClass,
        basePresentLabel: formatNestedClassPresence(row.basePresent),
        sourcePresentLabel: formatNestedClassPresence(row.sourcePresent),
        destinationPresentLabel: formatNestedClassPresence(
            row.destinationPresent
        ),
        showResolveActions: nestedClassRowAllowsResolution(row),
        showResolutionChoice: isResolved && Boolean(row.resolution),
        resolutionLabel,
        indentClass: `nested-inventory-row_depth-${cappedDepth}`,
        allowResolution: nestedClassRowAllowsResolution(row)
    };
}

function warningMessageForRow(row) {
    if (row.isMalformed) {
        return 'Nested class entry is malformed and cannot be resolved from the UI.';
    }
    if (row.isCircular) {
        return 'Nested class parent reference is circular; verify backend inventory.';
    }
    if (row.isOrphan) {
        return `Parent class "${
            row.parentQualifiedName || '(missing)'
        }" is not available in this inventory.`;
    }
    return 'Nested class entry requires review.';
}

/**
 * @returns {{
 *   rootQualifiedName: string,
 *   inventoryRows: object[],
 *   warningRows: object[]
 * }}
 */
export function buildNestedClassPresentationRows(
    previewData,
    metadataName = ''
) {
    const nestedClasses = previewData?.nestedClasses;
    const rootQualifiedName = resolveMethodMergeRootQualifiedName(
        previewData,
        metadataName
    );

    if (!Array.isArray(nestedClasses)) {
        return {
            rootQualifiedName,
            inventoryRows: [],
            warningRows: []
        };
    }

    const rows = buildNestedClassInventoryRows(nestedClasses, rootQualifiedName);
    const inventoryRows = [];
    const warningRows = [];

    for (const row of rows) {
        const display = enrichNestedRowForDisplay(row);
        if (row.isMalformed || row.isOrphan) {
            warningRows.push({
                ...display,
                warningMessage: warningMessageForRow(row)
            });
        } else {
            inventoryRows.push(display);
        }
    }

    return { rootQualifiedName, inventoryRows, warningRows };
}

export { METHOD_RESOLUTION_STRATEGY };

export function buildMalformedNestedInventoryRows(malformedEntries) {
    if (!Array.isArray(malformedEntries)) {
        return [];
    }

    return malformedEntries.map((item, index) => ({
        _key: `malformed-nested-${item.sourceIndex ?? index}`,
        qualifiedName: '',
        parentQualifiedName: null,
        depth: 0,
        status: '',
        resolution: null,
        included: false,
        basePresent: undefined,
        sourcePresent: undefined,
        destinationPresent: undefined,
        structuralShell: undefined,
        isOrphan: true,
        isCircular: false,
        hasChildren: false,
        isConflict: false,
        isMalformed: true,
        malformedReason: item.reason || 'unknown',
        sourceIndex: item.sourceIndex ?? index
    }));
}