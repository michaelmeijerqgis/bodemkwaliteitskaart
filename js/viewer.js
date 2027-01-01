import { FeatureIndex } from './geo.js?v=9';
import { depths, earlierClass, earlierDepthLabel, excavationNotes, policyThemes, regionBounds, themes } from './policy.js?v=23';
import { mapUsesNew, transitionPhases, transitionStatus } from './transition.js?v=27';
import { fieldForDepth, loadPolicyView, zoneForDepth } from './current-policy.js?v=34';
import { applicationOutcome, applicationOutcomes } from './application-filter.js?v=22';
import { applicationGuidance } from './application-guidance.js?v=19';
import { signalSources } from './references.js?v=11';
import { attentionSources, loadAttention } from './attention.js?v=33';
import { installTools } from './location-tools.js?v=36.1';
import { installShare } from './share.js?v=36.1';

const element = id => document.getElementById(id);
function make(tag, value, className) {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    if (className) node.className = className;
    return node;
}

const helpDialog = element('help-dialog');
element('open-help').addEventListener('click', () => helpDialog.showModal());

const map = L.map('map', { preferCanvas: true, maxZoom: 20, minZoom: 6, zoomSnap: 0.25 }).fitBounds(regionBounds);
map.createPane('policy').style.zIndex = 410;
map.createPane('transition').style.zIndex = 415;
map.createPane('signals').style.zIndex = 420;
map.attributionControl.addAttribution('Gemeentegrenzen © Kadaster / PDOK (2026)');
map.attributionControl.setPrefix('<a href="https://leafletjs.com/">Leaflet</a>');
L.control.scale({ imperial: false }).addTo(map);
new L.Control.Measure({
    position: 'topleft',
    primaryLengthUnit: 'meters',
    secondaryLengthUnit: 'kilometers',
    primaryAreaUnit: 'sqmeters',
    secondaryAreaUnit: 'hectares',
}).addTo(map);
element('reset-view').addEventListener('click', event => {
    event.currentTarget.closest('details').open = false;
    map.fitBounds(regionBounds);
});
new ResizeObserver(() => map.invalidateSize({ pan: false })).observe(element('map'));

function expandResult(panel, open = true) {
    const button = panel.querySelector('.result-toggle');
    element(button.getAttribute('aria-controls')).hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? 'Inklappen' : 'Uitklappen';
}

for (const button of document.querySelectorAll('.result-toggle')) {
    button.addEventListener('click', () => {
        const panel = button.closest('.map-tools, .location');
        expandResult(panel, button.getAttribute('aria-expanded') !== 'true');
        if (panel.parentElement.classList.contains('transfer-open')) map.invalidateSize({ animate: false });
    });
}

const basemapSelect = element('background');
const photoLayers = { actueel: 'Actueel_orthoHR', '2020': '2020_ortho25', '2016': '2016_ortho25' };
let basemap;

function makeBasemap(key = basemapSelect.value, options = {}) {
    const photo = photoLayers[key];
    const url = photo
        ? `https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/${photo}/EPSG:3857/{z}/{x}/{y}.jpeg`
        : `https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/${key}/EPSG:3857/{z}/{x}/{y}.png`;
    return L.tileLayer(url, {
        ...options,
        maxNativeZoom: 19,
        maxZoom: 20,
        attribution: photo ? 'Luchtfoto © Beeldmateriaal / PDOK' : 'Topografie © Kadaster / PDOK',
    });
}

function changeBasemap() {
    const status = element('background-status');
    status.textContent = '';
    basemap?.remove();
    basemap = makeBasemap();
    let tileLoaded = false;
    basemap.on('loading', () => { tileLoaded = false; });
    basemap.on('tileload', () => { tileLoaded = true; status.textContent = ''; });
    basemap.on('load', () => {
        if (!tileLoaded) status.textContent = 'Geen kaarttegels beschikbaar voor dit kaartbeeld.';
    });
    basemap.addTo(map);
}
basemapSelect.addEventListener('change', changeBasemap);
changeBasemap();

