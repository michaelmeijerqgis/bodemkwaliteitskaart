import { depths, earlierDepthLabel, earlierDepths, excavationNotes, themes } from './policy.js?v=13';
import { fieldForDepth, loadPolicyView, zoneForDepth } from './current-policy.js?v=34';
import { applicationOutcome, applicationOutcomes } from './application-filter.js?v=22';
import { applicationGuidance } from './application-guidance.js?v=19';
import { mapUsesNew, transitionStatus } from './transition.js?v=27';
import { resolveTransferOrigin } from './transfer-origin.js?v=36';
import { labHeaders, labValues, sadObject, sadSource, searchSoil } from './bro-soil.js?v=37';
import { assessBroStudies, assessmentSource, correctionSource, localProofSource } from './bro-assessment.js?v=37';
import { areaCoverage, geometryBounds, polygonArea, summarizeArea } from './area.js?v=20';

export const transferRoles = {
    source: { label: 'Herkomstlocatie', color: '#82368b' },
    destination: { label: 'Toepassingslocatie', color: '#006847' },
};
const roles = Object.keys(transferRoles);
const classes = ['Landbouw/natuur', 'Wonen', 'Industrie'];
const links = {
    excavation: ['IPLO · Toepassingsbereik, melding en informatieplicht bij graven', 'https://iplo.nl/regelgeving/regels-voor-activiteiten/overzicht-regels-graven-bodem-paragraaf-4-119-bal/toepassingsbereik-melding-gegevens-en-bescheiden/'],
    small: ['IPLO · Kleinschalig graven', 'https://iplo.nl/thema/bodem/regelgeving/omgevingswet/wetsinstrumenten/omgevingsplan/kleinschalig-graven-in-de-bodem-tot-25-m3/'],
    investigation: ['IPLO · Voorafgaand bodemonderzoek', 'https://iplo.nl/regelgeving/regels-voor-activiteiten/bodemmodules/voorafgaand-bodemonderzoek/'],
    application: ['IPLO · Melden en gegevens aanleveren bij toepassen', 'https://iplo.nl/regelgeving/regels-voor-activiteiten/toepassen-grond-baggerspecie/toepassingsbereik-melding-en-gegevens/'],
    quality: ['IPLO · Kwaliteitseisen op de landbodem', 'https://iplo.nl/thema/bodem/regelgeving/hergebruik-bouwstoffen-grond-of-baggerspecie/kwaliteitseisen-toepassen-grond-baggerspecie/kwaliteitseisen-toepassen-grond-baggerspecie/'],
    evidence: ['IPLO · Milieuverklaring bodemkwaliteit', 'https://iplo.nl/thema/bodem/regelgeving/hergebruik-bouwstoffen-grond-of-baggerspecie/milieuverklaring-bodemkwaliteit/'],
    pfas: ['IPLO · PFAS bij toepassen', 'https://iplo.nl/thema/bodem/regelgeving/hergebruik-bouwstoffen-grond-of-baggerspecie/kwaliteitseisen-toepassen-grond-baggerspecie/handelingskader-pfas/handelingskader-toepassingswaarden-toepassingen/'],
    check: ['Omgevingsloket · Vergunningcheck', 'https://omgevingswet.overheid.nl/checken'],
    rules: ['Omgevingsloket · Regels op de kaart', 'https://omgevingswet.overheid.nl/regels-op-de-kaart/'],
};
const format = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 2 });
const areaText = area => format.format(area) + ' m²';
const distinct = values => [...new Set(values.filter(Boolean))];
const mapValue = (properties, field) => typeof properties[field] === 'string' ? properties[field].trim() : '';

function compareZone(item, quality, options) {
    if (!item.field) return 'unknown';
    const { properties } = item.feature;
    const localLegacy = item.theme.earlier && item.labels[2] !== mapValue(properties, 'BKK_T' + item.depth);
    if (localLegacy && options.origin !== 'inside') return 'unknown';
    const outcome = applicationOutcome(properties, item.theme, item.depth, quality);
    if (outcome !== 'match') return outcome;
    if (localLegacy || (!item.theme.earlier && options.origin !== 'outside')) return 'conditions';
    return 'match';
}

