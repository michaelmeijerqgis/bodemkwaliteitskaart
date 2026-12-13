# Bodemkwaliteitskaart Noord-Holland Noord

Dit is een statische testviewer voor GitHub Pages. De viewer gebruikt de bestaande QGIS2web-export voor de bodemkwaliteitszones, de ontgravingsklassen en twee versies van de bodemfunctiekaart. De interactieve toepassingskaarten gebruiken de aangeleverde GeoPackages voor generiek beleid en maatwerk.

## Beleidskaarten

De interactieve ontgravingskaart gebruikt de velden `OntgrBG`, `OntgrTL` en `OntgrOG`. De locatie-informatie toont ook `OntvangBG`, `OntvangTL` of `OntvangOG` als ontvangende bodemkwaliteit. Volgens de Handreiking bodembeheer is de toepassingseis afhankelijk van onder meer de bodemfunctie en eventuele maatwerkregels. De ontvangende kwaliteit alleen bepaalt de toepassingseis dus niet.

De diepte-intervallen en beleidsverwijzingen komen uit de Handreiking bodembeheer (`R002-1301407ESM-V03-sss-NL`, 26 juni 2026), het technisch rapport (`R001-1301407HRO-V03-sss-NL`, 26 juni 2026) en de kaartbijlagen. Gebruik voor grondverzet de vastgestelde stukken en het vooronderzoek.

De toepassingsklassen per diepte komen rechtstreeks uit de meegeleverde velden voor generieke toepassing en maatwerk. De geometrieën zijn naar WGS 84 omgezet en voor de webkaart geëxporteerd op zeven decimalen. Het landelijke toepassingsbeeld wordt alleen gebruikt voor locatie-informatie bij onbekende herkomst of herkomst van buiten het aangewezen gebied.

## Overgang per gemeente

Via **Overgangsrecht locaties BKK** is de fase per gemeente als extra laag zichtbaar. De grenzen komen uit Bestuurlijke Gebieden 2026 van Kadaster / PDOK (CC BY 4.0). De viewer kiest het kaartbeeld altijd per gemeente en kaarttype.

| Fase | Ontgraving | Toepassing en bodemfunctieklasse |
| --- | --- | --- |
| Beleidskaart 2015-2026 | 2015-2026 | 2015-2026 |
| Raad vastgesteld · nieuwe ontgraving | 2026 | 2015-2026 |
| Vastgesteld in omgevingsplan | 2026 | 2026 |

Registreer de vaststelling per gemeentecode als ISO-datum in `adopted`, of als `true` bij bevestigde vaststelling zonder vastgelegde datum. Vul `planEffective` met de bevestigde ingangsdatum van de regels in het omgevingsplan. De viewer wisselt op die datums in de tijdzone Europe/Amsterdam. Stede Broec en Enkhuizen zijn ingesteld op de raadsfase. De grondverzetcheck gebruikt hetzelfde onderscheid voor de herkomst en bestemming.

De oude toepassingskaart wordt ingekleurd op basis van de nota en de oude ontgravingskaart op basis van de bodemkwaliteitskaart. Voor de eerdere kaart toont de viewer `BKK_OBG` en `BKK_OOG` voor ontgraving, `BKK_TBG` en `BKK_TOG` voor toepassing volgens de kaart en `NOTA_TBG` en `NOTA_TOG` voor toepassing volgens de toenmalige nota. De selectie toont dieptes in m-mv. De oudere bronnen kunnen verschillende diepte-intervallen voor de ondergrond hanteren.

## Bodemsignalen

De signaleringslagen staan in `data/`. De kaart toont aangevinkte lagen vanaf zoomniveau 12. De locatie-informatie bevraagt alle beschikbare signaallagen. Een punt wordt gecontroleerd op overlap met fruitteelt, verontreinigingscontouren en zorgmaatregelen. Bij gedempte sloten en oude dammen zoekt de viewer binnen ongeveer 15 meter. De perceel- en locatiecheck gebruikt de geselecteerde grens voor de ruimtelijke analyse. Het bronjaar is alleen opgenomen waar het in de bronlaag aanwezig is. De viewer gebruikt geen gerapporteerde onderzoeksstatus om een locatie te beoordelen.

De lagen **Verontreinigingscontouren** en **Zorgmaatregelen** komen uit de aangeleverde bodemregistratie. De openbare contourlaag bevat 1.732 vlakken en toont waar beschikbaar compartiment, overschrijdingsgrens als broncode, diepte, registratiedatum en bodemlocatiecode. De laag zorgmaatregelen bevat 580 vlakken met geregistreerde maatregel, nazorgkader, start- en einddatum en bodemlocatiecode. Registraties zonder vlak worden overgeslagen. Raadpleeg voor de actuele maatregelen het besluit of bodemdossier.

## Aandachtsgebieden overige regelgeving

