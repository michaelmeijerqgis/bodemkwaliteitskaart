import { buildTransferMaps } from './report-maps.js?v=36.1';
import { makePdf, makeWord, makeExcel } from './transfer-files.js?v=36';
import { labHeaders, labValues } from './bro-soil.js?v=36';

const dateFormat = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam' });

function tableNode(make, headers, rows) {
    const table = make('table', '', 'policy-table');
    const header = table.createTHead().insertRow();
    for (const label of headers) {
        const cell = make('th', label);
        cell.scope = 'col';
        header.append(cell);
    }
    const body = table.createTBody();
    for (const values of rows) {
        const row = body.insertRow();
        for (const value of values) row.insertCell().textContent = value;
    }
    return table;
}

export function buildTransferDocument(make, report, makeBasemap, type, appendix) {
    const technical = type === 'technical';
    const date = make('p', 'Raadpleegdatum ' + dateFormat.format(new Date()));
    const project = report.project ? make('p', report.project, 'transfer-report-project') : undefined;
    const conclusion = report.results.querySelector('.transfer-summary');
    for (const panel of report.results.querySelectorAll('[data-report-part="lab-preview"]')) panel.remove();
    if (!technical) {
        for (const node of report.results.querySelectorAll('.signal-records, [data-report-part="bro"] details')) node.remove();
    }
    if (technical && appendix && report.rows.length) {
        const section = make('section', '', 'transfer-follow-up');
        section.append(make('h3', 'Bijlage · BRO-grondanalyses'));
        const headers = ['BRO-ID / monster', 'Ligging / diepte', 'Stof', 'Waarde', 'Hoedanigheid'];
        section.append(tableNode(make, headers, report.rows.map(row => [
            [row.id, row.sample, row.points].filter(Boolean).join(' · '), row.where + ' · ' + row.depth,
            row.substance, row.mark + row.value + ' ' + row.unit, row.condition,
        ])));
        report.results.append(section);
    }
    const { overview, setups } = buildTransferMaps(make, report, makeBasemap);
    const title = make('h2', technical ? 'Technisch grondverzetrapport' : 'Beknopt grondverzetrapport');
    return { date, setups, nodes: [title, project, date, overview, conclusion, report.results].filter(Boolean) };
}

function snapshot(frame, tileLoaded) {
    const rect = frame.getBoundingClientRect();
    const canvas = document.createElement('canvas');
    const ratio = 2;
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    const context = canvas.getContext('2d');
    context.scale(ratio, ratio);

    function draw(withTiles) {
        context.fillStyle = '#e5ebe8';
        context.fillRect(0, 0, rect.width, rect.height);
        const selector = withTiles ? '.leaflet-tile-loaded, .leaflet-overlay-pane canvas' : '.leaflet-overlay-pane canvas';
        for (const layer of frame.querySelectorAll(selector)) {
            const box = layer.getBoundingClientRect();
            if (box.width && box.height) context.drawImage(layer, box.x - rect.x, box.y - rect.y, box.width, box.height);
        }
        const scale = frame.querySelector('.leaflet-control-scale-line');
        if (scale) {
            context.font = '12px sans-serif';
            const scaleWidth = scale.getBoundingClientRect().width;
            context.fillStyle = '#ffffffdf';
            context.fillRect(7, rect.height - 24, scaleWidth + 3, 17);
            context.fillStyle = '#424945';
            context.fillRect(8, rect.height - 8, scaleWidth, 2);
            context.fillText(scale.textContent, 10, rect.height - 11);
        }
    }

    draw(tileLoaded);
    let url;
    try {
        url = canvas.toDataURL('image/jpeg', 0.87);
    } catch (error) {
        if (error.name !== 'SecurityError') throw error;
        // A provider can load visibly while denying bitmap export. Retain the outlines and scale.
        canvas.width = Math.round(rect.width * ratio);
        canvas.height = Math.round(rect.height * ratio);
        context.scale(ratio, ratio);
        draw(false);
        tileLoaded = false;
        url = canvas.toDataURL('image/jpeg', 0.87);
    }
    const bytes = Uint8Array.from(atob(url.split(',')[1]), char => char.charCodeAt(0));
    const attribution = frame.querySelector('.leaflet-control-attribution')?.textContent.trim() ?? '';
    return { url, bytes, width: canvas.width, height: canvas.height, tileLoaded, attribution };
}

