import { earlierClass } from './policy.js?v=13';
import { transferRoles } from './transfer.js?v=37';

const boundary = '#722580';
const parcelAttribution = 'Perceelgrenzen © Kadaster / PDOK (CC BY 4.0)';
const policyLabels = {
    toepassing: 'Toepassingsklasse',
    ontgraving: 'Verwachte ontgravingsklasse',
    functie: 'Bodemfunctieklasse',
};
const signalGroups = [
    { title: 'Historische bodemsignalen', keys: ['sloot', 'dam', 'fruitteelt'] },
    { title: 'Verontreinigingen en zorgmaatregelen', keys: ['verontreiniging', 'zorgmaatregel'] },
];

function legendItem(make, { label, color, type, dashArray }) {
    const item = make('li');
    const swatch = make('span', '', 'area-report-swatch is-' + type);
    swatch.style.setProperty('--swatch', color);
    if (dashArray) swatch.classList.add('is-dashed');
    swatch.setAttribute('aria-hidden', 'true');
    item.append(swatch, make('span', label));
    return item;
}

function classRegions(values) {
    const regions = new Map();
    for (const { feature, labels, theme } of values) {
        const rule = labels[2].trim();
        const label = theme.earlier ? earlierClass(rule) : rule;
        const color = theme.colors[label] ?? '#fff';
        const key = JSON.stringify([rule, label, color]);
        if (!regions.has(key)) regions.set(key, { label, color, type: 'area', parts: [] });
        regions.get(key).parts.push(feature.geometry.coordinates);
    }
    return regions;
}

function sameClassMap(a, b, clip) {
    if (a.incomplete !== b.incomplete || a.regions.size !== b.regions.size) return false;
    // Zones may subdivide the same classification. Compare the union of each class and rule.
    const combined = item => item.coverage ??= item.parts.length === 1 ? item.parts[0] : clip.union(...item.parts);
    for (const [key, region] of a.regions) {
        const other = b.regions.get(key);
        if (!other) return false;
        try {
            if (clip.xor(combined(region), combined(other)).length) return false;
        } catch (error) {
            console.warn('Kaartvlakken konden niet worden vergeleken.', error);
            return false;
        }
    }
    return true;
}

function groupPolicies(policies) {
    const clip = globalThis.polygonClipping;
    const groups = [];
    for (const { kind, layers } of policies) {
        for (const { depthLabels, values, incomplete } of layers) {
            const layer = { regions: classRegions(values), incomplete };
            let group = groups.find(candidate => candidate.topics.has('functie') === (kind === 'functie')
                && sameClassMap(candidate, layer, clip));
            if (!group) {
                group = { ...layer, topics: new Map() };
                groups.push(group);
            }
            if (!group.topics.has(kind)) group.topics.set(kind, new Set());
            for (const depth of depthLabels) group.topics.get(kind).add(depth);
        }
    }
    return groups;
}

