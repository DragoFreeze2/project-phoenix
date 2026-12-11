import type JSZip from 'jszip';

export interface ParsedSlide {
  index: number;
  title: string;
  blocks: Array<
    | { kind: 'paragraph'; text: string; isBullet?: boolean }
    | { kind: 'table'; rows: string[][] }
  >;
  images: string[];
}

export interface ParsedSheet {
  name: string;
  rows: string[][];
}

export interface ParsedPptxResult {
  slides: ParsedSlide[];
  revokeUrls: () => void;
}

const ALLOWED_HTML_TAGS = new Set([
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'sup',
  'sub',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'blockquote',
  'pre',
  'code',
  'hr',
  'a',
  'img',
  'span',
  'div',
]);

function sanitizeRenderedHtml(rawHtml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');

  const walk = (node: Node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as Element;
        const tag = el.tagName.toLowerCase();
        if (!ALLOWED_HTML_TAGS.has(tag)) {
          if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object' || tag === 'embed') {
            el.remove();
            continue;
          }
          // Unwrap unknown container tags while keeping text children
          walk(el);
          const frag = doc.createDocumentFragment();
          while (el.firstChild) {
            frag.appendChild(el.firstChild);
          }
          el.replaceWith(frag);
          continue;
        }

        // Strip unsafe attributes
        for (const attr of Array.from(el.attributes)) {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim();
          if (name.startsWith('on') || name === 'style' || name === 'class' || name === 'id') {
            el.removeAttribute(attr.name);
            continue;
          }
          if (tag === 'a' && name === 'href') {
            if (!/^https?:\/\//i.test(val) && !/^mailto:/i.test(val)) {
              el.removeAttribute(attr.name);
            } else {
              el.setAttribute('target', '_blank');
              el.setAttribute('rel', 'noopener noreferrer');
            }
            continue;
          }
          if (tag === 'img' && name === 'src') {
            if (!/^data:image\/(png|jpeg|jpg|gif|webp|bmp);base64,/i.test(val) && !/^https?:\/\//i.test(val)) {
              el.removeAttribute(attr.name);
            }
            continue;
          }
          if (
            (tag === 'td' || tag === 'th') &&
            (name === 'colspan' || name === 'rowspan')
          ) {
            continue;
          }
          if (tag === 'img' && name === 'alt') {
            continue;
          }
          el.removeAttribute(attr.name);
        }

        walk(el);
      }
    }
  };

  walk(doc.body);
  return doc.body.innerHTML;
}

export async function parseDocxBuffer(buffer: ArrayBuffer): Promise<string> {
  const mammothModule = await import('mammoth');
  const mammoth = mammothModule.default ?? mammothModule;
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
  return sanitizeRenderedHtml(result.value || '');
}

function getElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const out: Element[] = [];
  const all = root.getElementsByTagName('*');
  for (let i = 0; i < all.length; i += 1) {
    const el = all[i];
    if (el && el.localName === localName) {
      out.push(el);
    }
  }
  return out;
}

function getDirectChildrenByLocalName(parent: Element, localName: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < parent.children.length; i += 1) {
    const child = parent.children[i];
    if (child && child.localName === localName) {
      out.push(child);
    }
  }
  return out;
}

function extractParagraphText(pEl: Element): string {
  const texts = getElementsByLocalName(pEl, 't');
  return texts.map((t) => t.textContent ?? '').join('').trim();
}

function guessMimeFromPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/png';
}

function resolveZipRelativePath(baseDir: string, target: string): string {
  if (target.startsWith('/')) {
    return target.slice(1);
  }
  const parts = baseDir.split('/').filter(Boolean);
  for (const seg of target.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      parts.pop();
    } else {
      parts.push(seg);
    }
  }
  return parts.join('/');
}

async function loadZip(buffer: ArrayBuffer): Promise<JSZip> {
  const jszipModule = await import('jszip');
  const JSZipCtor = jszipModule.default ?? jszipModule;
  return JSZipCtor.loadAsync(buffer);
}

