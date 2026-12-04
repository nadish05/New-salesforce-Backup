/**
 * Presentation-only bounded line diff for merge code panels.
 */

const MAX_LINES_PER_SIDE = 4000;
const MAX_DIFF_OPS = 12000;

function splitLines(text) {
    const normalized = String(text || '').replace(/\r\n/g, '\n');
    if (normalized.length === 0) {
        return [];
    }
    return normalized.split('\n');
}

function lcsPairs(left, right, limit) {
    const m = left.length;
    const n = right.length;
    if (m * n > limit) {
        return null;
    }
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i -= 1) {
        for (let j = n - 1; j >= 0; j -= 1) {
            if (left[i] === right[j]) {
                dp[i][j] = 1 + dp[i + 1][j + 1];
            } else {
                dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
            }
        }
    }
    const pairs = [];
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
        if (left[i] === right[j]) {
            pairs.push([i, j]);
            i += 1;
            j += 1;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
            i += 1;
        } else {
            j += 1;
        }
    }
    return pairs;
}

/**
 * @returns {{ fallback: boolean, rows: Array<{ leftLineNumber?: number, rightLineNumber?: number, leftText: string, rightText: string, kind: string }> }}
 */
export function buildSideBySideDiffRows(leftText, rightText, options = {}) {
    const leftLines = splitLines(leftText);
    const rightLines = splitLines(rightText);

    if (
        leftLines.length > MAX_LINES_PER_SIDE ||
        rightLines.length > MAX_LINES_PER_SIDE
    ) {
        return { fallback: true, rows: plainRows(leftLines, rightLines) };
    }

    const pairs = lcsPairs(leftLines, rightLines, MAX_DIFF_OPS);
    if (!pairs) {
        return { fallback: true, rows: plainRows(leftLines, rightLines) };
    }

    const rows = [];
    let li = 0;
    let ri = 0;
    let pairIndex = 0;

    const pushRow = (kind, left, right, leftNum, rightNum) => {
        rows.push({
            key: `${rows.length}-${kind}`,
            kind,
            leftText: left,
            rightText: right,
            leftLineNumber: leftNum,
            rightLineNumber: rightNum,
            leftRowClass: rowClass(kind, 'left'),
            rightRowClass: rowClass(kind, 'right')
        });
    };

    while (li < leftLines.length || ri < rightLines.length) {
        const nextPair = pairs[pairIndex];
        if (
            nextPair &&
            li === nextPair[0] &&
            ri === nextPair[1]
        ) {
            pushRow(
                'unchanged',
                leftLines[li],
                rightLines[ri],
                li + 1,
                ri + 1
            );
            li += 1;
            ri += 1;
            pairIndex += 1;
        } else if (
            nextPair &&
            li < nextPair[0] &&
            (ri >= nextPair[1] || li < nextPair[0])
        ) {
            pushRow('removed', leftLines[li], '', li + 1, undefined);
            li += 1;
        } else if (
            nextPair &&
            ri < nextPair[1]
        ) {
            pushRow('added', '', rightLines[ri], undefined, ri + 1);
            ri += 1;
        } else if (!nextPair) {
            if (li < leftLines.length) {
                pushRow('removed', leftLines[li], '', li + 1, undefined);
                li += 1;
            } else {
                pushRow('added', '', rightLines[ri], undefined, ri + 1);
                ri += 1;
            }
        } else {
            pushRow(
                'changed',
                leftLines[li] || '',
                rightLines[ri] || '',
                li + 1,
                ri + 1
            );
            li += 1;
            ri += 1;
        }
    }

    return { fallback: false, rows };
}

function plainRows(leftLines, rightLines) {
    const max = Math.max(leftLines.length, rightLines.length);
    const rows = [];
    for (let i = 0; i < max; i += 1) {
        rows.push({
            key: `plain-${i}`,
            kind: 'unchanged',
            leftText: leftLines[i] ?? '',
            rightText: rightLines[i] ?? '',
            leftLineNumber: i < leftLines.length ? i + 1 : undefined,
            rightLineNumber: i < rightLines.length ? i + 1 : undefined,
            leftRowClass: 'lwc-diff-row',
            rightRowClass: 'lwc-diff-row'
        });
    }
    return rows;
}

function rowClass(kind, side) {
    const base = 'lwc-diff-row';
    if (kind === 'added') {
        return side === 'right'
            ? `${base} lwc-diff-row_added`
            : `${base} lwc-diff-row_empty`;
    }
    if (kind === 'removed') {
        return side === 'left'
            ? `${base} lwc-diff-row_removed`
            : `${base} lwc-diff-row_empty`;
    }
    if (kind === 'changed') {
        return `${base} lwc-diff-row_changed`;
    }
    return base;
}

export function escapeCodeForDisplay(value) {
    if (value == null || value === '') {
        return '';
    }
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}