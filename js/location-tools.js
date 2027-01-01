import { areaCoverage, areaSignals, containsPoint, geometryBounds, isPolygon, polygonArea, summarizeArea, workArea } from './area.js?v=20';
import { depths, earlierDepthLabel, policyThemes, regionBounds, themes } from './policy.js?v=13';
import { fieldForDepth, loadPolicyView, zoneForDepth } from './current-policy.js?v=34';
import { signalSources } from './references.js?v=11';
import { attentionSources, attentionTitle, loadAttention, naturaDistanceLimit, nearestNatura, naturaBounds } from './attention.js?v=33';
import { installTransfer, transferRoles } from './transfer.js?v=36.1';

const maxArea = 25000000;
const transferDraw = { 'draw-source': 'source', 'draw-destination': 'destination' };
const transferParcel = { 'parcel-source': 'source', 'parcel-destination': 'destination' };
const isParcelMode = mode => mode === 'parcel' || Boolean(transferParcel[mode]);
const parcelAttribution = 'Perceelgrenzen © Kadaster / PDOK (CC BY 4.0)';
const parcelApi = 'https://api.pdok.nl/kadaster/brk-kadastrale-kaart/ogc/v1/collections/perceel/items';
const formatArea = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 });
const formatDepth = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 3 });
const squareMetres = area => formatArea.format(area) + ' m²';

export function coordinatesOf(latlng) {
    return [Number(latlng.lng.toFixed(7)), Number(latlng.lat.toFixed(7))];
}

export function validPoint(point) {
    const [[south, west], [north, east]] = regionBounds;
    return Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) &&
        point[0] >= west - 0.5 && point[0] <= east + 0.5 && point[1] >= south - 0.5 && point[1] <= north + 0.5;
}

function shapeLabel(feature) {
    const p = feature.properties ?? {};
    return [p.kadastrale_gemeente_waarde || p.akr_kadastrale_gemeente_code_waarde, p.sectie, p.perceelnummer]
        .filter(value => value != null && value !== '').join(' ') || 'Kadastraal perceel';
}

async function findParcel(point, id, signal) {
    const url = new URL(id ? parcelApi + '/' + encodeURIComponent(id) : parcelApi);
    if (!id) {
        const [x, y] = point;
        const margin = 0.00004;
        url.searchParams.set('bbox', [x - margin, y - margin, x + margin, y + margin].join(','));
        url.searchParams.set('limit', '100');
    }
    const response = await fetch(url, { headers: { Accept: 'application/geo+json' }, signal });
    if (!response.ok) throw new Error('PDOK ' + response.status);
    const result = await response.json();
    const features = (id ? [result] : result.features).filter(feature => isPolygon(feature.geometry));
    return id ? features : features.filter(feature => containsPoint(feature.geometry, point));
}