const parcelToggle = element('parcel-overlay');
const parcelStatus = element('parcel-overlay-status');
const parcelMinZoom = 17;
const parcelPane = map.createPane('parcels');
parcelPane.style.zIndex = 425;
parcelPane.style.pointerEvents = 'none';
const parcelOverlay = L.tileLayer.wms('https://service.pdok.nl/kadaster/brk-kadastrale-kaart/wms/v5_0', {
    layers: 'KadastraleGrens,Label',
    format: 'image/png',
    transparent: true,
    version: '1.3.0',
    pane: 'parcels',
    minZoom: parcelMinZoom,
    maxZoom: 20,
    attribution: 'Kadastrale kaart © Kadaster / PDOK',
});
let parcelTileLoaded = false;
let pickingParcel = false;
parcelOverlay.on('loading', () => { parcelTileLoaded = false; });
parcelOverlay.on('tileload', () => {
    parcelTileLoaded = true;
    if (map.hasLayer(parcelOverlay)) parcelStatus.textContent = '';
});
parcelOverlay.on('load', () => {
    if (map.hasLayer(parcelOverlay) && !parcelTileLoaded) {
        parcelStatus.textContent = 'De perceelgrenzen konden niet worden geladen.';
    }
});

function updateParcelOverlay() {
    const visible = parcelToggle.checked || pickingParcel;
    if (!visible || map.getZoom() < parcelMinZoom) {
        parcelOverlay.remove();
        parcelStatus.textContent = visible ? 'Zoom verder in om de perceelgrenzen te zien.' : '';
        return;
    }
    parcelStatus.textContent = '';
    if (!map.hasLayer(parcelOverlay)) parcelOverlay.addTo(map);
}

function setParcelPicking(active) {
    pickingParcel = active;
    if (active && map.getZoom() < parcelMinZoom) map.setZoom(parcelMinZoom, { animate: false });
    updateParcelOverlay();
}

parcelToggle.addEventListener('change', updateParcelOverlay);
map.on('zoomend', updateParcelOverlay);

const dataCache = new Map();
async function fetchLayer(files, signal) {
    const features = [];
    for (const file of files) {
        const response = await fetch(`data/${file}`, { signal });
        if (!response.ok) throw new Error(`HTTP ${response.status} voor ${file}`);
        const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
        const collection = await new Response(stream).json();
        for (const feature of collection.features) {
            const { properties } = feature;
            for (const field of ['BFK', 'bfk']) {
                const value = properties?.[field];
                if (typeof value === 'string' && /^overige?$/i.test(value.trim())) {
                    properties[field] = 'Landbouw/natuur';
                }
            }
            features.push(feature);
        }
    }
    signal?.throwIfAborted();
    return { features, index: new FeatureIndex(features) };
}

function loadData(key, files, signal) {
    if (signal) return fetchLayer(files, signal);
    if (!dataCache.has(key)) {
        const request = fetchLayer(files).catch(error => {
            dataCache.delete(key);
            throw error;
        });
        dataCache.set(key, request);
    }
    return dataCache.get(key);
}

const layerSelect = element('layer');
const depthSelect = element('depth');
const applicationClassSelect = element('application-class');
const opacity = element('opacity');
const layerStatus = element('layer-status');
const legend = element('legend');
const retry = element('retry');
let activePolicy;
let currentPolicyRequest;
let tools;
let policyData;
let signalControls = [];
let activeLocation;
const olderLayerLinks = {
    'toepassing-oud': 'toepassing', 'toepassing-maatwerk': 'toepassing',
    'ontgraving-oud': 'ontgraving', 'functie-nieuw': 'functie',
};
const selectedPoint = L.circleMarker([0, 0], {
    radius: 6, color: '#173d36', weight: 3, fillColor: '#ffffff', fillOpacity: 1, interactive: false,
});

function chosenApplicationClass() {
    return layerSelect.value === 'toepassing' ? applicationClassSelect.value : '';
}

function describeApplicationFilter() {
    element('application-filter-control').hidden = layerSelect.value !== 'toepassing';
    element('application-filter-note').hidden = !chosenApplicationClass();
}

function styleTheme({ properties }, theme, depth) {
    const groundClass = chosenApplicationClass();
    const fillOpacity = (100 - Number(opacity.value)) / 100;
    if (groundClass) {
        const outcome = applicationOutcomes[applicationOutcome(properties, theme, depth, groundClass)];
        return {
            color: '#34433f', weight: 0.85, opacity: 0.55,
            fillColor: outcome.color, fillOpacity, dashArray: outcome.dashArray ?? null,
        };
    }
    const rawValue = properties[fieldForDepth(theme, depth)];
    const value = theme.earlier ? earlierClass(rawValue) : rawValue;
    return {
        color: '#34433f',
        weight: 0.85,
        opacity: 0.55,
        fillColor: theme.colors[value] ?? '#ffffff',
        fillOpacity,
        dashArray: null,
    };
}