export function buildReportMaps(make, report) {
    const cards = [];
    const results = report.results;

    function addMap(title, { details = [], note, legend = [], draw } = {}) {
        const section = make('section', '', 'area-report-map-section');
        const frame = make('div', '', 'area-report-map');
        frame.setAttribute('role', 'img');
        frame.setAttribute('aria-label', [title, ...details].join(' · '));
        section.append(make(draw ? 'h4' : 'h3', title));
        for (const detail of details) section.append(make('p', detail, 'area-report-depth'));
        section.append(frame);
        const key = make('ul', '', 'area-report-legend');
        key.setAttribute('aria-label', 'Legenda');
        key.append(legendItem(make, { label: 'Geselecteerd perceel of werkvak', color: boundary, type: 'boundary' }),
            ...legend.map(item => legendItem(make, item)));
        section.append(key);
        if (note) section.append(make('p', note, 'area-report-note'));
        cards.push({ frame, draw });
        return section;
    }

    const overview = addMap('Overzicht geselecteerd gebied');
    const policies = report.maps?.policies ?? [];
    const topic = kind => results.querySelector('[data-report-topic="' + kind + '"]');
    for (const { kind, layers, unavailable } of policies) {
        if (layers.length) continue;
        topic(kind).append(make('p', unavailable
            ? 'Kaartbron niet beschikbaar.' : 'Geen kaartvlakken binnen de selectie.', 'area-report-note'));
    }

    const groups = groupPolicies(policies);
    for (const { topics, regions, incomplete } of groups) {
        const shared = topics.size > 1;
        const kind = shared ? 'ontgraving' : topics.keys().next().value;
        const title = shared ? 'Verwachte ontgravingsklasse en toepassingsklasse' : policyLabels[kind];
        const details = kind === 'functie' ? [] : [...topics].map(([key, depths]) => {
            const labels = [...depths].join(' / ');
            return shared ? (key === 'ontgraving' ? 'Ontgraving' : 'Toepassing') + ' · ' + labels : labels;
        });
        const classes = [...regions.values()];
        const legend = [...new Map(classes.map(item => [JSON.stringify([item.label, item.color]), item])).values()]
            .sort((a, b) => a.label.localeCompare(b.label, 'nl'));
        topic(kind).append(addMap(title, {
            details,
            note: incomplete ? 'Binnen de paarse grens ontbreekt voor een deel de klasse voor de genoemde bodemlaag of bodemlagen.' : undefined,
            legend,
            draw(map) {
                for (const { parts, coverage, color } of classes) L.geoJSON({
                    type: 'MultiPolygon', coordinates: coverage ?? parts.flat(),
                }, {
                    interactive: false,
                    style: { color: '#394642', weight: 1, fillColor: color, fillOpacity: 0.78 },
                }).addTo(map);
            },
        }));
    }

    if (groups.some(group => group.topics.size > 1)) {
        topic('toepassing').append(make('p', 'Kaarten voor zowel toepassing als ontgraving staan onder Ontgraving.', 'area-report-note'));
    }

    function addSignalMap(group, title, found) {
        if (!found?.length) return;
        topic(group).append(addMap(title, {
            legend: found.map(({ source, hits }) => ({
                ...source, label: source.label + ' (' + hits.length + ')',
            })),
            draw(map) {
                // Draw areas first so a filled contour cannot obscure lines or points.
                const order = ['area', 'line', 'point'];
                const layers = [...found].sort((a, b) => order.indexOf(a.source.type) - order.indexOf(b.source.type));
                for (const { source, hits } of layers) {
                    const { color, dashArray, type } = source;
                    L.geoJSON(hits, {
                        interactive: false,
                        style: { color, dashArray, weight: type === 'line' ? 3.5 : 2.5, fillColor: color, fillOpacity: 0.22 },
                        pointToLayer: (_, latlng) => L.circleMarker(latlng, {
                            interactive: false, radius: 5.5, color: '#fff', weight: 1.5, fillColor: color, fillOpacity: 1,
                        }),
                    }).addTo(map);
                }
            },
        }));
    }
    for (const { title, keys } of signalGroups) {
        addSignalMap('signals', title, report.maps?.signals?.filter(({ key, hits }) => keys.includes(key) && hits?.length));
    }
    addSignalMap('attention', 'Aandachtsgebieden in het werkvak', report.maps?.attention?.filter(({ hits }) => hits?.length));
    return { cards, overview };
}

export function renderReportMap(map, card, report, backdrop) {
    if (card.draw) card.draw(map);
    const style = { color: boundary, weight: 2.5, fillColor: boundary, fillOpacity: 0.13 };
    const outline = L.geoJSON(report.geometry, { interactive: false, style: { ...style, fill: !card.draw } }).addTo(map);
    map.fitBounds(outline.getBounds(), { padding: [24, 24], maxZoom: 19, animate: false });
    L.control.scale({ imperial: false }).addTo(map);
    if (report.parcel) map.attributionControl.addAttribution(parcelAttribution);
    return waitForBackdrop(map, backdrop);
}

export async function waitForBackdrop(map, backdrop) {
    let tilesLoaded = false;
    await new Promise(resolve => {
        const timeout = setTimeout(resolve, 4000);
        backdrop.on('tileload', () => { tilesLoaded = true; });
        backdrop.once('load', () => { clearTimeout(timeout); resolve(); });
        backdrop.addTo(map);
    });
    return tilesLoaded;
}