function documentBlocks(container, images) {
    const blocks = [];
    function visit(node) {
        if (node.hidden) return;
        const text = node.textContent.trim();
        switch (node.tagName) {
        case 'FIGURE': {
            const image = images.get(node.querySelector('.transfer-report-map'));
            const text = [...node.querySelectorAll('.area-report-legend li')].map(entry => entry.textContent.trim());
            if (image?.attribution) text.push(image.attribution);
            if (image && !image.tileLoaded) text.push('Grijze topografie niet beschikbaar.');
            if (image) blocks.push({ type: 'image', title: node.querySelector('figcaption').textContent, legend: text.join(' · '), ...image });
            return;
        }
        case 'TABLE':
            if (node.tHead?.rows.length) blocks.push({ type: 'table',
                headers: Array.from(node.tHead.rows[0].cells, cell => cell.textContent),
                rows: Array.from(node.tBodies[0]?.rows ?? [], row => Array.from(row.cells, cell => cell.textContent)),
            });
            return;
        case 'H2': case 'H3': case 'H4': case 'SUMMARY':
            if (text) blocks.push({ type: 'heading', text, level: node.tagName === 'SUMMARY' ? 4 : Number(node.tagName[1]) });
            return;
        case 'DL':
            for (const key of node.querySelectorAll(':scope > dt')) {
                const value = key.nextElementSibling;
                if (value?.tagName === 'DD') blocks.push({ type: 'text', text: key.textContent + ' · ' + value.textContent });
            }
            return;
        case 'P': {
            const links = [...node.querySelectorAll('a[href]')].map(anchor => anchor.href);
            if (text) blocks.push({ type: 'text', text, bold: node.classList.contains('selected-layer-name'), links });
            return;
        }
        default:
            if (node.childElementCount) {
                for (const child of node.children) {
                    if (child.tagName === 'STRONG' || child.tagName === 'A') {
                        blocks.push({ type: 'text', text: child.textContent,
                            bold: child.tagName === 'STRONG', links: child.href ? [child.href] : [] });
                    } else visit(child);
                }
            } else if (text) blocks.push({ type: 'text', text });
        }
    }
    for (const child of container.children) visit(child);
    return blocks;
}

function viewBlocks(make, target, blocks) {
    target.replaceChildren();
    for (const item of blocks) {
        if (item.type === 'image') {
            const figure = make('figure');
            const image = make('img');
            image.src = item.url;
            image.alt = item.title;
            figure.append(make('figcaption', item.title), image, make('p', item.legend, 'report-legend'));
            target.append(figure);
        } else if (item.type === 'heading') {
            target.append(make(item.level <= 2 ? 'h3' : 'h4', item.text));
        } else if (item.type === 'table') target.append(tableNode(make, item.headers, item.rows));
        else {
            const paragraph = make('p', item.text, item.bold ? 'selected-layer-name' : '');
            for (const url of item.links ?? []) {
                const anchor = make('a', 'Open bron');
                anchor.href = url;
                anchor.target = '_blank';
                anchor.rel = 'noopener';
                paragraph.append(' ', anchor);
            }
            target.append(paragraph);
        }
    }
}

