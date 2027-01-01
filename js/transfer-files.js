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

export function makePdf(blocks) {
    const pages = [];
    const images = [];
    let page, y;
    const number = value => value.toFixed(2);
    function write(text, x, top, size, bold) {
        const color = bold ? '0.42 0.20 0.47' : '0.16 0.15 0.17';
        page.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color} rg 1 0 0 1 ${number(x)} ${number(sheetHeight - top)} Tm <${textHex(text)}> Tj ET`);
    }
    function newPage() {
        page = [];
        pages.push(page);
        page.push(`0.54 0.75 0.21 rg 0 ${sheetHeight - 33} ${sheetWidth} 3 re f`);
        write('Omgevingsdienst Noord-Holland Noord', margin, 24, 10, true);
        write('Pagina ' + pages.length, sheetWidth - 83, sheetHeight - 24, 8, false);
        y = 55;
    }
    function ensure(height) {
        if (y + height > sheetHeight - 45) newPage();
    }
    function paragraph(text, size, bold, after) {
        const lines = wrap(text, size, width);
        ensure(Math.min(52, lines.length * (size + 4) + after));
        for (const line of lines) {
            ensure(size + 5);
            write(line, margin, y, size, bold);
            y += size + 4;
        }
        y += after;
    }
    function headerRow(rows, columns, bold) {
        const available = width / columns;
        const cells = rows.map(cell => wrap(cell, 8, available - 11));
        const count = Math.max(...cells.map(cell => cell.length));
        const height = count * 11 + 6;
        ensure(height);
        page.push(`${bold ? '0.95 0.91 0.96' : '0.99 0.98 0.99'} rg ${margin} ${number(sheetHeight - y - height + 5)} ${number(width)} ${height} re f`);
        for (const [index, cell] of cells.entries()) {
            cell.forEach((text, line) => write(text, margin + 4 + available * index, y + line * 11, 8, bold));
        }
        y += height;
    }
    newPage();
    for (const item of blocks) {
        if (item.type === 'heading') paragraph(item.text, item.level <= 2 ? 15 : 11, true, 6);
        else if (item.type === 'text') paragraph(item.text, 10, item.bold, 4);
        else if (item.type === 'table') {
            const columns = item.headers.length;
            headerRow(item.headers, columns, true);
            for (const row of item.rows) {
                const height = Math.max(...row.map(cell => wrap(cell, 8, width / columns - 11).length)) * 11 + 6;
                if (y + height > sheetHeight - 45) {
                    newPage();
                    headerRow(item.headers, columns, true);
                }
                headerRow(row, columns, false);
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
    const children = pages.map(commands => {
        const stream = commands.join('\n') + '\n';
        const ref = objects.length;
        objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${sheetWidth} ${sheetHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${imageRefs.join(' ')} >> >> /Contents ${ref + 1} 0 R >>`,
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
function paragraphXml(text, style = '') {
    return `<w:p><w:r>${style ? '<w:rPr>' + style + '</w:rPr>' : ''}<w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;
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
            body.push(paragraphXml(item.title, '<w:b/>'), `<w:p><w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/>
                <wp:docPr id="${id}" name="${name}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>
                <pic:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
                <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
                </pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`, paragraphXml(item.legend));
        } else if (item.type === 'table') {
            const columns = item.headers.length;
            const cell = (text, header) => `<w:tc><w:tcPr><w:tcW w="${Math.floor(9800 / columns)}" w:type="dxa"/></w:tcPr>${paragraphXml(text, header ? '<w:b/>' : '')}</w:tc>`;
            body.push('<w:tbl><w:tblPr><w:tblBorders><w:bottom w:val="single" w:sz="6" w:color="DDD3E2"/></w:tblBorders></w:tblPr><w:tblGrid>' +
                '<w:gridCol/>'.repeat(columns) + '</w:tblGrid><w:tr><w:trPr><w:tblHeader/></w:trPr>' +
                item.headers.map(text => cell(text, true)).join('') + '</w:tr>' +
                item.rows.map(row => '<w:tr>' + row.map(text => cell(text, false)).join('') + '</w:tr>').join('') + '</w:tbl>');
        } else {
            const style = item.type === 'heading' ? '<w:b/><w:color w:val="82368B"/><w:sz w:val="28"/>'
                : item.bold ? '<w:b/>' : '';
            body.push(paragraphXml(item.text, style));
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
