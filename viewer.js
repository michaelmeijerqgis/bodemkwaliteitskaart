'use strict';

const functieKleuren = {
    'Industrie': '#e14745',
    'Landbouw/natuur': '#4aac0e',
    'Wonen': '#c7cf2c',
    'Water': '#0049c8',
};

const lagen = {
    zones: {
        veld: 'ZONE_BG',
        dekking: 0.6,
        kleuren: {
            '1. Wonen voor 1900': '#d5b43c',
            '2. Wonen Alkmaar 1900-1930': '#81d7c2',
            '3. Wonen voor 1955': '#79e245',
            '4. Bebouwing voor 1980 en kleine kernen': '#9969e1',
            '5. Alkmaar bedrijfsterreinen 1900-1970': '#d5609c',
            '6. Oostoever en civiel havengebied (Den Helder)': '#d4851d',
            '7. Nieuw Haventerrein Den Helder': '#d47471',
            '8. Buitengebied en recente bebouwing': '#d5ef11',
            '9. Uitgesloten': '#73bcd9',
            'Water': '#1b17ff',
        },
        velden: {
            ZONE_BG: 'Zone',
            OntgrBG: 'Ontgraving bovengrond',
            OntgrTL: 'Ontgraving tussenlaag',
            OntgrOG: 'Ontgraving ondergrond',
            OntvangBG: 'Ontvangende bovengrond',
            OntvangTL: 'Ontvangende tussenlaag',
            OntvangOG: 'Ontvangende ondergrond',
        },
    },
    functie: {
        veld: 'BFK',
        dekking: 0.436,
        kleuren: { ...functieKleuren, Overig: '#ffffff' },
        velden: {
            BFK: 'Bodemfunctieklasse',
            ZONE_BG: 'Zone bovengrond',
            ZONE_OG: 'Zone ondergrond',
            BKK_OBG: 'BKK ontgraving bovengrond',
            BKK_OOG: 'BKK ontgraving ondergrond',
            BKK_TBG: 'BKK toepassing bovengrond',
            BKK_TOG: 'BKK toepassing ondergrond',
            NOTA_OBG: 'Nota ontgraving bovengrond',
            NOTA_OOG: 'Nota ontgraving ondergrond',
            NOTA_TBG: 'Nota toepassing bovengrond',
            NOTA_TOG: 'Nota toepassing ondergrond',
            Beheergeb: 'Beheergebied',
            fid: 'Objectnummer',
        },
    },
    'functie-nieuw': {
        veld: 'bfk',
        dekking: 0.436,
        kleuren: { ...functieKleuren, Onbekend: '#ffffff' },
        velden: { bfk: 'Bodemfunctieklasse' },
    },
};

const map = L.map('map', { preferCanvas: true, maxZoom: 20 })
    .fitBounds([[52.601945889935934, 4.960726982182952], [52.69374631526617, 5.181259981002131]]);
map.attributionControl.setPrefix('<a href="https://leafletjs.com/">Leaflet</a>');
L.tileLayer(
    'https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/standaard/EPSG:3857/{z}/{x}/{y}.png',
    { maxNativeZoom: 19, maxZoom: 20, attribution: 'Achtergrondkaart © Kadaster / PDOK' }
).addTo(map);
L.control.scale({ imperial: false }).addTo(map);
new L.Control.Measure({
    position: 'topleft',
    primaryLengthUnit: 'meters',
    secondaryLengthUnit: 'kilometers',
    primaryAreaUnit: 'sqmeters',
    secondaryAreaUnit: 'hectares',
}).addTo(map);

const keuzelijst = document.getElementById('layer');
const kaartstatus = document.getElementById('layer-status');
const opnieuw = document.getElementById('retry');
const legenda = document.getElementById('legend');
let actieveLaag;
let laagAanvraag;

function toonLegenda(laag) {
    legenda.replaceChildren();
    for (const [naam, kleur] of Object.entries(laag.kleuren)) {
        const rij = document.createElement('li');
        rij.className = 'legend-item';
        const vlak = document.createElement('span');
        vlak.className = 'swatch';
        vlak.style.backgroundColor = kleur;
        const label = document.createElement('span');
        label.textContent = naam;
        rij.append(vlak, label);
        legenda.append(rij);
    }
}

function maakPopup(eigenschappen, velden) {
    const tabel = document.createElement('table');
    tabel.className = 'popup-table';
    for (const [veld, naam] of Object.entries(velden)) {
        const waarde = eigenschappen[veld];
        if (waarde == null || waarde === '') continue;
        const rij = tabel.insertRow();
        const kop = document.createElement('th');
        kop.scope = 'row';
        kop.textContent = naam;
        rij.append(kop);
        rij.insertCell().textContent = waarde;
    }
    return tabel;
}