function swatch(color, type) {
    const icon = make('span', '', `swatch ${type ?? ''}`);
    icon.style.backgroundColor = color;
    icon.setAttribute('aria-hidden', 'true');
    return icon;
}

function renderLegend() {
    const colors = {};
    for (const key of policyData?.themeKeys ?? []) {
        const theme = themes[key];
        if (fieldForDepth(theme, depthSelect.value)) Object.assign(colors, theme.colors);
    }
    const outcomes = chosenApplicationClass() && Object.keys(colors).length
        ? Object.values(applicationOutcomes)
        : Object.entries(colors).map(([label, color]) => ({ label, color }));
    legend.replaceChildren(...outcomes.map(({ label, color, dashArray }) => {
        const li = make('li');
        const icon = swatch(color);
        if (dashArray) icon.style.borderStyle = 'dashed';
        li.append(icon, make('span', label));
        return li;
    }));
}

const transitionToggle = element('transition-overlay');
const overlayStatus = element('transition-status');
const overlayLegend = element('transition-legend');
let transitionLayer;
let overlayRequest = 0;

element('transition-legend-items').replaceChildren(...transitionPhases.map(({ state, label, color, dashArray }) => {
    const row = make('li');
    const sample = swatch('transparent', 'transition');
    sample.style.borderColor = color;
    if (dashArray) sample.style.borderStyle = 'dashed';
    sample.style.backgroundColor = color + (state === 'earlier' ? '1a' : '44');
    row.append(sample, make('span', label));
    return row;
}));

transitionToggle.addEventListener('change', async () => {
    const request = ++overlayRequest;
    overlayStatus.textContent = '';
    transitionLayer?.remove();
    transitionLayer = undefined;
    overlayLegend.hidden = true;
    if (!transitionToggle.checked) return;
    overlayStatus.textContent = 'Overgangslaag laden…';
    try {
        const data = await loadData('gemeenten', kaartbestanden.gemeenten);
        if (request !== overlayRequest) return;
        const features = [...data.features].sort((a, b) =>
            transitionPhases.indexOf(transitionStatus(a.properties.code)) -
            transitionPhases.indexOf(transitionStatus(b.properties.code)));
        const style = ({ properties }) => {
            const status = transitionStatus(properties.code);
            const { color, dashArray } = status;
            const earlier = status.state === 'earlier';
            return {
                color, fillColor: color, weight: earlier ? 2.5 : 4.5,
                dashArray,
                opacity: 1, fillOpacity: earlier ? 0.10 : 0.27,
            };
        };
        const options = { pane: 'transition', interactive: false };
        // Draw all white casings first so a shared boundary cannot cover a colored outline.
        const casing = L.geoJSON(features, {
            ...options,
            style: feature => ({ color: '#ffffff', opacity: 0.95, fill: false, weight: style(feature).weight + 3 }),
        });
        const outlines = L.geoJSON(features, { ...options, style });
        transitionLayer = L.layerGroup([casing, outlines]).addTo(map);
        overlayLegend.hidden = false;
        overlayStatus.textContent = '';
    } catch (error) {
        if (request !== overlayRequest) return;
        console.error(error);
        transitionToggle.checked = false;
        overlayStatus.textContent = 'Overgangslaag kon niet laden. Vink de laag opnieuw aan.';
    }
});

function viewport(target = map) {
    const box = target.getBounds().pad(0.12);
    return [box.getWest(), box.getSouth(), box.getEast(), box.getNorth()];
}

function renderPolicy() {
    if (!activePolicy || !policyData) return;
    const requestedDepth = depthSelect.value;
    const zoom = map.getZoom();
    activePolicy.clearLayers();
    activePolicy.addData(policyData.index.visible(viewport()).filter(({ properties }) => {
        const theme = themes[properties.policyTheme];
        return fieldForDepth(theme, requestedDepth) && zoom >= (theme.minZoom ?? 0);
    }));
    layerStatus.textContent = 'Klik op de kaart voor locatie-informatie.';
}

function describeDepth() {
    const depth = depthSelect.value;
    const note = element('depth-note');
    note.textContent = layerSelect.value === 'functie'
        ? 'De bodemfunctieklasse geldt voor alle dieptes. De keuze geldt voor het locatieoverzicht.'
        : depth === 'TL'
        ? 'De eerdere kaartgegevens in deze viewer hebben geen afzonderlijke tussenlaag.'
        : depth === 'OG' ? 'Het dieptebereik van de ondergrond hangt af van de bronkaart op de locatie.' : '';
    element('policy-choice-note').textContent = layerSelect.value === 'toepassing'
        ? 'Toont de kaart 2015–2026 totdat het nieuwe beleid in het omgevingsplan in werking is.'
        : '';
}

