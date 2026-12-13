import { earlierClass } from './policy.js?v=13';

const boundary = '#722580';
const policyLabels = {
    ontgraving: 'Verwachte ontgravingsklasse',
    toepassing: 'Toepassingsklasse',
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

export function buildReportMaps(make, report) {
    const sections = [];
    const cards = [];

    function addMap(title, { details, note, legend = [], draw } = {}) {
        const section = make('section', '', 'area-report-map-section');
        const frame = make('div', '', 'area-report-map');
        frame.setAttribute('role', 'img');
        frame.setAttribute('aria-label', details ? title + ' · ' + details : title);
        section.append(make('h3', title));
        if (details) section.append(make('p', details, 'area-report-depth'));
        section.append(frame);
        const key = make('ul', '', 'area-report-legend');
        key.setAttribute('aria-label', 'Legenda');
        key.append(legendItem(make, { label: 'Geselecteerd perceel of werkvak', color: boundary, type: 'boundary' }),
            ...legend.map(item => legendItem(make, item)));
        section.append(key);
        if (note) section.append(make('p', note, 'area-report-note'));
        sections.push(section);
        cards.push({ frame, section, draw });
    }

    addMap('Overzicht geselecteerd gebied');
    const policySources = report.maps?.policies ?? [];
    for (const [kind, title] of Object.entries(policyLabels)) {
        const policy = policySources.find(source => source.kind === kind);
        if (!policy) continue;
        if (!policy.layers.length) {
            sections.push(make('p', title + (policy.unavailable
                ? ' · kaartbron niet beschikbaar.' : ' · geen kaartvlakken binnen de selectie.'), 'area-report-note'));
        }
        for (const { depthLabels, values, incomplete } of policy.layers) {
            const features = new Map();
            for (const { feature, labels, theme } of values) {
                const label = theme.earlier ? earlierClass(labels[2]) : labels[2];
                const color = theme.colors[label] ?? '#fff';
                const key = JSON.stringify([label, color]);
                if (!features.has(key)) features.set(key, { label, color, type: 'area', shapes: [] });
                features.get(key).shapes.push(feature);
            }
            const classes = [...features.values()].sort((a, b) => a.label.localeCompare(b.label, 'nl'));
            addMap(title, {
                details: kind === 'functie' ? undefined : depthLabels.join(' / '),
                note: incomplete ? 'Binnen de paarse grens ontbreekt voor een deel de klasse voor deze bodemlaag.' : undefined,
                legend: classes,
                draw(map) {
                    for (const { shapes, color } of classes) L.geoJSON(shapes, {
                        interactive: false,
                        style: { color: '#394642', weight: 1, fillColor: color, fillOpacity: 0.78 },
                    }).addTo(map);
                },
            });
        }
    }

    const signals = report.maps?.signals;
    for (const { title, keys } of signalGroups) {
        const found = signals?.filter(({ key, hits }) => keys.includes(key) && hits?.length);
        if (!found?.length) continue;
        addMap(title, {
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
        });
    }
    return { sections, cards };
}

export async function renderReportMap(map, card, report, backdrop) {
    if (card.draw) card.draw(map);
    const style = { color: boundary, weight: 2.5, fillColor: boundary, fillOpacity: 0.13 };
    const outline = L.geoJSON(report.geometry, { interactive: false, style: { ...style, fill: !card.draw } }).addTo(map);
    map.fitBounds(outline.getBounds(), { padding: [24, 24], maxZoom: 19, animate: false });
    L.control.scale({ imperial: false }).addTo(map);
    if (report.parcel) map.attributionControl.addAttribution('Perceelgrenzen © Kadaster / PDOK (CC BY 4.0)');
    let tilesLoaded = false;
    await new Promise(resolve => {
        const timeout = setTimeout(resolve, 4000);
        backdrop.on('tileload', () => { tilesLoaded = true; });
        backdrop.once('load', () => { clearTimeout(timeout); resolve(); });
        backdrop.addTo(map);
    });
    return tilesLoaded;
}
