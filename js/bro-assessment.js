import { containsPoint, polygonArea } from './area.js?v=20';

export const assessmentSource = 'https://wetten.overheid.nl/BWBR0047808/#BijlageB';
export const correctionSource = 'https://wetten.overheid.nl/BWBR0047808/#BijlageG';
export const localProofSource = 'https://odnhn-bbkweb.wspnederland.nl/';
const labels = ['Landbouw/natuur', 'Wonen', 'Industrie', 'Boven Industrie'];
// Rbk 2022, bijlage B (tabel 1) and bijlage G (tabel 2). The rule screens single parameters
// against the mapped class. Assigning a party class requires the complete prescribed test.
const metals = {
    '301': ['Antimoon', 1, 0, 0, 4, 15, 22],
    '310': ['Arseen', 15, 0.4, 0.4, 20, 27, 76],
    '441': ['Cadmium', 0.4, 0.007, 0.021, 0.6, 1.2, 4.3],
    '517': ['Chroom', 50, 2, 0, 55, 62, 180],
    '527': ['Kobalt', 2, 0.28, 0, 15, 35, 190],
    '971': ['Koper', 15, 0.6, 0.6, 40, 54, 190],
    '1097': ['Kwik', 0.2, 0.0034, 0.0017, 0.15, 0.83, 4.8],
    '1116': ['Lood', 50, 1, 1, 50, 210, 530],
    '1243': ['Molybdeen', 1, 0, 0, 1.5, 88, 190],
    '1267': ['Nikkel', 10, 1, 0, 35, 39, 100],
    '1564': ['Tin', 4, 0.6, 0, 6.5, 180, 900],
    '1642': ['Vanadium', 12, 1.2, 0, 80, 97, 250],
    '1693': ['Zink', 50, 3, 1.5, 140, 200, 720],
};
const fmt = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 2 });
const normalise = value => String(value ?? '').toLowerCase().replace(/\s*\/\s*/g, '/').trim();

function numericMatches(analyses, test) {
    const matches = [...new Set(analyses.filter(test).filter(item => item.exact).map(item => item.number))];
    return matches.length === 1 ? matches[0] : undefined;
}

export function readMetalScreen(analyses) {
    const lutum = numericMatches(analyses, item => item.quantity === 'korrelgrootteFractie' && item.condition === '2' && item.unit === '%');
    const organic = numericMatches(analyses, item => item.id === '1319' && item.quantity === 'massaFractie' &&
        item.condition === '1' && item.unit === '%');
    if (lutum === undefined || organic === undefined || lutum > 100 || organic > 100) return [];
    const result = [];
    for (const [id, [substance, a, b, c, ...limits]] of Object.entries(metals)) {
        const measured = numericMatches(analyses, item => item.id === id && item.quantity === 'massaFractie' &&
            item.condition === '1' && item.unit.toLowerCase() === 'mg/kg');
        if (measured === undefined) continue;
        const standard = measured * (a + b * 25 + c * 10) / (a + b * Math.max(2, lutum) + c * Math.max(2, organic));
        const first = limits.findIndex(limit => standard <= limit + 1e-8);
        result.push({ substance, measured, standard, limits, rank: first < 0 ? 3 : first, lutum, organic });
    }
    return result;
}

