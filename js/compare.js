const pairedThemes = {
    toepassing: ['toepassing-oud', 'toepassing-maatwerk'],
    ontgraving: ['ontgraving-oud', 'ontgraving'],
    functie: ['functie', 'functie-nieuw'],
};

export function installComparison({ element, make, map, makeBasemap, areaData, themes, viewport, styleTheme, swatch, selection }) {
    const dialog = element('compare-dialog');
    const themeSelect = element('compare-theme');
    const panels = ['old', 'new'].map(side => ({
        id: 'compare-' + side + '-map',
        depth: element('compare-' + side + '-depth'),
        status: element('compare-' + side + '-status'),
        legend: element('compare-' + side + '-legend'),
    }));
    let generation = 0;
    let syncing = false;

    function sync(source, target) {
        if (syncing || !source.map || !target.map) return;
        const center = source.map.getCenter();
        const zoom = source.map.getZoom();
        if (target.map.getCenter().equals(center, 1e-8) && target.map.getZoom() === zoom) return;
        syncing = true;
        target.map.setView(center, zoom, { animate: false });
        syncing = false;
    }

    function display(panel) {
        if (!panel.layer || !panel.data) return;
        panel.layer.clearLayers();
        const { theme, map, data, point } = panel;
        if (map.getZoom() < (theme.minZoom ?? 0)) {
            panel.status.textContent = 'Zoom in voor deze gedetailleerde kaart.';
            return;
        }
        panel.layer.addData(data.index.visible(viewport(map)));
        if (!point) {
            panel.status.textContent = 'Klik op de kaart om de klassen op hetzelfde punt te vergelijken.';
            return;
        }
        const hits = data.index.at([point.lng, point.lat]);
        const field = theme.field ?? theme.depthFields?.[panel.depth.value] ?? theme.depthField + panel.depth.value;
        const values = [...new Set(hits.map(({ properties }) => properties[field]).filter(Boolean))];
        panel.status.textContent = values.length ? 'Geselecteerd punt · ' + values.join(' / ') : 'Geen klasse beschikbaar op dit punt.';
    }

    function highlight(point) {
        for (const panel of panels) {
            panel.point = point;
            panel.marker?.remove();
            if (point) {
                panel.marker = L.circleMarker(point, {
                    pane: 'comparison-marker', color: '#fff', weight: 3, fillColor: '#82368b', fillOpacity: 1,
                    radius: 6, interactive: false,
                }).addTo(panel.map);
            }
            display(panel);
        }
    }

    function makeMaps() {
        for (const [index, panel] of panels.entries()) {
            panel.map = L.map(panel.id, {
                preferCanvas: true, minZoom: 6, maxZoom: 20, zoomSnap: 0.25, attributionControl: true,
            }).setView(map.getCenter(), map.getZoom(), { animate: false });
            panel.map.createPane('comparison-marker').style.zIndex = 430;
            makeBasemap().addTo(panel.map);
            L.control.scale({ imperial: false }).addTo(panel.map);
            panel.map.on('moveend', () => {
                sync(panel, panels[1 - index]);
                display(panel);
            });
            panel.map.on('click', ({ latlng }) => highlight(latlng));
        }
    }

    async function render() {
        const current = ++generation;
        const [oldKey, newKey] = pairedThemes[themeSelect.value];
        await Promise.all(panels.map(async (panel, index) => {
            panel.theme = themes[index === 0 ? oldKey : newKey];
            panel.depth.parentElement.hidden = Boolean(panel.theme.field);
            panel.layer?.remove();
            panel.layer = undefined;
            panel.data = undefined;
            panel.status.textContent = 'Kaart laden…';
            panel.legend.replaceChildren(...Object.entries(panel.theme.colors).map(([label, color]) => {
                const row = make('li');
                row.append(swatch(color), make('span', label));
                return row;
            }));
            try {
                const data = await areaData(panel.theme.source);
                if (current !== generation || !dialog.open) return;
                panel.data = data;
                panel.layer = L.geoJSON(null, {
                    interactive: false,
                    style: feature => styleTheme(feature, panel.theme, panel.depth.value),
                }).addTo(panel.map);
                display(panel);
            } catch (error) {
                if (current !== generation) return;
                console.error(error);
                panel.status.textContent = 'Kaart kon niet worden geladen. Kies het kaarttype opnieuw.';
            }
        }));
    }

    themeSelect.addEventListener('change', render);
    for (const panel of panels) panel.depth.addEventListener('change', () => display(panel));
    element('compare-open').addEventListener('click', () => {
        if (dialog.open) return;
        const { layer, depth, point } = selection();
        themeSelect.value = layer.startsWith('ontgraving') ? 'ontgraving' : layer.startsWith('functie') ? 'functie' : 'toepassing';
        panels[0].depth.value = depth === 'TL' ? 'BG' : depth;
        panels[1].depth.value = depth;
        dialog.showModal();
        makeMaps();
        highlight(point);
        render();
    });
    dialog.addEventListener('close', () => {
        generation++;
        for (const panel of panels) {
            const view = panel.map;
            panel.map = undefined;
            view?.remove();
            panel.layer = undefined;
            panel.marker = undefined;
        }
    });
}
