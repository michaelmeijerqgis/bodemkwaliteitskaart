const localDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit',
});

export const transitions = {
    GM0388: { adopted: true, planEffective: null },
    GM0432: { adopted: true, planEffective: null },
    GM0532: { adopted: '2026-11-26', planEffective: null },
};

const phases = {
    earlier: { state: 'earlier', label: 'Beleidskaart 2015-2026', color: '#354359', dashArray: '8 5' },
    council: { state: 'council', label: 'Raad vastgesteld · nieuwe ontgraving', color: '#ac4900', dashArray: '8 3 2 3' },
    plan: { state: 'plan', label: 'Vastgesteld in omgevingsplan', color: '#006847', dashArray: null },
};

export const transitionPhases = Object.values(phases);

export function transitionStatus(code, today = localDate.format(new Date())) {
    const record = transitions[code];
    if (record?.planEffective && record.planEffective <= today) return phases.plan;
    if (record?.adopted === true || (record?.adopted && record.adopted <= today)) return phases.council;
    return phases.earlier;
}

export function mapUsesNew(phase, kind) {
    return phase === 'plan' || (phase === 'council' && kind === 'ontgraving');
}
