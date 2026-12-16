/**
 * Presentation helpers for merge AI summary text (safe plain-text sections).
 */

const DISPLAY_SECTION_ORDER = [
    'executive',
    'codeChanges',
    'added',
    'modified',
    'removed',
    'conflicts',
    'retained',
    'impact',
    'verification',
    'overview',
    'review'
];

const SECTION_DEFINITIONS = [
    {
        key: 'executive',
        headingPatterns: ['Executive\\s+Summary', 'Summary']
    },
    {
        key: 'overview',
        headingPatterns: ['Merge\\s+Overview']
    },
    {
        key: 'codeChanges',
        headingPatterns: ['Actual\\s+Code\\s+Changes', 'Code\\s+Changes']
    },
    {
        key: 'added',
        headingPatterns: ['Added\\s+Functionality']
    },
    {
        key: 'modified',
        headingPatterns: ['Modified\\s+Functionality']
    },
    {
        key: 'removed',
        headingPatterns: ['Removed\\s+Functionality']
    },
    {
        key: 'conflicts',
        headingPatterns: [
            'Conflict\\s+Resolution\\s+Applied',
            'Conflict\\s+Resolution'
        ]
    },
    {
        key: 'retained',
        headingPatterns: [
            'Source\\s+And\\s+Destination\\s+Functionality\\s+Retained',
            'Source\\s+and\\s+Destination\\s+Functionality\\s+Retained',
            'Retained\\s+Functionality'
        ]
    },
    {
        key: 'impact',
        headingPatterns: ['Functional\\s+Impact', 'Potential\\s+Impact']
    },
    {
        key: 'verification',
        headingPatterns: [
            'Verification\\s+Suggestions',
            'Verification\\s+and\\s+Testing'
        ]
    },
    {
        key: 'review',
        headingPatterns: ['Review\\s+Considerations']
    }
];

/** User-facing labels; backend heading patterns remain unchanged. */
const SECTION_TITLES = {
    executive: 'What you merged',
    overview: 'Merge overview',
    codeChanges: 'Actual code changes',
    added: 'Added functionality',
    modified: 'Modified functionality',
    removed: 'Removed functionality',
    conflicts: 'Your merge decisions',
    retained: 'Functionality retained',
    impact: 'Functional impact',
    verification: 'Recommended verification',
    review: 'Review considerations'
};

const PRIMARY_SECTION_KEYS = new Set(['executive', 'conflicts']);
const CHANGE_DETAIL_SECTION_KEYS = new Set([
    'codeChanges',
    'added',
    'modified',
    'removed'
]);
const TRAILING_SECTION_KEYS = new Set([
    'retained',
    'impact',
    'verification',
    'overview',
    'review'
]);

const SECTION_ICONS = {
    executive: 'utility:summary',
    overview: 'utility:merge',
    codeChanges: 'utility:edit_form',
    added: 'utility:new',
    modified: 'utility:change_record_type',
    removed: 'utility:delete',
    conflicts: 'utility:merge_field',
    retained: 'utility:retail_execution',
    impact: 'utility:trending',
    verification: 'utility:check',
    review: 'utility:preview'
};

const EMPHASIZED_SECTION_KEYS = new Set(['impact', 'verification']);

export const MERGE_AI_PANEL_SUBTITLE =
    'Understand the proposed code changes and their potential functional impact before continuing.';

export const MERGE_AI_PANEL_LOADING_TITLE =
    'Analyzing your merged code…';

export const MERGE_AI_PANEL_LOADING_DETAIL =
    'Reviewing what changed, how conflicts were resolved, and the possible functional impact.';

/** @deprecated Use MERGE_AI_PANEL_LOADING_TITLE for primary loading text. */
export const MERGE_AI_PANEL_LOADING_MESSAGE = MERGE_AI_PANEL_LOADING_TITLE;

export const MERGE_AI_PANEL_EMPTY_HINT =
    'Generate an optional advisory report summarizing what you merged, how conflicts were resolved, and what to verify before deployment. This does not prove deployment success, security, or production readiness.';

const LIMITATION_MESSAGES = {
    CHANGE_FOCUSED_EXCERPTS:
        'Relevant changed code regions were prioritized. Some surrounding or unchanged code may not have been included.',
    PROMPT_SIZE_EXCERPTS_OMITTED:
        'Some code details or comparison evidence were omitted to fit the AI analysis limit. Review the findings with this limitation in mind.',
    UNIT_CONTEXT_CAPPED: 'Per-unit context was capped for this summary.',
    CODE_EXCERPT_TRUNCATED: 'Code excerpts were truncated in the analysis context.',
    PARTIAL_GIT_CONTEXT:
        'Only partial Git context was available. Comparison findings may be incomplete.',
    PARTIAL_PROPOSED_CONTEXT:
        'Only partial proposed merge context was available. Some findings may be incomplete.',
    CONTENT_UNAVAILABLE:
        'Some original source or destination content was unavailable. Comparison findings may be incomplete.'
};

