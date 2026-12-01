import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const fields = JSON.parse(readFileSync(new URL('../src/fields.json', import.meta.url)));

test('campi chiave presenti', () => {
  for (const k of ['MOD A!D7', 'CARTELLINO!A9', 'MOD D!A14', 'Mail!B38']) assert.ok(fields[k], k);
});
test('ogni campo sta dentro una pagina A4', () => {
  for (const [k, f] of Object.entries(fields)) {
    assert.ok(f.page >= 0 && f.page <= 5, k);
    assert.ok(f.x >= 0 && f.x + f.w <= 595.3 && f.y >= 0 && f.y + f.h <= 841.9 && f.w > 0 && f.h > 0, k);
  }
});
