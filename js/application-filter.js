import { fieldForDepth, zoneForDepth } from './current-policy.js?v=13';

const classes = ['Landbouw/natuur', 'Wonen', 'Industrie'];
const excluded = /^\s*(uitgesloten|uitgezonderd)/i;
const outsideAssessment = /^\s*(niet toepasbaar|water)/i;
const classLabel = /^(?:Gebiedsspecifiek )?(Landbouw\/natuur|Wonen|Industrie)(?:\s*\([^)]*\))?$/;

export const applicationOutcomes = {
    match: { label: 'Kaartklasse passend', color: '#26855f' },
    conditions: { label: 'Bijzondere voorwaarden controleren', color: '#dc8d26', dashArray: '5 3' },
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
    // The local note can specify conditions for a zone excluded from the general map.
    const localRule = theme.earlier && (value.startsWith('Gebiedsspecifiek ') || /\b(?:LMW|LWM)\s*\d+\b/i.test(value));
    if (!localRule && mapValues.some(text => excluded.test(text ?? ''))) return 'unknown';
    if (classes.indexOf(groundClass) > classes.indexOf(limit)) return 'stricter';
    return limit === value ? 'match' : 'conditions';
}
