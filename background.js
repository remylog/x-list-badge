// サービスワーカー: メッセージハンドリング

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'GET_USER_LISTS') {
    chrome.storage.local.get(['userLists', 'listInfo'], (data) => {
      sendResponse(data);
    });
    return true; // 非同期レスポンス
  }

  if (msg.type === 'CLEAR_CACHE') {
    chrome.storage.local.remove(['userLists', 'listInfo'], () => {
      sendResponse({ ok: true });
    });
    return true;
  }
});