async function changePolicy() {
    const kind = layerSelect.value;
    const request = Symbol();
    currentPolicyRequest = request;
    activePolicy?.remove();
    activePolicy = undefined;
    policyData = undefined;
    retry.hidden = true;
    describeDepth();
    describeApplicationFilter();
    renderLegend();
    renderLocation();
    if (location.protocol === 'file:' || typeof DecompressionStream !== 'function') {
        layerStatus.textContent = 'Gebruik een actuele browser en open de viewer via GitHub Pages of een lokale HTTP-server.';
        return;
    }
    layerStatus.textContent = 'Beleidskaart laden…';
    try {
        const data = await loadPolicyView(kind, areaData);
        if (currentPolicyRequest !== request) return;
        policyData = data;
        activePolicy = L.geoJSON(null, {
            pane: 'policy', interactive: false,
            style: feature => styleTheme(feature, themes[feature.properties.policyTheme], depthSelect.value),
        }).addTo(map);
        describeDepth();
        renderPolicy();
        renderLegend();
        renderLocation();
    } catch (error) {
        if (currentPolicyRequest !== request) return;
        console.error(error);
        activePolicy?.remove();
        activePolicy = undefined;
        policyData = undefined;
        layerStatus.textContent = 'De beleidskaart kon niet laden.';
        retry.hidden = false;
        renderLocation();
    }
}

layerSelect.addEventListener('change', changePolicy);
retry.addEventListener('click', changePolicy);
depthSelect.addEventListener('change', () => {
    describeDepth();
    renderPolicy();
    renderLegend();
    renderLocation();
});
applicationClassSelect.addEventListener('change', () => {
    describeApplicationFilter();
    activePolicy?.setStyle(feature => styleTheme(feature, themes[feature.properties.policyTheme], depthSelect.value));
    renderLegend();
    renderLocation();
});
opacity.addEventListener('input', () => {
    element('opacity-value').value = `${opacity.value}%`;
    activePolicy?.setStyle(feature => styleTheme(feature, themes[feature.properties.policyTheme], depthSelect.value));
});
map.on('moveend', () => {
    renderPolicy();
    for (const state of signalControls) renderSignal(state);
});

function signalStyle(source) {
    return {
        color: source.color,
        weight: source.type === 'area' ? 2 : 2.5,
        fillColor: source.color,
        fillOpacity: 0.18,
        dashArray: source.dashArray ?? null,
    };
}

async function renderAttentionOverlay(state) {
    const request = Symbol();
    state.request = request;
    if (map.getZoom() < 12) {
        state.drawn.clearLayers();
        state.message.textContent = 'Zoom in voor deze kaartlaag.';
        return;
    }
    const bounds = viewport();
    state.message.textContent = 'Kaartlaag laden…';
    try {
        const data = await loadAttention(state.source, bounds);
        if (state.request !== request) return;
        state.drawn.clearLayers();
        state.drawn.addData(data.index.visible(bounds));
        state.message.textContent = '';
    } catch (error) {
        if (state.request !== request) return;
        state.drawn.clearLayers();
        state.message.textContent = 'Bronlaag niet beschikbaar. Vink de laag opnieuw aan om te proberen.';
        console.error(error);
    }
}

function renderSignal(state) {
    if (!state.drawn) return;
    if (state.source.attention) {
        renderAttentionOverlay(state);
        return;
    }
    state.drawn.clearLayers();
    if (map.getZoom() < 12) {
        state.message.textContent = 'Zoom in voor deze kaartlaag.';
        return;
    }
    state.message.textContent = '';
    state.drawn.addData(state.data.index.visible(viewport()));
}

async function changeSignal(state) {
    updateLayerCount();
    const request = Symbol();
    state.request = request;
    state.drawn?.remove();
    state.drawn = undefined;
    state.data = undefined;
    state.message.textContent = '';
    renderLocation();
    if (!state.checkbox.checked) return;
    state.message.textContent = 'Kaartlaag laden…';
    try {
        const data = state.source.attention ? undefined : await loadData(state.key, [state.source.file]);
        if (request !== state.request) return;
        state.data = data;
        state.drawn = L.geoJSON(null, {
            pane: 'signals',
            interactive: false,
            style: () => signalStyle(state.source),
            pointToLayer: (_, latlng) => L.circleMarker(latlng, {
                pane: 'signals', interactive: false, color: '#ffffff',
                weight: 1.5, fillColor: state.source.color, fillOpacity: 1, radius: 4.5,
            }),
        }).addTo(map);
        renderSignal(state);
    } catch (error) {
        if (request !== state.request) return;
        console.error(error);
        state.message.textContent = 'Laden mislukt. Vink de laag uit en weer aan om opnieuw te proberen.';
    }
    renderLocation();
}

