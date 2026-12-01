import { emptyState } from '../src/cells.js';

export function esempio() {
  const s = emptyState();
  s.arbitro = { nome: 'Mario', cognome: 'Rossi', telefono: '333 1234567', email: 'mario@example.com', tessera: '123456', comitato: 'Comitato Regionale Veneto' };
  s.gara = { data: '2026-11-29', ora: '14:30', campo: 'Stadio Comunale', localita: 'Treviso', campionato: 'SERIE B', casa: 'Casa', ospite: 'Ospite' };
  s.punti = [
    { squadra: 1, tempo: 1, tipo: 'meta', nota: '5' },
    { squadra: 1, tempo: 1, tipo: 'meta', nota: '' },
    { squadra: 1, tempo: 1, tipo: 'trasf', nota: '6' },
    { squadra: 2, tempo: 2, tipo: 'meta', nota: '62' },
  ];
  s.gialli = [{ squadra: 2, cognome: 'Neri', maglia: '7', tessera: '999', tempo: '1', minuto: '30' }];
  s.mail.fogli = { B: 2, DAA: 0, DAE: 1, DOC: 0 };
  return s;
}
