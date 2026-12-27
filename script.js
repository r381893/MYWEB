// 庫洛米留言板（2026-12 改版）：不記錄、不顯示 IP；留言一律當純文字顯示。
// 下面這組設定本來就會公開在網頁上，真正的保護在 database.rules.json。
const firebaseConfig = {
  apiKey: "AIzaSyBSyrBA7OKIc7lC1krGuTFFKY_VRY_pcI0",
  authDomain: "kuromi-board.firebaseapp.com",
  databaseURL: "https://kuromi-board-default-rtdb.firebaseio.com",
  projectId: "kuromi-board",
  storageBucket: "kuromi-board.firebasestorage.app",
  messagingSenderId: "484199377030",
  appId: "1:484199377030:web:dce2b16025118c2d170907",
  measurementId: "G-VX01THZG1Z"
};
firebase.initializeApp(firebaseConfig);
const db = firebase.database();
const auth = firebase.auth();

const $ = id => document.getElementById(id);
const AVATARS = ['Kuromi', 'MyMelody', 'Pompompurin', 'Cinnamoroll', 'JACK'];
const STICKERS = ['💀', '💜', '😈', '🎀', '✨', '🌸', '🍰', '🥺', '🔥', '👻'];
const THEMES = ['lilac', 'pink', 'mint', 'night'];
let user = null, avatar = 'Kuromi', items = [], loaded = false;
const cards = new Map();   // 留言編號 → 畫面上的卡片；更新時沿用，正在打的回覆才不會不見

const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 無痕模式存不了就算了 */ } }
};
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
let toastTimer;
function toast(text) {
  $('toast').textContent = text; $('toast').classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2800);
}
function failed(what) { return err => { console.error(what, err); toast(what + '，請再試一次'); }; }
const now = () => new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' });

// ---- 登入 ----
auth.onAuthStateChanged(u => {
  user = u;
  $('login-box').hidden = !!u; $('form').hidden = !u; $('logout-btn').hidden = !u;
  if (u) { $('nickname').placeholder = u.displayName || '使用者'; cleanOldIPs(); }
  render();
});
$('login-btn').onclick = () => auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(failed('登入沒有成功'));
$('logout-btn').onclick = () => auth.signOut();
function needLogin() { if (!user) toast('先登入才可以喔'); return !user; }

// 清掉舊留言存過的 IP：有人登入時執行，清完就不會再做事
let cleaning = false;
function cleanOldIPs() {
  if (!user || !loaded || cleaning) return;
  const old = items.filter(x => x.ip !== undefined);
  if (!old.length) return;
  cleaning = true;
  Promise.all(old.map(x => db.ref('messages').child(x.id).child('ip').remove().then(() => 1, () => 0)))
    .then(r => console.log('舊 IP 清除：' + r.filter(Boolean).length + ' / ' + r.length));
}

// ---- 寫留言 ----
AVATARS.forEach(a => {
  const b = el('button'); b.type = 'button'; b.setAttribute('aria-label', a); b.setAttribute('aria-pressed', a === avatar);
  const img = el('img'); img.src = 'images/' + a.toLowerCase() + '.png'; img.alt = ''; b.append(img);
  b.onclick = () => { avatar = a; [...$('avatars').children].forEach(x => x.setAttribute('aria-pressed', x === b)); };
  $('avatars').append(b);
});
STICKERS.forEach(s => {
  const b = el('button', '', s); b.type = 'button';
  b.onclick = () => { const m = $('message'); m.setRangeText(s, m.selectionStart, m.selectionEnd, 'end'); m.focus(); };
  $('stickers').append(b);
});
document.querySelectorAll('[data-name]').forEach(b => b.onclick = () => { $('nickname').value = b.dataset.name; });
$('nickname').value = store.get('nickname') || '';

$('form').onsubmit = e => {
  e.preventDefault();
  if (needLogin()) return;
  const message = $('message').value.trim(), nick = $('nickname').value.trim();
  if (!message) { toast('先寫點什麼吧'); $('message').focus(); return; }
  store.set('nickname', nick);
  $('submit-btn').disabled = true;
  db.ref('messages').push().set({
    name: (nick || user.displayName || '使用者').slice(0, 50), avatar, message, likes: 0, uid: user.uid, time: now()
  }).then(() => { $('message').value = ''; toast('留言送出了 💜'); }, failed('留言沒有送出'))
    .then(() => { $('submit-btn').disabled = false; });
};

