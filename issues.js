// 현장 주요 이슈 + 내 쉬는 날: 할 일 위 오늘·내일 이슈 줄, 누르면 월간 달력.
// 이 폰의 localStorage(voiceTodo.issues)에만 저장한다. 백업 파일에는 함께 들어간다.
// data = { days: { 'YYYY-MM-DD': { items: [{ id, t(내용), imp?(중요) }], rest?(내 쉬는 날) } } }
(function (root, factory) {
  var L = factory();
  if (typeof module === 'object' && module.exports) module.exports = L;
  else root.IssueLogic = L;
})(this, function () {
  var WD = ['일', '월', '화', '수', '목', '금', '토'];
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function key(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function toDate(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(k, n) { var d = toDate(k); d.setDate(d.getDate() + n); return key(d); }
  function diffDays(a, b) { return Math.round((toDate(a) - toDate(b)) / 86400000); }
  // 오늘 기준 이름: 그저께·어제·오늘·내일·모레, 그 밖은 12/9
  function relLabel(k, today) {
    var n = diffDays(k, today);
    var w = { '-2': '그저께', '-1': '어제', '0': '오늘', '1': '내일', '2': '모레' }[n];
    if (w) return w;
    var d = toDate(k); return (d.getMonth() + 1) + '/' + d.getDate();
  }
  function dayTitle(k) { var d = toDate(k); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WD[d.getDay()] + ')'; }

  function norm(x) {
    var out = { days: {} };
    var days = x && typeof x === 'object' && x.days && typeof x.days === 'object' ? x.days : {};
    Object.keys(days).forEach(function (k) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
      var d = days[k] || {}, items = Array.isArray(d.items) ? d.items : [];
      items = items.filter(function (i) { return i && typeof i.t === 'string' && i.t.trim(); })
        .map(function (i) { var o = { id: typeof i.id === 'string' && i.id ? i.id : uid(), t: i.t.trim() }; if (i.imp) o.imp = true; return o; });
      var o = {}; if (items.length) o.items = items; if (d.rest) o.rest = true;
      if (o.items || o.rest) out.days[k] = o;
    });
    return out;
  }
  // 백업 파일 검사: 형식이 틀린 날짜·항목이 하나라도 있으면 거부
  function valid(x) {
    if (!x || typeof x !== 'object' || !x.days || typeof x.days !== 'object') return false;
    return Object.keys(x.days).every(function (k) {
      var d = x.days[k];
      return /^\d{4}-\d{2}-\d{2}$/.test(k) && d && typeof d === 'object' &&
        (d.items === undefined || (Array.isArray(d.items) && d.items.every(function (i) { return i && typeof i.t === 'string'; })));
    });
  }
  var seq = 0;
  function uid() { return Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6); }
  function dayOf(data, k) { return data.days[k] || { }; }
  function list(data, k) { return (dayOf(data, k).items || []).slice(); }
  // 중요한 것 먼저, 그 안에서는 적은 순서
  function sorted(data, k) {
    return list(data, k).map(function (it, i) { return { it: it, i: i }; })
      .sort(function (a, b) { return (b.it.imp ? 1 : 0) - (a.it.imp ? 1 : 0) || a.i - b.i; })
      .map(function (x) { return x.it; });
  }
  function isRest(data, k) { return !!dayOf(data, k).rest; }
  function tidy(data, k) { var d = data.days[k]; if (d && !(d.items && d.items.length) && !d.rest) delete data.days[k]; else if (d && d.items && !d.items.length) delete d.items; }
  function add(data, k, t, imp) {
    t = String(t || '').replace(/\s+/g, ' ').trim(); if (!t) return null;
    var d = data.days[k] || (data.days[k] = {}); if (!d.items) d.items = [];
    var it = { id: uid(), t: t }; if (imp) it.imp = true; d.items.push(it); return it;
  }
  // 지운 것과 자리를 돌려준다 (되돌리기용)
  function remove(data, k, id) {
    var d = data.days[k]; if (!d || !d.items) return null;
    for (var i = 0; i < d.items.length; i++) if (d.items[i].id === id) { var it = d.items.splice(i, 1)[0]; tidy(data, k); return { k: k, it: it, at: i }; }
    return null;
  }
  function restore(data, r) {
    if (!r) return; var d = data.days[r.k] || (data.days[r.k] = {}); if (!d.items) d.items = [];
    d.items.splice(Math.min(r.at, d.items.length), 0, r.it);
  }
  function toggleImp(data, k, id) {
    var d = data.days[k]; if (!d || !d.items) return;
    d.items.forEach(function (it) { if (it.id === id) { if (it.imp) delete it.imp; else it.imp = true; } });
  }
  function setRest(data, k, on) { var d = data.days[k] || (data.days[k] = {}); if (on) d.rest = true; else delete d.rest; tidy(data, k); }
  // 할 일 위 줄: 하루 최대 max줄, 넘치면 마지막 줄에 +N
  function rows(data, k, max) {
    var all = sorted(data, k), shown = all.slice(0, max);
    return { items: shown, more: all.length - shown.length, rest: isRest(data, k) };
  }
  // 달력: 그 달 1일이 든 주의 일요일부터 마지막 날이 든 주의 토요일까지
  function monthKeys(y, m) {
    var first = new Date(y, m, 1), last = new Date(y, m + 1, 0);
    var start = new Date(y, m, 1 - first.getDay()), n = Math.ceil((first.getDay() + last.getDate()) / 7) * 7, out = [];
    for (var i = 0; i < n; i++) out.push(key(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
    return out;
  }
  return { WD: WD, key: key, toDate: toDate, addDays: addDays, relLabel: relLabel, dayTitle: dayTitle, norm: norm, valid: valid,
    list: list, sorted: sorted, isRest: isRest, add: add, remove: remove, restore: restore, toggleImp: toggleImp, setRest: setRest,
    rows: rows, monthKeys: monthKeys };
});

// ---------- 화면 ----------
(function () {
  if (typeof document === 'undefined') return;
  var L = window.IssueLogic, KEY = 'voiceTodo.issues';
  var $ = function (id) { return document.getElementById(id); };
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  var data = load(), opts = {}, view = null, sel = null, addKey = null, lastDel = null, swipe = null;
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); return L.norm(JSON.parse(raw)); }
    catch (e) { // 깨진 자료는 지우지 않고 따로 남겨 둔다
      try { if (raw && !localStorage.getItem(KEY + '.bad')) localStorage.setItem(KEY + '.bad', raw); } catch (e2) {}
      return { days: {} };
    }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); return true; }
    catch (e) { // 저장 못 한 내용이 화면에만 남지 않게, 저장된 것으로 되돌린다
      data = load(); lastDel = null;
      if (opts.show) opts.show('저장하지 못했습니다. 폰 저장 공간을 확인해 주세요.', true); return false;
    }
  }
  function today() { return opts.today ? opts.today() : L.key(new Date()); }
  function viewDay() { return opts.viewDate ? opts.viewDate() : today(); }

  // 할 일 위 오늘·내일 줄
  function dayRows(box, k, label, max) {
    var r = L.rows(data, k, max), cls = 'iss-row' + (label.second ? ' tmr' : '') + (r.rest ? ' rest' : '');
    var tagTx = label.text + (r.rest ? ' 휴무' : '');
    if (!r.items.length) {
      var r0 = el('span', cls); r0.appendChild(el('span', 'iss-tag', tagTx));
      r0.appendChild(el('span', 'iss-tx muted', r.rest ? '내 쉬는 날' : '이슈 없음'));
      box.appendChild(r0); return;
    }
    var anyImp = r.items.some(function (x) { return x.imp; });
    r.items.forEach(function (it, i) {
      var row = el('span', cls);
      row.appendChild(el('span', 'iss-tag' + (i ? ' blank' : ''), tagTx));
      var tx = el('span', 'iss-tx');
      if (anyImp) tx.appendChild(el('span', 'iss-star' + (it.imp ? '' : ' none'), '★'));
      tx.appendChild(document.createTextNode(it.t));
      row.appendChild(tx);
      if (i === r.items.length - 1 && r.more) row.appendChild(el('span', 'iss-cnt', '+' + r.more));
      box.appendChild(row);
    });
  }
  function renderCard() {
    var c = $('issueCard'); if (!c) return;
    var k = viewDay(), t = today(), k2 = L.addDays(k, 1);
    c.textContent = '';
    var rows = el('span', 'iss-rows');
    dayRows(rows, k, { text: L.relLabel(k, t) }, 3);
    dayRows(rows, k2, { text: L.relLabel(k2, t), second: true }, 1);
    c.appendChild(rows);
    c.appendChild(el('span', 'iss-go', '›'));
  }

  // 달력
  function openCal() {
    var k = viewDay(), d = L.toDate(k);
    view = { y: d.getFullYear(), m: d.getMonth() }; sel = k; lastDel = null;
    $('calScr').hidden = false; document.body.classList.add('calOpen');
    try { history.pushState({ cal: 1 }, ''); } catch (e) {} // 폰의 뒤로 버튼 = 달력 닫기
    renderCal();
  }
  function closeCal(fromBack) {
    if ($('calScr').hidden) return;
    $('calScr').hidden = true; document.body.classList.remove('calOpen');
    if (!fromBack && history.state && history.state.cal) { try { history.back(); } catch (e) {} }
    renderCard();
    if (opts.onClose) opts.onClose();
  }
  function move(n) { var d = new Date(view.y, view.m + n, 1); view = { y: d.getFullYear(), m: d.getMonth() }; renderCal(); }
  function renderCal() {
    $('calTitle').textContent = view.y + '년 ' + (view.m + 1) + '월';
    var g = $('calGrid'); g.textContent = '';
    var keys = L.monthKeys(view.y, view.m), t = today();
    g.style.gridTemplateRows = 'repeat(' + keys.length / 7 + ', minmax(0, 1fr))';
    keys.forEach(function (k) {
      var d = L.toDate(k), out = d.getMonth() !== view.m, list = L.sorted(data, k), rest = L.isRest(data, k);
      var c = el('div', 'cal-cell' + (out ? ' out' : '') + (d.getDay() === 0 ? ' sun' : d.getDay() === 6 ? ' sat' : '') +
        (rest ? ' rest' : '') + (k === t ? ' today' : '') + (k === sel ? ' sel' : ''));
      var hd = el('div', 'cal-hd'); hd.appendChild(el('span', 'cal-n', d.getDate()));
      var p = el('button', 'cal-plus', '+'); p.type = 'button'; p.setAttribute('aria-label', L.dayTitle(k) + ' 이슈 적기');
      p.addEventListener('click', function (e) { e.stopPropagation(); sel = k; renderCal(); openAdd(k); });
      hd.appendChild(p); c.appendChild(hd);
      if (rest) c.appendChild(el('div', 'cal-rest', '휴무'));
      list.slice(0, 2).forEach(function (it) { c.appendChild(el('div', 'cal-chip' + (it.imp ? ' imp' : ''), it.t)); });
      if (list.length > 2) c.appendChild(el('div', 'cal-more', '+' + (list.length - 2)));
      c.addEventListener('click', function () {
        if (out) { view = { y: d.getFullYear(), m: d.getMonth() }; }
        sel = k; lastDel = null; renderCal();
      });
      g.appendChild(c);
    });
    renderDay();
  }
  function renderDay() {
    var b = $('calDay'), k = sel, list = L.sorted(data, k), t = today(); b.textContent = '';
    var h = el('div', 'cal-dh');
    h.appendChild(el('b', '', L.dayTitle(k)));
    var rl = L.relLabel(k, t); if (!/\//.test(rl)) h.appendChild(el('span', 'cal-rel', rl));
    var rest = L.isRest(data, k);
    var rb = el('button', 'cal-restBtn' + (rest ? ' on' : ''), (rest ? '✓ ' : '') + '내 쉬는 날'); rb.type = 'button';
    rb.setAttribute('aria-pressed', rest ? 'true' : 'false');
    rb.addEventListener('click', function () { L.setRest(data, k, !rest); save(); lastDel = null; renderCal(); });
    h.appendChild(rb); b.appendChild(h);
    if (lastDel && lastDel.k === k) {
      var u = el('div', 'cal-undo'); u.appendChild(el('span', '', '지웠습니다: ' + lastDel.it.t));
      var ub = el('button', '', '되돌리기'); ub.type = 'button';
      ub.addEventListener('click', function () { L.restore(data, lastDel); lastDel = null; save(); renderCal(); });
      u.appendChild(ub); b.appendChild(u);
    }
    if (!list.length) b.appendChild(el('div', 'cal-empty', '적힌 이슈가 없습니다.'));
    var ul = el('ul', 'cal-list');
    list.forEach(function (it) {
      var li = el('li');
      var st = el('button', 'cal-st' + (it.imp ? ' on' : ''), '★'); st.type = 'button';
      st.setAttribute('aria-label', '중요'); st.setAttribute('aria-pressed', it.imp ? 'true' : 'false');
      st.addEventListener('click', function () { L.toggleImp(data, k, it.id); save(); lastDel = null; renderCal(); });
      li.appendChild(st); li.appendChild(el('span', 'cal-tx', it.t));
      var del = el('button', 'cal-del', '지우기'); del.type = 'button';
      del.addEventListener('click', function () { lastDel = L.remove(data, k, it.id); save(); renderCal(); });
      li.appendChild(del); ul.appendChild(li);
    });
    b.appendChild(ul);
    var a = el('button', 'cal-addRow', '+ 이 날 이슈 적기'); a.type = 'button';
    a.addEventListener('click', function () { openAdd(k); });
    b.appendChild(a);
  }

  // 이슈 적기
  function openAdd(k) {
    addKey = k; lastDel = null;
    var rl = L.relLabel(k, today());
    $('issTitle').textContent = L.dayTitle(k) + (/\//.test(rl) ? '' : ' · ' + rl);
    $('issText').value = '';
    press($('issImp'), false); press($('issRest'), L.isRest(data, k));
    var d = $('issueDlg'); if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  }
  function press(b, on) { b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  function pressed(b) { return b.getAttribute('aria-pressed') === 'true'; }
  function closeAdd() { var d = $('issueDlg'); if (d.close) d.close(); else d.removeAttribute('open'); }
  function saveAdd() {
    var t = $('issText').value, k = addKey;
    if (t.trim()) L.add(data, k, t, pressed($('issImp')));
    L.setRest(data, k, pressed($('issRest')));
    if (!save()) { if (!$('calScr').hidden) renderCal(); renderCard(); return; } // 실패하면 적은 글이 남게 창을 열어 둔다
    closeAdd(); sel = k;
    if (!$('calScr').hidden) renderCal();
    renderCard();
  }

  function init(o) {
    opts = o || {};
    $('issueCard').addEventListener('click', openCal);
    $('calClose').addEventListener('click', function () { closeCal(false); });
    $('calPrev').addEventListener('click', function () { move(-1); });
    $('calNext').addEventListener('click', function () { move(1); });
    $('calToday').addEventListener('click', function () { var d = L.toDate(today()); view = { y: d.getFullYear(), m: d.getMonth() }; sel = today(); lastDel = null; renderCal(); });
    window.addEventListener('popstate', function () { if (!$('calScr').hidden) closeCal(true); });
    // 옆으로 밀면 다른 달
    var g = $('calGrid');
    g.addEventListener('pointerdown', function (e) { swipe = { x: e.clientX, y: e.clientY }; });
    g.addEventListener('pointerup', function (e) {
      if (!swipe) return; var dx = e.clientX - swipe.x, dy = e.clientY - swipe.y; swipe = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1);
    });
    g.addEventListener('pointercancel', function () { swipe = null; });
    $('issImp').addEventListener('click', function () { press(this, !pressed(this)); });
    $('issRest').addEventListener('click', function () { press(this, !pressed(this)); });
    $('issSave').addEventListener('click', saveAdd);
    $('issText').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); saveAdd(); } });
    // 다른 창(탭)에서 바꾼 내용 반영
    window.addEventListener('storage', function (e) { if (e.key === KEY) { data = load(); renderCard(); if (!$('calScr').hidden) renderCal(); } });
  }
  window.Issues = {
    init: init,
    render: function () { data = load(); renderCard(); if (!$('calScr').hidden) renderCal(); },
    busy: function () { return !$('calScr').hidden; },
    exportData: function () { return L.norm(data); },
    valid: L.valid,
    replace: function (x) { data = L.norm(x); var ok = save(); renderCard(); return ok; }
  };
})();
