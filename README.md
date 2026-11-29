# Bodemkwaliteitskaart Noord-Holland Noord

Dit is een statische testviewer op basis van de QGIS2web-export van 29 november 2026. De viewer bevat Zones en ontgraving, Bodemfunctieklasse en Bodemfunctieklasse (nieuw). De geometrieën en geëxporteerde attributen zijn overgenomen uit de aangeleverde export. De aanduiding ‘nieuw’ komt uit QGIS en zegt niets over de vaststelling van de kaart.

## Publiceren op GitHub Pages

1. Pak de zip uit. Kopieer de inhoud naar de hoofdmap van een GitHub-repository. Zorg dat `index.html`, `data/`, `js/` en `css/` direct in die hoofdmap staan.
2. Commit en push de bestanden naar `main`, bijvoorbeeld via GitHub Desktop. In GitHub zelf kan het ook via **Add file → Upload files**. Upload eventueel in porties en behoud de mappenstructuur.
3. Kies in GitHub **Settings → Pages → Deploy from a branch**. Selecteer `main` en `/(root)` en klik op **Save**.
4. Open na de eerste succesvolle deployment **Settings → Pages → Visit site**. De standaard-URL voor een project is `https://<account>.github.io/<repository>/`.

Gebruik bij voorkeur een lege repository voor deze test. Als een te groot bronbestand al in een eerdere lokale commit staat, zal GitHub die commit blijven weigeren bij een push. Het testpakket bevat alle bestanden die nodig zijn voor deze viewer.

Publiceer alleen de versies van de bodemlagen die openbaar mogen zijn. De kaartdata in de map `data/` zijn via de website in te zien en te downloaden. De OpenWave-laag van de QGIS-export is voor deze testversie weggelaten. De achtergrondkaart en adreszoeker gebruiken PDOK en vragen een internetverbinding.

[Handleiding GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Lokaal testen

Start in de uitgepakte map een HTTP-server, bijvoorbeeld met Python voor Windows.

```powershell
py -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in een actuele browser. Gebruik de keuzelijst om een bodemlaag te openen en klik op een vlak voor de gegevens. De nieuwe bodemfunctiekaart bevat ruim 51.000 objecten en kan bij de eerste keer laden langer duren.

Bij een nieuwe QGIS2web-export moeten de databestanden van dit pakket opnieuw worden opgebouwd. Kopieer de grote JavaScript-bestanden uit de bronexport daarom niet rechtstreeks naar `data/`.
