// Scrive le celle sopra il PDF vuoto del referto e unisce gli allegati.
import { PDFDocument, rgb } from '../vendor/pdf-lib.esm.min.js';

const SHEET_PAGE = { Mail: 0, CARTELLINO: 1, 'MOD A': 2, 'MOD C': 3, 'MOD C1': 4, 'MOD D': 5 };
// Riquadro della firma di ogni modulo: in basso c'è già il nome dell'arbitro, la firma va sopra.
const FIRMA = { CARTELLINO: 'M48', 'MOD A': 'S43', 'MOD C': 'P53', 'MOD C1': 'P53', 'MOD D': 'L44' };
const MIN = 6, PAD = 2, LEADING = 1.2, A4 = [595.28, 841.89], MARGIN = 20;

// Il modulo Excel usa Tahoma: i dati vanno scritti con lo stesso carattere (clone libero di Wine, in fonts/).
let FK, F = null;
function metrics(fontkit, bytes) {
  const f = fontkit.create(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const upm = f.unitsPerEm;
  return { bytes, asc: f.ascent / upm, desc: -f.descent / upm,
    width: (t, size) => (t ? f.layout(t).advanceWidth * size / upm : 0),
    has: ch => f.hasGlyphForCodePoint(ch.codePointAt(0)) };
}
/** Da chiamare una volta prima di layoutText/renderPdf con il modulo fontkit e i due file TTF. */
export function useFonts(fontkit, regular, bold) {
  FK = fontkit;
  F = { regular: metrics(fontkit, regular), bold: metrics(fontkit, bold) };
}
const fontOf = box => {
  if (!F) throw new Error('Caratteri non caricati: chiamare useFonts()');
  return box.bold ? F.bold : F.regular;
};

const TRANSLIT = { 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'ø': 'o', 'Ø': 'O', 'ı': 'i', 'ħ': 'h', 'ŧ': 't' };
// Tiene i caratteri che il font sa disegnare; gli altri diventano la lettera base (č -> c) o spariscono (emoji).
function clean(text, font) {
  return [...String(text).replace(/\r/g, '')].map(ch => {
    if (ch === '\n' || font.has(ch)) return ch;
    const base = TRANSLIT[ch] ?? ch.normalize('NFD').replace(/\p{M}/gu, '');
    return [...base].filter(c => font.has(c)).join('');
  }).join('');
}

function wrap(text, size, width, font) {
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (font.width(next, size) <= width || !line) line = next;
      else { lines.push(line); line = word; }
    }
    lines.push(line);
  }
  return lines;
}

/** -> {size, bold, lines:[{text,x,y,width}]} tutto dentro box (coordinate PDF, origine in basso),
 *  con carattere, corpo e allineamento della cella Excel; il corpo scende fino a 6 pt se serve. */
