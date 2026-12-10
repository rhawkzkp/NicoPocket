// ==UserScript==
// @name         NicoPocket
// @namespace    https://github.com/rhawkzkp/NicoPocket
// @version      0.2.2
// @description  PC版ニコニコ動画の視聴・検索・ランキングページをスマホ向けに最適化
// @author       rhawkzkp
// @match        https://www.nicovideo.jp/*
// @updateURL    https://raw.githubusercontent.com/rhawkzkp/NicoPocket/main/NicoPocket.user.js
// @downloadURL  https://raw.githubusercontent.com/rhawkzkp/NicoPocket/main/NicoPocket.user.js
// @run-at       document-start
// @grant        GM_addStyle
// @grant        unsafeWindow
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  function detectPageType(pathname) {
    if (/^\/watch\//.test(pathname)) return 'watch';
    if (/^\/(search|tag|search_shorts|series_search|mylist_search|user_search)(\/|$)/.test(pathname)) {
      return 'search';
    }
    if (/^\/ranking(\/|$)/.test(pathname)) return 'ranking';
    return 'other';
  }

  function syncPageType() {
    const type = detectPageType(location.pathname);
    const docEl = document.documentElement;
    if (docEl.getAttribute('data-nm-page') !== type) {
      docEl.setAttribute('data-nm-page', type);
    }
    const isActive = type !== 'other';
    if (isActive && docEl.getAttribute('data-nm-active') !== 'true') {
      docEl.setAttribute('data-nm-active', 'true');
    } else if (!isActive && docEl.hasAttribute('data-nm-active')) {
      docEl.removeAttribute('data-nm-active');
    }
    return type;
  }

  // document-start 時点で即座にページ種別を付与
  syncPageType();

  GM_addStyle(`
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

    /* プロフィール／お知らせメニュー展開時：背景スクロール抑止＋上部バーを y:0 に固定し隙間・消失を防止 */
    html[data-nm-active="true"]:has(> body.CommonHeader-preventBodyScroll) {
      overflow: hidden !important;
      overscroll-behavior: none !important;
    }

    html[data-nm-active="true"] body.CommonHeader-preventBodyScroll {
      position: static !important;
      top: auto !important;
      left: auto !important;
      overflow: hidden !important;
      overscroll-behavior: none !important;
    }

    html[data-nm-active="true"] body.CommonHeader-preventBodyScroll #CommonHeader {
      position: fixed !important;
      top: 0 !important;
      left: 0 !important;
      right: 0 !important;
      margin-bottom: 0 !important;
      z-index: 2002 !important;
    }

    html[data-nm-active="true"] body.CommonHeader-preventBodyScroll #CommonHeader + header {
      position: fixed !important;
      top: 0 !important;
      left: 0 !important;
      right: 0 !important;
      z-index: 2001 !important;
    }

    /* 上部バー fixed 化に伴うメインコンテンツの 44px 押し上がり（背景ズレ）を防止 */
    html[data-nm-active="true"] body.CommonHeader-preventBodyScroll #CommonHeader + header + main {
      margin-top: 44px !important;
    }

    html[data-nm-active="true"] #root,
    html[data-nm-active="true"] #root > div {
      --page-scrollbar-width: 0px !important;
      --sizes-web-drawer-current-width: 0px !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      overflow-x: clip !important;
    }

    /* =========================================
       2. 共通：上部バーの完全1本化（ログイン／未ログイン両対応・通知ベル復帰）
       [≡] [ニコニコ動画] [検索] [通知] [プロフィール(右端揃え)]
       ========================================= */
    html[data-nm-active="true"] #CommonHeader {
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

    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot {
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
    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:empty,
    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a > img),
    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="header_top_priority"]) {
      display: none !important;
      pointer-events: none !important;
    }

    /* クリック展開メニュー等は正常に操作可能にする */
    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:not(:has(> div > a[href*="cmnhd_ref"])):not(:has(> div > a > img)):not(:has(> div > a[href*="header_top_priority"])):not(:empty) {
      pointer-events: auto !important;
      overflow: visible !important;
    }

    /* メイン行本体（cmnhd_ref付きロゴを持つ行のみ）を最上部(top: 0)に固定 */
    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) {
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
    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:first-child {
      display: none !important;
    }

    /* 右ブロック（通知ベル＋プロフィール） */
    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child {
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
    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > a {
      display: none !important;
    }

    /* 通知ベルを28px透明アイコンボタンとして配置（ライト/ダーク両対応） */
    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> svg):not(:has(> div > img)):not(:has(> div > svg)) {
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

    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> svg):not(:has(> div > img)):not(:has(> div > svg)) > svg {
      width: 20px !important;
      height: 20px !important;
      display: block !important;
      color: var(--colors-action-text-on-base, #252525) !important;
      fill: var(--colors-action-text-on-base, #252525) !important;
    }

    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> svg):not(:has(> div > img)):not(:has(> div > svg)) > svg path {
      fill: currentColor !important;
    }

    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> svg):not(:has(> div > img)):not(:has(> div > svg)) > span {
      top: 2px !important;
      right: 2px !important;
      width: 7px !important;
      height: 7px !important;
    }

    /* プロフィールアイコン外枠を28pxに詰めて右端へ寄せる */
    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> div > img),
    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> div > svg) {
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

    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> div > img) > div:first-child,
    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> div > svg) > div:first-child {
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

    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> div > img) > div:first-child > img,
    html[data-nm-active="true"] #CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child > div:has(> div > svg) > div:first-child > svg {
      width: 28px !important;
      height: 28px !important;
      min-width: 28px !important;
      min-height: 28px !important;
      object-fit: cover !important;
      display: block !important;
    }

    /* 2段目(header)を1本バーの本体にする */
    html[data-nm-active="true"] #CommonHeader + header {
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

    /* ログイン時（通知ベルあり）は右側余白を広げてアイコン重なりを防止 */
    html[data-nm-active="true"]:has(#CommonHeader .nico-CommonHeaderRoot > div > div:last-child > div > svg) #CommonHeader + header {
      padding-right: 72px !important;
    }

    html[data-nm-active="true"] #CommonHeader + header > button[aria-label="サイドメニューを開く"] {
      width: 28px !important;
      min-width: 28px !important;
      height: 28px !important;
      min-height: 28px !important;
      padding: 0 !important;
      margin: 0 !important;
      border: none !important;
      flex-shrink: 0 !important;
    }

    html[data-nm-active="true"] #CommonHeader + header > a[title="ニコニコ動画"] {
      margin-left: 0 !important;
      flex-shrink: 0 !important;
      display: flex !important;
      align-items: center !important;
    }

    html[data-nm-active="true"] #CommonHeader + header > a[title="ニコニコ動画"] svg {
      width: 72px !important;
      min-width: 72px !important;
      height: 14px !important;
    }

    html[data-nm-active="true"] #CommonHeader + header > div:nth-of-type(1) {
      margin-left: 2px !important;
      flex: 1 1 0% !important;
      width: 0 !important;
      min-width: 0 !important;
      max-width: none !important;
    }

    html[data-nm-active="true"] #CommonHeader + header form {
      min-width: 0 !important;
      max-width: 100% !important;
      width: 100% !important;
      height: 28px !important;
      overflow: hidden !important;
    }

    html[data-nm-active="true"] #CommonHeader + header form [data-scope="combobox"],
    html[data-nm-active="true"] #CommonHeader + header form [data-scope="combobox"] > div {
      min-width: 0 !important;
      max-width: 100% !important;
      flex: 1 1 0% !important;
    }

    html[data-nm-active="true"] #CommonHeader + header form input {
      width: 100% !important;
      min-width: 0 !important;
      font-size: 12px !important;
      padding-left: 10px !important;
      padding-right: 26px !important;
      box-sizing: border-box !important;
    }

    /* 検索ボックスのフォーカス枠・影・ハイライトを無効化 */
    html[data-nm-active="true"] #CommonHeader + header form,
    html[data-nm-active="true"] #CommonHeader + header form *,
    html[data-nm-active="true"] #CommonHeader + header form::before,
    html[data-nm-active="true"] #CommonHeader + header form::after,
    html[data-nm-active="true"] #CommonHeader + header form *::before,
    html[data-nm-active="true"] #CommonHeader + header form *::after {
      outline: none !important;
      outline-width: 0 !important;
      outline-color: transparent !important;
      box-shadow: none !important;
      border-color: transparent !important;
      -webkit-tap-highlight-color: transparent !important;
    }

    /* 検索入力クリア(✕)ボタンのサイズ調整 */
    html[data-nm-active="true"] #CommonHeader + header form button[aria-label="入力値を削除"] {
      width: 20px !important;
      min-width: 20px !important;
      height: 20px !important;
      right: 4px !important;
      padding: 0 !important;
      background: transparent !important;
    }

    html[data-nm-active="true"] #CommonHeader + header form button[aria-label="入力値を削除"] svg {
      width: 14px !important;
      height: 14px !important;
    }

    html[data-nm-active="true"] #CommonHeader + header form button[aria-label="検索"] {
      flex-shrink: 0 !important;
      height: 28px !important;
      padding-left: 8px !important;
      padding-right: 10px !important;
      background-color: var(--colors-action-base) !important;
    }

    html[data-nm-active="true"] #CommonHeader + header form button[aria-label="検索"] svg {
      width: 16px !important;
      height: 16px !important;
    }

    /* 検索候補ドロップダウンもスマホ画面幅に収める */
    html[data-nm-active="true"] [data-scope="combobox"][data-part="positioner"] {
      max-width: calc(100vw - 16px) !important;
      z-index: 15000 !important;
    }

    html[data-nm-active="true"] [data-scope="combobox"][data-part="content"] {
      max-width: calc(100vw - 16px) !important;
      max-height: 50dvh !important;
      overflow-y: auto !important;
      overflow-x: hidden !important;
      box-sizing: border-box !important;
    }

    /* 右端の宣伝バナー領域を非表示 */
    html[data-nm-active="true"] #CommonHeader + header > div:last-child {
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
       4. 検索・ランキング共通：左サイドバー折りたたみ ＆ ドロワー化
       ========================================= */
    html[data-nm-page="search"] main > nav[class*="miniWidth"],
    html[data-nm-page="ranking"] main > nav[class*="miniWidth"] {
      display: none !important;
    }

    html[data-nm-page="search"] main > nav:not([class*="miniWidth"]),
    html[data-nm-page="ranking"] main > nav:not([class*="miniWidth"]) {
      position: fixed !important;
      top: 44px !important;
      left: 0 !important;
      height: calc(100svh - 44px) !important;
      z-index: 1500 !important;
      box-shadow: 4px 0 24px rgba(0, 0, 0, 0.7) !important;
    }

    /* =========================================
       4-2. 検索ページ：ニコニ広告非表示・1カラム最適化
       ========================================= */

    /* 検索結果内のニコニ広告カードを完全非表示 */
    html[data-nm-page="search"] [data-anchor-detail="nicoad"],
    html[data-nm-page="search"] a[data-anchor-detail="nicoad"] {
      display: none !important;
    }

    html[data-nm-page="search"] div[aria-label="nicovideo-content"],
    html[data-nm-page="search"] div[aria-label="nicovideo-content"] > div {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      padding: 8px 10px 24px 10px !important;
      box-sizing: border-box !important;
      display: block !important;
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

    html[data-nm-page="search"] .grid-area_header > div > div > div:first-child::-webkit-scrollbar {
      display: none !important;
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

    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] > div:last-child {
      max-height: none !important;
      height: auto !important;
      min-width: 0 !important;
      gap: 4px !important;
    }

    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] > div:last-child > div:first-child > a,
    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] > div:last-child > div:first-child > p {
      font-size: 13px !important;
      line-height: 1.35 !important;
    }

    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] > div:last-child > div:first-child > div[class*="c_textOnLayer.lowEm"] {
      display: none !important;
    }

    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] > div:last-child > div:last-child {
      gap: 4px !important;
    }

    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] time,
    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] p,
    html[data-nm-page="search"] .grid-area_main [class*="--video-media-object-thumbnail-width"] a[data-group-ignore="true"] {
      font-size: 11px !important;
    }

    html[data-nm-page="search"] .grid-area_main [class*="grid-tc_repeat("] {
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      gap: 10px !important;
    }

    /* --- ページネーション --- */
    html[data-nm-page="search"] [data-scope="pagination"][data-part="root"] {
      flex-wrap: wrap !important;
      justify-content: center !important;
      gap: 4px !important;
      max-width: 100% !important;
    }

    html[data-nm-page="search"] [data-scope="pagination"] a,
    html[data-nm-page="search"] [data-scope="pagination"] [data-part="ellipsis"] {
      min-width: 30px !important;
      height: 30px !important;
      font-size: 12px !important;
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
    html[data-nm-page="ranking"] div[aria-label="nicovideo-content"],
    html[data-nm-page="ranking"] div[aria-label="nicovideo-content"] > div {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      padding: 8px 10px 24px 10px !important;
      box-sizing: border-box !important;
      display: block !important;
    }

    html[data-nm-page="ranking"] div[aria-label="nicovideo-content"] > div > section,
    html[data-nm-page="ranking"] div[aria-label="nicovideo-content"] > div > section > div {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      box-sizing: border-box !important;
    }

    /* PC広告枠・ランキング内ニコニ広告枠（未ロード枠含む）・空スペーサーを非表示 */
    html[data-nm-page="ranking"] [data-anchor-detail="nicoad"],
    html[data-nm-page="ranking"] [class*="grid-tc_auto_440px"] > div:first-child > div > div[class*="pl_[calc({sizes.x5}"],
    html[data-nm-page="ranking"] [class*="grid-tc_auto_440px"] > div:first-child > div > div:has([class*="serviceColor.nicoad"]),
    html[data-nm-page="ranking"] [class*="min-w_[468px]"],
    html[data-nm-page="ranking"] [class*="min-w_[728px]"],
    html[data-nm-page="ranking"] .z_docked:empty,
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

    html[data-nm-page="ranking"] div[aria-label="nicovideo-content"] > div > section > div:first-child > div:first-child > div::-webkit-scrollbar {
      display: none !important;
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

    /* ランキング動画カードのモバイル最適化 */
    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"] {
      --video-media-object-thumbnail-width: clamp(120px, 38vw, 152px) !important;
      --video-media-object-thumbnail-height: calc(var(--video-media-object-thumbnail-width) * 9 / 16) !important;
      grid-template-columns: var(--video-media-object-thumbnail-width) minmax(0, 1fr) !important;
      gap: 10px !important;
      align-items: start !important;
    }

    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"] > div:last-child {
      max-height: none !important;
      height: auto !important;
      min-width: 0 !important;
      gap: 4px !important;
    }

    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"] > div:last-child > div:first-child > a,
    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"] > div:last-child > div:first-child > p {
      font-size: 13px !important;
      line-height: 1.35 !important;
    }

    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"] > div:last-child > div:first-child > div[class*="c_textOnLayer.lowEm"] {
      display: none !important;
    }

    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"] time,
    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"] p,
    html[data-nm-page="ranking"] [class*="--video-media-object-thumbnail-width"] a[data-group-ignore="true"] {
      font-size: 11px !important;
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
      touch-action: manipulation !important;
      -webkit-tap-highlight-color: transparent !important;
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

    html[data-nm-page="watch"] [data-styling-area="floating"] [aria-label="video - bufferedTime"],
    html[data-nm-page="watch"] [data-styling-area="floating"] [aria-label="video - currentTime"] {
      height: 4px !important;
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
  `);

  /* =========================================
     11. SPA遷移監視・全画面監視・コメントリスト拡張同期・設定パネル・いいね制御
     ========================================= */
  function syncFullscreenState() {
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

  patchPageMethod(pageWin.history, 'pushState', (orig) => function () {
    const res = orig.apply(this, arguments);
    syncPageType();
    return res;
  });
  patchPageMethod(pageWin.history, 'replaceState', (orig) => function () {
    const res = orig.apply(this, arguments);
    syncPageType();
    return res;
  });
  window.addEventListener('popstate', syncPageType);

  /* CommonHeader の通知・プロフィール押下時の scrollUntilHeaderFixedTop(44px自動スクロール) 抑止と相互排他 */
  const CH_RIGHT_ROW_SEL =
    '#CommonHeader .nico-CommonHeaderRoot > div:has(> div > a[href*="cmnhd_ref"]) > div:last-child';
  const CH_BELL_SEL =
    `${CH_RIGHT_ROW_SEL} > div:has(> svg):not(:has(> div > img)):not(:has(> div > svg))`;
  const CH_PROFILE_SEL =
    `${CH_RIGHT_ROW_SEL} > div:has(> div > img), ${CH_RIGHT_ROW_SEL} > div:has(> div > svg)`;
  const CH_OPEN_PANEL_SEL =
    '#CommonHeader .nico-CommonHeaderRoot > div:not(:has(> div > a[href*="cmnhd_ref"])):not(:has(> div > a > img)):not(:has(> div > a[href*="header_top_priority"])):not(:empty)';

  let commonHeaderScrollGuardUntil = 0;
  let savedCommonHeaderScroll = null;
  let savedScrollExpireTimer = null;
  let pendingCommonHeaderClick = false;
  let activeCommonHeaderTrigger = null;
  let isProgrammaticCommonHeaderClose = false;

  patchPageMethod(pageWin, 'scrollBy', (orig) => function () {
    if (
      Date.now() < commonHeaderScrollGuardUntil &&
      document.documentElement.getAttribute('data-nm-active') === 'true'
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
    if (!document.body || !document.body.classList.contains('CommonHeader-preventBodyScroll')) return;

    let trigger = null;
    if (activeCommonHeaderTrigger === 'bell') {
      trigger = document.querySelector(CH_BELL_SEL);
    } else if (activeCommonHeaderTrigger === 'profile') {
      trigger = document.querySelector(CH_PROFILE_SEL);
    }
    if (!trigger) {
      const panel = document.querySelector(CH_OPEN_PANEL_SEL);
      const isOshirase = Boolean(
        panel && panel.querySelector('a[href*="oshirase"], a[href*="inform.nicovideo.jp"]')
      );
      trigger = document.querySelector(isOshirase ? CH_BELL_SEL : CH_PROFILE_SEL);
    }
    if (!trigger) return;

    commonHeaderScrollGuardUntil = Date.now() + 300;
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
      if (document.documentElement.getAttribute('data-nm-active') !== 'true') return;
      const el = getEventElement(e.target);
      if (!el) return;

      if (el.closest('#CommonHeader .nico-CommonHeaderRoot')) {
        commonHeaderScrollGuardUntil = Date.now() + 300;
        const isPanelOpen = Boolean(
          document.body && document.body.classList.contains('CommonHeader-preventBodyScroll')
        );
        const bellEl = el.closest(CH_BELL_SEL);
        const profEl = el.closest(CH_PROFILE_SEL);

        if (bellEl || profEl || el.closest(CH_RIGHT_ROW_SEL)) {
          if (!isPanelOpen) {
            savedCommonHeaderScroll = { x: window.scrollX, y: window.scrollY };
            clearTimeout(savedScrollExpireTimer);
            savedScrollExpireTimer = setTimeout(() => {
              if (!document.body || !document.body.classList.contains('CommonHeader-preventBodyScroll')) {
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
        el.closest('#CommonHeader + header') &&
        document.body &&
        document.body.classList.contains('CommonHeader-preventBodyScroll')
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
      restoreCommonHeaderScrollIfMoved();
    },
    false
  );

  let bodyObserverAttached = false;
  let wasPreventBodyScroll = false;
  function setupBodyScrollClassObserver() {
    if (bodyObserverAttached || !document.body) return;
    bodyObserverAttached = true;
    wasPreventBodyScroll = document.body.classList.contains('CommonHeader-preventBodyScroll');
    const bodyObserver = new MutationObserver(() => {
      if (!document.body) return;
      const isPrevent = document.body.classList.contains('CommonHeader-preventBodyScroll');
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
    if (document.documentElement.getAttribute('data-nm-page') !== 'watch') return;
    const headerTrigger = document.querySelector('div[class*="grid-area_[sidebar]"] [aria-label*="コメントリスト"]');
    if (!headerTrigger) return;
    const section = headerTrigger.closest('section');
    if (!section) return;

    const openBody = section.querySelector(':scope > div[aria-hidden="false"]');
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
    if (document.documentElement.getAttribute('data-nm-page') !== 'watch') return;
    const treeLink = document.querySelector(
      'div[class*="grid-area_[bottom]"] > section a[href*="commons.nicovideo.jp"]'
    );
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
        if (e.target.closest('a, button')) return;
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
    const panels = document.querySelectorAll('[data-nvpc-scope="watch-floating-panel"][data-nvpc-part="content"]');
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

  function suppressLikeToasts() {
    const toasts = document.querySelectorAll('[data-scope="toast"][data-part="root"]');
    toasts.forEach((toast) => {
      const text = toast.textContent || '';
      if (text.includes('いいね')) {
        if (toast.getAttribute('data-nm-hide-toast') !== 'true') {
          toast.setAttribute('data-nm-hide-toast', 'true');
        }
      }
    });
  }

  function getLikeTriggerIds() {
    const ids = new Set();
    const likeBtn = document.querySelector('[data-element-name="like"]');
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
    const likeIds = getLikeTriggerIds();
    const contents = document.querySelectorAll(
      '[data-scope="hover-card"][data-part="content"], [data-scope="popover"][data-part="content"], [data-scope="dialog"][data-part="content"]'
    );

    contents.forEach((content) => {
      if (!isLikeThanksContent(content, likeIds)) return;

      const pos = content.closest('[data-part="positioner"]') || content.parentElement;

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
            const likeBtn = document.querySelector('[data-element-name="like"]');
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
    const contents = document.querySelectorAll(
      '[data-scope="hover-card"][data-part="content"], [data-scope="popover"][data-part="content"]'
    );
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

  function isPlayerTickMutation(mutations) {
    for (let i = 0; i < mutations.length; i++) {
      const m = mutations[i];
      if (m.type !== 'attributes' || m.attributeName !== 'style') return false;
      const target = m.target;
      if (!target || typeof target.closest !== 'function') return false;
      if (!target.closest('[data-styling-area="floating"], [data-name="stage"]')) return false;
    }
    return true;
  }

  let lastUrl = location.href;
  let rafScheduled = false;
  const observer = new MutationObserver((mutations) => {
    if (isPlayerTickMutation(mutations)) return;
    if (rafScheduled) return;
    rafScheduled = true;
    requestAnimationFrame(() => {
      rafScheduled = false;
      syncPageType();
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        savedCommonHeaderScroll = null;
        activeCommonHeaderTrigger = null;
        document.querySelectorAll('[data-nm-dismissed="true"]').forEach((el) => {
          el.removeAttribute('data-nm-dismissed');
        });
      }
      setupBodyScrollClassObserver();
      syncFullscreenState();
      syncCommentListState();
      setupContentTreeToggle();
      fixFloatingPanels();
      setupLikeThanksPopovers();
      suppressLikeToasts();
      clampPopovers();
    });
  });

  if (document.documentElement) {
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'data-state', 'hidden', 'aria-hidden']
    });
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('[aria-label*="コメントリスト"]')) {
      setTimeout(syncCommentListState, 60);
      setTimeout(() => window.dispatchEvent(new Event('resize')), 100);
      setTimeout(() => window.dispatchEvent(new Event('resize')), 280);
      setTimeout(() => window.dispatchEvent(new Event('resize')), 500);
    }

    const likeBtn = e.target.closest('[data-element-name="like"]');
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
     12. 動画タップ挙動の制御（左右／中央ゾーン分割 ＋ 公式10秒ボタン経由の連続タップシーク）
     ・中央40% タップ             → 再生／一時停止（そのまま）
     ・左30% / 右30% 1回タップ     → 再生を止めずにシークバー表示オン／オフ
     ・右30% 連続2回タップ         → +10秒スキップ（3回:+20秒、4回:+30秒…）
     ・左30% 連続2回タップ         → -10秒戻す（3回:-20秒、4回:-30秒…）
     ========================================= */
  const HIDE_DELAY_MS = 3500;
  const SIDE_ZONE_RATIO = 0.3;
  const DOUBLE_TAP_WINDOW_MS = 260;
  const SEEK_CHAIN_WINDOW_MS = 650;
  const SEEK_STEP_SEC = 10;

  let hideTimer = null;
  let singleTapTimer = null;
  let pendingSide = null;
  let seekChainSide = null;
  let seekChainTotal = 0;
  let seekChainTimer = null;
  let isProgrammaticSeekClick = false;

  function getFloatingBar() {
    return document.querySelector('[data-styling-area="floating"]');
  }

  function getVideo() {
    return document.querySelector('[data-styling-name="fullscreen-target"] video');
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

  function seekByDelta(deltaSec) {
    // 公式の「10 秒送る／10 秒戻る」ボタン経由でシークを実行し、
    // シークバー・時間表示・コメント描画エンジンを完全に同期させる
    const isForward = deltaSec > 0;
    const exactLabel = isForward ? '10 秒送る' : '10 秒戻る';
    const partialText = isForward ? '秒送る' : '秒戻る';
    const btn =
      document.querySelector(`[data-styling-area="floating"] button[aria-label="${exactLabel}"]`) ||
      document.querySelector(`[data-styling-area="floating"] button[aria-label*="${partialText}"]`);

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

  document.addEventListener('pointerdown', (e) => {
    if (isProgrammaticSeekClick) return;
    if (e.target.closest('[data-styling-area="floating"]')) {
      showControls();
    }
  }, true);

  // 左右エリアでのダブルクリックによるPC版全画面化などの誤動作を防止
  document.addEventListener('dblclick', (e) => {
    if (document.documentElement.getAttribute('data-nm-page') !== 'watch') return;
    const playerArea = e.target.closest('[data-styling-name="fullscreen-target"] .PlayerPresenter > div:first-child');
    if (!playerArea) return;
    if (e.target.closest('[data-styling-area="floating"]')) return;

    const rect = playerArea.getBoundingClientRect();
    const relX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
    if (relX < SIDE_ZONE_RATIO || relX > (1 - SIDE_ZONE_RATIO)) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    }
  }, true);

  document.addEventListener('click', (e) => {
    if (isProgrammaticSeekClick) return;
    if (document.documentElement.getAttribute('data-nm-page') !== 'watch') return;

    const playerArea = e.target.closest('[data-styling-name="fullscreen-target"] .PlayerPresenter > div:first-child');
    if (!playerArea) return;

    if (e.target.closest('[data-styling-area="floating"]')) {
      cancelPendingSingleTap();
      resetSeekChain();
      scheduleHide();
      return;
    }

    const bar = getFloatingBar();
    if (!bar) return;

    const rect = playerArea.getBoundingClientRect();
    const relX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
    const side = relX < SIDE_ZONE_RATIO ? 'left' : relX > (1 - SIDE_ZONE_RATIO) ? 'right' : null;

    if (side) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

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
})();