export function installTransferExport({ element, make, makeBasemap, tools, printDocument }) {
    const dialog = element('transfer-report-dialog');
    const preview = element('transfer-preview-content');
    const previewStatus = element('transfer-preview-status');
    const previewLink = element('transfer-preview-download');
    const status = element('transfer-print-status');
    let url;
    let busy = false;

    function clearPreview() {
        if (url) URL.revokeObjectURL(url);
        url = undefined;
        preview.replaceChildren();
        previewLink.removeAttribute('href');
        previewLink.hidden = true;
        previewStatus.textContent = '';
    }
    dialog.addEventListener('close', clearPreview);

    async function prepare(doc) {
        const container = make('div', '', 'transfer-export-layout');
        container.setAttribute('aria-hidden', 'true');
        container.append(...doc.nodes);
        document.body.append(container);
        const maps = [];
        try {
            const pairs = await Promise.all(doc.setups.map(async ({ frame, draw }) => {
                const map = L.map(frame, { preferCanvas: true, zoomControl: false, zoomSnap: 0.25, fadeAnimation: false });
                maps.push(map);
                const loaded = await draw(map);
                await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                return [frame, snapshot(frame, loaded)];
            }));
            return documentBlocks(container, new Map(pairs));
        } finally {
            for (const map of maps) map.remove();
            container.remove();
        }
    }

    function fileName(report, type, extension) {
        const part = report.project?.replace(/[^\p{L}\p{N}-]+/gu, '_').slice(0, 55);
        const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(new Date());
        return ['Grondverzet_ODNHN', type === 'technical' ? 'technisch' : 'beknopt', day, part]
            .filter(Boolean).join('_') + '.' + extension;
    }

    function download(blob, filename) {
        const target = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = target;
        anchor.download = filename;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(target), 30000);
    }

    async function exportReport(format) {
        if (busy) return;
        const report = tools.getTransferReport();
        if (!report) return;
        const type = element('transfer-tool').querySelector('[name="transfer-report-type"]:checked').value;
        const appendix = element('transfer-appendix').checked;
        if (format === 'xlsx') {
            if (report.rows.length) download(makeExcel(labHeaders, report.rows.map(row => {
                const cells = labValues(row);
                const number = Number(row.value.replace(',', '.'));
                if (Number.isFinite(number) && row.value.trim()) cells[9] = number;
                return cells;
            })), fileName(report, type, 'xlsx'));
            return;
        }
        const doc = buildTransferDocument(make, report, makeBasemap, type, appendix);
        if (format === 'print') {
            printDocument(doc);
            return;
        }
        busy = true;
        try {
            if (format === 'preview') {
                clearPreview();
                dialog.showModal();
                previewStatus.textContent = 'Rapport en kaarten opbouwen…';
            } else status.textContent = 'Rapport en kaarten opbouwen…';
            const blocks = await prepare(doc);
            if (format === 'word') {
                download(makeWord(blocks), fileName(report, type, 'docx'));
            } else {
                const filename = fileName(report, type, 'pdf');
                const pdfBlocks = blocks.map(item => item.links?.length
                    ? { ...item, text: item.text + ' · ' + item.links.join(' · ') } : item);
                const blob = makePdf(pdfBlocks);
                if (format === 'pdf') download(blob, filename);
                else if (dialog.open) {
                    viewBlocks(make, preview, blocks);
                    url = URL.createObjectURL(blob);
                    previewLink.href = url;
                    previewLink.download = filename;
                    previewLink.hidden = false;
                    previewStatus.textContent = '';
                }
            }
        } catch (error) {
            console.error(error);
            const message = 'Het rapport kon niet worden opgebouwd. Probeer het opnieuw.';
            if (dialog.open) previewStatus.textContent = message;
            else status.textContent = message;
        } finally {
            busy = false;
            if (status.textContent === 'Rapport en kaarten opbouwen…') status.textContent = '';
        }
    }

    for (const [id, format] of Object.entries({
        'transfer-preview': 'preview', 'transfer-download': 'pdf', 'transfer-word': 'word',
        'transfer-excel': 'xlsx', 'transfer-print': 'print',
    })) element(id).addEventListener('click', () => exportReport(format));
}
