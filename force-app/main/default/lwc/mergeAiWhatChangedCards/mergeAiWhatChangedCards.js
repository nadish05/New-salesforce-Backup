import { LightningElement, api } from 'lwc';

function decorateCard(card) {
    if (!card) {
        return card;
    }
    return {
        ...card,
        sourcePanelClass: `merge-ai-vis-card__panel merge-ai-vis-card__panel_source${
            card.highlightSource ? ' merge-ai-vis-card__panel_selected' : ''
        }`,
        destinationPanelClass: `merge-ai-vis-card__panel merge-ai-vis-card__panel_destination${
            card.highlightDestination
                ? ' merge-ai-vis-card__panel_selected'
                : ''
        }`
    };
}

export default class MergeAiWhatChangedCards extends LightningElement {
    @api presentation;

    @api showRecordedDecisions = false;

    _summaryIdentity = '';
    _renderShellKey = 'vis-init';

    @api
    get summaryIdentity() {
        return this._summaryIdentity;
    }

    set summaryIdentity(value) {
        const normalized = String(value || '').trim();
        if (normalized === this._summaryIdentity) {
            return;
        }
        this._summaryIdentity = normalized;
        this._renderShellKey = normalized || 'vis-empty';
    }

    get renderShells() {
        if (!this.hasPresentation && !this.showRecordedDecisions) {
            return [];
        }
        return [{ key: this._renderShellKey || 'vis-default' }];
    }

    get hasPresentation() {
        return Boolean(this.presentation?.available);
    }

    get coverageLines() {
        return this.presentation?.coverageLines || [];
    }

    get notices() {
        return this.presentation?.notices || [];
    }

    get showCoverage() {
        return this.coverageLines.length > 0;
    }

    get showNotices() {
        return this.notices.length > 0;
    }

    get recordedDecisions() {
        return this.presentation?.recordedDecisions || [];
    }

    get showComparisonCards() {
        return this.presentation?.showComparisonCards === true;
    }

    get useGroupedLayout() {
        const groups = this.presentation?.groups || [];
        return groups.length > 1 || (groups[0] && groups[0].subgroups);
    }

    get groups() {
        return (this.presentation?.groups || []).map((group) => ({
            ...group,
            summaryLabel: `${group.label} (${group.cardCount})`,
            cards: (group.cards || []).map(decorateCard),
            subgroups: (group.subgroups || []).map((subgroup) => ({
                ...subgroup,
                cards: (subgroup.cards || []).map(decorateCard)
            }))
        }));
    }

    get flatCards() {
        const groups = this.presentation?.groups || [];
        if (this.useGroupedLayout) {
            return [];
        }
        if (groups.length === 1 && groups[0].cards?.length) {
            return groups[0].cards.map(decorateCard);
        }
        return (this.presentation?.flatCards || []).map(decorateCard);
    }
}