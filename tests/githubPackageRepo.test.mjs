import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAllowedGitHubCdnUrl,
  isPinnedGitRef,
  isSafeCssGradient,
  isSafeRepoRelativePath,
  joinSafeRepoPath,
} from '../src/packages/packageProtocol.ts';
import {
  buildSmartRepoBaseUrls,
  fetchGitHubPackage,
  parsePackageSpecList,
} from '../src/packages/githubPackageRepo.ts';
import { parseGitHubRepoSpec } from '../src/accessories/githubAccessoryRepo.ts';

test('isPinnedGitRef distinguishes semver tags and commit SHAs from floating branches', () => {
  assert.equal(isPinnedGitRef('v1.2.3'), true);
  assert.equal(isPinnedGitRef('1.0.0-beta.1'), true);
  assert.equal(isPinnedGitRef('a1b2c3d'), true);
  assert.equal(isPinnedGitRef('0123456789abcdef0123456789abcdef01234567'), true);
  assert.equal(isPinnedGitRef('main'), false);
  assert.equal(isPinnedGitRef('feat/accessories'), false);
});

test('buildSmartRepoBaseUrls prefers jsDelivr for pinned refs/assets and raw for floating manifests', () => {
  const mainRepo = parseGitHubRepoSpec('Misakago/demo');
  assert.ok(mainRepo);
  assert.ok(buildSmartRepoBaseUrls(mainRepo, 'manifest')[0].startsWith('https://raw.githubusercontent.com/'));
  assert.ok(buildSmartRepoBaseUrls(mainRepo, 'asset')[0].startsWith('https://cdn.jsdelivr.net/gh/'));

  const tagRepo = parseGitHubRepoSpec('Misakago/demo@v1.0.0');
  assert.ok(tagRepo);
  assert.ok(buildSmartRepoBaseUrls(tagRepo, 'manifest')[0].startsWith('https://cdn.jsdelivr.net/gh/'));
  assert.ok(buildSmartRepoBaseUrls(tagRepo, 'asset')[0].startsWith('https://cdn.jsdelivr.net/gh/'));
});

test('parsePackageSpecList deduplicates specs and rejects invalid entries', () => {
  const list = parsePackageSpecList('Misakago/a, https://github.com/Misakago/b, evil.com/x, Misakago/a');
  assert.deepEqual(
    list.map((r) => r.spec),
    ['Misakago/a', 'Misakago/b']
  );
});

test('path, CDN URL, and CSS gradient validators block traversal and injection', () => {
  assert.equal(isSafeRepoRelativePath('characters/oc/pack.json', ['.json']), true);
  assert.equal(isSafeRepoRelativePath('../secret.json', ['.json']), false);
  assert.equal(isSafeRepoRelativePath('plugins/a.js', ['.json']), false);
  assert.equal(joinSafeRepoPath('characters/oc', 'parts/face.png'), 'characters/oc/parts/face.png');
  assert.equal(joinSafeRepoPath('characters/oc', '../evil.png'), null);

  assert.equal(
    isAllowedGitHubCdnUrl('https://cdn.jsdelivr.net/gh/Misakago/demo@v1.0.0/parts/a.png', ['.png']),
    true
  );
  assert.equal(
    isAllowedGitHubCdnUrl('https://evil.com/parts/a.png', ['.png']),
    false
  );
  assert.equal(
    isAllowedGitHubCdnUrl('https://raw.githubusercontent.com/a/b/main/../x.png', ['.png']),
    false
  );

  assert.equal(isSafeCssGradient('linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)'), true);
  assert.equal(isSafeCssGradient('radial-gradient(circle at 50% 40%, #17223a 0%, #090d16 100%)'), true);
  assert.equal(isSafeCssGradient('url(https://evil.com/bg.png)'), false);
  assert.equal(isSafeCssGradient('linear-gradient(#000,#fff); background: url(x)'), false);
});

test('fetchGitHubPackage loads unified langcore.json and falls back to accessories.json', async () => {
  const responses = new Map([
    [
      'https://raw.githubusercontent.com/Misakago/unified-demo/main/langcore.json',
      {
        schema: 1,
        name: { en: 'Unified Demo', 'zh-CN': '统一示例' },
        author: 'Misakago',
        license: 'MIT',
        accessories: [
          { id: 'hat', name: 'Hat', file: 'assets/hat.png', anchor: 'head', x: 0, y: 0.1, scale: 1.1 },
        ],
        plugins: [
          {
            id: 'pomo',
            kind: 'sandbox',
            name: 'Pomodoro',
            entry: 'plugins/pomo/index.html',
            ui: { mode: 'widget', width: 260, height: 160 },
            permissions: ['expressions:trigger', 'unknown:perm'],
          },
          {
            id: 'widget-ok',
            kind: 'sandbox',
            name: 'Widget OK',
            entry: 'plugins/widget/index.html',
            ui: { mode: 'widget', width: 260, height: 160 },
            permissions: ['ui:widget'],
          },
        ],
      },
    ],
    [
      'https://raw.githubusercontent.com/Misakago/legacy-acc/main/accessories.json',
      {
        schema: 1,
        name: 'Legacy Accessories',
        items: [
          { id: 'bow', name: 'Bow', file: 'assets/bow.png', anchor: 'head', x: 0, y: 0, scale: 1 },
        ],
      },
    ],
  ]);

  const mockFetch = async (url) => {
    const body = responses.get(String(url));
    if (!body) return { ok: false, status: 404 };
    return { ok: true, status: 200, json: async () => body };
  };

  const unified = await fetchGitHubPackage('Misakago/unified-demo', mockFetch);
  assert.equal(unified.manifestKind, 'unified');
  assert.equal(unified.accessories.length, 1);
  assert.equal(unified.plugins.length, 2);
  assert.equal(unified.plugins[0].kind, 'sandbox');
  if (unified.plugins[0].kind === 'sandbox') {
    assert.deepEqual(unified.plugins[0].permissions, ['expressions:trigger']);
    // Without explicit ui:widget permission, widget mode must downgrade to headless
    assert.equal(unified.plugins[0].uiMode, 'headless');
  }
  assert.equal(unified.plugins[1].kind, 'sandbox');
  if (unified.plugins[1].kind === 'sandbox') {
    assert.deepEqual(unified.plugins[1].permissions, ['ui:widget']);
    assert.equal(unified.plugins[1].uiMode, 'widget');
  }

  const legacy = await fetchGitHubPackage('Misakago/legacy-acc', mockFetch);
  assert.equal(legacy.manifestKind, 'accessories');
  assert.equal(legacy.accessories.length, 1);
  assert.equal(legacy.accessories[0].id, 'bow');
});