export function compareTransfer(source, destination, options) {
    const expected = distinct((source?.values ?? []).map(item => item.labels[2]));
    const oneClass = source?.complete && expected.length === 1;
    const quality = options.quality === 'map' ? (oneClass ? expected[0] : undefined) : options.quality;
    const result = {
        quality: classes.includes(quality) ? quality : undefined,
        basis: options.quality === 'map' ? 'Verwachte klasse uit de ontgravingskaart' : 'Opgegeven aangetoonde partijklasse',
        requirements: distinct((destination?.values ?? []).map(item => item.labels[2])),
    };
    if (!result.quality) return {
        ...result, status: 'unknown', title: 'Partijklasse voor vergelijking ontbreekt',
        description: expected.some(value => value.includes('partijkeuring noodzakelijk')) && options.quality === 'map'
            ? 'De ontgravingskaart vermeldt bij een deel van de herkomst een partijkeuring. Vergelijk met de aangetoonde partijklasse.'
            : 'Vergelijk met een aangetoonde partijklasse als het herkomstvak meerdere, onbekende of onvolledig gedekte kaartklassen heeft.',
    };
    const outcomes = (destination?.values ?? []).map(item => compareZone(item, quality, options));
    if (outcomes.includes('stricter')) return {
        ...result, status: 'stricter', title: 'Strengere toepassingseis op de kaart',
        description: 'Voor ten minste een deel van de toepassingslocatie toont de kaart een strengere kwaliteitseis dan de gekozen partijklasse. Bekijk de zones en controleer eventuele uitzonderingen.',
    };
    if (!destination?.complete || outcomes.includes('unknown')) return {
        ...result, status: 'unknown', title: 'Toepassingseis handmatig beoordelen',
        description: 'Voor een deel van het werkvak ontbreekt een reguliere, vergelijkbare toepassingseis. Bekijk de kaartdekking en de regels voor die zones.',
    };
    if (outcomes.includes('conditions')) return {
        ...result, status: 'conditions', title: 'Voorwaarden van toepassing',
        description: 'Controleer de voorwaarden voor de betreffende zones, de herkomst en het beoogde gebruik. De bronverwijzingen staan bij de toepassingslocatie.',
    };
    return {
        ...result, status: 'match', title: 'Klasse past bij de getoonde kaartwaarden',
        description: 'De gebruikte partijklasse past bij de kaartwaarden in het toepassingsvak. Loop ook het bewijsmiddel en de regels voor beide locaties na.',
    };
}

