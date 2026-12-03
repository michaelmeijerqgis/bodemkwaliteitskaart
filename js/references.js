export const signalSources = {
    sloot: {
        file: 'gedempte_sloten.geojson.gz', label: 'Gedempte sloten', color: '#087b89', type: 'line',
    },
    dam: {
        file: 'oude_dammen.geojson.gz', label: 'Oude dammen', color: '#243d70', type: 'point',
    },
    fruitteelt: {
        file: 'historische_fruitteelt.geojson.gz', label: 'Historische fruitteelt', color: '#8d4166', type: 'area', dashArray: '5 4',
    },
    verontreiniging: {
        file: 'verontreinigingscontouren.geojson.gz', label: 'Verontreinigingscontouren', color: '#b32638', type: 'area',
        recordTitle: 'Contour',
        fields: [
            ['compartiment', 'Compartiment'],
            ['overschrijdingsgrens', 'Overschrijdingsgrens (broncode)'],
            ['diepte', 'Diepte'],
            ['geregistreerd', 'Registratiedatum'],
            ['locatiecode', 'Bodemlocatiecode'],
        ],
    },
    zorgmaatregel: {
        file: 'zorgmaatregelen.geojson.gz', label: 'Zorgmaatregelen', color: '#134cb0', type: 'area', dashArray: '8 3 2 3',
        recordTitle: 'Maatregelvlak',
        recordNote: 'Raadpleeg voor de actuele maatregelen het besluit of bodemdossier.',
        fields: [
            ['maatregel', 'Geregistreerde maatregel'],
            ['nazorgkader', 'Nazorgkader'],
            ['begin', 'Begindatum in bron'],
            ['einde', 'Einddatum in bron'],
            ['locatiecode', 'Bodemlocatiecode'],
        ],
    },
};