export async function parsePptxBuffer(buffer: ArrayBuffer): Promise<ParsedPptxResult> {
  const zip = await loadZip(buffer);
  const parser = new DOMParser();
  const createdUrls: string[] = [];

  const slidePaths = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = Number(a.match(/slide(\d+)\.xml$/i)?.[1] ?? 0);
      const numB = Number(b.match(/slide(\d+)\.xml$/i)?.[1] ?? 0);
      return numA - numB;
    });

  const slides: ParsedSlide[] = [];

  for (let i = 0; i < slidePaths.length; i += 1) {
    const slidePath = slidePaths[i];
    const slideFile = zip.file(slidePath);
    if (!slideFile) continue;

    const xmlStr = await slideFile.async('string');
    const xmlDoc = parser.parseFromString(xmlStr, 'application/xml');

    let title = '';
    const blocks: ParsedSlide['blocks'] = [];

    // Extract shapes (sp) in document order
    const shapes = getElementsByLocalName(xmlDoc, 'sp');
    for (const sp of shapes) {
      const ph = getElementsByLocalName(sp, 'ph')[0];
      const phType = ph?.getAttribute('type') ?? '';
      const isTitlePlaceholder = phType === 'title' || phType === 'ctrTitle';

      const paragraphs = getElementsByLocalName(sp, 'p');
      for (const p of paragraphs) {
        const text = extractParagraphText(p);
        if (!text) continue;

        if (isTitlePlaceholder && !title) {
          title = text;
          continue;
        }

        const pPr = getDirectChildrenByLocalName(p, 'pPr')[0];
        const hasBullet =
          Boolean(pPr?.getAttribute('lvl')) ||
          Boolean(pPr && getElementsByLocalName(pPr, 'buChar').length > 0) ||
          Boolean(pPr && getElementsByLocalName(pPr, 'buAutoNum').length > 0);

        blocks.push({ kind: 'paragraph', text, isBullet: hasBullet });
      }
    }

    // Extract tables (tbl)
    const tables = getElementsByLocalName(xmlDoc, 'tbl');
    for (const tbl of tables) {
      const trList = getDirectChildrenByLocalName(tbl, 'tr');
      const rows: string[][] = [];
      for (const tr of trList) {
        const cells = getDirectChildrenByLocalName(tr, 'tc');
        const rowVals = cells.map((tc) => {
          const ps = getElementsByLocalName(tc, 'p');
          return ps
            .map((p) => extractParagraphText(p))
            .filter(Boolean)
            .join(' ');
        });
        if (rowVals.some((v) => v.length > 0)) {
          rows.push(rowVals);
        }
      }
      if (rows.length > 0) {
        blocks.push({ kind: 'table', rows });
      }
    }

    // Extract images linked from this slide's .rels
    const images: string[] = [];
    const slideFileName = slidePath.split('/').pop() ?? '';
    const relsPath = `ppt/slides/_rels/${slideFileName}.rels`;
    const relsFile = zip.file(relsPath);
    if (relsFile) {
      const relsXml = await relsFile.async('string');
      const relsDoc = parser.parseFromString(relsXml, 'application/xml');
      const rels = getElementsByLocalName(relsDoc, 'Relationship');
      const seenTargets = new Set<string>();

      for (const rel of rels) {
        const type = rel.getAttribute('Type') ?? '';
        const target = rel.getAttribute('Target') ?? '';
        if (!type.includes('/image') || !target) continue;
        const resolved = resolveZipRelativePath('ppt/slides', target);
        if (seenTargets.has(resolved)) continue;
        seenTargets.add(resolved);

        const mediaFile = zip.file(resolved);
        if (!mediaFile) continue;
        // Skip WMF/EMF vector formats that browsers cannot render
        if (/\.(wmf|emf)$/i.test(resolved)) continue;

        const mediaBytes = await mediaFile.async('arraybuffer');
        const blob = new Blob([mediaBytes], { type: guessMimeFromPath(resolved) });
        const url = URL.createObjectURL(blob);
        createdUrls.push(url);
        images.push(url);
      }
    }

    if (!title && blocks.length > 0 && blocks[0].kind === 'paragraph') {
      title = blocks[0].text;
      blocks.shift();
    }

    slides.push({
      index: i + 1,
      title: title || `Slide ${i + 1}`,
      blocks,
      images,
    });
  }

  return {
    slides,
    revokeUrls: () => {
      for (const u of createdUrls) {
        URL.revokeObjectURL(u);
      }
    },
  };
}

function columnLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

