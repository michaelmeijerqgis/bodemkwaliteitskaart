import { depths, earlierDepthLabel, earlierDepths } from './policy.js?v=13';
import { mapUsesNew, transitionStatus } from './transition.js?v=27';

export function transferFields(code, role, { origin, oldDepth, newDepth }, today) {
    const { state } = transitionStatus(code, today);
    const old = !mapUsesNew(state, role === 'source' ? 'ontgraving' : 'toepassing');
    const depth = old ? oldDepth : newDepth;
    const layer = (old ? earlierDepths : depths)[depth];
    if (role === 'source') return {
        source: old ? 'functie' : 'zones',
        rows: [['Ontgravingsklasse', old ? 'BKK_O' + depth : 'Ontgr' + depth]],
        depth, layer, old,
    };
    if (old) return {
        source: 'functie',
        rows: [['Toepassing volgens kaart', 'BKK_T' + depth], ['Toepassing volgens nota', 'NOTA_T' + depth]],
        depth, layer, old,
    };
    const useMaatwerk = origin === 'inside';
    return {
        source: useMaatwerk ? 'toepassing-maatwerk' : 'toepassing-generiek',
        rows: [[useMaatwerk ? 'Toepassingseis op maatwerkkaart' : 'Toepassingsklasse (landelijk uitgangspunt)', 'Toepas' + depth]],
        reviewMaatwerk: origin !== 'outside' && !useMaatwerk,
        depth, layer, old,
    };
}

