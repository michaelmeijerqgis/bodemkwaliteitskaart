import { FeatureIndex, distanceToLine } from './geo.js?v=24';

export const attentionTitle = 'Aandachtsgebieden overige regelgeving';
const provinceCatalog = 'https://geoapps.noord-holland.nl/kaarten2/interactieve_kaarten.htm';
const provinceService = 'https://geoservices.noord-holland.nl/ags/rest/services/thematische_services/pnh_thema_omgevingsverordening/MapServer/';
export const rulesOnMap = 'https://omgevingswet.overheid.nl/regels-op-de-kaart/';
const arc = (layer, name) => ({ url: provinceService + layer + '/query', name, arcgis: true });

export const attentionSources = {
    natura2000: {
        label: 'Natura 2000', color: '#236e40', dashArray: '7 3',
        sourceLabel: 'PDOK / RVO', url: 'https://www.pdok.nl/ogc-apis/-/article/natura-2000',
        datasets: [{ url: 'https://api.pdok.nl/rvo/natura2000/ogc/v1/collections/natura2000/items', name: 'naam_n2k' }],
        note: 'Controleer mogelijke effecten van de werkzaamheden, ook buiten de begrenzing. Een kaartafstand is geen toetsingsgrens.',
    },
    nnn: {
        label: 'Natuurnetwerk Nederland', color: '#62802e',
        sourceLabel: 'Provincie Noord-Holland', url: provinceCatalog, datasets: [arc(27, 'wkw_naam')],
        note: 'Controleer de provinciale regels voor deze werkzaamheden.',
    },
    natuurverbinding: {
        label: 'Natuurverbindingen', color: '#17806b', dashArray: '4 3',
        sourceLabel: 'Provincie Noord-Holland', url: provinceCatalog, datasets: [arc(26, 'wkw_naam')],
        note: 'Controleer de provinciale regels voor deze werkzaamheden.',
    },
    waterwinning: {
        label: 'Waterwin- en grondwaterbeschermingsgebieden', color: '#2463b1',
        sourceLabel: 'Provincie Noord-Holland', url: 'https://lokaleregelgeving.overheid.nl/CVDR679213',
        datasets: [
            { ...arc(42, 'gebiedsnaa'), subtype: 'Waterwingebied' },
            { ...arc(10, 'gebiedsnaa'), subtype: 'Grondwaterbeschermingsgebied' },
        ],
        note: 'Controleer per zone de regels voor graven, toepassen van grond of bemalen.',
    },
    waterkering: {
        label: 'Regionale waterkeringen en beschermingszones', color: '#784ba5', dashArray: '8 3 2 3',
        sourceLabel: 'Provincie Noord-Holland', url: provinceCatalog,
        datasets: [
            { ...arc(35), subtype: 'Regionale waterkering' },
            { ...arc(36), subtype: 'Beschermingszone regionale waterkering' },
        ],
        note: 'Deze lagen dekken provinciale regionale keringen. Raadpleeg HHNK voor de waterschapsregels en overige werkingsgebieden.',
        reference: { label: 'Waterschapsverordening HHNK', url: 'https://www.hhnk.nl/waterschapsverordening' },
    },
    landschap: {
        label: 'Beschermd landschap', color: '#bc6e3a',
        sourceLabel: 'Provincie Noord-Holland', url: provinceCatalog, datasets: [arc(1, 'bpl')],
        note: 'Controleer de regels en landschappelijke waarden van dit gebied voor de voorgenomen ingreep.',
    },
    archeologie: {
        label: 'Archeologische terreinen (AMK 2014)', color: '#9e435b', dashArray: '3 3',
        sourceLabel: 'Rijksdienst voor het Cultureel Erfgoed', url: 'https://www.cultureelerfgoed.nl/onderwerpen/b/bronnen-en-kaarten/overzicht/archeologie-in-nederland-amk-en-ikaw',
        datasets: [{
            url: 'https://data.geo.cultureelerfgoed.nl/openbaar/wfs',
            typeName: 'openbaar:Archeologische_Monumentenkaart_2014', name: 'toponiem',
        }],
        note: 'Historische signaleringskaart uit 2014. Controleer het gemeentelijke omgevingsplan op archeologische regels, oppervlakte en graafdiepte.',
    },
};

for (const source of Object.values(attentionSources)) Object.assign(source, { type: 'area', attention: true });

