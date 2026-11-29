export const signalSources = {
    sloot: {
        file: 'gedempte_sloten.geojson.gz', label: 'Gedempte sloten', color: '#087b89', type: 'line',
    },
    dam: {
        file: 'oude_dammen.geojson.gz', label: 'Oude dammen', color: '#243d70', type: 'point',
    },
    fruitteelt: {
        file: 'historische_fruitteelt.geojson.gz', label: 'Historische fruitteelt', color: '#8d4166', type: 'area',
    },
};

export const referenceMaps = [
    { label: 'Ontgravingskaarten', url: 'kaarten/ontgravingskaarten.pdf' },
    { label: 'Toepassingskaarten generiek', url: 'kaarten/toepassingskaarten-generiek.pdf' },
    { label: 'Toepassingskaarten maatwerk', url: 'kaarten/toepassingskaarten-maatwerk.pdf' },
];
