import { FeatureIndex } from './geo.js?v=9';
import { geometryBounds, isPolygon } from './area.js?v=9';
import { policyThemes, themes } from './policy.js?v=12';
import { mapUsesNew, transitionStatus } from './transition.js?v=12';

export function fieldForDepth(theme, depth) {
    return theme.field ?? (theme.depthFields ? theme.depthFields[depth] : theme.depthField + depth);
}

export function zoneForDepth(properties, depth) {
    return (depth === 'OG' && properties.ZONE_OG) || properties.ZONE_BG;
}

export async function loadPolicyView(kind, areaData, today) {
    const pair = policyThemes[kind];
    const earlier = themes[pair.earlier];
    const newer = themes[pair.newer];
    const [municipalities, oldData] = await Promise.all([areaData('gemeenten'), areaData(earlier.source)]);
    const switched = municipalities.features.filter(feature =>
        mapUsesNew(transitionStatus(feature.properties.code, today).state, kind));
    const newData = switched.length ? await areaData(newer.source) : undefined;
    const mask = new FeatureIndex(switched);
    const clip = globalThis.polygonClipping;
    if (newData && !clip) throw new Error('Ruimtelijke kaartselectie is niet beschikbaar.');
    const cache = new WeakMap();

    function part(feature, theme, useNew) {
        if (cache.has(feature)) return cache.get(feature);
        const source = feature.geometry;
        if (!isPolygon(source)) return undefined;
        const boundaries = mask.visible(geometryBounds(source));
        let geometry = source;
        if (boundaries.length) {
            const polygons = boundaries.map(item => item.geometry.coordinates);
            const coverage = polygons.length > 1 ? clip.union(...polygons) : polygons[0];
            const coordinates = useNew ? clip.intersection(source.coordinates, coverage)
                : clip.difference(source.coordinates, coverage);
            geometry = coordinates.length ? { type: 'MultiPolygon', coordinates } : undefined;
        } else if (useNew) {
            geometry = undefined;
        }
        const result = geometry ? { type: 'Feature', geometry, properties: { ...feature.properties, policyTheme: theme } } : undefined;
        cache.set(feature, result);
        return result;
    }

    return {
        themeKeys: newData ? [pair.earlier, pair.newer] : [pair.earlier],
        index: {
            visible: bounds => [
                ...oldData.index.visible(bounds).map(feature => part(feature, pair.earlier, false)),
                ...(newData ? newData.index.visible(bounds).map(feature => part(feature, pair.newer, true)) : []),
            ].filter(Boolean),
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