function createSignals() {
    signalControls = Object.entries({ ...signalSources, ...attentionSources }).map(([key, source]) => {
        const container = element(source.attention ? 'attention-options' : 'signal-options');
        const checkbox = make('input');
        checkbox.type = 'checkbox';
        checkbox.setAttribute('aria-describedby', `status-${key}`);
        const message = make('p', '', 'status');
        message.id = `status-${key}`;
        message.setAttribute('role', 'status');
        const state = { key, source, checkbox, message };
        const label = make('label', '', 'signal-choice');
        const symbol = swatch(source.color, source.type);
        if (source.type === 'area') {
            symbol.style.borderColor = source.color;
            symbol.style.borderStyle = source.dashArray ? 'dashed' : 'solid';
            symbol.style.backgroundColor = source.color + '2e';
        }
        label.append(checkbox, symbol, make('span', source.label));
        container.append(label, message);
        checkbox.addEventListener('change', () => changeSignal(state));
        return state;
    });
    element('signal-controls').hidden = signalControls.length === 0;
}

function updateLayerCount() {
    const count = document.querySelectorAll('.map-layer-settings input[type="checkbox"]:checked').length;
    const label = element('active-layers');
    label.textContent = count + ' actief';
    label.hidden = count === 0;
}

element('viewer').addEventListener('change', event => {
    if (event.target.matches('.map-layer-settings input[type="checkbox"]')) updateLayerCount();
});

function addField(list, label, value) {
    if (value == null || value === '') return;
    list.append(make('dt', label), make('dd', value));
}

const origin = element('origin');
const municipalityInfo = element('municipality-info');
const transitionValues = element('transition-values');
function areaData(source, signal) {
    return loadData(source, kaartbestanden[source], signal);
}

function pointOf({ latlng }) {
    return [latlng.lng, latlng.lat];
}

function pointPolicy(state, kind) {
    const useNew = mapUsesNew(state.status.state, kind);
    const pair = policyThemes[kind];
    const theme = themes[useNew ? pair.newer : pair.earlier];
    if (!useNew) return {
        theme, hits: state.earlier, error: state.earlierError, source: 'Beleidskaart 2015–2026',
    };

    let result;
    if (kind === 'toepassing') {
        result = { hits: state.application, error: state.applicationError,
            source: state.applicationSource === 'toepassing-maatwerk'
                ? 'Nieuw beleid (2026) · maatwerk' : 'Nieuw beleid (2026) · landelijk uitgangspunt' };
    } else if (kind === 'ontgraving') {
        result = { hits: state.excavation, error: state.excavationError, source: 'Nieuw beleid (2026)' };
    } else {
        result = { hits: state.functionAreas, error: state.functionAreasError, source: 'Nieuw beleid (2026)' };
    }
    return { theme, ...result };
}

function locationPolicy(state) {
    const table = make('table', '', 'policy-table location-policy');
    table.setAttribute('aria-label', 'Beleid op deze locatie');
    const header = table.createTHead().insertRow();
    for (const label of ['Onderdeel', 'Kaartwaarde', 'Diepte en bron']) {
        const cell = make('th', label);
        cell.scope = 'col';
        header.append(cell);
    }
    const body = table.createTBody();
    for (const [kind, label] of [['toepassing', 'Toepassingseis'], ['ontgraving', 'Ontgravingsklasse'], ['functie', 'Bodemfunctieklasse']]) {
        const { theme, hits, error, source } = pointPolicy(state, kind);
        const depth = depthSelect.value;
        const field = fieldForDepth(theme, depth);
        const row = body.insertRow();
        const title = make('th', label);
        title.scope = 'row';
        row.append(title);
        const values = [...new Set(hits?.map(({ properties }) => properties[field]).filter(Boolean))];
        row.insertCell().textContent = !field ? 'Geen afzonderlijke laag'
            : error ? 'Bron niet geladen'
            : !hits ? 'Laden…'
            : values.join(' / ') || (hits.length ? 'Onbekend' : 'Geen kaartvlak');
        const layers = theme.field ? ['Alle dieptes'] : theme.earlier
            ? [...new Set((hits?.length ? hits : [{}]).map(hit => earlierDepthLabel(depth, hit.properties)).filter(Boolean))]
            : [depths[depth]];
        const info = row.insertCell();
        if (layers.length) info.append(make('strong', layers.join(' / ')));
        info.append(make('span', source, 'location-policy-source'));
    }
    return table;
}

