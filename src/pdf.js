// Scrive le celle sopra il PDF vuoto del referto e unisce gli allegati.
import { PDFDocument, StandardFonts, StandardFontEmbedder, rgb } from '../vendor/pdf-lib.esm.min.js';

const SHEET_PAGE = { Mail: 0, CARTELLINO: 1, 'MOD A': 2, 'MOD C': 3, 'MOD C1': 4, 'MOD D': 5 };
const FONT = StandardFontEmbedder.for(StandardFonts.Helvetica);
const MAX = 9, MIN = 6, PAD = 1.5, A4 = [595.28, 841.89], MARGIN = 20;

const okChar = new Map();
// Tiene solo i caratteri che Helvetica (WinAnsi) sa stampare: un emoji non deve far fallire il PDF.
const TRANSLIT = { 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'ø': 'o', 'Ø': 'O', 'ı': 'i', 'ħ': 'h', 'ŧ': 't' };
function clean(text) {
  return [...String(text).replace(/\r/g, '')].map(ch => {
    if (TRANSLIT[ch]) return TRANSLIT[ch];
    if (!okChar.has(ch)) { try { FONT.encodeText(ch); okChar.set(ch, true); } catch { okChar.set(ch, false); } }
    return okChar.get(ch) ? ch : ch.normalize('NFD').replace(/\p{M}/gu, ''); // č -> c, ć -> c
  }).join('').split('').filter(ch => {
    if (ch === '\n') return true;
    if (!okChar.has(ch)) { try { FONT.encodeText(ch); okChar.set(ch, true); } catch { okChar.set(ch, false); } }
    return okChar.get(ch);
  }).join('');
}

function wrap(text, size, width) {
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (FONT.widthOfTextAtSize(next, size) <= width || !line) line = next;
      else { lines.push(line); line = word; }
    }
    lines.push(line);
  }
  return lines;
}

/** -> {size, lines:[{text,x,y,width}]} tutto dentro box (coordinate PDF, origine in basso). */
export function layoutText(text, box) {
  text = clean(text).trim();
  const width = box.w - 2 * PAD;
  const multi = box.h >= 2.2 * MAX;
  let size = MAX, lines;
  for (; size >= MIN; size -= 0.5) {
    lines = multi ? wrap(text, size, width) : [text.replace(/\s*\n\s*/g, ' ')];
    const fitsW = lines.every(l => FONT.widthOfTextAtSize(l, size) <= width);
    const fitsH = lines.length * size * 1.15 <= box.h;
    if (fitsW && fitsH) break;
  }
  size = Math.max(size, MIN);
  const lh = size * 1.15;
  const maxLines = Math.max(1, Math.floor(box.h / lh));
  lines = lines.slice(0, maxLines).map(l => {
    while (l && FONT.widthOfTextAtSize(l, size) > width) l = l.slice(0, -1); // shortcut: tronca solo se nemmeno 6 pt basta
    return l;
  });
  // Blocco di righe posizionato come l'allineamento verticale della cella in Excel (predefinito: in basso).
  const block = (lines.length - 1) * lh + size * 0.72;
  const top = box.valign === 'top' ? box.y + box.h - PAD - size
    : box.valign === 'center' || box.valign === 'justify' ? box.y + (box.h + block) / 2 - size * 0.72
    : box.y + PAD + block - size * 0.72 + size * 0.2;
  return {
    size,
    lines: lines.map((l, i) => {
      const w = FONT.widthOfTextAtSize(l, size);
      const x = box.align === 'center' || box.align === 'centerContinuous' ? box.x + (box.w - w) / 2
        : box.align === 'right' ? box.x + box.w - PAD - w : box.x + PAD;
      return { text: l, x, y: top - i * lh, width: w };
    }),
  };
}

async function loadPdf(a) {
  try { return await PDFDocument.load(a.bytes); } catch { throw new Error(`Allegato non leggibile: ${a.nome}`); }
}

/** Celle il cui testo non entra nel riquadro neanche a 6 pt (verrebbe troncato). */
export function overflowFields(cells, fields) {
  return Object.entries(cells).filter(([k, v]) => {
    if (!fields[k] || !v.trim()) return false;
    const want = clean(v).replace(/\s+/g, '');
    return layoutText(v, fields[k]).lines.map(l => l.text).join('').replace(/\s+/g, '') !== want;
  }).map(([k]) => k);
}

export async function countPages(allegati) {
  const out = {};
  for (const [k, list] of Object.entries(allegati)) {
    let n = 0;
    for (const a of list) n += a.tipo === 'application/pdf' ? (await loadPdf(a)).getPageCount() : 1;
    out[k] = n;
  }
  return out;
}

async function addAttachment(doc, a) {
  if (a.tipo === 'application/pdf') {
    const src = await loadPdf(a);
    for (const p of await doc.copyPages(src, src.getPageIndices())) doc.addPage(p);
    return;
  }
  let img;
  try { img = a.tipo === 'image/png' ? await doc.embedPng(a.bytes) : await doc.embedJpg(a.bytes); } catch { throw new Error(`Allegato non leggibile: ${a.nome}`); }
  const page = doc.addPage(A4);
  const s = Math.min((A4[0] - 2 * MARGIN) / img.width, (A4[1] - 2 * MARGIN) / img.height);
  const w = img.width * s, h = img.height * s;
  page.drawImage(img, { x: (A4[0] - w) / 2, y: (A4[1] - h) / 2, width: w, height: h });
}

/** sheets: output di sheetsToPrint (fogli e 'allegati:<categoria>'); allegati: {B,DAA,DAE,DOC: [{nome,tipo,bytes}]} */
export async function renderPdf(cells, fields, templateBytes, sheets, allegati) {
  const tpl = await PDFDocument.load(templateBytes);
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const item of sheets) {
    if (item.startsWith('allegati:')) {
      for (const a of allegati[item.slice(9)] || []) await addAttachment(doc, a);
      continue;
    }
    const idx = SHEET_PAGE[item];
    const [page] = await doc.copyPages(tpl, [idx]);
    doc.addPage(page);
    for (const [key, value] of Object.entries(cells)) {
      if (!value.trim() || !key.startsWith(`${item}!`)) continue;
      const box = fields[key];
      if (!box) continue;
      const { size, lines } = layoutText(value, box);
      for (const l of lines) page.drawText(l.text, { x: l.x, y: l.y, size, font, color: rgb(0, 0, 0) });
    }
  }
  return doc.save();
}

export function fileName(s) {
  const safe = v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '');
  return `Referto_${s.gara.data || 'senza-data'}_${safe(s.gara.casa)}-${safe(s.gara.ospite)}.pdf`;
}
