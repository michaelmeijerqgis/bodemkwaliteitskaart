import { fieldForDepth, zoneForDepth } from './current-policy.js?v=13';

const classes = ['Landbouw/natuur', 'Wonen', 'Industrie'];
const excluded = /^\s*(uitgesloten|uitgezonderd)/i;
const outsideAssessment = /^\s*(niet toepasbaar|water)/i;
const classLabel = /^(?:Gebiedsspecifiek )?(Landbouw\/natuur|Wonen|Industrie)(?:\s*\([^)]*\))?$/;

export const applicationOutcomes = {
    match: { label: 'Toepassing mogelijk', color: '#26855f' },
    conditions: { label: 'Voorwaarden van toepassing', color: '#dc8d26', dashArray: '5 3' },
    stricter: { label: 'Strengere kwaliteitseis', color: '#b7bdc4' },
    unknown: { label: 'Geen beoordeling op de kaart', color: '#e5e7ec', dashArray: '3 3' },
};

export function applicationOutcome(properties, theme, depth, groundClass) {
    const raw = properties[fieldForDepth(theme, depth)];
    const value = typeof raw === 'string' ? raw.trim() : '';
    const limit = classLabel.exec(value)?.[1];
    if (!limit || classes.filter(name => value.includes(name)).length !== 1) return 'unknown';

    const mapValues = [zoneForDepth(properties, depth), properties['BKK_T' + depth]];
    if (mapValues.some(text => outsideAssessment.test(text ?? ''))) return 'unknown';
    const mapExcluded = mapValues.some(text => excluded.test(text ?? ''));
    // The legacy application field contains the note's requirement, also for excluded road verges.
    if (mapExcluded && !theme.earlier) return 'unknown';
    if (classes.indexOf(groundClass) > classes.indexOf(limit)) {
        const region = properties.Beheergeb?.trim().toLowerCase();
        if (theme.earlier && groundClass === 'Industrie' && (
            (region === 'regio westfriesland' && /^Wonen \(en LMW4\b/i.test(value)) ||
            (region === 'regio kop van noord-holland' && /^Wonen \(en LMW5\b/i.test(value))
        )) return 'conditions';
        return 'stricter';
    }
    return mapExcluded || limit !== value ? 'conditions' : 'match';
}
