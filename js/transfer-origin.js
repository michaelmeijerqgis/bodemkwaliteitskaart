import { areaCoverage, polygonArea } from './area.js?v=20';
import { mapUsesNew, transitionStatus } from './transition.js?v=27';

const regional = new Set([
    'GM0361', 'GM0373', 'GM0383', 'GM0388', 'GM0399', 'GM0400', 'GM0405', 'GM0420',
    'GM0432', 'GM0441', 'GM0448', 'GM0498', 'GM0532', 'GM1598', 'GM1911', 'GM1980',
]);
const labels = {
    inside: 'Binnen het bodembeheergebied',
    outside: 'Buiten het bodembeheergebied',
    mixed: 'Deels binnen en deels buiten het bodembeheergebied',
    unknown: 'Bodembeheergebied niet volledig bepaald',
};
let uitGeestRequest;

async function uitgeestBoundary() {
    uitGeestRequest ??= fetch('data/uitgeest.geojson.gz?v=36', { signal: AbortSignal.timeout(7000) })
        .then(response => {
            if (!response.ok) throw new Error('Gemeentegrens Uitgeest niet beschikbaar.');
            return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
        }).catch(error => {
            uitGeestRequest = undefined;
            console.warn(error);
        });
    return uitGeestRequest;
}

function squareMetres(cover, clip) {
    return cover.length ? polygonArea({ type: 'MultiPolygon', coordinates: clip.union(...cover.map(feature => feature.geometry.coordinates)) }) : 0;
}

export async function resolveTransferOrigin(data, source, destination, clip) {
    const availability = await destination.municipalities;
    if (!availability?.length || availability.some(feature => !regional.has(feature.properties.code)) ||
        polygonArea(destination.geometry) - squareMetres(availability, clip) > 0.1) {
        return { status: 'unknown', label: labels.unknown };
    }
    const covered = areaCoverage(data, source.geometry, clip).filter(feature => regional.has(feature.properties.code));
    const total = polygonArea(source.geometry);
    const insideRegional = squareMetres(covered, clip);
    const legacy = availability.some(({ properties }) => !mapUsesNew(transitionStatus(properties.code).state, 'toepassing'));
    const updated = availability.some(({ properties }) => mapUsesNew(transitionStatus(properties.code).state, 'toepassing'));
    let insideLegacy = insideRegional;
    if (legacy && total - insideRegional > 0.1) {
        // The earlier notes also include Uitgeest. This boundary is separate from the 16 viewer municipalities.
        const boundary = await uitgeestBoundary();
        if (!boundary) return { status: 'unknown', label: labels.unknown };
        const crossing = clip.intersection(source.geometry.coordinates, boundary.geometry.coordinates);
        if (crossing.length) insideLegacy = squareMetres([...covered, { geometry: { coordinates: crossing } }], clip);
    }
    const minimum = updated && legacy ? Math.min(insideRegional, insideLegacy) : updated ? insideRegional : insideLegacy;
    const maximum = updated && legacy ? Math.max(insideRegional, insideLegacy) : minimum;
    const status = total - minimum <= 0.1 ? 'inside' : maximum <= 0.1 ? 'outside' : 'mixed';
    return { status, label: labels[status], areas: [...new Set(covered.map(({ properties }) => properties.naam)
        .concat(insideLegacy - insideRegional > 0.1 ? ['Uitgeest'] : []))] };
}
