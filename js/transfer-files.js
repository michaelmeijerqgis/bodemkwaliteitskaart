const utf8 = new TextEncoder();
const xmlDecl = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const mainWord = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const mainExcel = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rels = 'http://schemas.openxmlformats.org/package/2006/relationships';
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const types = 'http://schemas.openxmlformats.org/package/2006/content-types';
const sheetWidth = 595.28;
const sheetHeight = 841.89;
const margin = 40;
const width = sheetWidth - margin * 2;

function xml(value) {
    return String(value ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"']/g,
        character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);
}

const crcTable = Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    return value >>> 0;
});

function archive(files) {
    const local = [], central = [];
    let offset = 0, centralSize = 0;
    for (const [path, content] of Object.entries(files)) {
        const name = utf8.encode(path);
        const bytes = typeof content === 'string' ? utf8.encode(content) : content;
        let crc = 0xffffffff;
        for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
        crc = (crc ^ 0xffffffff) >>> 0;
        const header = new Uint8Array(30 + name.length);
        const view = new DataView(header.buffer);
        view.setUint32(0, 0x04034b50, true);
        view.setUint16(4, 20, true);
        view.setUint16(6, 0x800, true);
        view.setUint32(14, crc, true);
        view.setUint32(18, bytes.length, true);
        view.setUint32(22, bytes.length, true);
        view.setUint16(26, name.length, true);
        header.set(name, 30);
        local.push(header, bytes);
        const directory = new Uint8Array(46 + name.length);
        const record = new DataView(directory.buffer);
        record.setUint32(0, 0x02014b50, true);
        record.setUint16(4, 20, true);
        directory.set(header.subarray(4, 28), 6);
        record.setUint32(42, offset, true);
        directory.set(name, 46);
        central.push(directory);
        centralSize += directory.length;
        offset += header.length + bytes.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, central.length, true);
    end.setUint16(10, central.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, offset, true);
    return [...local, ...central, end.buffer];
}