export function installTools(context) {
    const { element, make, map, showLocation, clearLocation, loadData, areaData, setParcelPicking, expandResult } = context;
    const workspace = element('map-tools');
    const areaTool = element('area-tool');
    const areaResult = element('area-results');
    const areaHelp = element('area-help');
    const printActions = element('area-print-actions');
    const printButton = element('area-print');
    const recordDetails = new WeakMap();
    const pointResult = element('point-signals');
    const pointAttention = element('point-attention');
    const transferTool = element('transfer-tool');
    const clip = globalThis.polygonClipping;
    let tool;
    let pickMode;
    let area;
    let areaReportMaps;
    let vertices = [];
    let areaLayer;
    let hitLayer;
    let sketch;
    let parcelRequest;
    let areaRun = 0;
    let pointRun = 0;


    map.createPane('work-area').style.zIndex = 430;
    const transfer = installTransfer(context, { cancelAreaPick, checkSignals, checkAttention, parcelAttribution });

    function setPickMode(mode) {
        const wasPickingParcel = isParcelMode(pickMode);
        if (wasPickingParcel && pickMode !== mode) parcelRequest?.abort();
        pickMode = mode;
        const pickingParcel = isParcelMode(mode);
        if (wasPickingParcel !== pickingParcel) setParcelPicking(pickingParcel);
        element('cancel-area-pick').hidden = mode !== 'parcel' && mode !== 'draw';
        const selectingRole = transferDraw[mode] ?? transferParcel[mode];
        transferTool.dataset.selecting = selectingRole ?? '';
        element('transfer-selection-controls').hidden = !selectingRole;
        for (const id of ['transfer-undo', 'transfer-finish']) element(id).hidden = !transferDraw[mode];
        map.getContainer().classList.toggle('map-pick', Boolean(mode));
        const actions = {
            'pick-parcel': 'parcel', 'draw-area': 'draw',
            'pick-source': 'draw-source', 'pick-destination': 'draw-destination',
            'parcel-source': 'parcel-source', 'parcel-destination': 'parcel-destination',
        };
        for (const [id, name] of Object.entries(actions)) {
            element(id).setAttribute('aria-pressed', String(mode === name));
        }
        element('undo-vertex').hidden = mode !== 'draw';
        element('finish-area').hidden = mode !== 'draw';
    }

    function setTool(next) {
        if (tool === next) return;
        if (tool === 'area') clearArea();
        if (next) clearLocation();
        transfer.setActive(next === 'transfer');
        tool = next;
        if (next) expandResult(workspace);
        setPickMode(undefined);
        sketch?.remove();
        vertices = [];
        parcelRequest?.abort();
        workspace.hidden = !next;
        workspace.parentElement.classList.toggle('transfer-open', next === 'transfer');
        map.invalidateSize({ animate: false });
        areaTool.hidden = next !== 'area';
        transferTool.hidden = next !== 'transfer';
        element('location-panel').classList.toggle('tool-active', Boolean(next));
        element('map-tools-title').textContent = next === 'area' ? 'Locatiecheck' : 'Grondverzetcheck';
    }

    function requestParcel(latlng, id, role) {
        parcelRequest?.abort();
        const controller = new AbortController();
        parcelRequest = controller;
        const message = role ? element('transfer-help') : areaHelp;
        message.textContent = 'Perceelgrens ophalen bij PDOK…';
        return findParcel(coordinatesOf(latlng), id, controller.signal).then(matches => {
            if (controller.signal.aborted) return;
            if (matches.length !== 1) {
                message.textContent = matches.length > 1
                    ? 'Hier raken meerdere percelen elkaar. Klik duidelijk binnen één perceel.'
                    : 'Geen perceel gevonden. Klik binnen een zichtbaar perceel.';
                return;
            }
            const [feature] = matches;
            const label = shapeLabel(feature);
            if (role) completeTransferSelection(role, feature.geometry, label);
            else if (setArea(feature.geometry, label, feature.id)) setPickMode(undefined);
        }).catch(error => {
            if (controller.signal.aborted) return;
            console.error(error);
            message.textContent = 'Perceelgrens niet opgehaald bij PDOK. Probeer opnieuw of teken een werkvak.';
        });
    }

    function activeSketch() {
        sketch?.remove();
        const role = transferDraw[pickMode];
        const color = transferRoles[role]?.color ?? '#82368b';
        sketch = L.featureGroup(vertices.map(([x, y]) =>
            L.circleMarker([y, x], { pane: 'work-area', radius: 4, color, interactive: false })));
        if (vertices.length > 1) {
            sketch.addLayer(L.polyline(vertices.map(([x, y]) => [y, x]), {
                pane: 'work-area', color, dashArray: '5 3', interactive: false,
            }));
        }
        sketch.addTo(map);
        element(role ? 'transfer-finish' : 'finish-area').disabled = vertices.length < 3;
        element(role ? 'transfer-undo' : 'undo-vertex').disabled = !vertices.length;
    }

    function areaWithinLimits(geometry) {
        const [west, south, east, north] = geometryBounds(geometry);
        return validPoint([west, south]) && validPoint([east, north]) &&
            east - west <= 0.2 && north - south <= 0.13 && polygonArea(geometry) <= maxArea;
    }

    function setArea(geometry, label, id) {
        if (!areaWithinLimits(geometry)) {
            areaHelp.textContent = 'Kies een kleiner vlak binnen de regio. De maximale oppervlakte is 25 km².';
            return false;
        }
        clearArea();
        expandResult(workspace);
        area = { geometry, label, id };
        if (id) map.attributionControl.addAttribution(parcelAttribution);
        areaLayer = L.geoJSON(geometry, { pane: 'work-area', interactive: false,
            style: { color: '#722580', weight: 3, fillOpacity: 0.08 } }).addTo(map);
        map.fitBounds(areaLayer.getBounds(), { padding: [32, 32], maxZoom: 18 });
        areaHelp.textContent = label + ' · ' + squareMetres(polygonArea(geometry));
        element('clear-area').hidden = false;
        printActions.hidden = false;
        updateArea();
        return true;
    }

    function clearArea() {
        if (area?.id) map.attributionControl.removeAttribution(parcelAttribution);
        area = undefined;
        areaReportMaps = undefined;
        areaRun++;
        areaLayer?.remove();
        hitLayer?.remove();
        areaLayer = undefined;
        hitLayer = undefined;
        areaResult.replaceChildren();
        element('clear-area').hidden = true;
        printActions.hidden = true;
        printButton.disabled = true;
        areaHelp.textContent = 'Zoek op perceelnummer, kies een perceel op de kaart of teken je werkvak.';
    }

    function signalYears(hits) {
        const years = [...new Set(hits.map(({ properties }) => properties?.jaar)
            .filter(year => /^\d{4}$/.test(String(year))))].sort();
        if (!years.length) return '';
        return years.length < 4 ? ' · bronjaar ' + years.join(', ')
            : ' · bronjaren ' + years[0] + '–' + years.at(-1);
    }

    const featureText = count => count + (count === 1 ? ' signaal' : ' signalen');

    function signalField(properties, field) {
        if (field === 'diepte') {
            const { diepte_van, diepte_tot } = properties;
            if (Number.isFinite(diepte_van) && Number.isFinite(diepte_tot)) {
                return formatDepth.format(diepte_van) + '–' + formatDepth.format(diepte_tot) + ' m-mv';
            }
            return undefined;
        }
        const value = properties[field];
        if (value && ['geregistreerd', 'begin', 'einde'].includes(field)) return value.split('-').reverse().join('-');
        if (field === 'maatregel' && !value) return 'Type niet ingevuld';
        return value;
    }

    function signalRecords(source, hits) {
        const details = make('details', '', 'signal-records');
        details.append(make('summary', hits.length === 1 ? 'Bekijk kaartgegevens' : 'Bekijk ' + hits.length + ' registraties'));
        const renderRecords = target => {
            for (const [index, { properties }] of hits.entries()) {
                const item = make('div', '', 'signal-record');
                if (hits.length > 1) item.append(make('strong', source.recordTitle + ' ' + (index + 1)));
                const fields = make('dl', '', 'selected-layer-fields');
                for (const [key, label] of source.fields) {
                    const value = signalField(properties, key);
                    if (value) fields.append(make('dt', label), make('dd', value));
                }
                item.append(fields.childElementCount ? fields : make('p', 'Geen kenmerken ingevuld.'));
                target.append(item);
            }
            if (source.recordNote) target.append(make('p', source.recordNote, 'help'));
        };
        recordDetails.set(details, renderRecords);
        details.addEventListener('toggle', () => {
            if (details.open && details.childElementCount === 1) renderRecords(details);
        });
        return details;
    }

    function showLayerButton(key, label, minZoom) {
        const button = make('button', label, 'small-action');
        button.type = 'button';
        button.addEventListener('click', () => {
            const checkbox = document.querySelector('[aria-describedby="status-' + key + '"]');
            if (!checkbox) return;
            if (minZoom && map.getZoom() < minZoom) map.setZoom(minZoom);
            if (!checkbox.checked) {
                checkbox.checked = true;
                checkbox.dispatchEvent(new Event('change'));
            }
        });
        return button;
    }

    function sourceResults(container, title, size) {
        const list = make('ul', '', 'signal-summary');
        const status = make('p', '', 'help');
        status.setAttribute('role', 'status');
        const checked = make('details', '', 'result-details checked-sources');
        checked.hidden = true;
        const summary = make('summary');
        const other = make('ul', '', 'signal-summary');
        checked.append(summary, other);
        container.replaceChildren(make('h3', title), status, list, checked);

        let pending = size;
        let found = 0;
        let unavailable = 0;

        function updateStatus() {
            if (pending) {
                status.textContent = pending + ' van ' + size + ' kaartbronnen laden…';
                return;
            }
            const lines = [];
            if (found) lines.push(found + (found === 1 ? ' laag met een signaal of aandachtspunt' : ' lagen met een signaal of aandachtspunt'));
            else if (unavailable < size) lines.push('Geen treffers in de geraadpleegde lagen');
            if (unavailable) lines.push(unavailable + (unavailable === 1 ? ' bron niet volledig gecontroleerd' : ' bronnen niet volledig gecontroleerd'));
            status.textContent = lines.join(' · ');
        }
        updateStatus();
        return {
            add(row, state, order) {
                const target = state === 'clear' ? other : list;
                // Keep hits first, then source errors, in the configured layer order.
                const position = (state === 'unavailable' ? size : 0) + order;
                row.dataset.order = position;
                row.dataset.sourceResult = state;
                target.insertBefore(row, [...target.children].find(item => Number(item.dataset.order) > position) ?? null);
                if (state === 'clear') {
                    checked.hidden = false;
                    summary.textContent = 'Gecontroleerde lagen (' + other.childElementCount + ')';
                }
                if (state === 'found') found++;
                if (state === 'unavailable') unavailable++;
                pending--;
                updateStatus();
            },
        };
    }

    async function checkSignals(container, geometry, point, current, highlightOnMap = false) {
        const entries = Object.entries(signalSources);
        const view = sourceResults(container, 'Bodemsignalen', entries.length);
        const highlights = [];
        const results = await Promise.all(entries.map(async ([key, source], order) => {
            let hits;
            try {
                const data = await loadData(key, [source.file]);
                if (!current()) return undefined;
                hits = geometry ? areaSignals(data, geometry, clip)
                    : data.index.at(point, source.type === 'area' ? 0 : 15);
            } catch (error) {
                if (!current()) return undefined;
                console.error(error);
            }
            const row = make('li');
            const header = make('div', '', 'source-result-header');
            header.append(make('strong', source.label));
            row.append(header);
            let detail = hits ? 'Geen signaal gevonden in deze bronlaag.' : 'Bronlaag kon niet worden geladen.';
            if (hits?.length) {
                const count = source.fields ? hits.length + (hits.length === 1 ? ' vlak' : ' vlakken') : featureText(hits.length);
                detail = count + (geometry ? (source.fields ? ' met overlap in het werkvak' : ' in of op de grens van het vlak')
                    : source.type === 'area' ? ' op deze locatie' : ' binnen 15 m · dichtstbij ' + Math.round(hits[0].distance) + ' m');
                detail += signalYears(hits);
                header.append(showLayerButton(key, 'Toon kaartlaag', 12));
                if (highlightOnMap) for (const feature of hits) highlights.push({ feature, color: source.color });
            }
            row.append(make('p', detail));
            if (source.fields && hits?.length) row.append(signalRecords(source, hits));
            view.add(row, !hits ? 'unavailable' : hits.length ? 'found' : 'clear', order);
            return { key, source, hits };
        }));
        if (!current()) return;
        if (!highlightOnMap) return results;
        hitLayer?.remove();
        hitLayer = L.featureGroup(highlights.map(({ feature, color }) => L.geoJSON(feature, {
            pane: 'work-area', interactive: false,
            style: { color, weight: 4, fillColor: color, fillOpacity: 0.22 },
            pointToLayer: (_, latlng) => L.circleMarker(latlng, {
                pane: 'work-area', interactive: false, radius: 6,
                color: '#fff', weight: 2, fillColor: color, fillOpacity: 1,
            }),
        }))).addTo(map);
        return results;
    }

    function externalLink(label, url) {
        const link = make('a', label);
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener';
        return link;
    }

    async function checkAttention(container, geometry, point, current) {
        const entries = Object.entries(attentionSources);
        const view = sourceResults(container, attentionTitle, entries.length);
        const bounds = geometry ? geometryBounds(geometry) : [...point, ...point];

        return Promise.all(entries.map(async ([key, source], order) => {
            let hits;
            let nearest;
            let distanceUnavailable = false;
            try {
                const data = await loadAttention(source, bounds);
                if (!current()) return undefined;
                hits = geometry ? areaSignals(data, geometry, clip) : data.index.at(point);
                if (key === 'natura2000' && !hits.length) {
                    try {
                        const nearby = await loadAttention(source, naturaBounds(bounds));
                        if (!current()) return undefined;
                        nearest = nearestNatura(nearby, bounds, geometry, point);
                    } catch (error) {
                        distanceUnavailable = true;
                        console.error(error);
                    }
                }
            } catch (error) {
                if (!current()) return undefined;
                console.error(error);
            }
            if (!current()) return undefined;
            const row = make('li');
            const header = make('div', '', 'source-result-header');
            header.append(make('strong', source.label), showLayerButton(key, 'Toon kaartlaag', 12));
            row.append(header);
            let detail = !hits ? 'Bronlaag kon niet worden geladen.' : 'Geen overlap';
            if (hits?.length) {
                const names = [...new Set(hits.map(({ properties }) =>
                    [properties.subtype, properties.name].filter(Boolean).join(' · ')).filter(Boolean))];
                detail = geometry ? 'Overlap met het werkvak' : 'Op deze locatie';
                if (names.length) detail += ' · ' + names.join(', ');
            } else if (nearest) {
                detail = (nearest.name || 'Dichtstbijzijnde Natura 2000-gebied') +
                    ' · circa ' + Math.round(nearest.distance) + ' m van ' + (geometry ? 'het werkvak' : 'de locatie') + '.';
            } else if (key === 'natura2000' && hits) {
                detail = distanceUnavailable ? 'Afstand kon niet worden bepaald.'
                    : 'Geen Natura 2000-gebied binnen ' + naturaDistanceLimit + ' m.';
            }
            row.append(make('p', detail));
            if (hits?.length || nearest) row.append(make('p', source.note, 'help'));
            const links = make('p');
            links.append(externalLink(source.sourceLabel, source.url));
            if (source.reference) links.append(' · ', externalLink(source.reference.label, source.reference.url));
            row.append(links);
            view.add(row, !hits || distanceUnavailable ? 'unavailable' : hits.length || nearest ? 'found' : 'clear', order);
            return { key, source, hits, nearest, distanceUnavailable };
        }));
    }

    function pointSignals(latlng) {
        const run = ++pointRun;
        pointResult.replaceChildren();
        pointAttention.replaceChildren();
        if (!latlng) return;
        const point = coordinatesOf(latlng);
        const current = () => run === pointRun;
        checkSignals(pointResult, undefined, point, current);
        checkAttention(pointAttention, undefined, point, current);
    }

    async function renderAreaPolicy(section, kind, geometry, current) {
        const classes = make('div');
        section.append(classes);
        classes.append(make('p', 'Zones en oppervlakten berekenen…'));
        try {
            const data = await loadPolicyView(kind, areaData);
            if (!current()) return;
            const earlier = themes[policyThemes[kind].earlier];
            const entries = earlier.field ? [['', 'Alle dieptes']] : Object.entries(depths)
                .filter(([depth]) => depth !== 'TL' || data.themeKeys.length > 1);
            const coverage = areaCoverage(data, geometry, clip);
            const rows = [];
            const layers = [];
            let overlap = false;
            for (const [depth, title] of entries) {
                const values = coverage.map(feature => {
                    const { properties } = feature;
                    const theme = themes[properties.policyTheme];
                    const field = fieldForDepth(theme, depth);
                    const layerLabel = theme.earlier && field ? earlierDepthLabel(depth, properties) : title;
                    const source = theme.source === 'functie' ? 'Beleidskaart 2015–2026' : 'Nieuw beleid (2026)';
                    const labels = [layerLabel, String(zoneForDepth(properties, depth) ?? '—'),
                        field ? String(properties[field] || 'Onbekend') : 'Geen afzonderlijke tussenlaag', source];
                    return { feature, labels, theme, field };
                });
                const result = summarizeArea(values, geometry, clip);
                const mapped = values.filter(item => item.field);
                if (mapped.length) {
                    const depthLabels = [...new Set(mapped.map(item => item.labels[0]))];
                    layers.push({
                        depthLabels,
                        values: mapped,
                        incomplete: result.uncovered > 0.1 || mapped.length < values.length,
                    });
                }
                rows.push(...result.rows.map(row => [...row.labels, squareMetres(row.area)]));
                if (result.uncovered > 0.1) rows.push([title, '—', 'Geen kaartvlak', '—', squareMetres(result.uncovered)]);
                overlap ||= result.overlap > 0.1;
            }
            classes.replaceChildren();
            const table = make('table', '', 'policy-table');
            const head = table.createTHead().insertRow();
            for (const label of ['Bodemlaag', 'Bodemzone', 'Klasse', 'Bronkaart', 'Oppervlakte']) {
                const cell = make('th', label);
                cell.scope = 'col';
                head.append(cell);
            }
            const body = table.createTBody();
            for (const values of rows) {
                const row = body.insertRow();
                for (const value of values) row.insertCell().textContent = value;
            }
            classes.append(table, make('p', 'Oppervlakten berekend uit de beschikbare kaartvlakken.', 'help'));
            if (overlap) classes.append(make('p', 'Kaartvlakken overlappen. Oppervlakten van verschillende zones of klassen kunnen deels samenvallen.', 'help'));
            return { kind, layers };
        } catch (error) {
            if (!current()) return;
            console.error(error);
            classes.replaceChildren(make('p', 'De oppervlakten konden voor deze kaart niet worden berekend.'));
            return { kind, layers: [], unavailable: true };
        }
    }

    async function updateArea() {
        const run = ++areaRun;
        printButton.disabled = true;
        const current = () => run === areaRun;
        areaResult.replaceChildren();
        if (!clip) {
            areaResult.append(make('p', 'De ruimtelijke analyse kon niet worden geladen.'));
            printButton.disabled = false;
            return;
        }

        const { geometry } = area;
        const summaries = [
            ['toepassing', 'Toepassing'],
            ['ontgraving', 'Ontgraving'],
            ['functie', 'Bodemfunctieklasse'],
        ].map(([kind, name]) => {
            const section = make('section');
            section.dataset.reportTopic = kind;
            const details = make('details', '', 'result-details');
            const title = make('summary', name + ' · laden…');
            details.append(title);
            section.append(details);
            areaResult.append(section);
            return renderAreaPolicy(details, kind, geometry, current).then(result => {
                if (current()) {
                    title.textContent = result?.unavailable ? name + ' · bron niet beschikbaar' : name;
                    if (result?.unavailable) details.open = true;
                }
                return result;
            });
        });

        const signalPanel = make('section');
        signalPanel.dataset.reportTopic = 'signals';
        areaResult.append(signalPanel);
        const signalsReady = checkSignals(signalPanel, geometry, undefined, current, true);

        const attention = make('section');
        attention.dataset.reportTopic = 'attention';
        areaResult.append(attention);
        const attentionReady = checkAttention(attention, geometry, undefined, current);
        const [policies, signals, attentionResults] = await Promise.all([Promise.all(summaries), signalsReady, attentionReady]);
        if (!current()) return;
        areaReportMaps = { policies, signals, attention: attentionResults };
        printButton.disabled = false;
    }

    function copyReportResults(source) {
        const results = source.cloneNode(true);
        results.removeAttribute('id');
        results.removeAttribute('aria-live');
        for (const button of results.querySelectorAll('button')) button.remove();
        const original = [...source.querySelectorAll('details')];
        for (const [index, detail] of [...results.querySelectorAll('details')].entries()) {
            if (detail.childElementCount === 1) recordDetails.get(original[index])?.(detail);
            detail.open = true;
        }
        return results;
    }

    function getAreaReport() {
        if (!area || printButton.disabled) return undefined;
        return {
            geometry: area.geometry, title: area.label, surface: squareMetres(polygonArea(area.geometry)),
            parcel: Boolean(area.id), results: copyReportResults(areaResult), maps: areaReportMaps,
        };
    }

    function getTransferReport() {
        const report = transfer.getReport();
        if (!report) return undefined;
        const results = copyReportResults(report.results);
        for (const sources of results.querySelectorAll('.checked-sources:not([hidden])')) {
            const names = [...sources.querySelectorAll('.source-result-header > strong')].map(item => item.textContent);
            const summary = make('p', 'Zonder treffer · ' + names.join(', '), 'help');
            sources.replaceWith(summary);
        }
        return { ...report, results };
    }

    element('transfer-tools').addEventListener('click', () => setTool('transfer'));
    element('close-map-tools').addEventListener('click', () => {
        const opener = tool === 'area' ? 'start-parcel' : 'transfer-tools';
        setTool(undefined);
        element(opener).focus();
    });
    function cancelAreaPick() {
        parcelRequest?.abort();
        setPickMode(undefined);
        sketch?.remove();
        vertices = [];
    }

    element('clear-area').addEventListener('click', () => {
        cancelAreaPick();
        clearArea();
    });
    element('cancel-area-pick').addEventListener('click', () => {
        const button = pickMode === 'parcel' ? 'pick-parcel' : 'draw-area';
        cancelAreaPick();
        areaHelp.textContent = area ? area.label + ' · ' + squareMetres(polygonArea(area.geometry)) : 'Selectie geannuleerd.';
        element(button).focus();
    });
    function startSelecting(type, role) {
        setTool(role ? 'transfer' : 'area');
        expandResult(workspace);
        cancelAreaPick();
        setPickMode(role ? type + '-' + role : type);
        if (type === 'draw') activeSketch();
        if (role) transfer.beginSelection(role, type);
        else areaHelp.textContent = type === 'parcel'
            ? 'Klik binnen het gewenste kadastrale perceel. De perceelgrenzen zijn indicatief.'
            : 'Klik langs de grens van het werkvak en kies daarna Tekenwerk afronden.';
    }

    element('pick-parcel').addEventListener('click', () => startSelecting('parcel'));
    element('draw-area').addEventListener('click', () => startSelecting('draw'));
    element('start-parcel').addEventListener('click', () => startSelecting('parcel'));
    for (const role of Object.keys(transferRoles)) {
        element('pick-' + role).addEventListener('click', () => startSelecting('draw', role));
        element('parcel-' + role).addEventListener('click', () => startSelecting('parcel', role));
    }
    element('transfer-cancel').addEventListener('click', () => {
        const parcel = transferParcel[pickMode];
        const role = parcel ?? transferDraw[pickMode];
        cancelAreaPick();
        transfer.cancelSelection();
        element((parcel ? 'parcel-' : 'pick-') + role).focus();
    });
    function undoVertex() {
        vertices.pop();
        activeSketch();
    }
    element('undo-vertex').addEventListener('click', undoVertex);
    element('transfer-undo').addEventListener('click', undoVertex);

    function completeTransferSelection(role, geometry, parcelLabel) {
        if (!areaWithinLimits(geometry)) {
            element('transfer-help').textContent = 'Kies een kleiner vlak binnen de regio. De maximale oppervlakte is 25 km².';
            return;
        }
        cancelAreaPick();
        const ready = transfer.select(role, geometry, parcelLabel);
        if (parcelLabel) {
            const bounds = L.geoJSON(geometry).getBounds();
            map.fitBounds(bounds, { padding: [28, 28], maxZoom: 18 });
        }
        const other = role === 'source' ? 'destination' : 'source';
        element(ready ? 'transfer-next' : (parcelLabel ? 'parcel-' : 'pick-') + other).focus();
    }

    function finishDrawing() {
        const role = transferDraw[pickMode];
        const message = role ? element('transfer-help') : areaHelp;
        const geometry = workArea(vertices);
        if (!geometry) {
            message.textContent = 'Teken een vlak met minstens drie hoekpunten en zonder kruisende lijnen.';
            return;
        }
        if (role) completeTransferSelection(role, geometry);
        else if (setArea(geometry, 'Ingetekend werkvak')) cancelAreaPick();
    }
    element('finish-area').addEventListener('click', finishDrawing);
    element('transfer-finish').addEventListener('click', finishDrawing);

    function selectPoint(latlng, name, type) {
        const role = transferDraw[pickMode];
        if ((pickMode === 'draw' || role) && !type) {
            const point = coordinatesOf(latlng);
            if (vertices.length >= 120) {
                (role ? element('transfer-help') : areaHelp).textContent = 'Het werkvak heeft 120 hoekpunten. Rond de tekening af.';
            } else if (validPoint(point) && point.join() !== vertices.at(-1)?.join()) {
                vertices.push(point);
                activeSketch();
            }
            return;
        }
        const parcelRole = transferParcel[pickMode];
        if (parcelRole && (!type || type === 'perceel')) {
            requestParcel(latlng, undefined, parcelRole);
            return;
        }
        if (tool === 'transfer') return;
        if (pickMode === 'parcel' || type === 'perceel') {
            setTool('area');
            if (pickMode !== 'parcel') cancelAreaPick();
            requestParcel(latlng);
            return;
        }
        if (pickMode === 'draw') {
            setPickMode(undefined);
            sketch?.remove();
            vertices = [];
        }
        setTool(undefined);
        showLocation(latlng, name);
    }

    function getAreaLink() {
        if (!area) return undefined;
        if (area.id) return { parcel: area.id, center: coordinatesOf(areaLayer.getBounds().getCenter()) };
        if (area.label === 'Ingetekend werkvak') return { vertices: area.geometry.coordinates[0].slice(0, -1) };
        return { center: coordinatesOf(areaLayer.getBounds().getCenter()) };
    }

    async function restoreArea(saved) {
        if (saved?.vertices?.length && Array.isArray(saved.vertices) && saved.vertices.every(validPoint)) {
            const geometry = workArea(saved.vertices);
            if (geometry) {
                setTool('area');
                setArea(geometry, 'Ingetekend werkvak');
                return;
            }
        }
        if (validPoint(saved?.center)) {
            setTool('area');
            const [x, y] = saved.center;
            const id = typeof saved.parcel === 'string' && /^[0-9a-f-]{36}$/i.test(saved.parcel) ? saved.parcel : undefined;
            await requestParcel(L.latLng(y, x), id);
        }
    }

    return {
        selectPoint, pointSignals, getAreaLink, restoreArea, getAreaReport,
        getTransferReport,
    };
}
