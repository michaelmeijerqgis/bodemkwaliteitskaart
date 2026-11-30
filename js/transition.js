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
    'Beleidskaart 2015-2026': '#354359',
    Vastgesteld: '#006847',
};

export function transitionStatus(code, today = localDate.format(new Date())) {
    const record = transitions[code];
    return record?.adopted && record.adopted <= today
        ? { state: 'new', label: 'Vastgesteld' }
        : { state: 'earlier', label: 'Beleidskaart 2015-2026' };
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

export function policyInForce(code, today = localDate.format(new Date())) {
    const record = transitions[code];
    const cardInForce = record?.cardEffective && record.cardEffective <= today;
    return {
        state: cardInForce ? 'new' : 'earlier',
        maatwerk: Boolean(record?.maatwerkEffective && record.maatwerkEffective <= today),
    };
}