const cp1252 = { '€': 128, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151 };
const pdfText = text => String(text).replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/\s+/g, ' ');
function textHex(text) {
    return Array.from(pdfText(text), character => {
        const code = character.codePointAt(0);
        return (cp1252[character] ?? (code < 256 ? code : 63)).toString(16).padStart(2, '0');
    }).join('');
}
function estimate(text, size) {
    return [...text].reduce((length, ch) => length +
        (/[ilI1.,: !'|]/.test(ch) ? 0.30 : /[MW@%]/.test(ch) ? 0.87 : /[mw]/.test(ch) ? 0.76 : /[A-Z]/.test(ch) ? 0.67 : 0.55), 0) * size;
}
function wrap(text, size, limit) {
    const lines = [];
    let line = '';
    for (let word of pdfText(text).split(' ')) {
        if (line && estimate(line + ' ' + word, size) > limit) {
            lines.push(line);
            line = '';
        }
        while (estimate(word, size) > limit) {
            let at = 1;
            while (estimate(word.slice(0, at + 1), size) <= limit) at++;
            lines.push(word.slice(0, at));
            word = word.slice(at);
        }
        if (word) line += (line ? ' ' : '') + word;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
}

const columnWidths = (item, width) => item.summary ? [width * .31, width * .69]
    : item.headers.map(() => width / item.headers.length);

export function makePdf(blocks) {
    const pages = [];
    const images = [];
    let page, annotations, y;
    const number = value => value.toFixed(2);
    function write(text, x, top, size, bold) {
        const color = bold ? '0.42 0.20 0.47' : '0.16 0.15 0.17';
        page.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color} rg 1 0 0 1 ${number(x)} ${number(sheetHeight - top)} Tm <${textHex(text)}> Tj ET`);
    }
    function newPage() {
        page = [];
        annotations = [];
        pages.push({ commands: page, annotations });
        page.push(`0.54 0.75 0.21 rg 0 ${sheetHeight - 33} ${sheetWidth} 3 re f`);
        write('Omgevingsdienst Noord-Holland Noord', margin, 24, 10, true);
        write('Pagina ' + pages.length, sheetWidth - 83, sheetHeight - 24, 8, false);
        y = 55;
    }
    function ensure(height) {
        if (y + height > sheetHeight - 45) newPage();
    }
    function paragraph(text, size, bold, after, url) {
        const lines = wrap(text, size, width);
        ensure(Math.min(52, lines.length * (size + 4) + after));
        for (const line of lines) {
            ensure(size + 5);
            write(line, margin, y, size, bold);
            if (url) annotations.push({ url, rect: [margin, sheetHeight - y - 3,
                margin + estimate(line, size), sheetHeight - y + size].map(number).join(' ') });
            y += size + 4;
        }
        y += after;
    }
    newPage();
    for (const item of blocks) {
        if (item.type === 'heading') {
            if (item.chapter === 'page' && y > 55) newPage();
            ensure(56);
            paragraph(item.text, item.title ? 25 : item.chapter ? 16 : 11, true, item.chapter || item.title ? 8 : 3);
        } else if (item.type === 'text') {
            if (item.text) paragraph(item.text, item.bold ? 13 : 10, item.bold, 4);
            for (const { url, label } of item.links ?? []) paragraph(label, 9, true, 1, url);
        }
        else if (item.type === 'table') {
            const columns = columnWidths(item, width);
            const size = item.summary ? 9 : 8;
            const lineHeight = size + 3;
            const layout = cells => cells.map((cell, index) => wrap(cell, size, columns[index] - 14));
            const header = layout(item.headers);
            function drawRow(cells, start, count, header = false, even = false) {
                const height = count * lineHeight + 8;
                const shade = header ? '0.91 0.86 0.93' : even ? '0.96 0.95 0.97' : '1 1 1';
                page.push(`${shade} rg ${margin} ${number(sheetHeight - y - height + 6)} ${number(width)} ${height} re f`);
                let x = margin;
                cells.forEach((lines, index) => {
                    lines.slice(start, start + count).forEach((line, at) =>
                        write(line, x + 5, y + at * lineHeight, size, header || (item.summary && index === 0)));
                    x += columns[index];
                });
                y += height;
            }
            const headerLines = Math.max(...header.map(lines => lines.length));
            ensure((headerLines + 1) * lineHeight + 16);
            drawRow(header, 0, headerLines, true);
            for (const [index, row] of item.rows.entries()) {
                const cells = layout(row);
                const lines = Math.max(...cells.map(cell => cell.length));
                let start = 0;
                while (start < lines) {
                    const room = Math.floor((sheetHeight - 45 - y - 8) / lineHeight);
                    if (room < 1 || (start === 0 && room < lines && y > 200 && lines < 30)) {
                        newPage();
                        drawRow(header, 0, headerLines, true);
                        continue;
                    }
                    const count = Math.min(room, lines - start);
                    drawRow(cells, start, count, false, index % 2 === 0);
                    start += count;
                }
            }
            y += 7;
        } else if (item.type === 'image') {
            const height = width * item.height / item.width;
            ensure(height + 40);
            paragraph(item.title, 11, true, 2);
            const bytes = Array.from(item.bytes, byte => byte.toString(16).padStart(2, '0')).join('') + '>';
            images.push({ ...item, hex: bytes });
            page.push(`q ${width} 0 0 ${number(height)} ${margin} ${number(sheetHeight - y - height)} cm /Im${images.length} Do Q`);
            y += height + 11;
            paragraph(item.legend, 8, false, 5);
        }
    }
    const objects = [null, '<< /Type /Catalog /Pages 2 0 R >>', null,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
    const imageRefs = images.map((image, i) => {
        const ref = objects.length;
        objects.push(`<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${image.hex.length} >>\nstream\n${image.hex}\nendstream`);
        return '/Im' + (i + 1) + ' ' + ref + ' 0 R';
    });
    const children = pages.map(({ commands, annotations }) => {
        const stream = commands.join('\n') + '\n';
        const refs = annotations.map(({ url, rect }) => {
            const ref = objects.length;
            objects.push(`<< /Type /Annot /Subtype /Link /Rect [${rect}] /Border [0 0 0] /A << /S /URI /URI <${textHex(url)}> >> >>`);
            return ref + ' 0 R';
        });
        const ref = objects.length;
        objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${sheetWidth} ${sheetHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${imageRefs.join(' ')} >> >> /Contents ${ref + 1} 0 R /Annots [${refs.join(' ')}] >>`,
            `<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
        return ref + ' 0 R';
    });
    objects[2] = `<< /Type /Pages /Count ${children.length} /Kids [${children.join(' ')}] >>`;
    let output = '%PDF-1.4\n';
    const offsets = [];
    for (let i = 1; i < objects.length; i++) {
        offsets.push(output.length);
        output += i + ' 0 obj\n' + objects[i] + '\nendobj\n';
    }
    const xref = output.length;
    output += `xref\n0 ${objects.length}\n0000000000 65535 f \n` +
        offsets.map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('') +
        `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return new Blob([output], { type: 'application/pdf' });
}

function relationship(id, type, target) {
    return `<Relationship Id="${id}" Type="${office}/${type}" Target="${target}"/>`;
}
const relationships = children => xmlDecl + `<Relationships xmlns="${rels}">${children}</Relationships>`;
function contentTypes(part, content, image = '') {
    return xmlDecl + `<Types xmlns="${types}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Default Extension="xml" ContentType="application/xml"/>${image}<Override PartName="/${part}" ContentType="${content}"/></Types>`;
}
function paragraphXml(text, style = '', properties = '') {
    return `<w:p>${properties ? '<w:pPr>' + properties + '</w:pPr>' : ''}<w:r>${style ? '<w:rPr>' + style + '</w:rPr>' : ''}<w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;
}

export function makeWord(blocks) {
    const files = {};
    const links = [];
    const body = [];
    for (const item of blocks) {
        if (item.type === 'image') {
            const id = links.length + 1;
            const name = 'kaart-' + id + '.jpg';
            const cx = 6200000;
            const cy = Math.round(cx * item.height / item.width);
            files['word/media/' + name] = item.bytes;
            links.push(relationship('rId' + id, 'image', 'media/' + name));
            body.push(paragraphXml(item.title, '<w:b/>', '<w:keepNext/>'), `<w:p><w:pPr><w:keepNext/></w:pPr><w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/>
                <wp:docPr id="${id}" name="${name}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>
                <pic:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
                <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
                </pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`, paragraphXml(item.legend));
        } else if (item.type === 'table') {
            const columns = columnWidths(item, 9800).map(Math.floor);
            const cell = (text, index, header, even) => `<w:tc><w:tcPr><w:tcW w="${columns[index]}" w:type="dxa"/>
                <w:shd w:val="clear" w:fill="${header ? 'EBDEEF' : even ? 'F5F2F6' : 'FFFFFF'}"/></w:tcPr>${paragraphXml(text,
                header || (item.summary && index === 0) ? '<w:b/>' : '', '<w:spacing w:before="45" w:after="45"/>')}</w:tc>`;
            body.push('<w:tbl><w:tblPr><w:tblBorders><w:bottom w:val="single" w:sz="6" w:color="DDD3E2"/></w:tblBorders></w:tblPr><w:tblGrid>' +
                columns.map(width => `<w:gridCol w:w="${width}"/>`).join('') + '</w:tblGrid><w:tr><w:trPr><w:tblHeader/></w:trPr>' +
                item.headers.map((text, index) => cell(text, index, true)).join('') + '</w:tr>' +
                item.rows.map((row, i) => '<w:tr>' + row.map((text, index) => cell(text, index, false, i % 2 === 0)).join('') +
                    '</w:tr>').join('') + '</w:tbl>');
        } else {
            const style = item.type === 'heading' ? `<w:b/><w:color w:val="6D3077"/><w:sz w:val="${item.title ? 46 : item.chapter ? 32 : 24}"/>`
                : item.bold ? '<w:b/>' : '';
            const properties = item.type === 'heading' ? '<w:keepNext/>' +
                (item.chapter === 'page' ? '<w:pageBreakBefore/>' : '') +
                (item.chapter ? '<w:outlineLvl w:val="0"/>' : '') : '';
            if (item.text) body.push(paragraphXml(item.text, style, properties));
            for (const { url, label } of item.links ?? []) {
                const id = 'rId' + (links.length + 1);
                links.push(`<Relationship Id="${id}" Type="${office}/hyperlink" Target="${xml(url)}" TargetMode="External"/>`);
                body.push(`<w:p><w:hyperlink r:id="${id}"><w:r><w:rPr><w:color w:val="623373"/><w:u w:val="single"/></w:rPr>
                    <w:t xml:space="preserve">${xml(label)}</w:t></w:r></w:hyperlink></w:p>`);
            }
        }
    }
    files['[Content_Types].xml'] = contentTypes('word/document.xml',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml',
        '<Default Extension="jpg" ContentType="image/jpeg"/>');
    files['_rels/.rels'] = relationships(relationship('rId1', 'officeDocument', 'word/document.xml'));
    files['word/_rels/document.xml.rels'] = relationships(links.join(''));
    files['word/document.xml'] = xmlDecl + `<w:document xmlns:w="${mainWord}" xmlns:r="${office}"
        xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
        xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
        <w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1050" w:right="1050" w:bottom="1050" w:left="1050"/></w:sectPr></w:body></w:document>`;
    return new Blob(archive(files), { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

export function makeExcel(headers, rows) {
    const workbookType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const cell = value => typeof value === 'number' && Number.isFinite(value)
        ? `<c><v>${value}</v></c>` : `<c t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
    const content = contentTypes('xl/workbook.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml')
        .replace('</Types>', '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
    const files = {
        '[Content_Types].xml': content,
        '_rels/.rels': relationships(relationship('rId1', 'officeDocument', 'xl/workbook.xml')),
        'xl/_rels/workbook.xml.rels': relationships(relationship('rId1', 'worksheet', 'worksheets/sheet1.xml')),
        'xl/workbook.xml': xmlDecl + `<workbook xmlns="${mainExcel}" xmlns:r="${office}"><sheets><sheet name="BRO grondanalyses" sheetId="1" r:id="rId1"/></sheets></workbook>`,
        'xl/worksheets/sheet1.xml': xmlDecl + `<worksheet xmlns="${mainExcel}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>` +
            [headers, ...rows].map((row, i) => '<row r="' + (i + 1) + '">' + row.map(cell).join('') + '</row>').join('') +
            '</sheetData></worksheet>',
    };
    return new Blob(archive(files), { type: workbookType });
}
