import { depths, earlierDepthLabel, earlierDepths, excavationNotes, themes } from './policy.js?v=13';
import { fieldForDepth, zoneForDepth } from './current-policy.js?v=27';
import { applicationOutcome } from './application-filter.js?v=22';
import { applicationGuidance } from './application-guidance.js?v=19';
import { mapUsesNew, transitionStatus } from './transition.js?v=27';

export const transferRoles = {
    source: { label: 'Herkomst', color: '#82368b' },
    destination: { label: 'Bestemming', color: '#006847' },
};
const classes = ['Landbouw/natuur', 'Wonen', 'Industrie'];
const links = {
    evidence: { label: 'IPLO · Milieuverklaring bodemkwaliteit', url: 'https://iplo.nl/thema/bodem/regelgeving/hergebruik-bouwstoffen-grond-of-baggerspecie/milieuverklaring-bodemkwaliteit/' },
    pfas: { label: 'IPLO · PFAS bij toepassen', url: 'https://iplo.nl/thema/bodem/regelgeving/hergebruik-bouwstoffen-grond-of-baggerspecie/kwaliteitseisen-toepassen-grond-baggerspecie/handelingskader-pfas/handelingskader-toepassingswaarden-toepassingen/' },
    check: { label: 'Omgevingsloket · Vergunningcheck', url: 'https://omgevingswet.overheid.nl/checken' },
    rules: { label: 'Regels op de kaart', url: 'https://omgevingswet.overheid.nl/regels-op-de-kaart/' },
};
const formatVolume = new Intl.NumberFormat('nl-NL', { maximumSignificantDigits: 12 });

const position = ({ lng, lat }) => [lng, lat];
const mapValue = (properties, field) => typeof properties[field] === 'string' ? properties[field].trim() : undefined;
const coordinates = ({ lng, lat }) => lat.toFixed(5) + ', ' + lng.toFixed(5);

function fieldForSource(old, depth) {
    return (old ? 'BKK_O' : 'Ontgr') + depth;
}

export function compareTransfer(source, destination, options) {
    const expected = source?.hits?.length === 1 ? mapValue(source.hits[0].properties, source.field) : undefined;
    const quality = options.quality === 'map' ? expected : options.quality;
    const knownQuality = classes.includes(quality);
    const basis = options.quality === 'map' ? 'Verwachte klasse uit de ontgravingskaart' : 'Opgegeven aangetoonde partijklasse';
    const result = { quality: knownQuality ? quality : undefined, basis };
    if (!knownQuality) {
        const description = expected?.includes('partijkeuring noodzakelijk') && options.quality === 'map'
            ? 'De ontgravingskaart vermeldt dat een partijkeuring nodig is. Vergelijk opnieuw zodra de partijklasse is aangetoond.'
            : 'Voor de vergelijking is één bekende partijklasse nodig. Kies een aangetoonde klasse zodra die beschikbaar is.';
        return { ...result, status: 'unknown', title: 'Partijklasse ontbreekt', description };
    }
    if (destination?.hits?.length !== 1) return {
        ...result, status: 'unknown', title: 'Toepassingseis niet eenduidig',
        description: destination?.hits?.length > 1
            ? 'Op het gekozen punt overlappen meerdere kaartvlakken. Kies een punt binnen één vlak of controleer de bron.'
            : 'De viewer heeft hier geen kaartvlak voor de gekozen bodemlaag. Controleer de regels en gegevens voor de bestemming.',
    };

    const { properties } = destination.hits[0];
    const requirement = mapValue(properties, destination.field);
    const outcome = applicationOutcome(properties, destination.theme, destination.depth, quality);
    const legacyMap = mapValue(properties, 'BKK_T' + destination.depth);
    const localLegacy = destination.old && (requirement !== legacyMap || outcome === 'conditions');
    if (outcome === 'unknown') return {
        ...result, requirement, status: 'unknown', title: 'Toepassingseis handmatig beoordelen',
        description: 'De kaartwaarde geeft geen reguliere kwaliteitseis voor deze vergelijking. Raadpleeg de bron voor de bestemming.',
    };
    if (outcome === 'stricter') return {
        ...result, requirement, status: 'stricter', title: 'De kaart toont een strengere toepassingseis',
        description: 'De gebruikte partijklasse is ruimer dan de getoonde kaartwaarde voor de bestemming. Controleer de daar geldende eis en eventuele uitzonderingen.',
    };
    if ((localLegacy && options.origin !== 'inside') || (!destination.old && options.origin === 'unknown')) return {
        ...result, requirement, status: 'conditions',
        title: options.origin === 'outside' ? 'Lokale eis voor deze herkomst controleren' : 'Controleer eerst de herkomstvoorwaarde',
        description: options.origin === 'outside'
            ? 'De nota noemt een lokale toepassingseis. Controleer welke eis geldt voor grond van buiten het aangewezen bodembeheergebied.'
            : 'Bevestig welk bodembeheergebied voor de bestemming geldt en of de partij daaruit afkomstig is.',
    };
    if (outcome === 'conditions' || localLegacy || destination.theme.source === 'toepassing-maatwerk' && options.origin === 'inside'
        || options.use === 'sensitive') return {
        ...result, requirement, status: 'conditions', title: 'Voorwaarden van toepassing',
        description: 'De kaart geeft aanleiding om de voorwaarden voor herkomst, gebruik of lokaal maatwerk te controleren. De bronverwijzing staat bij de bestemming.',
    };
    return {
        ...result, requirement, status: 'match', title: 'Klasse past bij de getoonde kaartwaarde',
        description: 'De gebruikte partijklasse voldoet bij een vergelijking van de klassen. Loop ook de aandachtspunten en het bewijsmiddel na.',
    };
}