function queryUrl(dataset, bounds, offset) {
    const url = new URL(dataset.url);
    const bbox = bounds.join(',');
    const params = dataset.arcgis ? {
        where: '1=1', geometry: bbox, geometryType: 'esriGeometryEnvelope', inSR: 4326, outSR: 4326,
        outFields: ['objectid', dataset.name].filter(Boolean).join(','), orderByFields: 'objectid',
        f: 'geojson', resultRecordCount: 300, resultOffset: offset,
    } : dataset.typeName ? {
        service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: dataset.typeName,
        outputFormat: 'application/json', srsName: 'EPSG:4326',
        bbox: bbox + ',urn:ogc:def:crs:OGC:1.3:CRS84', count: 300, startIndex: offset,
        propertyName: 'ID,toponiem,gm_object', sortBy: 'ID',
    } : { bbox, limit: 100 };
    url.search = new URLSearchParams(params);
    return url;
}

async function queryDataset(dataset, bounds) {
    const features = [];
    let url = queryUrl(dataset, bounds, 0);
    for (let page = 0; url && page < 30; page++) {
        const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw new Error('HTTP ' + response.status + ' voor ' + url.hostname);
        const collection = await response.json();
        if (!Array.isArray(collection.features) || collection.error) throw new Error('Ongeldige kaartgegevens van ' + url.hostname);
        for (const feature of collection.features) {
            if (!['Polygon', 'MultiPolygon'].includes(feature.geometry?.type)) continue;
            const properties = feature.properties ?? {};
            const name = properties[dataset.name] || properties.toponiem || properties.plaats || undefined;
            features.push({ ...feature, properties: { name, subtype: dataset.subtype } });
        }
        const next = collection.links?.find(link => link.rel === 'next');
        const truncated = collection.properties?.exceededTransferLimit || collection.exceededTransferLimit ||
            (dataset.typeName && collection.features.length > 0 &&
                (Number(collection.numberMatched ?? collection.totalFeatures) > (page * 300 + collection.features.length) ||
                    (!Number.isFinite(Number(collection.numberMatched ?? collection.totalFeatures)) && collection.features.length === 300)));
        if (dataset.typeName && (next?.href || truncated)) {
            // The WFS next link uses the upstream server hostname, so page through the public endpoint.
            url = queryUrl(dataset, bounds, (page + 1) * 300);
        } else if (next?.href) {
            const target = new URL(next.href, url);
            if (target.origin !== url.origin) throw new Error('Onverwachte bron voor vervolgpagina.');
            url = target;
        } else {
            url = truncated ? queryUrl(dataset, bounds, (page + 1) * 300) : undefined;
        }
    }
    if (url) throw new Error('Kaartbron gaf te veel vervolgpagina’s.');
    return features;
}

const cache = new Map();
export function loadAttention(source, bounds) {
    // Nearby clicks and small pans share queries within the same bounding grid.
    const box = bounds.map((value, i) => (i < 2 ? Math.floor(value * 80) : Math.ceil(value * 80 + 1e-8)) / 80);
    const key = source.label + box.join(',');
    if (!cache.has(key)) {
        const request = Promise.all(source.datasets.map(dataset => queryDataset(dataset, box)))
            .then(results => ({ index: new FeatureIndex(results.flat()) }))
            .catch(error => {
                if (cache.get(key) === request) cache.delete(key);
                throw error;
            });
        cache.set(key, request);
        if (cache.size > 48) cache.delete(cache.keys().next().value);
    }
    return cache.get(key);
}

export const naturaDistanceLimit = 10000;
function distanceScales(lat) {
    return [111320, 111320 * Math.cos(lat * Math.PI / 180)];
}

export function naturaBounds([west, south, east, north]) {
    const [latScale, lonScale] = distanceScales(north);
    const dy = naturaDistanceLimit / latScale;
    const dx = naturaDistanceLimit / lonScale;
    return [west - dx, south - dy, east + dx, north + dy];
}

export function nearestNatura(data, bounds, geometry, point) {
    const [latScale, lonScale] = distanceScales((bounds[1] + bounds[3]) / 2);
    const rings = geometry ? (geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat()) : [];
    let nearest;
    let limit = naturaDistanceLimit;
    for (const { part, box, feature } of data.index.candidates(naturaBounds(bounds))) {
        const dx = Math.max(bounds[0] - box[2], box[0] - bounds[2], 0) * lonScale;
        const dy = Math.max(bounds[1] - box[3], box[1] - bounds[3], 0) * latScale;
        if (Math.hypot(dx, dy) > limit) continue;
        for (const boundary of part) {
            let distance = point ? distanceToLine(point, boundary, latScale, lonScale) : Infinity;
            for (const ring of rings) {
                for (const vertex of ring) distance = Math.min(distance, distanceToLine(vertex, boundary, latScale, lonScale));
                for (const vertex of boundary) distance = Math.min(distance, distanceToLine(vertex, ring, latScale, lonScale));
            }
            if (distance > limit) continue;
            limit = distance;
            nearest = { name: feature.properties.name, distance };
        }
    }
    return nearest;
}
