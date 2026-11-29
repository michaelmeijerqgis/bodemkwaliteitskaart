# Bodemkwaliteitskaart Noord-Holland Noord

Dit is een statische testviewer voor GitHub Pages. De viewer gebruikt de bestaande QGIS2web-export voor de bodemkwaliteitszones, de ontgravingsklassen en twee versies van de bodemfunctiekaart. De interactieve toepassingskaarten gebruiken de aangeleverde GeoPackages voor generiek beleid en maatwerk.

## Beleidskaarten

De interactieve ontgravingskaart gebruikt de velden `OntgrBG`, `OntgrTL` en `OntgrOG`. De locatie-informatie toont ook `OntvangBG`, `OntvangTL` of `OntvangOG` als ontvangende bodemkwaliteit. Volgens de Handreiking bodembeheer is de toepassingseis afhankelijk van onder meer de bodemfunctie en eventuele maatwerkregels. De ontvangende kwaliteit alleen bepaalt de toepassingseis dus niet.

De diepte-intervallen en beleidsverwijzingen komen uit de Handreiking bodembeheer (`R002-1301407ESM-V03-sss-NL`, 26 juni 2026), het technisch rapport (`R001-1301407HRO-V03-sss-NL`, 26 juni 2026) en de kaartbijlagen. Gebruik voor grondverzet de vastgestelde stukken en het vooronderzoek.

De toepassingsklassen per diepte komen rechtstreeks uit de meegeleverde velden voor generieke toepassing en maatwerk. De geometrieën zijn naar WGS 84 omgezet en voor de webkaart geëxporteerd op zeven decimalen. Het landelijke toepassingsbeeld wordt alleen gebruikt voor locatie-informatie bij onbekende herkomst of herkomst van buiten het aangewezen gebied.

## Overgang per gemeente

Via Overgangsrecht locaties BKK kan de gemeentelijke kaartstatus boven elke beleidskaart worden getoond. De grenzen komen uit Bestuurlijke Gebieden 2026 van Kadaster / PDOK (CC BY 4.0). De status staat per gemeentecode in `js/transition.js`. Gebruik aparte ISO-datums voor overname (`adopted`), inwerkingtreding van de kaart (`cardEffective`) en inwerkingtreding van maatwerk (`maatwerkEffective`). Noteer een link naar de officiële bron zodra die bekend is. Laat onbekende datums leeg. Het ondertekende raadsbesluit bevestigt de vaststelling van de bodemkwaliteitskaart en bodemfunctieklassenkaart voor Stede Broec op 26 november 2026. In het besluit staat geen ingangsdatum.

De oude toepassingskaart wordt ingekleurd op basis van de nota en de oude ontgravingskaart op basis van de bodemkwaliteitskaart. Voor de eerdere kaart toont de viewer `BKK_OBG` en `BKK_OOG` voor ontgraving, `BKK_TBG` en `BKK_TOG` voor toepassing volgens de kaart en `NOTA_TBG` en `NOTA_TOG` voor toepassing volgens de toenmalige nota. De eerdere ondergrondklasse wordt niet aan nieuwe diepte-intervallen gekoppeld.

## Historische signalen

De signaleringslagen staan in `data/`. De kaart toont aangevinkte lagen vanaf zoomniveau 12. De locatie-informatie bevraagt alle beschikbare signaallagen. Een punt wordt gecontroleerd op overlap met fruitteelt of op gedempte sloten en oude dammen binnen ongeveer 15 meter. De perceel- en locatiecheck gebruikt de geselecteerde grens voor de ruimtelijke analyse. Het bronjaar is alleen opgenomen waar het in de bronlaag aanwezig is. De viewer gebruikt geen gerapporteerde onderzoeksstatus om een locatie te beoordelen.

## Kaarttools

- **Volg geldend beleid** kiest bij een punt de beleidskaart op basis van `cardEffective` en bewaakt voor de toepassingskaart ook `maatwerkEffective`. Zolang voor een gemeente geen bevestigde kaartdatum is geregistreerd, kiest deze stand de beleidskaart 2015-2026. De vergelijktool toont de twee beleidsperioden onafhankelijk van die stand.
- **Perceel- en locatiecheck** gebruikt de Kadastrale Kaart van Kadaster / PDOK bij een perceelkeuze. Een ingetekend werkvak kan maximaal 120 hoekpunten bevatten. Beide vormen van selectie hebben een maximale oppervlakte van 25 km². De viewer bepaalt snijvlakken met de geselecteerde beleidskaart en rapporteert afgeronde oppervlakten per bodemlaag. De geometrie wordt verwerkt met polygon-clipping, meegeleverd inclusief licentie in `js/vendor/`.
- **Grondverzetcheck** toont kaartwaarden voor twee gekozen punten. De bodemlaag wordt per bronkaart gekozen. Een keuze bij herkomst of gebruik beschrijft de situatie voor de gebruiker. Voor een beoordeling zijn ook de partijkwaliteit, een bewijsmiddel, vooronderzoek en de lokale voorwaarden nodig.
- **Kopieer kaartlink** bewaart kaartinstellingen, kaartuitsnede, het gekozen punt en een perceelreferentie of ingetekend vlak in de URL-fragmenttekst. **Kaartblad afdrukken** neemt de kaartuitsnede, legenda, raadpleegdatum en beschikbare locatie- of analyseresultaten mee. De browser kan het kaartblad als PDF opslaan.

## Publicatie en testen

GitHub Pages publiceert vanaf `main` en `/(root)`. Voor lokaal testen start je in deze map een HTTP-server.

```powershell
py -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in een actuele browser. De achtergrondkaarten en adreszoeker gebruiken PDOK.