export function layoutText(text, box) {
  const font = fontOf(box);
  text = clean(text, font).trim();
  const num = /^\d+$/.test(text); // numeri di pagina in caselle strette: meglio uscire di poco dal bordo che perdere una cifra
  const width = box.w - (num ? 0 : 2 * PAD);
  const max = box.size || 10;
  const multi = box.h >= 2 * MIN * LEADING + PAD;
  let size = max, lines;
  for (; size >= MIN; size -= 0.5) {
    lines = multi ? wrap(text, size, width, font) : [text.replace(/\s*\n\s*/g, ' ')];
    const fitsW = lines.every(l => font.width(l, size) <= width);
    const fitsH = lines.length === 1 || lines.length * size * LEADING <= box.h - PAD;
    if (fitsW && fitsH) break;
  }
  size = Math.max(size, MIN);
  const lh = size * LEADING;
  const maxLines = Math.max(1, Math.floor((box.h - PAD) / lh));
  lines = lines.slice(0, maxLines).map(l => {
    while (!num && l && font.width(l, size) > width) l = l.slice(0, -1); // shortcut: tronca solo se nemmeno 6 pt basta (segnalato da overflowFields)
    return l;
  });
  // Allineamento verticale come in Excel (predefinito: in basso), con ascendenti/discendenti reali del font.
  const asc = font.asc * size, desc = font.desc * size;
  const block = (lines.length - 1) * lh + asc + desc;
  const first = box.valign === 'top' ? box.y + box.h - PAD - asc
    : box.valign === 'center' || box.valign === 'justify' || box.valign === 'distributed' ? box.y + (box.h + block) / 2 - asc
    : box.y + PAD + block - asc;
  return {
    size, bold: !!box.bold,
    lines: lines.map((l, i) => {
      const w = font.width(l, size);
      const x = box.align === 'center' || box.align === 'centerContinuous' ? box.x + (box.w - w) / 2
        : box.align === 'right' ? box.x + box.w - PAD - w : box.x + PAD;
      return { text: l, x, y: first - i * lh, width: w };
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
    const want = clean(v, fontOf(fields[k])).replace(/\s+/g, '');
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
    for (const p of await doc.copyPages(src, src.getPageIndices())) toA4(doc.addPage(p));
    return;
  }
  let img;
  try { img = a.tipo === 'image/png' ? await doc.embedPng(a.bytes) : await doc.embedJpg(a.bytes); } catch { throw new Error(`Allegato non leggibile: ${a.nome}`); }
  const [W, H] = a4For(img.width, img.height);
  const page = doc.addPage([W, H]);
  const s = Math.min((W - 2 * MARGIN) / img.width, (H - 2 * MARGIN) / img.height);
  const w = img.width * s, h = img.height * s;
  page.drawImage(img, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
}

/** A4 verticale o orizzontale secondo le proporzioni. */
const a4For = (w, h) => w > h ? [A4[1], A4[0]] : A4;

/** Porta a A4 una pagina di PDF allegato (es. scansioni da app, grandi quanto la foto in pixel): contenuto scalato e centrato. */
function toA4(page) {
  const { x, y, width, height } = page.getMediaBox();
  const [W, H] = a4For(width, height); // misure non ruotate: un eventuale /Rotate resta valido
  if (Math.abs(width - W) < 3 && Math.abs(height - H) < 3) return;
  const s = Math.min(W / width, H / height);
  page.scaleContent(s, s); // shortcut: annotazioni/link non riposizionati, rari nelle scansioni
  page.translateContent((W - width * s) / 2 - x * s, (H - height * s) / 2 - y * s);
  page.setMediaBox(0, 0, W, H);
  page.setCropBox(0, 0, W, H);
}

/** sheets: output di sheetsToPrint (fogli e 'allegati:<categoria>') o di pagesToPrint ([foglio, celle]); allegati: {B,DAA,DAE,DOC: [{nome,tipo,bytes}]}; firma: PNG facoltativo */
export async function renderPdf(cells, fields, templateBytes, sheets, allegati, firma) {
  const tpl = await PDFDocument.load(templateBytes);
  const doc = await PDFDocument.create();
  fontOf({});
  doc.registerFontkit(FK);
  const embedded = { false: await doc.embedFont(F.regular.bytes, { subset: true }), true: await doc.embedFont(F.bold.bytes, { subset: true }) };
  const sign = firma && await doc.embedPng(firma);
  for (const item of sheets) {
    if (typeof item === 'string' && item.startsWith('allegati:')) {
      for (const a of allegati[item.slice(9)] || []) await addAttachment(doc, a);
      continue;
    }
    const [sheet, c] = Array.isArray(item) ? item : [item, cells]; // [foglio, celle] da pagesToPrint
    const idx = SHEET_PAGE[sheet];
    const [page] = await doc.copyPages(tpl, [idx]);
    doc.addPage(page);
    for (const [key, value] of Object.entries(c)) {
      if (!value.trim() || !key.startsWith(`${sheet}!`)) continue;
      const box = fields[key];
      if (!box) continue;
      const { size, bold, lines } = layoutText(value, box);
      for (const l of lines) page.drawText(l.text, { x: l.x, y: l.y, size, font: embedded[bold], color: rgb(0, 0, 0) });
    }
    const fb = sign && fields[`${sheet}!${FIRMA[sheet]}`];
    if (fb) {
      const nome = c[`${sheet}!${FIRMA[sheet]}`]?.trim() ? fb.size * LEADING + PAD : PAD;
      const h = fb.h - nome - PAD, s = Math.min((fb.w - 2 * PAD) / sign.width, h / sign.height);
      page.drawImage(sign, { x: fb.x + (fb.w - sign.width * s) / 2, y: fb.y + nome + (h - sign.height * s) / 2, width: sign.width * s, height: sign.height * s });
    }
  }
  return doc.save();
}

export function fileName(s) {
  const safe = v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '');
  const squadre = s.multi ? s.squadre.map(safe) : [safe(s.gara.casa), safe(s.gara.ospite)];
  return `Referto_${s.gara.data || 'senza-data'}_${squadre.join('-')}.pdf`;
}
