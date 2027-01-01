import { areaSignals, containsPoint, geometryBounds } from './area.js?v=20';
import { FeatureIndex } from './geo.js?v=9';
import { readMetalScreen, readReportedClasses } from './bro-assessment.js?v=37';

const endpoint = 'https://publiek.broservices.nl/sq/sad/v1/';
const studyLimit = 16;
const maximumBytes = 10 * 1024 * 1024;
const gml = 'http://www.opengis.net/gml/3.2';
const xlink = 'http://www.w3.org/1999/xlink';
const idPattern = /^SAD\d{12}$/;
const all = (node, name) => Array.from(node?.getElementsByTagNameNS('*', name) ?? []);
const one = (node, name) => Array.from(node?.children ?? []).find(child => child.localName === name);
const value = (node, name) => one(node, name)?.textContent.trim() ?? '';
const decimal = text => typeof text === 'string' && text.trim() ? Number(text.replace(',', '.')) : NaN;
const signalPattern = />\s*(?:aw\b|aw2000\b|i\b|iw\b|t\b|sw\b|achtergrondwaarde|interventiewaarde)|\b(?:boven\s+(?:de\s+)?(?:achtergrondwaarde|interventiewaarde)|(?:licht|matig|sterk)\s+verhoogd|(?:matig|sterk)\s+verontreinigd|asbest\s+aangetoond|aanvullend\s+(?:bodem|asbest)onderzoek)\b/i;

function readDispatch(xml, kind) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const root = doc.documentElement;
    if (root.localName !== kind || value(root, 'responseType') !== 'dispatch') {
        throw new Error('Ongeldig BRO-uitgiftedocument.');
    }
    return root;
}

async function request(path, signal, data) {
    const response = await fetch(endpoint + path, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(14000)]),
        ...(data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
    });
    if (!response.ok) throw new Error('BRO HTTP ' + response.status);
    const length = Number(response.headers.get('content-length'));
    if (length > maximumBytes) throw new Error('BRO-uitgifte overschrijdt de datalimiet.');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let bytes = 0;
    for (;;) {
        const { done, value: chunk } = await reader.read();
        if (done) return buffer + decoder.decode();
        bytes += chunk.byteLength;
        if (bytes > maximumBytes) {
            await reader.cancel();
            throw new Error('BRO-uitgifte overschrijdt de datalimiet.');
        }
        buffer += decoder.decode(chunk, { stream: true });
    }
}

// RD to geographic coordinates, used only to match sampling points to the work area.
function rdToLonLat(x, y) {
    const dx = (x - 155000) * 1e-5, dy = (y - 463000) * 1e-5;
    const lat = 52.15517440 + (3235.65389 * dy - 32.58297 * dx ** 2 - 0.2475 * dy ** 2 -
        0.84978 * dx ** 2 * dy - 0.0655 * dy ** 3 - 0.01709 * dx ** 2 * dy ** 2 - 0.00738 * dx +
        0.0053 * dx ** 4 - 0.00039 * dx ** 2 * dy ** 3 + 0.00033 * dx ** 4 * dy - 0.00012 * dx * dy) / 3600;
    const lon = 5.38720621 + (5260.52916 * dx + 105.94684 * dx * dy + 2.45656 * dx * dy ** 2 -
        0.81885 * dx ** 3 + 0.05594 * dx * dy ** 3 - 0.05607 * dx ** 3 * dy + 0.01199 * dy -
        0.00256 * dx ** 3 * dy ** 2 + 0.00128 * dx * dy ** 4 + 0.00022 * dy ** 2 - 0.00022 * dx ** 2 +
        0.00026 * dx ** 5) / 3600;
    return [lon, lat];
}

function spatialAttribute(node, key) {
    for (let item = node; item; item = item.parentElement) {
        const attribute = item.getAttribute(key);
        if (attribute) return attribute;
    }
    return '';
}

function positions(node) {
    const srs = spatialAttribute(node, 'srsName');
    const values = node.textContent.trim().split(/\s+/).map(Number);
    const dimension = Number(spatialAttribute(node, 'srsDimension')) || 2;
    if (![2, 3].includes(dimension) || values.length < dimension || values.length % dimension || !values.every(Number.isFinite)) return [];
    const result = [];
    for (let i = 0; i < values.length; i += dimension) {
        const [x, y] = values.slice(i, i + 2);
        const point = srs.includes('28992') ? rdToLonLat(x, y) : /CRS84/i.test(srs) ? [x, y]
            : /4258|4326/.test(srs) ? [y, x] : undefined;
        if (!point || point[0] < 2 || point[0] > 9 || point[1] < 50 || point[1] > 55) return [];
        result.push(point);
    }
    return result;
}