export function readReportedClasses(conclusion) {
    const result = [];
    const classes = /\b(?:(?:bodem)?kwaliteitsklasse(?:\s+(?:van|is))?|klasse|valt\s+in)\s*[:=]?\s*[‘’'"“”]?\s*(landbouw\s*\/\s*natuur|wonen|industrie|matig\s+verontreinigd|sterk\s+verontreinigd)\b/gi;
    const paragraphs = conclusion.split(/[\r\n]+|\\+[rn]+/);
    let inheritedDepth = '';
    for (const paragraph of paragraphs) {
        const depth = paragraph.match(/\b(bovengrond|ondergrond|tussenlaag|BG|OG|TL)\b/i);
        if (depth) inheritedDepth = ({ bovengrond: 'BG', ondergrond: 'OG', tussenlaag: 'TL' })[depth[1].toLowerCase()] ?? depth[1].toUpperCase();
        if (/bodemfunctie|toepassingseis|toepassingsklasse|veiligheidsklasse|ontgravingskaart|bodemkwaliteitskaart|\bniet\b|\bgeen\b|\bvoldoet\s+aan\b/i.test(paragraph)) continue;
        const bare = paragraph.match(/^\s*(?:bovengrond|ondergrond|tussenlaag|BG|OG|TL)\s*[:=]\s*(landbouw\s*\/\s*natuur|wonen|industrie|matig\s+verontreinigd|sterk\s+verontreinigd)\b/i);
        for (const match of bare ? [bare] : paragraph.matchAll(classes)) {
            const rank = labels.findIndex(label => normalise(label) === normalise(match[1]));
            result.push({ rank: rank < 0 ? 3 : rank, text: match[1], depth: inheritedDepth });
        }
    }
    return result;
}

function rankOf(value) {
    const name = normalise(value).replace(/\s*\(partijkeuring noodzakelijk\)$/, '');
    return labels.findIndex(label => normalise(label) === name);
}

function layerDepth(item, definite = false) {
    if (item.depth === 'BG') return [0, 0.5];
    if (item.depth === 'TL') return [0.5, 1];
    const startsAtHalf = /0,5–2,0/.test(item.labels[0]) && (!definite || !item.labels[0].includes(' of '));
    return [startsAtHalf ? 0.5 : 1, 2];
}

function area(coords) {
    return coords.length ? polygonArea({ type: 'MultiPolygon', coordinates: coords }) : 0;
}

function spatialLocation(study, sample, source, clip) {
    if (sample?.points.length) {
        if (sample.located) return {
            firm: true, description: 'Gekoppelde boorpunten binnen werkvak',
            touches: geometry => sample.points.some(point => containsPoint(geometry, point)),
        };
        return { firm: false, description: 'Monsterlocatie deels buiten of onbekend', touches: () => true };
    }
    if (study.footprint && study.overlap) {
        const inside = area(clip.difference(study.footprint.coordinates, source.entry.geometry.coordinates)) < 0.5;
        return { firm: inside, description: inside ? 'Onderzoekscontour geheel binnen het werkvak' : 'Onderzoekscontour overlapt deels',
            touches: geometry => area(clip.intersection(geometry.coordinates, study.footprint.coordinates)) > 0.01 };
    }
    return { firm: false, description: 'Ligging van het monster onbekend', touches: () => true };
}

export function assessBroStudies(bro, source, clip) {
    const evidence = [];
    const knownLayers = (source?.values ?? []).filter(item => rankOf(item.labels[2]) >= 0);
    if (!knownLayers.length) return { evidence, higher: false, possible: false };
    for (const study of bro.studies) {
        const offset = evidence.length;
        function record(item, sample, reportedDepth) {
            const location = spatialLocation(study, sample, source, clip);
            const hasInterval = Number.isFinite(sample?.upper) && Number.isFinite(sample?.lower) && sample.lower > sample.upper;
            const candidates = knownLayers.filter(layer => {
                if (reportedDepth && reportedDepth !== layer.depth) return false;
                const [from, to] = layerDepth(layer);
                return (!hasInterval || (sample.upper < to && sample.lower > from)) && location.touches(layer.feature.geometry);
            });
            if (!candidates.length) return;
            const ranks = candidates.map(layer => rankOf(layer.labels[2]));
            if (item.rank <= Math.min(...ranks)) return;
            const expected = [...new Set(candidates.map(layer => layer.labels[2]))].join(' / ');
            const splitsDepth = hasInterval && candidates.some(layer => {
                const [from, to] = layerDepth(layer);
                return sample.upper < from || sample.lower > to;
            });
            const confirmedDepth = Boolean(reportedDepth) || (hasInterval && candidates.some(layer => {
                const [from, to] = layerDepth(layer, true);
                return sample.upper < to && sample.lower > from;
            }));
            const firm = location.firm && study.review !== 'ja' && item.rank > Math.max(...ranks) &&
                confirmedDepth && (Boolean(sample?.located) || source.complete);
            const field = item.substance ? `${item.substance} ${fmt.format(item.standard)} mg/kg ds (standaardbodem)` : 'Gerapporteerde klasse';
            evidence.push({
                ...item, id: study.id, report: study.report, sample: sample?.name ?? 'Rapportconclusie',
                depth: hasInterval ? fmt.format(sample.upper) + '–' + fmt.format(sample.lower) + ' m-mv' : reportedDepth || 'Onbekend',
                points: sample?.pointNames ?? '', label: item.text || labels[item.rank], expected, firm, field,
                fit: location.description + (splitsDepth ? ' · monster overlapt en overschrijdt de gekozen laaggrens' : ''),
            });
        }
        for (const sample of study.samples ?? []) for (const item of sample.screen) record(item, sample);
        for (const result of study.reportedClasses ?? []) record(result, undefined, result.depth);
        study.classEvidence = evidence.slice(offset);
    }
    evidence.sort((a, b) => Number(b.firm) - Number(a.firm) || b.rank - a.rank);
    return { evidence, higher: evidence.some(item => item.firm), possible: evidence.some(item => !item.firm) };
}