export function buildMergeAiSummaryDisplay(summary, options = {}) {
    if (!summary || typeof summary !== 'object') {
        return emptyDisplay();
    }

    const text = sanitizeAiPlainText(String(summary.summaryText || '').trim());
    const sections = parseMergeAiSummarySections(text);
    const visibleSections = buildVisibleSections(sections);
    const sectionGroups = buildReportSectionGroups(visibleSections);

    const showStructured = visibleSections.length > 0;
    const facts =
        summary.facts && typeof summary.facts === 'object'
            ? summary.facts
            : {};
    const coverage = normalizeContextCoverage(summary.contextCoverage);
    const limitationReasons = Array.isArray(summary.contextLimitationReasons)
        ? summary.contextLimitationReasons.map(String)
        : [];
    const analysisTarget =
        summary.analysisTarget ||
        options.analysisTarget ||
        (summary.publishedCommitSha ? 'PUBLISH' : 'PROPOSED');

    const coverageLine = buildCoverageSummaryLine(coverage, options.unitLabel);

    return {
        summaryText: text,
        showStructured,
        visibleSections,
        sectionGroups,
        showFallback: !showStructured && text.length > 0,
        fallbackContentBlocks: showStructured ? [] : buildProseContentBlocks(text),
        provider: summary.provider || '',
        model: summary.model || '',
        analysisTarget,
        analysisTargetLabel: humanAnalysisTargetLabel(analysisTarget),
        publishedCommitSha: summary.publishedCommitSha || '',
        relativePath: summary.relativePath || null,
        disclaimer: String(summary.disclaimer || '').trim(),
        contextLimited: summary.contextLimited === true,
        contextCoverage: coverage,
        contextCoverageLine: coverageLine,
        contextLimitationNotice: buildContextLimitationNotice(
            summary.contextLimited === true,
            coverage,
            limitationReasons,
            { unitLabel: options.unitLabel }
        ),
        metadataName: summary.metadataName || null,
        bundleIdentity: summary.bundleIdentity || null,
        statChips: buildMergeAiStatChips(facts, {
            mergeKind: options.mergeKind
        }),
        factsEntries: buildFactsEntries(facts, { mergeKind: options.mergeKind }),
        scopeLabel: options.scopeLabel || '',
        selectionLabel: options.selectionLabel || ''
    };
}

function humanAnalysisTargetLabel(target) {
    return String(target || '').toUpperCase() === 'PUBLISH'
        ? 'Published merge'
        : 'Proposed merge';
}

function emptyDisplay() {
    return {
        summaryText: '',
        showStructured: false,
        visibleSections: [],
        sectionGroups: [],
        showFallback: false,
        fallbackContentBlocks: [],
        provider: '',
        model: '',
        analysisTarget: '',
        analysisTargetLabel: '',
        publishedCommitSha: '',
        relativePath: null,
        disclaimer: '',
        contextLimited: false,
        contextCoverage: null,
        contextCoverageLine: '',
        contextLimitationNotice: '',
        metadataName: null,
        bundleIdentity: null,
        statChips: [],
        factsEntries: [],
        scopeLabel: '',
        selectionLabel: ''
    };
}

function buildVisibleSections(sections) {
    const items = [];
    DISPLAY_SECTION_ORDER.forEach((key) => {
        const body = String(sections[key] || '').trim();
        if (!body) {
            return;
        }
        items.push({
            key,
            title: SECTION_TITLES[key] || key,
            icon: SECTION_ICONS[key] || 'utility:text',
            body,
            contentBlocks: buildProseContentBlocks(body),
            sectionClass: buildMergeAiSectionClass(key)
        });
    });
    return items;
}

function buildMergeAiSectionClass(key) {
    let cls = 'merge-ai-summary__section';
    if (key === 'executive') {
        cls += ' merge-ai-summary__section_lead';
    }
    if (EMPHASIZED_SECTION_KEYS.has(key)) {
        cls += ' merge-ai-summary__section_emphasis';
    }
    return cls;
}

export function buildReportSectionGroups(visibleSections) {
    const sections = Array.isArray(visibleSections) ? visibleSections : [];
    const groups = [];

    const primary = sections.filter((s) => PRIMARY_SECTION_KEYS.has(s.key));
    if (primary.length) {
        groups.push({
            key: 'primary',
            isChangeDetails: false,
            sections: primary
        });
    }

    const changes = sections.filter((s) =>
        CHANGE_DETAIL_SECTION_KEYS.has(s.key)
    );
    if (changes.length) {
        groups.push({
            key: 'what-changed',
            isChangeDetails: true,
            title: 'What changed',
            icon: 'utility:bundle_config',
            sections: changes
        });
    }

    const trailing = sections.filter((s) => TRAILING_SECTION_KEYS.has(s.key));
    if (trailing.length) {
        groups.push({
            key: 'trailing',
            isChangeDetails: false,
            sections: trailing
        });
    }

    return groups;
}

