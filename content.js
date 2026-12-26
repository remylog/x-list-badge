// コンテンツスクリプト: injected.jsを挿入し、データを受信してUIに反映する

(function () {
  // injected.jsをページコンテキストに挿入
  const script = document.createElement('script');
  script.src = chrome.runtime.getURL('injected.js');
  script.onload = () => script.remove();
  (document.head || document.documentElement).appendChild(script);

  // chrome.storage.local の内容の写し (screenName -> [{ id, name, owner }])
  let userListCache = {};
  let listInfoCache = {};

  // injected.jsからのデータを受信して保存する
  // 読み込みと書き込みが交差しないよう、1件ずつ順に処理する
  let saveQueue = Promise.resolve();

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.type !== 'x-list-badge-data') return;
    const incoming = e.data.detail || {};
    saveQueue = saveQueue
      .then(async () => {
        const stored = await chrome.storage.local.get(['userLists', 'listInfo']);
        await chrome.storage.local.set({
          ...XLB.merge(stored, incoming),
          updatedAt: Date.now(),
        });
      })
      .catch(err => console.warn('[XLB] save error:', err));
  });

  // 保存内容の変化（削除を含む）をキャッシュに反映する
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.userLists) userListCache = changes.userLists.newValue || {};
    if (changes.listInfo) listInfoCache = changes.listInfo.newValue || {};
    if (changes.userLists || changes.listInfo) updateAllBadges();
  });

  // 起動時にストレージから読み込む
  chrome.storage.local.get(['userLists', 'listInfo'], (stored) => {
    userListCache = stored.userLists || {};
    listInfoCache = stored.listInfo || {};
    updateAllBadges();
  });

  // ===== DOM操作 =====

  const ROW_CLASS = 'xlb-badge-row';
  const PROFILE_ID = 'xlb-profile-badges';
  const MAX_BADGES = 5;

  function getScreenNameFromTweet(article) {
    // ツイートカード内のスクリーンネームを取得
    // href="/username" 形式のリンクから
    const links = article.querySelectorAll('a[href^="/"]');
    for (const a of links) {
      const m = a.href.match(/x\.com\/([A-Za-z0-9_]+)(?:\/status\/\d+)?$/);
      if (m && !['home', 'explore', 'notifications', 'messages', 'i', 'search'].includes(m[1])) {
        return m[1].toLowerCase();
      }
    }
    return null;
  }

  // 表示内容が同じなら同じ文字列になる。作り直しの要否の判定に使う
  function renderKey(screenName, lists) {
    return JSON.stringify([screenName, lists.map(l => [l.id, XLB.listLabel(l, listInfoCache), l.owner || ''])]);
  }

  function createBadge(text, { color = '#1d9bf0', size = 10, listId, title = '' } = {}) {
    const badge = document.createElement('span');
    badge.title = title;
    badge.textContent = text;
    badge.style.cssText = `
      display:inline-block;
      background:${color};
      color:#fff;
      font-size:${size}px;
      padding:1px 6px;
      border-radius:12px;
      white-space:nowrap;
      font-weight:bold;
      line-height:1.4;
    `;
    // クリックでリストを開く
    if (listId) {
      badge.style.cursor = 'pointer';
      badge.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        window.open(`https://x.com/i/lists/${listId}`, '_blank');
      });
    }
    return badge;
  }

  function createListBadge(list, size) {
    const name = XLB.listLabel(list, listInfoCache);
    return createBadge(`📋 ${name}`, {
      size,
      listId: list.id,
      title: `リスト: ${name}${list.owner ? ` (by @${list.owner})` : ''}`,
    });
  }

  // 表示内容が変わらない限りDOMに触れない
  // （触れると MutationObserver が反応して再描画が止まらなくなる）
  function updateArticle(article) {
    const existing = article.querySelector(`.${ROW_CLASS}`);
    const screenName = getScreenNameFromTweet(article);
    const lists = userListCache[screenName];
    const headerRow = lists?.length ? getTweetHeaderRow(article) : null;

    if (!headerRow) {
      existing?.remove();
      return;
    }

    const key = renderKey(screenName, lists);
    if (existing?.dataset.key === key) return;
    existing?.remove();

    // ヘッダー行（名前・@handle・時刻の行）の直下にバッジ行を独立して挿入
    const row = document.createElement('div');
    row.className = ROW_CLASS;
    row.dataset.key = key;
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:3px;margin-top:2px;margin-bottom:2px;';
    for (const list of lists.slice(0, MAX_BADGES)) row.appendChild(createListBadge(list, 10));
    if (lists.length > MAX_BADGES) {
      row.appendChild(createBadge(`+${lists.length - MAX_BADGES}`, { color: '#536471' }));
    }
    headerRow.insertAdjacentElement('afterend', row);
  }

  // ツイートのヘッダー行（名前＋@handle＋時刻が入るdiv）を返す
  function getTweetHeaderRow(article) {
    // data-testid="User-Name" を含む行を探す
    const userNameEl = article.querySelector('[data-testid="User-Name"]');
    if (userNameEl) return userNameEl;
    // フォールバック: @handle を含む span の祖先 div
    const spans = article.querySelectorAll('span');
    for (const span of spans) {
      if (span.textContent.trim().startsWith('@')) {
        // 2〜3段上の div を返す
        let el = span.parentElement;
        for (let i = 0; i < 3; i++) {
          if (el?.tagName === 'DIV') return el;
          el = el?.parentElement;
        }
      }
    }
    return null;
  }

  function updateAllBadges() {
    document.querySelectorAll('article').forEach(updateArticle);
    updateProfilePage();
  }

  function updateProfilePage() {
    const existing = document.getElementById(PROFILE_ID);
    const m = location.pathname.match(/^\/([A-Za-z0-9_]+)$/);
    const screenName = m?.[1].toLowerCase();
    const lists = userListCache[screenName];
    const profileName = document.querySelector('[data-testid="UserName"]');

    if (!lists?.length || !profileName?.parentElement) {
      existing?.remove();
      return;
    }

    const key = renderKey(screenName, lists);
    if (existing?.dataset.key === key) return;
    existing?.remove();

    const container = document.createElement('div');
    container.id = PROFILE_ID;
    container.dataset.key = key;
    container.style.cssText = 'margin-top:6px;display:flex;flex-wrap:wrap;gap:4px;';

    const label = document.createElement('span');
    label.style.cssText = 'font-size:12px;color:#536471;margin-right:4px;';
    label.textContent = '登録リスト:';
    container.appendChild(label);

    for (const list of lists) container.appendChild(createListBadge(list, 11));
    profileName.parentElement.insertAdjacentElement('afterend', container);
  }

  // MutationObserverで動的なDOM変更を監視
  let timer = null;
  const observer = new MutationObserver((mutations) => {
    if (mutations.some(m => [...m.addedNodes].some(n => n.nodeType === 1))) {
      // 少し遅延してDOMが安定してから処理
      clearTimeout(timer);
      timer = setTimeout(updateAllBadges, 300);
    }
  });

  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
  });

  // ページ遷移(SPA)対応
  let lastPath = location.pathname;
  setInterval(() => {
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      setTimeout(updateAllBadges, 500);
    }
  }, 500);

  console.log('[X List Badge] content.js loaded');
})();