// ---- 留言列表 ----
function makeCard(id) {
  const ref = db.ref('messages').child(id), root = el('article', 'card msg'), body = el('div');
  const name = el('b'), time = el('time'), who = el('div', 'who'), text = el('p', 'text'), acts = el('div', 'acts');
  who.append(name, time);
  const like = el('button', 'like'), reply = el('button'), del = el('button', '', '刪除');
  const box = el('div', 'replies'), list = el('div'), form = el('form'), input = el('input'), send = el('button', 'primary', '送出');
  box.hidden = true; input.maxLength = 1000; input.placeholder = '寫回覆'; input.setAttribute('aria-label', '寫回覆');
  form.append(input, send); box.append(list, form); acts.append(like, reply, del); body.append(who, text, acts, box);
  root.append(el('div', 'face'), body);
  reply.setAttribute('aria-expanded', 'false');
  reply.onclick = () => { box.hidden = !box.hidden; reply.setAttribute('aria-expanded', !box.hidden); };
  like.onclick = () => {
    if (needLogin()) return;
    const r = like.getBoundingClientRect(), p = el('div', 'pop', Math.random() > .5 ? '💜' : '💀');
    p.style.left = r.left + 'px'; p.style.top = r.top + 'px'; document.body.append(p); setTimeout(() => p.remove(), 900);
    ref.child('likes').set(firebase.database.ServerValue.increment(1)).catch(failed('愛心沒有送出'));
  };
  // 刪除要按兩次，不用跳出系統視窗
  let armed;
  del.onclick = () => {
    if (!armed) { del.textContent = '確定刪除？'; armed = setTimeout(() => { armed = null; del.textContent = '刪除'; }, 3500); return; }
    clearTimeout(armed); armed = null; del.textContent = '刪除';
    ref.remove().then(() => toast('刪掉了'), failed('刪除沒有成功'));
  };
  form.onsubmit = e => {
    e.preventDefault();
    const content = input.value.trim();
    if (!content || needLogin()) return;
    ref.child('replies').push().set({ content, time: now() }).then(() => { input.value = ''; }, failed('回覆沒有送出'));
  };
  let faceKey;
  return { root, update(x) {
    const nm = String(x.name || '匿名'), key = x.avatar + '|' + nm;
    name.textContent = nm; time.textContent = String(x.time || ''); text.textContent = String(x.message || '');
    if (key !== faceKey) {
      faceKey = key;
      const f = AVATARS.includes(x.avatar) ? el('img', 'face') : el('div', 'face', [...nm][0]);
      if (f.tagName === 'IMG') { f.src = 'images/' + x.avatar.toLowerCase() + '.png'; f.alt = ''; } else f.setAttribute('aria-hidden', 'true');
      root.firstChild.replaceWith(f);
    }
    like.textContent = '❤️ ' + (Number(x.likes) || 0); like.setAttribute('aria-label', '按愛心，目前 ' + (Number(x.likes) || 0) + ' 個');
    const rs = Object.values(x.replies || {});
    reply.textContent = '💬 回覆' + (rs.length ? ' ' + rs.length : '');
    list.replaceChildren(...rs.map(r => { const p = el('p', '', String(r.content || '') + ' '); p.append(el('small', '', String(r.time || ''))); return p; }));
    del.hidden = !(user && x.uid && user.uid === x.uid);
  } };
}
function render() {
  if (!loaded) return;
  const q = $('search').value.trim().toLowerCase(), seen = new Set();
  let shown = 0, prev = null;
  items.forEach(x => {
    let c = cards.get(x.id);
    if (!c) { c = makeCard(x.id); cards.set(x.id, c); }
    c.update(x); seen.add(x.id);
    c.root.hidden = !!q && !(x.name + ' ' + x.message + ' ' + Object.values(x.replies || {}).map(r => r.content).join(' ')).toLowerCase().includes(q);
    if (!c.root.hidden) shown++;
    const want = prev ? prev.nextSibling : $('messages').firstChild;
    if (want !== c.root) $('messages').insertBefore(c.root, want);
    prev = c.root;
  });
  cards.forEach((c, id) => { if (!seen.has(id)) { c.root.remove(); cards.delete(id); } });
  $('count').textContent = items.length ? items.length + ' 則' : '';
  $('status').hidden = shown > 0;
  $('status').textContent = items.length ? '找不到這個字，換一個試試。' : '還沒有人留言，來當第一個吧！';
}
$('search').oninput = render;
db.ref('messages').on('value', snap => {
  items = [];
  snap.forEach(c => { const v = c.val(); if (v && typeof v === 'object') items.unshift({ ...v, id: c.key }); });
  loaded = true; render(); cleanOldIPs();
}, err => { console.error(err); $('status').hidden = false; $('status').textContent = '留言載入不了，請重新整理看看。'; });

// ---- 背景顏色、音樂 ----
let theme = Math.max(0, THEMES.indexOf(store.get('kuromi-theme')));
const setTheme = () => { document.documentElement.dataset.theme = THEMES[theme]; };
setTheme();
$('theme-btn').onclick = () => { theme = (theme + 1) % THEMES.length; setTheme(); store.set('kuromi-theme', THEMES[theme]); };
$('music-btn').onclick = () => {
  const a = $('bg-music'), on = a.paused;
  if (on) a.play().catch(() => { $('music-btn').setAttribute('aria-pressed', 'false'); toast('音樂播不出來'); }); else a.pause();
  $('music-btn').setAttribute('aria-pressed', on); $('music-btn').textContent = on ? '⏸' : '🎵';
};
