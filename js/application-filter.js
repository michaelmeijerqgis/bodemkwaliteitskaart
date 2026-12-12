import { fieldForDepth, zoneForDepth } from './current-policy.js?v=13';

const classes = ['Landbouw/natuur', 'Wonen', 'Industrie'];
const excluded = /^(uitgesloten|uitgezonderd|niet toepasbaar|water)/i;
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
    if (excluded.test(zoneForDepth(properties, depth) ?? '') ||
        excluded.test(properties['BKK_T' + depth] ?? '')) return 'unknown';
    const limit = classLabel.exec(value)?.[1];
    if (!limit || classes.filter(name => value.includes(name)).length !== 1) return 'unknown';
    if (classes.indexOf(groundClass) > classes.indexOf(limit)) return 'stricter';
    return limit === value ? 'match' : 'conditions';
}