async function kiesLaag() {
    laagAanvraag?.abort();
    const aanvraag = new AbortController();
    laagAanvraag = aanvraag;
    actieveLaag?.remove();
    actieveLaag = undefined;

    const sleutel = keuzelijst.value;
    const laag = lagen[sleutel];
    const bestanden = kaartbestanden[sleutel];
    toonLegenda(laag);
    opnieuw.hidden = true;

    if (location.protocol === 'file:') {
        kaartstatus.textContent = 'Open de viewer via GitHub Pages of een lokale HTTP-server.';
        return;
    }
    if (typeof DecompressionStream !== 'function') {
        kaartstatus.textContent = 'Open de kaart in een actuele versie van Edge, Chrome, Firefox of Safari.';
        return;
    }

    const kaartlaag = L.geoJSON(null, {
        style: ({ properties }) => ({
            color: '#232323',
            opacity: laag.dekking,
            weight: 1,
            fillColor: laag.kleuren[properties[laag.veld]] ?? '#ffffff',
            fillOpacity: laag.dekking,
        }),
        onEachFeature: (object, vlak) => {
            vlak.bindPopup(() => maakPopup(object.properties, laag.velden), { maxHeight: 330 });
        },
    });

    try {
        for (const [index, bestand] of bestanden.entries()) {
            kaartstatus.textContent = `Kaartlaag laden (${index + 1}/${bestanden.length})…`;
            const reactie = await fetch(`data/${bestand}`, { signal: aanvraag.signal });
            if (!reactie.ok) throw new Error(`HTTP ${reactie.status} voor ${bestand}`);
            const stroom = reactie.body.pipeThrough(new DecompressionStream('gzip'));
            const gegevens = await new Response(stroom).json();
            if (aanvraag.signal.aborted) return;
            kaartlaag.addData(gegevens);
        }
        kaartlaag.addTo(map);
        actieveLaag = kaartlaag;
        kaartstatus.textContent = 'Klik op een vlak voor informatie.';
    } catch (fout) {
        if (aanvraag.signal.aborted) return;
        console.error(fout);
        kaartstatus.textContent = 'De kaartlaag kon niet laden.';
        opnieuw.hidden = false;
    }
}

keuzelijst.addEventListener('change', kiesLaag);
opnieuw.addEventListener('click', kiesLaag);
kiesLaag();

const zoekformulier = document.getElementById('address-search');
const adres = document.getElementById('address');
const zoekstatus = document.getElementById('search-status');
const resultaten = document.getElementById('search-results');
const zoekknop = zoekformulier.querySelector('button');
let markering;

zoekformulier.addEventListener('submit', async (event) => {
    event.preventDefault();
    const zoekterm = adres.value.trim();
    if (!zoekterm || zoekknop.disabled) return;
    resultaten.replaceChildren();
    zoekknop.disabled = true;
    zoekstatus.textContent = 'Zoeken…';

    const url = new URL('https://api.pdok.nl/bzk/locatieserver/search/v3_1/free');
    url.search = new URLSearchParams({
        q: zoekterm,
        fq: 'type:(adres straat woonplaats)',
        fl: 'weergavenaam,centroide_ll,type',
        rows: '5',
    });
    try {
        const reactie = await fetch(url);
        if (!reactie.ok) throw new Error(`HTTP ${reactie.status}`);
        const gegevens = await reactie.json();
        for (const resultaat of gegevens.response.docs) {
            const punt = /^POINT\(\s*([\d.-]+)\s+([\d.-]+)\s*\)$/.exec(resultaat.centroide_ll);
            if (!punt) continue;
            const optie = document.createElement('li');
            const knop = document.createElement('button');
            knop.type = 'button';
            knop.textContent = resultaat.weergavenaam;
            knop.addEventListener('click', () => {
                const locatie = [Number(punt[2]), Number(punt[1])];
                markering?.remove();
                const label = document.createElement('span');
                label.textContent = resultaat.weergavenaam;
                markering = L.marker(locatie).addTo(map).bindPopup(label);
                map.setView(locatie, resultaat.type === 'woonplaats' ? 14 : 17);
                markering.openPopup();
                adres.value = resultaat.weergavenaam;
                resultaten.replaceChildren();
                zoekstatus.textContent = 'Locatie op de kaart gemarkeerd.';
                adres.focus();
            });
            optie.append(knop);
            resultaten.append(optie);
        }
        zoekstatus.textContent = resultaten.childElementCount ? 'Kies een resultaat.' : 'Geen locaties gevonden.';
    } catch (fout) {
        console.error(fout);
        zoekstatus.textContent = 'De PDOK Locatieserver is tijdelijk niet bereikbaar.';
    } finally {
        zoekknop.disabled = false;
    }
});
