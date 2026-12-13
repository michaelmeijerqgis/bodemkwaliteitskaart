const CELL = 0.08;

function bounds(points) {
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of points) {
        if (x < box[0]) box[0] = x;
        if (y < box[1]) box[1] = y;
        if (x > box[2]) box[2] = x;
        if (y > box[3]) box[3] = y;
    }
    return box;
}

function overlaps(a, b) {
    return a[0] <= b[2] && a[1] <= b[3] && a[2] >= b[0] && a[3] >= b[1];
}

function* gridCells([west, south, east, north]) {
    for (let x = Math.floor(west / CELL); x <= Math.floor(east / CELL); x++) {
        for (let y = Math.floor(south / CELL); y <= Math.floor(north / CELL); y++) {
            yield `${x}/${y}`;
        }
    }
}

export function insideRing([x, y], ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x1, y1] = ring[i];
        const [x2, y2] = ring[j];
        if ((y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) {
            inside = !inside;
        }
    }
    return inside;
}

export function distanceToLine([lon, lat], line, latScale, lonScale) {
    let smallest = Infinity;
    let [x1, y1] = line[0];
    x1 = (x1 - lon) * lonScale;
    y1 = (y1 - lat) * latScale;
    for (let i = 1; i < line.length; i++) {
        const x2 = (line[i][0] - lon) * lonScale;
        const y2 = (line[i][1] - lat) * latScale;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const length = dx * dx + dy * dy;
        const ratio = length ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / length)) : 0;
        smallest = Math.min(smallest, Math.hypot(x1 + ratio * dx, y1 + ratio * dy));
        x1 = x2;
        y1 = y2;
    }
    return smallest;
}

export class FeatureIndex {
    constructor(features) {
        this.cells = new Map();
        for (const feature of features) {
            const { type, coordinates } = feature.geometry;
            const groups = type.startsWith('Multi') ? coordinates : [coordinates];
            const partType = type.replace(/^Multi/, '');
            for (const part of groups) {
                const points = partType === 'Polygon' ? part[0] : partType === 'Point' ? [part] : part;
                if (!points.length) continue;
                const box = bounds(points);
                const entry = { feature, part, partType, box };
                for (const key of gridCells(box)) {
                    if (!this.cells.has(key)) this.cells.set(key, []);
                    this.cells.get(key).push(entry);
                }
            }
        }
    }

    candidates(box) {
        const entries = new Set();
        for (const key of gridCells(box)) {
            for (const entry of this.cells.get(key) ?? []) {
                if (overlaps(box, entry.box)) entries.add(entry);
            }
        }
        return entries;
    }

    visible(box) {
        return [...new Set(Array.from(this.candidates(box), entry => entry.feature))];
    }

    at([lon, lat], margin = 0) {
        const latScale = 111320;
        const lonScale = latScale * Math.cos(lat * Math.PI / 180);
        const dx = margin / lonScale;
        const dy = margin / latScale;
        const box = [lon - dx, lat - dy, lon + dx, lat + dy];
        const found = new Map();
        for (const { feature, part, partType } of this.candidates(box)) {
            let distance;
            if (partType === 'Polygon') {
                if (insideRing([lon, lat], part[0]) && !part.slice(1).some(ring => insideRing([lon, lat], ring))) {
                    distance = 0;
                }
            } else if (partType === 'Point') {
                distance = Math.hypot((part[0] - lon) * lonScale, (part[1] - lat) * latScale);
            } else {
                distance = distanceToLine([lon, lat], part, latScale, lonScale);
            }
            if (distance === undefined || distance > margin) continue;
            if (!found.has(feature) || distance < found.get(feature)) found.set(feature, distance);
        }
        return [...found].map(([feature, distance]) => ({ properties: feature.properties, distance }))
            .sort((a, b) => a.distance - b.distance);
    }
}