Onder **Bodemsignalen** kunnen Natura 2000, Natuurnetwerk Nederland, natuurverbindingen, waterwin- en grondwaterbeschermingsgebieden, regionale waterkeringen en hun beschermingszones, beschermd landschap en aardkundige waarden worden aangezet. De locatiecheck raadpleegt de kaartdiensten ook als de lagen uitstaan. Bij een treffer toont de viewer de naam of het type gebied en de bron. Het PDF-kaartblad toont overlappende aandachtsgebieden op één kaart. Bij Natura 2000 zonder overlap wordt tot 10 km gezocht naar het dichtstbijzijnde gebied. De benaderde kaartafstand is geen toetsingsgrens.

Natura 2000 komt van PDOK/RVO. De provinciale lagen worden via de kaartdienst van Noord-Holland opgehaald. De voor waterkeringen opgenomen provinciale lagen dekken regionale keringen en hun beschermingszones. De viewer verwijst daarnaast naar de Waterschapsverordening HHNK. De provinciale laag voor aardkundige waarden geeft een apart signaal. Voor archeologie verwijst de viewer naar de beleidskaarten van Archeologie West-Friesland en het gemeentelijk omgevingsplan in Regels op de kaart. Archeologische werkingsgebieden worden nog niet automatisch getoetst. Een ontbrekende bron geeft een aparte melding.

## Kaarttools

- **Perceel- en locatiecheck** gebruikt de Kadastrale Kaart van Kadaster / PDOK bij een perceelkeuze. Een ingetekend werkvak kan maximaal 120 hoekpunten bevatten. Beide vormen van selectie hebben een maximale oppervlakte van 25 km². De viewer vat Toepassing, Ontgraving en Bodemfunctieklasse samen, inclusief de beschikbare bodemsignalen. De samenvatting gebruikt per gemeente de kaarten die bij de geregistreerde beleidsfase horen en rapporteert afgeronde oppervlakten. Het sluiten van het werkvakvenster wist het geselecteerde vlak en de bijbehorende markeringen. De geometrie wordt verwerkt met polygon-clipping, meegeleverd inclusief licentie in `js/vendor/`.
- **Grondverzetcheck** toont kaartwaarden voor twee gekozen punten. De bodemlaag wordt per bronkaart gekozen. Een keuze bij herkomst of gebruik beschrijft de situatie voor de gebruiker. Voor een beoordeling zijn ook de partijkwaliteit, een bewijsmiddel, vooronderzoek en de lokale voorwaarden nodig.
- **Kopieer kaartlink** bewaart kaartinstellingen, kaartuitsnede, het gekozen punt en een perceelreferentie of ingetekend vlak in de URL-fragmenttekst. **Kaartblad afdrukken** neemt de kaartuitsnede, legenda, raadpleegdatum en beschikbare locatie- of analyseresultaten mee. De browser kan het kaartblad als PDF opslaan.

Het kaartblad bij **Perceel- en locatiecheck** toont per onderdeel eerst de resultaten en daarna de bijbehorende kaarten. Bodemlagen met dezelfde klassen op dezelfde plekken delen een kaart. Een kaart voor zowel ontgraving als toepassing staat na beide tabellen. De bodemfunctieklasse en gevonden bodemsignalen hebben eigen kaarten. Bij gebrek aan themakaarten bevat het kaartblad een overzicht van de selectie. Via de afdrukdialoog kan het kaartblad als PDF worden opgeslagen.

Onder **Achtergrond** kan de laag **Kadastrale percelen** apart worden aangezet. Vanaf zoomniveau 17 toont deze laag perceelgrenzen en perceelnummers via de WMS van de Kadastrale Kaart van Kadaster / PDOK. De keuze wordt opgenomen in een gedeelde kaartlink.

Bij kaartlaag **Toepassing** kan de gebruiker filteren op grond van klasse **Wonen** of **Industrie**. De kaart vergelijkt de gekozen grondklasse met de toepassingseis voor de gekozen bodemlaag en geldende beleidsfase. Een gewone passende kaartklasse krijgt de status **Toepassing mogelijk**. Een passende klasse met gebiedsspecifieke voorwaarden krijgt de status **Voorwaarden van toepassing**. Dat geldt ook voor uitgesloten vlakken waarvoor de eerdere nota een toepassingseis geeft, bijvoorbeeld wegbermen met de waarde Industrie. Voor uitgesloten vlakken zonder zo’n nota-eis, water en onbekende waarden geeft het filter geen beoordeling. De keuze wordt meegenomen in een gedeelde kaartlink. Het locatievenster licht de voorwaarden per kaartvlak toe en verwijst naar de betreffende nota of het omgevingsplan. Zonder klassefilter worden Wonen en Industrie beide getoond.

## Publicatie en testen

GitHub Pages publiceert vanaf `main` en `/(root)`. Voor lokaal testen start je in deze map een HTTP-server.

```powershell
py -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in een actuele browser. De achtergrondkaarten en adreszoeker gebruiken PDOK.
