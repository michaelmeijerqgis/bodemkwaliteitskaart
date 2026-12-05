export const regionBounds = [[52.49, 4.54], [53.24, 5.43]];

export const depths = {
    BG: 'Bovengrond (0–0,5 m-mv)',
    TL: 'Tussenlaag (0,5–1,0 m-mv)',
    OG: 'Ondergrond (1,0–2,0 m-mv)',
};

export const earlierDepths = {
    BG: depths.BG,
    OG: 'Ondergrond (0,5–2,0 of 1,0–2,0 m-mv)',
};

const legacyBroadSubsoil = new Set(['regio alkmaar', 'regio westfriesland']);
export function earlierDepthLabel(depth, properties) {
    if (depth !== 'OG') return earlierDepths[depth];
    const region = properties?.Beheergeb?.trim().toLowerCase();
    return legacyBroadSubsoil.has(region) ? 'Ondergrond (0,5–2,0 m-mv)' : earlierDepths.OG;
}

export const policyThemes = {
    toepassing: { earlier: 'toepassing-oud', newer: 'toepassing-maatwerk' },
    ontgraving: { earlier: 'ontgraving-oud', newer: 'ontgraving' },
    functie: { earlier: 'functie', newer: 'functie-nieuw' },
};

const applicationColors = {
    Industrie: '#d68ac8',
    Wonen: '#efbf67',
    'Landbouw/natuur': '#75bd95',
    Uitgesloten: '#cdd3d3',
    Water: '#8bb9e9',
};

export const excavationColors = {
    'Industrie (partijkeuring noodzakelijk)': '#a77bd4',
    ...applicationColors,
};

const functionColors = {
    Industrie: '#df7670',
    'Landbouw/natuur': '#82ba65',
    Wonen: '#e1c659',
    Water: '#8bb9e9',
};

const earlierColors = {
    ...applicationColors,
    'Wonen · bijzondere voorwaarden': '#df9e3c',
    'Industrie · bijzondere voorwaarden': '#a77bd4',
    'Landbouw/natuur · bijzondere voorwaarden': '#519878',
    'Uitgezonderd': '#9eaeb2',
    'Niet toepasbaar': '#b87b78',
};

export function earlierClass(value) {
    const text = value?.trim();
    if (!text) return 'Onbekend';
    if (text.startsWith('Uitgesloten')) return 'Uitgesloten';
    if (text.startsWith('Uitgezonderd')) return 'Uitgezonderd';
    if (text.startsWith('Niet toepasbaar')) return 'Niet toepasbaar';
    for (const name of ['Industrie', 'Wonen', 'Landbouw/natuur']) {
        if (text === name) return name;
        if (text.includes(name)) return name + ' · bijzondere voorwaarden';
    }
    return text;
}

export const themes = {
    'toepassing-oud': {
        source: 'functie', depthFields: { BG: 'NOTA_TBG', OG: 'NOTA_TOG' },
        earlier: true, colors: earlierColors, detail: 'Toepassing volgens nota',
        note: '',
    },
    'ontgraving-oud': {
        source: 'functie', depthFields: { BG: 'BKK_OBG', OG: 'BKK_OOG' },
        earlier: true, colors: earlierColors, detail: 'Ontgravingsklasse',
        note: '',
    },
    ontgraving: { source: 'zones', depthField: 'Ontgr', colors: excavationColors },
    'toepassing-maatwerk': {
        source: 'toepassing-maatwerk',
        depthField: 'Toepas',
        colors: applicationColors,
        large: true,
        detail: 'Toepassingseis maatwerk',
        note: 'Nieuw maatwerkkaartbeeld. Controleer bij een locatie de ingangsdatum en of de herkomst en toepassing aan de lokale voorwaarden voldoen.',
    },
    'functie-nieuw': { source: 'functie-nieuw', field: 'bfk', colors: { ...functionColors, Onbekend: '#ffffff' }, minZoom: 11, large: true },
    functie: { source: 'functie', field: 'BFK', colors: { ...functionColors, Overig: '#ffffff' } },
};

export const excavationNotes = {
    1: 'Voor het oude woongebied gelden voorwaarden voor hergebruik en keuring. Raadpleeg paragraaf 4.2 van de Handreiking bodembeheer.',
    2: 'Voor het oude woongebied gelden voorwaarden voor hergebruik en keuring. Raadpleeg paragraaf 4.2 van de Handreiking bodembeheer.',
    3: 'Voor het oude woongebied gelden voorwaarden voor hergebruik en keuring. Raadpleeg paragraaf 4.2 van de Handreiking bodembeheer.',
    9: 'Deze locatie valt in een uitgesloten zone. Raadpleeg de bronkaart en het vooronderzoek.',
};
