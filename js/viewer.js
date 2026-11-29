import { FeatureIndex } from './geo.js?v=9';
import { depths, earlierClass, earlierDepths, excavationNotes, regionBounds, themes } from './policy.js?v=5';
import { policyInForce, transitionColors, transitionStatus } from './transition.js?v=9';
import { signalSources } from './references.js?v=7';
import { installTools } from './location-tools.js?v=9';
import { installComparison } from './compare.js?v=9';
import { installShare } from './share.js?v=9';

const element = id => document.getElementById(id);
function make(tag, value, className) {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    if (className) node.className = className;
    return node;
}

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
element('reset-view').addEventListener('click', () => map.fitBounds(regionBounds));

const basemapSelect = element('background');
const photoLayers = { actueel: 'Actueel_orthoHR', '2020': '2020_ortho25', '2016': '2016_ortho25' };
let basemap;

function makeBasemap() {
    const key = basemapSelect.value;
    const photo = photoLayers[key];
    const url = photo
        ? `https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/${photo}/EPSG:3857/{z}/{x}/{y}.jpeg`
        : `https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/${key}/EPSG:3857/{z}/{x}/{y}.png`;
    return L.tileLayer(url, {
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

const dataCache = new Map();
async function fetchLayer(files, signal) {
    const features = [];
    for (const file of files) {
        const response = await fetch(`data/${file}`, { signal });
        if (!response.ok) throw new Error(`HTTP ${response.status} voor ${file}`);
        const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
        const collection = await new Response(stream).json();
        for (const feature of collection.features) features.push(feature);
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
const opacity = element('opacity');
const layerStatus = element('layer-status');
const legend = element('legend');
const retry = element('retry');
let activePolicy;
let currentPolicyRequest;
let activePolicyLoad;
let tools;
let policyController;
let policyData;
let signalControls = [];
let activeLocation;
const followPolicy = element('follow-policy');
const followStatus = element('follow-policy-status');
const pairedLayers = [
    ['toepassing-oud', 'toepassing-maatwerk'],
    ['ontgraving-oud', 'ontgraving'],
    ['functie', 'functie-nieuw'],
];
const selectedPoint = L.circleMarker([0, 0], {
    radius: 6, color: '#173d36', weight: 3, fillColor: '#ffffff', fillOpacity: 1, interactive: false,
});

function selectedTheme() {
    return themes[layerSelect.value];
}

function fieldForDepth(theme, depth) {
    return theme.field ?? theme.depthFields?.[depth] ?? theme.depthField + depth;
}

function themeField() {
    return fieldForDepth(selectedTheme(), depthSelect.value);
}

function styleTheme({ properties }, theme, depth) {
    const rawValue = properties[fieldForDepth(theme, depth)];
    const value = theme.earlier ? earlierClass(rawValue) : rawValue;
    return {
        color: '#34433f',
        weight: 0.85,
        opacity: 0.55,
        fillColor: theme.colors[value] ?? '#ffffff',
        fillOpacity: (100 - Number(opacity.value)) / 100,
    };
}

function stylePolicy(feature) {
    return styleTheme(feature, selectedTheme(), depthSelect.value);
}

function swatch(color, type) {
    const icon = make('span', '', `swatch ${type ?? ''}`);
    icon.style.backgroundColor = color;
    icon.setAttribute('aria-hidden', 'true');
    return icon;
}

function renderLegend() {
    legend.replaceChildren(...Object.entries(selectedTheme().colors).map(([label, color]) => {
        const li = make('li');
        li.append(swatch(color), make('span', label));
        return li;
    }));
}

const transitionToggle = element('transition-overlay');
const overlayStatus = element('transition-status');
const overlayLegend = element('transition-legend');
let transitionLayer;
let overlayRequest = 0;

element('transition-legend-items').replaceChildren(...Object.entries(transitionColors).map(([label, color]) => {
    const row = make('li');
    const sample = swatch('transparent', 'transition');
    sample.style.borderColor = color;
    const earlier = label === 'Beleidskaart 2015-2026';
    if (earlier) sample.style.borderStyle = 'dashed';
    sample.style.backgroundColor = color + (earlier ? '1a' : '44');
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
            Number(transitionStatus(a.properties.code).state !== 'earlier') -
            Number(transitionStatus(b.properties.code).state !== 'earlier'));
        const style = ({ properties }) => {
            const status = transitionStatus(properties.code);
            const color = transitionColors[status.label];
            const earlier = status.state === 'earlier';
            return {
                color, fillColor: color, weight: earlier ? 2.5 : 4.5,
                dashArray: earlier ? '8 5' : null,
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

function updateDepthOptions(theme) {
    const options = theme.earlier ? earlierDepths : depths;
    const current = depthSelect.value;
    depthSelect.replaceChildren(...Object.entries(options).map(([value, label]) => {
        const option = make('option', label);
        option.value = value;
        return option;
    }));
    depthSelect.value = Object.hasOwn(options, current) ? current : 'BG';
}

function viewport(target = map) {
    const box = target.getBounds().pad(0.12);
    return [box.getWest(), box.getSouth(), box.getEast(), box.getNorth()];
}

function renderPolicy() {
    if (!activePolicy || !policyData) return;
    if (selectedTheme().minZoom) {
        activePolicy.clearLayers();
        if (map.getZoom() < selectedTheme().minZoom) {
            layerStatus.textContent = 'Zoom in om deze gedetailleerde kaart te zien.';
            return;
        }
        activePolicy.addData(policyData.index.visible(viewport()));
    }
    layerStatus.textContent = 'Klik op de kaart voor locatie-informatie.';
}

async function changePolicy() {
    const theme = selectedTheme();
    policyController?.abort();
    policyController = theme.large ? new AbortController() : undefined;
    const request = Symbol();
    currentPolicyRequest = request;
    activePolicy?.remove();
    activePolicy = undefined;
    policyData = undefined;
    activePolicyLoad = undefined;
    retry.hidden = true;
    updateDepthOptions(theme);
    renderTransition();
    element('policy-note').textContent = theme.note ?? '';
    renderLegend();
    renderLocation();
    if (applicationUnavailable()) {
        layerStatus.textContent = 'Kaartbeeld maatwerk niet actief in deze stand. Kies een andere kaartlaag of zet Volg geldend beleid uit.';
        tools?.updateArea();
        return;
    }
    if (location.protocol === 'file:' || typeof DecompressionStream !== 'function') {
        layerStatus.textContent = 'Gebruik een actuele browser en open de viewer via GitHub Pages of een lokale HTTP-server.';
        return;
    }
    layerStatus.textContent = 'Beleidskaart laden…';
    try {
        activePolicyLoad = loadData(theme.source, kaartbestanden[theme.source], policyController?.signal);
        tools?.updateArea();
        const data = await activePolicyLoad;
        if (currentPolicyRequest !== request) return;
        policyData = data;
        activePolicy = L.geoJSON(theme.minZoom ? null : data.features, {
            pane: 'policy', interactive: false, style: stylePolicy,
        }).addTo(map);
        renderPolicy();
        renderLocation();
    } catch (error) {
        if (currentPolicyRequest !== request) return;
        console.error(error);
        layerStatus.textContent = 'De beleidskaart kon niet laden.';
        retry.hidden = false;
        renderLocation();
    }
}

function autoPolicy() {
    return followPolicy.checked && activeLocation?.municipality &&
        policyInForce(activeLocation.municipality.code);
}

function applicationUnavailable() {
    const policy = autoPolicy();
    return Boolean(policy?.state === 'new' && layerSelect.value === 'toepassing-maatwerk' && !policy.maatwerk);
}

function applyFollowPolicy() {
    const policy = autoPolicy();
    if (!policy) {
        followStatus.textContent = followPolicy.checked ? 'Kies een locatie binnen een gemeente om de beleidskaart automatisch te kiezen.' : '';
        return;
    }
    const pair = pairedLayers.find(layers => layers.includes(layerSelect.value));
    layerSelect.value = pair[Number(policy.state === 'new')];
    const name = activeLocation.municipality.naam;
    followStatus.textContent = name + ' · ' + (applicationUnavailable() ? 'Ingangsdatum van nieuw maatwerk nog niet bevestigd.'
        : policy.state === 'new' ? 'Nieuw beleid (2026)' : 'Beleidskaart 2015-2026');
}

layerSelect.addEventListener('change', () => {
    applyFollowPolicy();
    changePolicy();
});
followPolicy.addEventListener('change', () => {
    applyFollowPolicy();
    changePolicy();
    if (activeLocation) locatePolicy(activeLocation);
});
retry.addEventListener('click', changePolicy);
depthSelect.addEventListener('change', () => {
    activePolicy?.setStyle(stylePolicy);
    renderLocation();
    renderTransition();
});
opacity.addEventListener('input', () => {
    element('opacity-value').value = `${opacity.value}%`;
    activePolicy?.setStyle(stylePolicy);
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
        dashArray: source.type === 'area' ? '5 4' : null,
    };
}

function renderSignal(state) {
    if (!state.drawn) return;
    state.drawn.clearLayers();
    if (map.getZoom() < 12) {
        state.message.textContent = 'Zoom in voor deze kaartlaag.';
        return;
    }
    state.message.textContent = '';
    state.drawn.addData(state.data.index.visible(viewport()));
}

async function changeSignal(state) {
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
        const data = await loadData(state.key, [state.source.file]);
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
    const container = element('signal-options');
    signalControls = Object.entries(signalSources).map(([key, source]) => {
        const checkbox = make('input');
        checkbox.type = 'checkbox';
        checkbox.setAttribute('aria-describedby', `status-${key}`);
        const message = make('p', '', 'status');
        message.id = `status-${key}`;
        message.setAttribute('role', 'status');
        const state = { key, source, checkbox, message };
        const label = make('label', '', 'signal-choice');
        label.append(checkbox, swatch(source.color, source.type), make('span', source.label));
        container.append(label, message);
        checkbox.addEventListener('change', () => changeSignal(state));
        return state;
    });
    element('signal-controls').hidden = signalControls.length === 0;
}

function addField(list, label, value) {
    if (value == null || value === '') return;
    list.append(make('dt', label), make('dd', value));
}

const origin = element('origin');
const municipalityInfo = element('municipality-info');
const transitionValues = element('transition-values');
let applicationRequest;
let applicationController;

function areaData(source, signal) {
    if (themeSource() === source && policyData) return Promise.resolve(policyData);
    return loadData(source, kaartbestanden[source], signal);
}

function themeSource() {
    return selectedTheme().source;
}

function pointOf({ latlng }) {
    return [latlng.lng, latlng.lat];
}

function addEarlierValues(container, hits) {
    container.append(make('h3', 'Beleidskaart 2015-2026'));
    if (!hits.length) {
        container.append(make('p', 'Geen vlak gevonden in de eerdere kaart.'));
        return;
    }
    if (hits.length > 1) {
        container.append(make('p', 'Hier overlappen meerdere vlakken uit de eerdere kaart.', 'warning'));
    }
    for (const { properties } of hits) {
        const table = make('table', '', 'policy-table');
        const heading = table.createTHead().insertRow();
        for (const label of ['Bodemlaag', 'Ontgraving', 'Toepassing kaart', 'Toepassing nota']) {
            const th = make('th', label);
            th.scope = 'col';
            heading.append(th);
        }
        const body = table.createTBody();
        for (const [label, suffix] of [['Bovengrond', 'BG'], ['Ondergrond', 'OG']]) {
            const row = body.insertRow();
            for (const value of [label, properties['BKK_O' + suffix], properties['BKK_T' + suffix], properties['NOTA_T' + suffix]]) {
                row.insertCell().textContent = value || '—';
            }
        }
        container.append(table);
    }
    container.append(make('p', 'Bodemlagen volgens de eerdere bronkaart. Raadpleeg de lokale nota voor diepte en voorwaarden.'));
}

function cardValues(hits, field) {
    return [...new Set(hits.map(({ properties }) => properties[field]).filter(Boolean))].join(' / ');
}

function addNewValues(container, state) {
    const depth = depthSelect.value;
    const sourceIsLocal = state.applicationSource === 'toepassing-maatwerk';
    container.append(make('h3', 'Nieuw beleid (2026)'));
    if (!state.application) {
        container.append(make('p', state.applicationError ? 'Nieuwe kaartwaarden konden niet worden opgehaald.' : 'Nieuwe kaartwaarden laden…'));
        return;
    }
    if (!state.application.length && !state.excavation.length) {
        container.append(make('p', 'Geen kaartwaarden gevonden op dit punt.'));
        return;
    }

    const rows = [
        ['Bodemlaag', depths[depth]],
        ['Ontgravingsklasse', cardValues(state.excavation, 'Ontgr' + depth)],
        [sourceIsLocal ? 'Toepassingsklasse' : 'Toepassingsklasse (landelijk uitgangspunt)',
            cardValues(state.application, 'Toepas' + depth)],
        ['Ontvangende bodemkwaliteit', cardValues(state.application, 'Ontvang' + depth)],
        ['Bodemfunctieklasse', cardValues(state.application, 'bfk')],
        ['Bodemzone', cardValues(state.application, 'ZONE_BG') || cardValues(state.excavation, 'ZONE_BG')],
    ];
    const table = make('table', '', 'policy-table');
    const body = table.createTBody();
    for (const [label, value] of rows) {
        const row = body.insertRow();
        const heading = make('th', label);
        heading.scope = 'row';
        row.append(heading);
        row.insertCell().textContent = value || '—';
    }
    container.append(table);
    if (sourceIsLocal) {
        container.append(make('p', 'Controleer voor toepassing de voorwaarden in het geldende omgevingsplan.'));
    }
}

function usesNewPolicy(state) {
    return followPolicy.checked ? state?.status?.state === 'new' : Boolean(state?.status?.record);
}

function renderTransition() {
    const state = activeLocation;
    element('location-context').hidden = !state;
    element('location-guidance').hidden = !state?.municipality;
    const showNew = usesNewPolicy(state);
    element('origin-control').hidden = !showNew;
    municipalityInfo.replaceChildren();
    transitionValues.replaceChildren();
    if (!state) return;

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
    if (showNew) {
        addNewValues(transitionValues, state);
    } else if (state.earlier) {
        addEarlierValues(transitionValues, state.earlier);
    } else {
        transitionValues.append(make('p', state.earlierError ? 'Eerdere kaartwaarden konden niet worden opgehaald.' : 'Eerdere kaartwaarden laden…'));
    }
}

async function updateApplication(state) {
    if (!usesNewPolicy(state)) return;
    const allowMaatwerk = !followPolicy.checked || policyInForce(state.municipality.code).maatwerk;
    const source = origin.value === 'inside' && allowMaatwerk ? 'toepassing-maatwerk' : 'toepassing-generiek';
    state.applicationSource = source;
    const point = pointOf(state);
    if (applicationRequest?.source !== source) {
        applicationController?.abort();
        applicationController = new AbortController();
        const request = areaData(source, applicationController.signal);
        const entry = { source, request };
        applicationRequest = entry;
        request.catch(() => {
            if (applicationRequest === entry) applicationRequest = undefined;
        });
    }
    const entry = applicationRequest;
    state.application = undefined;
    state.applicationError = false;
    renderTransition();
    try {
        const [application, excavation] = await Promise.all([
            entry.request,
            areaData('zones'),
        ]);
        if (activeLocation !== state || applicationRequest !== entry || !usesNewPolicy(state)) return;
        state.application = application.index.at(point);
        state.excavation = excavation.index.at(point);
    } catch (error) {
        if (activeLocation !== state || (applicationRequest && applicationRequest !== entry)) return;
        console.error(error);
        state.applicationError = true;
    }
    renderTransition();
}

async function locatePolicy(state) {
    const point = pointOf(state);
    try {
        const municipalities = await areaData('gemeenten');
        if (activeLocation !== state) return;
        const matches = municipalities.index.at(point);
        if (matches.length !== 1) {
            state.boundaryState = matches.length ? 'ambiguous' : 'outside';
            if (followPolicy.checked) followStatus.textContent = matches.length
                ? 'Kies een punt binnen één gemeente.' : 'Dit punt ligt buiten de gemeentelijke dekking van de viewer.';
            renderTransition();
            renderLocation();
            return;
        }
        state.boundaryState = 'ready';
        state.municipality = matches[0].properties;
        state.status = transitionStatus(state.municipality.code);
        if (followPolicy.checked) {
            const before = layerSelect.value;
            applyFollowPolicy();
            if (before !== layerSelect.value || applicationUnavailable() || !activePolicyLoad) changePolicy();
        }
        renderTransition();
    } catch (error) {
        if (activeLocation !== state) return;
        console.error(error);
        state.boundaryState = 'error';
        if (followPolicy.checked) followStatus.textContent = 'Gemeentegrenzen zijn tijdelijk niet beschikbaar.';
        renderTransition();
        renderLocation();
        return;
    }

    renderLocation();
    if (usesNewPolicy(state)) {
        await updateApplication(state);
        return;
    }
    try {
        const earlier = await areaData('functie');
        state.earlier = earlier.index.at(point);
    } catch (error) {
        console.error(error);
        state.earlierError = true;
    }
    if (activeLocation === state) renderTransition();
}

origin.addEventListener('change', () => {
    if (activeLocation) updateApplication(activeLocation);
});


function renderSelectedLayer(point) {
    const section = make('section', '', 'selected-layer');
    section.setAttribute('aria-labelledby', 'selected-layer-heading');
    const title = make('h3', 'Geselecteerde kaartlaag', 'selected-layer-heading');
    title.id = 'selected-layer-heading';
    const body = make('div', '', 'selected-layer-body');
    const name = layerSelect.selectedOptions[0].label;
    body.append(make('p', name, 'selected-layer-name'));
    section.append(title, body);
    if (!policyData) {
        body.append(make('p', 'De geselecteerde beleidskaart is nog niet beschikbaar.'));
        return section;
    }

    const theme = selectedTheme();
    const matches = policyData.index.at(point);
    if (!matches.length) body.append(make('p', 'Geen kaartvlak gevonden in de geselecteerde beleidskaart.'));
    if (matches.length > 1) body.append(make('p', 'Op dit punt overlappen meerdere kaartvlakken.', 'warning'));
    for (const { properties } of matches) {
        const list = make('dl', '', 'selected-layer-fields');
        addField(list, 'Bodemzone', properties.ZONE_BG);
        if (theme.depthField || theme.depthFields) {
            const depth = depthSelect.value;
            addField(list, 'Bodemlaag', (theme.earlier ? earlierDepths : depths)[depth]);
            addField(list, theme.detail ?? 'Ontgravingsklasse', properties[themeField()]);
            addField(list, 'Ontvangende bodemkwaliteit', properties[`Ontvang${depth}`]);
        }
        addField(list, 'Bodemfunctieklasse', properties.bfk ?? properties.BFK);
        if (list.childElementCount) body.append(list);
        if (theme.source === 'zones') {
            const note = excavationNotes[properties.ZONE_BG?.split('.')[0]];
            if (note) body.append(make('p', note, 'warning'));
        }
    }
    return section;
}

function renderLocation() {
    const panel = element('location-content');
    element('close-location').hidden = !activeLocation;
    if (!activeLocation) {
        panel.replaceChildren(make('p', 'Klik op de kaart of zoek een locatie.'));
        return;
    }
    const { latlng, name } = activeLocation;
    const point = [latlng.lng, latlng.lat];
    const coordinates = `${latlng.lat.toFixed(5)}, ${latlng.lng.toFixed(5)}`;
    element('location-label').textContent = name ?? coordinates;
    panel.replaceChildren();
    const showSelectedLayer = activeLocation.boundaryState !== 'loading' && !usesNewPolicy(activeLocation);
    if (showSelectedLayer) panel.append(renderSelectedLayer(point));

}

function showLocation(latlng, name) {
    activeLocation = { latlng, name, boundaryState: 'loading' };
    if (followPolicy.checked) followStatus.textContent = 'Gemeente bepalen…';
    tools?.pointSignals(latlng);
    renderTransition();
    locatePolicy(activeLocation);
    selectedPoint.setLatLng(latlng).addTo(map);
    renderLocation();
}
map.on('click', ({ latlng }) => tools.selectPoint(latlng));
element('close-location').addEventListener('click', () => {
    activeLocation = undefined;
    tools?.pointSignals();
    applyFollowPolicy();
    selectedPoint.remove();
    if (!activePolicy) changePolicy();
    renderTransition();
    renderLocation();
});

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
const context = { element, make, map, showLocation, loadData, areaData };
tools = installTools({
    ...context,
    selectedPolicy: () => {
        const theme = selectedTheme();
        return {
            theme, name: layerSelect.selectedOptions[0].label,
            promise: applicationUnavailable() ? undefined
                : activePolicyLoad ?? areaData(theme.source),
            fieldForDepth: depth => fieldForDepth(theme, depth),
        };
    },
});
installComparison({
    ...context, makeBasemap, themes, viewport, styleTheme, swatch,
    selection: () => ({ layer: layerSelect.value, depth: depthSelect.value, point: activeLocation?.latlng }),
});
const sharing = installShare({
    ...context, tools, signals: signalControls,
    settings: () => ({
        layer: layerSelect.value, depth: depthSelect.value, background: basemapSelect.value,
        opacity: Number(opacity.value), transition: transitionToggle.checked, follow: followPolicy.checked,
        origin: origin.value, active: activeLocation,
    }),
    setOptions: state => {
        if (Object.hasOwn(themes, state.layer)) layerSelect.value = state.layer;
        if ([...basemapSelect.options].some(option => option.value === state.background)) {
            basemapSelect.value = state.background;
            changeBasemap();
        }
        if (Number.isFinite(state.opacity)) {
            opacity.value = Math.max(0, Math.min(90, state.opacity));
            element('opacity-value').value = opacity.value + '%';
        }
        if ([...origin.options].some(option => option.value === state.origin)) origin.value = state.origin;
        followPolicy.checked = state.follow === true;
        applyFollowPolicy();
        transitionToggle.checked = state.transition === true;
        if (transitionToggle.checked) transitionToggle.dispatchEvent(new Event('change'));
        updateDepthOptions(selectedTheme());
        if ([...depthSelect.options].some(option => option.value === state.depth)) depthSelect.value = state.depth;
    },
});
sharing.restore();
changePolicy();
