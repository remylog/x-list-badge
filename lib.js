// content.js と popup.js で共有する処理

const XLB = {
  // リスト名が未取得でも必ず表示できる文字列を返す
  listLabel(list, listInfo) {
    return list.name || listInfo?.[list.id]?.name || `リスト(${list.id})`;
  },

  // 受信データを保存済みデータに統合した新しいオブジェクトを返す
  merge(stored, incoming) {
    const listInfo = { ...(stored.listInfo || {}) };
    for (const [id, info] of Object.entries(incoming.lists || {})) {
      const next = { ...(listInfo[id] || {}) };
      for (const [k, v] of Object.entries(info)) {
        if (v != null && v !== '') next[k] = v; // 取得済みの値を空で上書きしない
      }
      listInfo[id] = next;
    }

    const userLists = { ...(stored.userLists || {}) };
    for (const [screenName, lists] of Object.entries(incoming.userLists || {})) {
      const key = screenName.toLowerCase();
      const merged = (userLists[key] || []).map(l => ({ ...l }));
      for (const l of lists) {
        if (!merged.find(x => x.id === l.id)) merged.push({ ...l });
      }
      userLists[key] = merged;
    }

    // 後から判明したリスト名・オーナーを各ユーザーのエントリに補完する
    for (const lists of Object.values(userLists)) {
      for (const l of lists) {
        const info = listInfo[l.id];
        if (info?.name) l.name = info.name;
        if (info?.owner) l.owner = info.owner;
      }
    }

    return { userLists, listInfo };
  },
};