async function loadPointPolicy(state, key, source) {
    const request = Symbol();
    state[key + 'Request'] = request;
    state[key] = undefined;
    state[key + 'Error'] = false;
    const current = () => activeLocation === state && state[key + 'Request'] === request;
    try {
        const data = await areaData(source);
        if (!current()) return;
        state[key] = data.index.at(pointOf(state));
    } catch (error) {
        if (!current()) return;
        console.error(error);
        state[key + 'Error'] = true;
    }
    if (current()) renderLocation();
}

function updateApplication(state) {
    if (state.status?.state !== 'plan') return;
    state.applicationSource = origin.value === 'inside' ? 'toepassing-maatwerk' : 'toepassing-generiek';
    loadPointPolicy(state, 'application', state.applicationSource);
    renderLocation();
}

async function locatePolicy(state) {
    try {
        const municipalities = await areaData('gemeenten');
        if (activeLocation !== state) return;
        const matches = municipalities.index.at(pointOf(state));
        if (matches.length === 1) {
            state.municipality = matches[0].properties;
            state.status = transitionStatus(state.municipality.code);
        } else {
            state.boundaryState = matches.length ? 'ambiguous' : 'outside';
        }
    } catch (error) {
        if (activeLocation !== state) return;
        console.error(error);
        state.boundaryState = 'error';
    }
    renderLocation();
    if (!state.municipality) return;

    if (mapUsesNew(state.status.state, 'ontgraving')) loadPointPolicy(state, 'excavation', 'zones');
    if (state.status.state === 'plan') {
        loadPointPolicy(state, 'functionAreas', 'functie-nieuw');
        updateApplication(state);
    } else {
        loadPointPolicy(state, 'earlier', 'functie');
    }
}

origin.addEventListener('change', () => {
    if (activeLocation) updateApplication(activeLocation);
});

function renderSelectedLayer({ theme, hits }, groundClass) {
    if (!hits?.length) return undefined;
    const section = make('details', '', 'result-details');
    const kind = layerSelect.value;
    const heading = 'Geselecteerde kaartlaag · ' + layerSelect.selectedOptions[0].label;
    section.append(make('summary', heading));
    if (hits.length > 1) section.append(make('p', 'Op dit punt overlappen meerdere kaartvlakken.', 'warning'));
    const depth = depthSelect.value;
    for (const { properties } of hits) {
        const list = make('dl', '', 'selected-layer-fields');
        addField(list, 'Bodemzone', zoneForDepth(properties, depth));
        if (kind === 'toepassing' && theme.earlier) addField(list, 'Toepassing volgens oude kaart', properties['BKK_T' + depth]);
        if (kind === 'toepassing') addField(list, 'Ontvangende bodemkwaliteit', properties['Ontvang' + depth]);
        if (list.childElementCount) section.append(list);
        if (kind === 'toepassing' && !groundClass && fieldForDepth(theme, depth)) {
            appendApplicationGuidance(section, properties, theme, depth);
        }
        if (kind === 'ontgraving' && theme.source === 'zones') {
            const note = excavationNotes[properties.ZONE_BG?.split('.')[0]];
            if (note) section.append(make('p', note, 'warning'));
        }
    }
    return section.childElementCount > 1 ? section : undefined;
}

function selectedApplicationLoadMessage(state) {
    return (state.applicationError || state.earlierError) ? 'Toepassingseis kon niet worden geladen.'
        : 'Toepassingseis voor de gekozen herkomst laden…';
}

