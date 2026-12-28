import { zip } from './zip';

// A Word document (.docx) from a few kinds of blocks: headings, paragraphs with bold parts, and
// tables. Only what the task report needs, written as plain WordprocessingML.

export type Run = string | { bold: string };
export type Block =
  | { kind: 'title'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'para'; runs: Run[]; muted?: boolean }
  | { kind: 'table'; head: string[]; rows: string[][]; widths: number[] };

export interface DocInfo {
  title: string;
  /** A BCP 47 tag for spelling and fonts, e.g. ru-RU. */
  lang: string;
}

/** Text as XML, without the control characters XML 1.0 refuses. */
export function xmlText(s: string): string {
  return s
    // eslint-disable-next-line no-control-regex -- removing them is the point
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const t = (s: string) => `<w:t xml:space="preserve">${xmlText(s)}</w:t>`;

function runXml(r: Run, muted = false): string {
  const props = [typeof r === 'string' ? '' : '<w:b/>', muted ? '<w:color w:val="535E68"/>' : ''].join('');
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${t(typeof r === 'string' ? r : r.bold)}</w:r>`;
}

const para = (runs: Run[], style?: string, muted = false) =>
  `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${runs.map((r) => runXml(r, muted)).join('')}</w:p>`;

/** The text width of an A4 page with 2 cm margins, in twentieths of a point. */
const TEXT_WIDTH = 11906 - 2 * 1134;

function tableXml(head: string[], rows: string[][], widths: number[]): string {
  const total = widths.reduce((n, w) => n + w, 0);
  const cols = widths.map((w) => Math.round((w / total) * TEXT_WIDTH));
  const cell = (text: string, i: number, header: boolean) =>
    `<w:tc><w:tcPr><w:tcW w:w="${cols[i]}" w:type="dxa"/>${header ? '<w:shd w:val="clear" w:color="auto" w:fill="EEE8DB"/>' : ''}</w:tcPr>` +
    `${text.split('\n').map((line) => para(header ? [{ bold: line }] : [line])).join('')}</w:tc>`;
  const row = (cells: string[], header: boolean) =>
    `<w:tr>${header ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${cells.map((c, i) => cell(c, i, header)).join('')}</w:tr>`;
  return (
    `<w:tbl><w:tblPr><w:tblStyle w:val="ReportTable"/><w:tblW w:w="${TEXT_WIDTH}" w:type="dxa"/></w:tblPr>` +
    `<w:tblGrid>${cols.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
    row(head, true) +
    rows.map((r) => row(r, false)).join('') +
    `</w:tbl>${para([])}`
  );
}

function documentXml(blocks: Block[]): string {
  const body = blocks
    .map((b) => {
      switch (b.kind) {
        case 'title':
          return para([b.text], 'Title');
        case 'heading':
          return para([b.text], 'Heading1');
        case 'para':
          return para(b.runs, undefined, b.muted);
        case 'table':
          return tableXml(b.head, b.rows, b.widths);
      }
    })
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    body +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>' +
    '</w:body></w:document>'
  );
}

function stylesXml(lang: string): string {
  const eastAsia = lang.startsWith('zh') ? lang : 'zh-CN';
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr>' +
    '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei" w:cs="Nirmala UI"/>' +
    `<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="${xmlText(lang)}" w:eastAsia="${xmlText(eastAsia)}" w:bidi="hi-IN"/>` +
    '</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
    '<w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="40"/><w:szCs w:val="40"/><w:color w:val="19212A"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
    '<w:pPr><w:keepNext/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/><w:szCs w:val="28"/><w:color w:val="19212A"/></w:rPr></w:style>' +
    '<w:style w:type="table" w:styleId="ReportTable"><w:name w:val="Report Table"/><w:tblPr>' +
    '<w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="C7B99C"/><w:left w:val="single" w:sz="4" w:space="0" w:color="C7B99C"/>' +
    '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="C7B99C"/><w:right w:val="single" w:sz="4" w:space="0" w:color="C7B99C"/>' +
    '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E3D9C4"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="E3D9C4"/></w:tblBorders>' +
    '<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar>' +
    '</w:tblPr></w:style>' +
    '</w:styles>'
  );
}

function coreXml(title: string, when: Date): string {
  const iso = when.toISOString().replace(/\.\d{3}Z$/, 'Z');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    `<dc:title>${xmlText(title)}</dc:title><dc:creator>Root Cause</dc:creator>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified>` +
    '</cp:coreProperties>'
  );
}

const CONTENT_TYPES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
  '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
  '</Types>';

const ROOT_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
  '</Relationships>';

const DOC_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
  '</Relationships>';

/** The .docx file's bytes. */
export function buildDocx(blocks: Block[], info: DocInfo, when = new Date()): Uint8Array {
  const enc = new TextEncoder();
  return zip(
    [
      { name: '[Content_Types].xml', data: enc.encode(CONTENT_TYPES) },
      { name: '_rels/.rels', data: enc.encode(ROOT_RELS) },
      { name: 'word/document.xml', data: enc.encode(documentXml(blocks)) },
      { name: 'word/_rels/document.xml.rels', data: enc.encode(DOC_RELS) },
      { name: 'word/styles.xml', data: enc.encode(stylesXml(info.lang)) },
      { name: 'docProps/core.xml', data: enc.encode(coreXml(info.title, when)) },
    ],
    when,
  );
}

export const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
