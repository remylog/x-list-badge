// コンテンツスクリプト: injected.jsを挿入し、データを受信してUIに反映する

(function () {
  // injected.jsをページコンテキストに挿入
  const script = document.createElement('script');
  script.src = chrome.runtime.getURL('injected.js');
  script.onload = () => script.remove();
  (document.head || document.documentElement).appendChild(script);

  // インメモリキャッシュ (screenName -> [{ id, name, owner }])
  let userListCache = {};
  let listInfoCache = {};

  // injected.jsからのデータを受信
  window.addEventListener('x-list-checker-data', (e) => {
    const { lists, userLists } = e.detail || {};

    if (lists) {
      for (const [id, info] of Object.entries(lists)) {
        if (!info.name && listInfoCache[id]?.name) info.name = listInfoCache[id].name;
        listInfoCache[id] = Object.assign({}, listInfoCache[id] || {}, info);

        // リスト名が新たに判明した場合、userListCache 内の既存エントリを一括補完
        if (info.name) {
          for (const ls of Object.values(userListCache)) {
            for (const l of ls) {
              if (l.id === id && !l.name) l.name = info.name;
            }
          }
        }
      }
    }

    if (userLists) {
      for (const [sn, ls] of Object.entries(userLists)) {
        const key = sn.toLowerCase();
        if (!userListCache[key]) userListCache[key] = [];
        for (const l of ls) {
          if (!l.name && listInfoCache[l.id]?.name) l.name = listInfoCache[l.id].name;
          if (!userListCache[key].find(x => x.id === l.id)) {
            userListCache[key].push(l);
          } else {
            const existing = userListCache[key].find(x => x.id === l.id);
            if (existing && !existing.name && l.name) existing.name = l.name;
          }
        }
      }
    }

    // chrome.storageに永続化
    chrome.storage.local.get(['userLists', 'listInfo'], (stored) => {
      const merged = Object.assign({}, stored.userLists || {});
      for (const [sn, ls] of Object.entries(userListCache)) {
        if (!merged[sn]) merged[sn] = [];
        for (const l of ls) {
          const ex = merged[sn].find(x => x.id === l.id);
          if (!ex) {
            merged[sn].push(l);
          } else if (!ex.name && l.name) {
            ex.name = l.name;
          }
        }
      }
      const mergedLists = Object.assign({}, stored.listInfo || {}, listInfoCache);
      chrome.storage.local.set({ userLists: merged, listInfo: mergedLists });
    });

    updateAllBadges();
  });

  // 起動時にストレージから読み込む
  chrome.storage.local.get(['userLists', 'listInfo'], (stored) => {
    if (stored.userLists) userListCache = stored.userLists;
    if (stored.listInfo) listInfoCache = stored.listInfo;
    updateAllBadges();
  });

  // ===== DOM操作 =====

  const BADGE_ATTR = 'data-xlc-done';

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

  function createBadge(lists) {
    const wrap = document.createElement('span');
    wrap.className = 'xlc-badge-wrap';
    wrap.style.cssText = 'display:inline-flex;gap:3px;margin-left:4px;vertical-align:middle;flex-wrap:wrap;';

    for (const list of lists.slice(0, 5)) {
      const displayName = list.name || listInfoCache[list.id]?.name || `リスト(${list.id})`;
      const badge = document.createElement('span');
      badge.className = 'xlc-badge';
      badge.title = `リスト: ${displayName}${list.owner ? ` (by @${list.owner})` : ''}`;
      badge.textContent = `📋 ${displayName}`;
      badge.style.cssText = `
        display:inline-block;
        background:#1d9bf0;
        color:#fff;
        font-size:10px;
        padding:1px 5px;
        border-radius:10px;
        white-space:nowrap;
        cursor:pointer;
        font-weight:bold;
        line-height:1.4;
      `;
      // クリックでリストを開く
      if (list.id) {
        badge.addEventListener('click', (e) => {
          e.stopPropagation();
          e.preventDefault();
          window.open(`https://x.com/i/lists/${list.id}`, '_blank');
        });
      }
      wrap.appendChild(badge);
    }

    if (lists.length > 5) {
      const more = document.createElement('span');
      more.className = 'xlc-badge';
      more.textContent = `+${lists.length - 5}`;
      more.style.cssText = `
        display:inline-block;
        background:#536471;
        color:#fff;
        font-size:10px;
        padding:1px 5px;
        border-radius:10px;
        white-space:nowrap;
        font-weight:bold;
        line-height:1.4;
      `;
      wrap.appendChild(more);
    }

    return wrap;
  }

  function updateArticle(article) {
    if (article.getAttribute(BADGE_ATTR) === 'true') return;

    const screenName = getScreenNameFromTweet(article);
    if (!screenName) return;

    const lists = userListCache[screenName];
    if (!lists || lists.length === 0) {
      // キャッシュにない場合もマークしておき、後で再試行しないようにする
      // ただし再スキャンのために軽くスキップ
      return;
    }

    article.setAttribute(BADGE_ATTR, 'true');

    // ヘッダー行（名前・@handle・時刻の行）の直下にバッジ行を独立して挿入
    const headerRow = getTweetHeaderRow(article);
    if (headerRow) {
      article.querySelectorAll('.xlc-badge-row').forEach(el => el.remove());
      const row = document.createElement('div');
      row.className = 'xlc-badge-row';
      row.style.cssText = 'display:flex;flex-wrap:wrap;gap:3px;margin-top:2px;margin-bottom:2px;';
      row.appendChild(createBadge(lists));
      headerRow.insertAdjacentElement('afterend', row);
    }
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
    // バッジ済みをリセット（データ更新後に再評価）
    document.querySelectorAll(`[${BADGE_ATTR}]`).forEach(el => el.removeAttribute(BADGE_ATTR));

    const articles = document.querySelectorAll('article[data-testid="tweet"], article');
    articles.forEach(updateArticle);

    // プロフィールページ対応
    updateProfilePage();
  }

  function updateProfilePage() {
    // プロフィールページの @handle を探す
    const path = location.pathname;
    const m = path.match(/^\/([A-Za-z0-9_]+)$/);
    if (!m) return;

    const screenName = m[1].toLowerCase();
    const lists = userListCache[screenName];
    if (!lists || lists.length === 0) return;

    // プロフィールヘッダーにバッジを追加
    const existing = document.getElementById('xlc-profile-badges');
    if (existing) existing.remove();

    const profileName = document.querySelector('[data-testid="UserName"]');
    if (profileName) {
      const container = document.createElement('div');
      container.id = 'xlc-profile-badges';
      container.style.cssText = 'margin-top:6px;display:flex;flex-wrap:wrap;gap:4px;';

      const label = document.createElement('span');
      label.style.cssText = 'font-size:12px;color:#536471;margin-right:4px;';
      label.textContent = '登録リスト:';
      container.appendChild(label);

      lists.forEach(list => {
        const badge = document.createElement('span');
        badge.title = list.owner ? `by @${list.owner}` : '';
        badge.textContent = `📋 ${list.name}`;
        badge.style.cssText = `
          display:inline-block;
          background:#1d9bf0;
          color:#fff;
          font-size:11px;
          padding:2px 8px;
          border-radius:12px;
          cursor:pointer;
          font-weight:bold;
        `;
        if (list.id) {
          badge.addEventListener('click', () => window.open(`https://x.com/i/lists/${list.id}`, '_blank'));
        }
        container.appendChild(badge);
      });

      profileName.parentElement?.insertAdjacentElement('afterend', container);
    }
  }

  // MutationObserverで動的なDOM変更を監視
  const observer = new MutationObserver((mutations) => {
    let needsUpdate = false;
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType === 1) {
          needsUpdate = true;
          break;
        }
      }
      if (needsUpdate) break;
    }
    if (needsUpdate) {
      // 少し遅延してDOMが安定してから処理
      clearTimeout(window._xlcTimer);
      window._xlcTimer = setTimeout(updateAllBadges, 300);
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

  console.log('[X List Checker] content.js loaded');
})();
