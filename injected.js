// ページコンテキストで動作し、XのGraphQL APIレスポンスを傍受する

(function () {
  const originalFetch = window.fetch;
  const originalXHROpen = XMLHttpRequest.prototype.open;
  const originalXHRSend = XMLHttpRequest.prototype.send;

  const LIST_ENDPOINTS = [
    'ListMembers',
    'ListMemberships',
    'GetUserLists',
    'ListTimeline',
    'ListByRestId',
    'HomeTimeline',
    'SearchTimeline',
    'TweetDetail',
    'UserTweets',
    'Following',
    'Followers',
  ];

  function isListEndpoint(url) {
    return LIST_ENDPOINTS.some(ep => url.includes(ep));
  }

  // obj から path (ドット区切り) を辿る。存在しなければ null
  function dig(obj, path) {
    if (obj == null) return null;
    const keys = path.split('.');
    let cur = obj;
    for (const k of keys) {
      if (cur == null || typeof cur !== 'object') return null;
      cur = cur[k];
    }
    return cur ?? null;
  }

  // 複数の候補パスを試して最初に見つかったものを返す
  function digAny(obj, ...paths) {
    for (const p of paths) {
      const v = dig(obj, p);
      if (v != null) return v;
    }
    return null;
  }

  // GraphQL レスポンスの instructions 配列からユーザーを再帰的に抽出
  function extractUsersFromInstructions(instructions) {
    const users = [];
    if (!Array.isArray(instructions)) return users;

    for (const inst of instructions) {
      const entries = inst.entries || inst.moduleItems || [];
      for (const entry of entries) {
        collectUserFromContent(dig(entry, 'content'), users);
        const items = dig(entry, 'content.items') || [];
        for (const item of items) {
          collectUserFromContent(dig(item, 'item'), users);
          collectUserFromContent(dig(item, 'item.itemContent'), users);
        }
      }
    }
    return users;
  }

  function collectUserFromContent(content, users) {
    if (!content) return;
    const userResult = digAny(content,
      'itemContent.user_results.result',
      'user_results.result',
    );
    if (userResult) {
      // 新API: core.screen_name / 旧API: legacy.screen_name の両方を試す
      const sn   = digAny(userResult, 'core.screen_name',   'legacy.screen_name');
      const name = digAny(userResult, 'core.name',          'legacy.name');
      if (sn) users.push({ screenName: sn.toLowerCase(), name });
    }
    // ツイート内のユーザー (tweet_results)
    const tweetUser = digAny(content,
      'itemContent.tweet_results.result.core.user_results.result',
      'tweet_results.result.core.user_results.result',
    );
    if (tweetUser) {
      const sn   = digAny(tweetUser, 'core.screen_name',   'legacy.screen_name');
      const name = digAny(tweetUser, 'core.name',          'legacy.name');
      if (sn) users.push({ screenName: sn.toLowerCase(), name });
    }
  }

  // instructions からリスト情報を抽出
  function extractListsFromInstructions(instructions) {
    const lists = [];
    if (!Array.isArray(instructions)) return lists;
    for (const inst of instructions) {
      const entries = inst.entries || [];
      for (const entry of entries) {
        const listObj = digAny(entry,
          'content.itemContent.list',
          'content.list',
        );
        if (listObj) {
          const id = listObj.id_str || listObj.rest_id;
          const name = listObj.name;
          const owner = dig(listObj, 'user_results.result.legacy.screen_name');
          if (id) lists.push({ id, name, owner });
        }
      }
    }
    return lists;
  }

  // URL の variables クエリパラメータから値を取り出す
  function getUrlVar(url, key) {
    try {
      const raw = url.split('variables=')[1]?.split('&')[0];
      if (!raw) return null;
      const vars = JSON.parse(decodeURIComponent(raw));
      return vars[key] ?? null;
    } catch (e) {
      return null;
    }
  }

  function extractListData(url, data) {
    const result = { lists: {}, userLists: {} };

    try {
      // ListMembers
      if (url.includes('ListMembers')) {
        const listObj = digAny(data, 'data.list', 'list');

        // IDはURLのvariablesにあることが多い
        const listId = getUrlVar(url, 'listId')
          || listObj?.id_str
          || listObj?.rest_id
          || null;

        const listName  = listObj?.name;
        const listOwner = dig(listObj, 'user_results.result.legacy.screen_name');

        const instructions = digAny(data,
          'data.list.members_timeline.timeline.instructions',
          'list.members_timeline.timeline.instructions',
        );

          if (listId) {
          result.lists[listId] = { id: listId, name: listName, owner: listOwner };
          if (instructions) {
            const users = extractUsersFromInstructions(instructions);
            for (const u of users) {
              if (!result.userLists[u.screenName]) result.userLists[u.screenName] = [];
              if (!result.userLists[u.screenName].find(l => l.id === listId)) {
                result.userLists[u.screenName].push({ id: listId, name: listName, owner: listOwner });
              }
            }
          }
        }
      }

      // ListByRestId: リストページを開いたときにリスト名・オーナーが取れる
      if (url.includes('ListByRestId')) {
        const listObj = digAny(data, 'data.list', 'list');
        const listId  = getUrlVar(url, 'listId') || listObj?.id_str || listObj?.rest_id;
        const listName  = listObj?.name;
        const listOwner = digAny(listObj,
          'user_results.result.core.screen_name',
          'user_results.result.legacy.screen_name',
        );
        if (listId && listName) {
          result.lists[listId] = { id: listId, name: listName, owner: listOwner };
        }
      }

      // ListMemberships
      if (url.includes('ListMemberships')) {
        const screenName = digAny(data,
          'data.user.result.legacy.screen_name',
          'user.result.legacy.screen_name',
        )?.toLowerCase();
        const instructions = digAny(data,
          'data.user.result.lists_timeline.timeline.instructions',
          'user.result.lists_timeline.timeline.instructions',
        );
        if (screenName && instructions) {
          const lists = extractListsFromInstructions(instructions);
          result.userLists[screenName] = lists;
          for (const l of lists) result.lists[l.id] = l;
        }
      }

      // GetUserLists
      if (url.includes('GetUserLists')) {
        const instructions = digAny(data,
          'data.user.result.lists_timeline.timeline.instructions',
          'user.result.lists_timeline.timeline.instructions',
        );
        if (instructions) {
          const lists = extractListsFromInstructions(instructions);
          for (const l of lists) result.lists[l.id] = l;
        }
      }

      // ListTimeline (リストのTL: ツイートからユーザーを収集)
      if (url.includes('ListTimeline')) {
        // リストIDをURLから取得
        const listIdMatch = url.match(/variables=.*?listId[^&]*/);
        let listId = null;
        if (listIdMatch) {
          try {
            const vars = JSON.parse(decodeURIComponent(url.split('variables=')[1]?.split('&')[0] || '{}'));
            listId = vars.listId;
          } catch(e) {}
        }

        const instructions = digAny(data,
          'data.list.tweets_timeline.timeline.instructions',
          'list.tweets_timeline.timeline.instructions',
        );
        const listObj = digAny(data, 'data.list', 'list');
        const listName = listObj?.name;
        const listOwner = dig(listObj, 'user_results.result.legacy.screen_name');
        const resolvedId = listId || listObj?.id_str || listObj?.rest_id;

        if (instructions && resolvedId) {
          if (!result.lists[resolvedId]) result.lists[resolvedId] = { id: resolvedId, name: listName, owner: listOwner };
          const users = extractUsersFromInstructions(instructions);
          for (const u of users) {
            if (!result.userLists[u.screenName]) result.userLists[u.screenName] = [];
            if (!result.userLists[u.screenName].find(l => l.id === resolvedId)) {
              result.userLists[u.screenName].push({ id: resolvedId, name: listName, owner: listOwner });
            }
          }
        }
      }

      // タイムライン系 (HomeTimeline / SearchTimeline / UserTweets)
      const timelineEndpoints = ['HomeTimeline', 'SearchTimeline', 'TweetDetail', 'UserTweets', 'Following', 'Followers'];
      if (timelineEndpoints.some(ep => url.includes(ep))) {
        const instructions = digAny(data,
          'data.home.home_timeline_urt.instructions',
          'data.search_by_raw_query.search_timeline.timeline.instructions',
          'data.threaded_conversation_with_injections_v2.instructions',
          'data.user.result.timeline_v2.timeline.instructions',
          'data.user.result.timeline.timeline.instructions',
        );
        if (instructions) {
          extractUsersFromInstructions(instructions);
          // ここではリスト情報がないのでユーザー収集のみ（将来の拡張用）
        }
      }

    } catch (e) {
      console.warn('[XLC] parse error:', e);
    }

    return result;
  }

  function handleResponse(url, data) {
    const extracted = extractListData(url, data);
    const hasData =
      Object.keys(extracted.lists).length > 0 ||
      Object.keys(extracted.userLists).length > 0;
    if (hasData) {
      window.dispatchEvent(new CustomEvent('x-list-checker-data', { detail: extracted }));
    }
  }

  // fetch 傍受
  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);
    const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');

    if (isListEndpoint(url)) {
      try {
        response.clone().json().then(data => handleResponse(url, data)).catch(() => {});
      } catch (e) {}
    }

    return response;
  };

  // XHR 傍受
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this._xlcUrl = url;
    return originalXHROpen.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.send = function (...args) {
    if (this._xlcUrl && isListEndpoint(this._xlcUrl)) {
      const url = this._xlcUrl;
      this.addEventListener('load', function () {
        try {
          const data = JSON.parse(this.responseText);
          handleResponse(url, data);
        } catch (e) {}
      });
    }
    return originalXHRSend.apply(this, args);
  };

  console.log('[X List Checker] injected.js loaded');
})();
