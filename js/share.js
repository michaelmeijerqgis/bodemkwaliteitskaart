import { coordinatesOf, validPoint } from './location-tools.js?v=32';
import { buildReportMaps, renderReportMap, waitForBackdrop } from './report-maps.js?v=30';
import { transferRoles } from './transfer.js?v=30';

const hashKey = 'kaart=';
const amsterdamDate = new Intl.DateTimeFormat('nl-NL', {
    timeZone: 'Europe/Amsterdam', year: 'numeric', month: 'numeric', day: 'numeric',
});

function readHash() {
    if (!location.hash.startsWith('#' + hashKey) || location.hash.length > 16000) return undefined;
    try {
        return JSON.parse(decodeURIComponent(location.hash.slice(hashKey.length + 1)));
    } catch {
        return undefined;
    }
}

export function shareHash(state) {
    return '#' + hashKey + encodeURIComponent(JSON.stringify(state));
}

export function installShare({ element, make, map, makeBasemap, tools, signals, setOptions, showLocation, settings }) {
    const shareStatus = element('share-status');
    const linkField = element('share-link');
    const printDetails = element('print-details');
    const areaSheet = element('area-print-sheet');
    const areaPrintStatus = element('area-print-status');
    const areaMaps = [];
    const transferPrintStatus = element('transfer-print-status');

    function snapshot() {
        const { active, ...options } = settings();
        const view = { ...options, center: coordinatesOf(map.getCenter()), zoom: map.getZoom(),
            signals: signals.filter(signal => signal.checkbox.checked).map(signal => signal.key) };
        if (active) view.point = coordinatesOf(active.latlng);
        view.area = tools.getAreaLink();
        return view;
    }

    async function copy() {
        const url = new URL(location.href);
        url.hash = shareHash(snapshot());
        try {
            await navigator.clipboard.writeText(url.href);
            linkField.hidden = true;
            shareStatus.textContent = 'Kaartlink gekopieerd.';
        } catch {
            linkField.value = url.href;
            linkField.hidden = false;
            linkField.focus();
            linkField.select();
            shareStatus.textContent = 'Kopieer de geselecteerde kaartlink.';
        }
    }

    function print() {
        const { x: width, y: height } = map.getSize();
        const printedMap = map.getContainer();
        printedMap.style.setProperty('--print-map-width', width + 'px');
        printedMap.style.setProperty('--print-map-height', height + 'px');
        printedMap.style.setProperty('--print-map-scale', Math.min(1, 680 / width, 400 / height));
        printDetails.replaceChildren(make('h2', 'Kaartblad bodemkwaliteitskaart'));
        const { active, applicationClass } = settings();
        const [x, y] = coordinatesOf(active?.latlng ?? map.getCenter());
        printDetails.append(
            make('p', 'Raadpleegdatum ' + amsterdamDate.format(new Date())),
            make('p', (active ? 'Locatie ' + (active.name ? active.name + ' · ' : '') : 'Kaartcentrum ') + y.toFixed(5) + ', ' + x.toFixed(5)),
            make('p', element('layer').selectedOptions[0].label + (element('layer').value === 'functie' ? '' : ' · ' + element('depth').selectedOptions[0].label)),
        );
        if (applicationClass) printDetails.append(make('p', 'Filter · grond van klasse ' + applicationClass));
        const legend = element('legend').cloneNode(true);
        legend.removeAttribute('id');
        printDetails.append(make('h3', 'Legenda beleidskaart'), legend);
        if (element('transition-overlay').checked && !element('transition-legend').hidden) {
            const transition = element('transition-legend-items').cloneNode(true);
            transition.removeAttribute('id');
            printDetails.append(make('h3', 'Overgangsrecht locaties BKK'), transition);
        }
        const visible = signals.filter(signal => signal.checkbox.checked).map(signal => signal.source.label);
        if (visible.length) printDetails.append(make('p', 'Aangevinkte bodemsignalen en aandachtsgebieden · ' + visible.join(', ')));
        const transfer = tools.getTransferReport();
        if (transfer) {
            printDetails.append(make('h3', 'Grondverzetcheck'), transfer.results);
        } else if (active) {
            for (const id of ['municipality-info', 'location-context', 'point-signals', 'point-attention']) {
                const item = element(id);
                if (item.hidden || !item.textContent.trim()) continue;
                const copy = item.cloneNode(true);
                copy.removeAttribute('id');
                copy.querySelector('#origin-control')?.remove();
                for (const descendant of copy.querySelectorAll('[id]')) descendant.removeAttribute('id');
                for (const button of copy.querySelectorAll('button')) button.remove();
                printDetails.append(copy);
            }
        }
        for (const detail of printDetails.querySelectorAll('details')) detail.open = !detail.hidden;
        window.print();
    }

    function closeAreaSheet() {
        for (const areaMap of areaMaps.splice(0)) areaMap.remove();
        document.body.classList.remove('printing-area');
        areaSheet.hidden = true;
        areaSheet.replaceChildren();
        areaPrintStatus.textContent = '';
        transferPrintStatus.textContent = '';
    }

    function reportSummary(report) {
        const section = make('section', '', 'area-report-summary');
        section.append(make('h3', 'Beleid in het werkvak'));
        const table = make('table', '', 'policy-table');
        const headings = table.createTHead().insertRow();
        for (const label of ['Onderdeel', 'Kaartwaarden', 'Bronkaart']) {
            const cell = make('th', label);
            cell.scope = 'col';
            headings.append(cell);
        }
        const body = table.createTBody();
        for (const [kind, label] of [['toepassing', 'Toepassingseis'], ['ontgraving', 'Ontgravingsklasse'], ['functie', 'Bodemfunctieklasse']]) {
            const policy = report.maps?.policies.find(entry => entry.kind === kind);
            const layers = policy?.layers ?? [];
            const values = layers.flatMap(layer => layer.values);
            const classes = [...new Set(values.map(({ labels }) => labels[2]))];
            const sources = [...new Set(values.map(({ labels }) => labels[3]))];
            const row = body.insertRow();
            const title = make('th', label);
            title.scope = 'row';
            row.append(title);
            const message = !policy || policy.unavailable ? 'Bron niet beschikbaar' : 'Geen kaartvlakken';
            row.insertCell().textContent = classes.length > 3 ? 'Meerdere klassen · zie detailtabel'
                : classes.join(' / ') || message;
            row.insertCell().textContent = sources.join(' / ') || '—';
        }
        section.append(table, make('p', 'De detailtabellen tonen per kaart de bodemlagen, de oppervlakten en eventuele ontbrekende dekking.', 'help'));
        section.append(make('h3', 'Belangrijkste aandachtspunten'));
        const signals = [...(report.maps?.signals ?? []), ...(report.maps?.attention ?? [])];
        const issues = make('ul', '', 'area-summary-list');
        for (const { source, hits, nearest, distanceUnavailable } of signals) {
            let item;
            if (!hits) item = source.label + ' · bron niet beschikbaar';
            else if (hits.length) item = source.label + ' · ' + hits.length + (hits.length === 1 ? ' treffer' : ' treffers');
            else if (nearest) item = source.label + ' · ' + (nearest.name || 'dichtstbijzijnde gebied') + ' op circa ' +
                new Intl.NumberFormat('nl-NL').format(Math.round(nearest.distance)) + ' m';
            else if (distanceUnavailable) item = source.label + ' · afstand niet beschikbaar';
            if (item) issues.append(make('li', item));
        }
        if (issues.childElementCount) section.append(issues);
        else section.append(make('p', signals.length ? 'Geen treffers in de gecontroleerde kaartlagen.' : 'Kaartcontroles niet beschikbaar.'));
        return section;
    }

    async function showReport(status, notesAfter, setups) {
        areaSheet.hidden = false;
        status.textContent = 'Kaartblad voorbereiden…';
        try {
            const loaded = await Promise.all(setups.map(({ frame, draw }) => {
                const reportMap = L.map(frame, { preferCanvas: true, zoomControl: false, zoomSnap: 0.25, fadeAnimation: false });
                areaMaps.push(reportMap);
                return draw(reportMap);
            }));
            if (loaded.some(ready => !ready)) {
                notesAfter.after(make('p', 'De grijze topografie is op een of meer kaarten niet geladen.'));
            }
            await new Promise(resolve => {
                const timeout = setTimeout(resolve, 150);
                requestAnimationFrame(() => {
                    clearTimeout(timeout);
                    resolve();
                });
            });
            document.body.classList.add('printing-area');
            window.addEventListener('afterprint', closeAreaSheet, { once: true });
            window.print();
        } catch (error) {
            console.error(error);
            window.removeEventListener('afterprint', closeAreaSheet);
            closeAreaSheet();
            status.textContent = 'Het kaartblad kon niet worden voorbereid.';
        }
    }

    function printArea() {
        if (areaMaps.length) return;
        const report = tools.getAreaReport();
        if (!report) return;

        const { cards, overview } = buildReportMaps(make, report);
        const summary = reportSummary(report);
        const results = make('section', '', 'area-report-results');
        const date = make('p', 'Raadpleegdatum ' + amsterdamDate.format(new Date()));
        results.append(make('h2', 'Resultaten per kaartlaag'), report.results);
        areaSheet.replaceChildren(make('h2', 'Perceel- en locatiecheck'),
            make('p', report.title + ' · ' + report.surface), date, overview, summary, results);

        showReport(areaPrintStatus, date, cards.map(card => ({
            frame: card.frame,
            draw: reportMap => renderReportMap(reportMap, card, report, makeBasemap('grijs')),
        })));
    }

    function printTransfer() {
        if (areaMaps.length) return;
        const report = tools.getTransferReport();
        if (!report) return;
        const date = make('p', 'Raadpleegdatum ' + amsterdamDate.format(new Date()));
        const maps = make('div', '', 'transfer-report-maps');
        const setups = Object.entries(transferRoles).map(([role, { label, color }]) => {
            const figure = make('figure');
            const frame = make('div', '', 'transfer-report-map');
            frame.setAttribute('role', 'img');
            frame.setAttribute('aria-label', 'Kaart ' + label.toLowerCase());
            const point = report.points[role];
            const [lng, lat] = coordinatesOf(point);
            figure.append(make('figcaption', label + ' · ' + lat.toFixed(5) + ', ' + lng.toFixed(5)), frame);
            maps.append(figure);
            return {
                frame,
                draw(reportMap) {
                    reportMap.setView(point, 16);
                    L.circleMarker(point, {
                        color: '#fff', weight: 2, radius: 8, fillColor: color, fillOpacity: 1, interactive: false,
                    }).addTo(reportMap);
                    L.control.scale({ imperial: false }).addTo(reportMap);
                    return waitForBackdrop(reportMap, makeBasemap('grijs'));
                },
            };
        });
        const conclusion = report.results.querySelector('.transfer-summary');
        areaSheet.replaceChildren(make('h2', 'Grondverzetcheck'), date, conclusion, maps, report.results);
        showReport(transferPrintStatus, date, setups);
    }

    element('area-print').addEventListener('click', printArea);
    element('transfer-print').addEventListener('click', printTransfer);
    element('share-view').addEventListener('click', copy);
    element('print-map').addEventListener('click', event => {
        event.currentTarget.closest('details').open = false;
        print();
    });

    async function restore() {
        const state = readHash();
        if (!state || typeof state !== 'object') return;
        setOptions(state);
        for (const signal of signals) {
            signal.checkbox.checked = Array.isArray(state.signals) && state.signals.includes(signal.key);
            if (signal.checkbox.checked) signal.checkbox.dispatchEvent(new Event('change'));
        }
        if (validPoint(state.point)) showLocation(L.latLng(state.point[1], state.point[0]));
        if (state.area) await tools.restoreArea(state.area);
        if (validPoint(state.center) && Number.isFinite(state.zoom)) {
            map.setView([state.center[1], state.center[0]], Math.max(6, Math.min(20, state.zoom)));
        }
    }
    return { restore };
}
