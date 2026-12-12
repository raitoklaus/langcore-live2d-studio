import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { parseCreator } from '../src/characters/creator.ts';

test('every bundled pack provides a creator and an HTTPS attribution link', () => {
  const dir = new URL('../src/characters/', import.meta.url);
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const pack = JSON.parse(readFileSync(new URL(entry.name + '/pack.json', dir), 'utf8'));
    assert.ok(parseCreator(pack.creator), entry.name);
  }
});

test('invalid external credits are ignored', () => {
  for (const url of ['javascript:alert(1)', '/relative', 'http://example.org', 'https://user@example.org']) {
    assert.equal(parseCreator({ name: 'Creator', url }), undefined);
  }
  assert.equal(parseCreator({ name: ' ', url: 'https://example.org' }), undefined);
});