export function buildTransferMaps(make, report, makeBasemap) {
    const setups = [];
    function addMap(title, sites, signals, researchNumbers = []) {
        const card = make('figure', '', 'transfer-report-figure');
        card.append(make('figcaption', title));
        const frame = make('div', '', 'transfer-report-map');
        frame.setAttribute('role', 'img');
        frame.setAttribute('aria-label', title);
        const legend = make('ul', '', 'area-report-legend');
        legend.setAttribute('aria-label', 'Legenda');
        for (const [role, site] of sites) {
            const { label, color } = transferRoles[role];
            legend.append(legendItem(make, {
                label: [label, site.parcelLabel ? 'Perceel ' + site.parcelLabel : 'Ingetekend werkvak', site.surface].join(' · '),
                color, type: 'boundary',
            }));
        }
        for (const { source } of signals) legend.append(legendItem(make, source));
        card.append(frame, legend);
        setups.push({
            frame,
            draw(map) {
                const context = [];
                for (const { source, hits } of signals) {
                    const { color, dashArray } = source;
                    context.push(L.geoJSON(hits, {
                        interactive: false,
                        style: { color, dashArray, weight: 2, fillOpacity: 0.18 },
                        pointToLayer: (_, latlng) => L.circleMarker(latlng, {
                            color: '#fff', weight: 1, fillColor: color, fillOpacity: 1, radius: 5,
                        }),
                    }).addTo(map));
                }
                const outlines = sites.map(([role, { geometry }]) => L.geoJSON(geometry, {
                    interactive: false, style: { color: transferRoles[role].color, weight: 3, fillOpacity: 0.07 },
                }).addTo(map));
                map.fitBounds(L.featureGroup(researchNumbers.length ? [...outlines, ...context] : outlines).getBounds(),
                    { padding: [22, 22], maxZoom: 19, animate: false });
                for (const { number, center } of researchNumbers) {
                    L.tooltip({ permanent: true, direction: 'top', offset: [0, -4], opacity: 1,
                        className: 'transfer-research-number' }).setLatLng(center).setContent(String(number)).addTo(map);
                }
                if (sites.some(([, site]) => site.parcelLabel)) map.attributionControl.addAttribution(parcelAttribution);
                L.control.scale({ imperial: false }).addTo(map);
                return waitForBackdrop(map, makeBasemap('grijs', { crossOrigin: true }));
            },
        });
        return card;
    }

    const sites = Object.entries(report.sites);
    const overview = addMap('Overzicht herkomst- en toepassingslocatie', sites, []);
    for (const [role, site] of sites) {
        const details = report.results.querySelector('[data-role="' + role + '"]');
        const signals = role === 'source' ? site.checks[0].filter(item => item?.hits?.length) : [];
        const map = addMap('Kaart ' + transferRoles[role].label.toLowerCase(), [[role, site]], signals);
        const table = details.querySelector('.transfer-zone-scroll');
        (table ?? details.querySelector('h3')).after(map);
    }
    const studies = report.bro?.studies ?? [];
    const records = [...studies, ...(report.bro?.unread ?? [])];
    const footprints = records.map(study => study.footprint).filter(Boolean);
    const points = [...new Map(studies.flatMap(study => study.mapPoints ?? study.points ?? [])
        .map(({ xy }) => [xy.join(','), xy])).values()];
    const hits = geometries => geometries.map(geometry => ({ type: 'Feature', properties: {}, geometry }));
    const researchLayers = [];
    if (footprints.length) researchLayers.push({ hits: hits(footprints),
        source: { label: 'Onderzoekscontouren (BRO)', type: 'dashed', dashArray: '5 3', color: '#be5100' } });
    if (points.length) researchLayers.push({ hits: hits(points.map(coordinates => ({ type: 'Point', coordinates }))),
        source: { label: 'Meetpunten (BRO)', type: 'point', color: '#154eaa' } });
    const researchNumbers = records.flatMap((item, index) => {
        const [point] = item.mapPoints ?? item.points ?? [];
        const center = item.footprint ? L.geoJSON(item.footprint).getBounds().getCenter()
            : point ? L.latLng(point.xy[1], point.xy[0]) : undefined;
        return center ? [{ number: index + 1, center }] : [];
    });
    const research = researchLayers.length ? addMap('Ligging van de BRO-bodemonderzoeken bij de herkomst',
        [['source', report.sites.source]], researchLayers, researchNumbers) : undefined;
    if (researchNumbers.length) research.append(make('p', 'De kaartnummers verwijzen naar de rapportenlijst.', 'area-report-note'));
    return { overview, research, setups };
}
