import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { sourceArchive } from '../config/sourceArchive.ts';

test('demo ZIP ships only LangCore art, preserves notices and publishes the same text-only README', () => {
  const plugin = sourceArchive();
  const files = new Map();
  plugin.config();
  plugin.generateBundle.call({ emitFile: ({ fileName, source }) => files.set(fileName, source) });
  const zip = unzipSync(files.get('downloads/langcore-source.zip'));
  const prefix = 'langcore-live2d-studio/';
  const paths = Object.keys(zip).map(key => {
    assert.ok(key.startsWith(prefix) && !key.includes('..'));
    return key.slice(prefix.length);
  });
  const read = path => Buffer.from(zip[prefix + path]);
  const rig = JSON.parse(read('public/model/rig.json'));
  const textures = rig.parts.map(part => 'public/' + part.src.slice(2));
  const images = paths.filter(path => /\.(png|jpe?g|webp|svg|gif|avif|mp4|webm|m4a|mp3|wav|mov)$/i.test(path));
  assert.deepEqual(new Set(images), new Set(['public/model/avatar.png', ...textures]));
  assert.deepEqual(paths.filter(path => path.endsWith('/pack.json')), ['src/characters/langcore/pack.json']);
  assert.equal(paths.some(path => path.startsWith('public/characters/')), false);
  for (const path of ['LICENSE', 'docs/ASSETS_LICENSE.md', 'public/model/NOTICE.txt', 'public/model/rig.json', ...images]) {
    assert.ok(read(path).equals(readFileSync(path)), path);
  }
  const instructions = read('README.txt').toString();
  assert.equal(instructions, files.get('downloads/README.txt'));
  assert.doesNotMatch(instructions, /<[^>]+>|!\[|\]\(|\.(gif|png|jpe?g|webp|mp4|webm)\b/i);
  for (const text of [instructions, read('public/model/NOTICE.txt').toString()]) {
    assert.match(text, /Copyright .*Misakago/);
    assert.match(text, /禁止商用/);
    assert.match(text, /CC BY-NC-ND 4\.0/);
  }
});