export function installTransfer({ element, make, map, areaData }, setPickMode) {
    const results = element('transfer-results');
    const instruction = element('transfer-help');
    const origin = element('transfer-origin');
    const use = element('transfer-use');
    const oldDepth = element('transfer-old-depth');
    const newDepth = element('transfer-new-depth');
    const entries = { source: undefined, destination: undefined };
    const roles = { source: 'Herkomst', destination: 'Bestemming' };
    const markers = {};
    let revision = 0;

    const position = latlng => [latlng.lng, latlng.lat];

    function showStep(step) {
        for (const id of ['source', 'destination', 'compare']) {
            const item = element('transfer-step-' + id);
            if (id === step) item.setAttribute('aria-current', 'step');
            else item.removeAttribute('aria-current');
        }
    }

    function choose(role) {
        setPickMode(role);
        showStep(role);
        instruction.textContent = 'Klik op de kaart of kies een zoekresultaat voor ' + roles[role].toLowerCase() + '.';
    }

    function select(role, latlng, name) {
        entries[role] = { latlng, name: name ?? latlng.lat.toFixed(5) + ', ' + latlng.lng.toFixed(5) };
        markers[role]?.remove();
        const color = role === 'source' ? '#82368b' : '#006847';
        markers[role] = L.circleMarker(latlng, {
            pane: 'work-area', radius: 8, color: '#fff', weight: 2.5, fillColor: color,
            fillOpacity: 1, interactive: false,
        }).bindTooltip(roles[role], { permanent: true, direction: 'top', className: 'transfer-label' }).addTo(map);
        instruction.textContent = entries.source && entries.destination
            ? 'Pas de bodemlagen, herkomst en het gebruik aan voor je situatie.'
            : 'Kies ook ' + (role === 'source' ? 'de bestemming' : 'de herkomst') + '.';
        render();
    }

    async function inspect(entry, role, options, current) {
        if (!entry) return undefined;
        const point = position(entry.latlng);
        try {
            const municipalities = await areaData('gemeenten');
            if (!current()) return undefined;
            const matches = municipalities.index.at(point);
            if (matches.length !== 1) {
                return {
                    entry, message: matches.length ? 'Kies een punt binnen één gemeente.'
                        : 'Buiten het kaartgebied. Raadpleeg de brongegevens van de betreffende gemeente.',
                };
            }
            const municipality = matches[0].properties;
            const fields = transferFields(municipality.code, role, options);
            const data = await areaData(fields.source);
            if (!current()) return undefined;
            const hits = data.index.at(point);
            if (fields.old && hits.length) {
                fields.layer = [...new Set(hits.map(hit => earlierDepthLabel(fields.depth, hit.properties)))].join(' / ');
            }
            const values = fields.rows.map(([label, field]) => {
                const values = [...new Set(hits.map(hit => hit.properties[field]).filter(Boolean))];
                return [label, values.join(' / ') || 'Geen waarde gevonden'];
            });
            return { entry, municipality, fields, values, multiple: hits.length > 1 };
        } catch (error) {
            if (!current()) return undefined;
            console.error(error);
            return { entry, message: 'Kaartgegevens konden niet worden geladen. Kies de locatie opnieuw om het nog eens te proberen.' };
        }
    }

    function show(result, role) {
        const group = make('section', '', 'transfer-location');
        group.append(make('h3', roles[role]));
        if (!result) {
            group.append(make('p', 'Kies een locatie op de kaart.'));
            return group;
        }
        group.append(make('p', result.entry.name, 'selected-layer-name'));
        if (result.message) {
            group.append(make('p', result.message));
            return group;
        }
        group.append(make('p', result.municipality.naam + ' · ' +
            (result.fields.old ? 'Beleidskaart 2015-2026' : 'Nieuw beleid (2026)')));
        const list = make('dl', '', 'selected-layer-fields');
        for (const [label, value] of [['Bodemlaag', result.fields.layer], ...result.values]) {
            list.append(make('dt', label), make('dd', value));
        }
        group.append(list);
        if (result.multiple) group.append(make('p', 'Meerdere kaartvlakken raken het gekozen punt.', 'help'));
        if (result.fields.reviewMaatwerk) group.append(make('p', 'Controleer of en vanaf wanneer lokaal maatwerk geldt.', 'help'));
        return group;
    }

    async function render() {
        const run = ++revision;
        const current = () => revision === run;
        const comparing = Boolean(entries.source && entries.destination);
        showStep(comparing ? 'compare' : entries.source ? 'destination' : 'source');
        element('clear-transfer').hidden = !entries.source && !entries.destination;
        element('transfer-fields').hidden = !comparing;
        results.replaceChildren();
        if (!entries.source && !entries.destination) return;
        results.append(make('p', 'Kaartwaarden ophalen…'));
        const options = { origin: origin.value, oldDepth: oldDepth.value, newDepth: newDepth.value };
        const [source, destination] = await Promise.all([
            inspect(entries.source, 'source', options, current),
            inspect(entries.destination, 'destination', options, current),
        ]);
        if (!current()) return;
        const comparison = make('div', '', 'transfer-comparison');
        comparison.append(show(source, 'source'), show(destination, 'destination'));
        results.replaceChildren(comparison);
        if (comparing && source?.fields && destination?.fields) {
            for (const [select, previous] of [[oldDepth, true], [newDepth, false]]) {
                select.closest('label').hidden = ![source, destination].some(result => result.fields.old === previous);
            }
        } else {
            for (const select of [oldDepth, newDepth]) select.closest('label').hidden = false;
        }
        if (!entries.source || !entries.destination) return;
        results.append(make('h3', 'Nog te controleren'));
        const list = make('ul');
        const checks = ['Kwaliteit van de partij en het beschikbare bewijsmiddel.',
            'Vooronderzoek en lokale voorwaarden op de herkomst- en bestemmingslocatie.'];
        if (origin.value === 'unknown') checks.push('Of de herkomst binnen het aangewezen bodembeheergebied ligt.');
        if (use.value === 'unknown') checks.push('Het gebruik van de bestemming.');
        if (use.value === 'sensitive') checks.push('Aanvullende regels voor dit gebruik, waaronder eventuele loodeisen.');
        if (source?.fields && destination?.fields && source.fields.old !== destination.fields.old) {
            checks.push('De diepte-intervallen van beide bronkaarten voor de voorgenomen ontgraving en toepassing.');
        }
        list.append(...checks.map(text => make('li', text)));
        results.append(list);
    }

    element('pick-source').addEventListener('click', () => choose('source'));
    element('pick-destination').addEventListener('click', () => choose('destination'));
    element('clear-transfer').addEventListener('click', () => {
        entries.source = undefined;
        entries.destination = undefined;
        for (const marker of Object.values(markers)) marker.remove();
        setPickMode(undefined);
        instruction.textContent = 'Wijs herkomst en bestemming aan of gebruik de zoekbalk.';
        render();
    });
    for (const field of [origin, use, oldDepth, newDepth]) field.addEventListener('change', render);
    return { select };
}