export function sanitizeAiPlainText(text) {
    return String(text || '')
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/\r\n/g, '\n')
        .trim();
}

export function buildProseContentBlocks(text) {
    const safe = sanitizeAiPlainText(text);
    if (!safe) {
        return [];
    }
    const lines = safe.split('\n');
    const blocks = [];
    let paraBuffer = [];
    let bulletBuffer = [];
    let blockIndex = 0;

    const flushParagraph = () => {
        if (!paraBuffer.length) {
            return;
        }
        blocks.push({
            key: `p-${blockIndex++}`,
            type: 'paragraph',
            isParagraph: true,
            isList: false,
            text: paraBuffer.join(' ')
        });
        paraBuffer = [];
    };

    const flushBullets = () => {
        if (!bulletBuffer.length) {
            return;
        }
        blocks.push({
            key: `ul-${blockIndex++}`,
            type: 'list',
            isParagraph: false,
            isList: true,
            items: bulletBuffer.map((item, index) => ({
                key: `li-${blockIndex}-${index}`,
                text: item
            }))
        });
        bulletBuffer = [];
    };

    lines.forEach((line) => {
        const trimmed = line.trim();
        if (!trimmed) {
            flushParagraph();
            flushBullets();
            return;
        }
        if (/^[-*•]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
            flushParagraph();
            bulletBuffer.push(
                trimmed
                    .replace(/^[-*•]\s+/, '')
                    .replace(/^\d+\.\s+/, '')
            );
            return;
        }
        flushBullets();
        paraBuffer.push(trimmed);
    });

    flushParagraph();
    flushBullets();
    return blocks;
}

function buildHeadingRegex(pattern) {
    return new RegExp(
        `(?:^|\\n)\\s*(?:#{1,3}\\s*|\\*{1,2}|\\d+\\.\\s*)?(?:${pattern})(?:\\*{1,2})?\\s*:?\\s*`,
        'i'
    );
}

export function parseMergeAiSummarySections(text) {
    const normalized = sanitizeAiPlainText(text);
    const sections = {};
    SECTION_DEFINITIONS.forEach((def) => {
        sections[def.key] = '';
    });

    if (!normalized) {
        return sections;
    }

    const found = [];
    const usedKeys = new Set();

    SECTION_DEFINITIONS.forEach((def) => {
        if (usedKeys.has(def.key)) {
            return;
        }
        for (const pattern of def.headingPatterns) {
            const match = buildHeadingRegex(pattern).exec(normalized);
            if (!match) {
                continue;
            }
            found.push({
                key: def.key,
                start: match.index,
                contentStart: match.index + match[0].length
            });
            usedKeys.add(def.key);
            break;
        }
    });

    found.sort((a, b) => a.start - b.start);

    if (!found.length) {
        return sections;
    }

    if (found[0].start > 0) {
        const preamble = normalized.slice(0, found[0].start).trim();
        if (preamble) {
            sections.executive = preamble;
        }
    }

    found.forEach((entry, index) => {
        const end =
            index + 1 < found.length
                ? found[index + 1].start
                : normalized.length;
        const slice = normalized.slice(entry.contentStart, end).trim();
        if (!sections[entry.key]) {
            sections[entry.key] = slice;
        } else if (slice) {
            sections[entry.key] = `${sections[entry.key]}\n\n${slice}`.trim();
        }
    });

    return sections;
}

function normalizeContextCoverage(raw) {
    if (!raw || typeof raw !== 'object') {
        return null;
    }
    const total = Number(raw.totalUnits);
    const included = Number(raw.includedUnits);
    const omitted = Number(raw.omittedUnits);
    if (
        !Number.isFinite(total) ||
        !Number.isFinite(included) ||
        !Number.isFinite(omitted)
    ) {
        return null;
    }
    return { totalUnits: total, includedUnits: included, omittedUnits: omitted };
}

function buildCoverageSummaryLine(coverage, unitLabel) {
    if (!coverage) {
        return '';
    }
    const unit = String(unitLabel || 'metadata units').trim();
    const omitted =
        coverage.omittedUnits > 0
            ? ` ${coverage.omittedUnits} omitted.`
            : '';
    return `${coverage.includedUnits} of ${coverage.totalUnits} ${unit} represented in the analysis context.${omitted}`;
}