function appendApplicationGuidance(body, properties, theme, depth, groundClass) {
    const guidance = applicationGuidance(properties, theme, depth, origin.value);
    const qualities = groundClass ? [groundClass] : ['Wonen', 'Industrie'];
    const outcomes = qualities.map(quality => applicationOutcome(properties, theme, depth, quality));
    // When both classes require cleaner soil, the selected layer already gives the Landbouw/natuur requirement.
    const showOutcomes = groundClass || !outcomes.every(outcome => outcome === 'stricter');
    for (const [index, outcome] of outcomes.entries()) {
        const prefix = groundClass ? '' : qualities[index] + ' · ';
        if (showOutcomes) body.append(make('p', prefix + applicationOutcomes[outcome].label, 'selected-layer-name'));
        if (groundClass && outcome === 'stricter') {
            const reference = guidance.source.label.startsWith('Nota bodembeheer')
                ? 'de ' + guidance.source.label.replace('Nota bodembeheer', 'nota bodembeheer') : 'de geldende nota bodembeheer';
            const basis = theme.earlier ? 'de toepassingseis in ' + reference : 'de getoonde toepassingseis';
            body.append(make('p', 'Grond van klasse ' + groundClass + ' mag hier niet worden toegepast volgens ' + basis + '.', 'warning'));
        }
    }

    if (guidance.description) body.append(make('p', guidance.description));
    else if (outcomes.includes('conditions')) body.append(make('p', 'Controleer in de nota welke voorwaarde voor dit kaartvlak geldt, bijvoorbeeld over herkomst, gebruik of onderzoek.'));
    else if (outcomes.every(outcome => outcome === 'unknown')) body.append(make('p', 'Bepaal de toepassingseis voor de locatie aan de hand van de toepasselijke regels en bodemgegevens.'));

    const link = make('a', guidance.source.label);
    link.href = guidance.source.url;
    link.target = '_blank';
    link.rel = 'noopener';
    const source = make('p');
    source.append(link);
    body.append(source);
    if (outcomes.includes('match') || outcomes.includes('conditions')) {
        body.append(make('p', 'Controleer herkomst, gebruik en aanvullende eisen zoals PFAS. Toon de kwaliteit van de partij aan met een passend bewijsmiddel.', 'help'));
    }
}

function renderApplicationMatch(container, { theme, matches }, state, groundClass) {
    const section = make('section', '', 'selected-layer');
    section.append(make('h3', 'Grond van klasse ' + groundClass, 'selected-layer-heading'));
    const body = make('div', '', 'selected-layer-body');
    section.append(body);
    container.append(section);
    if (!matches) {
        body.append(make('p', selectedApplicationLoadMessage(state)));
        return;
    }

    const depth = depthSelect.value;
    const field = fieldForDepth(theme, depth);
    if (!field || !matches.length) {
        body.append(make('p', 'Geen toepassingseis op de kaart voor deze locatie en bodemlaag.'));
        return;
    }

    if (matches.length > 1) body.append(make('p', 'Op dit punt overlappen meerdere kaartvlakken. Controleer welk vlak bij de bestemming hoort.'));
    for (const { properties } of matches) {
        const label = theme.earlier ? earlierDepthLabel(depth, properties) : depths[depth];
        if (matches.length > 1) body.append(make('h4', zoneForDepth(properties, depth) || 'Kaartvlak'));
        body.append(make('p', 'Bodemlaag · ' + label));
        body.append(make('p', 'Toepassingseis volgens kaart · ' + (properties[field] || 'Onbekend')));
        appendApplicationGuidance(body, properties, theme, depth, groundClass);
    }
}

function renderLocation() {
    const panel = element('location-content');
    const applications = element('application-details');
    const state = activeLocation;
    element('location-panel').hidden = !state;
    element('location-context').hidden = !state?.municipality;
    element('origin-control').hidden = state?.status?.state !== 'plan';
    element('close-location').hidden = !state;
    element('location-panel').querySelector('.result-toggle').hidden = !state;
    applications.replaceChildren();
    transitionValues.replaceChildren();
    municipalityInfo.replaceChildren();
    const detailsWereOpen = panel.querySelector('details')?.open;
    panel.replaceChildren();
    if (!state) return;

    const { latlng, name } = state;
    element('location-label').textContent = name ?? latlng.lat.toFixed(5) + ', ' + latlng.lng.toFixed(5);
    if (!state.municipality) {
        const labels = {
            loading: 'Gemeente bepalen…',
            error: 'Gemeentegrenzen konden niet worden geladen.',
            outside: 'Geen gemeente gevonden binnen het kaartgebied.',
            ambiguous: 'Dit punt ligt op meerdere gemeentevlakken. Kies een punt binnen één gemeente.',
        };
        municipalityInfo.append(make('p', labels[state.boundaryState]));
        return;
    }
    municipalityInfo.append(make('strong', state.municipality.naam));
    const selected = pointPolicy(state, layerSelect.value);
    const groundClass = chosenApplicationClass();
    if (groundClass) {
        renderApplicationMatch(applications, { theme: selected.theme, matches: selected.hits }, state, groundClass);
    }
    transitionValues.append(locationPolicy(state));
    const details = renderSelectedLayer(selected, groundClass);
    if (details) {
        details.open = detailsWereOpen ?? (!groundClass && layerSelect.value === 'toepassing' &&
            selected.hits?.some(({ properties }) =>
                ['Wonen', 'Industrie'].some(quality => applicationOutcome(properties, selected.theme, depthSelect.value, quality) === 'conditions')));
        panel.append(details);
    }
}

