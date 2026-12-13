// ==UserScript==
// @name         NicoPocket
// @namespace    https://github.com/rhawkzkp/NicoPocket
// @version      0.3.4
// @description  スマホ版ニコニコ動画からPC版へ自動移行し、PC版（トップ・動画トップ・視聴・検索・ランキング・おすすめ・ショート・新着・マイページ・ユーザー等）をスマホ向けに最適化
// @author       rhawkzkp
// @match        https://www.nicovideo.jp/*
// @match        https://sp.nicovideo.jp/*
// @updateURL    https://raw.githubusercontent.com/rhawkzkp/NicoPocket/main/NicoPocket.user.js
// @downloadURL  https://raw.githubusercontent.com/rhawkzkp/NicoPocket/main/NicoPocket.user.js
// @run-at       document-start
// @grant        GM_addStyle
// @grant        unsafeWindow
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  /* =========================================
     0. スマホ版→PC版自動移行・画面幅ガード・主要セレクタ定数・共通判定ヘルパー
     ========================================= */
  const SP_HOST = 'sp.nicovideo.jp';
  const PC_HOST = 'www.nicovideo.jp';
  const SP_REDIRECT_EXCLUDED_PATH_RE = /^\/(?:v\d+\/change_mode|api)(?:\/|$)/i;
  const SP_REDIRECT_GUARD_KEY = 'nm_sp_redirect_guard';
  const SP_REDIRECT_GUARD_WINDOW_MS = 5000;
  const SP_REDIRECT_MAX_ATTEMPTS = 2;

  function hasUsePcCookie() {
    try {
      return /(?:^|;\s*)usepc=1(?:;|$)/.test(document.cookie || '');
    } catch {
      return false;
    }
  }

  function ensureUsePcCookie() {
    if (hasUsePcCookie()) return true;
    try {
      document.cookie = 'usepc=1; domain=.nicovideo.jp; path=/; max-age=31536000; Secure; SameSite=Lax';
    } catch {
      return false;
    }
    return hasUsePcCookie();
  }

  function buildPcUrlFromSp(rawUrl, options = {}) {
    let url;
    try {
      url = new URL(rawUrl, location.href);
    } catch {
      return null;
    }
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.hostname.toLowerCase() !== SP_HOST) {
      return null;
    }
    if (SP_REDIRECT_EXCLUDED_PATH_RE.test(url.pathname)) {
      return null;
    }
    url.protocol = 'https:';
    url.hostname = PC_HOST;
    if (url.port === '80' || url.port === '443') {
      url.port = '';
    }
    if (options.forceRedirectedParam) {
      url.searchParams.set('redirected', '1');
    } else if (options.stripRedirectedParam && url.searchParams.get('redirected') === '1') {
      url.searchParams.delete('redirected');
    }
    return url.href;
  }

  function redirectFromSpHostIfNeeded() {
    if (location.hostname.toLowerCase() !== SP_HOST) return false;
    if (SP_REDIRECT_EXCLUDED_PATH_RE.test(location.pathname)) return true;

    const cookieReady = ensureUsePcCookie();
    const guardKey = buildPcUrlFromSp(location.href, { stripRedirectedParam: true }) || location.pathname;
    const now = Date.now();
    let attempt = 1;
    let storageAvailable = false;

    try {
      const rawGuard = window.sessionStorage.getItem(SP_REDIRECT_GUARD_KEY);
      let prevCount = 0;
      if (rawGuard) {
        const parsed = JSON.parse(rawGuard);
        if (
          parsed &&
          parsed.key === guardKey &&
          typeof parsed.ts === 'number' &&
          now - parsed.ts < SP_REDIRECT_GUARD_WINDOW_MS &&
          typeof parsed.count === 'number'
        ) {
          prevCount = parsed.count;
        }
      }
      attempt = prevCount + 1;
      if (attempt > SP_REDIRECT_MAX_ATTEMPTS) {
        console.warn('[NicoPocket] SP→PC 自動移行のループを検知したため、リダイレクトを中止しました。', location.href);
        return true;
      }
      window.sessionStorage.setItem(
        SP_REDIRECT_GUARD_KEY,
        JSON.stringify({ key: guardKey, ts: now, count: attempt })
      );
      storageAvailable = true;
    } catch {
      storageAvailable = false;
    }

    if (!storageAvailable) {
      try {
        const curParams = new URLSearchParams(location.search);
        if (curParams.get('redirected') === '1' && document.referrer) {
          const refUrl = new URL(document.referrer);
          if (refUrl.hostname.toLowerCase() === PC_HOST && refUrl.pathname === location.pathname) {
            console.warn('[NicoPocket] SP→PC 自動移行のループを検知したため、リダイレクトを中止しました。', location.href);
            return true;
          }
        }
      } catch {
        // ignore
      }
    }

    const forceRedirectedParam = !cookieReady || !storageAvailable || attempt >= 2;
    const targetUrl = buildPcUrlFromSp(location.href, {
      forceRedirectedParam,
      stripRedirectedParam: !forceRedirectedParam
    });
    if (targetUrl) {
      window.location.replace(targetUrl);
    }
    return true;
  }

  if (redirectFromSpHostIfNeeded()) return;

  // スマホ縦向き（幅767px以下）に加え、スマホ横向き（932×430 等を含む幅960px以下×高さ500px以下のタッチ端末）でのみ有効化する。
  // Media Queries Level 3 互換のためカンマ区切り要素に余分な外側括弧を付けない。
  // 画面回転・リサイズで境界を跨いだ際は再読み込みなしで即座に有効/無効を切り替える。
  const MOBILE_VIEWPORT_QUERY =
    '(max-width: 767px), (max-width: 960px) and (max-height: 500px) and (hover: none) and (pointer: coarse)';
  const mobileMql = typeof window.matchMedia === 'function' ? window.matchMedia(MOBILE_VIEWPORT_QUERY) : null;

  // 主要DOMセレクタ定数（ニコニコ側のDOM変更時はまずここを確認・修正する）
  // 配列は先頭がプライマリ、2番目以降がプライマリ未検出時のフォールバック。
  const SEL = {
    // CommonHeader / 共通ヘッダー
    COMMON_HEADER: '#CommonHeader',
    COMMON_HEADER_ROOT: '#CommonHeader .nico-CommonHeaderRoot',
    SPA_SUB_HEADER: '#CommonHeader + header',
    SPA_FALLBACK_HEADER: '#root > div > header',
    CH_RIGHT_ROW:
      '#CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child',
    CH_BELL: [
      '#CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> svg):not(:has(> div > img)):not(:has(> div > svg))',
      '#CommonHeader [aria-label*="お知らせ"], #CommonHeader [aria-label*="通知"]'
    ],
    CH_PROFILE: [
      '#CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> div > img), #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> div > svg)',
      '#CommonHeader [aria-label*="アカウント"], #CommonHeader [aria-label*="プロフィール"]'
    ],
    CH_OPEN_PANEL:
      '#CommonHeader .nico-CommonHeaderRoot > div:not(:has(> div > a[href*="cmnhd_ref"])):not(:has(> div > a > img)):not(:has(> div > a[href*="header_top_priority"])):not(:empty)',
    CH_OSHIRASE_LINK: 'a[href*="oshirase"], a[href*="inform.nicovideo.jp"]',
    PREVENT_BODY_SCROLL_CLASS: 'CommonHeader-preventBodyScroll',

    // 視聴プレイヤー・タップゾーン
    FULLSCREEN_TARGET: ['[data-styling-name="fullscreen-target"]', '.PlayerPresenter'],
    PLAYER_TAP_AREA: [
      '[data-styling-name="fullscreen-target"] .PlayerPresenter > div:first-child',
      '.PlayerPresenter > div:first-child'
    ],
    PLAYER_PRESENTER: [
      '[data-styling-name="fullscreen-target"] .PlayerPresenter',
      '.PlayerPresenter'
    ],
    PLAYER_CONTEXT_TRIGGER: [
      '[data-styling-name="fullscreen-target"] [data-part="context-trigger"]',
      '.PlayerPresenter [data-part="context-trigger"]'
    ],
    FLOATING_BAR: [
      '[data-styling-area="floating"]',
      '[data-styling-name="fullscreen-target"] div:has(> div button[aria-label*="全画面"]):not(:has(video))'
    ],
    SEEK_INTERACTIVE: [
      '[data-styling-area="floating"] [data-interactive="true"]',
      '[data-styling-area="floating"] div:has(> [aria-label="video - currentTime"]) > [data-interactive="true"]'
    ],
    SEEK_TRACK_CONTAINER: [
      '[data-styling-area="floating"] > div > div:first-child:has([data-interactive="true"])',
      '[data-styling-area="floating"] div:has(> div [data-interactive="true"])'
    ],
    PLAYER_VIDEO: ['[data-styling-name="fullscreen-target"] video', '.PlayerPresenter video', 'main video'],
    SEEK_FORWARD_BTNS: [
      '[data-styling-area="floating"] button[aria-label="10 秒送る"]',
      '[data-styling-area="floating"] button[aria-label*="秒送る"]'
    ],
    SEEK_BACKWARD_BTNS: [
      '[data-styling-area="floating"] button[aria-label="10 秒戻る"]',
      '[data-styling-area="floating"] button[aria-label*="秒戻る"]'
    ],
    PLAYER_INTERACTIVE_IGNORE:
      'button, a[href], input, select, textarea, label, [role="button"], [role="menuitem"], [role="dialog"], [data-nvpc-scope="watch-floating-panel"]',

    // 視聴サブUI（コメントリスト・コンテンツツリー・設定/共有パネル）
    COMMENT_LIST_TRIGGERS: [
      'div[class*="grid-area_[sidebar]"] [aria-label*="コメントリスト"]',
      'main aside [aria-label*="コメントリスト"]',
      '[aria-label*="コメントリスト"]'
    ],
    COMMENT_OPEN_BODY: ':scope > div[aria-hidden="false"]',
    CONTENT_TREE_LINKS: [
      'div[class*="grid-area_[bottom]"] > section a[href*="commons.nicovideo.jp"]',
      'section a[data-anchor-area="content_tree"]',
      'section a[href*="commons.nicovideo.jp"]'
    ],
    WATCH_FLOATING_PANELS: [
      '[data-nvpc-scope="watch-floating-panel"][data-nvpc-part="content"]',
      '[data-nvpc-part="floating"] > section[data-nvpc-part="content"]'
    ],

    // ポータル・いいね・トースト
    LIKE_BUTTONS: [
      '[data-element-name="like"]',
      'button[data-element-area="video_action"][aria-label*="いいね"]'
    ],
    POPOVER_CONTENTS: '[data-scope="hover-card"][data-part="content"], [data-scope="popover"][data-part="content"]',
    LIKE_THANKS_CANDIDATES:
      '[data-scope="hover-card"][data-part="content"], [data-scope="popover"][data-part="content"], [data-scope="dialog"][data-part="content"]',
    POPOVER_POSITIONER: '[data-part="positioner"]',
    TOAST_ROOTS: '[data-scope="toast"][data-part="root"]',

    // 自己診断用ページ主要コンテナ
    SPA_CONTENT: 'div[aria-label="nicovideo-content"]',
    SPA_HEADER_ANY: ['#CommonHeader + header', '#root > div > header', '#CommonHeader'],
    LEGACY_TOP: '.TopPage',
    LEGACY_VIDEO_TOP: '.BaseLayout-container',
    LEGACY_USER: ['.UserPage', '#UserPage-app', '.BaseUniLayout-main']
  };

  function toSelectorList(selectors) {
    return Array.isArray(selectors) ? selectors : [selectors];
  }

  function queryFirst(selectors, root = document) {
    if (!root || typeof root.querySelector !== 'function') return null;
    const list = toSelectorList(selectors);
    for (let i = 0; i < list.length; i++) {
      try {
        const el = root.querySelector(list[i]);
        if (el) return el;
      } catch {
        // ブラウザ未対応セレクタが混ざっても次のフォールバックへ進む
      }
    }
    return null;
  }

  function queryAllWithFallback(selectors, root = document) {
    if (!root || typeof root.querySelectorAll !== 'function') return [];
    const list = toSelectorList(selectors);
    for (let i = 0; i < list.length; i++) {
      try {
        const found = root.querySelectorAll(list[i]);
        if (found.length > 0) return Array.from(found);
      } catch {
        // ブラウザ未対応セレクタが混ざっても次のフォールバックへ進む
      }
    }
    return [];
  }

  function closestFirst(el, selectors) {
    if (!el || typeof el.closest !== 'function') return null;
    const list = toSelectorList(selectors);
    for (let i = 0; i < list.length; i++) {
      try {
        const match = el.closest(list[i]);
        if (match) return match;
        // 現在の優先セレクタに一致する要素がページ上に存在する場合、対象外領域のクリック時に誤ってフォールバックへ流さない
        if (i < list.length - 1 && document.querySelector(list[i])) {
          return null;
        }
      } catch {
        // ignore
      }
    }
    return null;
  }

  function isMobileViewport() {
    return mobileMql ? Boolean(mobileMql.matches) : window.innerWidth <= 767;
  }

  function getPageType() {
    return document.documentElement.getAttribute('data-nm-page') || detectPageType(location.pathname);
  }

  function getLayoutMode() {
    return document.documentElement.getAttribute('data-nm-layout') || 'none';
  }

  function isMobileActive() {
    return isMobileViewport() && document.documentElement.getAttribute('data-nm-active') === 'true';
  }

  function detectPageType(pathname) {
    if (/^\/watch\//.test(pathname)) return 'watch';
    if (/^\/(search|tag|search_shorts|series_search|mylist_search|user_search)(\/|$)/.test(pathname)) {
      return 'search';
    }
    if (/^\/ranking(\/|$)/.test(pathname)) return 'ranking';
    if (/^\/recommendations(\/|$)/.test(pathname)) return 'recommendations';
    if (/^\/shorts(\/|$)/.test(pathname)) return 'shorts';
    if (/^\/newarrival(\/|$)/.test(pathname)) return 'newarrival';
    if (pathname === '/' || pathname === '') return 'top';
    if (/^\/video_top(\/|$)/.test(pathname)) return 'video_top';
    if (/^\/(my|user|mylist|series)(\/|$)/.test(pathname)) return 'user';
    return 'other';
  }

  function detectLayoutMode(type) {
    if (type === 'top' || type === 'video_top' || type === 'user') return 'legacy';
    if (type !== 'other') return 'spa';
    return 'none';
  }

  function ensureViewportMeta(layout) {
    // Legacy ページはサーバー HTML に viewport メタが無く、未挿入時はレイアウト幅が 980px 扱いになって
    // matchMedia 判定が偽になるため、レイアウト判定が legacy の時点で先に補完する（PC 閲覧時も無害）。
    const effectiveLayout = layout || detectLayoutMode(detectPageType(location.pathname));
    if (effectiveLayout !== 'legacy') return;
    const head = document.head || document.getElementsByTagName('head')[0];
    if (!head) return;
    if (document.querySelector('meta[name="viewport"]')) return;
    const meta = document.createElement('meta');
    meta.name = 'viewport';
    meta.content = 'width=device-width, initial-scale=1';
    meta.setAttribute('data-nm-viewport', 'true');
    head.appendChild(meta);
  }

  let syncMainObserverHook = null;

  function syncPageType() {
    const type = detectPageType(location.pathname);
    const layout = detectLayoutMode(type);
    const docEl = document.documentElement;
    if (docEl.getAttribute('data-nm-page') !== type) {
      docEl.setAttribute('data-nm-page', type);
    }
    ensureViewportMeta(layout);
    if (isMobileViewport()) {
      ensureUsePcCookie();
    }
    const isActive = isMobileViewport() && layout !== 'none';
    if (isActive) {
      if (docEl.getAttribute('data-nm-layout') !== layout) {
        docEl.setAttribute('data-nm-layout', layout);
      }
      if (docEl.getAttribute('data-nm-active') !== 'true') {
        docEl.setAttribute('data-nm-active', 'true');
      }
    } else {
      if (docEl.hasAttribute('data-nm-layout')) {
        docEl.removeAttribute('data-nm-layout');
      }
      if (docEl.hasAttribute('data-nm-active')) {
        docEl.removeAttribute('data-nm-active');
      }
      if (docEl.hasAttribute('data-nm-fullscreen')) {
        docEl.removeAttribute('data-nm-fullscreen');
      }
    }
    if (syncMainObserverHook) {
      syncMainObserverHook();
    }
    return type;
  }

  // document-start 時点で即座にページ種別とビューポートを同期
  syncPageType();
  document.addEventListener('DOMContentLoaded', () => {
    syncPageType();
  });

  GM_addStyle(`
    @media ${MOBILE_VIEWPORT_QUERY} {
    /* =========================================
       1. 共通（視聴・検索・ランキング）：横はみ出し＆メニュー開閉時のズレ防止
       ========================================= */
    html[data-nm-active="true"],
    html[data-nm-active="true"] body {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      padding-right: 0 !important;
      margin-right: 0 !important;
      overflow-x: clip !important;
      scrollbar-gutter: auto !important;
      --sizes-web-drawer-current-width: 0px !important;
      --sizes-common-header-height: 44px !important;
      --sizes-common-header-in-view-height: 44px !important;
    }

    /* プロフィール／お知らせメニュー展開時：背景スクロール抑止＋上部バーを y:0 に固定し隙間・消失を防止 (SPA) */
    html[data-nm-layout="spa"]:has(> body.CommonHeader-preventBodyScroll) {
      overflow: hidden !important;
      overscroll-behavior: none !important;
    }

    html[data-nm-layout="spa"] body.CommonHeader-preventBodyScroll {
      position: static !important;
      top: auto !important;
      left: auto !important;
      overflow: hidden !important;
      overscroll-behavior: none !important;
    }

    html[data-nm-layout="spa"] body.CommonHeader-preventBodyScroll #CommonHeader {
      position: fixed !important;
      top: 0 !important;
      left: 0 !important;
      right: 0 !important;
      margin-bottom: 0 !important;
      z-index: 2002 !important;
    }

    html[data-nm-layout="spa"] body.CommonHeader-preventBodyScroll #CommonHeader + header {
      position: fixed !important;
      top: 0 !important;
      left: 0 !important;
      right: 0 !important;
      z-index: 2001 !important;
    }

    /* 上部バー fixed 化に伴うメインコンテンツの 44px 押し上がり（背景ズレ）を防止 */
    html[data-nm-layout="spa"] body.CommonHeader-preventBodyScroll #CommonHeader + header + main {
      margin-top: 44px !important;
    }

    html[data-nm-layout="spa"] #root,
    html[data-nm-layout="spa"] #root > div {
      --page-scrollbar-width: 0px !important;
      --sizes-web-drawer-current-width: 0px !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      overflow-x: clip !important;
    }

    /* =========================================
       2. SPA共通：上部バーの完全1本化（ログイン／未ログイン両対応・通知ベル復帰）
       [≡] [ニコニコ動画] [検索] [通知] [プロフィール(右端揃え)]
       ========================================= */
    html[data-nm-layout="spa"] #CommonHeader {
      position: relative !important;
      top: auto !important;
      left: 0 !important;
      right: 0 !important;
      width: 100% !important;
      max-width: 100% !important;
      height: 44px !important;
      min-height: 44px !important;
      max-height: 44px !important;
      margin-bottom: -44px !important;
      background: transparent !important;
      border: none !important;
      box-shadow: none !important;
      overflow: visible !important;
      pointer-events: none !important;
      z-index: 102 !important;
    }

    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot {
      position: relative !important;
      width: 100% !important;
      height: 44px !important;
      min-height: 44px !important;
      max-height: 44px !important;
      background: transparent !important;
      overflow: visible !important;
      pointer-events: none !important;
    }

    /* 上部の告知バナー（20周年バナー等）や空スペーサーを非表示にしてアイコン押し下げを防止 */
    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:empty,
    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a > img),
    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="header_top_priority"]) {
      display: none !important;
      pointer-events: none !important;
    }

    /* クリック展開メニュー等は正常に操作可能にする */
    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:not(:has(> div > a[href*="cmnhd_ref"])):not(:has(> div > a > img)):not(:has(> div > a[href*="header_top_priority"])):not(:empty) {
      pointer-events: auto !important;
      overflow: visible !important;
    }

    /* メイン行本体（cmnhd_ref付きロゴを持つ行のみ）を最上部(top: 0)に固定 */
    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) {
      position: absolute !important;
      top: 0 !important;
      left: 0 !important;
      right: 0 !important;
      display: flex !important;
      align-items: center !important;
      justify-content: flex-end !important;
      width: 100% !important;
      height: 44px !important;
      min-height: 44px !important;
      max-height: 44px !important;
      padding: 0 6px !important;
      margin: 0 !important;
      background: transparent !important;
      border: none !important;
      box-sizing: border-box !important;
      overflow: visible !important;
      pointer-events: none !important;
    }

    /* 左ブロック（テレビちゃん＋ニコニコ文字ロゴ）は非表示 */
    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:first-child {
      display: none !important;
    }

    /* 右ブロック（通知ベル＋プロフィール） */
    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child {
      position: relative !important;
      top: auto !important;
      right: auto !important;
      left: auto !important;
      bottom: auto !important;
      transform: none !important;
      width: auto !important;
      min-width: 0 !important;
      height: 44px !important;
      display: flex !important;
      align-items: center !important;
      justify-content: flex-end !important;
      padding: 0 !important;
      margin: 0 !important;
      gap: 4px !important;
      border: none !important;
      box-shadow: none !important;
      background: transparent !important;
      overflow: visible !important;
      pointer-events: auto !important;
    }

    /* プレミアム登録リンク(a)は非表示 */
    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > a {
      display: none !important;
    }

    /* 通知ベルを28px透明アイコンボタンとして配置（ライト/ダーク両対応） */
    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> svg):not(:has(> div > img)):not(:has(> div > svg)) {
      position: relative !important;
      top: auto !important;
      right: auto !important;
      left: auto !important;
      bottom: auto !important;
      transform: none !important;
      width: 28px !important;
      min-width: 28px !important;
      max-width: 28px !important;
      height: 28px !important;
      min-height: 28px !important;
      padding: 0 !important;
      margin: 0 !important;
      border: none !important;
      border-radius: 50% !important;
      background: transparent !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
      cursor: pointer !important;
      overflow: visible !important;
    }

    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> svg):not(:has(> div > img)):not(:has(> div > svg)) > svg {
      width: 20px !important;
      height: 20px !important;
      display: block !important;
      color: var(--colors-action-text-on-base, #252525) !important;
      fill: var(--colors-action-text-on-base, #252525) !important;
    }

    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> svg):not(:has(> div > img)):not(:has(> div > svg)) > svg path {
      fill: currentColor !important;
    }

    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> svg):not(:has(> div > img)):not(:has(> div > svg)) > span {
      top: 2px !important;
      right: 2px !important;
      width: 7px !important;
      height: 7px !important;
    }

    /* プロフィールアイコン外枠を28pxに詰めて右端へ寄せる */
    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> div > img),
    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> div > svg) {
      position: relative !important;
      top: auto !important;
      right: auto !important;
      left: auto !important;
      bottom: auto !important;
      transform: none !important;
      width: 28px !important;
      min-width: 28px !important;
      max-width: 28px !important;
      height: 28px !important;
      min-height: 28px !important;
      padding: 0 !important;
      margin: 0 !important;
      border: none !important;
      background: transparent !important;
      overflow: visible !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
    }

    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> div > img) > div:first-child,
    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> div > svg) > div:first-child {
      width: 28px !important;
      height: 28px !important;
      min-width: 28px !important;
      min-height: 28px !important;
      max-width: 28px !important;
      max-height: 28px !important;
      padding: 0 !important;
      margin: 0 !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
      overflow: hidden !important;
      border-radius: 50% !important;
    }

    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> div > img) > div:first-child > img,
    html[data-nm-layout="spa"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> div > svg) > div:first-child > svg {
      width: 28px !important;
      height: 28px !important;
      min-width: 28px !important;
      min-height: 28px !important;
      object-fit: cover !important;
      display: block !important;
    }

    /* /newarrival 等で #CommonHeader が未マウント時の空ラッパーを非表示 */
    html[data-nm-layout="spa"] #root > div > div[class*="z_commonHeader"]:not(#CommonHeader):empty {
      display: none !important;
    }

    /* 2段目(header)を1本バーの本体にする */
    html[data-nm-layout="spa"] #CommonHeader + header,
    html[data-nm-page="newarrival"] #root > div > header {
      position: relative !important;
      top: auto !important;
      left: 0 !important;
      right: 0 !important;
      width: 100% !important;
      max-width: 100% !important;
      height: 44px !important;
      min-height: 44px !important;
      padding-left: 8px !important;
      padding-right: 42px !important;
      gap: 5px !important;
      z-index: 101 !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="newarrival"]:not(:has(#CommonHeader)) #root > div > header {
      padding-right: 8px !important;
    }

    /* ログイン時（通知ベルあり）は右側余白を広げてアイコン重なりを防止 */
    html[data-nm-layout="spa"]:has(#CommonHeader .nico-CommonHeaderRoot > div > div:last-child > div > svg) #CommonHeader + header,
    html[data-nm-page="newarrival"]:has(#CommonHeader .nico-CommonHeaderRoot > div > div:last-child > div > svg) #root > div > header {
      padding-right: 72px !important;
    }

    html[data-nm-layout="spa"] #CommonHeader + header > button[aria-label="サイドメニューを開く"],
    html[data-nm-page="newarrival"] #root > div > header > button[aria-label="サイドメニューを開く"] {
      width: 28px !important;
      min-width: 28px !important;
      height: 28px !important;
      min-height: 28px !important;
      padding: 0 !important;
      margin: 0 !important;
      border: none !important;
      flex-shrink: 0 !important;
    }

    html[data-nm-layout="spa"] #CommonHeader + header > a[title="ニコニコ動画"],
    html[data-nm-page="newarrival"] #root > div > header > a[title="ニコニコ動画"] {
      margin-left: 0 !important;
      flex-shrink: 0 !important;
      display: flex !important;
      align-items: center !important;
    }

    html[data-nm-layout="spa"] #CommonHeader + header > a[title="ニコニコ動画"] svg,
    html[data-nm-page="newarrival"] #root > div > header > a[title="ニコニコ動画"] svg {
      width: 72px !important;
      min-width: 72px !important;
      height: 14px !important;
    }

    html[data-nm-layout="spa"] #CommonHeader + header > div:nth-of-type(1),
    html[data-nm-page="newarrival"] #root > div > header > div:nth-of-type(1) {
      margin-left: 2px !important;
      flex: 1 1 0% !important;
      width: 0 !important;
      min-width: 0 !important;
      max-width: none !important;
    }

    html[data-nm-layout="spa"] #CommonHeader + header form,
    html[data-nm-page="newarrival"] #root > div > header form {
      min-width: 0 !important;
      max-width: 100% !important;
      width: 100% !important;
      height: 28px !important;
      overflow: hidden !important;
    }

    html[data-nm-layout="spa"] #CommonHeader + header form [data-scope="combobox"],
    html[data-nm-layout="spa"] #CommonHeader + header form [data-scope="combobox"] > div,
    html[data-nm-page="newarrival"] #root > div > header form [data-scope="combobox"],
    html[data-nm-page="newarrival"] #root > div > header form [data-scope="combobox"] > div {
      min-width: 0 !important;
      max-width: 100% !important;
      flex: 1 1 0% !important;
    }

    html[data-nm-layout="spa"] #CommonHeader + header form input,
    html[data-nm-page="newarrival"] #root > div > header form input {
      width: 100% !important;
      min-width: 0 !important;
      font-size: 12px !important;
      padding-left: 10px !important;
      padding-right: 26px !important;
      box-sizing: border-box !important;
    }

    /* 検索ボックスのフォーカス枠・影・ハイライトを無効化 */
    html[data-nm-layout="spa"] #CommonHeader + header form,
    html[data-nm-layout="spa"] #CommonHeader + header form *,
    html[data-nm-layout="spa"] #CommonHeader + header form::before,
    html[data-nm-layout="spa"] #CommonHeader + header form::after,
    html[data-nm-layout="spa"] #CommonHeader + header form *::before,
    html[data-nm-layout="spa"] #CommonHeader + header form *::after,
    html[data-nm-page="newarrival"] #root > div > header form,
    html[data-nm-page="newarrival"] #root > div > header form * {
      outline: none !important;
      box-shadow: none !important;
      border-color: transparent !important;
      -webkit-tap-highlight-color: transparent !important;
    }

    /* 検索入力クリア(✕)ボタンのサイズ調整 */
    html[data-nm-layout="spa"] #CommonHeader + header form button[aria-label="入力値を削除"],
    html[data-nm-page="newarrival"] #root > div > header form button[aria-label="入力値を削除"] {
      width: 20px !important;
      min-width: 20px !important;
      height: 20px !important;
      right: 4px !important;
      padding: 0 !important;
      background: transparent !important;
    }

    html[data-nm-layout="spa"] #CommonHeader + header form button[aria-label="入力値を削除"] svg,
    html[data-nm-page="newarrival"] #root > div > header form button[aria-label="入力値を削除"] svg {
      width: 14px !important;
      height: 14px !important;
    }

    html[data-nm-layout="spa"] #CommonHeader + header form button[aria-label="検索"],
    html[data-nm-page="newarrival"] #root > div > header form button[aria-label="検索"] {
      flex-shrink: 0 !important;
      height: 28px !important;
      padding-left: 8px !important;
      padding-right: 10px !important;
      background-color: var(--colors-action-base) !important;
    }

    html[data-nm-layout="spa"] #CommonHeader + header form button[aria-label="検索"] svg,
    html[data-nm-page="newarrival"] #root > div > header form button[aria-label="検索"] svg {
      width: 16px !important;
      height: 16px !important;
    }

    /* 検索候補ドロップダウンもスマホ画面幅に収める */
    html[data-nm-layout="spa"] [data-scope="combobox"][data-part="positioner"] {
      max-width: calc(100vw - 16px) !important;
      z-index: 15000 !important;
    }

    html[data-nm-layout="spa"] [data-scope="combobox"][data-part="content"] {
      max-width: calc(100vw - 16px) !important;
      max-height: 50dvh !important;
      overflow-y: auto !important;
      overflow-x: hidden !important;
      box-sizing: border-box !important;
    }

    /* 右端の宣伝バナー領域を非表示 */
    html[data-nm-layout="spa"] #CommonHeader + header > div:last-child,
    html[data-nm-page="newarrival"] #root > div > header > div:last-child {
      display: none !important;
    }

    /* =========================================
       3. 共通：いいね解除時のトースト／流れ表示を完全非表示
       ========================================= */
    [data-scope="toast"][data-part="root"][data-nm-hide-toast="true"] {
      display: none !important;
      opacity: 0 !important;
      animation: none !important;
      transition: none !important;
      pointer-events: none !important;
    }

    /* =========================================
       4. SPA一覧系共通：左サイドバー折りたたみ ＆ ドロワー化
       ========================================= */
    html[data-nm-page="search"] main > nav[class*="miniWidth"],
    html[data-nm-page="ranking"] main > nav[class*="miniWidth"],
    html[data-nm-page="recommendations"] main > nav[class*="miniWidth"],
    html[data-nm-page="shorts"] main > nav[class*="miniWidth"],
    html[data-nm-page="newarrival"] main > nav[class*="miniWidth"] {
      display: none !important;
    }

    html[data-nm-page="search"] main > nav:not([class*="miniWidth"]),
    html[data-nm-page="ranking"] main > nav:not([class*="miniWidth"]),
    html[data-nm-page="recommendations"] main > nav:not([class*="miniWidth"]),
    html[data-nm-page="shorts"] main > nav:not([class*="miniWidth"]),
    html[data-nm-page="newarrival"] main > nav:not([class*="miniWidth"]) {
      position: fixed !important;
      top: 44px !important;
      left: 0 !important;
      height: calc(100svh - 44px) !important;
      z-index: 1500 !important;
      box-shadow: 4px 0 24px rgba(0, 0, 0, 0.7) !important;
    }

    /* 一覧系SPA共通：コンテンツ領域・広告枠非表示・横スクロールバー非表示・ページネーション・動画カード子要素 */
    html[data-nm-page="search"] div[aria-label="nicovideo-content"],
    html[data-nm-page="search"] div[aria-label="nicovideo-content"] > div,
    html[data-nm-page="ranking"] div[aria-label="nicovideo-content"],
    html[data-nm-page="ranking"] div[aria-label="nicovideo-content"] > div,
    html[data-nm-page="recommendations"] div[aria-label="nicovideo-content"],
    html[data-nm-page="recommendations"] div[aria-label="nicovideo-content"] > div,
    html[data-nm-page="newarrival"] div[aria-label="nicovideo-content"],
    html[data-nm-page="newarrival"] div[aria-label="nicovideo-content"] > div {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      padding: 8px 10px 24px 10px !important;
      box-sizing: border-box !important;
      display: block !important;
    }

    html[data-nm-page="search"] [data-anchor-detail="nicoad"],
    html[data-nm-page="ranking"] [data-anchor-detail="nicoad"],
    html[data-nm-page="ranking"] [class*="min-w_[468px]"],
    html[data-nm-page="ranking"] [class*="min-w_[728px]"],
    html[data-nm-page="ranking"] .z_docked:empty,
    html[data-nm-page="recommendations"] [data-anchor-detail="nicoad"],
    html[data-nm-page="recommendations"] [class*="min-w_[468px]"],
    html[data-nm-page="recommendations"] [class*="min-w_[728px]"],
    html[data-nm-page="recommendations"] .z_docked:empty,
    html[data-nm-page="shorts"] .z_docked:empty,
    html[data-nm-page="newarrival"] [data-anchor-detail="nicoad"],
    html[data-nm-page="newarrival"] [class*="min-w_[468px]"],
    html[data-nm-page="newarrival"] [class*="min-w_[728px]"],
    html[data-nm-page="newarrival"] .z_docked:empty {
      display: none !important;
    }

    html[data-nm-page="search"] .grid-area_header > div > div > div:first-child::-webkit-scrollbar,
    html[data-nm-page="ranking"] div[aria-label="nicovideo-content"] > div > section > div:first-child > div:first-child > div::-webkit-scrollbar {
      display: none !important;
    }

    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"],
    html[data-nm-page="newarrival"] [class*="--video-media-object-thumbnail-width"] {
      --video-media-object-thumbnail-width: clamp(120px, 38vw, 152px) !important;
      --video-media-object-thumbnail-height: calc(var(--video-media-object-thumbnail-width) * 9 / 16) !important;
      grid-template-columns: var(--video-media-object-thumbnail-width) minmax(0, 1fr) !important;
      gap: 10px !important;
      align-items: start !important;
    }

    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] > div:last-child,
    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"] > div:last-child,
    html[data-nm-page="newarrival"] [class*="--video-media-object-thumbnail-width"] > div:last-child {
      max-height: none !important;
      height: auto !important;
      min-width: 0 !important;
      gap: 4px !important;
    }

    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] > div:last-child > div:first-child > a,
    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] > div:last-child > div:first-child > p,
    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"] > div:last-child > div:first-child > a,
    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"] > div:last-child > div:first-child > p,
    html[data-nm-page="newarrival"] [class*="--video-media-object-thumbnail-width"] > div:last-child > div:first-child > a,
    html[data-nm-page="newarrival"] [class*="--video-media-object-thumbnail-width"] > div:last-child > div:first-child > p {
      font-size: 13px !important;
      line-height: 1.35 !important;
    }

    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] > div:last-child > div:first-child > div[class*="c_textOnLayer.lowEm"],
    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"] > div:last-child > div:first-child > div[class*="c_textOnLayer.lowEm"],
    html[data-nm-page="newarrival"] [class*="--video-media-object-thumbnail-width"] > div:last-child > div:first-child > div[class*="c_textOnLayer.lowEm"] {
      display: none !important;
    }

    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] time,
    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] p,
    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] a[data-group-ignore="true"],
    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"] time,
    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"] p,
    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"] a[data-group-ignore="true"],
    html[data-nm-page="newarrival"] [class*="--video-media-object-thumbnail-width"] time,
    html[data-nm-page="newarrival"] [class*="--video-media-object-thumbnail-width"] p,
    html[data-nm-page="newarrival"] [class*="--video-media-object-thumbnail-width"] a[data-group-ignore="true"] {
      font-size: 11px !important;
    }

    html[data-nm-page="search"] [data-scope="pagination"][data-part="root"],
    html[data-nm-page="newarrival"] [data-scope="pagination"][data-part="root"] {
      flex-wrap: wrap !important;
      justify-content: center !important;
      gap: 4px !important;
      max-width: 100% !important;
    }

    html[data-nm-page="search"] [data-scope="pagination"] a,
    html[data-nm-page="search"] [data-scope="pagination"] [data-part="ellipsis"],
    html[data-nm-page="newarrival"] [data-scope="pagination"] a,
    html[data-nm-page="newarrival"] [data-scope="pagination"] [data-part="ellipsis"] {
      min-width: 30px !important;
      height: 30px !important;
      font-size: 12px !important;
    }

    /* =========================================
       4-2. 検索ページ：ニコニ広告非表示・1カラム最適化
       ========================================= */

    /* 検索結果内のニコニ広告カードを完全非表示 */
    html[data-nm-page="search"] a[data-anchor-detail="nicoad"] {
      display: none !important;
    }

    html[data-nm-page="search"] div[aria-label="nicovideo-content"] > div > div:has(> .grid-area_header) {
      display: flex !important;
      flex-direction: column !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      gap: 12px !important;
      margin-bottom: 24px !important;
    }

    html[data-nm-page="search"] .grid-area_header,
    html[data-nm-page="search"] .grid-area_main,
    html[data-nm-page="search"] .grid-area_right,
    html[data-nm-page="search"] .grid-area_bottom {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      box-sizing: border-box !important;
    }

    /* --- 検索ヘッダー --- */
    html[data-nm-page="search"] .grid-area_header {
      gap: 8px !important;
    }

    html[data-nm-page="search"] .grid-area_header > div {
      display: block !important;
      width: 100% !important;
    }

    html[data-nm-page="search"] .grid-area_header > div > div {
      gap: 8px !important;
    }

    html[data-nm-page="search"] .grid-area_header > div > div > div:first-child {
      display: flex !important;
      flex-wrap: nowrap !important;
      overflow-x: auto !important;
      -webkit-overflow-scrolling: touch !important;
      scrollbar-width: none !important;
      gap: 6px !important;
      padding-bottom: 2px !important;
    }

    html[data-nm-page="search"] .grid-area_header > div > div > div:first-child > a {
      min-width: auto !important;
      height: 30px !important;
      padding: 0 12px !important;
      font-size: 12px !important;
      flex-shrink: 0 !important;
    }

    html[data-nm-page="search"] .grid-area_header > div > div > div:nth-child(2) {
      display: flex !important;
      flex-wrap: wrap !important;
      align-items: center !important;
      height: auto !important;
      gap: 6px 8px !important;
    }

    html[data-nm-page="search"] .grid-area_header > div > div > div:nth-child(2) button {
      min-width: auto !important;
      height: 28px !important;
      padding: 0 10px !important;
      font-size: 12px !important;
    }

    html[data-nm-page="search"] .grid-area_header > div > div > div:nth-child(2) > div:last-child {
      font-size: 12px !important;
      line-height: 1.4 !important;
      white-space: normal !important;
      -webkit-line-clamp: unset !important;
      display: block !important;
    }

    /* --- ソート・フィルタ・表示切替バー --- */
    html[data-nm-page="search"] .grid-area_main {
      gap: 12px !important;
    }

    html[data-nm-page="search"] .grid-area_main > div:first-child {
      display: flex !important;
      flex-wrap: wrap !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 6px !important;
    }

    html[data-nm-page="search"] .grid-area_main > div:first-child > div:first-child {
      display: flex !important;
      flex-wrap: wrap !important;
      align-items: center !important;
      gap: 6px !important;
      min-width: 0 !important;
    }

    html[data-nm-page="search"] .grid-area_main > div:first-child button {
      height: 28px !important;
      padding: 0 10px !important;
      font-size: 12px !important;
      white-space: nowrap !important;
    }

    html[data-nm-page="search"] .grid-area_main > div:first-child [data-part="value-text"] {
      font-size: 12px !important;
    }

    /* --- 検索結果リストの各動画カード --- */
    html[data-nm-page="search"] .grid-area_main > div:nth-child(2) > div {
      gap: 12px !important;
    }

    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] {
      --video-media-object-thumbnail-width: clamp(128px, 40vw, 160px) !important;
      --video-media-object-thumbnail-height: calc(var(--video-media-object-thumbnail-width) * 9 / 16) !important;
      grid-template-columns: var(--video-media-object-thumbnail-width) minmax(0, 1fr) !important;
      gap: 10px !important;
      align-items: start !important;
    }

    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] > div:last-child > div:last-child {
      gap: 4px !important;
    }

    html[data-nm-page="search"] .grid-area_main [class*="grid-tc_repeat("] {
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      gap: 10px !important;
    }

    /* --- 右カラムだった要素を下配置 --- */
    html[data-nm-page="search"] .grid-area_right {
      gap: 12px !important;
      align-items: stretch !important;
    }

    html[data-nm-page="search"] .grid-area_right > div:empty {
      display: none !important;
    }

    html[data-nm-page="search"] .grid-area_right [class*="--video-list-media-object-thumbnail-width"] {
      --video-list-media-object-thumbnail-width: clamp(120px, 38vw, 150px) !important;
      --video-list-media-object-thumbnail-height: calc(var(--video-list-media-object-thumbnail-width) * 9 / 16) !important;
      grid-template-columns: var(--video-list-media-object-thumbnail-width) minmax(0, 1fr) !important;
      gap: 10px !important;
    }

    html[data-nm-page="search"] .grid-area_right [class*="--video-list-media-object-thumbnail-width"] > div:last-child {
      max-height: none !important;
      height: auto !important;
    }

    /* --- 検索フィルタダイアログのモバイル最適化 --- */
    html[data-nm-page="search"] [data-scope="dialog"][data-part="backdrop"] {
      z-index: 24999 !important;
    }

    html[data-nm-page="search"] [data-scope="dialog"][data-part="positioner"] {
      position: fixed !important;
      inset: 0 !important;
      width: 100vw !important;
      height: 100dvh !important;
      max-width: 100vw !important;
      max-height: 100dvh !important;
      display: flex !important;
      align-items: flex-end !important;
      justify-content: center !important;
      padding: 8px !important;
      box-sizing: border-box !important;
      z-index: 25000 !important;
    }

    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] {
      position: relative !important;
      inset: auto !important;
      transform: none !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
      max-height: 82dvh !important;
      margin: 0 !important;
      padding: 14px 12px !important;
      border-radius: 14px !important;
      display: flex !important;
      flex-direction: column !important;
      gap: 12px !important;
      overflow-y: auto !important;
      overflow-x: hidden !important;
      -webkit-overflow-scrolling: touch !important;
      overscroll-behavior: contain !important;
      box-sizing: border-box !important;
      font-size: 13px !important;
    }

    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] * {
      box-sizing: border-box !important;
    }

    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] > * {
      min-width: 0 !important;
      max-width: 100% !important;
      height: auto !important;
      max-height: none !important;
    }

    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] div,
    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] form,
    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] section,
    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] fieldset {
      min-width: 0 !important;
      max-width: 100% !important;
    }

    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] header,
    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] footer {
      position: static !important;
      height: auto !important;
      min-height: 0 !important;
      width: 100% !important;
    }

    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] [class*="d_grid"]:not([data-scope="radio-group"]),
    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] [class*="grid-af_column"] {
      display: grid !important;
      grid-auto-flow: row !important;
      grid-auto-columns: minmax(0, 1fr) !important;
      grid-template-columns: minmax(0, 1fr) !important;
      grid-auto-rows: auto !important;
      height: auto !important;
      max-height: none !important;
      padding: 0 !important;
      gap: 14px !important;
      overflow-y: visible !important;
    }

    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] [class*="pos_sticky"] {
      position: static !important;
      padding: 0 0 4px 0 !important;
      z-index: auto !important;
    }

    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] [data-scope="radio-group"],
    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] [data-scope="radio-group"] > div,
    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] [role="radiogroup"] {
      display: flex !important;
      flex-direction: row !important;
      flex-wrap: wrap !important;
      gap: 6px 12px !important;
    }

    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] [data-scope="radio-group"][data-part="item"],
    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] label {
      min-height: 30px !important;
      display: inline-flex !important;
      flex-wrap: nowrap !important;
      align-items: center !important;
      gap: 6px !important;
      width: auto !important;
      max-width: 100% !important;
    }

    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] [data-scope="radio-group"][data-part="item-control"],
    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] [data-part="item-control"] {
      flex-shrink: 0 !important;
    }

    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] [class*="d_flex"]:not([data-scope="radio-group"][data-part="item"]):not(label) {
      flex-wrap: wrap !important;
      gap: 6px !important;
    }

    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] input,
    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] select,
    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] textarea {
      min-width: 0 !important;
      max-width: 100% !important;
      font-size: 14px !important;
    }

    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] input[type="date"],
    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] input[type="number"],
    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] input[type="text"] {
      flex: 1 1 110px !important;
      min-height: 34px !important;
    }

    html[data-nm-page="search"] [data-scope="dialog"][data-part="content"] button {
      max-width: 100% !important;
      min-height: 34px !important;
    }

    /* =========================================
       4-3. ランキングページ：1カラム化 ＆ ジャンル横スクロール化
       ========================================= */
    html[data-nm-page="ranking"] div[aria-label="nicovideo-content"] > div > section,
    html[data-nm-page="ranking"] div[aria-label="nicovideo-content"] > div > section > div {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      box-sizing: border-box !important;
    }

    /* ランキング内ニコニ広告枠（未ロード枠含む）・空スペーサーを非表示 */
    html[data-nm-page="ranking"] [class*="grid-tc_auto_440px"] > div:first-child > div > div[class*="pl_[calc({sizes.x5}"],
    html[data-nm-page="ranking"] [class*="grid-tc_auto_440px"] > div:first-child > div > div:has([class*="serviceColor.nicoad"]),
    html[data-nm-page="ranking"] div[class*="py_x1_5"]:empty {
      display: none !important;
    }

    /* ジャンル一覧を1行の横スクロールバーに圧縮 */
    html[data-nm-page="ranking"] div[aria-label="nicovideo-content"] > div > section > div:first-child {
      display: block !important;
      width: 100% !important;
      margin-bottom: 4px !important;
    }

    html[data-nm-page="ranking"] div[aria-label="nicovideo-content"] > div > section > div:first-child > div:first-child {
      width: 100% !important;
      min-width: 0 !important;
    }

    html[data-nm-page="ranking"] div[aria-label="nicovideo-content"] > div > section > div:first-child > div:first-child > div {
      display: flex !important;
      flex-wrap: nowrap !important;
      overflow-x: auto !important;
      -webkit-overflow-scrolling: touch !important;
      scrollbar-width: none !important;
      gap: 6px !important;
      padding-bottom: 2px !important;
    }

    html[data-nm-page="ranking"] div[aria-label="nicovideo-content"] > div > section > div:first-child > div:first-child > div > * {
      flex-shrink: 0 !important;
      height: 30px !important;
      padding: 0 12px !important;
      font-size: 12px !important;
    }

    /* 2カラムランキングを1カラム化 */
    html[data-nm-page="ranking"] [class*="grid-tc_auto_440px"] {
      grid-template-columns: minmax(0, 1fr) !important;
      gap: 16px !important;
      width: 100% !important;
      min-width: 0 !important;
    }

    html[data-nm-page="ranking"] [class*="grid-tc_auto_440px"] > div {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
    }

    /* =========================================
       4-4. おすすめページ：2カラムグリッド ＆ おすすめタグ最適化
       ========================================= */
    html[data-nm-page="recommendations"] [class*="grid-tc_1fr_auto"] {
      grid-template-columns: minmax(0, 1fr) !important;
    }

    html[data-nm-page="recommendations"] div[aria-label="nicovideo-content"] h2 {
      font-size: 15px !important;
    }

    html[data-nm-page="recommendations"] div[aria-label="nicovideo-content"] .d_flex.ai_center {
      flex-wrap: wrap !important;
      gap: 4px 8px !important;
    }

    html[data-nm-page="recommendations"] div[aria-label="nicovideo-content"] .d_flex.ai_center > p {
      margin-left: 0 !important;
      font-size: 12px !important;
      line-height: 1.4 !important;
    }

    html[data-nm-page="recommendations"] div[aria-label="nicovideo-content"] a[href^="/tag/"] {
      height: 28px !important;
      font-size: 12px !important;
      padding-left: 10px !important;
      padding-right: 10px !important;
    }

    html[data-nm-page="recommendations"] [class*="grid-tc_repeat("] {
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      gap: 10px !important;
      width: 100% !important;
      min-width: 0 !important;
    }

    html[data-nm-page="recommendations"] [class*="min-w_thumbnail.min"],
    html[data-nm-page="recommendations"] [class*="grid-tc_repeat("] > div,
    html[data-nm-page="recommendations"] [class*="grid-tc_repeat("] > div > div {
      min-width: 0 !important;
      max-width: 100% !important;
      width: 100% !important;
    }

    html[data-nm-page="recommendations"] [class*="min-w_thumbnail.min"] a[href^="/watch/"] {
      font-size: 12.5px !important;
      line-height: 1.35 !important;
    }

    html[data-nm-page="recommendations"] [class*="min-w_thumbnail.min"] time,
    html[data-nm-page="recommendations"] [class*="min-w_thumbnail.min"] p {
      font-size: 11px !important;
    }

    /* =========================================
       4-5. ショートページ：プレイヤー・操作バー収容 ＆ ドックパネルボトムシート化
       ========================================= */
    html[data-nm-page="shorts"] div[aria-label="nicovideo-content"] {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      overflow-x: clip !important;
    }

    html[data-nm-page="shorts"] div[aria-label="nicovideo-content"] > div {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      padding: 0 !important;
      margin: 0 !important;
      height: calc(100dvh - 44px) !important;
    }

    html[data-nm-page="shorts"] div[aria-label="nicovideo-content"] [class*="grid-template-areas_"] {
      grid-template-columns: minmax(0, 1fr) !important;
      width: 100% !important;
      min-width: 0 !important;
    }

    html[data-nm-page="shorts"] [aria-label="ショート動画一覧のスクロール領域"] > div > div {
      padding-left: 8px !important;
      padding-right: 8px !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="shorts"] .PlayerPresenter {
      margin-left: 0 !important;
      margin-right: 72px !important;
      max-width: calc(100% - 76px) !important;
    }

    html[data-nm-page="shorts"] [class*="grid-area_[docked-area]"]:has(> div) {
      position: fixed !important;
      left: 0 !important;
      right: 0 !important;
      bottom: 0 !important;
      width: 100% !important;
      max-width: 100% !important;
      height: 62dvh !important;
      max-height: 62dvh !important;
      display: flex !important;
      flex-direction: column !important;
      z-index: 1500 !important;
      background: var(--colors-layer-surfaceHighEm, #fff) !important;
      overflow: hidden !important;
      border-radius: 14px 14px 0 0 !important;
      box-shadow: 0 -6px 24px rgba(0, 0, 0, 0.45) !important;
    }

    html[data-nm-page="shorts"] [class*="grid-area_[docked-area]"]:has(> div) > div {
      width: 100% !important;
      max-width: 100% !important;
      height: 100% !important;
      min-height: 0 !important;
      flex: 1 1 0% !important;
    }

    /* =========================================
       4-6. 新着動画ページ：1カラム化 ＆ モバイルカード調整
       ========================================= */
    html[data-nm-page="newarrival"] [class*="grid-tc_minmax(0,_1fr)_auto"] {
      grid-template-columns: minmax(0, 1fr) !important;
      gap: 12px !important;
    }

    html[data-nm-page="newarrival"] [class*="grid-tc_minmax(0,_1fr)_auto"] > div {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
    }

    /* =========================================
       5. 視聴ページ：プレイヤー本体と操作バー（通常時のスクロール追従禁止＆ダブルタップズーム防止）
       ========================================= */
    html[data-nm-page="watch"]:not([data-nm-fullscreen="true"]) [data-styling-name="fullscreen-target"],
    html[data-nm-page="watch"]:not([data-nm-fullscreen="true"]) [data-styling-name="fullscreen-target"] .PlayerPresenter,
    html[data-nm-page="watch"]:not([data-nm-fullscreen="true"]) [data-styling-name="fullscreen-target"] .PlayerPresenter > div:first-child,
    html[data-nm-page="watch"]:not([data-nm-fullscreen="true"]) [data-styling-name="fullscreen-target"] .PlayerPresenter > div:first-child > div:first-child {
      position: relative !important;
      top: auto !important;
      bottom: auto !important;
      left: auto !important;
      right: auto !important;
      transform: none !important;
    }

    html[data-nm-page="watch"]:not([data-nm-fullscreen="true"]) [data-styling-name="fullscreen-target"] [data-name="stage"] {
      position: absolute !important;
    }

    html[data-nm-page="watch"]:not([data-nm-fullscreen="true"]) .z_docked:has(video) {
      display: none !important;
    }

    html[data-nm-page="watch"] [data-styling-name="fullscreen-target"] .PlayerPresenter > div:first-child {
      border-radius: 0 !important;
      width: 100% !important;
      touch-action: pan-y !important;
      -webkit-tap-highlight-color: transparent !important;
      -webkit-touch-callout: none !important;
      user-select: none !important;
      -webkit-user-select: none !important;
    }

    html[data-nm-page="watch"] [data-styling-name="fullscreen-target"] .PlayerPresenter > div:first-child :is([data-part="context-trigger"], [data-name="stage"], [data-name="stage"] *, video, canvas),
    [data-styling-name="fullscreen-target"]:fullscreen .PlayerPresenter > div:first-child,
    [data-styling-name="fullscreen-target"]:fullscreen .PlayerPresenter > div:first-child :is([data-part="context-trigger"], [data-name="stage"], [data-name="stage"] *, video, canvas) {
      -webkit-tap-highlight-color: transparent !important;
      -webkit-touch-callout: none !important;
      user-select: none !important;
      -webkit-user-select: none !important;
      -webkit-user-drag: none !important;
    }

    html[data-nm-page="watch"] [data-styling-name="fullscreen-target"] [data-name="inner"],
    html[data-nm-page="watch"] [data-styling-name="fullscreen-target"] video,
    html[data-nm-page="watch"] [data-styling-name="fullscreen-target"] canvas {
      width: 100% !important;
      height: 100% !important;
    }

    /* 連続タップシーク時の視覚フィードバック（左右オーバーレイ） */
    .nm-seek-feedback {
      position: absolute !important;
      top: 0 !important;
      bottom: 0 !important;
      width: 38% !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
      pointer-events: none !important;
      user-select: none !important;
      z-index: 20 !important;
      opacity: 0 !important;
      transition: opacity 0.16s ease !important;
    }

    .nm-seek-feedback.nm-seek-left {
      left: 0 !important;
      border-top-right-radius: 999px !important;
      border-bottom-right-radius: 999px !important;
      background: radial-gradient(circle at left center, rgba(0, 0, 0, 0.48), rgba(0, 0, 0, 0.14) 70%, transparent 100%) !important;
    }

    .nm-seek-feedback.nm-seek-right {
      right: 0 !important;
      border-top-left-radius: 999px !important;
      border-bottom-left-radius: 999px !important;
      background: radial-gradient(circle at right center, rgba(0, 0, 0, 0.48), rgba(0, 0, 0, 0.14) 70%, transparent 100%) !important;
    }

    .nm-seek-feedback[data-nm-seek-active="true"] {
      opacity: 1 !important;
    }

    .nm-seek-feedback-badge {
      display: inline-flex !important;
      flex-direction: column !important;
      align-items: center !important;
      justify-content: center !important;
      gap: 2px !important;
      padding: 8px 14px !important;
      border-radius: 999px !important;
      background: rgba(0, 0, 0, 0.62) !important;
      color: #fff !important;
      font-size: 13px !important;
      font-weight: 700 !important;
      line-height: 1.2 !important;
      letter-spacing: 0.02em !important;
      text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7) !important;
      white-space: nowrap !important;
    }

    /* 長押し倍速時の視覚フィードバック（上部中央ピル） */
    .nm-speed-feedback {
      position: absolute !important;
      top: 10px !important;
      left: 50% !important;
      transform: translateX(-50%) !important;
      z-index: 21 !important;
      pointer-events: none !important;
      user-select: none !important;
      -webkit-user-select: none !important;
      padding: 5px 12px !important;
      border-radius: 999px !important;
      background: rgba(0, 0, 0, 0.72) !important;
      color: #fff !important;
      font-size: 12px !important;
      font-weight: 700 !important;
      line-height: 1.2 !important;
      letter-spacing: 0.02em !important;
      text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7) !important;
      white-space: nowrap !important;
      opacity: 0 !important;
      transition: opacity 0.14s ease !important;
    }

    .nm-speed-feedback[data-nm-speed-active="true"] {
      opacity: 1 !important;
    }

    html[data-nm-page="watch"] [data-styling-area="floating"] {
      transition: opacity 0.18s ease !important;
      z-index: 15 !important;
    }

    html[data-nm-page="watch"] [data-styling-area="floating"]:not([data-nm-visible="true"]) {
      opacity: 0 !important;
      pointer-events: none !important;
    }

    html[data-nm-page="watch"] [data-styling-area="floating"][data-nm-visible="true"] {
      opacity: 1 !important;
      pointer-events: auto !important;
    }

    html[data-nm-page="watch"] [data-styling-area="floating"] > div {
      padding: 8px 10px 6px 10px !important;
      max-height: none !important;
    }

    html[data-nm-page="watch"] [data-styling-area="floating"] > div > div:first-child,
    [data-styling-name="fullscreen-target"]:fullscreen [data-styling-area="floating"] > div > div:first-child {
      touch-action: none !important;
    }

    html[data-nm-page="watch"] [data-styling-area="floating"] [data-interactive="true"],
    [data-styling-name="fullscreen-target"]:fullscreen [data-styling-area="floating"] [data-interactive="true"] {
      top: -16px !important;
      bottom: -8px !important;
      z-index: 2 !important;
      touch-action: none !important;
    }

    html[data-nm-page="watch"] [data-styling-area="floating"] [aria-label="video - bufferedTime"],
    html[data-nm-page="watch"] [data-styling-area="floating"] [aria-label="video - currentTime"] {
      height: 4px !important;
    }

    html[data-nm-page="watch"] [data-styling-area="floating"][data-nm-scrubbing="true"] [aria-label="video - bufferedTime"],
    html[data-nm-page="watch"] [data-styling-area="floating"][data-nm-scrubbing="true"] [aria-label="video - currentTime"],
    [data-styling-name="fullscreen-target"]:fullscreen [data-styling-area="floating"][data-nm-scrubbing="true"] [aria-label="video - bufferedTime"],
    [data-styling-name="fullscreen-target"]:fullscreen [data-styling-area="floating"][data-nm-scrubbing="true"] [aria-label="video - currentTime"] {
      height: 6px !important;
    }

    html[data-nm-page="watch"] [data-styling-area="floating"] div:has(> [aria-label="volume"]),
    html[data-nm-page="watch"] [data-styling-area="floating"] [aria-label="volume"] {
      display: none !important;
    }

    html[data-nm-page="watch"] [data-styling-area="floating"] > div > div:last-child {
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 4px !important;
      height: 32px !important;
      margin-top: 8px !important;
    }

    html[data-nm-page="watch"] [data-styling-area="floating"] > div > div:last-child > div:has([aria-label="10 秒戻る"]) {
      position: static !important;
      transform: none !important;
      left: auto !important;
      display: flex !important;
      align-items: center !important;
      gap: 4px !important;
      height: 100% !important;
    }

    html[data-nm-page="watch"] [data-styling-area="floating"] > div > div:last-child > div:empty {
      display: none !important;
    }

    html[data-nm-page="watch"] [data-styling-area="floating"] button {
      width: 30px !important;
      min-width: 30px !important;
      height: 30px !important;
      padding: 0 !important;
      display: inline-flex !important;
      align-items: center !important;
      justify-content: center !important;
      flex-shrink: 0 !important;
    }

    html[data-nm-page="watch"] [data-styling-area="floating"] button svg {
      width: 18px !important;
      height: 18px !important;
      padding: 0 !important;
    }

    html[data-nm-page="watch"] [data-styling-area="floating"] span {
      font-size: 11px !important;
    }

    /* =========================================
       6. 視聴ページ：全画面表示時のレイアウト修正
       ========================================= */
    html[data-nm-fullscreen="true"] [data-styling-name="fullscreen-target"],
    [data-styling-name="fullscreen-target"]:fullscreen {
      width: 100vw !important;
      height: 100vh !important;
      max-width: 100vw !important;
      max-height: 100vh !important;
      padding: 0 !important;
      margin: 0 !important;
      background: #000 !important;
      display: flex !important;
      flex-direction: column !important;
      overflow: hidden !important;
    }

    html[data-nm-fullscreen="true"] [data-styling-name="fullscreen-target"] .PlayerPresenter,
    [data-styling-name="fullscreen-target"]:fullscreen .PlayerPresenter {
      width: 100% !important;
      height: 100% !important;
      gap: 0 !important;
      background: #000 !important;
    }

    html[data-nm-fullscreen="true"] [data-styling-name="fullscreen-target"] .PlayerPresenter > div:first-child,
    [data-styling-name="fullscreen-target"]:fullscreen .PlayerPresenter > div:first-child {
      width: 100% !important;
      height: 100% !important;
      flex: 1 1 100% !important;
      min-height: 0 !important;
      border-radius: 0 !important;
      background: #000 !important;
      touch-action: none !important;
    }

    html[data-nm-fullscreen="true"] [data-styling-name="fullscreen-target"] .PlayerPresenter > div:first-child :is([data-part="context-trigger"], [data-name="stage"], video, [data-name="storyboard-content"]),
    [data-styling-name="fullscreen-target"]:fullscreen .PlayerPresenter > div:first-child :is([data-part="context-trigger"], [data-name="stage"], video, [data-name="storyboard-content"]) {
      touch-action: none !important;
    }

    html[data-nm-fullscreen="true"] [data-styling-name="fullscreen-target"] .PlayerPresenter > div:first-child > div:first-child,
    [data-styling-name="fullscreen-target"]:fullscreen .PlayerPresenter > div:first-child > div:first-child {
      width: 100% !important;
      height: 100% !important;
      aspect-ratio: auto !important;
    }

    html[data-nm-fullscreen="true"] [data-styling-name="fullscreen-target"] .PlayerPresenter > div:nth-child(2),
    html[data-nm-fullscreen="true"] [data-styling-name="fullscreen-target"] div:has(> #turnstile-widgets),
    html[data-nm-fullscreen="true"] [data-styling-name="fullscreen-target"] [class*="h_watchActionbar"],
    [data-styling-name="fullscreen-target"]:fullscreen .PlayerPresenter > div:nth-child(2),
    [data-styling-name="fullscreen-target"]:fullscreen div:has(> #turnstile-widgets),
    [data-styling-name="fullscreen-target"]:fullscreen [class*="h_watchActionbar"] {
      display: none !important;
    }

    html[data-nm-fullscreen="true"] [data-styling-area="floating"],
    [data-styling-name="fullscreen-target"]:fullscreen [data-styling-area="floating"] {
      position: absolute !important;
      bottom: 0 !important;
      left: 0 !important;
      right: 0 !important;
      padding-bottom: env(safe-area-inset-bottom, 8px) !important;
    }

    html[data-nm-fullscreen="true"] [data-styling-area="floating"] > div,
    [data-styling-name="fullscreen-target"]:fullscreen [data-styling-area="floating"] > div {
      padding: 10px 14px 10px 14px !important;
    }

    /* =========================================
       7. いいね！お礼メッセージ（画面下部固定・✕ボタン・閉じ時の流れ防止）
       ========================================= */
    [data-scope="hover-card"][data-part="positioner"],
    [data-scope="popover"][data-part="positioner"] {
      max-width: calc(100vw - 16px) !important;
      z-index: 15000 !important;
    }

    [data-scope="hover-card"][data-part="content"],
    [data-scope="popover"][data-part="content"] {
      max-width: calc(100vw - 16px) !important;
      min-width: 0 !important;
      box-sizing: border-box !important;
      overflow-x: hidden !important;
    }

    [data-scope="hover-card"][data-part="content"] div,
    [data-scope="popover"][data-part="content"] div {
      min-width: 0 !important;
      max-width: 100% !important;
      box-sizing: border-box !important;
    }

    [data-scope="hover-card"][data-part="content"] a,
    [data-scope="popover"][data-part="content"] a {
      min-width: 0 !important;
      max-width: 100% !important;
      overflow-wrap: anywhere !important;
    }

    [data-scope="hover-card"][data-part="content"] img,
    [data-scope="hover-card"][data-part="content"] button,
    [data-scope="popover"][data-part="content"] img,
    [data-scope="popover"][data-part="content"] button {
      flex-shrink: 0 !important;
    }

    [data-nm-like-thanks-pos="true"] {
      position: fixed !important;
      top: auto !important;
      bottom: calc(env(safe-area-inset-bottom, 0px) + 12px) !important;
      left: 8px !important;
      right: 8px !important;
      transform: none !important;
      translate: none !important;
      transition: none !important;
      animation: none !important;
      width: calc(100vw - 16px) !important;
      max-width: calc(100vw - 16px) !important;
      z-index: 17000 !important;
    }

    [data-nm-like-thanks="true"] {
      position: relative !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      transform: none !important;
      translate: none !important;
      transition: none !important;
      animation: none !important;
      box-sizing: border-box !important;
      box-shadow: 0 8px 28px rgba(0, 0, 0, 0.8) !important;
      border-radius: 12px !important;
      max-height: 45dvh !important;
      overflow-y: auto !important;
      -webkit-overflow-scrolling: touch !important;
    }

    [data-nm-like-thanks-pos="true"] [data-part="arrow"] {
      display: none !important;
    }

    [data-nm-like-thanks-pos="true"][data-nm-dismissed="true"],
    [data-nm-like-thanks-pos="true"][hidden],
    [data-nm-like-thanks-pos="true"]:has([data-nm-like-thanks="true"][hidden]),
    [data-nm-like-thanks-pos="true"]:has([data-nm-like-thanks="true"][data-state="closed"]),
    [data-nm-like-thanks="true"][data-nm-dismissed="true"],
    [data-nm-like-thanks="true"][hidden],
    [data-nm-like-thanks="true"][data-state="closed"] {
      display: none !important;
      opacity: 0 !important;
      pointer-events: none !important;
    }

    .nm-like-close-btn {
      position: absolute !important;
      top: 8px !important;
      right: 8px !important;
      width: 28px !important;
      height: 28px !important;
      min-width: 28px !important;
      min-height: 28px !important;
      border-radius: 50% !important;
      border: none !important;
      background: rgba(128, 128, 128, 0.28) !important;
      color: inherit !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
      cursor: pointer !important;
      padding: 0 !important;
      margin: 0 !important;
      z-index: 20 !important;
      -webkit-tap-highlight-color: transparent !important;
    }

    .nm-like-close-btn:active {
      background: rgba(128, 128, 128, 0.5) !important;
    }

    .nm-like-close-btn svg {
      width: 16px !important;
      height: 16px !important;
      fill: currentColor !important;
      display: block !important;
    }

    /* =========================================
       8. 視聴ページ：プレイヤー設定・共有パネル
       ========================================= */
    [data-nm-floating-wrapper="true"]:not([hidden]) {
      position: fixed !important;
      top: auto !important;
      left: 8px !important;
      right: 8px !important;
      bottom: 8px !important;
      transform: none !important;
      width: calc(100vw - 16px) !important;
      max-width: calc(100vw - 16px) !important;
      height: auto !important;
      max-height: min(58dvh, 460px) !important;
      z-index: 16000 !important;
      margin: 0 !important;
      padding: 0 !important;
      display: flex !important;
      flex-direction: column !important;
      pointer-events: auto !important;
    }

    [data-nvpc-scope="watch-floating-panel"][data-nvpc-part="content"],
    div[aria-label="nicovideo-content"] [data-nvpc-scope="watch-floating-panel"][data-nvpc-part="content"] {
      position: relative !important;
      inset: auto !important;
      transform: none !important;
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      height: auto !important;
      max-height: min(58dvh, 460px) !important;
      display: block !important;
      overflow-y: auto !important;
      overflow-x: hidden !important;
      -webkit-overflow-scrolling: touch !important;
      overscroll-behavior: contain !important;
      box-sizing: border-box !important;
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.85) !important;
      border-radius: 12px !important;
      font-size: 13px !important;
      pointer-events: auto !important;
    }

    [data-nvpc-scope="watch-floating-panel"][data-nvpc-part="content"] > * {
      min-width: 0 !important;
      max-width: 100% !important;
      height: auto !important;
      max-height: none !important;
      box-sizing: border-box !important;
    }

    [data-nvpc-scope="watch-floating-panel"][data-nvpc-part="content"] header,
    [data-nvpc-scope="watch-floating-panel"][data-nvpc-part="content"] [class*="pos_sticky"] {
      position: static !important;
      top: auto !important;
      min-height: 0 !important;
      height: auto !important;
    }

    [data-nvpc-scope="watch-floating-panel"][data-nvpc-part="content"] > div {
      overflow: visible !important;
      padding: 8px 10px !important;
      gap: 8px !important;
    }

    [data-nvpc-scope="watch-floating-panel"][data-nvpc-part="content"] [role="tablist"] {
      flex-wrap: wrap !important;
      gap: 4px !important;
    }

    [data-nvpc-scope="watch-floating-panel"][data-nvpc-part="content"] [role="tabpanel"] {
      overflow: visible !important;
      max-height: none !important;
      height: auto !important;
      padding-top: 6px !important;
      padding-bottom: 8px !important;
    }

    [data-nvpc-scope="watch-floating-panel"][data-nvpc-part="content"] [role="tabpanel"] > div {
      gap: 8px !important;
    }

    [data-nvpc-scope="watch-floating-panel"][data-nvpc-part="content"] input,
    [data-nvpc-scope="watch-floating-panel"][data-nvpc-part="content"] select,
    [data-nvpc-scope="watch-floating-panel"][data-nvpc-part="content"] button {
      max-width: 100% !important;
    }

    /* セレクト・メニューをフィルタダイアログより前面かつスクロール可能にする */
    [data-scope="select"][data-part="positioner"],
    [data-scope="menu"][data-part="positioner"] {
      z-index: 26000 !important;
    }

    [data-scope="dialog"][data-part="positioner"] {
      z-index: 25000 !important;
    }

    [data-scope="select"][data-part="content"],
    [data-scope="menu"][data-part="content"] {
      max-height: 48dvh !important;
      overflow-y: auto !important;
      -webkit-overflow-scrolling: touch !important;
    }

    /* =========================================
       9. 視聴ページ：1カラム化 ＆ 動画の詳細〜コメントリスト間を削除
       ========================================= */
    html[data-nm-page="watch"] div[aria-label="nicovideo-content"],
    html[data-nm-page="watch"] div[aria-label="nicovideo-content"] > div {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      padding: 0 !important;
      display: block !important;
    }

    html[data-nm-page="watch"] div[aria-label="nicovideo-content"] > div > section {
      --watch-player-min-width: 0px !important;
      --watch-player-width: 100vw !important;
      --watch-sidebar-width: 100% !important;
      display: flex !important;
      flex-direction: column !important;
      width: 100% !important;
      max-width: 100% !important;
      gap: 12px !important;
    }

    html[data-nm-page="watch"]:not([data-nm-fullscreen="true"]) [data-styling-name="fullscreen-target"] {
      order: 1 !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
    }

    html[data-nm-page="watch"] div[aria-label="nicovideo-content"] > div > section > div[class*="grid-area_[bottom]"] {
      order: 2 !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      padding: 0 10px !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="watch"] div[aria-label="nicovideo-content"] > div > section > div[class*="grid-area_[sidebar]"] {
      order: 3 !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      padding: 0 10px !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > section:has([aria-label*="動画の詳細情報"]) ~ *:not(:has(a[data-anchor-area="series"])):not(:has(a[href*="commons.nicovideo.jp"])) {
      display: none !important;
    }

    /* シリーズ情報カード（動画詳細の下）のモバイル最適化 */
    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > div:has(a[data-anchor-area="series"]) {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > div:has(a[data-anchor-area="series"]) > div:first-child {
      gap: 10px !important;
      padding: 10px !important;
      align-items: center !important;
      min-width: 0 !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > div:has(a[data-anchor-area="series"]) img[class*="w_thumbnail"] {
      width: 108px !important;
      min-width: 108px !important;
      max-width: 108px !important;
      height: auto !important;
      flex-shrink: 0 !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > div:has(a[data-anchor-area="series"]) > div:first-child > div:last-child {
      min-width: 0 !important;
      flex: 1 1 0% !important;
      gap: 6px !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > div:has(a[data-anchor-area="series"]) > div:first-child > div:last-child > a {
      font-size: 13px !important;
      line-height: 1.35 !important;
      overflow-wrap: anywhere !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > div:has(a[data-anchor-area="series"]) a[data-anchor-detail="first"] {
      height: auto !important;
      min-height: 28px !important;
      padding: 4px 10px !important;
      font-size: 11px !important;
      line-height: 1.25 !important;
      white-space: normal !important;
      max-width: 100% !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > div:has(a[data-anchor-area="series"]) > div:nth-child(2) {
      padding: 8px 10px !important;
      gap: 4px !important;
      font-size: 12px !important;
      line-height: 1.35 !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > div:has(a[data-anchor-area="series"]) > div:nth-child(2) > div {
      flex-wrap: wrap !important;
      min-width: 0 !important;
      gap: 2px 6px !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > div:has(a[data-anchor-area="series"]) > div:nth-child(2) a {
      min-width: 0 !important;
      overflow-wrap: anywhere !important;
    }

    /* 親作品・子作品セクション（デフォルト折りたたみ・ヘッダタップで展開） */
    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > section:has(a[href*="commons.nicovideo.jp"]) {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      padding: 10px 12px !important;
      gap: 8px !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > section:has(a[href*="commons.nicovideo.jp"]) > div:first-child {
      gap: 8px !important;
      flex-wrap: wrap !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > section:has(a[href*="commons.nicovideo.jp"]) > div:first-child h1 {
      font-size: 13px !important;
      line-height: 1.3 !important;
      display: inline-flex !important;
      align-items: center !important;
      gap: 4px !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > section:has(a[href*="commons.nicovideo.jp"])[data-nm-tree-has-body="true"] > div:first-child {
      cursor: pointer !important;
      user-select: none !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > section:has(a[href*="commons.nicovideo.jp"])[data-nm-tree-has-body="true"] > div:first-child h1::after {
      content: "▾" !important;
      font-size: 11px !important;
      opacity: 0.75 !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > section:has(a[href*="commons.nicovideo.jp"])[data-nm-tree-has-body="true"][data-nm-tree-open="true"] > div:first-child h1::after {
      content: "▴" !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > section:has(a[href*="commons.nicovideo.jp"]) > div:first-child a[data-anchor-area="content_tree"] {
      height: 28px !important;
      min-height: 28px !important;
      padding: 0 10px !important;
      font-size: 11px !important;
      flex-shrink: 0 !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > section:has(a[href*="commons.nicovideo.jp"]):not([data-nm-tree-open="true"]) > :not(:first-child) {
      display: none !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > section:has(a[href*="commons.nicovideo.jp"]) > :not(:first-child) {
      max-width: 100% !important;
      min-width: 0 !important;
    }

    html[data-nm-page="watch"] .PlayerPresenter > div:nth-child(2),
    html[data-nm-page="watch"] [data-styling-name="fullscreen-target"] div:has(> #turnstile-widgets) {
      flex-wrap: wrap !important;
      height: auto !important;
      padding: 8px 10px 0 10px !important;
      gap: 8px !important;
    }

    html[data-nm-page="watch"] .PlayerPresenter > div:nth-child(2) > div,
    html[data-nm-page="watch"] [data-styling-name="fullscreen-target"] div:has(> #turnstile-widgets) > div {
      min-width: 0 !important;
      max-width: 100% !important;
    }

    html[data-nm-page="watch"] .PlayerPresenter > div:nth-child(2) > div:nth-child(2),
    html[data-nm-page="watch"] [data-styling-name="fullscreen-target"] div:has(> #turnstile-widgets) > div:has(textarea) {
      flex-basis: 100% !important;
      width: 100% !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > div:first-child {
      flex-direction: column !important;
      gap: 10px !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[bottom]"] > div:first-child > div {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
    }

    /* =========================================
       10. 視聴ページ：コメントリスト・プレイリスト・おすすめ内の非動画カード除外
       ========================================= */
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] > div:empty {
      display: none !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
    }

    /* プレイリストのサブタイトル固定幅(w_[266px])を解除し、並び順・シャッフル・ループボタンを枠内に収める */
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section > header {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section > header > div:first-child {
      min-width: 0 !important;
      flex: 1 1 0% !important;
      overflow: hidden !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section > header > div:first-child > div {
      min-width: 0 !important;
      flex: 1 1 0% !important;
      overflow: hidden !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section > header > div:first-child p,
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section > header > div:first-child p > span {
      width: auto !important;
      max-width: 100% !important;
      min-width: 0 !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section > header > div:first-child p > span > span:first-child {
      min-width: 0 !important;
      overflow: hidden !important;
      text-overflow: ellipsis !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section > header > div:first-child p > span > span:last-child {
      flex-shrink: 0 !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section > header > div:last-child:not(:first-child) {
      flex-shrink: 0 !important;
      display: flex !important;
      align-items: center !important;
      gap: 2px !important;
      padding-left: 4px !important;
      padding-right: 8px !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section > header > div:last-child:not(:first-child) button {
      flex-shrink: 0 !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section:not(:has(> div[aria-hidden="false"])) {
      height: auto !important;
      max-height: none !important;
    }

    /* コメントリスト専用の高さ変数をローカル上書き（画面の半分強・420px〜540px に調整） */
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] > div > div:has([aria-label*="コメントリスト"]) {
      height: auto !important;
      max-height: none !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section:has([aria-label*="コメントリスト"]) {
      --watch-player-height: clamp(420px, 55dvh, 540px) !important;
      --watch-player-with-actionbar-height: clamp(420px, 55dvh, 540px) !important;
    }

    /* コメントリスト展開時：画面の約55%（420px〜540px）に収める */
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section:has([aria-label*="コメントリスト"]):has(> div[aria-hidden="false"]),
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section[data-nm-comment-open="true"] {
      height: clamp(420px, 55dvh, 540px) !important;
      min-height: clamp(420px, 55dvh, 540px) !important;
      max-height: clamp(420px, 55dvh, 540px) !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section:has([aria-label*="コメントリスト"]) > div[aria-hidden="false"],
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section[data-nm-comment-open="true"] > div[aria-hidden="false"] {
      display: flex !important;
      flex-direction: column !important;
      flex: 1 1 0% !important;
      min-height: 0 !important;
      height: 100% !important;
      max-height: none !important;
      overflow: hidden !important;
    }

    /* 内側のスクロールラッパー・VirtualScroller本体も親の高さまで確実に引き伸ばす */
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section:has([aria-label*="コメントリスト"]) > div[aria-hidden="false"] div:has([class*="ov-y_scroll"]),
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section:has([aria-label*="コメントリスト"]) > div[aria-hidden="false"] div:has([class*="ov-y_auto"]),
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section:has([aria-label*="コメントリスト"]) > div[aria-hidden="false"] div:has([class*="custom-scrollbar"]) {
      flex: 1 1 0% !important;
      min-height: 0 !important;
      height: 100% !important;
      max-height: none !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section:has([aria-label*="コメントリスト"]) [class*="ov-y_scroll"],
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section:has([aria-label*="コメントリスト"]) [class*="ov-y_auto"],
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section:has([aria-label*="コメントリスト"]) [class*="custom-scrollbar"] {
      flex: 1 1 0% !important;
      min-height: 0 !important;
      height: 100% !important;
      max-height: none !important;
    }

    /* プレイリスト展開時の高さ */
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section:not(:has([aria-label*="コメントリスト"])):has(> div[aria-hidden="false"]) {
      height: 300px !important;
      max-height: 300px !important;
    }

    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] section:not(:has([aria-label*="コメントリスト"])) > div[aria-hidden="false"] {
      flex: 1 1 0% !important;
      min-height: 0 !important;
      height: 100% !important;
      overflow: hidden !important;
    }

    /* おすすめ動画に混ざるニュース・お知らせ・ニコニコプレミアムPR・キャンペーンバナーを完全非表示 */
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] [data-watch-related-log*='"frameName":"cm"'],
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] [data-watch-related-log*='"frameName":"trb"'],
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] [role="tabpanel"] > div > a[data-anchor-area*="related_content"]:not([data-anchor-href^="/watch/"]),
    html[data-nm-page="watch"] div[class*="grid-area_[sidebar]"] [data-anchor-area*="related_content"][data-anchor-detail="nicoad"] {
      display: none !important;
    }

    /* =========================================
       11. Legacy共通基盤（トップ・動画トップ・マイページ／ユーザー等）
       ========================================= */
    html[data-nm-layout="legacy"] .BaseUniLayout-main,
    html[data-nm-layout="legacy"] .BaseUniLayout-footer {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      box-sizing: border-box !important;
    }

    /* Legacy #CommonHeader（40px単一バー＋横スクロールサービス導線＋コンパクト右側ボタン） */
    html[data-nm-layout="legacy"] #CommonHeader {
      position: sticky !important;
      top: 0 !important;
      left: 0 !important;
      right: 0 !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: 40px !important;
      min-height: 40px !important;
      max-height: 40px !important;
      z-index: 1000 !important;
      overflow: visible !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: 40px !important;
      overflow: visible !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div:empty,
    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a > img),
    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="header_top_priority"]) {
      display: none !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > div > a[href*="cmnhd_ref"]) {
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      height: 40px !important;
      overflow: visible !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) {
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      height: 40px !important;
      padding: 0 4px !important;
      box-sizing: border-box !important;
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 4px !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) > div:first-child {
      flex: 1 1 0% !important;
      width: auto !important;
      min-width: 0 !important;
      height: 40px !important;
      display: flex !important;
      flex-wrap: nowrap !important;
      align-items: center !important;
      overflow-x: auto !important;
      overflow-y: hidden !important;
      -webkit-overflow-scrolling: touch !important;
      scrollbar-width: none !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) > div:first-child > a {
      flex: 0 0 auto !important;
      width: auto !important;
      height: 40px !important;
      padding: 0 7px !important;
      display: inline-flex !important;
      align-items: center !important;
      white-space: nowrap !important;
      font-size: 12px !important;
      line-height: 1 !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) > div:first-child > a:first-child {
      padding: 0 6px !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) > div:first-child > a:first-child svg {
      width: 20px !important;
      height: 20px !important;
      display: block !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) > div:first-child > div {
      display: none !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child {
      flex: 0 0 auto !important;
      width: auto !important;
      min-width: 0 !important;
      height: 40px !important;
      display: flex !important;
      align-items: center !important;
      justify-content: flex-end !important;
      gap: 2px !important;
      overflow: visible !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> a[href*="premium"]),
    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> a[href*="register"]) {
      display: none !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> div > svg) {
      width: 34px !important;
      min-width: 34px !important;
      height: 40px !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > a[href*="login"] {
      height: 40px !important;
      padding: 0 8px !important;
      font-size: 11px !important;
      white-space: nowrap !important;
      display: inline-flex !important;
      align-items: center !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:last-child {
      width: auto !important;
      min-width: 34px !important;
      height: 40px !important;
      padding: 0 4px !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:last-child > a {
      width: auto !important;
      padding: 0 2px !important;
      gap: 2px !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:last-child > a > span {
      display: none !important;
    }

    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div > div:nth-child(n+2) {
      max-width: calc(100vw - 12px) !important;
      max-height: calc(100dvh - 48px) !important;
      overflow-y: auto !important;
      box-sizing: border-box !important;
    }

    /* 共有 .UniHeaderContainer（トップ・ユーザー・マイページ上部） */
    html[data-nm-layout="legacy"] .UniHeaderContainer {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
      padding: 8px 10px !important;
      box-sizing: border-box !important;
    }

    html[data-nm-layout="legacy"] .UniHeaderContainer-content,
    html[data-nm-layout="legacy"] .UniHeaderContainer-main {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
      padding: 0 !important;
      margin: 0 !important;
      box-sizing: border-box !important;
    }

    html[data-nm-layout="legacy"] .UniHeaderContainer-ad,
    html[data-nm-layout="legacy"] .PcUniTop468x60NorthAdContainer {
      display: none !important;
    }

    html[data-nm-layout="legacy"] .UniHeaderContainer-mainUpper {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
      display: flex !important;
      align-items: center !important;
      gap: 8px !important;
    }

    html[data-nm-layout="legacy"] .UniHeaderContainer .LogoContainer {
      width: 96px !important;
      min-width: 0 !important;
      flex: 0 0 96px !important;
    }

    html[data-nm-layout="legacy"] .UniHeaderContainer .NiconicoLogo {
      width: 92px !important;
      height: 24px !important;
      background-size: contain !important;
      background-repeat: no-repeat !important;
      background-position: left center !important;
    }

    html[data-nm-layout="legacy"] .UniHeaderContainer .NiconicoLogo a {
      width: 100% !important;
      height: 100% !important;
    }

    html[data-nm-layout="legacy"] .UniHeaderContainer .SearchContainer {
      flex: 1 1 0% !important;
      width: auto !important;
      min-width: 0 !important;
      max-width: 100% !important;
      margin: 0 !important;
      padding-left: 0 !important;
    }

    html[data-nm-layout="legacy"] .UniHeaderContainer .CrossSearch {
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      display: flex !important;
      align-items: center !important;
      position: relative !important;
    }

    html[data-nm-layout="legacy"] .UniHeaderContainer .CrossSearch-rowSelector {
      display: none !important;
    }

    html[data-nm-layout="legacy"] .UniHeaderContainer .CrossSearch-pullDownSelector {
      flex-shrink: 0 !important;
      display: block !important;
    }

    html[data-nm-layout="legacy"] .UniHeaderContainer .CrossSearch-form {
      flex: 1 1 0% !important;
      min-width: 0 !important;
      width: auto !important;
      display: flex !important;
      position: relative !important;
    }

    html[data-nm-layout="legacy"] .UniHeaderContainer .CrossSearch-input {
      width: 100% !important;
      min-width: 0 !important;
      font-size: 13px !important;
      box-sizing: border-box !important;
    }

    html[data-nm-layout="legacy"] .nicolib-SuggestSearch {
      max-width: calc(100vw - 20px) !important;
      box-sizing: border-box !important;
    }

    html[data-nm-layout="legacy"] .UniHeaderContainer-mainLower {
      width: 100% !important;
      max-width: 100% !important;
      height: auto !important;
      margin-top: 6px !important;
    }

    html[data-nm-layout="legacy"] .UniHeaderContainer .OneLineLinkContainer {
      width: 100% !important;
      max-width: 100% !important;
      height: auto !important;
      display: flex !important;
      flex-wrap: nowrap !important;
      overflow-x: auto !important;
      gap: 8px !important;
      -webkit-overflow-scrolling: touch !important;
      scrollbar-width: none !important;
    }

    html[data-nm-layout="legacy"] .UniHeaderContainer .OneLineLinkContainer-item {
      flex: 0 0 auto !important;
      max-width: none !important;
      white-space: nowrap !important;
    }

    /* 共有 .BaseUniLayout-footer / .FooterContainer */
    html[data-nm-layout="legacy"] .BaseUniLayout-footer .FooterContainer-inner {
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      height: auto !important;
      padding: 16px 12px !important;
      box-sizing: border-box !important;
    }

    html[data-nm-layout="legacy"] .BaseUniLayout-footer .FooterContainer-contents,
    html[data-nm-layout="legacy"] .BaseUniLayout-footer .FooterContainer-list {
      width: 100% !important;
      height: auto !important;
      display: flex !important;
      flex-wrap: wrap !important;
      gap: 6px 12px !important;
    }

    html[data-nm-layout="legacy"] .BaseUniLayout-footer .FooterContainer-contents {
      flex-direction: column !important;
      margin-bottom: 12px !important;
    }

    html[data-nm-layout="legacy"] .BaseUniLayout-footer .FooterContainer-licenses {
      position: static !important;
      width: 100% !important;
      height: auto !important;
      margin-top: 12px !important;
      display: flex !important;
      flex-wrap: wrap !important;
      gap: 10px 16px !important;
    }

    html[data-nm-layout="legacy"] .BaseUniLayout-footer .FooterContainer-dwango {
      width: 100% !important;
      margin-top: 10px !important;
    }

    /* Legacy共通：横スクロールバー非表示・SimpleBar平坦化 */
    html[data-nm-layout="legacy"] #CommonHeader .nico-CommonHeaderRoot > div > div:has(> div > a[href*="cmnhd_ref"]) > div:first-child::-webkit-scrollbar,
    html[data-nm-layout="legacy"] .UniHeaderContainer .OneLineLinkContainer::-webkit-scrollbar,
    html[data-nm-page="top"] .ContentsPickupContainer-wakuItems::-webkit-scrollbar,
    html[data-nm-page="top"] .ContentsDigestFrame-cards::-webkit-scrollbar,
    html[data-nm-page="top"] .NicoNewsContainer ul.Tabs::-webkit-scrollbar,
    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-content::-webkit-scrollbar,
    html[data-nm-page="video_top"] ul.VideoTopGenreListContainer::-webkit-scrollbar,
    html[data-nm-page="video_top"] .ViewHistoriesContainer-list::-webkit-scrollbar,
    html[data-nm-page="video_top"] .HotTagsContainer-list::-webkit-scrollbar,
    html[data-nm-page="user"] .MainMenuContainer-menuList::-webkit-scrollbar,
    html[data-nm-page="user"] .SideContainer .SubMenuLinkList::-webkit-scrollbar,
    html[data-nm-page="user"] .SideContainer .InfiniteList::-webkit-scrollbar {
      display: none !important;
    }

    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-wrapper,
    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-mask,
    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-offset,
    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-content-wrapper,
    html[data-nm-page="user"] .SideContainer .simplebar-wrapper,
    html[data-nm-page="user"] .SideContainer .simplebar-mask,
    html[data-nm-page="user"] .SideContainer .simplebar-offset,
    html[data-nm-page="user"] .SideContainer .simplebar-content-wrapper {
      position: static !important;
      width: auto !important;
      height: auto !important;
      inset: auto !important;
      overflow: visible !important;
    }

    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-placeholder,
    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-track,
    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-height-auto-observer-wrapper,
    html[data-nm-page="user"] .SideContainer .simplebar-placeholder,
    html[data-nm-page="user"] .SideContainer .simplebar-track,
    html[data-nm-page="user"] .SideContainer .simplebar-height-auto-observer-wrapper {
      display: none !important;
    }

    /* =========================================
       12. 総合トップ (/) モバイル最適化
       ========================================= */
    html[data-nm-page="top"] .TopPage,
    html[data-nm-page="top"] .TopPage-wideSection,
    html[data-nm-page="top"] .TopPage-footer {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
    }

    html[data-nm-page="top"] .TopPage-section {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      margin-left: 0 !important;
      margin-right: 0 !important;
      padding-left: 10px !important;
      padding-right: 10px !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="top"] .TopPage-section:has(> .UniHeaderContainer) {
      padding-left: 0 !important;
      padding-right: 0 !important;
    }

    html[data-nm-page="top"] .SmartPhoneLeadContainer,
    html[data-nm-page="top"] .PcUniTop228x1024SideWallLeftAdContainer,
    html[data-nm-page="top"] .PcUniTop228x1024SideWallRightAdContainer,
    html[data-nm-page="top"] .TopPage-billboardAdSection,
    html[data-nm-page="top"] .TopPage-middleBillboardAdSection,
    html[data-nm-page="top"] .AuroraVisionContainer-ad,
    html[data-nm-page="top"] .PcUniTop350x240MiddleEastAdContainer,
    html[data-nm-page="top"] .TopPage-section:has(> .NicoAdContainer) {
      display: none !important;
    }

    html[data-nm-page="top"] .TopPage-stageArea {
      height: auto !important;
      padding-bottom: 12px !important;
      overflow: hidden !important;
    }

    html[data-nm-page="top"] .StageBackground,
    html[data-nm-page="top"] .StageBackground-custom {
      width: 100% !important;
      height: 100% !important;
      background-size: cover !important;
    }

    html[data-nm-page="top"] .AuroraVisionContainer,
    html[data-nm-page="top"] .AuroraVisionContainer-body {
      flex-direction: column !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
    }

    html[data-nm-page="top"] .AuroraVisionContainer-extPlayerWrapper {
      width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
      aspect-ratio: 16 / 9 !important;
    }

    html[data-nm-page="top"] .AuroraVisionContainer .ExtPlayerView,
    html[data-nm-page="top"] .AuroraVisionContainer .ExtPlayerView-player,
    html[data-nm-page="top"] .AuroraVisionContainer .LiveExtPlayer,
    html[data-nm-page="top"] .AuroraVisionContainer-extPlayerCover {
      width: 100% !important;
      height: 100% !important;
    }

    html[data-nm-page="top"] .AuroraVisionCard {
      width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
      padding: 10px 12px !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="top"] .AuroraVisionCard-meta,
    html[data-nm-page="top"] .AuroraVisionCard-uploader {
      width: 100% !important;
    }

    html[data-nm-page="top"] .ContentsPickupContainer,
    html[data-nm-page="top"] .ContentsPickupContainer-waku {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
    }

    html[data-nm-page="top"] .ContentsPickupContainer-wakuTitle {
      width: 100% !important;
      height: auto !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 8px !important;
    }

    html[data-nm-page="top"] .ContentsPickupContainer-wakuTitleText {
      font-size: 16px !important;
      line-height: 1.3 !important;
      min-width: 0 !important;
      flex: 1 1 auto !important;
    }

    html[data-nm-page="top"] .ContentsPickupContainer-wakuItems {
      display: flex !important;
      flex-wrap: nowrap !important;
      overflow-x: auto !important;
      gap: 10px !important;
      padding-bottom: 4px !important;
      width: 100% !important;
      height: auto !important;
      -webkit-overflow-scrolling: touch !important;
      scrollbar-width: none !important;
    }

    html[data-nm-page="top"] .StageRecommendVideoCard-wrapper,
    html[data-nm-page="top"] .StageRecommendLiveCard,
    html[data-nm-page="top"] .StageRequestedContentCard {
      flex: 0 0 168px !important;
      width: 168px !important;
      min-width: 168px !important;
      height: auto !important;
    }

    html[data-nm-page="top"] .StageRecommendVideoCard,
    html[data-nm-page="top"] .StageRecommendVideoCard-content,
    html[data-nm-page="top"] .StageRecommendLiveCard-content {
      width: 100% !important;
      height: auto !important;
    }

    html[data-nm-page="top"] .StageRecommendVideoCard-thumbnailContainer,
    html[data-nm-page="top"] .StageRecommendLiveCard-thumbnailContainer,
    html[data-nm-page="top"] .StageRequestedContentCard-thumbnailContainer {
      width: 100% !important;
      height: auto !important;
      aspect-ratio: 16 / 9 !important;
    }

    html[data-nm-page="top"] .StageRecommendVideoCard .NC-Thumbnail,
    html[data-nm-page="top"] .StageRecommendLiveCard .NC-Thumbnail,
    html[data-nm-page="top"] .StageRequestedContentCard .NC-Thumbnail {
      width: 100% !important;
      height: 100% !important;
    }

    html[data-nm-page="top"] .StageRecommendVideoCard-owner,
    html[data-nm-page="top"] .StageRecommendLiveCard-owner {
      width: 100% !important;
    }

    html[data-nm-page="top"] .SpecialPickupBannerContainer {
      width: 100% !important;
      height: auto !important;
      padding: 8px 10px !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="top"] .SpecialPickupBannerContainer-banner {
      display: block !important;
      width: 100% !important;
      max-width: 100% !important;
      height: auto !important;
      aspect-ratio: 880 / 250 !important;
      background-size: contain !important;
      background-repeat: no-repeat !important;
      background-position: center !important;
    }

    html[data-nm-page="top"] .ThemeContainer,
    html[data-nm-page="top"] .ThemeContainer-content,
    html[data-nm-page="top"] .ContentsInformationAreaContainer,
    html[data-nm-page="top"] .DAnimeContainer,
    html[data-nm-page="top"] .ChannelContainer,
    html[data-nm-page="top"] .EnhancedContainer,
    html[data-nm-page="top"] .ContentsDigestFrame {
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      height: auto !important;
    }

    html[data-nm-page="top"] .ContentsDigestFrame-header {
      display: flex !important;
      flex-direction: column !important;
      gap: 4px !important;
      padding-right: 0 !important;
      height: auto !important;
    }

    html[data-nm-page="top"] .ContentsDigestFrame .FrameTitleLink-titleText {
      font-size: 15px !important;
      line-height: 1.35 !important;
      white-space: normal !important;
    }

    html[data-nm-page="top"] .ContentsDigestFrame-description {
      font-size: 12px !important;
      line-height: 1.4 !important;
    }

    html[data-nm-page="top"] .ContentsDigestFrame-header .SeeMoreLink {
      position: static !important;
      align-self: flex-start !important;
      margin-top: 2px !important;
    }

    html[data-nm-page="top"] .ContentsDigestFrame-cards {
      display: flex !important;
      flex-wrap: nowrap !important;
      overflow-x: auto !important;
      gap: 10px !important;
      padding-bottom: 4px !important;
      width: 100% !important;
      height: auto !important;
      -webkit-overflow-scrolling: touch !important;
      scrollbar-width: none !important;
    }

    html[data-nm-page="top"] .ContentsDigestFrame-card {
      flex: 0 0 156px !important;
      width: 156px !important;
      min-width: 156px !important;
    }

    html[data-nm-page="top"] .NicoNewsAreaContainer,
    html[data-nm-page="top"] .NicoNewsContainer,
    html[data-nm-page="top"] .NicoNewsContainer-main,
    html[data-nm-page="top"] .NicoNewsContainer-skeleton {
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      height: auto !important;
      flex-direction: column !important;
    }

    html[data-nm-page="top"] .NicoNewsContainer-header {
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 8px !important;
      height: auto !important;
    }

    html[data-nm-page="top"] .NicoNewsContainer-header .SeeMoreLink {
      position: static !important;
    }

    html[data-nm-page="top"] .NicoNewsContainer ul.Tabs {
      display: flex !important;
      flex-wrap: nowrap !important;
      overflow-x: auto !important;
      scrollbar-width: none !important;
      width: 100% !important;
      height: auto !important;
    }

    html[data-nm-page="top"] .NicoNewsContainer li.Tabs-tab {
      flex: 0 0 auto !important;
      width: auto !important;
      padding: 0 12px !important;
      height: 34px !important;
      line-height: 34px !important;
      font-size: 12px !important;
      white-space: nowrap !important;
    }

    html[data-nm-page="top"] .NicoNewsContainer-articles {
      flex-direction: column !important;
      width: 100% !important;
      height: auto !important;
      gap: 10px !important;
    }

    html[data-nm-page="top"] .NicoNewsContainer-textNews,
    html[data-nm-page="top"] .NicoNewsContainer-photoNews {
      width: 100% !important;
      max-width: 100% !important;
      height: auto !important;
    }

    html[data-nm-page="top"] .FooterAreaContainer {
      width: 100% !important;
      height: auto !important;
    }

    html[data-nm-page="top"] .FooterAreaContainer-upper,
    html[data-nm-page="top"] .FooterAreaContainer-middle,
    html[data-nm-page="top"] .FooterAreaContainer-lower {
      flex-direction: column !important;
      width: 100% !important;
      height: auto !important;
      gap: 16px !important;
      padding: 16px 0 !important;
    }

    html[data-nm-page="top"] .FooterAreaContainer-left,
    html[data-nm-page="top"] .FooterAreaContainer-right,
    html[data-nm-page="top"] .FooterAreaContainer-contents {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      margin: 0 !important;
      height: auto !important;
    }

    html[data-nm-page="top"] .TextListFrame-header {
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 8px !important;
      height: auto !important;
    }

    html[data-nm-page="top"] .TextListFrame-header .SeeMoreLink {
      position: static !important;
    }

    html[data-nm-page="top"] .EnjoyContainer {
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      gap: 8px !important;
      width: 100% !important;
      height: auto !important;
    }

    html[data-nm-page="top"] .EnjoyContainer-banner {
      width: 100% !important;
      height: auto !important;
      aspect-ratio: 16 / 9 !important;
      background-size: cover !important;
    }

    /* =========================================
       13. 動画トップ・ジャンル別トップ (/video_top*) モバイル最適化
       ========================================= */
    html[data-nm-page="video_top"] .BaseLayout-container {
      display: block !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
    }

    /* 80px縦長ドロワーを上部横スクロールのクイックナビに変換 */
    html[data-nm-page="video_top"] #VideoMenuDrawer-app,
    html[data-nm-page="video_top"] #VideoMenuDrawer-app > div,
    html[data-nm-page="video_top"] #VideoMenuDrawer-app > div > div,
    html[data-nm-page="video_top"] #VideoMenuDrawer-app > div > div > div {
      position: static !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
      max-height: none !important;
      overflow: visible !important;
    }

    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-content > div:has(> button),
    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-content > div:has(> hr),
    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-content > div:has(> div > button) {
      display: none !important;
    }

    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-content {
      display: flex !important;
      flex-direction: row !important;
      flex-wrap: nowrap !important;
      overflow-x: auto !important;
      align-items: center !important;
      gap: 6px !important;
      padding: 6px 8px !important;
      -webkit-overflow-scrolling: touch !important;
      scrollbar-width: none !important;
      border-bottom: 1px solid rgba(0, 0, 0, 0.08) !important;
    }

    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-content > div {
      flex: 0 0 auto !important;
      width: auto !important;
      display: flex !important;
      flex-direction: row !important;
      flex-wrap: nowrap !important;
      align-items: center !important;
      gap: 6px !important;
    }

    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-content a {
      display: inline-flex !important;
      flex-direction: row !important;
      align-items: center !important;
      gap: 4px !important;
      width: auto !important;
      height: 30px !important;
      padding: 0 10px !important;
      border-radius: 999px !important;
      white-space: nowrap !important;
      font-size: 12px !important;
      background: rgba(0, 0, 0, 0.04) !important;
    }

    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-content a > div {
      display: inline-flex !important;
      flex-direction: row !important;
      align-items: center !important;
      gap: 4px !important;
      width: auto !important;
      height: auto !important;
      padding: 0 !important;
    }

    html[data-nm-page="video_top"] #VideoMenuDrawer-app .simplebar-content a br {
      display: none !important;
    }

    html[data-nm-page="video_top"] .BaseLayout-contents,
    html[data-nm-page="video_top"] .BaseLayout-header,
    html[data-nm-page="video_top"] .BaseLayout-main,
    html[data-nm-page="video_top"] .BaseLayout-footer {
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="video_top"] .HeaderContainer-ads,
    html[data-nm-page="video_top"] .Ads468x60WebPcTop,
    html[data-nm-page="video_top"] .VideoIntroductionAreaContainer-columnRight,
    html[data-nm-page="video_top"] .VideoIntroductionsChoiceContainer-columnRight,
    html[data-nm-page="video_top"] .Ads300x250WebPcPrime,
    html[data-nm-page="video_top"] .RightSideAdContainer,
    html[data-nm-page="video_top"] .NewArrivalVideosContainer-columnRight,
    html[data-nm-page="video_top"] .Ads300x250WebPcSideFollow,
    html[data-nm-page="video_top"] .VideoFillCard,
    html[data-nm-page="video_top"] .BaseLayout-block:has(.VideoIntroductionsChoiceContainer),
    html[data-nm-page="video_top"] .BaseLayout-block:has(> .NicoadVideosContainer) {
      display: none !important;
    }

    html[data-nm-page="video_top"] .HeaderContainer {
      width: 100% !important;
      height: auto !important;
      padding: 8px 10px !important;
      flex-direction: column !important;
      align-items: stretch !important;
      gap: 6px !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="video_top"] .HeaderContainer-logo,
    html[data-nm-page="video_top"] .HeaderContainer .LogoContainer {
      width: 100% !important;
      height: auto !important;
      justify-content: flex-start !important;
      align-items: center !important;
      gap: 6px !important;
    }

    html[data-nm-page="video_top"] .HeaderContainer .Hidariue,
    html[data-nm-page="video_top"] .HeaderContainer .Hidariue-image {
      width: 34px !important;
      height: 34px !important;
      flex-shrink: 0 !important;
    }

    html[data-nm-page="video_top"] .HeaderContainer-searchBox,
    html[data-nm-page="video_top"] .SearchBoxContainer,
    html[data-nm-page="video_top"] .SearchBox {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      margin: 0 !important;
    }

    html[data-nm-page="video_top"] .SearchBox-form {
      width: 100% !important;
      max-width: 100% !important;
      display: flex !important;
    }

    html[data-nm-page="video_top"] .SearchBox-query {
      flex: 1 1 0% !important;
      min-width: 0 !important;
      width: auto !important;
      font-size: 13px !important;
    }

    html[data-nm-page="video_top"] ul.VideoTopGenreListContainer {
      display: flex !important;
      flex-wrap: nowrap !important;
      overflow-x: auto !important;
      gap: 6px !important;
      width: 100% !important;
      height: auto !important;
      padding: 6px 10px !important;
      box-sizing: border-box !important;
      -webkit-overflow-scrolling: touch !important;
      scrollbar-width: none !important;
    }

    html[data-nm-page="video_top"] li.VideoTopGenreListContainer-item {
      flex: 0 0 auto !important;
      margin: 0 !important;
    }

    html[data-nm-page="video_top"] .BaseLayout-block {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      padding: 0 10px !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="video_top"] .Separator {
      width: 100% !important;
    }

    html[data-nm-page="video_top"] .VideoIntroductionAreaContainer,
    html[data-nm-page="video_top"] .VideoIntroductionAreaContainer-row,
    html[data-nm-page="video_top"] .VideoIntroductionAreaContainer-columnLeft,
    html[data-nm-page="video_top"] .VideoIntroductionPlayerContainer,
    html[data-nm-page="video_top"] .VideoIntroductionPlayerContainer-main {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
      flex-direction: column !important;
    }

    html[data-nm-page="video_top"] #VideoIntroductionPlayerContainer-video {
      width: 100% !important;
      height: auto !important;
      aspect-ratio: 16 / 9 !important;
    }

    html[data-nm-page="video_top"] .VideoIntroductionPlayerContainer-bottom,
    html[data-nm-page="video_top"] .VideoIntroductionPlayerContainer-description {
      width: 100% !important;
      height: auto !important;
      flex-wrap: wrap !important;
      gap: 6px !important;
    }

    html[data-nm-page="video_top"] .ColumnTitle,
    html[data-nm-page="video_top"] .ColumnTitle-link {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      flex-wrap: wrap !important;
      height: auto !important;
      gap: 4px 6px !important;
    }

    html[data-nm-page="video_top"] .ColumnTitle-text {
      font-size: 15px !important;
      width: auto !important;
    }

    html[data-nm-page="video_top"] .RecommendAreaContainer,
    html[data-nm-page="video_top"] .RecommendAreaContainer-row,
    html[data-nm-page="video_top"] .RecommendAreaContainer-columnLeft,
    html[data-nm-page="video_top"] .RecommendAreaContainer-videos,
    html[data-nm-page="video_top"] .RecommendVideoContainer,
    html[data-nm-page="video_top"] .ViewHistoriesContainer,
    html[data-nm-page="video_top"] .TagPushVideosContainer,
    html[data-nm-page="video_top"] .TagPushVideosContainer-content,
    html[data-nm-page="video_top"] .TagPushVideosContainer-heading,
    html[data-nm-page="video_top"] .TagPushVideosContainer-description,
    html[data-nm-page="video_top"] .HotTagsContainer,
    html[data-nm-page="video_top"] .OnTvAnimeVideosContainer,
    html[data-nm-page="video_top"] .NewArrivalVideosContainer,
    html[data-nm-page="video_top"] .NewArrivalVideosContainer-columns,
    html[data-nm-page="video_top"] .NewArrivalVideosContainer-columnLeft,
    html[data-nm-page="video_top"] .FollowingVideosContainer,
    html[data-nm-page="video_top"] .GenreTopPageHeader,
    html[data-nm-page="video_top"] .RepresentedTagsContainer,
    html[data-nm-page="video_top"] .VideoIntroductionsChoiceContainer,
    html[data-nm-page="video_top"] .RecommendVideosContainer,
    html[data-nm-page="video_top"] .NewCommentVideosContainer,
    html[data-nm-page="video_top"] .TrendyTagAreaContainer,
    html[data-nm-page="video_top"] .TrendyTagsWithVideosContainer {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
    }

    html[data-nm-page="video_top"] .RecommendVideoContainer-videos,
    html[data-nm-page="video_top"] .TagPushVideosContainer-list,
    html[data-nm-page="video_top"] .NewArrivalVideosContainer-list,
    html[data-nm-page="video_top"] .OnTvAnimeVideosContainer [class*="-list"],
    html[data-nm-page="video_top"] .RecommendVideosContainer [class*="-list"],
    html[data-nm-page="video_top"] .NewCommentVideosContainer [class*="-list"],
    html[data-nm-page="video_top"] .FollowingVideosContainer [class*="-list"] {
      display: grid !important;
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      gap: 10px !important;
      width: 100% !important;
      height: auto !important;
    }

    html[data-nm-page="video_top"] .ViewHistoriesContainer-list,
    html[data-nm-page="video_top"] .HotTagsContainer-list {
      display: flex !important;
      flex-wrap: nowrap !important;
      overflow-x: auto !important;
      gap: 10px !important;
      width: 100% !important;
      height: auto !important;
      -webkit-overflow-scrolling: touch !important;
      scrollbar-width: none !important;
    }

    html[data-nm-page="video_top"] .ViewHistoriesContainer-list .NC-VideoCardWrapper {
      flex: 0 0 156px !important;
      width: 156px !important;
    }

    html[data-nm-page="video_top"] .HotTagsContainer-list .TagWithVideoItem {
      flex: 0 0 216px !important;
      width: 216px !important;
      min-width: 216px !important;
      margin-right: 0 !important;
    }

    html[data-nm-page="video_top"] .HotTagsContainer-list .TagWithVideoItem .TagItem,
    html[data-nm-page="video_top"] .HotTagsContainer-list .TagWithVideoItem-nicopediaText {
      width: 100% !important;
    }

    html[data-nm-page="video_top"] .NC-VideoCardWrapper,
    html[data-nm-page="video_top"] .NC-Card,
    html[data-nm-page="video_top"] .NC-VideoCard,
    html[data-nm-page="video_top"] .NC-SensitiveCard,
    html[data-nm-page="video_top"] .NC-Card-main {
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      height: auto !important;
      margin: 0 !important;
    }

    html[data-nm-page="video_top"] .NC-Card-media,
    html[data-nm-page="video_top"] .NC-VideoThumbnail,
    html[data-nm-page="video_top"] .NC-SensitiveThumbnail,
    html[data-nm-page="video_top"] .NC-Thumbnail {
      display: block !important;
      width: 100% !important;
      height: auto !important;
      aspect-ratio: 16 / 9 !important;
    }

    html[data-nm-page="video_top"] .NewsNotificationContainer {
      flex-direction: column !important;
      width: 100% !important;
      height: auto !important;
      gap: 16px !important;
    }

    html[data-nm-page="video_top"] .NewsNotificationContainer-column,
    html[data-nm-page="video_top"] .NewsNotificationList,
    html[data-nm-page="video_top"] .NewsNotificationList-item,
    html[data-nm-page="video_top"] .NewsNotificationList-link,
    html[data-nm-page="video_top"] .NewsNotificationContainer-banner,
    html[data-nm-page="video_top"] .NewsNotificationContainer-bannerLink {
      width: 100% !important;
      max-width: 100% !important;
      height: auto !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="video_top"] .BaseLayout-footer,
    html[data-nm-page="video_top"] .FooterContainer,
    html[data-nm-page="video_top"] .FooterContainer-additionals {
      width: 100% !important;
      height: auto !important;
      padding: 12px 10px !important;
      box-sizing: border-box !important;
    }

    /* =========================================
       14. マイページ・ユーザー・マイリスト・シリーズ (/my* /user/* /mylist/* /series/*)
       ========================================= */
    html[data-nm-page="user"] .UserPage,
    html[data-nm-page="user"] #UserPage-app,
    html[data-nm-page="user"] section.UserPage,
    html[data-nm-page="user"] section.UserPage-container {
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      padding: 0 !important;
      margin: 0 !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="user"] .RightSideContainer {
      display: none !important;
    }

    html[data-nm-page="user"] .PageTopButtonContainer {
      width: 100% !important;
      max-width: 100% !important;
    }

    html[data-nm-page="user"] .PageTopButton {
      right: 12px !important;
      bottom: 16px !important;
    }

    /* プロフィールヘッダー */
    html[data-nm-page="user"] header.UserPage-header,
    html[data-nm-page="user"] .UserDetailsContainer,
    html[data-nm-page="user"] .UserDetailsHeader {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
      min-height: 0 !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="user"] .UserDetailsHeader {
      padding: 12px 10px !important;
      gap: 10px !important;
      flex-wrap: wrap !important;
      align-items: flex-start !important;
    }

    html[data-nm-page="user"] .UserDetailsHeader-left {
      width: auto !important;
      height: auto !important;
      flex-shrink: 0 !important;
      align-items: center !important;
    }

    html[data-nm-page="user"] .UserDetailsHeader-icon,
    html[data-nm-page="user"] .UserDetailsHeader .UserIcon {
      width: 64px !important;
      height: 64px !important;
    }

    html[data-nm-page="user"] .UserDetailsHeader .UserIcon-image {
      width: 100% !important;
      height: 100% !important;
      background-size: cover !important;
    }

    html[data-nm-page="user"] .UserDetailsHeader-body {
      flex: 1 1 200px !important;
      width: auto !important;
      min-width: 0 !important;
      max-width: 100% !important;
      height: auto !important;
      margin: 0 !important;
      gap: 6px !important;
    }

    html[data-nm-page="user"] .UserDetailsHeader-bodyHeader,
    html[data-nm-page="user"] .UserDetailsHeader-meta,
    html[data-nm-page="user"] .UserDetailsHeader-account,
    html[data-nm-page="user"] .UserDetailsStatus,
    html[data-nm-page="user"] .UserDetailsHeader-buttons,
    html[data-nm-page="user"] .UserDetailsHeader-actions {
      width: 100% !important;
      max-width: 100% !important;
      height: auto !important;
      flex-wrap: wrap !important;
      gap: 6px !important;
    }

    html[data-nm-page="user"] .LiveRequestButton {
      min-width: 0 !important;
      max-width: 100% !important;
    }

    html[data-nm-page="user"] .UserDetailsRepresentedAchievement,
    html[data-nm-page="user"] .UserDescription {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
    }

    html[data-nm-page="user"] .UserDescription-expandBox {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
    }

    html[data-nm-page="user"] .UserDetailsMenu-coverTeaching,
    html[data-nm-page="user"] .UserDetailsHeader .NC-Balloon,
    html[data-nm-page="user"] .UserDetailsHeader .NC-Balloon-arrowWrap,
    html[data-nm-page="user"] .NC-Teaching {
      display: none !important;
    }

    /* メインタブバー（横スクロール） */
    html[data-nm-page="user"] .MainMenuContainer,
    html[data-nm-page="user"] .MainMenuContainer-menu,
    html[data-nm-page="user"] .MainMenuContainer-menuList {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      padding: 0 !important;
      overflow-x: auto !important;
      -webkit-overflow-scrolling: touch !important;
      scrollbar-width: none !important;
    }

    html[data-nm-page="user"] .MainMenuContainer-stickyIntersection {
      width: 100% !important;
    }

    html[data-nm-page="user"] .MainMenuContainer-right {
      display: none !important;
    }

    html[data-nm-page="user"] .MainMenuContainer .NC-Tabs {
      width: max-content !important;
      min-width: 100% !important;
      flex-wrap: nowrap !important;
    }

    html[data-nm-page="user"] .MainMenuItem.NC-Tab {
      min-width: auto !important;
      padding: 0 12px !important;
      height: 42px !important;
      font-size: 13px !important;
      white-space: nowrap !important;
      flex-shrink: 0 !important;
    }

    /* メインコンテンツ 1カラム化 ＆ 左サイドサブメニュー水平ピル化 */
    html[data-nm-page="user"] main.UserPage-main {
      display: block !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      padding: 8px 10px 24px 10px !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="user"] main.UserPage-main > * {
      display: flex !important;
      flex-direction: column !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      gap: 10px !important;
    }

    html[data-nm-page="user"] .SideContainer {
      position: static !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
      max-height: none !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: visible !important;
    }

    html[data-nm-page="user"] .SideContainer .simplebar-content {
      position: static !important;
      width: auto !important;
      height: auto !important;
      inset: auto !important;
      overflow: visible !important;
    }

    html[data-nm-page="user"] .SideContainer .SubMenuLinkList,
    html[data-nm-page="user"] .SideContainer .InfiniteList {
      display: flex !important;
      flex-direction: row !important;
      flex-wrap: nowrap !important;
      overflow-x: auto !important;
      gap: 6px !important;
      padding: 2px 0 6px 0 !important;
      margin: 0 !important;
      -webkit-overflow-scrolling: touch !important;
      scrollbar-width: none !important;
    }

    html[data-nm-page="user"] .SideContainer .SubMenuLink {
      flex: 0 0 auto !important;
      width: auto !important;
      max-width: 200px !important;
      margin: 0 !important;
    }

    html[data-nm-page="user"] .SideContainer .SubMenuLink-link {
      padding: 6px 10px !important;
      height: auto !important;
      font-size: 12px !important;
      white-space: nowrap !important;
      overflow: hidden !important;
      text-overflow: ellipsis !important;
      border-radius: 999px !important;
    }

    html[data-nm-page="user"] main.UserPage-main > * > :not(.SideContainer) {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      margin: 0 !important;
      flex: none !important;
    }

    /* 各ビュー共通ヘッダ・操作バー・バナー・空表示 */
    html[data-nm-page="user"] .VideoContainer-header,
    html[data-nm-page="user"] .VideoContainer-headerMenu,
    html[data-nm-page="user"] .MylistHeader,
    html[data-nm-page="user"] .MylistHeader-section,
    html[data-nm-page="user"] .MylistHeader-action,
    html[data-nm-page="user"] .MylistMenu,
    html[data-nm-page="user"] .SeriesDetailContainer-header,
    html[data-nm-page="user"] .SeriesDetailHeader,
    html[data-nm-page="user"] .SeriesDetailContainer-headerMenu,
    html[data-nm-page="user"] .VideoWatchHistoryContainer-tabs,
    html[data-nm-page="user"] .VideoWatchHistoryControlArea,
    html[data-nm-page="user"] .PremiumBanner,
    html[data-nm-page="user"] .BlankState,
    html[data-nm-page="user"] .BlankState-title,
    html[data-nm-page="user"] .BlankState-body,
    html[data-nm-page="user"] .RecommendUserContainer {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
      flex-wrap: wrap !important;
      gap: 6px 8px !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="user"] .SeriesDetailHeader {
      flex-direction: column !important;
    }

    html[data-nm-page="user"] .SeriesDetailHeader-section {
      width: 100% !important;
      max-width: 100% !important;
    }

    html[data-nm-page="user"] .SeriesDetailHeader-media {
      flex-direction: column !important;
      align-items: stretch !important;
      gap: 10px !important;
      padding: 12px !important;
      width: 100% !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="user"] .SeriesDetailHeader-figure {
      width: 100% !important;
      height: auto !important;
      margin: 0 !important;
    }

    html[data-nm-page="user"] .SeriesDetailHeader-thumbnail {
      width: 100% !important;
      max-width: 240px !important;
      height: auto !important;
      aspect-ratio: 16 / 9 !important;
    }

    html[data-nm-page="user"] .SeriesDetailHeader-body {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
      margin: 0 !important;
    }

    html[data-nm-page="user"] .SeriesDetailHeader-bodyTitle {
      width: 100% !important;
      font-size: 15px !important;
      line-height: 1.4 !important;
    }

    html[data-nm-page="user"] .SeriesDetailHeader-shareButton {
      position: absolute !important;
      top: 12px !important;
      right: 12px !important;
    }

    html[data-nm-page="user"] .SeriesDetailHeader-background,
    html[data-nm-page="user"] .SeriesDetailHeader-backgroundInner,
    html[data-nm-page="user"] .SeriesDetailHeader-backgroundOverlay {
      width: 100% !important;
      height: 100% !important;
      inset: 0 !important;
    }

    /* 動画・マイリストカード */
    html[data-nm-page="user"] .NC-MediaObject,
    html[data-nm-page="user"] .NC-VideoMediaObject,
    html[data-nm-page="user"] .NC-MylistMediaObject,
    html[data-nm-page="user"] .MylistItem,
    html[data-nm-page="user"] .VideoContainer-item {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      height: auto !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="user"] .NC-MediaObject-main,
    html[data-nm-page="user"] .NC-MediaObject-contents {
      display: flex !important;
      align-items: flex-start !important;
      gap: 10px !important;
      width: 100% !important;
      min-width: 0 !important;
    }

    html[data-nm-page="user"] .NC-MediaObject-media {
      width: clamp(120px, 38vw, 148px) !important;
      min-width: clamp(120px, 38vw, 148px) !important;
      max-width: clamp(120px, 38vw, 148px) !important;
      height: auto !important;
      flex-shrink: 0 !important;
    }

    html[data-nm-page="user"] .NC-MediaObject-media .NC-Thumbnail {
      width: 100% !important;
      height: auto !important;
      aspect-ratio: 16 / 9 !important;
    }

    html[data-nm-page="user"] .NC-MediaObject-body {
      flex: 1 1 0% !important;
      min-width: 0 !important;
      width: auto !important;
      height: auto !important;
    }

    html[data-nm-page="user"] .NC-MediaObjectTitle,
    html[data-nm-page="user"] .NC-VideoMediaObject-title {
      font-size: 13px !important;
      line-height: 1.35 !important;
      overflow-wrap: anywhere !important;
    }

    html[data-nm-page="user"] .NC-VideoMediaObject-meta,
    html[data-nm-page="user"] .NC-MediaObject-bodySecondary {
      font-size: 11px !important;
      flex-wrap: wrap !important;
      gap: 4px 8px !important;
    }

    /* タイムラインカード */
    html[data-nm-page="user"] .Timeline,
    html[data-nm-page="user"] .Timeline-divider,
    html[data-nm-page="user"] .Timeline-activitiesByTime,
    html[data-nm-page="user"] .TimelineItem,
    html[data-nm-page="user"] .TimelineItem-item,
    html[data-nm-page="user"] .TimelineItem-body,
    html[data-nm-page="user"] .TimelineItem-content,
    html[data-nm-page="user"] .TimelineItem-contentBody {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      box-sizing: border-box !important;
    }

    html[data-nm-page="user"] .TimelineItem-contentBody {
      display: flex !important;
      align-items: flex-start !important;
      gap: 10px !important;
    }

    html[data-nm-page="user"] .TimelineItem-contentThumbnail {
      width: clamp(112px, 34vw, 140px) !important;
      min-width: clamp(112px, 34vw, 140px) !important;
      flex-shrink: 0 !important;
    }

    /* ページネーション・フッター・モーダル */
    html[data-nm-page="user"] .Pagination,
    html[data-nm-page="user"] .NC-Pagination,
    html[data-nm-page="user"] .UserPageFooterContainer,
    html[data-nm-page="user"] .UserPageFooterContainer-links {
      width: 100% !important;
      flex-wrap: wrap !important;
      justify-content: center !important;
      gap: 4px !important;
      box-sizing: border-box !important;
    }

    html[data-nm-layout="legacy"] .NC-Modal-body,
    html[data-nm-layout="legacy"] .NC-Dialog,
    html[data-nm-layout="legacy"] .NC-ThreePointMenu-menu,
    html[data-nm-layout="legacy"] .Selectbox-menu {
      max-width: calc(100vw - 16px) !important;
      box-sizing: border-box !important;
    }
    }
  `);

  /* =========================================
     15. SPA遷移監視・全画面監視・コメントリスト拡張同期・設定パネル・いいね制御・自己診断
     ========================================= */
  function syncFullscreenState() {
    if (!isMobileActive()) {
      document.documentElement.removeAttribute('data-nm-fullscreen');
      return;
    }
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) {
      document.documentElement.setAttribute('data-nm-fullscreen', 'true');
    } else {
      document.documentElement.removeAttribute('data-nm-fullscreen');
    }
  }

  document.addEventListener('fullscreenchange', syncFullscreenState);
  document.addEventListener('webkitfullscreenchange', syncFullscreenState);

  const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

  function patchPageMethod(obj, prop, createWrapper) {
    if (!obj || typeof obj[prop] !== 'function') return;
    try {
      const orig = obj[prop].bind(obj);
      const wrapped = createWrapper(orig);
      obj[prop] = typeof exportFunction === 'function' ? exportFunction(wrapped, obj) : wrapped;
    } catch {
      // ignore if host environment forbids patching
    }
  }

  // SPA遷移 (history.pushState / replaceState) は標準の popstate を発火させず、
  // CSSやイベント側だけではURL変化を即時検知できないため（MutationObserverの負荷削減と両立するため）、
  // 既存どおり安全にtry/catchおよびFirefox向けexportFunction対応を維持したまま最小限でフックする。
  patchPageMethod(pageWin.history, 'pushState', (orig) => function () {
    const res = orig.apply(this, arguments);
    try {
      syncPageType();
    } catch {
      // ページ側のSPA遷移処理を阻害しない
    }
    return res;
  });
  patchPageMethod(pageWin.history, 'replaceState', (orig) => function () {
    const res = orig.apply(this, arguments);
    try {
      syncPageType();
    } catch {
      // ページ側のSPA遷移処理を阻害しない
    }
    return res;
  });
  window.addEventListener('popstate', syncPageType);

  /* CommonHeader の通知・プロフィール押下時の scrollUntilHeaderFixedTop(44px自動スクロール) 抑止と相互排他
     ※CommonHeader.min.js の scrollUntilHeaderFixedTop は、CSSで非表示にした告知バナー分の内部ステート(44px)を参照し、
       クリックイベント内の同期処理で body.CommonHeader-preventBodyScroll 付与前に window.scrollBy(0, t + 44) を直接呼ぶ。
       そのためCSSのoverflow抑止では間に合わず、クリック自体を止めるとパネル開閉も不能になるため、
       対象トリガー押下直後の極短時間かつ該当引数(dx=0, 0<dy<=96)に限定して scrollBy を抑止する必要がある。 */
  const COMMON_HEADER_SCROLL_GUARD_MS = 150;
  let commonHeaderScrollGuardUntil = 0;
  let savedCommonHeaderScroll = null;
  let savedScrollExpireTimer = null;
  let pendingCommonHeaderClick = false;
  let activeCommonHeaderTrigger = null;
  let isProgrammaticCommonHeaderClose = false;

  function isCommonHeaderAutoScrollCall(args) {
    // scrollUntilHeaderFixedTop は数値2引数 window.scrollBy(0, t + 44) で下方向小幅スクロールのみを実行する。
    // オプションオブジェクト形式 ({ top, left })・横スクロール・上スクロール・大きなプログラムスクロールは巻き込まない。
    if (!args || args.length < 2) return false;
    const dx = args[0];
    const dy = args[1];
    return dx === 0 && typeof dy === 'number' && Number.isFinite(dy) && dy > 0 && dy <= 96;
  }

  patchPageMethod(pageWin, 'scrollBy', (orig) => function () {
    if (
      isMobileActive() &&
      Date.now() < commonHeaderScrollGuardUntil &&
      getLayoutMode() === 'spa' &&
      isCommonHeaderAutoScrollCall(arguments)
    ) {
      return;
    }
    return orig.apply(this, arguments);
  });

  function getEventElement(target) {
    if (!target) return null;
    if (typeof target.closest === 'function') return target;
    return target.parentElement || null;
  }

  function restoreCommonHeaderScrollIfMoved() {
    if (!savedCommonHeaderScroll) return;
    if (
      Math.abs(window.scrollY - savedCommonHeaderScroll.y) >= 1 ||
      Math.abs(window.scrollX - savedCommonHeaderScroll.x) >= 1
    ) {
      window.scrollTo(savedCommonHeaderScroll.x, savedCommonHeaderScroll.y);
    }
  }

  function closeCommonHeaderPanel() {
    if (!document.body || !document.body.classList.contains(SEL.PREVENT_BODY_SCROLL_CLASS)) return;

    let trigger = null;
    if (activeCommonHeaderTrigger === 'bell') {
      trigger = queryFirst(SEL.CH_BELL);
    } else if (activeCommonHeaderTrigger === 'profile') {
      trigger = queryFirst(SEL.CH_PROFILE);
    }
    if (!trigger) {
      const panel = queryFirst(SEL.CH_OPEN_PANEL);
      const isOshirase = Boolean(panel && queryFirst(SEL.CH_OSHIRASE_LINK, panel));
      trigger = queryFirst(isOshirase ? SEL.CH_BELL : SEL.CH_PROFILE);
    }
    if (!trigger) return;

    commonHeaderScrollGuardUntil = Date.now() + COMMON_HEADER_SCROLL_GUARD_MS;
    isProgrammaticCommonHeaderClose = true;
    try {
      trigger.click();
    } finally {
      isProgrammaticCommonHeaderClose = false;
    }
  }

  document.addEventListener(
    'click',
    (e) => {
      if (isProgrammaticCommonHeaderClose) return;
      if (!isMobileActive()) return;
      if (getLayoutMode() !== 'spa') return;
      const el = getEventElement(e.target);
      if (!el) return;

      if (el.closest(SEL.COMMON_HEADER_ROOT)) {
        const isPanelOpen = Boolean(
          document.body && document.body.classList.contains(SEL.PREVENT_BODY_SCROLL_CLASS)
        );
        const bellEl = closestFirst(el, SEL.CH_BELL);
        const profEl = closestFirst(el, SEL.CH_PROFILE);

        // 通知ベル／プロフィール等の右側トリガー操作時のみスクロール抑止を有効化する（展開パネル内リンク等では抑止しない）
        if (bellEl || profEl || el.closest(SEL.CH_RIGHT_ROW)) {
          commonHeaderScrollGuardUntil = Date.now() + COMMON_HEADER_SCROLL_GUARD_MS;
          if (!isPanelOpen) {
            savedCommonHeaderScroll = { x: window.scrollX, y: window.scrollY };
            clearTimeout(savedScrollExpireTimer);
            savedScrollExpireTimer = setTimeout(() => {
              if (!document.body || !document.body.classList.contains(SEL.PREVENT_BODY_SCROLL_CLASS)) {
                savedCommonHeaderScroll = null;
                activeCommonHeaderTrigger = null;
              }
            }, 500);
          }
          pendingCommonHeaderClick = true;
          if (bellEl) {
            activeCommonHeaderTrigger = isPanelOpen && activeCommonHeaderTrigger === 'bell' ? null : 'bell';
          } else if (profEl) {
            activeCommonHeaderTrigger = isPanelOpen && activeCommonHeaderTrigger === 'profile' ? null : 'profile';
          }
        }
        return;
      }

      if (
        el.closest(SEL.SPA_SUB_HEADER) &&
        document.body &&
        document.body.classList.contains(SEL.PREVENT_BODY_SCROLL_CLASS)
      ) {
        closeCommonHeaderPanel();
      }
    },
    true
  );

  document.addEventListener(
    'click',
    () => {
      if (!pendingCommonHeaderClick) return;
      pendingCommonHeaderClick = false;
      if (!isMobileActive()) return;
      restoreCommonHeaderScrollIfMoved();
    },
    false
  );

  let bodyObserverAttached = false;
  let wasPreventBodyScroll = false;
  function setupBodyScrollClassObserver() {
    if (bodyObserverAttached || !document.body) return;
    bodyObserverAttached = true;
    wasPreventBodyScroll = document.body.classList.contains(SEL.PREVENT_BODY_SCROLL_CLASS);
    const bodyObserver = new MutationObserver(() => {
      if (!document.body) return;
      const isPrevent = document.body.classList.contains(SEL.PREVENT_BODY_SCROLL_CLASS);
      if (!isMobileActive()) {
        savedCommonHeaderScroll = null;
        activeCommonHeaderTrigger = null;
        pendingCommonHeaderClick = false;
        commonHeaderScrollGuardUntil = 0;
        wasPreventBodyScroll = isPrevent;
        return;
      }
      if (isPrevent && !wasPreventBodyScroll) {
        clearTimeout(savedScrollExpireTimer);
        restoreCommonHeaderScrollIfMoved();
      } else if (!isPrevent && wasPreventBodyScroll) {
        const target = savedCommonHeaderScroll;
        savedCommonHeaderScroll = null;
        activeCommonHeaderTrigger = null;
        if (target) {
          const restore = () => {
            if (Math.abs(window.scrollY - target.y) >= 1 || Math.abs(window.scrollX - target.x) >= 1) {
              window.scrollTo(target.x, target.y);
            }
          };
          Promise.resolve().then(restore);
          requestAnimationFrame(restore);
        }
      }
      wasPreventBodyScroll = isPrevent;
    });
    bodyObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['class']
    });
  }
  setupBodyScrollClassObserver();

  function syncCommentListState() {
    if (!isMobileActive() || getPageType() !== 'watch') return;
    const headerTrigger = queryFirst(SEL.COMMENT_LIST_TRIGGERS);
    if (!headerTrigger) return;
    const section = headerTrigger.closest('section');
    if (!section) return;

    const openBody = section.querySelector(SEL.COMMENT_OPEN_BODY);
    const isOpen = Boolean(openBody && openBody.style.display !== 'none');
    const wasOpen = section.getAttribute('data-nm-comment-open') === 'true';

    if (isOpen && !wasOpen) {
      section.setAttribute('data-nm-comment-open', 'true');
      setTimeout(() => window.dispatchEvent(new Event('resize')), 60);
      setTimeout(() => window.dispatchEvent(new Event('resize')), 220);
      setTimeout(() => window.dispatchEvent(new Event('resize')), 450);
    } else if (!isOpen && wasOpen) {
      section.removeAttribute('data-nm-comment-open');
    }
  }

  function setupContentTreeToggle() {
    if (!isMobileActive() || getPageType() !== 'watch') return;
    const treeLink = queryFirst(SEL.CONTENT_TREE_LINKS);
    if (!treeLink) return;
    const section = treeLink.closest('section');
    if (!section) return;

    const hasBody = section.children.length > 1;
    if (hasBody && section.getAttribute('data-nm-tree-has-body') !== 'true') {
      section.setAttribute('data-nm-tree-has-body', 'true');
    } else if (!hasBody && section.hasAttribute('data-nm-tree-has-body')) {
      section.removeAttribute('data-nm-tree-has-body');
    }

    const header = section.firstElementChild;
    if (header && header.getAttribute('data-nm-tree-bound') !== 'true') {
      header.setAttribute('data-nm-tree-bound', 'true');
      header.addEventListener('click', (e) => {
        if (!isMobileActive()) return;
        const el = getEventElement(e.target);
        if (!el || el.closest('a, button')) return;
        if (section.children.length <= 1) return;
        if (section.getAttribute('data-nm-tree-open') === 'true') {
          section.removeAttribute('data-nm-tree-open');
        } else {
          section.setAttribute('data-nm-tree-open', 'true');
        }
      });
    }
  }

  function fixFloatingPanels() {
    if (!isMobileActive() || getPageType() !== 'watch') return;
    const panels = queryAllWithFallback(SEL.WATCH_FLOATING_PANELS);
    panels.forEach((panel) => {
      let target = panel;
      let cur = panel.parentElement;
      for (let i = 0; i < 4 && cur && cur !== document.body; i++) {
        const st = cur.style;
        if (st && (st.position === 'absolute' || st.position === 'fixed' || (st.transform && st.transform.includes('translate')))) {
          target = cur;
        }
        cur = cur.parentElement;
      }
      if (target.getAttribute('data-nm-floating-wrapper') !== 'true') {
        target.setAttribute('data-nm-floating-wrapper', 'true');
      }
    });
  }

  const LIKE_COMPLETE_TOAST_RE = /^「?いいね！?」?(?:しました|を解除しました)[。！!]?$/;

  function isLikeCompletionToast(toast) {
    // 失敗トーストやログイン案内、動画タイトルに「いいね」を含むマイリスト通知等を誤非表示にしないよう、
    // エラー種別を除外し、タイトル／本文が「いいね！しました／解除しました」の完全一致文言のときのみ対象にする。
    if (!toast || toast.getAttribute('data-type') === 'error') return false;
    const parts = toast.querySelectorAll('[data-part="title"], [data-part="description"]');
    const targets = parts.length > 0 ? Array.from(parts) : [toast];
    for (let i = 0; i < targets.length; i++) {
      const normalized = (targets[i].textContent || '').replace(/\s+/g, '');
      if (LIKE_COMPLETE_TOAST_RE.test(normalized)) return true;
    }
    return false;
  }

  function suppressLikeToasts() {
    const page = getPageType();
    if (!isMobileActive() || (page !== 'watch' && page !== 'shorts')) return;
    const toasts = document.querySelectorAll(SEL.TOAST_ROOTS);
    toasts.forEach((toast) => {
      if (isLikeCompletionToast(toast)) {
        if (toast.getAttribute('data-nm-hide-toast') !== 'true') {
          toast.setAttribute('data-nm-hide-toast', 'true');
        }
      }
    });
  }

  function getLikeTriggerIds() {
    const ids = new Set();
    const likeBtn = queryFirst(SEL.LIKE_BUTTONS);
    if (!likeBtn) return ids;
    const btnId = likeBtn.id || '';
    const m = btnId.match(/^(?:hover-card|popover|dialog):([^:]+):trigger$/);
    if (m) ids.add(m[1]);
    (likeBtn.getAttribute('data-ownedby') || '').split(/\s+/).filter(Boolean).forEach((id) => ids.add(id));
    return ids;
  }

  function isLikeThanksContent(content, likeIds) {
    if (content.getAttribute('data-nm-like-thanks') === 'true') return true;
    const text = content.textContent || '';
    if (text.includes('いいね！へのお礼メッセージ') || text.includes('お礼メッセージ')) {
      return true;
    }
    const cid = content.id || '';
    for (const lid of likeIds) {
      if (lid && cid.includes(lid)) return true;
    }
    return false;
  }

  function dismissAllLikeThanks() {
    document.querySelectorAll('[data-nm-like-thanks="true"], [data-nm-like-thanks-pos="true"]').forEach((el) => {
      el.setAttribute('data-nm-dismissed', 'true');
    });
  }

  function setupLikeThanksPopovers() {
    const page = getPageType();
    if (!isMobileActive() || (page !== 'watch' && page !== 'shorts')) return;
    const likeIds = getLikeTriggerIds();
    const contents = document.querySelectorAll(SEL.LIKE_THANKS_CANDIDATES);

    contents.forEach((content) => {
      if (!isLikeThanksContent(content, likeIds)) return;

      const pos = content.closest(SEL.POPOVER_POSITIONER) || content.parentElement;

      if (content.getAttribute('data-nm-like-thanks') !== 'true') {
        content.setAttribute('data-nm-like-thanks', 'true');
      }
      if (pos && pos.getAttribute('data-nm-like-thanks-pos') !== 'true') {
        pos.setAttribute('data-nm-like-thanks-pos', 'true');
      }

      const isClosed = content.hasAttribute('hidden') || content.getAttribute('data-state') === 'closed';
      if (isClosed) {
        content.removeAttribute('data-nm-dismissed');
        if (pos) pos.removeAttribute('data-nm-dismissed');
        return;
      }

      if (!content.querySelector('.nm-like-close-btn')) {
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'nm-like-close-btn';
        closeBtn.setAttribute('aria-label', 'お礼メッセージを閉じる');
        closeBtn.innerHTML =
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 0 0 5.7 7.11L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4z"/></svg>';

        closeBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();

          content.setAttribute('data-nm-dismissed', 'true');
          if (pos) pos.setAttribute('data-nm-dismissed', 'true');

          try {
            document.dispatchEvent(
              new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true })
            );
            const likeBtn = queryFirst(SEL.LIKE_BUTTONS);
            if (likeBtn) {
              likeBtn.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
              likeBtn.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
              likeBtn.blur();
            }
          } catch {
            // ignore
          }
        });

        content.appendChild(closeBtn);
      }
    });
  }

  function clampPopovers() {
    if (!isMobileActive() || getLayoutMode() !== 'spa') return;
    const contents = document.querySelectorAll(SEL.POPOVER_CONTENTS);
    if (!contents.length) return;
    const vw = window.innerWidth;
    contents.forEach((content) => {
      if (content.getAttribute('data-nm-like-thanks') === 'true') {
        if (content.dataset.nmDx) {
          content.style.removeProperty('translate');
          delete content.dataset.nmDx;
        }
        return;
      }

      if (content.hasAttribute('hidden') || content.getAttribute('data-state') === 'closed') {
        if (content.dataset.nmDx) {
          content.style.removeProperty('translate');
          delete content.dataset.nmDx;
        }
        return;
      }
      const rect = content.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const prevDx = parseFloat(content.dataset.nmDx || '0') || 0;
      const baseLeft = rect.left - prevDx;
      const baseRight = rect.right - prevDx;

      let newDx = 0;
      if (baseRight > vw - 8) {
        newDx = (vw - 8) - baseRight;
      }
      if (baseLeft + newDx < 8) {
        newDx = 8 - baseLeft;
      }
      newDx = Math.round(newDx);

      if (Math.abs(newDx - prevDx) >= 1) {
        content.dataset.nmDx = String(newDx);
        if (newDx === 0) {
          content.style.removeProperty('translate');
        } else {
          content.style.setProperty('translate', `${newDx}px 0px`, 'important');
        }
      }
    });
  }

  function runSpaDomSync() {
    if (!isMobileActive() || getLayoutMode() !== 'spa') return;
    const page = getPageType();
    if (page === 'watch') {
      syncCommentListState();
      setupContentTreeToggle();
      fixFloatingPanels();
      setupLikeThanksPopovers();
      suppressLikeToasts();
    } else if (page === 'shorts') {
      setupLikeThanksPopovers();
      suppressLikeToasts();
    }
    clampPopovers();
  }

  const PORTAL_OR_FLOATING_SEL =
    '[data-scope="popover"], [data-scope="hover-card"], [data-scope="dialog"], [data-scope="toast"], [data-nvpc-scope="watch-floating-panel"], [data-nvpc-part="floating"], [data-nm-floating-wrapper="true"]';
  const POPOVER_CHECK_SEL = '[data-scope="hover-card"], [data-scope="popover"]';
  const LIST_SPA_PAGES = new Set(['search', 'ranking', 'recommendations', 'newarrival']);

  function hasPopoverInAddedNodes(mutation) {
    if (!mutation.addedNodes || !mutation.addedNodes.length) return false;
    for (let i = 0; i < mutation.addedNodes.length; i++) {
      const node = mutation.addedNodes[i];
      if (!node || node.nodeType !== 1) continue;
      if (node.matches(POPOVER_CHECK_SEL) || node.querySelector(POPOVER_CHECK_SEL)) {
        return true;
      }
    }
    return false;
  }

  function isStyleRelevantTarget(targetEl) {
    if (
      targetEl.matches(
        '[data-part="positioner"], [data-part="content"], [data-nvpc-scope="watch-floating-panel"], [data-nm-floating-wrapper="true"], [data-nvpc-part="floating"], [aria-hidden]'
      )
    ) {
      return true;
    }
    return Boolean(targetEl.querySelector('[data-nvpc-scope="watch-floating-panel"][data-nvpc-part="content"]'));
  }

  let observerMode = 'disconnected'; // 'disconnected' | 'legacy-head' | 'spa-doc' | 'spa-body'
  let lastUrl = location.href;
  let rafScheduled = false;

  function shouldIgnoreMutations(mutations) {
    if (observerMode === 'legacy-head') {
      return !document.head;
    }
    if (observerMode === 'spa-doc') {
      return !document.body;
    }
    if (!isMobileActive() || getLayoutMode() !== 'spa') {
      return true;
    }
    if (location.href !== lastUrl) {
      return false;
    }

    const page = getPageType();
    const isListSpa = LIST_SPA_PAGES.has(page);
    const hasActivePopovers = isListSpa
      ? Boolean(document.querySelector('[data-scope="hover-card"][data-part="content"], [data-scope="popover"][data-part="content"], [data-nm-dx]'))
      : false;

    for (let i = 0; i < mutations.length; i++) {
      const m = mutations[i];
      const targetEl = getEventElement(m.target);
      if (!targetEl) continue;
      if (targetEl.tagName === 'HEAD' || targetEl.closest('head')) continue;

      // プレイヤー内部（ステージ・コメント描画・プログレスバー等）の頻繁な変異は除外。
      // 設定パネル([data-nvpc-scope="watch-floating-panel"])は fullscreen-target 外にマウントされるため除外の影響を受けない。
      if (targetEl.closest('[data-styling-name="fullscreen-target"]') && !targetEl.closest(PORTAL_OR_FLOATING_SEL)) {
        continue;
      }

      // コメントリスト展開時の仮想スクロール行追加・スタイル更新は除外（親の開閉属性 div[aria-hidden] 自体は通す）
      const commentBody = targetEl.closest('div[class*="grid-area_[sidebar]"] section > div[aria-hidden]');
      if (commentBody && targetEl !== commentBody && !targetEl.closest(PORTAL_OR_FLOATING_SEL)) {
        continue;
      }

      if (m.type === 'attributes' && m.attributeName === 'style' && !isStyleRelevantTarget(targetEl)) {
        continue;
      }

      // 一覧系SPAページでは、URL変化もポップオーバー開閉も無い通常スクロール／カード追加でrAFを起こさない
      if (isListSpa && !hasActivePopovers) {
        const hasPopoverTarget = Boolean(targetEl.closest(POPOVER_CHECK_SEL)) || hasPopoverInAddedNodes(m);
        if (!hasPopoverTarget) continue;
      }

      return false;
    }
    return true;
  }

  const observer = new MutationObserver((mutations) => {
    if (shouldIgnoreMutations(mutations)) return;
    if (rafScheduled) return;
    rafScheduled = true;
    requestAnimationFrame(() => {
      rafScheduled = false;
      const modeBeforeSync = observerMode;
      if (modeBeforeSync === 'legacy-head' || modeBeforeSync === 'spa-doc' || location.href !== lastUrl) {
        syncPageType();
      }
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        savedCommonHeaderScroll = null;
        activeCommonHeaderTrigger = null;
        document.querySelectorAll('[data-nm-dismissed="true"]').forEach((el) => {
          el.removeAttribute('data-nm-dismissed');
        });
        syncFullscreenState();
      }
      setupBodyScrollClassObserver();
      runSpaDomSync();
    });
  });

  function syncMainObserver() {
    const layout = getLayoutMode();
    const rawPage = detectPageType(location.pathname);
    const rawLayout = detectLayoutMode(rawPage);
    let desiredMode = 'disconnected';
    let targetNode = null;
    let options = null;

    if (rawLayout === 'legacy' && !document.querySelector('meta[name="viewport"]') && document.documentElement) {
      // document-start 直後は head が未生成のため、head 出現までだけ監視して viewport メタを補完する
      desiredMode = 'legacy-head';
      targetNode = document.documentElement;
      options = { childList: true, subtree: false };
    } else if (isMobileActive() && layout === 'spa') {
      if (document.body) {
        desiredMode = 'spa-body';
        targetNode = document.body;
        options = {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['style', 'data-state', 'hidden', 'aria-hidden']
        };
      } else if (document.documentElement) {
        desiredMode = 'spa-doc';
        targetNode = document.documentElement;
        options = { childList: true, subtree: false };
      }
    }

    if (desiredMode === observerMode) return;
    observer.disconnect();
    observerMode = desiredMode;
    if (targetNode && options) {
      observer.observe(targetNode, options);
    }
  }

  // 主要セレクタが見つからない場合にコンソールへ1回だけ警告を出す自己診断
  const warnedDiagnosticKeys = new Set();
  let diagnosticTimer = null;
  let diagnosticLoadPending = false;
  let lastDiagnosticUrl = '';

  function reportMissingSelector(page, key, selectors) {
    const id = `${page}:${key}`;
    if (warnedDiagnosticKeys.has(id)) return;
    warnedDiagnosticKeys.add(id);
    const desc = toSelectorList(selectors).join(' | ');
    console.warn(
      `[NicoPocket] 自己診断: ${page} ページで主要要素「${key}」が見つかりません (${desc})。ニコニコ動画側のDOM変更の可能性があります。`
    );
  }

  function runSelectorDiagnostics() {
    if (!isMobileActive()) return;
    const page = getPageType();
    if (page === 'other') return;

    if (page === 'watch') {
      if (!queryFirst(SEL.SPA_HEADER_ANY)) reportMissingSelector(page, 'ヘッダー', SEL.SPA_HEADER_ANY);
      if (!queryFirst(SEL.SPA_CONTENT)) reportMissingSelector(page, 'コンテンツ領域', SEL.SPA_CONTENT);
      const hasPlayer = Boolean(queryFirst(SEL.FULLSCREEN_TARGET) || queryFirst(SEL.PLAYER_VIDEO));
      if (!hasPlayer) {
        reportMissingSelector(page, 'プレイヤー', SEL.FULLSCREEN_TARGET);
      } else {
        if (!queryFirst(SEL.FLOATING_BAR)) reportMissingSelector(page, 'プレイヤー操作バー', SEL.FLOATING_BAR);
        if (!queryFirst(SEL.COMMENT_LIST_TRIGGERS)) {
          reportMissingSelector(page, 'コメントリスト', SEL.COMMENT_LIST_TRIGGERS);
        }
      }
      return;
    }

    if (getLayoutMode() === 'spa') {
      if (!queryFirst(SEL.SPA_HEADER_ANY)) reportMissingSelector(page, 'ヘッダー', SEL.SPA_HEADER_ANY);
      if (!queryFirst(SEL.SPA_CONTENT)) reportMissingSelector(page, 'メイン領域', SEL.SPA_CONTENT);
      return;
    }

    if (!queryFirst(SEL.COMMON_HEADER)) {
      reportMissingSelector(page, '共通ヘッダー', SEL.COMMON_HEADER);
    }
    if (page === 'top' && !queryFirst(SEL.LEGACY_TOP)) {
      reportMissingSelector(page, 'トップ本体', SEL.LEGACY_TOP);
    } else if (page === 'video_top' && !queryFirst(SEL.LEGACY_VIDEO_TOP)) {
      reportMissingSelector(page, '動画トップ本体', SEL.LEGACY_VIDEO_TOP);
    } else if (page === 'user' && !queryFirst(SEL.LEGACY_USER)) {
      reportMissingSelector(page, 'ユーザーページ本体', SEL.LEGACY_USER);
    }
  }

  function scheduleSelectorDiagnostics(forceReschedule = false) {
    if (!isMobileActive()) {
      clearTimeout(diagnosticTimer);
      diagnosticTimer = null;
      return;
    }
    const curUrl = location.href;
    if (!forceReschedule && curUrl === lastDiagnosticUrl && (diagnosticTimer !== null || diagnosticLoadPending)) {
      return;
    }
    lastDiagnosticUrl = curUrl;
    clearTimeout(diagnosticTimer);
    if (document.readyState !== 'complete') {
      if (!diagnosticLoadPending) {
        diagnosticLoadPending = true;
        window.addEventListener(
          'load',
          () => {
            diagnosticLoadPending = false;
            scheduleSelectorDiagnostics(true);
          },
          { once: true }
        );
      }
      return;
    }
    diagnosticTimer = setTimeout(() => {
      diagnosticTimer = null;
      runSelectorDiagnostics();
    }, 3000);
  }

  let lastWatchGesturePath = location.pathname;
  let resetWatchGestureHook = null;

  syncMainObserverHook = () => {
    syncMainObserver();
    scheduleSelectorDiagnostics();
    if (resetWatchGestureHook && (getPageType() !== 'watch' || location.pathname !== lastWatchGesturePath)) {
      lastWatchGesturePath = location.pathname;
      resetWatchGestureHook();
    } else {
      lastWatchGesturePath = location.pathname;
    }
  };
  syncMainObserver();
  scheduleSelectorDiagnostics(true);
  document.addEventListener('DOMContentLoaded', () => {
    setupBodyScrollClassObserver();
    syncMainObserver();
    runSpaDomSync();
  });

  function rewriteSpAnchorHref(el) {
    if (!el || typeof el.closest !== 'function') return;
    const anchor = el.closest('a[href]');
    if (!anchor) return;
    const rawHref = anchor.getAttribute('href');
    if (!rawHref || !/sp\.nicovideo\.jp/i.test(rawHref)) return;
    const cookieReady = ensureUsePcCookie();
    const pcUrl = buildPcUrlFromSp(anchor.href || rawHref, {
      forceRedirectedParam: !cookieReady,
      stripRedirectedParam: cookieReady
    });
    if (pcUrl && pcUrl !== rawHref) {
      anchor.setAttribute('href', pcUrl);
    }
  }

  ['pointerdown', 'click', 'contextmenu'].forEach((eventType) => {
    document.addEventListener(
      eventType,
      (e) => {
        const el = getEventElement(e.target);
        if (el) rewriteSpAnchorHref(el);
      },
      true
    );
  });

  document.addEventListener('click', (e) => {
    if (!isMobileActive()) return;
    const el = getEventElement(e.target);
    if (!el) return;

    if (closestFirst(el, SEL.COMMENT_LIST_TRIGGERS)) {
      setTimeout(syncCommentListState, 60);
      setTimeout(() => window.dispatchEvent(new Event('resize')), 100);
      setTimeout(() => window.dispatchEvent(new Event('resize')), 280);
      setTimeout(() => window.dispatchEvent(new Event('resize')), 500);
    }

    const likeBtn = closestFirst(el, SEL.LIKE_BUTTONS);
    if (likeBtn) {
      const params = likeBtn.getAttribute('data-element-params') || '';
      const isCurrentlyLiked = /"current"\s*:\s*true/.test(params);
      if (isCurrentlyLiked) {
        dismissAllLikeThanks();
        setTimeout(dismissAllLikeThanks, 40);
        setTimeout(suppressLikeToasts, 40);
        setTimeout(suppressLikeToasts, 160);
      } else {
        document.querySelectorAll('[data-nm-dismissed="true"]').forEach((el) => {
          el.removeAttribute('data-nm-dismissed');
        });
        setTimeout(setupLikeThanksPopovers, 50);
        setTimeout(setupLikeThanksPopovers, 200);
        setTimeout(suppressLikeToasts, 80);
      }
    }
  }, true);

  /* =========================================
     16. 動画タップ・長押し・シークバー操作の制御
     ・中央40% タップ             → 再生／一時停止（そのまま）
     ・左30% / 右30% 1回タップ     → 再生を止めずにシークバー表示オン／オフ
     ・右30% 連続2回タップ         → +10秒スキップ（3回:+20秒、4回:+30秒…）
     ・左30% 連続2回タップ         → -10秒戻す（3回:-20秒、4回:-30秒…）
     ・再生中に長押し              → 公式速度操作経由で一時倍速（プレミアム最大2.0x / 一般最大1.25x）、離すと元の速度に復帰
     ・シークバー タップ／ドラッグ  → 拡張判定領域でタッチを公式マウスハンドラへ橋渡しして即時ジャンプ＆スクラブ
     ========================================= */
  const HIDE_DELAY_MS = 3500;
  const SIDE_ZONE_RATIO = 0.3;
  const DOUBLE_TAP_WINDOW_MS = 260;
  const SEEK_CHAIN_WINDOW_MS = 650;
  const SEEK_STEP_SEC = 10;
  const SEEK_DRAG_MARGIN_PX = 3;
  const GHOST_SEEK_MOUSE_SUPPRESS_MS = 500;
  const LONG_PRESS_DELAY_MS = 380;
  const LONG_PRESS_MOVE_TOLERANCE_PX = 12;
  const LONG_PRESS_TARGET_RATE = 2;
  const LONG_PRESS_MAX_STEPS = 8;
  const LONG_PRESS_CLICK_SUPPRESS_MS = 450;

  let hideTimer = null;
  let singleTapTimer = null;
  let pendingSide = null;
  let seekChainSide = null;
  let seekChainTotal = 0;
  let seekChainTimer = null;
  let isProgrammaticSeekClick = false;

  let seekScrubState = null;
  let isProgrammaticSeekEvent = false;
  let suppressGhostSeekMouseUntil = 0;

  let longPressTimer = null;
  let longPressActive = false;
  let longPressPointerId = null;
  let longPressTouchId = null;
  let longPressStartX = 0;
  let longPressStartY = 0;
  let longPressPlayerArea = null;
  let longPressBaseRate = 1;
  let longPressStepsApplied = 0;
  let suppressPostLongPressClickUntil = 0;
  let isSyntheticContextCancel = false;

  function getFloatingBar() {
    return queryFirst(SEL.FLOATING_BAR);
  }

  function getVideo() {
    return queryFirst(SEL.PLAYER_VIDEO);
  }

  function hideControls() {
    const bar = getFloatingBar();
    if (bar) bar.removeAttribute('data-nm-visible');
    clearTimeout(hideTimer);
    hideTimer = null;
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      const video = getVideo();
      if (video && video.paused) return;
      hideControls();
    }, HIDE_DELAY_MS);
  }

  function showControls() {
    const bar = getFloatingBar();
    if (bar) bar.setAttribute('data-nm-visible', 'true');
    scheduleHide();
  }

  function toggleControls() {
    const bar = getFloatingBar();
    if (!bar) return;
    const isVisible = bar.getAttribute('data-nm-visible') === 'true';
    if (isVisible) {
      hideControls();
    } else {
      showControls();
    }
  }

  function ensureSeekFeedback(playerArea, side) {
    const cls = side === 'right' ? 'nm-seek-right' : 'nm-seek-left';
    let el = playerArea.querySelector(`.nm-seek-feedback.${cls}`);
    if (!el) {
      el = document.createElement('div');
      el.className = `nm-seek-feedback ${cls}`;
      const badge = document.createElement('div');
      badge.className = 'nm-seek-feedback-badge';
      el.appendChild(badge);
      playerArea.appendChild(el);
    }
    return el;
  }

  function hideAllSeekFeedback() {
    document.querySelectorAll('.nm-seek-feedback[data-nm-seek-active="true"]').forEach((el) => {
      el.removeAttribute('data-nm-seek-active');
    });
  }

  function resetSeekChain() {
    clearTimeout(seekChainTimer);
    seekChainTimer = null;
    seekChainSide = null;
    seekChainTotal = 0;
    hideAllSeekFeedback();
  }

  function cancelPendingSingleTap() {
    clearTimeout(singleTapTimer);
    singleTapTimer = null;
    pendingSide = null;
  }

  function resolveSeekInteractive(el, bar) {
    if (!el || !bar || bar.getAttribute('data-nm-visible') !== 'true') return null;
    if (el.closest('button, a[href], input, select, textarea, [role="button"]')) return null;
    const direct = closestFirst(el, SEL.SEEK_INTERACTIVE);
    if (direct && bar.contains(direct)) return direct;
    const track = closestFirst(el, SEL.SEEK_TRACK_CONTAINER);
    if (track && bar.contains(track)) {
      return queryFirst(SEL.SEEK_INTERACTIVE, bar);
    }
    return null;
  }

  function dispatchSeekMouseEvent(target, type, clientX, clientY, buttons) {
    if (!target || typeof target.dispatchEvent !== 'function') return;
    const init = {
      bubbles: true,
      cancelable: true,
      button: 0,
      buttons,
      clientX,
      clientY
    };
    const realView = document.defaultView || (typeof unsafeWindow !== 'undefined' ? unsafeWindow : null);
    let ev;
    try {
      ev = new MouseEvent(type, realView ? { ...init, view: realView } : init);
    } catch {
      ev = new MouseEvent(type, init);
    }
    isProgrammaticSeekEvent = true;
    try {
      target.dispatchEvent(ev);
    } finally {
      isProgrammaticSeekEvent = false;
    }
  }

  function finishSeekScrub(commitClickIfNotDragged, finalClientX) {
    if (!seekScrubState) return;
    const state = seekScrubState;
    seekScrubState = null;

    state.bar.removeAttribute('data-nm-scrubbing');
    try {
      if (typeof state.seekEl.releasePointerCapture === 'function') {
        state.seekEl.releasePointerCapture(state.pointerId);
      }
    } catch {
      // ignore
    }
    scheduleHide();

    const x = Number.isFinite(finalClientX) ? finalClientX : state.lastX;
    // 公式シークバー(iP)が document に張った mousemove/mouseup リスナーを確実に終了・解放させる
    dispatchSeekMouseEvent(document, 'mouseup', x, state.midY, 0);
    if (commitClickIfNotDragged && !state.dragged) {
      dispatchSeekMouseEvent(state.seekEl, 'click', x, state.midY, 0);
    }
    suppressGhostSeekMouseUntil = Date.now() + GHOST_SEEK_MOUSE_SUPPRESS_MS;
  }

  function formatSpeedLabel(rate) {
    return Number.isInteger(rate) ? rate.toFixed(1) : String(Math.round(rate * 100) / 100);
  }

  function ensureSpeedFeedback(playerArea) {
    let el = playerArea.querySelector('.nm-speed-feedback');
    if (!el) {
      el = document.createElement('div');
      el.className = 'nm-speed-feedback';
      playerArea.appendChild(el);
    }
    return el;
  }

  function showSpeedFeedback(playerArea, rate) {
    if (!playerArea || !playerArea.isConnected) return;
    const el = ensureSpeedFeedback(playerArea);
    el.textContent = `▶▶ ${formatSpeedLabel(rate)}x`;
    el.setAttribute('data-nm-speed-active', 'true');
  }

  function hideSpeedFeedback() {
    document.querySelectorAll('.nm-speed-feedback[data-nm-speed-active="true"]').forEach((el) => {
      el.removeAttribute('data-nm-speed-active');
    });
  }

  function dispatchOfficialRateStep(direction) {
    const target = queryFirst(SEL.PLAYER_PRESENTER) || queryFirst(SEL.PLAYER_TAP_AREA);
    if (!target) return;
    const isUp = direction > 0;
    const keyCode = isUp ? 190 : 188;
    target.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: isUp ? '>' : '<',
        code: isUp ? 'Period' : 'Comma',
        shiftKey: true,
        keyCode,
        which: keyCode,
        bubbles: true,
        cancelable: true
      })
    );
  }

  function cancelZagContextMenu(pointerId) {
    const ctxTrigger = queryFirst(SEL.PLAYER_CONTEXT_TRIGGER);
    if (!ctxTrigger) return;
    isSyntheticContextCancel = true;
    try {
      ctxTrigger.dispatchEvent(
        new PointerEvent('pointercancel', {
          bubbles: true,
          cancelable: true,
          pointerId: pointerId || 1,
          pointerType: 'touch'
        })
      );
    } finally {
      isSyntheticContextCancel = false;
    }
  }

  function resolveWatchPlayerSurface(el) {
    if (!el) return null;
    if (closestFirst(el, SEL.FLOATING_BAR) || el.closest(SEL.PLAYER_INTERACTIVE_IGNORE)) {
      return null;
    }
    const playerArea = closestFirst(el, SEL.PLAYER_TAP_AREA);
    if (playerArea) return playerArea;
    const ctxTrigger = closestFirst(el, SEL.PLAYER_CONTEXT_TRIGGER);
    if (ctxTrigger) {
      return closestFirst(ctxTrigger, SEL.PLAYER_TAP_AREA) || ctxTrigger;
    }
    return null;
  }

  function findTouchById(touchList, touchId) {
    if (!touchList || touchId === null) return null;
    for (let i = 0; i < touchList.length; i++) {
      if (touchList[i].identifier === touchId) return touchList[i];
    }
    return null;
  }

  function startLongPressWatch(playerArea, clientX, clientY, pointerId, touchId) {
    const video = getVideo();
    if (!video || video.paused || video.ended) return false;

    longPressPointerId = pointerId;
    longPressTouchId = touchId;
    longPressStartX = clientX;
    longPressStartY = clientY;
    longPressPlayerArea = playerArea;
    clearTimeout(longPressTimer);
    longPressTimer = setTimeout(activateLongPressSpeed, LONG_PRESS_DELAY_MS);
    return true;
  }

  function activateLongPressSpeed() {
    longPressTimer = null;
    if (!isMobileActive() || getPageType() !== 'watch') {
      endLongPressSpeed(false);
      return;
    }
    if (!longPressPlayerArea || !longPressPlayerArea.isConnected) {
      endLongPressSpeed(false);
      return;
    }
    const video = getVideo();
    if (!video || video.paused || video.ended) {
      endLongPressSpeed(false);
      return;
    }

    longPressActive = true;
    longPressBaseRate = Number.isFinite(video.playbackRate) ? video.playbackRate : 1;
    longPressStepsApplied = 0;

    cancelPendingSingleTap();
    resetSeekChain();
    cancelZagContextMenu(longPressPointerId);

    for (let i = 0; i < LONG_PRESS_MAX_STEPS && video.playbackRate < LONG_PRESS_TARGET_RATE - 0.001; i++) {
      const prev = video.playbackRate;
      dispatchOfficialRateStep(1);
      const next = video.playbackRate;
      if (next <= prev + 0.001) break;
      longPressStepsApplied++;
    }

    showSpeedFeedback(longPressPlayerArea, video.playbackRate);
  }

  function endLongPressSpeed(suppressClick) {
    clearTimeout(longPressTimer);
    longPressTimer = null;

    if (longPressActive) {
      if (longPressStepsApplied > 0) {
        const video = getVideo();
        for (
          let i = 0;
          i < LONG_PRESS_MAX_STEPS && video && video.playbackRate > longPressBaseRate + 0.001;
          i++
        ) {
          const prev = video.playbackRate;
          dispatchOfficialRateStep(-1);
          if (video.playbackRate >= prev - 0.001) break;
        }
      }
      hideSpeedFeedback();
      if (suppressClick) {
        suppressPostLongPressClickUntil = Date.now() + LONG_PRESS_CLICK_SUPPRESS_MS;
      }
    }

    longPressActive = false;
    longPressPointerId = null;
    longPressTouchId = null;
    longPressStartX = 0;
    longPressStartY = 0;
    longPressPlayerArea = null;
    longPressBaseRate = 1;
    longPressStepsApplied = 0;
  }

  function resetAllWatchGestures() {
    cancelPendingSingleTap();
    resetSeekChain();
    endLongPressSpeed(false);
    finishSeekScrub(false);
    suppressPostLongPressClickUntil = 0;
    suppressGhostSeekMouseUntil = 0;
  }

  resetWatchGestureHook = resetAllWatchGestures;

  function seekByDelta(deltaSec) {
    // 公式の「10 秒送る／10 秒戻る」ボタン経由でシークを実行し、
    // シークバー・時間表示・コメント描画エンジンを完全に同期させる
    const isForward = deltaSec > 0;
    const btn = queryFirst(isForward ? SEL.SEEK_FORWARD_BTNS : SEL.SEEK_BACKWARD_BTNS);

    if (btn && !btn.disabled) {
      const m = (btn.getAttribute('aria-label') || '').match(/(\d+)\s*秒/);
      const btnStep = m ? parseInt(m[1], 10) : SEEK_STEP_SEC;
      const clickCount =
        btnStep > 0 && btnStep < SEEK_STEP_SEC ? Math.max(1, Math.round(SEEK_STEP_SEC / btnStep)) : 1;

      isProgrammaticSeekClick = true;
      try {
        for (let i = 0; i < clickCount; i++) {
          btn.click();
        }
      } finally {
        isProgrammaticSeekClick = false;
      }
      return btnStep * clickCount;
    }

    // 万が一ボタンが未描画の場合のフォールバック
    const video = getVideo();
    if (video) {
      const cur = Number.isFinite(video.currentTime) ? video.currentTime : 0;
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
      video.currentTime = Math.max(0, Math.min(dur, cur + deltaSec));
      video.dispatchEvent(new Event('seeking'));
      video.dispatchEvent(new Event('timeupdate'));
      video.dispatchEvent(new Event('seeked'));
      return Math.abs(deltaSec);
    }
    return 0;
  }

  function triggerStepSeek(playerArea, side) {
    const delta = side === 'right' ? SEEK_STEP_SEC : -SEEK_STEP_SEC;
    const movedSec = seekByDelta(delta);
    if (!movedSec) return;

    if (seekChainSide !== side) {
      hideAllSeekFeedback();
      seekChainSide = side;
      seekChainTotal = 0;
    }
    seekChainTotal += movedSec;

    const feedback = ensureSeekFeedback(playerArea, side);
    const badge = feedback.querySelector('.nm-seek-feedback-badge');
    if (badge) {
      badge.textContent = side === 'right' ? `+${seekChainTotal}秒 ▶▶` : `◀◀ -${seekChainTotal}秒`;
    }
    feedback.setAttribute('data-nm-seek-active', 'true');

    // シークバー表示中の場合は自動非表示タイマーを延長
    const bar = getFloatingBar();
    if (bar && bar.getAttribute('data-nm-visible') === 'true') {
      scheduleHide();
    }

    clearTimeout(seekChainTimer);
    seekChainTimer = setTimeout(() => {
      resetSeekChain();
    }, SEEK_CHAIN_WINDOW_MS);
  }

  document.addEventListener(
    'touchstart',
    (e) => {
      if (!isMobileActive() || getPageType() !== 'watch') return;
      const el = getEventElement(e.target);
      if (!el) return;
      if (resolveSeekInteractive(el, getFloatingBar())) {
        // タッチ操作でのスクロールや遅延互換 click/mousedown を抑止し、ポインター橋渡し側だけで制御する
        e.preventDefault();
        return;
      }
      if (e.touches && e.touches.length > 1) {
        if (longPressTimer !== null || longPressActive) {
          endLongPressSpeed(longPressActive);
        }
        return;
      }
      const playerArea = resolveWatchPlayerSurface(el);
      if (!playerArea) return;
      const touch = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]);
      if (!touch) return;
      if (longPressTimer !== null || longPressActive) {
        if (longPressTouchId === null) {
          longPressTouchId = touch.identifier;
        }
        return;
      }
      if (longPressPointerId === null) {
        startLongPressWatch(playerArea, touch.clientX, touch.clientY, null, touch.identifier);
      }
    },
    { capture: true, passive: false }
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      if (longPressTouchId === null) return;
      const touch =
        findTouchById(e.touches, longPressTouchId) || findTouchById(e.changedTouches, longPressTouchId);
      if (!touch) return;
      if (longPressActive) {
        if (e.cancelable) e.preventDefault();
      } else if (
        longPressTimer !== null &&
        Math.hypot(touch.clientX - longPressStartX, touch.clientY - longPressStartY) > LONG_PRESS_MOVE_TOLERANCE_PX
      ) {
        endLongPressSpeed(false);
      }
    },
    { capture: true, passive: false }
  );

  document.addEventListener(
    'touchend',
    (e) => {
      if (longPressTouchId === null) return;
      const matched =
        (e.touches && e.touches.length === 0) || Boolean(findTouchById(e.changedTouches, longPressTouchId));
      if (!matched) return;
      if (longPressActive) {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        endLongPressSpeed(true);
      } else {
        endLongPressSpeed(false);
      }
    },
    { capture: true, passive: false }
  );

  document.addEventListener(
    'touchcancel',
    (e) => {
      if (longPressTouchId === null) return;
      const matched =
        (e.touches && e.touches.length === 0) || Boolean(findTouchById(e.changedTouches, longPressTouchId));
      if (matched) {
        endLongPressSpeed(longPressActive);
      }
    },
    { capture: true, passive: true }
  );

  document.addEventListener('pointerdown', (e) => {
    if (isProgrammaticSeekClick || isProgrammaticSeekEvent || !isMobileActive()) return;
    const el = getEventElement(e.target);
    if (!el) return;

    const bar = getFloatingBar();
    if (bar && closestFirst(el, SEL.FLOATING_BAR)) {
      if (
        getPageType() === 'watch' &&
        e.pointerType !== 'mouse' &&
        e.isPrimary !== false &&
        (typeof e.button !== 'number' || e.button === 0)
      ) {
        const seekEl = resolveSeekInteractive(el, bar);
        if (seekEl) {
          cancelPendingSingleTap();
          resetSeekChain();
          endLongPressSpeed(false);
          if (seekScrubState) finishSeekScrub(false);

          e.preventDefault();
          e.stopPropagation();

          bar.setAttribute('data-nm-visible', 'true');
          bar.setAttribute('data-nm-scrubbing', 'true');
          clearTimeout(hideTimer);
          hideTimer = null;

          const rect = seekEl.getBoundingClientRect();
          const midY = rect.top + rect.height / 2;
          seekScrubState = {
            pointerId: e.pointerId,
            seekEl,
            bar,
            startX: e.clientX,
            lastX: e.clientX,
            midY,
            dragged: false
          };
          try {
            if (typeof seekEl.setPointerCapture === 'function') {
              seekEl.setPointerCapture(e.pointerId);
            }
          } catch {
            // ignore
          }
          dispatchSeekMouseEvent(seekEl, 'mousedown', e.clientX, midY, 1);
          return;
        }
      }
      showControls();
      return;
    }

    if (getPageType() !== 'watch') return;

    const playerArea = resolveWatchPlayerSurface(el);
    if (playerArea && e.pointerType !== 'mouse') {
      // Zag.js の context-trigger へタッチ pointerdown を渡さず、700ms 長押しメニューの起動を防ぐ
      e.stopPropagation();
    }

    if (
      longPressTouchId !== null &&
      longPressPointerId === null &&
      !longPressActive &&
      e.pointerType === 'touch' &&
      e.isPrimary !== false
    ) {
      longPressPointerId = e.pointerId;
      return;
    }

    // マルチタッチ時は長押し倍速タイマーを解除する
    if ((longPressTimer !== null || longPressActive) && longPressPointerId !== null && e.pointerId !== longPressPointerId) {
      endLongPressSpeed(longPressActive);
      return;
    }

    if (longPressActive || !playerArea) return;
    if (e.isPrimary === false) return;
    if (typeof e.button === 'number' && e.button !== 0) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;

    startLongPressWatch(playerArea, e.clientX, e.clientY, e.pointerId, null);
  }, true);

  document.addEventListener('pointermove', (e) => {
    if (seekScrubState && e.pointerId === seekScrubState.pointerId) {
      e.preventDefault();
      e.stopPropagation();
      seekScrubState.lastX = e.clientX;
      if (Math.abs(e.clientX - seekScrubState.startX) > SEEK_DRAG_MARGIN_PX) {
        seekScrubState.dragged = true;
      }
      dispatchSeekMouseEvent(document, 'mousemove', e.clientX, seekScrubState.midY, 1);
      return;
    }

    if (longPressTimer !== null && !longPressActive && e.pointerId === longPressPointerId) {
      if (Math.hypot(e.clientX - longPressStartX, e.clientY - longPressStartY) > LONG_PRESS_MOVE_TOLERANCE_PX) {
        endLongPressSpeed(false);
      }
    }
  }, true);

  document.addEventListener('pointerup', (e) => {
    if (seekScrubState && e.pointerId === seekScrubState.pointerId) {
      e.preventDefault();
      e.stopPropagation();
      finishSeekScrub(true, e.clientX);
      return;
    }

    if (longPressPointerId !== null && e.pointerId === longPressPointerId) {
      if (longPressActive) {
        e.preventDefault();
        e.stopPropagation();
        endLongPressSpeed(true);
      } else {
        endLongPressSpeed(false);
      }
    }
  }, true);

  document.addEventListener('pointercancel', (e) => {
    if (isSyntheticContextCancel) return;
    if (seekScrubState && e.pointerId === seekScrubState.pointerId) {
      finishSeekScrub(false, seekScrubState.lastX);
      return;
    }
    if (longPressPointerId !== null && e.pointerId === longPressPointerId) {
      if (longPressTouchId !== null) {
        // 長押し等でブラウザが pointercancel を先に出しても、指が画面に触れている間は touchend / touchcancel 側で終端する
        longPressPointerId = null;
        return;
      }
      endLongPressSpeed(longPressActive);
    }
  }, true);

  window.addEventListener(
    'contextmenu',
    (e) => {
      if (!isMobileActive() || getPageType() !== 'watch') return;
      const el = getEventElement(e.target);
      const onPlayerSurface = el ? Boolean(resolveWatchPlayerSurface(el)) : false;
      const duringActiveGesture =
        Boolean(seekScrubState) ||
        longPressActive ||
        longPressTimer !== null ||
        Date.now() < suppressPostLongPressClickUntil;
      if (
        onPlayerSurface ||
        (duringActiveGesture && (!el || (!closestFirst(el, SEL.FLOATING_BAR) && !el.closest(SEL.PLAYER_INTERACTIVE_IGNORE))))
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );

  ['selectstart', 'dragstart'].forEach((eventType) => {
    document.addEventListener(
      eventType,
      (e) => {
        if (!isMobileActive() || getPageType() !== 'watch') return;
        const el = getEventElement(e.target);
        if (el && (seekScrubState || resolveWatchPlayerSurface(el))) {
          e.preventDefault();
        }
      },
      true
    );
  });

  window.addEventListener(
    'scroll',
    (e) => {
      if (longPressTimer === null || longPressActive) return;
      const t = e.target;
      const affectsPlayer =
        t === window ||
        t === document ||
        t === document.documentElement ||
        t === document.body ||
        (longPressPlayerArea && t && typeof t.contains === 'function' && t.contains(longPressPlayerArea));
      if (affectsPlayer) {
        endLongPressSpeed(false);
      }
    },
    { capture: true, passive: true }
  );

  document.addEventListener('mousedown', (e) => {
    if (isProgrammaticSeekEvent || Date.now() >= suppressGhostSeekMouseUntil) return;
    if (!isMobileActive() || getPageType() !== 'watch') return;
    const el = getEventElement(e.target);
    if (el && resolveSeekInteractive(el, getFloatingBar())) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  // 左右エリアでのダブルクリックによるPC版全画面化などの誤動作を防止
  document.addEventListener('dblclick', (e) => {
    if (isProgrammaticSeekClick || isProgrammaticSeekEvent || !isMobileActive()) return;
    if (getPageType() !== 'watch') return;
    if (typeof e.button === 'number' && e.button !== 0) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const el = getEventElement(e.target);
    if (!el) return;

    const playerArea = closestFirst(el, SEL.PLAYER_TAP_AREA);
    if (!playerArea) return;
    if (closestFirst(el, SEL.FLOATING_BAR) || el.closest(SEL.PLAYER_INTERACTIVE_IGNORE)) return;

    if (longPressActive || Date.now() < suppressPostLongPressClickUntil) {
      suppressPostLongPressClickUntil = 0;
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    const rect = playerArea.getBoundingClientRect();
    const relX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
    if (relX < SIDE_ZONE_RATIO || relX > (1 - SIDE_ZONE_RATIO)) {
      // documentキャプチャ段階のstopPropagation()のみで#rootのReact全画面ハンドラを遮断でき、
      // stopImmediatePropagation()を避けることで同じdocument上の他拡張リスナーを阻害しない。
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  function rewriteSpAnchorHref(el) {
    if (!el || typeof el.closest !== 'function') return;
    const anchor = el.closest('a[href]');
    if (!anchor) return;
    const rawHref = anchor.getAttribute('href');
    if (!rawHref || !/sp\.nicovideo\.jp/i.test(rawHref)) return;
    const cookieReady = ensureUsePcCookie();
    const pcUrl = buildPcUrlFromSp(anchor.href || rawHref, {
      forceRedirectedParam: !cookieReady,
      stripRedirectedParam: cookieReady
    });
    if (pcUrl && pcUrl !== rawHref) {
      anchor.setAttribute('href', pcUrl);
    }
  }

  ['pointerdown', 'click', 'contextmenu'].forEach((eventType) => {
    document.addEventListener(
      eventType,
      (e) => {
        const el = getEventElement(e.target);
        if (el) rewriteSpAnchorHref(el);
      },
      true
    );
  });

  document.addEventListener('click', (e) => {
    if (isProgrammaticSeekClick || isProgrammaticSeekEvent || !isMobileActive()) return;
    if (getPageType() !== 'watch') return;
    if (typeof e.button === 'number' && e.button !== 0) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const el = getEventElement(e.target);
    if (!el) return;

    if (Date.now() < suppressGhostSeekMouseUntil && resolveSeekInteractive(el, getFloatingBar())) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    const playerArea = closestFirst(el, SEL.PLAYER_TAP_AREA);
    if (!playerArea) return;

    if (closestFirst(el, SEL.FLOATING_BAR)) {
      cancelPendingSingleTap();
      resetSeekChain();
      scheduleHide();
      return;
    }

    if (longPressActive || Date.now() < suppressPostLongPressClickUntil) {
      suppressPostLongPressClickUntil = 0;
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    if (el.closest(SEL.PLAYER_INTERACTIVE_IGNORE)) {
      return;
    }

    const bar = getFloatingBar();
    if (!bar) return;

    const rect = playerArea.getBoundingClientRect();
    const relX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
    const side = relX < SIDE_ZONE_RATIO ? 'left' : relX > (1 - SIDE_ZONE_RATIO) ? 'right' : null;

    if (side) {
      // documentキャプチャ段階のstopPropagation()のみで#rootのReact再生/停止ハンドラへの到達を止め、
      // 同じdocumentに同居する他の拡張機能・スクリプトのリスナーを止めないようにする。
      e.preventDefault();
      e.stopPropagation();

      // すでに同じ側で連続シーク中（3回目以降）なら即座にさらに10秒スキップ／戻す
      if (seekChainSide === side) {
        cancelPendingSingleTap();
        triggerStepSeek(playerArea, side);
        return;
      }

      // 反対側のシークチェイン中にタップされたらチェインをリセット
      if (seekChainSide && seekChainSide !== side) {
        resetSeekChain();
      }

      // 同じ側で2回目のタップが規定時間内に来た場合 → 10秒スキップ／戻す発動
      if (pendingSide === side && singleTapTimer !== null) {
        cancelPendingSingleTap();
        triggerStepSeek(playerArea, side);
        return;
      }

      // 1回目のタップ：ダブルタップ待ちしてからシングルタップ（シークバー表示オン／オフ）を実行
      cancelPendingSingleTap();
      pendingSide = side;
      singleTapTimer = setTimeout(() => {
        singleTapTimer = null;
        pendingSide = null;
        toggleControls();
      }, DOUBLE_TAP_WINDOW_MS);
    } else {
      // 中央エリア：シングルタップ待ち・シークチェインを解除し、元の再生／一時停止をそのまま通す
      cancelPendingSingleTap();
      resetSeekChain();
      setTimeout(() => {
        const isVisible = bar.getAttribute('data-nm-visible') === 'true';
        if (!isVisible) return;
        const video = getVideo();
        if (video && video.paused) {
          clearTimeout(hideTimer);
        } else {
          scheduleHide();
        }
      }, 60);
    }
  }, true);

  // 画面回転やウィンドウリサイズで境界を跨いだ際、再読み込みなしで即座に有効/無効を切り替える
  function clearMobileInlineOverrides() {
    document.querySelectorAll('[data-nm-dx]').forEach((el) => {
      el.style.removeProperty('translate');
      delete el.dataset.nmDx;
    });
  }

  ['pause', 'ended'].forEach((eventType) => {
    document.addEventListener(
      eventType,
      (e) => {
        if (longPressActive && e.target === getVideo()) {
          endLongPressSpeed(false);
        }
      },
      true
    );
  });

  window.addEventListener('blur', () => {
    endLongPressSpeed(false);
    if (seekScrubState) finishSeekScrub(false);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      endLongPressSpeed(false);
      if (seekScrubState) finishSeekScrub(false);
    }
  });

  function handleViewportModeChange() {
    syncPageType();
    if (!isMobileActive()) {
      clearMobileInlineOverrides();
      resetAllWatchGestures();
      hideControls();
      clearTimeout(savedScrollExpireTimer);
      savedCommonHeaderScroll = null;
      activeCommonHeaderTrigger = null;
      pendingCommonHeaderClick = false;
      commonHeaderScrollGuardUntil = 0;
      return;
    }
    syncFullscreenState();
    runSpaDomSync();
    scheduleSelectorDiagnostics(true);
  }

  if (mobileMql) {
    if (typeof mobileMql.addEventListener === 'function') {
      mobileMql.addEventListener('change', handleViewportModeChange);
    } else if (typeof mobileMql.addListener === 'function') {
      mobileMql.addListener(handleViewportModeChange);
    }
  }

  let resizeRafScheduled = false;
  window.addEventListener('resize', () => {
    if (!isMobileActive() || resizeRafScheduled) return;
    resizeRafScheduled = true;
    requestAnimationFrame(() => {
      resizeRafScheduled = false;
      clampPopovers();
    });
  });
})();
