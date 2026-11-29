const localDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit',
});
const displayDate = new Intl.DateTimeFormat('nl-NL', {
    timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric',
});

export const transitions = {
    GM0532: {
        adopted: '2026-11-26',
        cardEffective: null,
        maatwerkEffective: null,
        source: 'https://lokaleregelgeving.overheid.nl/CVDR696347',
    },
};

export const transitionColors = {
    'Eerdere kaart in overgangsoverzicht': '#b0becb',
    'Vastgesteld · ingangsdatum kaart open': '#edb861',
    'Nieuwe kaart in werking': '#66af93',
};

export function transitionStatus(code, today = localDate.format(new Date())) {
    const record = transitions[code];
    if (record?.cardEffective && record.cardEffective <= today) {
        return { record, state: 'new', label: 'Nieuwe kaart in werking',
            text: 'Nieuwe kaart in werking sinds ' + dateText(record.cardEffective) + '.' };
    }
    if (record?.adopted) {
        return { record, state: 'pending', label: 'Vastgesteld · ingangsdatum kaart open',
            text: 'Nieuwe bodemkwaliteitskaart en bodemfunctieklassenkaart vastgesteld op ' + dateText(record.adopted) + '. ' +
                (record.cardEffective ? 'Kaart treedt in werking op ' + dateText(record.cardEffective) + '.' :
                    'Ingangsdatum van de kaart nog te bevestigen.') };
    }
    return { record, state: 'earlier', label: 'Eerdere kaart in overgangsoverzicht',
        text: 'Eerdere kaart in dit overgangsoverzicht. Overstap op de nieuwe kaart nog niet geregistreerd.' };
}

function dateText(iso) {
    return displayDate.format(new Date(iso + 'T00:00:00Z'));
}

export function maatwerkStatus(record, today = localDate.format(new Date())) {
    if (!record.maatwerkEffective) return 'Ingangsdatum nieuw maatwerk nog te bevestigen.';
    const prefix = record.maatwerkEffective <= today ? 'Nieuw maatwerk in werking sinds ' :
        'Nieuw maatwerk treedt in werking op ';
    return prefix + dateText(record.maatwerkEffective) + '.';
}