function showLocation(latlng, name) {
    expandResult(element('location-panel'));
    element('location-content').replaceChildren();
    element('location-body').scrollTop = 0;
    activeLocation = { latlng, name, boundaryState: 'loading' };
    tools?.pointSignals(latlng);
    locatePolicy(activeLocation);
    selectedPoint.setLatLng(latlng).addTo(map);
    renderLocation();
}
map.on('click', ({ latlng }) => tools.selectPoint(latlng));
function clearLocation() {
    activeLocation = undefined;
    tools?.pointSignals();
    selectedPoint.remove();
    renderLocation();
}
element('close-location').addEventListener('click', clearLocation);

const searchForm = element('address-search');
const address = element('address');
const searchStatus = element('search-status');
const results = element('search-results');
const searchButton = searchForm.querySelector('button');
searchForm.addEventListener('submit', async event => {
    event.preventDefault();
    const query = address.value.trim();
    if (!query || searchButton.disabled) return;
    results.replaceChildren();
    searchButton.disabled = true;
    searchStatus.textContent = 'Zoeken…';
    const url = new URL('https://api.pdok.nl/bzk/locatieserver/search/v3_1/free');
    url.search = new URLSearchParams({
        q: query,
        fq: 'type:(adres straat woonplaats perceel postcode)',
        fl: 'weergavenaam,centroide_ll,type',
        rows: '6',
    });
    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        for (const hit of data.response.docs) {
            const point = /^POINT\(\s*([\d.-]+)\s+([\d.-]+)\s*\)$/.exec(hit.centroide_ll);
            if (!point) continue;
            const option = make('li');
            const button = make('button', hit.weergavenaam);
            button.type = 'button';
            button.addEventListener('click', () => {
                const latlng = L.latLng(Number(point[2]), Number(point[1]));
                map.setView(latlng, hit.type === 'woonplaats' ? 14 : 17);
                tools.selectPoint(latlng, hit.weergavenaam, hit.type);
                address.value = hit.weergavenaam;
                results.replaceChildren();
                searchStatus.textContent = 'Zoekresultaat geselecteerd.';
                address.focus();
            });
            option.append(button);
            results.append(option);
        }
        searchStatus.textContent = results.childElementCount ? 'Kies een resultaat.' : 'Geen locaties gevonden.';
    } catch (error) {
        console.error(error);
        searchStatus.textContent = 'De PDOK Locatieserver is tijdelijk niet bereikbaar.';
    } finally {
        searchButton.disabled = false;
    }
});

createSignals();
const context = { element, make, map, showLocation, clearLocation, loadData, areaData, setParcelPicking, expandResult };
tools = installTools(context);
const sharing = installShare({
    ...context, makeBasemap, tools, signals: signalControls,
    settings: () => ({
        layer: layerSelect.value, depth: depthSelect.value, background: basemapSelect.value,
        opacity: Number(opacity.value), transition: transitionToggle.checked, parcels: parcelToggle.checked,
        origin: origin.value, applicationClass: chosenApplicationClass(), active: activeLocation,
    }),
    setOptions: state => {
        const kind = Object.hasOwn(olderLayerLinks, state.layer) ? olderLayerLinks[state.layer] : state.layer;
        if (Object.hasOwn(policyThemes, kind)) layerSelect.value = kind;
        if (state.applicationClass === 'Wonen' || state.applicationClass === 'Industrie') {
            applicationClassSelect.value = state.applicationClass;
        }
        if ([...basemapSelect.options].some(option => option.value === state.background)) {
            basemapSelect.value = state.background;
            changeBasemap();
        }
        if (Number.isFinite(state.opacity)) {
            opacity.value = Math.max(0, Math.min(90, state.opacity));
            element('opacity-value').value = opacity.value + '%';
        }
        if ([...origin.options].some(option => option.value === state.origin)) origin.value = state.origin;
        parcelToggle.checked = state.parcels === true;
        updateParcelOverlay();
        transitionToggle.checked = state.transition === true;
        if (transitionToggle.checked) transitionToggle.dispatchEvent(new Event('change'));
        updateLayerCount();
        if ([...depthSelect.options].some(option => option.value === state.depth)) depthSelect.value = state.depth;
    },
});
sharing.restore();
changePolicy();
