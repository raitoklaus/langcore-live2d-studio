import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampMiniStagePan,
  clampMiniStageZoom,
  closeMiniStageWindow,
  cycleMiniStageBackground,
  isDocumentPipSupported,
  MINI_STAGE_DEFAULT_ZOOM,
  MINI_STAGE_MAX_ZOOM,
  MINI_STAGE_MIN_ZOOM,
  shouldShowMiniStageButton,
  syncDocumentStyles,
  syncMiniStageTheme,
} from '../src/bridge/miniStagePip.ts';

test('isDocumentPipSupported detects Document Picture-in-Picture capability accurately', () => {
  assert.equal(isDocumentPipSupported(null), false);
  assert.equal(isDocumentPipSupported({}), false);
  assert.equal(isDocumentPipSupported({ documentPictureInPicture: undefined }), false);
  assert.equal(
    isDocumentPipSupported({
      documentPictureInPicture: /** @type {any} */ ({ window: null }),
    }),
    false
  );
  assert.equal(
    isDocumentPipSupported({
      documentPictureInPicture: /** @type {any} */ ({
        window: null,
        requestWindow: async () => ({}),
      }),
    }),
    true
  );
});

test('shouldShowMiniStageButton enforces strict mutual exclusion with Electron pet and mobile', () => {
  // Desktop static web with Document PiP -> show
  assert.equal(
    shouldShowMiniStageButton({
      petBridgeAvailable: false,
      petBridgeChecked: true,
      isMobile: false,
      pipSupported: true,
    }),
    true
  );

  // Before bridge probe completes -> hide to avoid flashing wrong button in dev mode
  assert.equal(
    shouldShowMiniStageButton({
      petBridgeAvailable: false,
      petBridgeChecked: false,
      isMobile: false,
      pipSupported: true,
    }),
    false
  );

  // Local Electron bridge available -> strictly hide Mini Stage
  assert.equal(
    shouldShowMiniStageButton({
      petBridgeAvailable: true,
      petBridgeChecked: true,
      isMobile: false,
      pipSupported: true,
    }),
    false
  );

  // Mobile viewport (< 1024px) -> hide
  assert.equal(
    shouldShowMiniStageButton({
      petBridgeAvailable: false,
      petBridgeChecked: true,
      isMobile: true,
      pipSupported: true,
    }),
    false
  );

  // Firefox / Safari (no Document PiP) -> hide
  assert.equal(
    shouldShowMiniStageButton({
      petBridgeAvailable: false,
      petBridgeChecked: true,
      isMobile: false,
      pipSupported: false,
    }),
    false
  );
});

test('syncDocumentStyles copies inline styles and stylesheet links into target document head', () => {
  const appended = [];
  const sourceDoc = {
    head: {
      querySelectorAll: () => [
        { tagName: 'STYLE', textContent: ':root { --md-sys-color-primary: #2557d6; }' },
        {
          tagName: 'LINK',
          rel: 'stylesheet',
          href: 'http://localhost:4173/assets/index-abc.css',
          media: 'all',
          crossOrigin: 'anonymous',
        },
        { tagName: 'LINK', rel: 'stylesheet', href: '' },
      ],
    },
  };
  const targetDoc = {
    head: {
      appendChild: (node) => {
        appended.push(node);
        return node;
      },
    },
    createElement: (tagName) => ({ tagName }),
  };

  const count = syncDocumentStyles(sourceDoc, targetDoc);
  assert.equal(count, 2);
  assert.equal(appended.length, 2);
  assert.deepEqual(appended[0], {
    tagName: 'style',
    textContent: ':root { --md-sys-color-primary: #2557d6; }',
  });
  assert.deepEqual(appended[1], {
    tagName: 'link',
    rel: 'stylesheet',
    href: 'http://localhost:4173/assets/index-abc.css',
    media: 'all',
    crossOrigin: 'anonymous',
  });
});

test('syncMiniStageTheme updates data-theme and lang attributes on PiP documentElement', () => {
  const attrs = new Map();
  const fakeDocEl = {
    lang: '',
    setAttribute(k, v) {
      attrs.set(k, v);
    },
  };
  const fakeWin = /** @type {any} */ ({
    document: { documentElement: fakeDocEl },
  });

  syncMiniStageTheme(fakeWin, 'dark', 'zh-CN');
  assert.equal(attrs.get('data-theme'), 'dark');
  assert.equal(fakeDocEl.lang, 'zh-CN');

  syncMiniStageTheme(fakeWin, 'light');
  assert.equal(attrs.get('data-theme'), 'light');
  assert.equal(fakeDocEl.lang, 'zh-CN');
});

test('cycleMiniStageBackground, zoom/pan clamps, and closeMiniStageWindow are idempotent and bounded', () => {
  assert.equal(cycleMiniStageBackground('theme'), 'dark');
  assert.equal(cycleMiniStageBackground('dark'), 'chroma');
  assert.equal(cycleMiniStageBackground('chroma'), 'theme');

  assert.equal(clampMiniStageZoom(0.1), MINI_STAGE_MIN_ZOOM);
  assert.equal(clampMiniStageZoom(9.9), MINI_STAGE_MAX_ZOOM);
  assert.equal(clampMiniStageZoom(Number.NaN), MINI_STAGE_DEFAULT_ZOOM);
  assert.equal(clampMiniStagePan(-2.5), -0.8);
  assert.equal(clampMiniStagePan(3.2), 0.8);
  assert.equal(clampMiniStagePan(Number.POSITIVE_INFINITY), 0);

  let closeCalls = 0;
  const fakeOpenWin = {
    closed: false,
    close() {
      closeCalls++;
      this.closed = true;
    },
  };
  closeMiniStageWindow(fakeOpenWin);
  closeMiniStageWindow(fakeOpenWin);
  closeMiniStageWindow(null);
  assert.equal(closeCalls, 1);
});

test('PiP uses loaded CSS immediately, preserves media and falls back for restricted CSSOM', () => {
  const appended = [];
  const nodes = [
    { tagName: 'LINK', href: '/app.css', media: 'screen', sheet: { cssRules: [
      { cssText: '.stage { width: 100%; }' }, { cssText: '.tools { display: flex; }' },
    ] } },
    { tagName: 'LINK', href: 'https://cdn.example.org/font.css', sheet: {
      get cssRules() { throw new Error('SecurityError'); },
    } },
  ];
  const count = syncDocumentStyles(
    { head: { querySelectorAll: () => nodes } },
    { head: { appendChild: (el) => appended.push(el) }, createElement: (tagName) => ({ tagName }) }
  );
  assert.equal(count, 2);
  assert.deepEqual(appended[0], {
    tagName: 'style', media: 'screen', textContent: '.stage { width: 100%; }\n.tools { display: flex; }',
  });
  assert.deepEqual(appended[1], { tagName: 'link', rel: 'stylesheet', href: 'https://cdn.example.org/font.css' });
});