export function buildContextLimitationNotice(
    contextLimited,
    coverage,
    reasons,
    options = {}
) {
    if (!contextLimited && !coverage && !(reasons && reasons.length)) {
        return '';
    }
    const parts = [];
    const coverageLine = buildCoverageSummaryLine(
        coverage,
        options.unitLabel
    );
    if (coverageLine) {
        parts.push(
            `${coverageLine} Units omitted from the prompt may not appear in narrative sections even when overall statistics are shown. Inclusion does not guarantee full code-level analysis for every unit.`
        );
    } else if (contextLimited) {
        parts.push('AI analyzed limited merge context for this summary.');
    }

    const messages = [];
    (reasons || []).forEach((code) => {
        const normalized = String(code || '').trim();
        if (LIMITATION_MESSAGES[normalized]) {
            messages.push(LIMITATION_MESSAGES[normalized]);
        }
    });
    if (messages.length) {
        parts.push(messages.join(' '));
    } else if (contextLimited && reasons && reasons.length) {
        parts.push(
            'Some merge context was reduced or omitted for this analysis. Treat narrative sections as advisory and validate against your merge workspace.'
        );
    }

    return parts.join(' ');
}

const FACT_CHIP_RULES = [
    { key: 'classCount', label: 'Classes in scope' },
    { key: 'classesAnalyzed', label: 'Classes in scope' },
    { key: 'bundleCount', label: 'Bundles in scope' },
    { key: 'bundlesAnalyzed', label: 'Bundles in scope' },
    { key: 'filesChanged', label: 'Files changed' },
    { key: 'filesAdded', label: 'Files added' },
    { key: 'filesDeleted', label: 'Files deleted' },
    { key: 'filesInScope', label: 'Files in scope' },
    { key: 'resolvedConflicts', label: 'Resolved conflicts' },
    { key: 'resolvedConflictCount', label: 'Resolved conflicts' },
    { key: 'unresolvedConflictCount', label: 'Unresolved conflicts' },
    { key: 'autoResolvedFileCount', label: 'Auto-resolved files' },
    { key: 'unchangedFileCount', label: 'Unchanged files' },
    { key: 'publicationReady', label: 'Publication ready' }
];

const APEX_OMITTED_FACT_CHIP_KEYS = new Set([
    'resolvedConflictCount',
    'resolvedConflicts'
]);

export function buildMergeAiStatChips(facts, options = {}) {
    if (!facts || typeof facts !== 'object') {
        return [];
    }
    const mergeKind = String(options.mergeKind || '').toUpperCase();
    const chips = [];
    const used = new Set();
    FACT_CHIP_RULES.forEach((rule) => {
        if (
            mergeKind === 'APEX' &&
            APEX_OMITTED_FACT_CHIP_KEYS.has(rule.key)
        ) {
            return;
        }
        if (!(rule.key in facts) || used.has(rule.label)) {
            return;
        }
        const formatted = formatFactChipValue(rule.key, facts[rule.key]);
        if (!formatted) {
            return;
        }
        used.add(rule.label);
        chips.push({ key: rule.key, label: rule.label, value: formatted });
    });
    return chips;
}

function formatFactChipValue(key, value) {
    if (value == null) {
        return '';
    }
    if (typeof value === 'boolean') {
        if (key === 'publicationReady') {
            return value ? 'Yes' : 'Not yet';
        }
        return value ? 'Yes' : 'No';
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
        return String(value);
    }
    if (typeof value === 'string' && value.trim()) {
        return value.trim();
    }
    return '';
}

export function buildFactsEntries(facts, options = {}) {
    return buildMergeAiStatChips(facts, options).map((chip) => ({
        key: chip.key,
        label: chip.label,
        value: chip.value
    }));
}

export function buildMergeAiCopyText(display, extras = {}) {
    if (!display) {
        return '';
    }
    const lines = ['AI Merge Summary', MERGE_AI_PANEL_SUBTITLE, ''];

    const scope = display.scopeLabel || extras.scopeLabel;
    const selection = display.selectionLabel || extras.selectionLabel;
    if (scope) {
        lines.push(`Scope: ${scope}`);
    }
    if (selection) {
        lines.push(`Selection: ${selection}`);
    }
    if (display.provider) {
        lines.push(
            `Provider: ${display.provider}${
                display.model ? ` (${display.model})` : ''
            }`
        );
    }
    if (display.contextCoverageLine || display.contextLimitationNotice) {
        lines.push('');
        if (display.contextCoverageLine) {
            lines.push(display.contextCoverageLine);
        }
        if (display.contextLimitationNotice) {
            lines.push(display.contextLimitationNotice);
        }
    }
    lines.push('');

    if (display.showStructured) {
        display.visibleSections.forEach((section) => {
            lines.push(section.title);
            lines.push(section.body);
            lines.push('');
        });
    } else if (display.summaryText) {
        lines.push(display.summaryText);
        lines.push('');
    }

    if (display.disclaimer) {
        lines.push(display.disclaimer);
    }

    return lines.join('\n').trim();
}