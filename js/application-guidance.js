import { fieldForDepth, zoneForDepth } from './current-policy.js?v=13';

const legacyRoot = 'https://odnhn-bbkweb.wspnederland.nl/html/informatie/';
const westFriesland = 'https://www.odnhn.nl/Menu/Bodem/Informatie_voor_ondernemers/Bodeminformatie/Verplaatsen_of_hergebruiken_van_grond_binnen_het_werkgebied_van_de_OD_NHN/Bodemkaarten_en_nota_s_Regio_West_Friesland/Bodemkaarten_en_nota_s_regio_West_Friesland/01_Nbb_regio_West_Friesland_LCSO_15M1207_hoofdtekst.pdf';
const kop = 'https://lokaleregelgeving.overheid.nl/CVDR673472';
const rulesOnMap = 'https://omgevingswet.overheid.nl/regels-op-de-kaart/';
const legacyNotices = {
    'regio westfriesland': { name: 'West-Friesland', url: westFriesland },
    'regio kop van noord-holland': { name: 'Kop van Noord-Holland', url: kop },
    'regio alkmaar': { name: 'regio Alkmaar', url: legacyRoot + 'nota%20alkmaar.pdf' },
    'gemeente langedijk': { name: 'voormalig Langedijk', url: legacyRoot + 'nota%20langedijk.pdf' },
    'gemeente texel': { name: 'Texel', url: legacyRoot + 'nota%20texel.pdf' },
};

const cleanResidential = 'Deze regel geldt voor aangewezen schone gebieden met bodemfunctie Wonen of Industrie. Controleer of de partij uit het in de nota aangewezen bodembeheergebied komt.';
const localReUse = 'De nota noemt een uitzondering voor klasse Industrie bij hergebruik van grond uit die zone binnen dezelfde zone, onder verharding, in wegbermen of in extensief gebruikte groenstroken. Indicatief bodemonderzoek is vereist. Controleer ook de voorwaarden bij grotere toepassingsoppervlakken.';
const legacyRules = {
    'regio westfriesland': {
        2: ['4.3.3', cleanResidential],
        3: ['4.3.4', 'Deze regel geldt voor aangewezen onverharde (spoor)wegbermen met bodemfunctie Industrie. Controleer of de partij gebiedseigen is. Bij hergebruik van grond uit zo’n berm is indicatief bodemonderzoek vereist.'],
        4: ['4.3.5', localReUse],
        5: ['4.3.6', 'Voor hergebruik in de Bangert-Oostpolder gelden aparte eisen voor organochloorbestrijdingsmiddelen (OCB’s). Bij grond uit deze zone of uit de in de nota genoemde voormalige teeltpercelen is indicatief bodemonderzoek nodig.'],
    },
    'regio kop van noord-holland': {
        2: ['4.3.3', 'Deze regel geldt voor aangewezen industrieterreinen waar wonen is uitgesloten. Controleer de begrenzing in de nota en of de partij uit het aangewezen bodembeheergebied komt.'],
        3: ['4.3.4', cleanResidential],
        4: ['4.3.5', 'Controleer of de bestemming een aangewezen onverharde (spoor)wegberm met bodemfunctie Industrie is en of de grond gebiedseigen is. Voor hergebruik van bermgrond gelden onderzoeksvoorwaarden. Voor zone B7 gelden afzonderlijke voorwaarden voor 0–0,3 m-mv.'],
        5: ['4.3.6', localReUse],
    },
    'gemeente langedijk': {
        2: ['4.3.3', cleanResidential],
    },
};

function areaSpecificRule(region, value, zone, mapValue) {
    const excluded = /^\s*(uitgesloten|uitgezonderd)/i;
    const outsideMap = excluded.test(zone) || excluded.test(mapValue);
    if (region === 'gemeente langedijk' && value === 'Industrie' && outsideMap) {
        return ['4.3.4', 'Voor aangewezen onverharde wegbermen met bodemfunctie Industrie geldt de lokale eis voor gebiedseigen grond. Controleer op de kaartbijlage of de berm is aangewezen en welke onderzoeksvoorwaarden bij de herkomst gelden.'];
    }
    if (region === 'gemeente texel' && value === 'Gebiedsspecifiek Industrie' && /wegberm/i.test(zone)) {
        return ['5.3.3', 'Deze regel geldt voor hergebruik van bermgrond uit het bodembeheergebied van Texel in onverharde wegbermen met bodemfunctie Industrie. Controleer de herkomst en de voorwaarden voor de partij in de nota.'];
    }
    if (region === 'gemeente texel' && value === 'Gebiedsspecifiek Wonen') {
        return ['5.3.2', 'Controleer of het gaat om bovengrond van een aangewezen recreatieterrein, Texel International Airport of het in de nota aangewezen crossterrein met bodemfunctie Wonen.'];
    }
    if (region === 'regio alkmaar' && value === 'Gebiedsspecifiek Wonen') {
        return ['4.3.4–4.3.5', cleanResidential];
    }
    if (region === 'regio alkmaar' && value === 'Gebiedsspecifiek Industrie') {
        const description = outsideMap
            ? 'Voor aangewezen onverharde (spoor)wegbermen met bodemfunctie Industrie geldt § 4.3.6. Bij hergebruik van bermgrond is indicatief bodemonderzoek vereist. Controleer in de nota of deze locatie een aangewezen berm is of onder een andere lokale regel valt.'
            : 'De nota onderscheidt onder meer aangewezen industrieterreinen en hergebruik uit specifieke zones. Controleer de bestemming, de herkomst en de bijbehorende voorwaarden in de kaartbijlagen en § 4.3.';
        return [outsideMap ? '4.3.6' : '4.3', description];
    }
    return undefined;
}

export function applicationGuidance(properties, theme, depth, origin) {
    if (!theme.earlier) {
        const description = origin === 'inside'
            ? 'Deze kaartwaarde is het maatwerk voor grond uit het aangewezen bodembeheergebied. Controleer de herkomst en de voorwaarden voor deze bestemming in het omgevingsplan.'
            : 'Deze kaartwaarde toont het landelijke uitgangspunt. Controleer ook de lokale regels voor de bestemming in het omgevingsplan.';
        return { description, source: { label: 'Open Regels op de kaart', url: rulesOnMap } };
    }

    const value = properties[fieldForDepth(theme, depth)] ?? '';
    const region = properties.Beheergeb?.trim().toLowerCase();
    const lmw = /\b(?:LMW|LWM)\s*(\d+)\b/i.exec(value)?.[1];
    const rule = legacyRules[region]?.[lmw] ??
        areaSpecificRule(region, value, zoneForDepth(properties, depth) ?? '', properties['BKK_T' + depth] ?? '');
    const notice = legacyNotices[region];
    const source = notice
        ? { label: 'Nota bodembeheer ' + notice.name + (rule ? ' · § ' + rule[0] : ''), url: notice.url }
        : { label: 'Overzicht nota’s bodembeheer', url: 'https://odnhn-bbkweb.wspnederland.nl/' };
    return { description: rule?.[1], source };
}
