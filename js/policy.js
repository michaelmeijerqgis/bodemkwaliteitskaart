export const regionBounds = [[52.49, 4.54], [53.24, 5.43]];

export const depths = {
    BG: 'Bovengrond · 0–0,5 m-mv',
    TL: 'Tussenlaag · 0,5–1,0 m-mv',
    OG: 'Ondergrond · 1,0–2,0 m-mv',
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

export const themes = {
    ontgraving: { source: 'zones', depthField: 'Ontgr', colors: excavationColors },
    'toepassing-generiek': {
        source: 'toepassing-generiek',
        depthField: 'Toepas',
        colors: applicationColors,
        large: true,
        detail: 'Toepassingseis generiek',
        note: 'Generieke kaart, ook voor grond van buiten de regio. Raadpleeg de geldende regels en eventuele aanvullende voorwaarden.',
    },
    'toepassing-maatwerk': {
        source: 'toepassing-maatwerk',
        depthField: 'Toepas',
        colors: applicationColors,
        large: true,
        detail: 'Toepassingseis maatwerk',
        note: 'Maatwerk voor grond van binnen de regio. Controleer de herkomst en de voorwaarden van het geldende gemeentelijke maatwerk.',
    },
    zones: {
        source: 'zones',
        field: 'ZONE_BG',
        colors: {
            '1. Wonen voor 1900': '#d5b43c',
            '2. Wonen Alkmaar 1900-1930': '#81d7c2',
            '3. Wonen voor 1955': '#79e245',
            '4. Bebouwing voor 1980 en kleine kernen': '#9969e1',
            '5. Alkmaar bedrijfsterreinen 1900-1970': '#d5609c',
            '6. Oostoever en civiel havengebied (Den Helder)': '#d4851d',
            '7. Nieuw Haventerrein Den Helder': '#d47471',
            '8. Buitengebied en recente bebouwing': '#d5ef11',
            '9. Uitgesloten': '#73bcd9',
            Water: '#8bb9e9',
        },
    },
    'functie-nieuw': { source: 'functie-nieuw', field: 'bfk', colors: { ...functionColors, Onbekend: '#ffffff' }, minZoom: 11, large: true },
    functie: { source: 'functie', field: 'BFK', colors: { ...functionColors, Overig: '#ffffff' } },
};

export const excavationNotes = {
    1: 'Voor het oude woongebied gelden voorwaarden voor hergebruik en keuring. Raadpleeg paragraaf 4.2 van de Handreiking bodembeheer.',
    2: 'Voor het oude woongebied gelden voorwaarden voor hergebruik en keuring. Raadpleeg paragraaf 4.2 van de Handreiking bodembeheer.',
    3: 'Voor het oude woongebied gelden voorwaarden voor hergebruik en keuring. Raadpleeg paragraaf 4.2 van de Handreiking bodembeheer.',
    8: 'Voormalige agrarische percelen en Bangert-Oosterpolder vragen een aparte controle op OCB’s. De testkaart bevat hiervoor geen afzonderlijke beleidsbegrenzing.',
    9: 'Deze locatie valt in een uitgesloten zone. Raadpleeg de bronkaart en het vooronderzoek.',
};
