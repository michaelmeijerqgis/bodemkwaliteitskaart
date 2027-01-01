import { FeatureIndex } from './geo.js?v=9';
import { policyThemes, themes } from './policy.js?v=23';
import { mapUsesNew, transitionStatus } from './transition.js?v=27';

export function fieldForDepth(theme, depth) {
    return theme.field ?? (theme.depthFields ? theme.depthFields[depth] : theme.depthField + depth);
}

export function zoneForDepth(properties, depth) {
    return (depth === 'OG' && properties.ZONE_OG) || properties.ZONE_BG;
}

export async function loadPolicyView(kind, areaData, today, { newerSource, bounds } = {}) {
    const pair = policyThemes[kind];
    const earlier = themes[pair.earlier];
    const newer = themes[pair.newer];
    const [municipalities, oldData] = await Promise.all([areaData('gemeenten'), areaData(earlier.source)]);
    const candidates = bounds ? municipalities.index.visible(bounds) : municipalities.features;
    const switched = candidates.filter(feature =>
        mapUsesNew(transitionStatus(feature.properties.code, today).state, kind));
    const newData = switched.length ? await areaData(newerSource ?? newer.source) : undefined;
    const mask = new FeatureIndex(switched);
    const clip = globalThis.polygonClipping;
    if (newData && !clip) throw new Error('Ruimtelijke kaartselectie is niet beschikbaar.');
    const cache = new WeakMap();

    function clippedPart({ part, box }, useNew) {
        if (cache.has(part)) return cache.get(part);
        const boundaries = [...mask.candidates(box)].map(entry => entry.part);
        let coordinates = useNew ? [] : [part];
        if (boundaries.length) {
            const coverage = boundaries.length > 1 ? clip.union(...boundaries) : boundaries[0];
            coordinates = useNew ? clip.intersection(part, coverage) : clip.difference(part, coverage);
        }
        cache.set(part, coordinates);
        return coordinates;
    }

    function visibleParts(data, bounds, theme, useNew) {
        const grouped = new Map();
        for (const entry of data.index.candidates(bounds)) {
            if (entry.partType !== 'Polygon') continue;
            const parts = clippedPart(entry, useNew);
            if (!parts.length) continue;
            if (!grouped.has(entry.feature)) grouped.set(entry.feature, []);
            const polygons = grouped.get(entry.feature);
            for (const part of parts) polygons.push(part);
        }
        return [...grouped].map(([feature, coordinates]) => ({
            type: 'Feature',
            geometry: { type: 'MultiPolygon', coordinates },
            properties: { ...feature.properties, policyTheme: theme },
        }));
    }

    return {
        themeKeys: newData ? [pair.earlier, pair.newer] : [pair.earlier],
        index: {
            visible: bounds => [
                ...visibleParts(oldData, bounds, pair.earlier, false),
                ...(newData ? visibleParts(newData, bounds, pair.newer, true) : []),
            ],
        },
        at(point, state) {
            const next = newData && mapUsesNew(state, kind);
            return {
                theme: next ? newer : earlier,
                matches: (next ? newData : oldData).index.at(point),
            };
        },
    };
}
