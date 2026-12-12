import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createServer } from 'vite';

// Exercise the same raw imports and glob mapping used by the lazy export chunk.
test('VTube Studio exports retain helper sources, notices and the full code license', async (t) => {
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { loadVtsKitFiles } = await vite.ssrLoadModule('/src/export/vtsKitFiles.ts');
  const files = await loadVtsKitFiles();
  const byPath = new Map(files.map(({ path, text }) => [path, text]));
  assert.equal(byPath.size, files.length);
  const source = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
  assert.equal(byPath.get('licenses/AGPL-3.0.txt'), source('LICENSE'));
  for (const name of ['get-vts-kit.py', 'AGENTS.export.md', 'CLAUDE.export.md', 'STUDIO-NOTICE.md']) {
    assert.equal(byPath.get(name.replace('.export.md', '.md')), source('src/export/vtsKit/' + name));
  }
  assert.match(byPath.get('STUDIO-NOTICE.md'), /licenses\/AGPL-3\.0\.txt/);
});