export async function parseXlsxBuffer(buffer: ArrayBuffer): Promise<ParsedSheet[]> {
  const zip = await loadZip(buffer);
  const parser = new DOMParser();

  // Shared strings table
  const sharedStrings: string[] = [];
  const ssFile = zip.file('xl/sharedStrings.xml');
  if (ssFile) {
    const ssDoc = parser.parseFromString(await ssFile.async('string'), 'application/xml');
    const siList = getElementsByLocalName(ssDoc, 'si');
    for (const si of siList) {
      const ts = getElementsByLocalName(si, 't');
      sharedStrings.push(ts.map((t) => t.textContent ?? '').join(''));
    }
  }

  // Sheet names + r:id mapping from workbook.xml + workbook.xml.rels
  const sheetEntries: Array<{ name: string; path: string }> = [];
  const wbFile = zip.file('xl/workbook.xml');
  const wbRelsFile = zip.file('xl/_rels/workbook.xml.rels');

  if (wbFile && wbRelsFile) {
    const wbDoc = parser.parseFromString(await wbFile.async('string'), 'application/xml');
    const relsDoc = parser.parseFromString(await wbRelsFile.async('string'), 'application/xml');
    const relMap = new Map<string, string>();
    for (const rel of getElementsByLocalName(relsDoc, 'Relationship')) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (id && target) {
        relMap.set(id, resolveZipRelativePath('xl', target));
      }
    }

    for (const sh of getElementsByLocalName(wbDoc, 'sheet')) {
      const name = sh.getAttribute('name') || 'Sheet';
      const rId =
        sh.getAttribute('r:id') ||
        sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      const targetPath = rId ? relMap.get(rId) : undefined;
      if (targetPath && zip.file(targetPath)) {
        sheetEntries.push({ name, path: targetPath });
      }
    }
  }

  // Fallback if workbook.xml lookup missed sheets
  if (sheetEntries.length === 0) {
    const fallbackPaths = Object.keys(zip.files)
      .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
      .sort();
    fallbackPaths.forEach((p, idx) => {
      sheetEntries.push({ name: `Sheet ${idx + 1}`, path: p });
    });
  }

  const sheets: ParsedSheet[] = [];

  for (const entry of sheetEntries) {
    const shFile = zip.file(entry.path);
    if (!shFile) continue;
    const shDoc = parser.parseFromString(await shFile.async('string'), 'application/xml');
    const rowEls = getElementsByLocalName(shDoc, 'row');
    const rawRows: string[][] = [];
    let maxCols = 0;

    for (const rowEl of rowEls) {
      const cells = getDirectChildrenByLocalName(rowEl, 'c');
      const rowValues: string[] = [];

      for (const cell of cells) {
        const ref = cell.getAttribute('r') ?? '';
        const colLetters = ref.match(/^([A-Z]+)/i)?.[1]?.toUpperCase();
        const colIdx = colLetters ? columnLettersToIndex(colLetters) : rowValues.length;
        const type = cell.getAttribute('t') ?? '';

        let val = '';
        if (type === 's') {
          const v = getDirectChildrenByLocalName(cell, 'v')[0]?.textContent ?? '';
          const sIdx = Number(v);
          val = Number.isFinite(sIdx) ? (sharedStrings[sIdx] ?? '') : '';
        } else if (type === 'inlineStr') {
          const ts = getElementsByLocalName(cell, 't');
          val = ts.map((t) => t.textContent ?? '').join('');
        } else if (type === 'b') {
          const v = getDirectChildrenByLocalName(cell, 'v')[0]?.textContent ?? '';
          val = v === '1' ? 'TRUE' : 'FALSE';
        } else {
          val = getDirectChildrenByLocalName(cell, 'v')[0]?.textContent ?? '';
        }

        while (rowValues.length < colIdx) {
          rowValues.push('');
        }
        rowValues[colIdx] = val;
      }

      if (rowValues.some((v) => v.trim().length > 0)) {
        maxCols = Math.max(maxCols, rowValues.length);
        rawRows.push(rowValues);
      }
      // Cap very large spreadsheets so mobile stays smooth
      if (rawRows.length >= 500) break;
    }

    const normalized = rawRows.map((row) => {
      const padded = row.slice(0, maxCols);
      while (padded.length < maxCols) padded.push('');
      return padded;
    });

    sheets.push({ name: entry.name, rows: normalized });
  }

  return sheets;
}

export function parseCsvText(text: string): ParsedSheet {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }

  const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const normalized = rows.slice(0, 500).map((r) => {
    const copy = r.slice(0, maxCols);
    while (copy.length < maxCols) copy.push('');
    return copy;
  });

  return { name: 'CSV', rows: normalized };
}
