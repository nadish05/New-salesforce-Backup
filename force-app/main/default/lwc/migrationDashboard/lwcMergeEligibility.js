/**
 * LWC bundle merge eligibility for Stage 4 — comparison rows only.
 */

import { resolveDisplayGroupType } from './bulkDeploymentIntent';

const LWC_TYPES = new Set(['LWC', 'LightningComponentBundle']);

const SELECTED_BUNDLE_CHANGE_TYPES = new Set(['MODIFIED', 'NEW', 'DELETED']);

export function extractLwcBundleName(record) {
    if (!record) {
        return '';
    }
    const path = record.File_Path__c || '';
    const pathMatch = path.match(/(?:^|\/)lwc\/([^/]+)\//i);
    if (pathMatch && pathMatch[1]) {
        return pathMatch[1];
    }

    const fileName = record.File_Name__c || '';
    if (!fileName) {
        return '';
    }

    const stripped = fileName
        .replace(/\.js-meta\.xml$/i, '')
        .replace(/\.html$/i, '')
        .replace(/\.css$/i, '')
        .replace(/\.svg$/i, '')
        .replace(/\.js$/i, '')
        .replace(/\.xml$/i, '');

    return stripped || '';
}

export function isLwcMetadataRecord(record) {
    if (!record) {
        return false;
    }
    const stored = record.Metadata_Type__c;
    if (LWC_TYPES.has(stored)) {
        return true;
    }
    return LWC_TYPES.has(resolveDisplayGroupType(record));
}

export function isEligibleLwcMergeRecord(record) {
    if (!record || record.Selected_For_Deployment__c !== true) {
        return false;
    }
    if (record.Change_Type__c !== 'MODIFIED') {
        return false;
    }
    if (!isLwcMetadataRecord(record)) {
        return false;
    }
    const bundleName = extractLwcBundleName(record);
    if (!bundleName || bundleName === 'Other') {
        return false;
    }
    const filePath = (record.File_Path__c || '').trim();
    if (!filePath || !filePath.toLowerCase().includes('/lwc/')) {
        return false;
    }
    return true;
}

function isSelectedBundleMember(record, bundleName) {
    if (!record || record.Selected_For_Deployment__c !== true) {
        return false;
    }
    if (!isLwcMetadataRecord(record)) {
        return false;
    }
    if (extractLwcBundleName(record) !== bundleName) {
        return false;
    }
    if (!SELECTED_BUNDLE_CHANGE_TYPES.has(record.Change_Type__c)) {
        return false;
    }
    const filePath = (record.File_Path__c || '').trim();
    return Boolean(filePath && filePath.toLowerCase().includes('/lwc/'));
}

export function resolveLwcBundleDirectory(filePath, bundleName) {
    const path = (filePath || '').trim();
    if (!path || !bundleName) {
        return null;
    }
    const needle = `/lwc/${bundleName}/`;
    const idx = path.toLowerCase().indexOf(needle.toLowerCase());
    if (idx < 0) {
        return null;
    }
    return path.substring(0, idx + needle.length - 1);
}

export function getEligibleLwcMergeRecords(savedComparisonResults) {
    return (savedComparisonResults || []).filter(isEligibleLwcMergeRecord);
}

export function buildEligibleLwcBundles(savedComparisonResults) {
    const all = savedComparisonResults || [];
    const anchors = getEligibleLwcMergeRecords(all);
    const bundleNames = [
        ...new Set(anchors.map((record) => extractLwcBundleName(record)))
    ].sort((a, b) => a.localeCompare(b));

    const bundles = [];

    for (const metadataName of bundleNames) {
        const members = all.filter((record) =>
            isSelectedBundleMember(record, metadataName)
        );
        const directorySource =
            anchors.find(
                (record) => extractLwcBundleName(record) === metadataName
            ) || members[0];
        const bundleDirectory = resolveLwcBundleDirectory(
            directorySource?.File_Path__c,
            metadataName
        );
        if (!bundleDirectory) {
            throw new Error(
                `Unable to resolve bundle directory for LWC bundle "${metadataName}".`
            );
        }

        const selectedFilePaths = new Set();
        for (const member of members) {
            const filePath = (member.File_Path__c || '').trim();
            const memberDirectory = resolveLwcBundleDirectory(
                filePath,
                metadataName
            );
            if (memberDirectory !== bundleDirectory) {
                throw new Error(
                    `Ambiguous bundle directory for LWC bundle "${metadataName}".`
                );
            }
            selectedFilePaths.add(filePath);
        }

        bundles.push({
            metadataName,
            bundleDirectory,
            selectedFilePaths: [...selectedFilePaths].sort()
        });
    }

    return bundles;
}

export function requiresLwcMergePhase(savedComparisonResults) {
    try {
        return buildEligibleLwcBundles(savedComparisonResults).length > 0;
    } catch (error) {
        return true;
    }
}

export function buildLwcMergeScopeKey(comparisonId, deploymentPlanId) {
    return `${comparisonId || ''}::${deploymentPlanId || ''}::lwc`;
}