export function installTransfer({ element, make, map, areaData }, { setPickMode, checkSignals, checkAttention }) {
    const results = element('transfer-results');
    const instruction = element('transfer-help');
    const origin = element('transfer-origin');
    const use = element('transfer-use');
    const quality = element('transfer-quality');
    const volume = element('transfer-volume');
    const print = element('transfer-print');
    const entries = { source: undefined, destination: undefined };
    const roles = Object.keys(transferRoles);
    const depthSelect = Object.fromEntries(roles.map(role => [role, element('transfer-' + role + '-depth')]));
    const markers = {};
    let revision = 0;
    let active = false;
    let report;

    function link({ label, url }) {
        const anchor = make('a', label);
        anchor.href = url;
        anchor.target = '_blank';
        anchor.rel = 'noopener';
        return anchor;
    }

    function showStep(step) {
        for (const id of [...roles, 'compare']) {
            const item = element('transfer-step-' + id);
            if (id === step) item.setAttribute('aria-current', 'step');
            else item.removeAttribute('aria-current');
        }
    }

    function choose(role) {
        setPickMode(role);
        showStep(role);
        instruction.textContent = role === 'source'
            ? 'Klik op de herkomstlocatie of kies die via de zoekbalk.'
            : 'Klik op de bestemmingslocatie of kies die via de zoekbalk.';
    }

    function setActive(next) {
        active = next;
        for (const marker of Object.values(markers)) {
            if (next) marker.addTo(map);
            else marker.remove();
        }
    }

    function select(role, latlng, name) {
        const entry = { latlng, name: name ?? coordinates(latlng) };
        entries[role] = entry;
        markers[role]?.remove();
        const { label, color } = transferRoles[role];
        markers[role] = L.circleMarker(latlng, {
            pane: 'work-area', radius: 8, color: '#fff', weight: 2.5, fillColor: color,
            fillOpacity: 1, interactive: false,
        }).bindTooltip(label, { permanent: true, direction: role === 'source' ? 'left' : 'right', className: 'transfer-label' });
        if (active) markers[role].addTo(map);
        entry.checks = make('div');
        entry.checks.append(make('div'), make('div'));
        const current = () => entries[role] === entry;
        entry.checkPromise = Promise.all([
            checkSignals(entry.checks.children[0], undefined, position(latlng), current),
            checkAttention(entry.checks.children[1], undefined, position(latlng), current),
        ]);
        if (entries.source && entries.destination) instruction.textContent = 'Kies de bodemlagen en vul de gegevens over de partij in.';
        else instruction.textContent = role === 'source' ? 'Kies nu de bestemming.' : 'Kies ook de herkomst.';
        render();
    }

    function updateDepth(role, old) {
        const field = depthSelect[role];
        const available = old ? earlierDepths : depths;
        const previous = field.value;
        if (field.dataset.policy !== String(old)) {
            field.replaceChildren(...Object.entries(available).map(([id, label]) => new Option(label, id)));
            field.value = Object.hasOwn(available, previous) ? previous : previous === 'TL' && old ? 'OG' : 'BG';
            field.dataset.policy = String(old);
        }
        return field.value;
    }

    async function inspect(entry, role, options, current) {
        if (!entry) return undefined;
        const point = position(entry.latlng);
        try {
            const municipalities = await areaData('gemeenten');
            if (!current()) return undefined;
            const matches = municipalities.index.at(point);
            if (matches.length !== 1) return { entry, message: matches.length
                ? 'Kies een punt binnen één gemeente.' : 'Buiten het kaartgebied van deze viewer.' };

            const municipality = matches[0].properties;
            const policy = transitionStatus(municipality.code);
            const isSource = role === 'source';
            const old = !mapUsesNew(policy.state, isSource ? 'ontgraving' : 'toepassing');
            const depth = updateDepth(role, old);
            const useMaatwerk = options.origin === 'inside';
            const theme = themes[isSource ? (old ? 'ontgraving-oud' : 'ontgraving') : (old ? 'toepassing-oud' : 'toepassing-maatwerk')];
            const dataset = isSource || old || useMaatwerk ? theme.source : 'toepassing-generiek';
            const policyLabel = old ? 'Beleidskaart 2015–2026'
                : isSource ? 'Nieuw beleid (2026)'
                : useMaatwerk ? 'Nieuw beleid (2026) · maatwerk' : 'Nieuw beleid (2026) · landelijk uitgangspunt';
            const result = { entry, municipality, theme, old, depth, policyLabel, layer: (old ? earlierDepths : depths)[depth] };
            try {
                const data = await areaData(dataset);
                const hits = data.index.at(point);
                result.hits = hits;
                result.field = isSource ? fieldForSource(old, depth) : fieldForDepth(theme, depth);
                if (old && hits.length) result.layer = [...new Set(hits.map(hit => earlierDepthLabel(depth, hit.properties)))].join(' / ');
            } catch (error) {
                if (current()) console.error(error);
                result.message = 'Kaartbron kon niet worden geladen.';
            }
            return result;
        } catch (error) {
            if (!current()) return undefined;
            console.error(error);
            return { entry, message: 'Gemeentegrenzen konden niet worden geladen.' };
        }
    }

    function locationCard(result, role, options) {
        const { label } = transferRoles[role];
        const group = make('section', '', 'transfer-location');
        group.dataset.role = role;
        group.append(make('h3', label));
        if (!result) {
            group.append(make('p', 'Kies de ' + label.toLowerCase() + ' op de kaart.'));
            return group;
        }
        const { entry, hits, depth, old } = result;
        const showOnMap = make('button', 'Toon op kaart', 'small-action');
        showOnMap.type = 'button';
        showOnMap.setAttribute('aria-label', label + ' tonen op de kaart');
        showOnMap.addEventListener('click', () => map.setView(entry.latlng, Math.max(map.getZoom(), 15), { animate: false }));
        group.firstElementChild.append(showOnMap);
        group.append(make('p', entry.name, 'selected-layer-name'));
        if (entry.name !== coordinates(entry.latlng)) group.append(make('p', coordinates(entry.latlng), 'help'));
        if (result.municipality) group.append(make('p', result.municipality.naam + ' · ' + result.policyLabel));
        if (result.message) group.append(make('p', result.message, 'warning'));
        if (!hits) return group;
        const list = make('dl', '', 'selected-layer-fields');
        const field = (name, value) => {
            if (!value) return;
            list.append(make('dt', name), make('dd', value));
        };
        const values = property => [...new Set(hits.map(({ properties }) =>
            typeof property === 'string' ? properties[property] : property(properties)).filter(Boolean))].join(' / ');
        field('Bodemlaag', result.layer);
        field('Bodemzone', values(properties => zoneForDepth(properties, depth)));
        if (role === 'source') field('Verwachte ontgravingsklasse', values(result.field) || 'Geen kaartwaarde');
        else {
            field(old ? 'Toepassingseis volgens nota' : 'Toepassingseis op de kaart', values(result.field) || 'Geen kaartwaarde');
            if (old) field('Toepassing op de eerdere kaart', values('BKK_T' + depth));
            field('Ontvangende bodemkwaliteit', values('Ontvang' + depth));
            field('Bodemfunctieklasse', values('BFK'));
        }
        group.append(list);
        if (hits.length > 1) group.append(make('p', 'Meerdere kaartvlakken raken dit punt.', 'warning'));
        if (role === 'destination') {
            const references = new Map(hits.map(({ properties }) => {
                const guidance = applicationGuidance(properties, result.theme, depth, options.origin);
                return [guidance.source.url + guidance.source.label, guidance];
            }));
            for (const { description, source } of references.values()) {
                if (description) group.append(make('p', description));
                const reference = make('p');
                reference.append(link(source));
                group.append(reference);
            }
        } else if (!old) {
            const notes = new Set(hits.map(({ properties }) => excavationNotes[properties.ZONE_BG?.split('.')[0]]).filter(Boolean));
            for (const note of notes) group.append(make('p', note, 'warning'));
        }
        return group;
    }

    function summary(result, options) {
        const section = make('section', '', 'transfer-summary');
        section.dataset.outcome = result.status;
        section.append(make('h3', result.title), make('p', result.description));
        const values = make('dl', '', 'selected-layer-fields');
        const items = [
            ['Partij voor de vergelijking', result.quality ? result.quality + ' · ' + result.basis.toLowerCase() : 'Nog te bepalen'],
            ['Eis op de bestemmingskaart', result.requirement ?? 'Nog te bepalen'],
            ['Herkomst', origin.selectedOptions[0].label],
            ['Gebruik van de bestemming', use.selectedOptions[0].label],
        ];
        if (options.volume > 0) items.push(['Hoeveelheid grond', formatVolume.format(options.volume) + ' m³']);
        const distance = map.distance(entries.source.latlng, entries.destination.latlng);
        const length = distance < 1000 ? Math.round(distance) + ' m' : formatVolume.format(Math.round(distance / 100) / 10) + ' km';
        items.push(['Afstand hemelsbreed', length]);
        for (const [label, value] of items) values.append(make('dt', label), make('dd', value));
        section.append(values);
        return section;
    }

    function actionList(source, destination, options) {
        const section = make('section', '', 'transfer-follow-up');
        section.append(make('h3', 'Te controleren vóór uitvoering'));
        const list = make('ul', '', 'transfer-check-list');
        function add(text, reference) {
            const item = make('li', text);
            if (reference) item.append(' ', link(reference));
            list.append(item);
        }
        add(options.quality === 'map'
            ? 'Controleer met vooronderzoek of de bodemkwaliteitskaart als basis voor de milieuverklaring kan dienen, of dat onderzoek nodig is.'
            : 'Controleer of de milieuverklaring betrekking heeft op deze partij en of de voor de bestemming relevante stoffen zijn beoordeeld.', links.evidence);
        if (options.origin === 'unknown') add('Stel het aangewezen bodembeheergebied voor de bestemming vast en controleer of de partij daaruit komt.', links.rules);
        if (options.use === 'unknown') add('Bepaal het gebruik van de bestemming. Kies het gevoelige gebruik als het om een onverharde kinderspeelplaats of moestuincomplex gaat.');
        if (options.use === 'sensitive') add('Controleer de aanvullende regels voor dit gebruik, waaronder eventuele loodeisen.', links.rules);
        if (source?.layer && destination?.layer && source.layer !== destination.layer) add('Controleer of de opgegeven ontgravingsdiepte en de laag van toepassing kloppen voor het geplande werk.');
        if (options.quality !== 'map' && source?.message) add('Controleer de herkomstlocatie in de lokale brongegevens. De vergelijking gebruikt de opgegeven partijklasse.');
        add('Controleer de toepasselijke PFAS-eisen en of de beschikbare gegevens die stoffen dekken.', links.pfas);
        add('Controleer de regels en eventuele meld-, informatie- of vergunningplicht voor zowel graven als toepassen.', links.check);
        section.append(list);
        return section;
    }

    async function render() {
        const run = ++revision;
        const current = () => revision === run;
        const comparing = Boolean(entries.source && entries.destination);
        const fields = element('transfer-fields');
        report = undefined;
        print.disabled = true;
        showStep(comparing ? 'compare' : entries.source ? 'destination' : 'source');
        element('clear-transfer').hidden = !entries.source && !entries.destination;
        fields.hidden = !comparing;
        results.replaceChildren();
        if (!entries.source && !entries.destination) return;
        const loading = make('p', 'Kaartwaarden ophalen…');
        loading.setAttribute('role', 'status');
        results.append(loading);
        const options = { origin: origin.value, use: use.value, quality: quality.value, volume: volume.valueAsNumber };
        const [source, destination] = await Promise.all([
            inspect(entries.source, 'source', options, current),
            inspect(entries.destination, 'destination', options, current),
        ]);
        if (!current()) return;
        depthSelect.source.disabled = source?.depth === undefined;
        depthSelect.destination.disabled = destination?.depth === undefined;
        const cards = make('div', '', 'transfer-comparison');
        cards.append(locationCard(source, 'source', options), locationCard(destination, 'destination', options));
        results.replaceChildren(cards);
        if (!comparing) return;
        const indication = compareTransfer(source, destination, options);
        const conclusion = summary(indication, options);
        conclusion.setAttribute('aria-live', 'polite');
        results.prepend(conclusion);
        results.append(actionList(source, destination, options));
        const checks = make('section', '', 'transfer-follow-up');
        checks.append(make('h3', 'Kaartsignalen bij herkomst en bestemming'));
        const counts = [];
        for (const role of roles) {
            const entry = entries[role];
            const detail = make('details', '', 'result-details');
            const label = make('summary', transferRoles[role].label + ' · bronnen controleren…');
            detail.append(label, entry.checks);
            checks.append(detail);
            counts.push(entry.checkPromise.then(sources => {
                if (!current()) return undefined;
                const summaries = sources.flat().filter(Boolean);
                const hits = summaries.filter(item => item.hits?.length || item.nearest).length;
                const errors = summaries.filter(item => !item.hits || item.distanceUnavailable).length;
                const description = hits ? hits + (hits === 1 ? ' kaartlaag met aandachtspunt' : ' kaartlagen met aandachtspunten')
                    : errors === summaries.length ? 'Controle niet beschikbaar' : 'Geen treffers in geraadpleegde bronnen';
                label.textContent = transferRoles[role].label + ' · ' + description +
                    (errors ? ' · ' + errors + (errors === 1 ? ' bron niet volledig gecontroleerd' : ' bronnen niet volledig gecontroleerd') : '');
                detail.open = Boolean(hits || errors);
                return { hits, errors };
            }));
        }
        results.append(checks);
        const found = await Promise.all(counts);
        if (!current()) return;
        const affected = roles.filter((role, index) => found[index]?.hits)
            .map(role => transferRoles[role].label.toLowerCase());
        if (affected.length) conclusion.append(make('p', 'Bekijk de kaarttreffers bij ' + affected.join(' en ') + '.', 'warning'));
        if (found.some(item => item?.errors)) conclusion.append(make('p', 'Een of meer kaartbronnen zijn niet volledig gecontroleerd.', 'warning'));
        report = { points: Object.fromEntries(roles.map(role => [role, entries[role].latlng])), results };
        print.disabled = false;
    }

    element('pick-source').addEventListener('click', () => choose('source'));
    element('pick-destination').addEventListener('click', () => choose('destination'));
    element('transfer-fit').addEventListener('click', () => {
        if (!entries.source || !entries.destination) return;
        map.fitBounds(roles.map(role => entries[role].latlng), { padding: [50, 50], maxZoom: 17 });
    });
    element('clear-transfer').addEventListener('click', () => {
        for (const role of roles) {
            entries[role] = undefined;
            markers[role]?.remove();
            delete markers[role];
        }
        for (const field of [origin, use, quality, ...Object.values(depthSelect)]) field.selectedIndex = 0;
        volume.value = '';
        setPickMode(undefined);
        instruction.textContent = 'Wijs herkomst en bestemming aan of gebruik de zoekbalk.';
        render();
    });
    for (const field of [origin, use, quality, volume, ...Object.values(depthSelect)]) field.addEventListener('change', render);
    return { select, setActive, getReport: () => active && report };
}
