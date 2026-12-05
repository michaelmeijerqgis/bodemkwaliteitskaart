import { coordinatesOf, validPoint } from './location-tools.js?v=12.1';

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

export function installShare({ element, make, map, tools, signals, setOptions, showLocation, settings }) {
    const shareStatus = element('share-status');
    const linkField = element('share-link');
    const printDetails = element('print-details');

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
        const { active } = settings();
        const [x, y] = coordinatesOf(active?.latlng ?? map.getCenter());
        printDetails.append(
            make('p', 'Raadpleegdatum ' + amsterdamDate.format(new Date())),
            make('p', (active ? 'Locatie ' + (active.name ? active.name + ' · ' : '') : 'Kaartcentrum ') + y.toFixed(5) + ', ' + x.toFixed(5)),
            make('p', element('layer').selectedOptions[0].label + (element('depth-control').hidden ? '' : ' · ' + element('depth').selectedOptions[0].label)),
        );
        const legend = element('legend').cloneNode(true);
        legend.removeAttribute('id');
        printDetails.append(make('h3', 'Legenda beleidskaart'), legend);
        if (element('transition-overlay').checked && !element('transition-legend').hidden) {
            const transition = element('transition-legend-items').cloneNode(true);
            transition.removeAttribute('id');
            printDetails.append(make('h3', 'Overgangsrecht locaties BKK'), transition);
        }
        const visible = signals.filter(signal => signal.checkbox.checked).map(signal => signal.source.label);
        if (visible.length) printDetails.append(make('p', 'Aangevinkte signaallagen · ' + visible.join(', ')));
        const analysis = tools.getPrintSections().filter(Boolean);
        if (analysis.length) {
            if (tools.areaLabel && analysis.includes(element('area-results'))) printDetails.append(make('h3', tools.areaLabel));
            for (const section of analysis) {
                const copy = section.cloneNode(true);
                copy.removeAttribute('id');
                for (const button of copy.querySelectorAll('button')) button.remove();
                printDetails.append(copy);
            }
        } else if (active) {
            for (const id of ['municipality-info', 'transition-values', 'location-content', 'point-signals', 'location-guidance']) {
                const item = element(id);
                if (item.hidden || !item.textContent.trim()) continue;
                const copy = item.cloneNode(true);
                copy.removeAttribute('id');
                printDetails.append(copy);
            }
        }
        window.print();
    }

    element('share-view').addEventListener('click', copy);
    element('print-map').addEventListener('click', print);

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
