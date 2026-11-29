export const regionBounds = [[52.49, 4.54], [53.24, 5.43]];

export const depths = {
    BG: 'Bovengrond · 0–0,5 m-mv',
    TL: 'Tussenlaag · 0,5–1,0 m-mv',
    OG: 'Ondergrond · 1,0–2,0 m-mv',
};

export const earlierDepths = {
    BG: 'Bovengrond (oude kaart)',
    OG: 'Ondergrond (oude kaart)',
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
        earlier: true, colors: earlierColors, detail: 'Toepassing volgens de oude nota',
        note: 'Oude toepassingskaart. Klik op een vlak voor de bronwaarde en eventuele bijzonderheden.',
    },
    'ontgraving-oud': {
        source: 'functie', depthFields: { BG: 'BKK_OBG', OG: 'BKK_OOG' },
        earlier: true, colors: earlierColors, detail: 'Ontgravingsklasse oude kaart',
        note: 'Oude ontgravingskaart. Klik op een vlak voor de bronwaarde en eventuele bijzonderheden.',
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
