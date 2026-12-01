// Carica fontkit (build UMD, pensata per il browser) e i TTF Tahoma per i test in Node.
import { readFileSync } from 'node:fs';
import { useFonts } from '../src/pdf.js';
const src = readFileSync(new URL('../vendor/fontkit.umd.min.js', import.meta.url), 'utf8');
const m = { exports: {} };
new Function('module', 'exports', src)(m, m.exports);
export const fontkit = m.exports.default || m.exports;
useFonts(fontkit, readFileSync(new URL('../fonts/tahoma.ttf', import.meta.url)), readFileSync(new URL('../fonts/tahomabd.ttf', import.meta.url)));
