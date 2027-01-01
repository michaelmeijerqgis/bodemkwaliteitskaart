import { buildTransferMaps } from './report-maps.js?v=37';
import { makePdf, makeWord, makeExcel } from './transfer-files.js?v=37';
import { labHeaders, labValues } from './bro-soil.js?v=37';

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
    const { overview, research, setups } = buildTransferMaps(make, report, makeBasemap);
    const conclusion = report.results.querySelector('.transfer-summary');
    const source = report.results.querySelector('[data-role="source"]');
    const destination = report.results.querySelector('[data-role="destination"]');
    const bro = source.querySelector('[data-report-part="bro"]');
    for (const panel of report.results.querySelectorAll('[data-report-part="lab-preview"]')) panel.remove();
    if (!technical) {
        for (const node of report.results.querySelectorAll('.signal-records, [data-report-part="bro"] details')) node.remove();
    }
    for (const group of [conclusion, source, destination, bro]) group.firstElementChild?.remove();
    bro.remove();
    const reportList = bro.querySelector('.transfer-zone-scroll:last-of-type');
    const plotted = research ?? (report.bro.studies.length || report.bro.unread?.length
        ? make('p', 'Voor deze onderzoeken is geen bruikbare kaartgeometrie beschikbaar.') : undefined);
    if (plotted && reportList) reportList.after(plotted);
    else if (plotted) bro.append(plotted);
    for (const group of [source, destination]) {
        group.prepend(make('h4', group.dataset.role === 'source' ? 'Herkomstlocatie' : 'Toepassingslocatie'));
    }
    function chapter(title, content, newPage = false) {
        const section = make('section', '', 'transfer-report-chapter');
        const heading = make('h2', title);
        heading.dataset.chapter = newPage ? 'page' : 'first';
        section.append(heading, ...content);
        if (newPage) section.classList.add('transfer-new-page');
        return section;
    }
    const title = make('h2', technical ? 'Technisch grondverzetrapport' : 'Beknopt grondverzetrapport', 'transfer-report-title');
    const nodes = [title, project, date, chapter('1. Samenvatting', [conclusion, overview]),
        chapter('2. Herkomst en ontgraven', [source], true),
        chapter('3. BRO-bodemonderzoek', [bro]),
        chapter('4. Toepassing en voorwaarden', [destination])].filter(Boolean);
    if (technical && appendix && report.rows.length) {
        const headers = ['BRO-ID / monster', 'Ligging / diepte', 'Stof', 'Waarde', 'Hoedanigheid'];
        const table = tableNode(make, headers, report.rows.map(row => [
            [row.id, row.sample, row.points].filter(Boolean).join(' · '), row.where + ' · ' + row.depth,
            row.substance, row.mark + row.value + ' ' + row.unit, row.condition,
        ]));
        nodes.push(chapter('Bijlage. BRO-grondanalyses', [table], true));
    }
    return { date, setups, nodes };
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
        for (const label of frame.querySelectorAll('.transfer-research-number')) {
            const box = label.getBoundingClientRect();
            if (!box.width || !box.height) continue;
            const left = box.x - rect.x, top = box.y - rect.y;
            context.fillStyle = '#fff';
            context.strokeStyle = '#803b0d';
            context.lineWidth = 1;
            context.fillRect(left, top, box.width, box.height);
            context.strokeRect(left, top, box.width, box.height);
            context.font = 'bold 12px sans-serif';
            context.fillStyle = '#582c0f';
            context.textAlign = 'center';
            context.fillText(label.textContent, left + box.width / 2, top + box.height / 2 + 4);
            context.textAlign = 'start';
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
            const note = node.querySelector('.area-report-note');
            if (note) text.push(note.textContent.trim());
            if (image?.attribution) text.push(image.attribution);
            if (image && !image.tileLoaded) text.push('Grijze topografie niet beschikbaar.');
            if (image) blocks.push({ type: 'image', title: node.querySelector('figcaption').textContent, legend: text.join(' · '), ...image });
            return;
        }
        case 'TABLE':
            if (node.tHead?.rows.length) blocks.push({ type: 'table',
                headers: Array.from(node.tHead.rows[0].cells, cell => cell.textContent),
                rows: Array.from(node.tBodies[0]?.rows ?? [], row => Array.from(row.cells, cell => cell.textContent)),
                summary: node.classList.contains('transfer-summary-table'),
            });
            return;
        case 'H2': case 'H3': case 'H4': case 'SUMMARY':
            if (text) blocks.push({ type: 'heading', text, level: node.tagName === 'SUMMARY' ? 4 : Number(node.tagName[1]),
                chapter: node.dataset.chapter, title: node.classList.contains('transfer-report-title') });
            return;
        case 'DL':
            for (const key of node.querySelectorAll(':scope > dt')) {
                const value = key.nextElementSibling;
                if (value?.tagName === 'DD') blocks.push({ type: 'text', text: key.textContent + ' · ' + value.textContent });
            }
            return;
        case 'P': {
            const links = [...node.querySelectorAll('a[href]')].map(anchor => ({ url: anchor.href, label: anchor.textContent.trim() }));
            const plain = [...node.childNodes].filter(child => child.nodeName !== 'A').map(child => child.textContent).join('').trim();
            if (text) blocks.push({ type: 'text', text: links.length && !plain.replace(/^[\s·|,]+$/, '') ? '' : text,
                bold: node.classList.contains('selected-layer-name'), links });
            return;
        }
        default:
            if (node.childElementCount) {
                for (const child of node.children) {
                    if (child.tagName === 'STRONG' || child.tagName === 'A') {
                        blocks.push({ type: 'text', text: child.textContent,
                            bold: child.tagName === 'STRONG', links: child.href ? [{ url: child.href, label: child.textContent }] : [] });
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
            const title = make(item.level <= 2 ? 'h3' : 'h4', item.text,
                item.chapter ? 'transfer-preview-chapter' : item.title ? 'transfer-report-title' : '');
            target.append(title);
        } else if (item.type === 'table') {
            const table = tableNode(make, item.headers, item.rows);
            if (item.summary) table.classList.add('transfer-summary-table');
            target.append(table);
        }
        else {
            const paragraph = make('p', item.text, item.bold ? 'selected-layer-name' : '');
            for (const { url, label } of item.links ?? []) {
                const anchor = make('a', label);
                anchor.href = url;
                anchor.target = '_blank';
                anchor.rel = 'noopener';
                if (paragraph.textContent) paragraph.append(' · ');
                paragraph.append(anchor);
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
                const blob = makePdf(blocks);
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