function readFootprint(container) {
    const patches = [...all(container, 'PolygonPatch'), ...all(container, 'Polygon')];
    const polygons = patches.map(part => ['exterior', 'interior'].flatMap(side => all(part, side).map(boundary => {
        const list = all(boundary, 'posList')[0];
        return list ? positions(list) : all(boundary, 'pos').flatMap(positions);
    })).filter(ring => ring.length >= 4)).filter(rings => rings.length);
    return polygons.length ? { type: 'MultiPolygon', coordinates: polygons } : undefined;
}

function placement(names) {
    if (!names.length || names.every(name => name === 'onbekend')) return 'Locatie onbekend';
    if (names.every(name => name === 'binnen')) return 'Binnen werkvak';
    if (names.includes('binnen')) return 'Deels binnen werkvak';
    if (names.includes('onbekend')) return 'Locatie deels onbekend';
    return 'Buiten werkvak';
}

function interval(sample, components) {
    const direct = (name, pick) => {
        const field = one(sample, name);
        const depth = decimal(field?.textContent);
        if (Number.isFinite(depth) && field.getAttribute('uom') === 'm') return depth;
        const values = components.map(component => component?.[name]).filter(Number.isFinite);
        return values.length === components.length && values.length ? pick(...values) : undefined;
    };
    return [direct('beginDepth', Math.min), direct('endDepth', Math.max)];
}

export function parseSoilStudy(xml, study, geometry, [from, to], codes) {
    const root = readDispatch(xml, 'dispatchDataResponse');
    const object = all(root, 'SAD_O')[0];
    if (!object || value(object, 'broId') !== study.id) throw new Error('Onverwacht BRO-object.');
    const components = new Map();
    const points = [];
    const mapPoints = [];
    const rows = [];
    const samples = [];
    const report = one(object, 'report');
    const info = {
        ...study,
        name: study.name || value(object, 'name') || value(report, 'title'),
        report: value(report, 'number') || study.report,
        date: study.date || value(report, 'date'),
        footprint: study.footprint ?? readFootprint(one(object, 'standardizedLocation')) ?? readFootprint(one(object, 'geometry')),
        conclusion: value(object, 'investigationConclusion').slice(0, 1600),
    };
    if (info.footprint && !info.overlap) {
        const feature = { type: 'Feature', geometry: info.footprint, properties: {} };
        info.overlap = areaSignals({ index: new FeatureIndex([feature]) }, geometry, globalThis.polygonClipping).length > 0;
    }
    info.concern = signalPattern.test(info.conclusion);
    info.reportedClasses = readReportedClasses(info.conclusion);
    function saveSample(sample, sampling) {
        const where = placement(sampling.map(component => component?.where ?? 'onbekend'));
        if (where === 'Buiten werkvak') return;
        const [upper, lower] = interval(sample, sampling);
        if (Number.isFinite(upper) && Number.isFinite(lower) && upper <= lower && (upper >= to || lower <= from)) return;
        const depth = Number.isFinite(upper) && Number.isFinite(lower) && upper <= lower
            ? upper + '–' + lower + ' m-mv' : 'Onbekend';
        const name = value(sample, 'name') || sampling.find(component => component?.name)?.name || 'Onbekend';
        const pointNames = [...new Set(sampling.map(component => component?.point).filter(Boolean))].join(', ');
        const analyses = [];
        for (const analysis of all(sample, 'Analysis')) {
            const id = value(analysis, 'parameter');
            const measured = one(analysis, 'analysisMeasurementValue');
            if (!measured?.textContent.trim()) continue;
            const symbol = value(analysis, 'limitSymbol');
            const condition = value(analysis, 'condition');
            const quantity = value(analysis, 'quantity');
            const unit = measured.getAttribute('uom') ?? '';
            const number = decimal(measured.textContent);
            analyses.push({ id, quantity, condition, unit, number,
                exact: (!symbol || symbol === 'EQ' || symbol === '=') && Number.isFinite(number) && number >= 0 });
            const substance = id ? codes.parameter[id] ?? 'BRO-parameter ' + id
                : quantity === 'korrelgrootteFractie' && condition === '2' && unit === '%' ? 'Lutum' : '';
            if (!substance) continue;
            rows.push({
                id: study.id, report: info.report, date: info.date, sample: name,
                points: pointNames, where, depth, substance,
                mark: ({ LT: '<', LE: '≤', GT: '>', GE: '≥', EQ: '' })[symbol] ?? symbol,
                value: measured.textContent.trim(), unit,
                condition: codes.condition[condition] ?? condition,
            });
        }
        samples.push({ name, pointNames, upper, lower, points: sampling.map(component => component?.xy).filter(Boolean),
            located: where === 'Binnen werkvak', screen: readMetalScreen(analyses) });
    }

    for (const point of all(object, 'MeasurementPoint')) {
        const location = one(point, 'deliveredLocation');
        const node = all(location, 'pos')[0];
        const xy = node ? positions(node)[0] : undefined;
        const where = xy ? containsPoint(geometry, xy) ? 'binnen' : 'buiten' : 'onbekend';
        const pointName = value(point, 'name');
        const groundSamples = all(point, 'SoilSampling');
        if (xy) {
            mapPoints.push({ xy, name: pointName });
            if (where === 'binnen' && groundSamples.length) points.push({ xy, name: pointName });
        }
        for (const sampling of groundSamples) {
            const name = value(sampling, 'name');
            const [beginDepth, endDepth] = interval(sampling, []);
            const component = { name, point: pointName, xy, where, beginDepth, endDepth };
            const id = sampling.getAttributeNS(gml, 'id');
            if (id) components.set(id, component);
            if (all(sampling, 'Analysis').length) saveSample(sampling, [component]);
        }
    }
    for (const sample of all(object, 'MixedSampleAnalysis')) {
        const sampling = all(sample, 'soilSampling').map(ref => components.get(ref.getAttributeNS(xlink, 'href')?.slice(1)));
        saveSample(sample, sampling);
    }
    return { ...info, points, mapPoints, rows, samples };
}

