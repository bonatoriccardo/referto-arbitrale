import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leggiAccessToken } from '../tools/pass.js';

const json = JSON.stringify({ access_token: 'tok.en.x', refresh_token: 'r' });
const b64 = 'base64-' + Buffer.from(json).toString('base64url');

test('cookie intero', () => assert.equal(leggiAccessToken(`a=1; sb-abcd-auth-token=${encodeURIComponent(json)}`, 'abcd'), 'tok.en.x'));
test('due pezzi, anche fuori ordine', () => {
  const m = Math.floor(json.length / 2);
  const h = `sb-abcd-auth-token.1=${encodeURIComponent(json.slice(m))}; sb-abcd-auth-token.0=${encodeURIComponent(json.slice(0, m))}`;
  assert.equal(leggiAccessToken(h, 'abcd'), 'tok.en.x');
});
test('prefisso base64-', () => assert.equal(leggiAccessToken(`sb-abcd-auth-token=${b64}`, 'abcd'), 'tok.en.x'));
test('assente o altro progetto -> null', () => {
  assert.equal(leggiAccessToken('a=1', 'abcd'), null);
  assert.equal(leggiAccessToken(`sb-zzzz-auth-token=${b64}`, 'abcd'), null);
  assert.equal(leggiAccessToken('', 'abcd'), null);
});
test('JSON rotto -> null', () => assert.equal(leggiAccessToken('sb-abcd-auth-token={rotto', 'abcd'), null));