export function installTransfer({ element, make, map, areaData }, { cancelAreaPick, checkSignals, checkAttention, parcelAttribution }) {
    const results = element('transfer-results');
    const instruction = element('transfer-help');
    const quality = element('transfer-quality');
    const volume = element('transfer-volume');
    const excavationVolume = element('transfer-excavation-volume');
    const project = element('transfer-project');
    const reportButtons = ['transfer-print', 'transfer-preview', 'transfer-download', 'transfer-word'].map(element);
    const excel = element('transfer-excel');
    let broRequest;
    const clip = globalThis.polygonClipping;
    const entries = {};
    let revision = 0;
    let active = false;
    let report;
    let step = 'locations';
    let running = false;
    let hasParcelAttribution = false;
    const steps = ['locations', 'input', 'review'];

    function link([label, url]) {
        const anchor = make('a', label);
        anchor.href = url;
        anchor.target = '_blank';
        anchor.rel = 'noopener';
        return anchor;
    }

    function canContinue() {
        return Boolean(entries.source && entries.destination);
    }

    function updateNavigation() {
        const ready = canContinue();
        element('transfer-next').disabled = !ready;
        element('transfer-fit-locations').hidden = !ready;
        element('transfer-step-input').disabled = !ready;
        element('transfer-step-review').disabled = !running && !report;
        element('transfer-run').disabled = !ready || running;
        element('clear-transfer').disabled = !entries.source && !entries.destination && !project.value.trim();
    }

    function goToStep(next, { focus = false } = {}) {
        if ((next === 'input' && !canContinue()) || (next === 'review' && !running && !report)) return;
        if (next !== 'locations') cancelAreaPick();
        if (next === 'locations' && step !== next) updateLocations();
        step = next;
        for (const id of steps) {
            const button = element('transfer-step-' + id);
            const current = id === next;
            if (current) button.setAttribute('aria-current', 'step');
            else button.removeAttribute('aria-current');
            element('transfer-' + id).hidden = !current;
            element('transfer-footer-' + id).hidden = !current;
        }
        element('transfer-workflow').scrollTop = 0;
        if (focus) element('transfer-step-' + next).focus();
    }

    function selectionText(entry) {
        if (!entry) return 'Nog geen gebied geselecteerd';
        return (entry.parcelLabel ? 'Perceel ' + entry.parcelLabel : 'Ingetekend werkvak') + ' · ' + areaText(entry.area);
    }

    function updateLocations() {
        for (const role of roles) {
            element('transfer-' + role + '-selection').textContent = selectionText(entries[role]);
            element('clear-' + role).hidden = !entries[role];
        }
        element('transfer-input-recap').textContent = roles
            .map(role => transferRoles[role].label + ' · ' + selectionText(entries[role])).join('\n');
        instruction.textContent = canContinue() ? 'Beide locaties zijn geselecteerd. Ga verder naar Gegevens.'
            : 'Kies voor beide locaties een perceel of teken een werkvak op de kaart.';
        updateNavigation();
    }

    function beginSelection(role, type) {
        instruction.textContent = type === 'parcel'
            ? 'Klik binnen een kadastraal perceel voor de ' + transferRoles[role].label.toLowerCase() + '.'
            : 'Klik langs de grens van de ' + transferRoles[role].label.toLowerCase() + ' en kies daarna Gebied afronden.';
        instruction.scrollIntoView({ block: 'nearest' });
    }

    function updateParcelAttribution() {
        const visible = active && roles.some(role => entries[role]?.parcelLabel);
        if (visible === hasParcelAttribution) return;
        hasParcelAttribution = visible;
        if (visible) map.attributionControl.addAttribution(parcelAttribution);
        else map.attributionControl.removeAttribution(parcelAttribution);
    }

    function setActive(next) {
        active = next;
        for (const { layer } of Object.values(entries)) {
            if (next) layer.addTo(map);
            else layer.remove();
        }
        updateParcelAttribution();
        if (next) updateLocations();
    }

    function select(role, geometry, parcelLabel) {
        const { label, color } = transferRoles[role];
        const layer = L.geoJSON(geometry, { pane: 'work-area', interactive: false,
            style: { color, weight: 3, fillOpacity: 0.11 },
        }).bindTooltip(label, { permanent: true, className: 'transfer-label' });
        const entry = { geometry, layer, parcelLabel, area: polygonArea(geometry), checks: make('div') };
        entries[role]?.layer.remove();
        entries[role] = entry;
        if (active) layer.addTo(map);
        entry.checks.append(make('div'), make('div'));
        const current = () => entries[role] === entry;
        const kind = role === 'source' ? 'ontgraving' : 'toepassing';
        if (!element('transfer-' + role + '-depth').options.length) updateDepth(role, true);
        entry.municipalities = areaData('gemeenten').then(data => {
            const matches = areaCoverage(data, geometry, clip);
            if (current()) {
                const onlyOld = !matches.some(({ properties }) =>
                    mapUsesNew(transitionStatus(properties.code).state, kind));
                updateDepth(role, onlyOld);
            }
            return matches;
        }).catch(error => {
            if (current()) console.error(error);
        });
        entry.checkPromise = Promise.all([
            checkSignals(entry.checks.children[0], geometry, undefined, current),
            checkAttention(entry.checks.children[1], geometry, undefined, current),
        ]);
        invalidateReport();
        updateParcelAttribution();
        updateLocations();
        return canContinue();
    }

    function updateDepth(role, old) {
        const field = element('transfer-' + role + '-depth');
        const available = old ? earlierDepths : depths;
        const previous = field.value;
        if (field.dataset.policy !== String(old)) {
            field.replaceChildren(...Object.entries(available).map(([id, label]) => new Option(label, id)),
                new Option('Alle beschikbare bodemlagen', 'all'));
            field.value = previous === 'all' || Object.hasOwn(available, previous)
                ? previous : previous === 'TL' && old ? 'OG' : 'BG';
            field.dataset.policy = String(old);
        }
        return field.value;
    }

    async function inspect(entry, role, options, current) {
        if (!entry) return undefined;
        const { geometry } = entry;
        let names;
        try {
            const municipalities = await entry.municipalities;
            if (!current()) return undefined;
            if (!municipalities) return { entry, message: 'Gemeentegrenzen konden niet worden geladen.' };
            names = distinct(municipalities.map(feature => feature.properties.naam));
            if (!municipalities.length) return { entry, names, message: 'Dit werkvak valt buiten het kaartgebied van deze viewer.' };
            const coveredGeometry = { type: 'MultiPolygon', coordinates: clip.union(...municipalities.map(feature => feature.geometry.coordinates)) };
            const source = role === 'source';
            const maatwerk = options.origin === 'inside';
            const data = await loadPolicyView(source ? 'ontgraving' : 'toepassing', areaData, undefined, {
                bounds: geometryBounds(geometry), newerSource: !source && !maatwerk ? 'toepassing-generiek' : undefined,
            });
            if (!current()) return undefined;
            const selection = element('transfer-' + role + '-depth').value;
            const features = areaCoverage(data, coveredGeometry, clip);
            const values = features.flatMap(feature => {
                const { properties } = feature;
                const theme = themes[properties.policyTheme];
                const selected = selection === 'all' ? Object.keys(theme.earlier ? earlierDepths : depths) : [selection];
                return selected.map(depth => {
                    const field = fieldForDepth(theme, depth);
                    const layer = theme.earlier && field ? earlierDepthLabel(depth, properties) : depths[depth];
                    const basis = theme.earlier ? 'Beleidskaart 2015–2026' : source ? 'Nieuw beleid (2026)'
                        : 'Nieuw beleid (2026) · ' + (maatwerk ? 'maatwerk' : 'landelijk uitgangspunt');
                    const value = field ? mapValue(properties, field) || 'Onbekend' : 'Geen afzonderlijke tussenlaag';
                    const zone = zoneForDepth(properties, depth) || '—';
                    return { feature, theme, field, depth, labels: [layer, zone, value, basis] };
                });
            });
            const coverage = features.map(feature => ({ feature, labels: ['dekking'] }));
            const { uncovered } = summarizeArea(coverage, geometry, clip);
            const overlap = Object.keys(depths).some(depth => {
                const group = values.filter(item => item.depth === depth);
                return group.length && summarizeArea(group, geometry, clip).overlap > 0.1;
            });
            return { entry, names, selection, values, uncovered, overlap,
                complete: values.length > 0 && uncovered <= 0.1 && values.every(item => item.field),
            };
        } catch (error) {
            if (!current()) return undefined;
            console.error(error);
            return { entry, names, message: 'Kaartdekking en klassen konden voor dit werkvak niet worden berekend.' };
        }
    }

    function lawSection(role, options, checks, bro) {
        const source = role === 'source';
        const section = make('section', '', 'transfer-follow-up');
        section.append(make('h4', source ? 'Regels en controles bij graven' : 'Regels en controles bij toepassen'));
        const list = make('ul', '', 'transfer-check-list');
        function add(title, text, ...references) {
            const item = make('li');
            item.append(make('strong', title), make('p', text));
            if (references.length) {
                const sources = make('p');
                references.forEach((ref, index) => {
                    if (index) sources.append(' · ');
                    sources.append(link(ref));
                });
                item.append(sources);
            }
            list.append(item);
        }

        if (source) {
            const known = options.excavationVolume > 0;
            const large = options.excavationVolume > 25;
            const title = known && !large ? 'Graven tot en met 25 m³ · omgevingsplan'
                : 'Graven boven 25 m³ · Bal § 3.2.21 en § 4.119';
            const text = known && !large
                ? 'Controleer de lokale regels voor kleinschalig graven, in het bijzonder bij een bodemkwaliteit boven de interventiewaarde.'
                : (known ? '' : 'Bepaal eerst het totale te ontgraven bodemvolume. ') +
                    'Controleer bij meer dan 25 m³ het voorafgaand bodemonderzoek en de informatieplicht. Of ook een melding nodig is, hangt af van de aangetoonde bodemkwaliteit en het toepassingsbereik van de regels.';
            add(title, text, ...(known && !large ? [links.small, links.rules] : [links.excavation, links.investigation]));
            if (checks.some(({ hits }) => hits?.length)) add('Treffers in de bronlagen',
                'Controleer de bodemhistorie, onderzoeksgegevens en eventuele maatregelen voor de geplande graafdiepte. Gebruik deze gegevens om te bepalen of de verwachte kaartklasse voor deze partij bruikbaar is.',
                links.investigation);
            if (bro?.assessment.higher) add('Partijkeuring vóór toepassing',
                'De onderzoeksgegevens wijzen op een hogere klasse dan de ontgravingskaart. Laat de partij eerst keuren om de kwaliteit voor toepassing aan te tonen. Is er al een geldige partijkeuring of een onderzoek met een erkende strategie voor deze partij? Controleer of dat als zelfstandig bewijsmiddel geldt. Beoordeel de regels voor het graven afzonderlijk.',
                ['Regionale nota bodembeheer', localProofSource], links.evidence);
            else if (bro?.studies.length) add('Bruikbaarheid van bestaand onderzoek',
                'Controleer of onderzoek, boorpunten, monsterdiepten en stoffenpakket representatief zijn voor de te ontgraven partij. Laat beoordelen of een milieuverklaring op basis van bestaand onderzoek mogelijk is of een partijkeuring nodig is.',
                links.evidence);
            if (!bro?.assessment.higher) add('Kwaliteit van de vrijkomende partij', options.quality === 'map'
                ? 'Ga na of de bodemkwaliteitskaart als grondslag voor een milieuverklaring kan dienen en welk vooronderzoek of aanvullend onderzoek nodig is.'
                : 'Controleer of de milieuverklaring betrekking heeft op deze partij en of de relevante stoffen en deelpartijen zijn beoordeeld.', links.evidence);
        } else {
            add('Functionele toepassing · Bal § 3.2.26 en § 4.124',
                'Controleer of de toepassing functioneel is en of de toe te passen hoeveelheid daarbij past. Beoordeel de melding voor de toepassing en de informatieplicht per partij, inclusief de uitzonderingen.',
                links.application);
            add('Kwaliteit van de partij en lokale toepassingseis',
                'Controleer de kwaliteit van de ontvangende bodem, de bodemfunctie en lokaal maatwerk. Controleer ook het aangewezen bodembeheergebied, de herkomst van de partij en de voorwaarden uit de nota of het omgevingsplan.',
                links.quality, links.rules);
            add('Gevoelig gebruik', 'Controleer bij een onverharde kinderspeelplaats of moestuincomplex de aanvullende lokale eisen, waaronder eventuele loodeisen.', links.rules);
            add('Milieuverklaring en PFAS', 'Controleer het bewijsmiddel voor de partij en de toepasselijke PFAS-eisen.', links.evidence, links.pfas);
        }
        add('Locatiegebonden regels', 'Controleer per ingetekend werkvak de actuele regels en eventuele vergunning-, meld- of informatieplicht. Bekijk de bronnen bij de kaarttreffers hieronder.', links.rules, links.check);
        section.append(list);
        return section;
    }

    function siteCard(result, role, options, comparison, checks, bro) {
        const group = make('section', '', 'transfer-site');
        group.dataset.role = role;
        const title = make('h3', transferRoles[role].label);
        group.append(title);
        if (!result) {
            group.append(make('p', 'Teken dit werkvak in op de kaart.'));
            return group;
        }
        const { entry, values, names, uncovered, overlap } = result;
        const focus = make('button', 'Toon werkvak', 'small-action');
        focus.type = 'button';
        focus.addEventListener('click', () => map.fitBounds(entry.layer.getBounds(), { padding: [30, 30], maxZoom: 18 }));
        title.append(focus);
        group.append(make('p', [names?.join(' / '), selectionText(entry)].filter(Boolean).join(' · ')));
        if (result.message) group.append(make('p', result.message, 'warning'));
        if (values?.length) {
            const source = role === 'source';
            group.append(make('h4', source ? 'Verwachte ontgravingsklasse per zone' : 'Toepassingseis per zone'));
            const tagged = values.map(item => {
                if (source || !comparison?.quality) return item;
                const status = compareZone(item, comparison.quality, options);
                return { ...item, labels: [...item.labels, applicationOutcomes[status].label] };
            });
            const rows = Object.keys(depths).flatMap(depth =>
                summarizeArea(tagged.filter(item => item.depth === depth), entry.geometry, clip).rows);
            const table = make('table', '', 'policy-table transfer-zone-table');
            const head = table.createTHead().insertRow();
            const headers = ['Bodemlaag', 'Bodemzone', source ? 'Klasse' : 'Eis', 'Bronkaart'];
            if (tagged[0].labels.length > 4) headers.push('Vergelijking');
            headers.push('Oppervlakte');
            for (const label of headers) {
                const cell = make('th', label);
                cell.scope = 'col';
                head.append(cell);
            }
            const body = table.createTBody();
            for (const { labels, area } of rows) {
                const row = body.insertRow();
                for (const value of [...labels, areaText(area)]) row.insertCell().textContent = value;
            }
            const scrolling = make('div', '', 'transfer-zone-scroll');
            scrolling.tabIndex = 0;
            scrolling.setAttribute('aria-label', source ? 'Ontgravingsklassen' : 'Toepassingseisen');
            scrolling.append(table);
            group.append(scrolling);
            if (overlap) group.append(make('p', 'Kaartvlakken overlappen. De oppervlakten per zone kunnen elkaar gedeeltelijk overlappen.', 'help'));
            if (source) {
                const notes = distinct(values.filter(item => !item.theme.earlier).map(({ feature }) =>
                    excavationNotes[feature.properties.ZONE_BG?.split('.')[0]]));
                for (const note of notes) group.append(make('p', note, 'warning'));
            } else {
                const basisInfo = make('dl', '', 'selected-layer-fields');
                for (const label of ['Bodemfunctieklasse uit de toepassingsbron', 'Ontvangende bodemkwaliteit']) {
                    const data = distinct(values.map(({ feature, depth }) => mapValue(feature.properties,
                        label.startsWith('Bodemfunctie') ? 'BFK' : 'Ontvang' + depth)));
                    if (data.length) basisInfo.append(make('dt', label), make('dd', data.join(' / ')));
                }
                if (basisInfo.childElementCount) group.append(basisInfo);
                const guidance = values.filter(item => item.field).map(({ feature, theme, depth }) =>
                    applicationGuidance(feature.properties, theme, depth, options.origin));
                const unique = new Map(guidance.map(item => [JSON.stringify(item), item]));
                for (const { description, source: ref } of unique.values()) {
                    if (description) group.append(make('p', description));
                    const row = make('p');
                    row.append(link([ref.label, ref.url]));
                    group.append(row);
                }
            }
        }
        if (uncovered > 0.1) group.append(make('p', 'Geen kaartvlak voor ' + areaText(uncovered) + ' van het werkvak.', 'warning'));
        if (checks) {
            group.append(lawSection(role, options, checks[0].filter(Boolean), bro), entry.checks);
            if (bro) group.append(broSection(bro));
        }
        return group;
    }

    function resultTable(headers, rows, className = '') {
        const table = make('table', '', 'policy-table ' + className);
        const head = table.createTHead().insertRow();
        for (const label of headers) {
            const cell = make('th', label);
            cell.scope = 'col';
            head.append(cell);
        }
        const body = table.createTBody();
        for (const values of rows) {
            const row = body.insertRow();
            for (const value of values) row.insertCell().append(value || '—');
        }
        return table;
    }

    function summary(result, options, source, sourceChecks, destinationChecks, bro) {
        const section = make('section', '', 'transfer-summary');
        section.dataset.outcome = result.status;
        section.append(make('h3', 'Samenvatting grondverzet'), make('p', result.title, 'selected-layer-name'), make('p', result.description));
        const strongest = bro.assessment.evidence[0];
        const broFinding = strongest
            ? (strongest.firm ? 'Hogere klasse dan de kaart' : 'Mogelijk hogere klasse. Controleer het rapport') +
                ' · ' + strongest.label + ' · ' + strongest.field + ' · ' + (strongest.report || strongest.id)
            : bro.error ? 'BRO-bron kon niet worden geraadpleegd'
            : bro.studies.some(item => item.concern) ? 'Onderzoeksconclusie met aandachtspunt'
            : bro.studies.length ? 'Onderzoek beschikbaar. Zie hoofdstuk BRO-bodemonderzoek voor de beoordeling.'
            : 'Geen passend openbaar onderzoek gevonden';
        const items = [
            ['Verwachte ontgravingsklasse', distinct(source?.values?.map(item => item.labels[2]) ?? []).join(' / ') || 'Nog te bepalen'],
            ['Bevinding uit BRO', broFinding],
            ['Vervolg voor toepassing', result.status === 'blocked' ? 'Partijkeuring vóór toepassing' :
                result.quality ? result.quality + ' · ' + result.basis.toLowerCase() : 'Partijklasse aantonen en beoordelen'],
            ['Toepassingseis op de kaart', result.requirements.join(' / ') || 'Nog te bepalen'],
            ['Berekende herkomst', options.originInfo.label + (options.originInfo.areas?.length ? ' · ' + options.originInfo.areas.join(', ') : '')],
        ];
        if (options.excavationVolume > 0) items.push(['Te ontgraven bodemvolume', format.format(options.excavationVolume) + ' m³']);
        if (options.volume > 0) items.push(['Toe te passen hoeveelheid grond', format.format(options.volume) + ' m³']);
        for (const [index, checks] of [sourceChecks, destinationChecks].entries()) {
            const hits = checks.flat().filter(item => item?.hits?.length || item?.nearest);
            if (hits.length) items.push(['Aandachtspunten ' + transferRoles[roles[index]].label.toLowerCase(),
                hits.map(item => item.source.label).join(', ')]);
        }
        section.append(resultTable(['Onderdeel', 'Uitkomst'], items, 'transfer-summary-table'));
        for (const [index, checks] of [sourceChecks, destinationChecks].entries()) {
            const failed = checks.flat().filter(item => item && (!item.hits || item.distanceUnavailable));
            if (failed.length) section.append(make('p', transferRoles[roles[index]].label + ' · broncontrole onvolledig voor ' +
                failed.map(item => item.source.label).join(', '), 'warning'));
        }
        return section;
    }

    function makeLabTable(rows, extraClass) {
        const wrapper = make('div', '', extraClass);
        wrapper.tabIndex = 0;
        wrapper.setAttribute('aria-label', 'BRO-grondanalyses');
        const table = make('table', '', 'policy-table transfer-zone-table');
        const header = table.createTHead().insertRow();
        for (const label of labHeaders) {
            const heading = make('th', label);
            heading.scope = 'col';
            header.append(heading);
        }
        const body = table.createTBody();
        for (const record of rows) {
            const row = body.insertRow();
            for (const value of labValues(record)) row.insertCell().textContent = value;
        }
        wrapper.append(table);
        return wrapper;
    }

    function broSection(bro) {
        const section = make('section', '', 'transfer-follow-up');
        section.dataset.reportPart = 'bro';
        section.append(make('h4', 'BRO-bodemonderzoek bij de herkomst'));
        const rows = bro.studies.flatMap(item => item.rows);
        const status = bro.error ? 'De openbare BRO-bron kon niet worden geraadpleegd.'
            : !bro.studies.length ? 'Geen passend BRO-onderzoek gevonden bij het werkvak.'
            : bro.studies.length + ' geraadpleegd' + (bro.studies.length === 1 ? ' onderzoek' : 'e onderzoeken') +
                ' · ' + rows.length + ' grondanalyses binnen, deels binnen of zonder eenduidige monsterlocatie.';
        section.append(make('p', status));
        if (bro.truncated || bro.failures.length) section.append(make('p',
            'De BRO-controle is onvolledig. ' + (bro.truncated ? 'Alleen de eerste 16 passende onderzoeken zijn opgevraagd. ' : '') +
            (bro.failures.length ? bro.failures.length + ' onderzoeksobject(en) konden niet worden gelezen.' : ''), 'warning'));
        const { evidence, higher } = bro.assessment;
        if (evidence.length) {
            section.append(make('h4', 'Vergelijking met de verwachte ontgravingsklasse'));
            if (higher) section.append(make('p',
                'Partijkeuring vóór toepassing. De kaartklasse en het bestaande bodemonderzoek bieden voor dit werkvak samen onvoldoende grondslag voor toepassing.', 'warning'));
            const container = make('div', '', 'transfer-zone-scroll');
            container.append(resultTable(['Rapport / monster', 'Diepte en ligging', 'BRO-bevinding', 'Kaartklasse'], evidence.map(item => [
                [item.report || item.id, item.sample, item.points].filter(Boolean).join(' · '),
                item.depth + ' · ' + item.fit,
                (item.firm ? 'Hoger dan de kaart' : 'Mogelijk hoger') + ' · ' + item.label + ' · ' + item.field +
                    (item.substance ? ' · gemeten ' + format.format(item.measured) + ' mg/kg ds' : ''),
                item.expected,
            ]), 'transfer-zone-table'));
            section.append(container);
        } else if (bro.studies.length) {
            section.append(make('p', 'Met de beschikbare gegevens is geen hogere klasse dan de kaart aangetoond. Beoordeel het oorspronkelijke rapport en de dekking voor het werkvak.'));
        }
        section.append(make('p', 'De automatische vergelijking gebruikt herleidbare kwaliteitsklassen uit de rapportconclusie en een selectie metalen met voldoende gegevens voor bodemtypecorrectie. Zij geeft een indicatie per stof of monster. De definitieve beoordeling vraagt het volledige stoffenpakket, representatieve monsters, dekking en actualiteit.', 'help'));
        const source = make('p');
        source.append(link(['PDOK · Milieuhygiënisch bodemonderzoek (SAD)', sadSource]), ' · ',
            link(['Regeling bodemkwaliteit 2022 · klassengrenzen', assessmentSource]), ' · ',
            link(['Regeling bodemkwaliteit 2022 · bodemtypecorrectie', correctionSource]), ' · ',
            link(['Regionale nota bodembeheer', localProofSource]));
        section.append(source);
        const records = [...bro.studies, ...(bro.unread ?? [])];
        if (records.length) {
            section.append(make('h4', 'Gevonden onderzoeksrapporten'));
            const container = make('div', '', 'transfer-zone-scroll');
            container.append(resultTable(['Nr. / BRO-ID / rapport', 'Datum', 'Onderzoek', 'Ligging en bevinding'], records.map((item, index) => [
                [String(index + 1), item.id, item.report].filter(Boolean).join(' · '), item.date, item.name,
                item.rows ? [
                    item.overlap ? 'Onderzoekscontour overlapt werkvak' : item.points.length ? 'Meetpunt binnen werkvak' : 'Ligging niet volledig bekend',
                    item.classEvidence?.length ? distinct(item.classEvidence.map(result => result.label)).join(' / ') :
                        item.concern ? 'Aandachtspunt in bronconclusie' : 'Zie bronrapport',
                ].join(' · ') : 'Bronobject niet ingelezen',
            ]), 'transfer-zone-table'));
            section.append(container);
        }
        for (const item of records) {
            const reference = make('p');
            reference.append(link(['Open BRO-bronobject ' + item.id, sadObject(item.id)]));
            section.append(reference);
            if (!item.rows) continue;
            const detail = make('details', '', 'result-details');
            const title = [item.id, item.date, item.name].filter(Boolean).join(' · ');
            detail.append(make('summary', title), make('p', [
                item.report && 'Rapport ' + item.report,
                item.quality,
                item.overlap ? 'Onderzoeksgebied overlapt werkvak' : 'Monster of meetpunt bij werkvak',
                item.rows.length + ' grondanalyses',
                item.review === 'ja' ? 'BRO-registratie in onderzoek' : '',
            ].filter(Boolean).join(' · ')));
            if (item.concern) detail.append(make('p', 'Mogelijke verhoging of vervolgonderzoek volgens de bronconclusie. Controleer waarop de passage betrekking heeft.', 'warning'));
            if (item.conclusion) detail.append(make('p', item.conclusion, 'broker-conclusion'));
            section.append(detail);
        }
        if (rows.length) {
            const analyses = make('details', '', 'result-details');
            analyses.dataset.reportPart = 'lab-preview';
            analyses.append(make('summary', 'Meetwaarden bekijken'),
                makeLabTable(rows.slice(0, 60), 'transfer-zone-scroll bro-lab-table'));
            if (rows.length > 60) analyses.append(make('p', 'Hier staan de eerste 60 waarden. Download alle ingelezen waarden in Excel.'));
            section.append(analyses);
        }
        return section;
    }

    function reportAvailability(ready = false, rows = []) {
        for (const button of reportButtons) button.disabled = !ready;
        excel.disabled = !rows.length;
        const technical = element('transfer-tool').querySelector('[name="transfer-report-type"]:checked').value === 'technical';
        element('transfer-appendix-option').hidden = !technical || !rows.length;
    }

    function invalidateReport() {
        revision++;
        broRequest?.abort();
        running = false;
        report = undefined;
        reportAvailability();
        results.replaceChildren();
        if (step === 'review') goToStep(canContinue() ? 'input' : 'locations');
        updateNavigation();
    }

    async function render() {
        if (!canContinue() || running) return;
        const run = ++revision;
        const current = () => revision === run;
        running = true;
        report = undefined;
        reportAvailability();
        updateNavigation();
        goToStep('review', { focus: true });
        const loading = make('p', 'Kaartvlakken en locatiebronnen controleren…', 'transfer-recap');
        loading.setAttribute('role', 'status');
        results.replaceChildren(loading);
        try {
            const startEntries = { ...entries };
            broRequest?.abort();
            const controller = new AbortController();
            broRequest = controller;
            const broPromise = startEntries.source.municipalities.then(municipalities => {
                if (!current()) return undefined;
                const depth = element('transfer-source-depth').value;
                const onlyNew = municipalities?.length && municipalities.every(({ properties }) =>
                    mapUsesNew(transitionStatus(properties.code).state, 'ontgraving'));
                const range = ({ BG: [0, 0.5], TL: [0.5, 1], OG: [onlyNew ? 1 : 0.5, 2] })[depth] ?? [0, 2];
                return searchSoil(startEntries.source.geometry, range, controller.signal);
            });
            let originInfo;
            try {
                originInfo = await resolveTransferOrigin(await areaData('gemeenten'), startEntries.source, startEntries.destination, clip);
            } catch (error) {
                if (current()) console.warn(error);
                originInfo = { status: 'unknown', label: 'Bodembeheergebied niet volledig bepaald' };
            }
            if (!current()) return;
            const options = { origin: originInfo.status, originInfo, quality: quality.value, volume: volume.valueAsNumber,
                excavationVolume: excavationVolume.valueAsNumber };
            const [source, destination] = await Promise.all(roles.map(role => inspect(startEntries[role], role, options, current)));
            if (!current()) return;
            const [sourceData, bro] = await Promise.all([Promise.all(roles.map(role => startEntries[role].checkPromise)), broPromise]);
            if (!current()) return;
            const [sourceChecks, destinationChecks] = sourceData;
            let comparison = compareTransfer(source, destination, options);
            bro.assessment = assessBroStudies(bro, source, clip);
            if (bro.assessment.higher) {
                comparison = { ...comparison, quality: undefined, status: 'blocked', title: 'Partijkeuring nodig vóór toepassing',
                    description: 'Bodemonderzoek in het herkomstvak wijst op een hogere klasse dan de ontgravingskaart. Laat de partij eerst keuren om de kwaliteit voor toepassing aan te tonen.' };
            } else if (['match', 'conditions'].includes(comparison.status) && options.quality === 'map' &&
                (bro.assessment.possible || bro.error || bro.truncated || bro.failures.length || bro.studies.some(item => item.concern))) {
                comparison = { ...comparison, status: 'conditions', title: 'Onderzoeksgegevens bij de herkomst beoordelen',
                    description: 'Controleer de beschikbare onderzoeksrapporten en de volledigheid van de bron voordat je de kaartklasse voor deze partij gebruikt.' };
            }
            const conclusion = summary(comparison, options, source, sourceChecks, destinationChecks, bro);
            conclusion.setAttribute('aria-live', 'polite');
            results.replaceChildren(conclusion, siteCard(source, 'source', options, comparison, sourceChecks, bro),
                siteCard(destination, 'destination', options, comparison, destinationChecks));
            report = {
                sites: Object.fromEntries(roles.map((role, index) => [role, {
                    geometry: entries[role].geometry, surface: areaText(entries[role].area),
                    parcelLabel: entries[role].parcelLabel, checks: sourceData[index],
                }])),
                results, bro, rows: bro.studies.flatMap(item => item.rows),
            };
            reportAvailability(true, report.rows);
        } catch (error) {
            if (current()) {
                console.error(error);
                results.replaceChildren(make('p', 'De beoordeling kon niet worden afgerond. Ga terug naar Gegevens en voer de check opnieuw uit.', 'warning'));
            }
        } finally {
            if (current()) {
                running = false;
                updateNavigation();
            }
        }
    }

    for (const id of steps) {
        element('transfer-step-' + id).addEventListener('click', () => goToStep(id));
    }
    element('transfer-next').addEventListener('click', () => goToStep('input', { focus: true }));
    element('transfer-back-locations').addEventListener('click', () => goToStep('locations', { focus: true }));
    element('transfer-back-input').addEventListener('click', () => goToStep('input', { focus: true }));
    element('transfer-run').addEventListener('click', render);
    function fitSites() {
        if (canContinue()) map.fitBounds(L.featureGroup(roles.map(role => entries[role].layer)).getBounds(),
            { padding: [36, 36], maxZoom: 18 });
    }
    element('transfer-fit').addEventListener('click', fitSites);
    element('transfer-fit-locations').addEventListener('click', fitSites);

    function removeSite(role) {
        entries[role]?.layer.remove();
        delete entries[role];
        element('transfer-' + role + '-depth').selectedIndex = 0;
    }

    for (const role of roles) {
        element('clear-' + role).addEventListener('click', () => {
            cancelAreaPick();
            removeSite(role);
            invalidateReport();
            updateParcelAttribution();
            updateLocations();
            element('parcel-' + role).focus();
        });
    }
    element('clear-transfer').addEventListener('click', () => {
        for (const role of roles) removeSite(role);
        quality.selectedIndex = 0;
        for (const field of [volume, excavationVolume, project]) field.value = '';
        cancelAreaPick();
        invalidateReport();
        updateParcelAttribution();
        updateLocations();
        element('parcel-source').focus();
    });
    const depthFields = roles.map(role => element('transfer-' + role + '-depth'));
    for (const field of [quality, volume, excavationVolume, ...depthFields]) field.addEventListener('change', invalidateReport);
    project.addEventListener('input', updateNavigation);
    for (const input of element('transfer-tool').querySelectorAll('[name="transfer-report-type"]')) {
        input.addEventListener('change', () => reportAvailability(Boolean(report), report?.rows));
    }
    return { select, beginSelection, cancelSelection: updateLocations, setActive,
        getReport: () => active && report && { ...report, project: project.value.trim() } };
}
