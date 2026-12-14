let allData = { userLists: {}, listInfo: {} };

function render(filter = '') {
  const list = document.getElementById('user-list');
  const empty = document.getElementById('empty-msg');
  const hint = document.getElementById('hint');
  const q = filter.toLowerCase().replace(/^@/, '');

  const { userLists, listInfo } = allData;
  const users = Object.entries(userLists || {});

  // フィルタ
  const filtered = q
    ? users.filter(([sn, ls]) =>
        sn.includes(q) || ls.some(l => XLB.listLabel(l, listInfo).toLowerCase().includes(q))
      )
    : users;

  // 統計
  document.getElementById('user-count').textContent = users.length;
  document.getElementById('list-count').textContent = Object.keys(listInfo || {}).length;

  // リスト描画
  const items = list.querySelectorAll('.user-item');
  items.forEach(el => el.remove());

  if (filtered.length === 0) {
    empty.style.display = '';
    hint.textContent = '';
    return;
  }

  empty.style.display = 'none';

  // 登録リスト数の多い順にソート
  filtered.sort((a, b) => b[1].length - a[1].length);

  for (const [screenName, lists] of filtered) {
    const item = document.createElement('div');
    item.className = 'user-item';

    const handle = document.createElement('div');
    handle.className = 'user-handle';
    handle.textContent = `@${screenName}`;

    const tags = document.createElement('div');
    tags.className = 'user-lists';

    for (const l of lists) {
      const tag = document.createElement('span');
      tag.className = 'list-tag';
      tag.textContent = XLB.listLabel(l, listInfo);
      tag.title = l.owner ? `by @${l.owner}` : '';
      if (l.id) {
        tag.addEventListener('click', (e) => {
          e.stopPropagation();
          chrome.tabs.create({ url: `https://x.com/i/lists/${l.id}` });
        });
      }
      tags.appendChild(tag);
    }

    item.appendChild(handle);
    item.appendChild(tags);

    item.addEventListener('click', () => {
      chrome.tabs.create({ url: `https://x.com/${screenName}` });
    });

    list.appendChild(item);
  }

  hint.textContent = filtered.length < users.length
    ? `${users.length}人中 ${filtered.length}人を表示`
    : `${users.length}人のユーザーを検出`;
}

function loadData() {
  chrome.storage.local.get(['userLists', 'listInfo', 'updatedAt'], (data) => {
    allData = { userLists: data.userLists || {}, listInfo: data.listInfo || {} };
    render(document.getElementById('search').value);

    const ts = data.updatedAt;
    if (ts) {
      const d = new Date(ts);
      document.getElementById('updated-at').textContent =
        `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')} 更新`;
    }
  });
}

document.getElementById('search').addEventListener('input', (e) => {
  render(e.target.value);
});

document.getElementById('refresh-btn').addEventListener('click', loadData);

document.getElementById('clear-btn').addEventListener('click', () => {
  if (confirm('収集したリスト情報をすべて削除しますか？')) {
    chrome.storage.local.remove(['userLists', 'listInfo', 'updatedAt'], () => {
      allData = { userLists: {}, listInfo: {} };
      render('');
    });
  }
});

loadData();
