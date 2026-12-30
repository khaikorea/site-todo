// 현장 사진 분류: 앱 안 카메라로 찍으면서 업체를 고르고, 업체별로 "업체 이름 글 → 사진들" 순서로 카톡에 보낸다.
// 사진은 이 폰의 IndexedDB(voiceTodoPhotos)에만 저장한다. 사진첩·서버에는 올리지 않는다. 할 일 데이터(localStorage)와는 따로다.
// photo = { id, at(찍은 시각 ms), cats:[업체 이름…], sent:{업체: 보낸 시각 ms}, blob(사진 JPEG), thumb(작은 JPEG) }
(function (root, factory) {
  var L = factory();
  if (typeof module === 'object' && module.exports) module.exports = L;
  else root.PhotoLogic = L;
})(this, function () {
  var UNK = '업체모름';
  var DEFAULT_CATS = []; // 업체 이름은 코드에 넣지 않는다 (공개 저장소). 폰에서 직접 넣는다
  var KEEP_MS = 3 * 86400000; // 보낸 뒤 3일

  // 업체 켜고 끄기. 업체모름은 다른 업체와 같이 켜지지 않는다
  function toggleCat(cats, c) {
    var on = cats.indexOf(c) >= 0;
    if (on) return cats.filter(function (x) { return x !== c; });
    if (c === UNK) return [UNK];
    return cats.filter(function (x) { return x !== UNK; }).concat([c]);
  }
  // 업체를 바꾼 뒤: 빠진 업체의 보냄 기록은 지우고, 업체가 하나도 없으면 업체모름
  function setCats(p, cats) {
    p.cats = cats.length ? cats.slice() : [UNK];
    var s = {};
    Object.keys(p.sent || {}).forEach(function (k) { if (p.cats.indexOf(k) >= 0) s[k] = p.sent[k]; });
    p.sent = s;
    return p;
  }
  function isSent(p, c) { return !!p.sent && typeof p.sent[c] === 'number'; }
  // 모든 업체에 보낸 사진만 지울 시각이 있다: 마지막으로 보낸 때 + 3일
  function deleteAt(p) {
    if (!p.cats.length || !p.cats.every(function (c) { return isSent(p, c); })) return null;
    return Math.max.apply(null, p.cats.map(function (c) { return p.sent[c]; })) + KEEP_MS;
  }
  function expired(photos, now) { return photos.filter(function (p) { var d = deleteAt(p); return d !== null && d <= now; }).map(function (p) { return p.id; }); }

  // 업체별 묶음. order = 업체 버튼 순서, 목록에 없는 업체(지운 업체)는 뒤에, 업체모름은 맨 끝
  function groups(photos, order) {
    var names = order.filter(function (c) { return c !== UNK; });
    photos.forEach(function (p) { p.cats.forEach(function (c) { if (c !== UNK && names.indexOf(c) < 0) names.push(c); }); });
    names.push(UNK);
    var byAt = function (a, b) { return a.at - b.at; };
    var open = [], sent = [];
    names.forEach(function (c) {
      var mine = photos.filter(function (p) { return p.cats.indexOf(c) >= 0; }).sort(byAt);
      var u = mine.filter(function (p) { return !isSent(p, c); });
      var s = mine.filter(function (p) { return isSent(p, c); });
      if (u.length) open.push({ cat: c, photos: u });
      if (s.length) sent.push({ cat: c, photos: s, sentAt: Math.max.apply(null, s.map(function (p) { return p.sent[c]; })) });
    });
    return { open: open, sent: sent };
  }
  // 업체 이름 바꾸기: 사진의 업체와 보냄 기록도 옮긴다. 이미 있는 업체로 바꾸면 합친다
  // (합칠 때 두 업체 모두 보낸 사진만 보냄으로 남김). 바뀐 사진 목록을 돌려준다
  function renameCat(photos, from, to) {
    var out = [];
    photos.forEach(function (p) {
      if (p.cats.indexOf(from) < 0) return;
      var had = p.cats.indexOf(to) >= 0, sent = p.sent || {};
      var both = had ? (isSent(p, from) && isSent(p, to) ? Math.max(sent[from], sent[to]) : null) : (isSent(p, from) ? sent[from] : null);
      var cats = []; p.cats.forEach(function (c) { var n = c === from ? to : c; if (cats.indexOf(n) < 0) cats.push(n); });
      p.cats = cats;
      delete sent[from]; delete sent[to];
      if (both !== null) sent[to] = both;
      p.sent = sent;
      out.push(p);
    });
    return out;
  }
  function catsFromPhotos(photos) {
    var out = [];
    photos.slice().sort(function (a, b) { return a.at - b.at; }).forEach(function (p) { p.cats.forEach(function (c) { if (c !== UNK && out.indexOf(c) < 0) out.push(c); }); });
    return out;
  }
  function markSent(photos, c, now) { photos.forEach(function (p) { if (p.cats.indexOf(c) >= 0) { p.sent = p.sent || {}; p.sent[c] = now; } }); }
  function unmarkSent(photos, c) { photos.forEach(function (p) { if (p.sent) delete p.sent[c]; }); }
  // 카톡으로 먼저 보내는 글: 업체 이름, 덧붙일 말이 있으면 "업체 - 덧붙일 말"
  function shareText(c, extra) { var x = String(extra || '').replace(/\s+/g, ' ').trim(); return x ? c + ' - ' + x : c; }
  // 공유할 파일 묶음 나누기: canShare가 허락하는 만큼씩 (폰마다 장수·용량 한도가 다름)
  function batches(files, ok, max) {
    var out = [], cur = [];
    files.forEach(function (f) {
      var t = cur.concat([f]);
      if (cur.length && (t.length > max || !ok(t))) { out.push(cur); cur = [f]; } else cur = t;
    });
    if (cur.length) out.push(cur);
    return out;
  }
  function fileName(c, at, i) {
    var d = new Date(at), z = function (n) { return (n < 10 ? '0' : '') + n; };
    return String(c).replace(/[\\\/:*?"<>|]/g, '_') + '_' + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '_' + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds()) + '_' + (i + 1) + '.jpg';
  }
  // ---------- 흔들림 판별 ----------
  // 회색 값(gray, 가로 w, 세로 h)을 반으로·4분의 1로 줄여 가로/세로 방향 잔무늬 세기를 비교한다.
  // 흔들린 사진은 작게 줄였을 때보다 크게 볼 때 잔무늬가 훨씬 약하다(비율이 낮다).
  // 방향별로 보는 이유: 한쪽으로 흔들리면 그 방향 잔무늬만 사라진다. 무늬가 거의 없는 방향(벽 등)은 판단하지 않는다.
  var BLUR_RATIO = 0.2, MIN_TEX = 8;
  function halve(g, w, h) {
    var W = w >> 1, H = h >> 1, o = new Float32Array(W * H);
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) { var i = 2 * y * w + 2 * x; o[y * W + x] = (g[i] + g[i + 1] + g[i + w] + g[i + w + 1]) / 4; }
    return { g: o, w: W, h: H };
  }
  function dirVar(m, horiz) {
    var g = m.g, w = m.w, h = m.h, st = horiz ? 1 : w, s = 0, s2 = 0, n = 0;
    for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) { var i = y * w + x, l = g[i - st] + g[i + st] - 2 * g[i]; s += l; s2 += l * l; n++; }
    if (!n) return 0;
    var mean = s / n; return s2 / n - mean * mean;
  }
  // 돌려줌: { score: 0~1쯤(낮을수록 흐림, 판단 못 하면 null), blurry: true/false }
  function blurCheck(gray, w, h) {
    var a = halve(gray, w, h), b = halve(a.g, a.w, a.h), r = [];
    [true, false].forEach(function (hz) { var vb = dirVar(b, hz); if (vb >= MIN_TEX) r.push(dirVar(a, hz) / vb); });
    if (!r.length) return { score: null, blurry: false };
    var sc = Math.min.apply(null, r);
    return { score: sc, blurry: sc < BLUR_RATIO };
  }

  // 날짜 표시: 오늘(12/12 토), 어제(12/11 금), 그저께(12/10 목), 그 전은 12/9 수
  var WD = ['일', '월', '화', '수', '목', '금', '토'];
  function dayStart(t) { var d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function dayLabel(t, now) {
    var d = new Date(t), md = (d.getMonth() + 1) + '/' + d.getDate() + ' ' + WD[d.getDay()];
    var diff = Math.round((dayStart(now) - dayStart(t)) / 86400000);
    var w = diff === 0 ? '오늘' : diff === 1 ? '어제' : diff === 2 ? '그저께' : '';
    return w ? w + '(' + md + ')' : md;
  }
  // 묶음의 날짜: 하루면 그날, 여러 날이면 첫날~마지막날
  function dateSpan(ps, now) {
    var ts = ps.map(function (p) { return p.at; }).filter(function (t) { return typeof t === 'number' && t > 0; });
    if (!ts.length) return '';
    var a = Math.min.apply(null, ts), b = Math.max.apply(null, ts);
    if (dayStart(a) === dayStart(b)) return dayLabel(b, now);
    return dayLabel(a, now) + '~' + dayLabel(b, now);
  }
  return { dayLabel: dayLabel, dateSpan: dateSpan, blurCheck: blurCheck, UNK: UNK, DEFAULT_CATS: DEFAULT_CATS, KEEP_MS: KEEP_MS, toggleCat: toggleCat, setCats: setCats, isSent: isSent, deleteAt: deleteAt,
    expired: expired, groups: groups, renameCat: renameCat, catsFromPhotos: catsFromPhotos, markSent: markSent, unmarkSent: unmarkSent, shareText: shareText, batches: batches, fileName: fileName };
});

// ---------- 화면 (브라우저에서만) ----------
(function () {
  if (typeof document === 'undefined') return;
  var L = window.PhotoLogic, UNK = L.UNK;
  var $ = function (id) { return document.getElementById(id); };
  var CATS_KEY = 'voiceTodo.photoCats', SEL_KEY = 'voiceTodo.photoSel';
  var MAX_SIDE = 2560, THUMB = 240, QUALITY = 0.85, MAX_BATCH = 10;
  var show = function () {};
  var photos = [], loaded = false, urls = [];

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function openDlg(id) { var d = $(id); if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  function closeDlg(id) { var d = $(id); if (d.close) d.close(); else d.removeAttribute('open'); }
  function catList() {
    var c = null;
    try { c = JSON.parse(localStorage.getItem(CATS_KEY)); } catch (e) {}
    if (!Array.isArray(c)) c = L.DEFAULT_CATS.slice();
    return c.filter(function (x) { return typeof x === 'string' && x && x !== UNK; });
  }
  function saveCats(c) {
    localStorage.setItem(CATS_KEY, JSON.stringify(c));
    try { window.dispatchEvent(new CustomEvent('voicetodo:cats')); } catch (e) {} // 빌려준 자재/공구의 업체 버튼도 같이 바뀌게
  }
  function selCats() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(SEL_KEY)); } catch (e) {}
    var all = catList().concat([UNK]);
    s = Array.isArray(s) ? s.filter(function (x) { return all.indexOf(x) >= 0; }) : [];
    return s;
  }
  function saveSel(s) { localStorage.setItem(SEL_KEY, JSON.stringify(s)); }

  // ---------- IndexedDB ----------
  var dbp = null;
  function db() {
    if (!dbp) dbp = new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('noidb')); return; }
      var r = indexedDB.open('voiceTodoPhotos', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('photos', { keyPath: 'id' }); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction('photos', mode), st = t.objectStore('photos'), out = fn(st);
        t.oncomplete = function () { res(out && out.result !== undefined ? out.result : undefined); };
        t.onerror = t.onabort = function () { rej(t.error); };
      });
    });
  }
  function putP(p) { return tx('readwrite', function (st) { st.put(p); }); }
  function putAll(ps) { return tx('readwrite', function (st) { ps.forEach(function (p) { st.put(p); }); }); }
  function delIds(ids) { return tx('readwrite', function (st) { ids.forEach(function (id) { st.delete(id); }); }); }
  function getAll() { return tx('readonly', function (st) { return st.getAll(); }); }

  function load() {
    return getAll().then(function (all) {
      photos = (all || []).filter(function (p) { return p && p.id && Array.isArray(p.cats); });
      // 업체 목록을 저장한 적이 없으면(예전 버전) 이미 찍은 사진의 업체로 만든다
      if (localStorage.getItem(CATS_KEY) === null) saveCats(L.catsFromPhotos(photos));
      var old = L.expired(photos, Date.now());
      if (old.length) { photos = photos.filter(function (p) { return old.indexOf(p.id) < 0; }); return delIds(old); }
    }).then(function () { loaded = true; }, function () { loaded = true; show('사진 저장소를 열지 못했습니다. 크롬을 최신으로 해 주세요.', true); });
  }

  // ---------- 그리기 ----------
  function freeUrls() { urls.forEach(function (u) { URL.revokeObjectURL(u); }); urls = []; }
  function url(b) { var u = URL.createObjectURL(b); urls.push(u); return u; }
  function thumbEl(p, cat) {
    var b = el('button', 'ph-th'); b.type = 'button';
    var img = el('img'); img.alt = ''; img.loading = 'lazy'; img.src = url(p.thumb || p.blob); b.appendChild(img);
    var others = p.cats.filter(function (c) { return c !== cat; });
    if (others.length) b.appendChild(el('span', 'ph-multi', '+' + others.join('·')));
    if (p.blurry) b.appendChild(el('span', 'ph-blur', '흔들림'));
    b.addEventListener('click', function () { openViewer(p.id); });
    return b;
  }
  // 업체명 아래 작은 줄에 날짜·장수
  function headEl(gr) {
    var box = el('div', 'ph-gl'), sub = el('div', 'ph-meta');
    box.appendChild(el('span', 'ph-name', gr.cat));
    var d = L.dateSpan(gr.photos, Date.now());
    if (d) sub.appendChild(el('span', 'ph-date', d));
    sub.appendChild(el('span', 'ph-cnt', gr.photos.length + '장'));
    box.appendChild(sub);
    return box;
  }
  function render() {
    if (!loaded) { load().then(render); return; }
    // 앱을 켜 둔 채로 며칠 지나도 3일 지난 보낸 사진을 지운다
    var old = L.expired(photos, Date.now());
    if (old.length) { photos = photos.filter(function (p) { return old.indexOf(p.id) < 0; }); delIds(old).catch(function () {}); }
    var g = L.groups(photos, catList());
    freeUrls();
    var box = $('photoGroups'); box.textContent = '';
    g.open.forEach(function (gr) {
      var sec = el('section', 'ph-grp' + (gr.cat === UNK ? ' unk' : ''));
      var h = el('div', 'ph-gh');
      h.appendChild(headEl(gr));
      var kb = el('button', 'ph-kbtn', '카톡 보내기'); kb.type = 'button';
      kb.addEventListener('click', function () { openSend(gr.cat); });
      h.appendChild(kb);
      sec.appendChild(h);
      var th = el('div', 'ph-thumbs');
      gr.photos.forEach(function (p) { th.appendChild(thumbEl(p, gr.cat)); });
      sec.appendChild(th);
      if (gr.cat === UNK) sec.appendChild(el('p', 'ph-hint', '이대로 보내도 되고, 사진을 눌러 업체를 정하면 그 업체로 옮겨집니다.'));
      box.appendChild(sec);
    });
    $('photoEmpty').hidden = g.open.length > 0;
    var sb = $('photoSent'); sb.textContent = '';
    g.sent.forEach(function (gr) {
      var sec = el('section', 'ph-grp sent');
      var h = el('div', 'ph-gh');
      h.appendChild(headEl(gr));
      h.appendChild(el('span', 'ph-sentTag', '카톡으로 넘김'));
      var ub = el('button', 'ph-undo', '보냄 취소'); ub.type = 'button';
      ub.addEventListener('click', function () {
        L.unmarkSent(gr.photos, gr.cat);
        putAll(gr.photos).then(render, saveErr);
      });
      h.appendChild(ub);
      sec.appendChild(h);
      var th = el('div', 'ph-thumbs');
      gr.photos.forEach(function (p) { th.appendChild(thumbEl(p, gr.cat)); });
      sec.appendChild(th);
      sb.appendChild(sec);
    });
    $('photoSentWrap').hidden = !g.sent.length;
    if (onCount) onCount(photos.filter(function (p) { return p.cats.some(function (c) { return !L.isSent(p, c); }); }).length);
  }
  var onCount = null;
  function saveErr() { show('사진을 저장하지 못했습니다. 폰 저장 공간을 확인해 주세요.', true); }

  // ---------- 업체 칩 ----------
  function chipRow(box, active, onToggle, dark) {
    box.textContent = '';
    catList().concat([UNK]).forEach(function (c) {
      var b = el('button', 'ph-chip' + (active.indexOf(c) >= 0 ? ' on' : ''), c); b.type = 'button';
      b.setAttribute('aria-pressed', active.indexOf(c) >= 0 ? 'true' : 'false');
      b.addEventListener('click', function () { onToggle(c); });
      box.appendChild(b);
    });
    var add = el('button', 'ph-chip add', '+ 직접입력'); add.type = 'button';
    add.addEventListener('click', function () { openCatDlg(function (name) { onToggle(name, true); }); });
    box.appendChild(add);
  }

  // 직접입력: 새 업체 이름 넣기 + 넣었던 업체 지우기
  var catDone = null;
  function openCatDlg(done) {
    catDone = done;
    $('catInput').value = '';
    drawCatList();
    openDlg('catDlg');
    setTimeout(function () { $('catInput').focus(); }, 50);
  }
  function drawCatList() {
    var box = $('catList'); box.textContent = '';
    catList().forEach(function (c) {
      var row = el('div', 'ph-catRow');
      row.appendChild(el('span', 'grow', c));
      var rn = el('button', 'linkBtn', '이름 바꾸기'); rn.type = 'button';
      rn.addEventListener('click', function () { renameUI(c); });
      row.appendChild(rn);
      var x = el('button', 'linkBtn', '지우기'); x.type = 'button';
      x.addEventListener('click', function () {
        if (!confirm('"' + c + '" 업체 버튼을 지울까요?\n이미 찍은 사진은 그대로 남습니다.')) return;
        saveCats(catList().filter(function (y) { return y !== c; }));
        saveSel(selCats());
        drawCatList(); refreshChips();
      });
      row.appendChild(x);
      box.appendChild(row);
    });
  }
  function cleanName(v) { return String(v || '').replace(/\s+/g, ' ').trim().slice(0, 20); }
  function renameUI(c) {
    var v = prompt('"' + c + '"의 새 이름', c);
    if (v === null) return;
    var to = cleanName(v);
    if (!to || to === c) return;
    if (to === UNK) { alert('"' + UNK + '"으로는 바꿀 수 없습니다.'); return; }
    var list = catList(), merge = list.indexOf(to) >= 0;
    if (merge && !confirm('"' + to + '" 업체가 이미 있습니다. 합칠까요?')) return;
    var sel = selCats(); // 목록을 바꾸기 전에 읽어야 바꾼 업체의 선택이 유지된다
    list = merge ? list.filter(function (y) { return y !== c; }) : list.map(function (y) { return y === c ? to : y; });
    saveCats(list);
    saveSel(sel.map(function (y) { return y === c ? to : y; }).filter(function (y, i, a) { return a.indexOf(y) === i; }));
    pickSel = pickSel.map(function (y) { return y === c ? to : y; }).filter(function (y, i, a) { return a.indexOf(y) === i; });
    try { window.dispatchEvent(new CustomEvent('voicetodo:catrename', { detail: { from: c, to: to } })); } catch (e) {} // 빌려준 기록의 업체 이름도 같이
    var changed = L.renameCat(photos, c, to);
    (changed.length ? putAll(changed) : Promise.resolve()).then(function () { drawCatList(); refreshChips(); render(); }, saveErr);
  }
  function addCat() {
    var name = cleanName($('catInput').value);
    if (!name) { $('catInput').focus(); return; }
    var c = catList();
    if (name !== UNK && c.indexOf(name) < 0) { c.push(name); saveCats(c); }
    var d = catDone;
    if (!d) { $('catInput').value = ''; drawCatList(); refreshChips(); return; } // 업체 편집에서 넣음: 창은 그대로
    catDone = null; closeDlg('catDlg');
    d(name);
  }

  // ---------- 카메라 ----------
  var stream = null, track = null, imgCap = null, camCount = 0, useFile = false, msgTimer = null;
  var shots = [], MAX_PENDING = 2; // 저장 중인 사진 (한 번에 2장까지만)
  var procQ = Promise.resolve();   // 큰 사진 줄이기는 한 장씩 차례로 (메모리 보호)
  function enqueue(fn) { var r = procQ.then(fn); procQ = r.catch(function () {}); return r; }
  function camSel() { return selCats(); }
  function drawShut() { $('camShut').disabled = !camSel().length || !stream || shots.length >= MAX_PENDING; }
  function drawCamTop() {
    clearTimeout(msgTimer);
    var s = camSel(), t = $('camTo');
    t.classList.remove('err'); t.textContent = '';
    if (s.length) { t.appendChild(document.createTextNode('지금 찍는 사진 → ')); t.appendChild(el('b', '', s.join(' · '))); }
    else t.textContent = '업체를 하나 이상 골라 주세요';
    drawShut();
  }
  // 카메라가 열려 있으면 알림줄이 가려지므로 카메라 위쪽 줄에 띄운다
  function notify(m) {
    if ($('cam').hidden) { show(m, true); return; }
    var t = $('camTo'); t.textContent = m; t.classList.add('err');
    clearTimeout(msgTimer); msgTimer = setTimeout(drawCamTop, 4000);
  }
  function refreshChips() {
    if (pickFiles && $('impDlg').open) drawPick();
    if (!$('cam').hidden) { chipRow($('camChips'), camSel(), camToggle); drawCamTop(); }
    if ($('shootDlg').open) drawShoot();
    if (viewing) drawViewerChips();
  }
  function camToggle(c, forceOn) {
    var s = camSel();
    s = forceOn && s.indexOf(c) >= 0 ? s : L.toggleCat(s, c);
    saveSel(s); refreshChips();
  }
  function settle() { return Promise.all(shots.map(function (j) { return j.catch(function () {}); })); }
  function openCam() {
    if (!$('cam').hidden) return;
    if (!camSel().length) saveSel([catList()[0] || UNK]);
    if (useFile || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { fileFallback(); return; }
    if (shots.length) { settle().then(openCam); return; } // 방금 닫은 카메라의 저장이 끝나면 연다
    camCount = 0; $('camN').textContent = '';
    var last = $('camLast');
    if (last.dataset.u) { URL.revokeObjectURL(last.dataset.u); delete last.dataset.u; }
    last.style.backgroundImage = ''; last.hidden = true;
    $('cam').hidden = false; document.body.classList.add('camOn');
    motion.t = 0; window.addEventListener('devicemotion', onMotion); // 카메라가 열려 있을 때만 센서를 본다
    try { history.pushState({ cam: 1 }, ''); } catch (e) {} // 폰의 뒤로 버튼 = 카메라 닫기
    chipRow($('camChips'), camSel(), camToggle); drawCamTop();
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 4032 }, height: { ideal: 3024 } } })
      .then(function (s) {
        if ($('cam').hidden || stream) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
        stream = s; track = s.getVideoTracks()[0];
        imgCap = null;
        try { if (window.ImageCapture) imgCap = new ImageCapture(track); } catch (e) { imgCap = null; }
        var v = $('camVideo'); v.srcObject = s; v.play().catch(function () {});
        drawShut();
      }).catch(function (e) {
        closeCam();
        if (e && e.name === 'NotAllowedError') show('카메라 사용을 허락해 주세요. 크롬 주소창 왼쪽 아이콘 → 권한 → 카메라.', true);
        else { useFile = true; show('앱 안 카메라를 열 수 없습니다. "사진 찍기"를 다시 누르면 폰 기본 카메라로 한 장씩 찍습니다.', true); }
      });
  }
  function stopStream() {
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null; track = null; imgCap = null;
    $('camVideo').srcObject = null;
  }
  // 화면은 바로 닫고, 찍는 중인 사진이 다 저장된 뒤에 카메라를 끈다
  function closeCam() {
    if ($('cam').hidden) return;
    $('cam').hidden = true; document.body.classList.remove('camOn');
    stopWaiting();
    if (history.state && history.state.cam) { try { history.back(); } catch (e) {} }
    settle().then(function () { if ($('cam').hidden) { stopStream(); window.removeEventListener('devicemotion', onMotion); } render(); });
  }
  // 앱 안 카메라를 못 쓰면 폰 기본 카메라로 한 장씩
  function fileFallback() { $('camFile').value = ''; $('camFile').click(); }
  function grab() {
    var v = $('camVideo');
    var fromVideo = function () {
      if (!v.videoWidth) return Promise.reject(new Error('novideo'));
      var c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      return Promise.resolve(c);
    };
    if (imgCap && imgCap.takePhoto) return imgCap.takePhoto().then(function (b) { return b; }, fromVideo);
    return fromVideo();
  }
  // 사진(Blob 또는 canvas)을 긴 변 MAX_SIDE로 줄인 JPEG + 미리보기
  // 고화소 사진을 원본 크기로 풀면 메모리가 모자라므로, 풀 때부터 가로 MAX_SIDE로 줄인다
  function toImageSource(src) {
    if (src instanceof HTMLCanvasElement) return Promise.resolve(src);
    if (window.createImageBitmap) {
      // 3MB 넘는(고화소) 사진만 풀 때 줄인다. 작은 사진은 키우지 않도록 그대로
      var opt = src.size > 3e6 ? { imageOrientation: 'from-image', resizeWidth: MAX_SIDE, resizeQuality: 'high' } : { imageOrientation: 'from-image' };
      return createImageBitmap(src, opt).catch(function () { return createImageBitmap(src); });
    }
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(src), i = new Image();
      i.onload = function () { URL.revokeObjectURL(u); res(i); };
      i.onerror = function (e) { URL.revokeObjectURL(u); rej(e); };
      i.src = u;
    });
  }
  function scaleTo(srcImg, max, q) {
    var w = srcImg.width, h = srcImg.height, k = Math.min(1, max / Math.max(w, h));
    var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(srcImg, 0, 0, c.width, c.height);
    return new Promise(function (res, rej) { c.toBlob(function (b) { if (b) res(b); else rej(new Error('blob')); }, 'image/jpeg', q); });
  }
  // 긴 변 800px로 줄인 회색 값으로 흔들림 판별 (실패해도 사진 저장은 그대로)
  var BLUR_SIDE = 800;
  function sharpness(img) {
    try {
      var k = Math.min(1, BLUR_SIDE / Math.max(img.width, img.height));
      var w = Math.round(img.width * k), h = Math.round(img.height * k);
      var c = document.createElement('canvas'); c.width = w; c.height = h;
      var x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h);
      var d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
      for (var i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
      return L.blurCheck(g, w, h);
    } catch (e) { return { score: null, blurry: false }; }
  }
  function storeShot(src, cats, at, shaky) {
    return enqueue(function () {
      return toImageSource(src).then(function (img) {
        return scaleTo(img, MAX_SIDE, QUALITY).then(function (big) {
          return scaleTo(img, THUMB, 0.7).then(function (small) { return [big, small]; });
        }).then(function (r) {
          var bc = sharpness(img);
          if (img.close) img.close();
          var p = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), at: at || Date.now(), cats: cats.slice(), sent: {}, blob: r[0], thumb: r[1], blurry: !!shaky || bc.blurry };
          return putP(p).then(function () { photos.push(p); return p; });
        }, function (e) { if (img.close) img.close(); throw e; });
      });
    });
  }
  // ---------- 멈추면 찍기 ----------
  // 셔터를 누르면 폰 흔들림 센서(자이로)를 보고, 손이 멈춘 순간 찍는다. 최대 STILL_MAX ms 기다린다.
  // 센서가 없거나 값이 안 오면 바로 찍는다
  // 찍는 동안(셔터~사진 받기) 회전이 SHAKE_DEG(도/초)를 넘으면 흔들림으로 본다 — 장면과 상관없이 가장 믿을 만한 신호
  var STILL_DEG = 15, STILL_N = 2, STILL_MAX = 600, SHAKE_DEG = 25, motion = { t: 0, v: 0 }, waiters = [], peaks = [], PEAK_MS = 300;
  var BLUR_MSG = '방금 사진이 흔들린 것 같습니다. 한 장 더 찍어 주세요.';
  function onMotion(e) {
    var r = e.rotationRate; if (!r || r.alpha === null) return;
    motion.t = Date.now();
    motion.v = Math.sqrt((r.alpha || 0) * (r.alpha || 0) + (r.beta || 0) * (r.beta || 0) + (r.gamma || 0) * (r.gamma || 0));
    peaks.forEach(function (k) { if (motion.v > k.v) k.v = motion.v; });
    waiters.slice().forEach(function (f) { f(); });
  }
  // 기다리는 셔터마다 따로 센서를 본다 (빠르게 두 번 눌러도 서로 방해하지 않음)
  function whenStill() {
    if ($('cam').hidden || !motion.t || Date.now() - motion.t > 500) return Promise.resolve();
    return new Promise(function (res) {
      var calm = 0, done = false, tm;
      var w = function (force) {
        if (done) return;
        if (force !== true) { calm = motion.v < STILL_DEG ? calm + 1 : 0; if (calm < STILL_N) return; }
        done = true; clearTimeout(tm);
        waiters = waiters.filter(function (x) { return x !== w; });
        if (!waiters.length) $('camShut').classList.remove('wait');
        res();
      };
      tm = setTimeout(function () { w(true); }, STILL_MAX);
      waiters.push(w);
      $('camShut').classList.add('wait');
    });
  }
  // 카메라를 닫으면 기다리지 말고 바로 찍는다 (폰을 내리기 전에)
  function stopWaiting() { waiters.slice().forEach(function (w) { w(true); }); }
  function shoot() {
    var cats = camSel();
    if (!cats.length || !stream || shots.length >= MAX_PENDING) return;
    var job = whenStill().then(function () {
      var f = $('camFlash'); f.classList.add('on');
      requestAnimationFrame(function () { requestAnimationFrame(function () { f.classList.remove('on'); }); });
      var live = motion.t && Date.now() - motion.t < 500, pk = { v: live ? motion.v : 0 };
      if (live) peaks.push(pk);
      // 셔터 직후 PEAK_MS 동안만 잰다 (찍고 폰을 내리는 동작은 빼려고)
      var stop = function () { peaks = peaks.filter(function (k) { return k !== pk; }); };
      setTimeout(stop, PEAK_MS);
      return grab().then(function (src) { stop(); return { src: src, shaky: live && pk.v >= SHAKE_DEG }; }, function (e) { stop(); throw e; });
    }).then(function (r) { return storeShot(r.src, cats, 0, r.shaky); });
    shots.push(job); drawShut();
    job.then(function (p) {
      camCount++; $('camN').textContent = '이번 ' + camCount + '장';
      var u = URL.createObjectURL(p.thumb), last = $('camLast');
      if (last.dataset.u) URL.revokeObjectURL(last.dataset.u);
      last.dataset.u = u; last.style.backgroundImage = 'url(' + u + ')'; last.hidden = false;
      last.classList.toggle('blur', !!p.blurry);
      if (p.blurry) notify(BLUR_MSG);
      else if ($('camTo').textContent === BLUR_MSG) drawCamTop(); // 다시 찍은 사진이 괜찮으면 경고를 내린다
    }, function () { notify('사진을 저장하지 못했습니다. 다시 찍어 주세요.'); })
      .then(function () { shots = shots.filter(function (x) { return x !== job; }); drawShut(); });
  }

  // ---------- 폰 기본 카메라로 찍기 ("사진 찍기" 버튼) ----------
  // 업체를 고르고 → 폰 카메라로 찍고 "확인" → 고른 업체로 앱에 저장. 창은 열려 있어 이어서 찍을 수 있다
  // (위의 앱 안 카메라 openCam은 지금 버튼에 연결되어 있지 않다. 폰에서 새 방식을 확인할 때까지 남겨 둔다)
  var shootN = 0, shootBad = 0, shootNote = '', shootBlur = false, shootUrl = null, saving = 0, camOut = false;
  // 카메라가 떠 있거나 저장 중인 동안 표시를 남긴다. 그 사이 폰이 앱을 꺼 버리면 다음에 열 때 알려 준다
  var OUT_KEY = 'voiceTodo.photoOut';
  function markOut() {
    try { if (camOut || saving) localStorage.setItem(OUT_KEY, '1'); else localStorage.removeItem(OUT_KEY); } catch (e) {}
  }
  function camBack() { if (camOut) { camOut = false; markOut(); } }
  function freeShootUrl() { if (shootUrl) { URL.revokeObjectURL(shootUrl); shootUrl = null; } }
  function openShoot() {
    if (!camSel().length) saveSel([catList()[0] || UNK]);
    shootN = 0; shootBad = 0; shootNote = ''; shootBlur = false; freeShootUrl();
    $('shootLast').hidden = true;
    drawShoot(); openDlg('shootDlg');
  }
  function drawShoot() {
    var s = camSel(), to = $('shootTo'), m = $('shootMsg');
    chipRow($('shootChips'), s, camToggle);
    to.textContent = s.length ? '지금 찍는 사진 → ' : '';
    if (s.length) to.appendChild(el('b', '', s.join(' · ')));
    $('shootGo').disabled = !s.length;
    $('shootGo').textContent = !s.length ? '업체를 골라 주세요' : shootN ? '한 장 더 찍기' : '카메라 열기';
    m.textContent = saving ? '저장하는 중…' : shootNote;
    m.classList.toggle('err', !saving && shootBlur);
    $('shootLast').classList.toggle('blur', shootBlur);
    // 저장하지 못한 장수는 창을 닫을 때까지 남긴다 (다음 사진이 저장돼도 지우지 않는다)
    $('shootBad').hidden = !shootBad;
    $('shootBad').textContent = shootBad ? '⚠ ' + shootBad + '장은 저장하지 못했습니다. 다시 찍어 주세요. 계속 안 되면 폰 저장 공간을 확인해 주세요.' : '';
  }
  function shootCam() { camOut = true; markOut(); fileFallback(); }
  function onShot() {
    var f = this.files && this.files[0];
    camOut = false; markOut();
    if (!f) return; // 찍지 않고 돌아옴
    var cats = camSel(); if (!cats.length) cats = [UNK];
    saving++; markOut(); drawShoot();
    storeShot(f, cats).then(function (p) {
      saving--; markOut(); render();
      var m = cats.join(' · ') + '에 저장했습니다.';
      if (!$('shootDlg').open) { show(shootBad ? shootBad + '장은 저장하지 못했습니다. 다시 찍어 주세요.' : m, !!shootBad); return; }
      shootN++; freeShootUrl();
      shootUrl = URL.createObjectURL(p.thumb);
      var last = $('shootLast'); last.style.backgroundImage = 'url(' + shootUrl + ')'; last.hidden = false;
      shootBlur = !!p.blurry;
      shootNote = '이번 ' + shootN + '장 · ' + m + (p.blurry ? ' 흔들린 것 같습니다. 한 장 더 찍어 주세요.' : '');
      drawShoot();
    }, function () {
      saving--; markOut();
      shootBad++;
      if ($('shootDlg').open) drawShoot();
      else show('사진을 저장하지 못했습니다. 다시 찍어 주세요. 계속 안 되면 폰 저장 공간을 확인해 주세요.', true);
    });
  }

  // ---------- 사진 한 장 ----------
  var viewing = null, viewUrl = null;
  function findP(id) { return photos.filter(function (p) { return p.id === id; })[0]; }
  function openViewer(id) {
    var p = findP(id); if (!p) return;
    viewing = id;
    if (viewUrl) URL.revokeObjectURL(viewUrl);
    viewUrl = URL.createObjectURL(p.blob);
    $('pvImg').src = viewUrl;
    var d = new Date(p.at);
    $('pvTime').textContent = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + d.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' }) + (p.blurry ? ' · ⚠ 흔들린 것 같음' : '') + ' · 이 사진이 들어갈 업체';
    drawViewerChips();
    openDlg('photoDlg');
  }
  function drawViewerChips() {
    var p = findP(viewing); if (!p) return;
    chipRow($('pvChips'), p.cats, function (c, forceOn) {
      var next = forceOn && p.cats.indexOf(c) >= 0 ? p.cats : L.toggleCat(p.cats, c);
      L.setCats(p, next);
      putP(p).then(function () { drawViewerChips(); render(); }, saveErr);
    });
  }
  function closeViewer() {
    viewing = null;
    if (viewUrl) { URL.revokeObjectURL(viewUrl); viewUrl = null; }
    $('pvImg').removeAttribute('src');
  }

  // ---------- 카톡 보내기 (① 업체 이름 글 → ② 사진) ----------
  // 사진은 묶음을 넘길 때마다 바로 "보냄"으로 저장한다 (중간에 닫아도 같은 사진을 두 번 보내지 않게)
  var sending = null; // { cat, batches:[[{p,f}]], textDone(보낸 글), textSkip(사진만), extra(덧붙일 말), done:[bool], n }
  function openSend(cat) {
    var g = L.groups(photos, catList()).open.filter(function (x) { return x.cat === cat; })[0];
    if (!g) return;
    if (!navigator.share) { show('이 브라우저는 공유 기능이 없습니다. 크롬에서 열어 주세요.', true); return; }
    var items = g.photos.map(function (p, i) { return { p: p, f: new File([p.blob], L.fileName(cat, p.at, i), { type: 'image/jpeg' }) }; });
    if (!canFiles(items.slice(0, 1))) { show('이 폰에서는 사진 공유가 안 됩니다. 크롬을 최신으로 해 주세요.', true); return; }
    sending = { cat: cat, batches: L.batches(items, canFiles, MAX_BATCH), textDone: '', textSkip: false, extra: '', done: [], n: items.length };
    $('sendTitle').textContent = cat + ' 사진 보내기';
    drawSend();
    openDlg('sendDlg');
  }
  function canFiles(xs) { return !navigator.canShare || navigator.canShare({ files: xs.map(function (x) { return x.f; }) }); }
  function stepEl(no, label, sub, state, onGo, goLabel) {
    var r = el('div', 'ph-step ' + state);
    r.appendChild(el('span', 'ph-no', state === 'ok' ? '✓' : String(no)));
    var t = el('span', 'ph-tx', label); if (sub) t.appendChild(el('small', '', sub)); r.appendChild(t);
    if (state === 'ok') r.appendChild(el('span', 'ph-okm', '넘김'));
    else { var b = el('button', 'ph-go', goLabel); b.type = 'button'; b.disabled = state !== 'cur'; b.addEventListener('click', onGo); r.appendChild(b); }
    return r;
  }
  function drawSend() {
    var s = sending, box = $('sendSteps'); box.textContent = '';
    var sendText = function () {
      var txt = L.shareText(s.cat, s.extra);
      navigator.share({ text: txt }).then(function () { if (sending !== s) return; s.textDone = txt; s.textSkip = false; drawSend(); }, shareFail);
    };
    if (s.textDone) {
      box.appendChild(stepEl(1, '업체 이름 글', '카톡으로 넘김: ' + s.textDone, 'ok'));
    } else if (s.textSkip) {
      // 글 없이 사진만. 잘못 눌렀으면 "되돌리기"로 글 보내기 단계로 돌아간다
      var r1 = el('div', 'ph-step skip');
      r1.appendChild(el('span', 'ph-no', '–'));
      var t1 = el('span', 'ph-tx', '업체 이름 글'); t1.appendChild(el('small', '', '건너뜀 · 사진만 보냅니다')); r1.appendChild(t1);
      var b1 = el('button', 'ph-sub', '되돌리기'); b1.type = 'button';
      b1.addEventListener('click', function () { s.textSkip = false; drawSend(); });
      if (!s.done.some(Boolean)) r1.appendChild(b1); // 사진을 이미 보냈으면 되돌리지 않음
      box.appendChild(r1);
    } else {
      var r0 = stepEl(1, '업체 이름 글', '보내지는 글: ' + L.shareText(s.cat, s.extra), 'cur', sendText, '글 보내기');
      r0.classList.add('col');
      var prev = r0.querySelector('.ph-tx small');
      var inp = el('input', 'ph-extra'); inp.type = 'text'; inp.maxLength = 200; inp.value = s.extra || '';
      inp.placeholder = '덧붙일 말 (안 써도 됨)'; inp.setAttribute('enterkeyhint', 'done');
      inp.addEventListener('input', function () { s.extra = inp.value; prev.textContent = '보내지는 글: ' + L.shareText(s.cat, s.extra); });
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
      r0.appendChild(inp);
      var sk = el('button', 'ph-skip', '사진만 보내기'); sk.type = 'button';
      sk.addEventListener('click', function () { s.textSkip = true; drawSend(); });
      r0.appendChild(sk);
      box.appendChild(r0);
    }
    s.batches.forEach(function (b, i) {
      var first = s.batches.slice(0, i).reduce(function (n, x) { return n + x.length; }, 0);
      var label = s.batches.length < 2 ? '사진 ' + b.length + '장'
        : b.length === 1 ? '사진 ' + (first + 1) + '번째' : '사진 ' + (first + 1) + '~' + (first + b.length) + '번째 (' + b.length + '장)';
      var prevDone = (s.textDone || s.textSkip) && s.done.length >= i && s.done.slice(0, i).every(Boolean);
      var st = s.done[i] ? 'ok' : prevDone ? 'cur' : 'wait';
      box.appendChild(stepEl(i + 2, label, s.done[i] ? '카톡으로 넘김' : '', st, function () {
        navigator.share({ files: b.map(function (x) { return x.f; }) }).then(function () {
          if (sending !== s) return;
          s.done[i] = true;
          var ps = b.map(function (x) { return x.p; });
          L.markSent(ps, s.cat, Date.now());
          putAll(ps).then(null, saveErr);
          if (s.batches.every(function (x, j) { return s.done[j]; })) finishSend(); else drawSend();
        }, function (e) {
          if (sending !== s) return;
          // 한 번에 너무 많으면 폰이 거절한다 → 반으로 나눠 다시
          if (e && e.name !== 'AbortError' && b.length > 1) {
            var h = Math.ceil(b.length / 2);
            s.batches.splice(i, 1, b.slice(0, h), b.slice(h)); s.done = s.done.slice(0, i);
            drawSend();
            $('sendNote').textContent = '한 번에 보낼 수 있는 장수를 넘어 ' + s.batches.length + '번으로 나눴습니다. 다시 눌러 주세요.';
            return;
          }
          shareFail(e);
        });
      }, '사진 보내기'));
    });
    $('sendNote').textContent = s.batches.length > 1 ? '사진이 많아 ' + s.batches.length + '번에 나눠 보냅니다. 매번 같은 대화방을 골라 주세요.' : '';
  }
  function shareFail(e) {
    if (e && e.name === 'AbortError') return; // 공유창을 그냥 닫음
    if ($('sendDlg').open) $('sendNote').textContent = '공유하지 못했습니다. 다시 눌러 주세요.'; // 창에 가려지지 않게
    else show('공유하지 못했습니다. 다시 눌러 주세요.', true);
  }
  function finishSend() {
    var s = sending; sending = null;
    closeDlg('sendDlg');
    render();
    show(s.cat + ' 사진 ' + s.n + '장을 카톡으로 넘겼습니다. 아래 "보낸 사진"에 3일 동안 남습니다.');
  }

  // ---------- 사진첩에서 불러오기 ----------
  // 고른 사진을 앱에 복사해 넣는다 (사진첩 원본은 그대로). 한 장씩 차례로 줄여 저장
  var pickFiles = null, pickSel = [], importing = 0;
  function onPick() {
    var fs = Array.prototype.slice.call(this.files || []).filter(function (f) { return !f.type || /^image\//.test(f.type); });
    this.value = '';
    if (!fs.length) return;
    pickFiles = fs;
    pickSel = camSel().length ? camSel() : [catList()[0] || UNK];
    $('impTitle').textContent = '사진첩 사진 ' + fs.length + '장 넣기';
    drawPick();
    openDlg('impDlg');
  }
  function drawPick() {
    var have = catList().concat([UNK]);
    pickSel = pickSel.filter(function (c) { return have.indexOf(c) >= 0; }); // 지운 업체는 선택에서도 뺀다
    chipRow($('impChips'), pickSel, function (c, forceOn) {
      pickSel = forceOn && pickSel.indexOf(c) >= 0 ? pickSel : L.toggleCat(pickSel, c);
      drawPick();
    });
    $('impGo').disabled = !pickSel.length;
    $('impGo').textContent = pickSel.length ? pickFiles.length + '장 넣기' : '업체를 골라 주세요';
  }
  function doImport() {
    var fs = pickFiles, cats = pickSel.slice();
    if (!fs || !cats.length) return;
    pickFiles = null; closeDlg('impDlg');
    saveSel(cats); // 다음에 찍을 때도 같은 업체로
    importing++;
    var ok = 0, bad = 0;
    show('사진 ' + fs.length + '장을 넣는 중…');
    // 찍은 시각 순서를 지키려고 파일 시각을 쓴다 (없거나 이상하면 지금)
    fs.sort(function (a, b) { return (a.lastModified || 0) - (b.lastModified || 0); });
    var chain = Promise.resolve();
    fs.forEach(function (f) {
      chain = chain.then(function () {
        var t = f.lastModified > 0 && f.lastModified <= Date.now() ? f.lastModified : Date.now();
        return storeShot(f, cats, t).then(function () { ok++; }, function () { bad++; });
      });
    });
    chain.then(function () {
      importing--;
      render();
      show(cats.join(' · ') + '에 사진 ' + ok + '장을 넣었습니다.' + (bad ? ' ' + bad + '장은 열거나 저장하지 못해 빠졌습니다.' : ''), !!bad);
    });
  }

  // ---------- 연결 ----------
  function init(opt) {
    show = opt.show || show; onCount = opt.onCount || null;
    $('photoShoot').addEventListener('click', openShoot);
    $('shootGo').addEventListener('click', shootCam);
    $('shootDlg').addEventListener('close', freeShootUrl);
    $('photoPick').addEventListener('click', function () { $('pickFile').click(); });
    $('pickFile').addEventListener('change', onPick);
    $('impGo').addEventListener('click', doImport);
    $('impDlg').addEventListener('close', function () { pickFiles = null; });
    $('camDone').addEventListener('click', closeCam);
    $('camShut').addEventListener('click', shoot);
    $('camFile').addEventListener('change', onShot);
    $('camFile').addEventListener('cancel', camBack);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) camBack(); });
    var lost = false;
    try { lost = !!localStorage.getItem(OUT_KEY); localStorage.removeItem(OUT_KEY); } catch (e) {}
    $('catAdd').addEventListener('click', addCat);
    $('catEdit').addEventListener('click', function () { openCatDlg(null); });
    $('catInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addCat(); } });
    $('photoDlg').addEventListener('close', closeViewer);
    $('sendDlg').addEventListener('close', function () { if (sending) { sending = null; render(); } }); // 중간에 닫음: 넘긴 묶음은 이미 보냄
    $('pvDelete').addEventListener('click', function () {
      var id = viewing; if (!id || !confirm('이 사진을 지울까요? 되돌릴 수 없습니다.')) return;
      delIds([id]).then(function () { photos = photos.filter(function (p) { return p.id !== id; }); closeDlg('photoDlg'); render(); }, saveErr);
    });
    // 화면을 벗어나면 카메라를 끈다
    document.addEventListener('visibilitychange', function () { if (document.hidden && !$('cam').hidden) closeCam(); });
    window.addEventListener('popstate', function () { if (!$('cam').hidden) closeCam(); });
    load().then(function () {
      if (onCount) render();
      if (lost) show('사진을 찍는 동안 앱이 꺼졌습니다. 마지막 사진이 저장되지 않았을 수 있으니 사진 탭을 확인해 주세요.', true);
    });
  }
  // 새 버전 자동 새로고침을 미룰 때 쓴다 (찍는 중·저장 중·보내는 중)
  function busy() { return !$('cam').hidden || shots.length > 0 || saving > 0 || importing > 0 || !!sending; }
  window.Photos = { init: init, render: render, openCam: openCam, busy: busy,
    cats: catList, editCats: openCatDlg }; // 빌려준 자재/공구에서 같은 업체 목록을 쓴다
})();
