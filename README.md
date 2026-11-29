# Bodemkwaliteitskaart Noord-Holland Noord

Dit is een statische testviewer voor GitHub Pages. De viewer gebruikt de bestaande QGIS2web-export voor de bodemkwaliteitszones, de ontgravingsklassen en twee versies van de bodemfunctiekaart. De interactieve toepassingskaarten gebruiken de aangeleverde GeoPackages voor generiek beleid en maatwerk.

## Beleidskaarten

De interactieve ontgravingskaart gebruikt de velden `OntgrBG`, `OntgrTL` en `OntgrOG`. De locatie-informatie toont ook `OntvangBG`, `OntvangTL` of `OntvangOG` als ontvangende bodemkwaliteit. Volgens de Handreiking bodembeheer is de toepassingseis afhankelijk van onder meer de bodemfunctie en eventuele maatwerkregels. De ontvangende kwaliteit alleen bepaalt de toepassingseis dus niet.

De diepte-intervallen en beleidsverwijzingen komen uit de Handreiking bodembeheer (`R002-1301407ESM-V03-sss-NL`, 26 juni 2026), het technisch rapport (`R001-1301407HRO-V03-sss-NL`, 26 juni 2026) en de kaartbijlagen. De testkaart bevat geen aparte beleidsbegrenzing voor de uitzondering bij (voormalige) agrarische percelen en voor Bangert-Oosterpolder. Gebruik voor grondverzet de vastgestelde stukken en het vooronderzoek.

De toepassingsklassen per diepte komen rechtstreeks uit de meegeleverde velden voor generieke toepassing en maatwerk. De geometrieën zijn naar WGS 84 omgezet en voor de webkaart geëxporteerd op zeven decimalen. De generieke en maatwerkkaarten zijn ook als PDF beschikbaar onder Kaartbijlagen.

## Historische signalen

De signaleringslagen staan in `data/`. De kaart toont de lagen vanaf zoomniveau 12. De locatie-informatie controleert een klikpunt binnen een fruitteeltvlak of binnen ongeveer 15 meter van een gedempte sloot of oude dam. Het bronjaar is alleen opgenomen waar het in de bronlaag aanwezig is. De viewer gebruikt geen gerapporteerde onderzoeksstatus om een locatie te beoordelen.

## Publicatie en testen

GitHub Pages publiceert vanaf `main` en `/(root)`. Voor lokaal testen start je in deze map een HTTP-server.

```powershell
py -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in een actuele browser. De achtergrondkaarten en adreszoeker gebruiken PDOK.