export async function searchSoil(geometry, interval, signal) {
    const [west, south, east, north] = geometryBounds(geometry);
    const box = { lowerCorner: { lat: south - 0.000015, lon: west - 0.000015 },
        upperCorner: { lat: north + 0.000015, lon: east + 0.000015 } };
    try {
        const root = readDispatch(await request('characteristics/searches', signal, { area: { boundingBox: box } }),
            'dispatchCharacteristicsResponse');
        const candidates = [];
        for (const item of all(root, 'SAD_C')) {
            const id = value(item, 'broId');
            if (!idPattern.test(id) || value(item, 'deregistered') === 'ja') continue;
            const footprint = readFootprint(one(item, 'standardizedLocation'));
            if (footprint) {
                const feature = { type: 'Feature', geometry: footprint, properties: {} };
                if (!areaSignals({ index: new FeatureIndex([feature]) }, geometry, globalThis.polygonClipping).length) continue;
            }
            candidates.push({ id, name: value(item, 'name'), report: value(item, 'reportNumber'), date: value(item, 'reportDate'),
                quality: value(item, 'qualityRegime'), review: value(item, 'underReview'), footprint, overlap: Boolean(footprint) });
        }
        const ordered = [...new Map(candidates.map(item => [item.id, item])).values()].sort((a, b) =>
            Number(b.overlap) - Number(a.overlap) || b.date.localeCompare(a.date));
        const count = ordered.length;
        const studies = [];
        const failures = [];
        if (!count) return { count, studies, failures };
        const codes = await fetch('data/bro-sad-codes.json.gz?v=36', { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) })
            .then(response => response.ok ? new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json() : undefined).catch(() => undefined) ??
            { parameter: {}, condition: {} };
        const selected = ordered.slice(0, studyLimit);
        let cursor = 0;
        async function worker() {
            while (cursor < selected.length && !signal.aborted) {
                const item = selected[cursor++];
                try {
                    const xml = await request('objects/' + item.id, signal);
                    studies.push(parseSoilStudy(xml, item, geometry, interval, codes));
                } catch (error) {
                    if (!signal.aborted) console.warn(item.id, error);
                    failures.push(item.id);
                }
            }
        }
        await Promise.all(Array.from({ length: Math.min(4, selected.length) }, worker));
        const relevant = studies.filter(item => item.overlap || item.rows.length || item.points.length)
            .sort((a, b) => b.date.localeCompare(a.date));
        const unread = ordered.filter((item, index) => index >= studyLimit || failures.includes(item.id));
        return { count, studies: relevant, failures, unread, truncated: count > studyLimit || all(root, 'SAD_C').length >= 2000 };
    } catch (error) {
        if (!signal.aborted) console.warn(error);
        return { error: true, count: 0, studies: [], failures: [] };
    }
}

export const sadSource = 'https://www.pdok.nl/introductie/-/article/bro-milieuhygi%C3%ABnisch-bodemonderzoek-sad-';
export const sadObject = id => endpoint + 'objects/' + id;
export const labHeaders = ['BRO-ID', 'Rapport', 'Datum', 'Monster', 'Boorpunten', 'Ligging', 'Diepte', 'Stof', 'Symbool', 'Meetwaarde', 'Eenheid', 'Hoedanigheid'];
export const labValues = row => [row.id, row.report, row.date, row.sample, row.points, row.where,
    row.depth, row.substance, row.mark, row.value, row.unit, row.condition];
