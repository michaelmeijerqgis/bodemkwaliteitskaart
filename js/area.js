import { insideRing } from './geo.js?v=9';

const radians = Math.PI / 180;
const earthRadius = 6371008.8;
const polygonTypes = ['Polygon', 'MultiPolygon'];

export const isPolygon = geometry => polygonTypes.includes(geometry?.type);
const polygons = geometry => geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;

export function geometryBounds(geometry) {
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const rings of polygons(geometry)) {
        for (const [x, y] of rings[0]) {
            box[0] = Math.min(x, box[0]);
            box[1] = Math.min(y, box[1]);
            box[2] = Math.max(x, box[2]);
            box[3] = Math.max(y, box[3]);
        }
    }
    return box;
}

function ringArea(ring) {
    let sum = 0;
    const base = ring[0][1] * radians;
    for (let i = 1; i < ring.length; i++) {
        const [x1, y1] = ring[i - 1];
        const [x2, y2] = ring[i];
        sum += (x2 - x1) * radians * (Math.sin(y1 * radians) + Math.sin(y2 * radians) - 2 * Math.sin(base));
    }
    return Math.abs(sum) * earthRadius ** 2 / 2;
}

function multiArea(multi) {
    return multi.reduce((sum, [outer, ...holes]) =>
        sum + ringArea(outer) - holes.reduce((area, ring) => area + ringArea(ring), 0), 0);
}

export const polygonArea = geometry => multiArea(polygons(geometry));

const samePoint = (a, b) => a[0] === b[0] && a[1] === b[1];
const side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const epsilon = 1e-10;
const orientation = (a, b, p) => Math.abs(side(a, b, p)) <= epsilon * Math.hypot(b[0] - a[0], b[1] - a[1])
    ? 0 : Math.sign(side(a, b, p));
const between = (a, b, p) => p >= Math.min(a, b) - epsilon && p <= Math.max(a, b) + epsilon;
const onSegment = (a, b, p) => !orientation(a, b, p) && between(a[0], b[0], p[0]) && between(a[1], b[1], p[1]);

function segmentsMeet(a, b, c, d) {
    const sides = [orientation(a, b, c), orientation(a, b, d), orientation(c, d, a), orientation(c, d, b)];
    return (sides[0] * sides[1] < 0 && sides[2] * sides[3] < 0) ||
        (!sides[0] && onSegment(a, b, c)) || (!sides[1] && onSegment(a, b, d)) ||
        (!sides[2] && onSegment(c, d, a)) || (!sides[3] && onSegment(c, d, b));
}

export function workArea(points) {
    if (points.length < 3 || points.length > 120) return undefined;
    const ring = [...points, points[0]];
    for (let i = 0; i < points.length; i++) {
        if (samePoint(ring[i], ring[i + 1])) return undefined;
        for (let j = i + 2; j < points.length; j++) {
            if (i === 0 && j === points.length - 1) continue;
            if (segmentsMeet(ring[i], ring[i + 1], ring[j], ring[j + 1])) return undefined;
        }
    }
    const geometry = { type: 'Polygon', coordinates: [ring] };
    return polygonArea(geometry) >= 0.1 ? geometry : undefined;
}

export function containsPoint(geometry, point) {
    return polygons(geometry).some(([outer, ...holes]) =>
        insideRing(point, outer) && !holes.some(ring => insideRing(point, ring)));
}

function lineMeetsArea(line, geometry) {
    if (line.some(point => containsPoint(geometry, point))) return true;
    for (const rings of polygons(geometry)) {
        for (const ring of rings) {
            for (let i = 1; i < ring.length; i++) {
                for (let j = 1; j < line.length; j++) {
                    if (segmentsMeet(ring[i - 1], ring[i], line[j - 1], line[j])) return true;
                }
            }
        }
    }
    return false;
}

export function areaSignals(data, geometry, clip) {
    return data.index.visible(geometryBounds(geometry)).filter(feature => {
        const shape = feature.geometry;
        switch (shape.type) {
        case 'Point': return containsPoint(geometry, shape.coordinates) || lineMeetsArea([shape.coordinates, shape.coordinates], geometry);
        case 'MultiPoint': return shape.coordinates.some(point => containsPoint(geometry, point) || lineMeetsArea([point, point], geometry));
        case 'LineString': return lineMeetsArea(shape.coordinates, geometry);
        case 'MultiLineString': return shape.coordinates.some(line => lineMeetsArea(line, geometry));
        default: return isPolygon(shape) && multiArea(clip.intersection(geometry.coordinates, shape.coordinates)) > 0;
        }
    });
}

export function areaCoverage(data, geometry, clip) {
    return data.index.visible(geometryBounds(geometry)).flatMap(feature => {
        if (!isPolygon(feature.geometry)) return [];
        const coordinates = clip.intersection(geometry.coordinates, feature.geometry.coordinates);
        return coordinates.length ? [{ ...feature, geometry: { type: 'MultiPolygon', coordinates } }] : [];
    });
}

export function summarizeArea(layers, geometry, clip) {
    const groups = new Map();
    for (const { feature, labels } of layers) {
        const key = JSON.stringify(labels);
        const group = groups.get(key) ?? { labels, parts: [] };
        group.parts.push(feature.geometry.coordinates);
        groups.set(key, group);
    }
    const coverage = [];
    const rows = [];
    for (const { labels, parts } of groups.values()) {
        const merged = parts.length === 1 ? parts[0] : clip.union(...parts);
        const area = multiArea(merged);
        if (area <= 0.05) continue;
        coverage.push(merged);
        rows.push({ labels, area });
    }
    const covered = coverage.length ? multiArea(clip.union(...coverage)) : 0;
    const sum = rows.reduce((area, row) => area + row.area, 0);
    return {
        rows: rows.sort((a, b) => b.area - a.area),
        uncovered: Math.max(0, polygonArea(geometry) - covered),
        overlap: sum - covered,
    };
}
