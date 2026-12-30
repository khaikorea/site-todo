(function () {
  'use strict';
  var P = window.VoiceParser;
  var STORE = 'voiceTodo.v1';
  var $ = function (id) { return document.getElementById(id); };
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  var MAX_CREW = 6;

  // ---------- 저장 ----------
  // state = { days: {'YYYY-MM-DD': {items:[...], crew:[{name,phone,safe?,signal?}]}}, mat: {items:[...]}, later: {items:[...]}, contacts: {이름: 전화}, lastBackup, kmaKey }
  // crew.safe = 그 날만 안전 용역, crew.signal = 그 날만 타설 신호수 (회계 구분용, 둘 중 하나만, 다른 날로 따라가지 않음)
  // later = 나중에 할 일: 번호 없이 매일 할 일 목록 아래에 고정
  // item  = { id, n(고정 번호), order(순서), text, memo?, done, doneAt?, createdAt, important?, safety?, needBy?(자재) }
  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(STORE)); } catch (e) { /* 손상되면 새로 시작 */ }
    if (!s || typeof s.days !== 'object' || s.days === null) s = { days: {}, lastBackup: null };
    if (!s.mat || !Array.isArray(s.mat.items)) s.mat = { items: [] };
    if (!s.later || !Array.isArray(s.later.items)) s.later = { items: [] };
    if (!s.contacts || typeof s.contacts !== 'object') s.contacts = {};
    return s;
  }
  // 번호 = 화면에 보이는 순서. 남은 일 1, 2, 3… 위에서부터, 완료한 일은 그 뒤로 이어서
  function renumber(items, doneNewestFirst) {
    var open = items.filter(function (i) { return !i.done; }).sort(function (a, b) { return ord(a) - ord(b); });
    var fin = items.filter(function (i) { return i.done; }).sort(function (a, b) {
      return doneNewestFirst ? (b.doneAt || 0) - (a.doneAt || 0) : (a.doneAt || 0) - (b.doneAt || 0);
    });
    var k = 0;
    open.forEach(function (it, i) { it.order = i + 1; it.n = it.div ? 0 : ++k; });
    fin.forEach(function (it, i) { it.n = k + i + 1; });
  }
  function renumberAll() {
    Object.keys(state.days).forEach(function (k) { if (state.days[k].items) renumber(state.days[k].items, false); });
    renumber(state.mat.items, true);
    state.later.items.sort(function (a, b) { return (a.order || 0) - (b.order || 0); }).forEach(function (it, i) { it.order = i + 1; delete it.n; });
  }
  var state = load();
  renumberAll();
  function save() {
    renumberAll();
    try { localStorage.setItem(STORE, JSON.stringify(state)); }
    catch (e) { show('저장하지 못했습니다. 폰 저장 공간을 확인해 주세요.', true); }
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

  function todayKey() { return P.dateKey(new Date()); }
  var viewDate = todayKey();
  var tab = 'todo';

  function day(k) { var d = state.days[k] || (state.days[k] = { items: [] }); if (!d.items) d.items = []; return d; }
  function cleanup(k) { var d = state.days[k]; if (d && d.items.every(function (i) { return i.div; }) && !(d.crew && d.crew.length)) delete state.days[k]; } // 구분선만 남은 날도 정리
  function isTask(i) { return !i.div; } // 구분선이 아닌 진짜 할 일
  function nextNum(items) { return items.filter(function (i) { return !i.done && !i.div; }).length + 1; } // 새 항목은 남은 일 맨 끝
  function nextOrder(items) { return items.reduce(function (m, it) { return Math.max(m, ord(it)); }, 0) + 1; }
  function ord(it) { return typeof it.order === 'number' ? it.order : it.n; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function listItems(list, date) { return list === 'mat' ? state.mat.items : list === 'later' ? state.later.items : (state.days[date] ? state.days[date].items : []); }
  function findById(list, date, id) { return listItems(list, date).filter(function (i) { return i.id === id; })[0]; }

  // ---------- 되돌리기 ----------
  var undoSnap = null;
  function snapshot() {
    undoSnap = { data: JSON.stringify({ days: state.days, mat: state.mat, later: state.later, contacts: state.contacts }), view: viewDate, tab: tab };
    if (window.Lent) try { undoSnap.lent = Lent.exportData(); } catch (e) {} // 빌려준 자재/공구도 같이 되돌린다
  }

  // ---------- 버전 / 새 버전 받기 ----------
  var APP_VER = '47';
  $('appVer').textContent = APP_VER;
  if (/[?&]u=/.test(location.search)) { try { history.replaceState(null, '', location.pathname); } catch (e) {} show('새 버전(' + APP_VER + ')으로 바뀌었습니다.', false, false); }
  $('updateBtn').addEventListener('click', function () {
    // 이 앱의 저장 파일만 지우고 다시 받는다. 할 일(localStorage)은 건드리지 않음
    var base = location.href.split('?')[0].replace(/[^\/]*$/, '');
    show('새 버전을 받는 중…', false, false);
    // 먼저 인터넷이 실제로 되는지 확인 (안 되면 아무것도 지우지 않음)
    fetch('index.html?u=' + Date.now(), { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('bad');
      var jobs = [];
      if (window.caches) jobs.push(caches.keys().then(function (ks) {
        return Promise.all(ks.filter(function (k) { return k.indexOf('voice-todo-') === 0; }).map(function (k) { return caches.delete(k); }));
      }));
      if (navigator.serviceWorker) jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) {
        return Promise.all(rs.filter(function (x) { return x.scope.indexOf(base) === 0; }).map(function (x) { return x.unregister(); }));
      }));
      return Promise.all(jobs).catch(function () {}).then(function () { location.replace(location.pathname + '?u=' + Date.now()); });
    }).catch(function () { show('인터넷이 연결된 곳에서 다시 눌러 주세요.', true); });
  });

  // ---------- 날짜 표시 ----------
  function relName(k) {
    var diff = Math.round((P.keyToDate(k) - P.keyToDate(todayKey())) / 86400000);
    return { '-2': '그저께', '-1': '어제', '0': '오늘', '1': '내일', '2': '모레' }[diff] || null;
  }
  function mdLabel(k) { var d = P.keyToDate(k); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + DOW[d.getDay()] + '요일'; }
  function longLabel(k) {
    var d = P.keyToDate(k), t = new Date();
    return (d.getFullYear() !== t.getFullYear() ? d.getFullYear() + '년 ' : '') + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DOW[d.getDay()] + ')';
  }
  function shortDate(k) { var d = P.keyToDate(k); return (d.getMonth() + 1) + '/' + d.getDate() + '(' + DOW[d.getDay()] + ')'; }
  function shortName(k) { return relName(k) || longLabel(k); }

  function svg(id) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    var u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    u.setAttribute('href', '#' + id); s.appendChild(u); return s;
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

  // ---------- 그리기 ----------
  var flashId = null, doneFlashId = null; // doneFlashId: 방금 완료한 항목 (검정→원래색으로 천천히)
  var collapsed = JSON.parse(localStorage.getItem('voiceTodo.collapsed') || '{"done":false,"mat":true}');
  function render() {
    cancelLp();
    var tk = todayKey();
    document.body.classList.toggle('mat', tab === 'mat' || tab === 'photo'); // 날짜 이동·날씨 숨김은 자재와 같게
    document.body.classList.toggle('photo', tab === 'photo');
    $('tabTodo').classList.toggle('on', tab === 'todo');
    $('tabMat').classList.toggle('on', tab === 'mat');
    $('tabPhoto').classList.toggle('on', tab === 'photo');
    $('todoView').hidden = tab !== 'todo';
    $('matView').hidden = tab !== 'mat';
    $('photoView').hidden = tab !== 'photo';
    if (tab === 'photo' && window.Photos) Photos.render();
    var pendMat = state.mat.items.filter(function (i) { return !i.done && !i.div; }).length;
    $('matBadge').textContent = pendMat || '';
    var pendToday = listItems('todo', viewDate).filter(function (i) { return !i.done && !i.div; }).length;
    $('todoBadge').textContent = pendToday || '';
    $('textInput').placeholder = tab === 'mat' ? '자재 입력 (예: 철근 D13 50본)' : '입력하거나 🎤로 말하기';
    document.body.classList.toggle('matTab', tab === 'mat'); // 자재 관리에서는 마이크 없이 글자로만

    var rel = relName(viewDate);
    $('dateRel').textContent = rel || (P.keyToDate(viewDate).getMonth() + 1) + '월 ' + P.keyToDate(viewDate).getDate() + '일';
    $('dateLabel').textContent = rel ? mdLabel(viewDate) : DOW[P.keyToDate(viewDate).getDay()] + '요일';
    if (tab === 'mat') { $('dateRel').textContent = '자재 관리'; $('dateLabel').textContent = '구매 신청 · 빌려준 공구'; }
    if (tab === 'photo') { $('dateRel').textContent = '현장 사진'; $('dateLabel').textContent = '업체별 용역비 청구용'; }
    $('goToday').hidden = tab !== 'todo' || viewDate === tk;
    renderWeather();

    if (tab === 'todo') {
      var items = listItems('todo', viewDate);
      var todo = items.filter(function (i) { return !i.done; }).sort(function (a, b) { return ord(a) - ord(b); });
      var done = items.filter(function (i) { return i.done; }).sort(function (a, b) { return (a.doneAt || 0) - (b.doneAt || 0); });
      fill($('todoList'), todo, 'todo');
      fill($('doneList'), collapsed.done ? [] : done, 'todo');
      $('todoEmpty').hidden = todo.filter(isTask).length > 0;
      renderLater();
      $('doneToggle').hidden = !done.length;
      $('doneCount').textContent = done.length;
      $('doneToggle').classList.toggle('closed', !!collapsed.done);
      renderCrew();
      renderBanner(tk);
      if (window.Issues) { try { Issues.render(); } catch (e) {} }
    } else {
      var m = state.mat.items;
      var pend = m.filter(function (i) { return !i.done; }).sort(function (a, b) { return ord(a) - ord(b); });
      var fin = m.filter(function (i) { return i.done; }).sort(function (a, b) { return (b.doneAt || 0) - (a.doneAt || 0); });
      fill($('matList'), pend, 'mat');
      fill($('matDoneList'), collapsed.mat ? [] : fin, 'mat');
      var pendN = pend.filter(isTask).length;
      $('matCount').textContent = pendN ? pendN + '개' : '';
      $('matEmpty').hidden = pend.filter(isTask).length > 0;
      $('shareMat').hidden = !pendN;
      $('matDoneToggle').hidden = !fin.length;
      $('matDoneCount').textContent = fin.length;
      $('matDoneToggle').classList.toggle('closed', !!collapsed.mat);
      if (window.Lent) { try { Lent.render(); } catch (e) {} }
    }
    flashId = null; doneFlashId = null;
  }
  // 나중에 할 일: 번호 없이 점(•)으로, 어느 날을 보든 할 일 아래에 고정
  function renderLater() {
    var ul = $('laterList'); ul.textContent = '';
    var items = state.later.items.slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    $('laterWrap').hidden = !items.length;
    $('laterCount').textContent = items.length;
    items.forEach(function (it) {
      var li = el('li', 'item later' + (it.important ? ' imp' : '') + (it.id === flashId ? ' flash' : ''));
      li.dataset.id = it.id;
      var grip = el('span', 'grip'); grip.appendChild(svg('i-grip')); grip.setAttribute('aria-label', '끌어서 옮기기');
      bindLongPress(li, it, 'later');
      var chk = el('button', 'chk'); chk.appendChild(svg('i-check')); chk.setAttribute('aria-label', it.text + ' 완료');
      chk.addEventListener('click', function () { celebrate(li, function () {
        var cur = state.later.items.filter(function (x) { return x.id === it.id; })[0]; // 그 사이 다시 불러왔어도 지금 데이터로
        if (cur) completeLater(cur); else render();
      }); });
      var body = el('div', 'body'), l1 = el('div', 'line1');
      var tx = el('span', 't', it.text); l1.appendChild(tx);
      if (it.important) { var st = el('span', 'tag star'); st.appendChild(svg('i-star')); st.setAttribute('aria-label', '중요'); tx.appendChild(st); } // ★는 글 바로 뒤
      if (it.safety) { var sf = el('span', 'tag safe'); sf.appendChild(svg('i-shield')); sf.appendChild(document.createTextNode('안전')); l1.appendChild(sf); }
      var subs = it.subs || [];
      if (subs.length) l1.appendChild(el('span', 'subcnt', subs.filter(function (x) { return x.done; }).length + '/' + subs.length));
      body.appendChild(l1);
      if (it.memo) body.appendChild(el('div', 'memo', it.memo));
      body.addEventListener('click', function () { openEdit('later', it); });
      li.append(grip, chk, body);
      ul.appendChild(li);
    });
  }
  // 나중에 할 일 체크 → 오늘 완료 목록으로 (완료 작업 정리에도 들어감)
  function completeLater(it) {
    snapshot();
    var tk = todayKey(), c = fromLater(it, tk);
    c.done = true; c.doneAt = Date.now();
    save(); doneFlashId = c.id; render();
    show('✔ 나중에 할 일 완료: ' + c.text + (viewDate === tk ? ' (오늘 완료 목록에 기록)' : ' (오늘 날짜 완료 목록에 기록)'), false, true);
  }
  // 할 일 → 나중에 할 일 (번호 목록에서 빠짐)
  function toLater(it, fromDate) {
    var src = state.days[fromDate];
    if (src) { src.items = src.items.filter(function (i) { return i !== it; }); cleanup(fromDate); }
    var c = { id: it.id, text: it.text, createdAt: it.createdAt || Date.now(), order: state.later.items.length + 1 };
    if (it.memo) c.memo = it.memo;
    if (it.important) c.important = true;
    if (it.safety) c.safety = true;
    if (it.subs && it.subs.length) c.subs = it.subs.map(function (x) { return { text: x.text, done: !!x.done }; });
    state.later.items.push(c);
    return c;
  }
  // 나중에 할 일 → 그 날 할 일 (남은 일 맨 끝에 번호를 받음)
  function fromLater(it, toDate) {
    state.later.items = state.later.items.filter(function (i) { return i !== it; });
    var dst = day(toDate);
    var c = { id: it.id, text: it.text, done: false, createdAt: it.createdAt || Date.now() };
    if (it.memo) c.memo = it.memo;
    if (it.important) c.important = true;
    if (it.safety) c.safety = true;
    if (it.subs && it.subs.length) c.subs = it.subs;
    c.n = nextNum(dst.items); c.order = nextOrder(dst.items.filter(function (i) { return !i.done; }));
    dst.items.push(c);
    return c;
  }
  function toggleSection(key) { collapsed[key] = !collapsed[key]; localStorage.setItem('voiceTodo.collapsed', JSON.stringify(collapsed)); render(); }
  $('doneToggle').addEventListener('click', function () { toggleSection('done'); });
  $('matDoneToggle').addEventListener('click', function () { toggleSection('mat'); });

  // 참고링크: http(s) 주소만. 'www.…'처럼 쓰면 https://를 붙인다
  function normLink(v) {
    v = String(v || '').trim(); if (!v) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = 'https://' + v;
    try { var u = new URL(v); return /^https?:$/.test(u.protocol) && u.hostname.indexOf('.') > 0 ? u.href : ''; } catch (e) { return ''; }
  }
  function linkHost(v) { try { return new URL(v).hostname.replace(/^www\./, ''); } catch (e) { return v; } }
  // 자재 줄: 내용 / 메모 (링크·구매사유는 수정 창과 목록 보내기에만)
  function matBody(body, l1, it) {
    var tx = el('span', 't', it.text); l1.appendChild(tx);
    if (it.important) { var st = el('span', 'tag star'); st.appendChild(svg('i-star')); st.setAttribute('aria-label', '중요'); tx.appendChild(st); } // ★는 글 바로 뒤
    body.appendChild(l1);
    if (it.memo) body.appendChild(el('div', 'memo', it.memo));
  }
  // 구분선 줄: 손잡이로 옮기고 ✕로 지운다
  function dividerRow(it, list) {
    var li = el('li', 'item divider' + (it.id === flashId ? ' flash' : ''));
    li.dataset.id = it.id;
    var grip = el('span', 'grip'); grip.appendChild(svg('i-grip')); grip.setAttribute('aria-label', '구분선 끌어서 옮기기');
    bindLongPress(li, it, list);
    var line = el('span', 'divLine');
    var del = el('button', 'divDel', '✕'); del.setAttribute('aria-label', '구분선 지우기');
    del.addEventListener('click', function () {
      snapshot();
      var arr = listItems(list, viewDate), i = arr.indexOf(it);
      if (i >= 0) arr.splice(i, 1);
      if (list === 'todo') cleanup(viewDate);
      save(); render(); show('구분선을 지웠습니다.', false, true);
    });
    li.appendChild(grip); li.appendChild(line); li.appendChild(del);
    return li;
  }
  function fill(ul, items, list) {
    ul.textContent = '';
    var tk = todayKey();
    items.forEach(function (it) {
      if (it.div) { ul.appendChild(dividerRow(it, list)); return; }
      var li = el('li', 'item' + (it.important ? ' imp' : '') + (it.id === flashId ? ' flash' : '') + (it.id === doneFlashId ? ' justDone' : ''));
      li.dataset.id = it.id;
      var grip = el('span', 'grip'); grip.appendChild(svg('i-grip')); grip.setAttribute('aria-label', '끌어서 옮기기');
      if (!it.done) bindLongPress(li, it, list);
      var chk = el('button', 'chk'); chk.appendChild(svg('i-check'));
      chk.setAttribute('aria-label', it.n + '번 ' + (it.done ? '완료 취소' : '완료'));
      chk.addEventListener('click', function () {
        var c = { type: it.done ? 'uncomplete' : 'complete', list: list, date: viewDate, n: it.n };
        if (it.done) act(c, null); else celebrate(li, function () { act(c, null); });
      });
      var body = el('div', 'body');
      var l1 = el('div', 'line1');
      l1.appendChild(el('span', 'no', it.n));
      if (list === 'mat') { matBody(body, l1, it); body.addEventListener('click', function () { openEdit(list, it); }); li.append(grip, chk, body); ul.appendChild(li); return; }
      var tx = el('span', 't', it.text); l1.appendChild(tx);
      if (it.important) { var st = el('span', 'tag star'); st.appendChild(svg('i-star')); st.setAttribute('aria-label', '중요'); tx.appendChild(st); } // ★는 글 바로 뒤
      if (it.safety) { var sf = el('span', 'tag safe'); sf.appendChild(svg('i-shield')); sf.appendChild(document.createTextNode('안전')); l1.appendChild(sf); }
      var subs = it.subs || [];
      if (subs.length) l1.appendChild(el('span', 'subcnt', subs.filter(function (x) { return x.done; }).length + '/' + subs.length));
      body.appendChild(l1);
      if (it.memo) body.appendChild(el('div', 'memo', it.memo));
      if (subs.length) {
        var sul = el('ul', 'subs');
        subs.forEach(function (sb, si) {
          var sli = el('li', 'sub' + (sb.done ? ' on' : ''));
          var sc = el('button', 'subchk'); sc.appendChild(svg('i-check'));
          sc.setAttribute('aria-label', '세부 ' + (si + 1) + ' ' + (sb.done ? '완료 취소' : '완료'));
          sc.addEventListener('click', function (e) {
            e.stopPropagation();
            act({ type: sb.done ? 'subundo' : 'subdone', list: list, date: viewDate, n: it.n, sub: si + 1 }, null);
          });
          sli.append(sc, el('span', 'subno', (si + 1) + '.'), el('span', 'subt', sb.text));
          sul.appendChild(sli);
        });
        body.appendChild(sul);
      }
      if (list === 'mat' && it.needBy) {
        body.appendChild(el('span', 'need' + (!it.done && it.needBy < tk ? ' late' : ''), (relName(it.needBy) || shortDate(it.needBy)) + '까지 필요'));
      }
      body.addEventListener('click', function () { openEdit(list, it); });
      li.append(grip, chk, body);
      ul.appendChild(li);
    });
  }

  // ---------- 출역 용역 ----------
  function renderCrew() {
    var row = $('crewRow'); row.textContent = '';
    var crew = (state.days[viewDate] && state.days[viewDate].crew) || [];
    row.appendChild(el('span', 'lbl', '용역'));
    crew.forEach(function (c) {
      var a = el('a', (c.phone ? '' : 'nophone') + (c.safe ? ' safe' : c.signal ? ' signal' : ''));
      a.appendChild(svg('i-phone')); a.appendChild(document.createTextNode(c.name));
      if (c.safe) a.appendChild(el('span', 'stag', '안전'));
      else if (c.signal) a.appendChild(el('span', 'stag sig', '신호'));
      if (c.phone) { a.href = 'tel:' + c.phone.replace(/[^\d+]/g, ''); a.setAttribute('aria-label', c.name + '에게 전화'); }
      else { a.href = '#'; a.addEventListener('click', function (e) { e.preventDefault(); openCrew(); }); }
      row.appendChild(a);
    });
    var add = el('button', 'chip add', crew.length ? '편집' : '+ 출역 용역');
    add.addEventListener('click', openCrew);
    row.appendChild(add);
  }
  function crewInputs() { return Array.prototype.slice.call($('crewRows').querySelectorAll('input')); }
  function openCrew() {
    var crew = (state.days[viewDate] && state.days[viewDate].crew) || [];
    $('crewTitle').textContent = shortName(viewDate) + ' 출역 용역';
    var box = $('crewRows'); box.textContent = '';
    for (var i = 0; i < MAX_CREW; i++) {
      var c = crew[i] || {};
      var nm = el('input'); nm.placeholder = '이름'; nm.value = c.name || ''; nm.dataset.k = 'name';
      var ph = el('input'); ph.type = 'tel'; ph.placeholder = '전화번호'; ph.value = c.phone || ''; ph.dataset.k = 'phone';
      nm.addEventListener('change', (function (n, p) { return function () { if (!p.value && state.contacts[n.value.trim()]) p.value = state.contacts[n.value.trim()]; }; })(nm, ph));
      var sf = el('button', 'crewSafe', '안전'); sf.type = 'button'; setPressed(sf, !!c.safe);
      sf.setAttribute('aria-label', (i + 1) + '번째 용역 안전 용역 표시');
      var sg = el('button', 'crewSafe crewSig', '신호'); sg.type = 'button'; setPressed(sg, !c.safe && !!c.signal);
      sg.setAttribute('aria-label', (i + 1) + '번째 용역 타설 신호수 표시');
      // 안전·신호는 둘 중 하나만 (한 사람을 두 번 세지 않게)
      sf.addEventListener('click', (function (b, o) { return function () { var on = !isPressed(b); setPressed(b, on); if (on) setPressed(o, false); }; })(sf, sg));
      sg.addEventListener('click', (function (b, o) { return function () { var on = !isPressed(b); setPressed(b, on); if (on) setPressed(o, false); }; })(sg, sf));
      box.append(el('span', null, i + 1), nm, ph, sf, sg);
    }
    renderRecent();
    openDlg('crewDlg');
  }
  // 최근 출역 순서(가장 최근에 나온 사람부터)로 이름을 모은다
  function recentCrew() {
    var seen = {}, out = [];
    var tk = todayKey();
    Object.keys(state.days).filter(function (k) { return k <= tk && k !== viewDate; }).sort().reverse().forEach(function (k) {
      (state.days[k].crew || []).forEach(function (c) {
        if (seen[c.name]) { seen[c.name].count++; return; }
        seen[c.name] = { name: c.name, phone: state.contacts[c.name] || '', last: k, count: 1 }; // 번호는 저장된 연락처에서만
        out.push(seen[c.name]);
      });
    });
    return out;
  }
  function renderRecent() {
    var rec = $('crewRecent'); rec.textContent = '';
    var list = recentCrew().slice(0, 30);
    $('crewRecentWrap').hidden = !list.length;
    list.forEach(function (c) {
      var b = el('button', 'rc');
      b.appendChild(el('span', 'rn', c.name));
      b.appendChild(el('span', 'rd', (relName(c.last) || shortDate(c.last)) + (c.count > 1 ? ' · ' + c.count + '회' : '')));
      b.addEventListener('click', function () { putCrew(c.name, c.phone); });
      rec.appendChild(b);
    });
    var n = Object.keys(state.contacts).length;
    $('crewClear').hidden = !n;
  }
  $('crewClear').addEventListener('click', function () {
    var n = Object.keys(state.contacts).length;
    if (!confirm('저장된 용역 전화번호 ' + n + '개를 지울까요? (날짜별 출역 기록은 그대로 남습니다)')) return;
    snapshot(); state.contacts = {}; save(); renderRecent(); show('저장된 전화번호를 지웠습니다.', false, true);
  });
  function putCrew(name, phone) {
    var ins = crewInputs();
    for (var i = 0; i < ins.length; i += 2) if (ins[i].value.trim() === name) return;
    var sfs = $('crewRows').querySelectorAll('.crewSafe:not(.crewSig)'), sgs = $('crewRows').querySelectorAll('.crewSig');
    for (var j = 0; j < ins.length; j += 2) if (!ins[j].value.trim()) { ins[j].value = name; ins[j + 1].value = phone || ''; if (sfs[j / 2]) setPressed(sfs[j / 2], false); if (sgs[j / 2]) setPressed(sgs[j / 2], false); return; } // 안전·신호 표시는 그 날만: 불러올 때 따라오지 않음
    show('용역은 ' + MAX_CREW + '명까지 적을 수 있습니다.', true);
  }
  $('crewPrev').addEventListener('click', function () {
    var keys = Object.keys(state.days).filter(function (k) { return k < viewDate && state.days[k].crew && state.days[k].crew.length; }).sort();
    if (!keys.length) { show('이전에 기록한 용역이 없습니다.', true); return; }
    state.days[keys[keys.length - 1]].crew.forEach(function (c) { putCrew(c.name, c.phone); });
  });
  $('crewSave').addEventListener('click', function () {
    var ins = crewInputs(), sfs = $('crewRows').querySelectorAll('.crewSafe:not(.crewSig)'), sgs = $('crewRows').querySelectorAll('.crewSig'), crew = [];
    for (var i = 0; i < ins.length; i += 2) {
      var n = ins[i].value.trim(), p = ins[i + 1].value.trim();
      if (!n) continue;
      var c = p ? { name: n, phone: p } : { name: n };
      if (sfs[i / 2] && isPressed(sfs[i / 2])) c.safe = true;
      else if (sgs[i / 2] && isPressed(sgs[i / 2])) c.signal = true;
      crew.push(c);
    }
    snapshot();
    var d = day(viewDate);
    if (crew.length) d.crew = crew; else delete d.crew;
    crew.forEach(function (c) { if (c.phone) { delete state.contacts[c.name]; state.contacts[c.name] = c.phone; } });
    cleanup(viewDate); save(); closeDlg($('crewDlg')); render();
    var ns = crew.filter(function (c) { return c.safe; }).length, ng = crew.filter(function (c) { return c.signal; }).length;
    var tg = [ns ? '안전 ' + ns + '명' : '', ng ? '신호 ' + ng + '명' : ''].filter(Boolean).join(', ');
    show('용역 ' + crew.length + '명을 기록했습니다' + (tg ? ' (' + tg + ')' : '') + '.', false, true);
  });
  function addCrewByVoice(date, names, heard, safe) {
    snapshot();
    var d = day(date), crew = d.crew || [], added = [], marked = [];
    names.forEach(function (n) {
      var ex = crew.filter(function (c) { return c.name === n; })[0];
      if (ex) { if (safe && !ex.safe) { ex.safe = true; delete ex.signal; marked.push(n); } return; } // "안전 용역 ○○" → 이미 있는 사람은 그 날 안전으로 표시만
      if (crew.length >= MAX_CREW) return;
      var c = state.contacts[n] ? { name: n, phone: state.contacts[n] } : { name: n };
      if (safe) c.safe = true;
      crew.push(c); added.push(n);
    });
    d.crew = crew; cleanup(date); save(); tab = 'todo'; viewDate = date; render();
    var kind = safe ? ' 안전 용역: ' : ' 용역: ';
    if (!added.length && !marked.length) show('더 넣을 수 없습니다 (이미 있거나 ' + MAX_CREW + '명 초과).', true, false, heard);
    else show('✔ ' + shortName(date) + kind + added.concat(marked).join(', ') + (crew.length >= MAX_CREW ? ' (6명 다 참)' : ''), false, true, heard);
  }

  // ---------- 못 끝낸 일 넘기기 ----------
  function pendingBefore(tk) {
    var out = [];
    Object.keys(state.days).forEach(function (k) {
      if (k < tk) state.days[k].items.forEach(function (it) { if (!it.done && !it.div) out.push({ k: k, it: it }); });
    });
    return out;
  }
  function renderBanner(tk) {
    var b = $('carryBanner'), n = 0, label, from;
    if (viewDate === tk) { n = pendingBefore(tk).length; from = 'all'; label = '지난 날 못 끝낸 일 ' + n + '개'; }
    else if (viewDate < tk) {
      n = listItems('todo', viewDate).filter(function (i) { return !i.done && !i.div; }).length;
      from = viewDate; label = '이 날 못 끝낸 일 ' + n + '개';
    }
    if (!n) { b.hidden = true; return; }
    b.hidden = false; b.textContent = '';
    var btn = el('button', null, '오늘로 옮기기 →');
    btn.addEventListener('click', function () { carryOver(from); });
    b.append(el('span', null, label), btn);
  }
  function moveItem(it, fromDate, toDate) {
    var src = state.days[fromDate];
    src.items = src.items.filter(function (i) { return i !== it; });
    cleanup(fromDate);
    var dst = day(toDate);
    it.n = nextNum(dst.items); it.order = nextOrder(dst.items.filter(function (i) { return !i.done; }));
    if (fromDate < toDate || fromDate > toDate) it.from = it.from || fromDate;
    dst.items.push(it);
  }
  // 할 일을 다음 날 목록에 복사(오늘 것은 그대로). 끝나지 않은 세부 작업만 따라간다
  function nextDup(it, fromDate, toDate) { // toDate 없으면 다음 날
    var d = state.days[toDate || P.addDays(fromDate, 1)];
    return d && d.items.filter(function (i) { return !i.done && i.text === it.text && i.from === fromDate; })[0];
  }
  function copyToNext(it, fromDate, toDate) { // toDate 없으면 다음 날
    var to = toDate || P.addDays(fromDate, 1), dst = day(to);
    var c = { id: uid(), text: it.text, done: false, createdAt: Date.now(), from: fromDate };
    if (it.memo) c.memo = it.memo;
    if (it.important) c.important = true;
    if (it.safety) c.safety = true;
    var subs = (it.subs || []).filter(function (x) { return !x.done; }).map(function (x) { return { text: x.text, done: false }; });
    if (subs.length) c.subs = subs;
    c.n = nextNum(dst.items); c.order = nextOrder(dst.items.filter(function (i) { return !i.done; }));
    dst.items.push(c);
    return { to: to, n: c.n };
  }
  function carryOver(from) {
    var tk = todayKey();
    var list = pendingBefore(tk).filter(function (x) { return from === 'all' || x.k === from; });
    if (!list.length) return;
    snapshot();
    list.sort(function (a, b) { return a.k < b.k ? -1 : a.k > b.k ? 1 : ord(a.it) - ord(b.it); });
    list.forEach(function (x) { moveItem(x.it, x.k, tk); });
    save(); viewDate = tk; render();
    show('못 끝낸 일 ' + list.length + '개를 오늘로 옮겼습니다.', false, true);
  }

  // ---------- 끌어서 순서 바꾸기·날짜 옮기기 ----------
  var drag = null;
  function dropTargets() {
    var tk = todayKey(), out = [];
    function push(k) { if (k !== viewDate && out.indexOf(k) < 0) out.push(k); }
    if (viewDate !== tk) push(tk);
    push(P.addDays(viewDate, 1)); push(P.addDays(viewDate, 2));
    return out;
  }
  // 완료 순간: 그 줄이 검정 바탕·흰 글씨로 바뀐 뒤 완료 목록으로 넘어간다
  function celebrate(li, then) {
    if (li.dataset.busy) return; li.dataset.busy = '1';
    li.classList.add('celebrate');
    if (navigator.vibrate) try { navigator.vibrate(12); } catch (x) {}
    setTimeout(then, 380);
  }
  // 스쳐서 잘못 옮겨지지 않게: 손잡이는 0.25초, 줄은 0.5초 가만히 눌러야 끌기 시작.
  // 그 전에 손가락이 조금이라도(8px) 움직이면 그냥 스크롤로 본다
  var lp = null, lastDragEnd = 0;
  function bindLongPress(li, it, list) {
    li.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    li.addEventListener('pointerdown', function (e) {
      if (drag || (e.button !== undefined && e.button !== 0)) return;
      if (e.target.closest('button, a, input')) return; // 체크·✕는 원래 동작
      var hold = e.target.closest('.grip') ? 250 : 500;
      cancelLp();
      var x0 = e.clientX, y0 = e.clientY;
      lp = { pid: e.pointerId, x: x0, y: y0, li: li, timer: setTimeout(function () {
        var p = lp; lp = null;
        if (p) p.li.classList.remove('pressing');
        if (!p || drag || !li.isConnected) return; // 그 사이 화면이 다시 그려졌으면 취소
        if (navigator.vibrate) try { navigator.vibrate(15); } catch (x) {}
        beginDrag({ e0: { x: x0, y: y0 }, li: li, it: it, list: list, pid: p.pid }, null);
      }, hold) };
      li.classList.add('pressing');
    });
  }
  function cancelLp() { if (lp) { clearTimeout(lp.timer); lp.li.classList.remove('pressing'); lp = null; } }
  document.addEventListener('pointermove', function (e) {
    if (lp && e.pointerId === lp.pid && Math.abs(e.clientX - lp.x) + Math.abs(e.clientY - lp.y) > 8) cancelLp();
  });
  document.addEventListener('pointerup', cancelLp);
  document.addEventListener('pointercancel', cancelLp);
  // 끄는 동안에는 화면이 스크롤되지 않게
  document.addEventListener('touchmove', function (e) { if (drag && e.cancelable) e.preventDefault(); }, { passive: false });
  // 끌기를 끝낸 직후의 '누름'은 수정창을 열지 않게
  document.addEventListener('click', function (e) { if (Date.now() - lastDragEnd < 400 && !e.target.closest('#undoBtn')) { e.stopPropagation(); e.preventDefault(); } }, true);
  function beginDrag(p, e) {
    var li = p.li, it = p.it, list = p.list;
    if (!li.isConnected) return;
    var rect = li.getBoundingClientRect();
    var ghost = li.cloneNode(true); ghost.classList.add('ghost'); ghost.classList.remove('flash', 'pressing', 'justDone');
    ghost.style.width = rect.width + 'px'; ghost.style.left = rect.left + 'px'; ghost.style.top = rect.top + 'px';
    document.body.appendChild(ghost);
    li.classList.remove('pressing');
    li.classList.add('placeholder');
    document.body.classList.add('dragging');
    var bar = $('dropbar'); bar.textContent = '';
    if (list === 'todo') {
      // 두 줄: 옮기기 / 복사 (구분선은 옮기기만)
      (it.div ? ['move'] : ['move', 'copy']).forEach(function (mode) {
        var row = el('div', 'dropRow ' + mode);
        row.appendChild(el('span', 'dropLbl', mode === 'copy' ? '복사' : '옮기기'));
        dropTargets().forEach(function (k) {
          var b = el('div', 'drop'); b.dataset.date = k; b.dataset.mode = mode;
          b.appendChild(document.createTextNode((relName(k) || shortDate(k)) + '로'));
          b.appendChild(el('small', null, shortDate(k)));
          row.appendChild(b);
        });
        bar.appendChild(row);
      });
      bar.hidden = false;
    }
    var before = Array.prototype.map.call(li.parentNode.children, function (x) { return x.dataset.id; }).join(',');
    drag = { li: li, it: it, list: list, ghost: ghost, dy: p.e0.y - rect.top, ul: li.parentNode, over: null, copy: false, inBar: false, pid: p.pid, before: before, y0: p.e0.y, moved: false };
  }
  function onDragMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    e.preventDefault();
    drag.ghost.style.top = (e.clientY - drag.dy) + 'px';
    // 끌기 시작 후 14px 넘게 움직이기 전에는 자리를 바꾸지 않는다 (길게 누르고 손가락이 살짝 떨려도 그대로)
    if (!drag.moved) { if (Math.abs(e.clientY - drag.y0) < 14) return; drag.moved = true; }
    var target = document.elementFromPoint(e.clientX, e.clientY);
    var drop = target && target.closest && target.closest('.drop');
    Array.prototype.forEach.call($('dropbar').querySelectorAll('.drop'), function (d) { d.classList.toggle('over', d === drop); });
    drag.over = drop ? drop.dataset.date : null; drag.copy = !!drop && drop.dataset.mode === 'copy'; drag.ghost.classList.toggle('seeThru', !!drop);
    drag.inBar = !drop && !!(target && target.closest && target.closest('#dropbar')); // 글자·칸 사이 틈
    if (drop || drag.inBar) return;
    // 같은 목록 안에서 자리 찾기
    var kids = Array.prototype.slice.call(drag.ul.children), pi = kids.indexOf(drag.li);
    var sibs = kids.filter(function (x) { return x !== drag.li; });
    var ref = null, found = false;
    for (var i = 0; i < sibs.length; i++) {
      var r = sibs[i].getBoundingClientRect(), tf = getComputedStyle(sibs[i]).transform;
      var dy = tf && tf !== 'none' ? new DOMMatrixReadOnly(tf).m42 : 0; // 미끄러지는 중인 줄은 도착할 자리로 계산
      // 여유: 옆 줄의 가운데를 줄 높이의 25%만큼 더 넘어가야 자리를 바꾼다 (경계에서 왔다 갔다 하지 않게)
      var m = r.height * 0.25, below = kids.indexOf(sibs[i]) > pi;
      if (e.clientY < r.top - dy + r.height / 2 + (below ? m : -m)) { ref = sibs[i]; found = true; break; }
    }
    if (found ? drag.li.nextSibling !== ref : drag.ul.lastChild !== drag.li) slideTo(drag.ul, drag.li, ref);
    // 화면 끝에 가까우면 자동 스크롤
    var bottom = $('dropbar').hidden ? window.innerHeight - 150 : $('dropbar').getBoundingClientRect().top - 30; // 날짜 칸 바로 위
    if (e.clientY < 140) window.scrollBy(0, -8); else if (e.clientY > bottom) window.scrollBy(0, 8);
  }
  // 자리가 바뀌면 다른 줄들이 '착' 미끄러져 맞춰진다 (FLIP)
  function slideTo(ul, li, ref) {
    var kids = Array.prototype.slice.call(ul.children), before = kids.map(function (k) { return k.getBoundingClientRect().top; });
    if (ref) ul.insertBefore(li, ref); else ul.appendChild(li);
    kids.forEach(function (k, i) {
      var d = before[i] - k.getBoundingClientRect().top;
      if (!d) return;
      k.style.transition = 'none'; k.style.transform = 'translateY(' + d + 'px)';
      k.getBoundingClientRect();
      k.style.transition = 'transform .17s cubic-bezier(.2,.8,.3,1)'; k.style.transform = '';
    });
    if (navigator.vibrate) try { navigator.vibrate(4); } catch (x) {}
  }
  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.pid)) return;
    var d = drag; drag = null; lastDragEnd = Date.now();
    var g = d.ghost;
    if (d.over || d.inBar || (e && e.type === 'pointercancel')) g.remove();
    else { // 놓은 자리로 '착' 내려앉기
      var to = d.li.getBoundingClientRect();
      g.style.transition = 'top .15s ease-out, left .15s ease-out, transform .15s ease-out, box-shadow .15s';
      g.style.top = to.top + 'px'; g.style.left = to.left + 'px'; g.classList.add('settle');
      setTimeout(function () { g.remove(); }, 170);
    }
    d.li.classList.remove('placeholder');
    document.body.classList.remove('dragging');
    $('dropbar').hidden = true;
    if ((e && e.type === 'pointercancel') || d.inBar) { render(); return; } // 날짜 칸을 비껴 놓으면 아무것도 바꾸지 않는다
    if (d.over && d.copy) { // 원래 날짜에는 그대로 두고 그 날에 하나 더
      var dup = nextDup(d.it, viewDate, d.over);
      if (dup) { render(); show(shortName(d.over) + ' 목록에 이미 있습니다 (' + dup.n + '번): ' + d.it.text, true); return; }
      snapshot();
      var cp = copyToNext(d.it, viewDate, d.over);
      save(); render();
      show('➕ ' + d.it.n + '번을 ' + shortName(cp.to) + '로 복사했습니다 (' + cp.n + '번).', false, true);
      return;
    }
    if (d.over) {
      snapshot();
      var oldN = d.it.n;
      moveItem(d.it, viewDate, d.over);
      save(); render();
      show(d.it.div ? '↪ 구분선을 ' + shortName(d.over) + '로 옮겼습니다.' : '↪ ' + oldN + '번을 ' + shortName(d.over) + '로 옮겼습니다 (' + d.it.n + '번).', false, true);
      return;
    }
    var ids = Array.prototype.map.call(d.ul.children, function (x) { return x.dataset.id; });
    if (ids.join(',') === d.before) { render(); return; } // 제자리에 놓음
    snapshot();
    var items = listItems(d.list, viewDate);
    ids.forEach(function (id, i) { var it = items.filter(function (x) { return x.id === id; })[0]; if (it) it.order = i + 1; });
    save(); flashId = d.it.id; render(); show('순서를 바꿨습니다.', false, true);
  }
  document.addEventListener('pointermove', onDragMove, { passive: false });
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);

  // ---------- 명령 실행 ----------
  function act(cmd, heard) {
    var list = cmd.type === 'copynext' ? 'todo' : cmd.list || (cmd.dateSaid && cmd.type !== 'add' ? 'todo' : tab);
    if (cmd.type === 'unknown') { show(cmd.error, true, false, heard); return; }
    if (cmd.type === 'crew') { addCrewByVoice(cmd.date, cmd.names, heard, !!cmd.safe); return; }
    if (cmd.type === 'show') {
      tab = list;
      if (list === 'todo') viewDate = cmd.date;
      render();
      if (cmd.laterShow && !state.later.items.length) { show('나중에 할 일이 아직 없습니다. "나중에 할일 창고 정리"처럼 말해 보세요.', false, false, heard); return; }
      if (cmd.laterShow) { $('laterWrap').scrollIntoView({ block: 'center', behavior: 'smooth' }); show('나중에 할 일은 할 일 목록 아래에 있습니다.', false, false, heard); return; }
      show((list === 'mat' ? '자재 관리' : shortName(cmd.date) + ' 목록') + '을 엽니다.', false, false, heard);
      return;
    }
    if (cmd.type === 'divider') {
      snapshot();
      var dv = { id: uid(), div: true, text: '', done: false, createdAt: Date.now(), n: 0 };
      var arr = tab === 'mat' ? state.mat.items : day(viewDate).items;
      dv.order = nextOrder(arr.filter(function (i) { return !i.done; }));
      arr.push(dv); save(); flashId = dv.id; render();
      show('― 구분선을 맨 아래에 넣었습니다. ⠿를 잡고 원하는 곳으로 옮기세요.', false, true, heard);
      return;
    }
    if (cmd.type === 'add' && list === 'later') {
      snapshot();
      var lv = { id: uid(), text: cmd.text, createdAt: Date.now(), order: state.later.items.length + 1 };
      if (cmd.important) lv.important = true;
      if (cmd.safety) lv.safety = true;
      state.later.items.push(lv);
      save(); tab = 'todo'; flashId = lv.id; render();
      show('• 나중에 할 일 추가: ' + (lv.important ? '★ ' : '') + (lv.safety ? '[안전] ' : '') + lv.text + ' (매일 목록 아래에 보입니다)', false, true, heard);
      return;
    }
    if (list === 'mat' && /^(safety|unsafety|sub|subdone|subundo|subdel)$/.test(cmd.type)) {
      show('자재 목록은 내용·중요·참고링크·메모·구매사유만 씁니다. 글자를 눌러 고쳐 주세요.', true, false, heard); return;
    }
    if (cmd.type === 'later' && list === 'mat') { show('자재 목록은 나중에 할 일로 옮길 수 없습니다. 할 일 탭에서 해 주세요.', true, false, heard); return; }
    if (cmd.type === 'add') {
      snapshot();
      var it = { id: uid(), text: cmd.text, done: false, createdAt: Date.now() }, msg;
      if (cmd.important) it.important = true;
      if (cmd.safety) it.safety = true;
      var tags = (it.important ? '★ ' : '') + (it.safety ? '[안전] ' : '');
      if (list === 'mat') {
        it.n = nextNum(state.mat.items); it.order = nextOrder(state.mat.items.filter(function (i) { return !i.done; }));
        delete it.safety; // 자재는 내용·중요·참고링크·메모·구매사유만
        state.mat.items.push(it);
        msg = '✔ 자재 ' + it.n + '번 추가: ' + (it.important ? '★ ' : '') + it.text + ' (글자를 눌러 링크·사유 입력)';
      } else {
        var d = day(cmd.date);
        it.n = nextNum(d.items); it.order = nextOrder(d.items.filter(function (i) { return !i.done; }));
        d.items.push(it); viewDate = cmd.date;
        msg = '✔ ' + shortName(cmd.date) + ' ' + it.n + '번 추가: ' + tags + it.text;
      }
      save(); tab = list; flashId = it.id; render();
      show(msg, false, true, heard);
      return;
    }
    var date = list === 'mat' ? null : cmd.date;
    var items = listItems(list, date);
    var item = items.filter(function (i) { return i.n === cmd.n; })[0];
    var where = list === 'mat' ? '자재 목록' : shortName(cmd.date) + ' 목록';
    if (!item) {
      tab = list; if (date) viewDate = date; render();
      show(where + '에 ' + cmd.n + '번이 없습니다.', true, false, heard);
      return;
    }
    if (/^sub(done|undo|del)$/.test(cmd.type) && !(item.subs || [])[cmd.sub - 1]) {
      tab = list; if (date) viewDate = date; render();
      show((list === 'mat' ? '자재 ' : '') + cmd.n + '번에 세부 ' + cmd.sub + '이(가) 없습니다.', true, false, heard); return;
    }
    if (cmd.type === 'later' && item.done) { // 완료한 일은 그 날 실적으로 남겨 둔다
      tab = 'todo'; viewDate = date; render();
      show(cmd.n + '번은 이미 완료한 일이라 나중에 할 일로 옮기지 않습니다.', true, false, heard); return;
    }
    var dupN = cmd.type === 'copynext' && nextDup(item, date);
    if (dupN) { // 이미 복사돼 있으면 되돌리기 기록을 건드리지 않고 안내만
      tab = 'todo'; render();
      show(shortName(P.addDays(date, 1)) + ' 목록에 이미 있습니다 (' + dupN.n + '번): ' + item.text, true, false, heard); return;
    }
    snapshot();
    var pre = list === 'mat' ? '자재 ' : '', m;
    if (cmd.type === 'complete') {
      if (item.done) m = pre + cmd.n + '번은 이미 ' + (list === 'mat' ? '신청 완료' : '완료') + '되어 있습니다.';
      else { item.done = true; item.doneAt = Date.now(); doneFlashId = item.id; m = '✔ ' + pre + cmd.n + '번 ' + (list === 'mat' ? '신청 완료' : '완료') + ': ' + item.text; }
    } else if (cmd.type === 'uncomplete') {
      if (!item.done) m = pre + cmd.n + '번은 아직 완료 전입니다.';
      else { item.done = false; delete item.doneAt; item.order = nextOrder(items.filter(function (i) { return !i.done; })); m = '↩ ' + pre + cmd.n + '번 완료 취소: ' + item.text; }
    } else if (cmd.type === 'delete') {
      if (list === 'mat') state.mat.items = items.filter(function (i) { return i !== item; });
      else { state.days[date].items = items.filter(function (i) { return i !== item; }); cleanup(date); }
      m = '🗑 ' + pre + cmd.n + '번 삭제: ' + item.text;
    } else if (cmd.type === 'edit') {
      var old = item.text; item.text = cmd.text;
      m = '✎ ' + pre + cmd.n + '번 수정: ' + old + ' → ' + cmd.text;
    } else if (cmd.type === 'later') {
      toLater(item, date);
      save(); tab = 'todo'; viewDate = date; flashId = item.id; render();
      show('• ' + cmd.n + '번을 나중에 할 일로 옮겼습니다 (번호 없이 매일 아래에): ' + item.text, false, true, heard);
      return;
    } else if (cmd.type === 'copynext') {
      var cp = copyToNext(item, date);
      m = '➕ ' + cmd.n + '번을 ' + shortName(cp.to) + ' 목록에 추가했습니다 (' + cp.n + '번): ' + item.text;
    } else if (cmd.type === 'safety' || cmd.type === 'unsafety') {
      if (cmd.type === 'safety') item.safety = true; else delete item.safety;
      m = pre + cmd.n + '번 안전 표시 ' + (cmd.type === 'safety' ? '켬' : '끔') + ': ' + item.text;
    } else if (cmd.type === 'sub') {
      item.subs = item.subs || [];
      item.subs.push({ text: cmd.text, done: false });
      m = '✔ ' + pre + cmd.n + '번 세부 ' + item.subs.length + ' 추가: ' + cmd.text;
    } else if (cmd.type === 'subdone' || cmd.type === 'subundo' || cmd.type === 'subdel') {
      var sb = (item.subs || [])[cmd.sub - 1];
      if (cmd.type === 'subdel') { item.subs.splice(cmd.sub - 1, 1); if (!item.subs.length) delete item.subs; m = '🗑 ' + pre + cmd.n + '번 세부 ' + cmd.sub + ' 삭제: ' + sb.text; }
      else {
        sb.done = cmd.type === 'subdone';
        var left = item.subs.filter(function (x) { return !x.done; }).length;
        m = (sb.done ? '✔ ' : '↩ ') + pre + cmd.n + '번 세부 ' + cmd.sub + (sb.done ? ' 완료' : ' 완료 취소') + ': ' + sb.text +
          (sb.done && !left && !item.done ? ' · 세부 작업을 다 했습니다' : '');
      }
    } else if (cmd.type === 'important' || cmd.type === 'unimportant') {
      if (cmd.type === 'important') item.important = true; else delete item.important;
      m = pre + cmd.n + '번 중요 표시 ' + (cmd.type === 'important' ? '켬' : '끔') + ': ' + item.text;
    }
    save(); tab = list; if (date) viewDate = date; flashId = item.id; render();
    show(m, false, true, heard);
  }

  function run(alts, fromVoice) {
    var cmd = P.parseBest(alts, viewDate, todayKey());
    act(cmd, fromVoice ? '들은 말: "' + cmd.heard + '"' : null);
  }

  // ---------- 자세히 수정 ----------
  var editing = null;
  function setPressed(b, on) { b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  function isPressed(b) { return b.getAttribute('aria-pressed') === 'true'; }
  ['editImportant', 'editSafety'].forEach(function (id) { $(id).addEventListener('click', function () { setPressed($(id), !isPressed($(id))); }); });
  function openEdit(list, it) {
    editing = { list: list, id: it.id, date: viewDate };
    $('editTitle').textContent = list === 'later' ? '나중에 할 일 수정' : (list === 'mat' ? '자재 ' : '') + it.n + '번 수정';
    $('editText').value = it.text;
    $('editMemo').value = it.memo || '';
    var isMat = list === 'mat'; // 자재: 내용·중요·참고링크·메모·구매사유만
    $('editLinkWrap').hidden = $('editReasonWrap').hidden = !isMat;
    $('editSafety').hidden = isMat;
    $('editSubsWrap').hidden = $('editDateWrap').hidden = isMat;
    $('editLink').value = it.link || ''; $('editReason').value = it.reason || '';
    setPressed($('editImportant'), !!it.important);
    setPressed($('editSafety'), !!it.safety);
    $('editDateLabel').textContent = list === 'mat' ? '필요일 (없으면 비워 두기)' : list === 'later' ? '날짜 (고르면 그 날 할 일로 옮겨짐)' : '날짜 (바꾸면 그 날로 옮겨짐)';
    $('editDate').value = list === 'mat' ? (it.needBy || '') : list === 'later' ? '' : viewDate;
    $('editNext').hidden = list !== 'todo';
    $('editLater').hidden = list === 'mat' || !!it.done;
    $('editLater').textContent = list === 'later' ? shortName(viewDate) + ' 할 일로 옮기기' : '나중에 할 일로 (번호 없이 매일 아래에)';
    $('editNext').textContent = shortName(P.addDays(viewDate, 1)) + ' 목록에 추가';
    editing.subs = (it.subs || []).map(function (x) { return { text: x.text, done: !!x.done }; });
    renderEditSubs();
    $('subNew').value = '';
    openDlg('editDlg');
  }
  function renderEditSubs() {
    var box = $('editSubs'); box.textContent = '';
    editing.subs.forEach(function (sb, i) {
      var row = el('div', 'subEdit' + (sb.done ? ' on' : ''));
      var c = el('button', 'subchk'); c.type = 'button'; c.appendChild(svg('i-check'));
      c.addEventListener('click', function () { sb.done = !sb.done; renderEditSubs(); });
      var inp = el('input'); inp.value = sb.text; inp.addEventListener('input', function () { sb.text = inp.value; });
      var x = el('button', 'subx', '✕'); x.type = 'button'; x.setAttribute('aria-label', '세부 ' + (i + 1) + ' 지우기');
      x.addEventListener('click', function () { editing.subs.splice(i, 1); renderEditSubs(); });
      row.append(c, inp, x); box.appendChild(row);
    });
  }
  function addEditSub() {
    var v = $('subNew').value.trim(); if (!v || !editing) return;
    editing.subs.push({ text: v, done: false }); $('subNew').value = ''; renderEditSubs(); $('subNew').focus();
  }
  $('subAdd').addEventListener('click', addEditSub);
  $('subNew').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addEditSub(); } });

  $('editSave').addEventListener('click', function () {
    if (!editing) return;
    var it = findById(editing.list, editing.date, editing.id);
    var text = $('editText').value.trim();
    if (!it) { closeDlg($('editDlg')); return; }
    if (!text) { $('editText').focus(); return; }
    var lk = normLink($('editLink').value);
    if (editing.list === 'mat' && $('editLink').value.trim() && !lk) { $('editLink').focus(); show('참고링크는 인터넷 주소(https://…)로 넣어 주세요.', true); return; } // 아무것도 바꾸기 전에 검사
    snapshot();
    it.text = text;
    var memo = $('editMemo').value.trim();
    if (memo) it.memo = memo; else delete it.memo;
    if (editing.list === 'mat') {
      var rs = $('editReason').value.trim();
      if (lk) it.link = lk; else delete it.link;
      if (rs) it.reason = rs; else delete it.reason;
      if (isPressed($('editImportant'))) it.important = true; else delete it.important;
      save(); flashId = it.id; closeDlg($('editDlg')); editing = null; render();
      show('✎ 자재 ' + it.n + '번 수정했습니다.', false, true); return;
    }
    if (isPressed($('editImportant'))) it.important = true; else delete it.important;
    if (isPressed($('editSafety'))) it.safety = true; else delete it.safety;
    var pendingSub = $('subNew').value.trim();
    if (pendingSub) editing.subs.push({ text: pendingSub, done: false });
    var subs = editing.subs.map(function (x) { return { text: x.text.trim(), done: !!x.done }; }).filter(function (x) { return x.text; });
    if (subs.length) it.subs = subs; else delete it.subs;
    var dv = $('editDate').value, msg = editing.list === 'later' ? '✎ 나중에 할 일을 수정했습니다.' : '✎ ' + it.n + '번 수정했습니다.';
    if (editing.list === 'later') {
      if (dv) { var mv = fromLater(it, dv); viewDate = dv; it = mv; msg = '✎ ' + shortName(dv) + ' ' + mv.n + '번으로 옮겼습니다.'; }
    }
    else if (editing.list === 'mat') { if (dv) it.needBy = dv; else delete it.needBy; }
    else if (dv && dv !== editing.date) {
      if (it.done) { delete it.doneAt; it.done = false; }
      moveItem(it, editing.date, dv);
      viewDate = dv;
      msg = '✎ ' + shortName(dv) + ' ' + it.n + '번으로 옮겼습니다.';
    }
    save(); flashId = it.id; closeDlg($('editDlg')); editing = null; render();
    show(msg, false, true);
  });
  $('editNext').addEventListener('click', function () {
    if (!editing) return;
    var it = findById(editing.list, editing.date, editing.id); closeDlg($('editDlg'));
    if (it) act({ type: 'copynext', list: 'todo', date: editing.date, n: it.n }, null);
    editing = null;
  });
  $('editLater').addEventListener('click', function () {
    if (!editing) return;
    var ed = editing, it = findById(ed.list, ed.date, ed.id); closeDlg($('editDlg')); editing = null;
    if (!it) return;
    if (ed.list === 'todo') { act({ type: 'later', list: 'todo', date: ed.date, n: it.n }, null); return; }
    snapshot();
    var c = fromLater(it, viewDate);
    save(); tab = 'todo'; flashId = c.id; render();
    show('↑ ' + shortName(viewDate) + ' ' + c.n + '번으로 옮겼습니다: ' + c.text, false, true);
  });
  $('editDelete').addEventListener('click', function () {
    if (!editing) return;
    if (editing.list === 'later') {
      var lt = findById('later', null, editing.id); closeDlg($('editDlg')); editing = null;
      if (!lt) return;
      snapshot(); state.later.items = state.later.items.filter(function (i) { return i !== lt; });
      save(); render(); show('🗑 나중에 할 일 삭제: ' + lt.text, false, true); return;
    }
    var it = findById(editing.list, editing.date, editing.id); closeDlg($('editDlg'));
    if (it) act({ type: 'delete', list: editing.list, date: editing.date, n: it.n }, null);
    editing = null;
  });

  // ---------- 완료 작업 정리 (용역 출역한 날만) ----------
  function buildReport() {
    var range = $('reportRange').value, now = new Date(), from = '0000', to = '9999';
    function k(y, m, d) { return P.dateKey(new Date(y, m, d)); }
    if (range === 'month') { from = k(now.getFullYear(), now.getMonth(), 1); to = k(now.getFullYear(), now.getMonth() + 1, 0); }
    else if (range === 'last') { from = k(now.getFullYear(), now.getMonth() - 1, 1); to = k(now.getFullYear(), now.getMonth(), 0); }
    else if (range === '3m') { from = k(now.getFullYear(), now.getMonth() - 2, 1); to = k(now.getFullYear(), now.getMonth() + 1, 0); }
    var keys = Object.keys(state.days).filter(function (dk) {
      var d = state.days[dk]; return dk >= from && dk <= to && d.crew && d.crew.length;
    }).sort();
    var out = [], doneTotal = 0;
    keys.forEach(function (dk) {
      var d = state.days[dk], dt = P.keyToDate(dk);
      out.push(dt.getFullYear() + '.' + (dt.getMonth() + 1) + '.' + dt.getDate() + ' (' + DOW[dt.getDay()] + ')');
      out.push('용역: ' + d.crew.map(function (c) { return c.name + (c.safe ? '(안전)' : c.signal ? '(신호)' : ''); }).join(', '));
      var done = d.items.filter(function (i) { return i.done; }).sort(function (a, b) { return (a.doneAt || 0) - (b.doneAt || 0); });
      if (!done.length) out.push('- (완료 작업 없음)');
      done.forEach(function (i) {
        out.push('- ' + (i.important ? '[중요] ' : '') + (i.safety ? '[안전] ' : '') + i.text);
        (i.subs || []).forEach(function (sb) { out.push('   · ' + sb.text + (sb.done ? '' : ' (미완료)')); });
      });
      doneTotal += done.length;
      out.push('');
    });
    // 맨 위: 달마다 총 용역 수와 그중 안전 용역·타설 신호수 (날짜마다 1명씩 센 연인원)
    var months = {}, mkeys = [];
    function m0() { return { all: 0, safe: 0, sig: 0 }; }
    if (range === 'all') keys.forEach(function (dk) { var m = dk.slice(0, 7); if (!months[m]) { months[m] = m0(); mkeys.push(m); } });
    else for (var mk = from.slice(0, 7); mk <= to.slice(0, 7); mk = P.addDays(mk + '-01', 32).slice(0, 7)) { months[mk] = m0(); mkeys.push(mk); }
    keys.forEach(function (dk) {
      var m = dk.slice(0, 7); if (!(m in months)) return;
      state.days[dk].crew.forEach(function (c) { months[m].all++; if (c.safe) months[m].safe++; else if (c.signal) months[m].sig++; });
    });
    var head = [];
    mkeys.forEach(function (m, i) {
      if (i) head.push('');
      head.push((+m.slice(0, 4)) + '년 ' + (+m.slice(5, 7)) + '월 총 용역 수: ' + months[m].all + '명');
      head.push('- 안전용역 수: ' + months[m].safe + '명');
      head.push('- 타설 신호수: ' + months[m].sig + '명');
    });
    if (head.length) out = head.concat(['']).concat(out);
    $('reportText').value = keys.length ? out.join('\n').trim() : (head.length ? head.join('\n') + '\n\n' : '') + '이 기간에 용역이 출역한 날이 없습니다.\n(날짜 아래 "+ 출역 용역"에서 기록하면 여기 모입니다.)';
    $('reportInfo').textContent = keys.length ? keys.length + '일 · 완료 ' + doneTotal + '건' : '';
  }
  $('reportBtn').addEventListener('click', function () { buildReport(); openDlg('reportDlg'); $('reportText').scrollTop = 0; });
  $('reportRange').addEventListener('change', buildReport);
  $('reportCopy').addEventListener('click', function () {
    var ta = $('reportText'), text = ta.value;
    function done() { show('전체 복사했습니다. 카톡·문자에 붙여 넣으세요.'); }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
    function fallback() { ta.removeAttribute('readonly'); ta.select(); ta.setSelectionRange(0, text.length); var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} ta.setAttribute('readonly', ''); ok ? done() : show('복사하지 못했습니다. 글자를 길게 눌러 전체 선택 후 복사해 주세요.', true); }
  });

  // ---------- 알림줄 ----------
  var fbTimer = null;
  function show(msg, isErr, canUndo, heard) {
    var fb = $('feedback');
    fb.hidden = false; fb.classList.toggle('err', !!isErr);
    $('heard').textContent = heard || '';
    $('result').textContent = msg;
    $('undoBtn').hidden = !(canUndo && undoSnap);
    clearTimeout(fbTimer);
    fbTimer = setTimeout(function () { fb.hidden = true; }, isErr ? 9000 : canUndo ? 12000 : 5000);
  }
  $('undoBtn').addEventListener('click', function () {
    if (!undoSnap) return;
    var d = JSON.parse(undoSnap.data);
    state.days = d.days; state.mat = d.mat; state.later = d.later || { items: [] }; state.contacts = d.contacts || state.contacts;
    var issBack = undoSnap.issues; // 백업 불러오기에서만 담는다
    var lentBack = undoSnap.lent;
    viewDate = undoSnap.view; tab = undoSnap.tab; undoSnap = null;
    save();
    // 둘 다 되돌려 보고, 못 한 것만 모아서 알린다 (하나가 실패해도 다른 것은 되돌린다)
    var miss = [];
    if (lentBack && window.Lent && JSON.stringify(Lent.exportData()) !== JSON.stringify(lentBack) && !Lent.replace(lentBack)) miss.push('빌려준 자재/공구');
    if (issBack && window.Issues && !Issues.replace(issBack)) miss.push('현장 이슈');
    render();
    if (miss.length) show(miss.join('·') + '는 되돌리지 못했습니다. 폰 저장 공간을 확인해 주세요.', true); else show('되돌렸습니다.');
  });

  // ---------- 음성 ----------
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var rec = null, listening = false, finals = null, lastInterim = '';
  function setListening(on) { listening = on; $('micBtn').classList.toggle('listening', on); }
  function startVoice() {
    if (!SR) {
      show('이 브라우저는 음성 인식을 지원하지 않습니다. 입력칸을 누르고 키보드의 🎤(받아쓰기)를 써 주세요.', true);
      $('textInput').focus();
      return;
    }
    rec = new SR();
    rec.lang = 'ko-KR'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 5;
    finals = []; lastInterim = '';
    rec.onresult = function (e) {
      var interim = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        var res = e.results[i];
        if (res.isFinal) {
          // 후보(대안) 문장을 모두 모아 둔다 → 명령으로 알아들을 수 있는 것을 고름
          var alts = [];
          for (var a = 0; a < res.length; a++) alts.push(res[a].transcript.trim());
          finals.push(alts);
        } else interim += res[0].transcript;
      }
      if (interim) lastInterim = interim;
      var sofar = finals.map(function (f) { return f[0]; }).join(' ') + (interim ? ' ' + interim : '');
      var fb = $('feedback'); fb.hidden = false; fb.classList.remove('err');
      $('heard').textContent = '듣는 중';
      $('result').textContent = sofar.trim() || '…'; $('undoBtn').hidden = true;
      clearTimeout(fbTimer);
    };
    rec.onerror = function (e) {
      var m = {
        'not-allowed': '마이크 사용이 막혀 있습니다. 브라우저 설정에서 마이크를 허용해 주세요.',
        'service-not-allowed': '음성 인식을 쓸 수 없습니다. 입력칸의 키보드 🎤를 써 주세요.',
        'no-speech': '말소리가 들리지 않았습니다. 🎤를 누르고 0.5초 뒤에 또박또박 말해 주세요.',
        'network': '인터넷 연결이 약해 음성 인식이 안 됩니다. 글자로 입력해 주세요.',
        'audio-capture': '마이크를 찾지 못했습니다.'
      }[e.error];
      if (e.error !== 'aborted') show(m || '음성 인식 오류(' + e.error + '). 다시 눌러 주세요.', true);
      finals = []; lastInterim = '';
    };
    rec.onend = function () {
      setListening(false);
      var alts;
      if (finals && finals.length === 1) alts = finals[0];
      else if (finals && finals.length > 1) alts = [finals.map(function (f) { return f[0]; }).join(' ')];
      else if (lastInterim.trim()) alts = [lastInterim.trim()]; // 일부 폰은 '확정' 결과 없이 끝남 → 마지막으로 들은 말을 쓴다
      finals = []; lastInterim = '';
      if (alts && alts[0]) run(alts.filter(Boolean), true);
      else if (!$('feedback').classList.contains('err')) $('feedback').hidden = true;
    };
    try { rec.start(); setListening(true); show('듣는 중… 말씀하세요', false); $('heard').textContent = ''; }
    catch (e) { setListening(false); show('음성 인식을 시작하지 못했습니다. 다시 눌러 주세요.', true); }
  }
  $('micBtn').addEventListener('click', function () {
    if (listening && rec) { rec.stop(); return; }
    startVoice();
  });

  $('textForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = $('textInput').value.trim();
    if (!v) return;
    run([v], false);
    $('textInput').value = '';
  });

  // ---------- 탭·날짜 ----------
  $('tabTodo').addEventListener('click', function () { tab = 'todo'; render(); });
  $('tabMat').addEventListener('click', function () { if (listening && rec) rec.stop(); tab = 'mat'; render(); }); // 자재 관리에는 마이크가 없다
  $('tabPhoto').addEventListener('click', function () { tab = 'photo'; render(); });
  // 사진 기능에 문제가 생겨도 할 일 기능은 그대로 동작하게
  try { if (window.Photos) Photos.init({ show: function (m, e) { show(m, e); }, onCount: function (n) { $('photoBadge').textContent = n || ''; } }); }
  catch (e) { $('tabPhoto').hidden = true; }
  // 현장 주요 이슈: 문제가 생겨도 할 일 기능은 그대로 동작하게
  var reloadHook = null; // 새 버전 새로고침 (달력을 닫은 뒤 다시 시도)
  try { if (window.Issues) Issues.init({ show: function (m, e) { show(m, e); }, today: todayKey, viewDate: function () { return viewDate; },
    onClose: function () { if (reloadHook) setTimeout(reloadHook, 300); } }); }
  catch (e) { $('issueCard').hidden = true; }
  // 사진 탭에서 업체 이름을 바꾸면, 되돌리기로 빌려준 기록만 옛 이름이 되지 않게 되돌리기용 사본에도 반영
  window.addEventListener('voicetodo:catrename', function (e) {
    var d = e.detail || {};
    if (undoSnap && undoSnap.lent && window.LendLogic && d.from && d.to) LendLogic.renameCo(undoSnap.lent, d.from, d.to);
  });
  // 빌려준 자재/공구: 문제가 생겨도 자재 신청은 그대로 동작하게
  try { if (window.Lent) Lent.init({ show: function (m, e, u) { show(m, e, u); }, today: todayKey, snapshot: snapshot }); else $('lendWrap').hidden = true; }
  catch (e) { $('lendWrap').hidden = true; }
  function shift(n) { if (tab !== 'todo') return; viewDate = P.addDays(viewDate, n); render(); }
  $('prevDay').addEventListener('click', function () { shift(-1); });
  $('nextDay').addEventListener('click', function () { shift(1); });
  $('goToday').addEventListener('click', function () { viewDate = todayKey(); render(); });
  $('dateBtn').addEventListener('click', function () {
    if (tab !== 'todo') return;
    var p = $('datePick'); p.value = viewDate;
    if (p.showPicker) { try { p.showPicker(); return; } catch (e) {} }
    p.focus(); p.click();
  });
  $('datePick').addEventListener('change', function () { if (this.value) { viewDate = this.value; render(); } });
  var sx = null, sy = null, mainEl = document.querySelector('main');
  mainEl.addEventListener('touchstart', function (e) { if (drag) return; sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  mainEl.addEventListener('touchend', function (e) {
    if (sx === null || drag || Date.now() - lastDragEnd < 400) { sx = null; return; }
    var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 1.8) shift(dx < 0 ? 1 : -1);
    sx = null;
  }, { passive: true });

  // 자재 목록 보내기 (카톡·문자 등으로 공유, 안 되면 복사)
  $('shareMat').addEventListener('click', function () {
    var pend = state.mat.items.filter(function (i) { return !i.done && !i.div; }).sort(function (a, b) { return ord(a) - ord(b); });
    var lines = ['[자재 구매 신청] ' + longLabel(todayKey())];
    pend.forEach(function (i, idx) {
      lines.push(''); // 항목마다 한 줄 띄운다 (들여쓰기 없이)
      lines.push((idx + 1) + '. ' + i.text); // ★ 중요는 나만 보는 표시라 보내지 않는다
      var lk2 = typeof i.link === 'string' ? normLink(i.link) : ''; if (lk2) lines.push('- 링크: ' + lk2);
      if (typeof i.memo === 'string' && i.memo) lines.push('- 메모: ' + i.memo.replace(/\n/g, ' / '));
      if (typeof i.reason === 'string' && i.reason) lines.push('- 사유: ' + i.reason.replace(/\n/g, ' / '));
    });
    var text = lines.join('\n');
    if (navigator.share) navigator.share({ text: text }).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { show('목록을 복사했습니다. 카톡 등에 붙여 넣으세요.'); },
      function () { prompt('아래 내용을 복사하세요', text); });
    else prompt('아래 내용을 복사하세요', text);
  });

  // ---------- 날씨 ----------
  var weather = null, weatherErr = null, weatherLoading = false;
  var UVC = ['#8bb174', '#e0b43c', '#e07b39', '#c9483a', '#8e4fa3'];
  // 맨 위 날씨 배경: 오늘이면 지금 시각, 다른 날이면 그날 정오 날씨로 고른다
  var skyKey = '';
  function renderSky() {
    var top = document.querySelector('header.top'), sky = $('sky'), sc = null;
    var d = weather && tab === 'todo' && weather.days[viewDate];
    if (d && window.Sky) {
      var now = new Date(), isToday = viewDate === todayKey();
      sc = isToday ? Sky.pick(d, now.getHours(), now.getHours() * 60 + now.getMinutes()) : Sky.pick(d, 12, 12 * 60);
    }
    var key = sc ? sc.key : '';
    top.classList.toggle('away', viewDate !== todayKey());
    if (key === skyKey) return;
    skyKey = key;
    var b = sc && Sky.build(sc);
    top.classList.remove('scene', 'dark', 'duskT');
    if (!b) { sky.className = 'sky'; sky.innerHTML = ''; sky.hidden = true; return; }
    sky.className = 'sky ' + b.cls; sky.innerHTML = b.html; sky.hidden = false;
    top.classList.add('scene');
    if (b.dark) top.classList.add('dark');
    if (b.dusk) top.classList.add('duskT');
  }
  function renderWeather() {
    var box = $('weather');
    renderSky();
    if (tab !== 'todo') { box.hidden = true; return; }
    var place = $('wxPlace'), uv = $('wxUv'), src = $('wxSrc'), hrs = $('wxHours');
    hrs.textContent = ''; uv.textContent = ''; src.className = 'src'; src.textContent = '';
    if (!weather) {
      if (!weatherErr && !weatherLoading) { box.hidden = true; return; }
      box.hidden = false;
      place.textContent = weatherLoading ? '날씨 불러오는 중…' :
        weatherErr === 'denied' ? '위치 권한을 허용하면 날씨가 나옵니다 (눌러서 다시)' : '날씨를 불러오지 못했습니다 (눌러서 다시)';
      return;
    }
    box.hidden = false;
    place.textContent = weather.place || '현재 위치';
    var d = weather.days[viewDate];
    if (d && d.uv !== null && d.uv !== undefined) {
      var u = Math.round(d.uv);
      uv.textContent = '자외선 ' + u + ' ' + Weather.uvLevel(d.uv);
      uv.style.setProperty('--uvc', UVC[u < 3 ? 0 : u < 6 ? 1 : u < 8 ? 2 : u < 11 ? 3 : 4]);
    }
    src.textContent = (weather.warn ? '⚠ ' : '') + (weather.source === '기상청 단기예보' ? '기상청' : 'Open-Meteo') + (weather.stale ? ' · 지난 값' : '');
    if (weather.warn) src.classList.add('warn');
    if (!d || !Object.keys(d.hours || {}).length) { hrs.appendChild(el('span', 'wxEmpty', '이 날짜는 예보가 없습니다')); return; }
    var isToday = viewDate === todayKey(), nowH = new Date().getHours(), nowCell = null;
    for (var h = 0; h <= 23; h++) { // 하루 24시간 전부
      var c = d.hours[h];
      if (!c) continue;
      var cell = el('span', 'hr' + (isToday && h === nowH ? ' now' : isToday && h < nowH ? ' past' : ''));
      cell.appendChild(el('b', null, h + '시'));
      cell.appendChild(el('span', 't', Math.round(c.t) + '°'));
      if (c.w !== undefined && c.w !== null) cell.appendChild(el('span', 'w', Math.round(c.w) + 'm/s'));
      else cell.appendChild(el('span', 'w', '-'));
      var r = c.r > 0 ? c.r : 0;
      cell.appendChild(el('span', 'r' + (r ? '' : ' zero'), (r && r < 1 ? r.toFixed(1) : Math.round(r * 10) / 10) + 'mm'));
      hrs.appendChild(cell);
      if (isToday && h === nowH) nowCell = cell;
    }
    if (nowCell) hrs.scrollLeft = Math.max(0, nowCell.offsetLeft - hrs.offsetLeft - 40);
    else hrs.scrollLeft = 0;
  }
  function loadWeather(force) {
    if (weatherLoading) return;
    weatherLoading = true; renderWeather();
    Weather.get(state.kmaKey || '', force).then(function (w) { weather = w; weatherErr = null; },
      function (e) { weatherErr = e.message; if (force) weather = null; })
      .then(function () { weatherLoading = false; renderWeather(); });
  }
  $('wxTop').addEventListener('click', function () {
    if (weather && weather.warn) show(weather.warn === 'badKey' ? '기상청 키가 맞지 않아 Open-Meteo 값을 보여 주고 있습니다. 메뉴 → 기상청 날씨 키 설정에서 확인해 주세요.' : '기상청 서버 응답이 없어 Open-Meteo 값을 보여 주고 있습니다.', true);
    else if (weather) show('출처: ' + weather.source + ' (자외선: Open-Meteo). 새로 불러옵니다.');
    loadWeather(true);
  });
  $('weatherBtn').addEventListener('click', function () {
    closeDlg($('menu'));
    $('keyInput').value = state.kmaKey || '';
    $('keyStatus').textContent = state.kmaKey ? '지금: 기상청 키 사용 중' : '지금: 키 없음 (Open-Meteo 사용)';
    openDlg('keyDlg');
  });
  $('keySave').addEventListener('click', function () {
    var k = $('keyInput').value.trim();
    if (k) state.kmaKey = k; else delete state.kmaKey;
    save(); closeDlg($('keyDlg'));
    localStorage.removeItem('voiceTodo.weather');
    weather = null; loadWeather(true);
    show(k ? '기상청 키를 저장했습니다. 날씨를 새로 불러옵니다.' : '키를 지웠습니다. Open-Meteo로 보여 줍니다.');
  });

  // ---------- 메뉴·도움말 ----------
  function openDlg(id) { var d = $(id); if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  function closeDlg(d) { if (d.close) d.close(); else d.removeAttribute('open'); }
  document.querySelectorAll('[data-close]').forEach(function (b) {
    b.addEventListener('click', function () { closeDlg(b.closest('dialog')); });
  });
  // 바깥(어두운 부분)을 누르면 닫기
  document.querySelectorAll('dialog').forEach(function (d) {
    d.addEventListener('click', function (e) {
      if (e.target !== d) return;
      var r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDlg(d);
    });
  });
  $('menuBtn').addEventListener('click', function () {
    $('backupInfo').textContent = state.lastBackup
      ? '마지막 백업: ' + new Date(state.lastBackup).toLocaleString('ko-KR')
      : '아직 백업한 적이 없습니다.';
    openDlg('menu');
  });
  $('helpBtn').addEventListener('click', function () { closeDlg($('menu')); openDlg('help'); });

  // ---------- 백업 ----------
  $('exportBtn').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify({ app: 'voice-todo', version: 3, exportedAt: new Date().toISOString(),
      days: state.days, mat: state.mat, later: state.later, contacts: state.contacts, issues: window.Issues ? Issues.exportData() : undefined,
      lent: window.Lent ? Lent.exportData() : undefined }, null, 1)], { type: 'application/json' });
    var name = '현장할일-백업-' + todayKey() + '.json';
    var file = typeof File === 'function' ? new File([blob], name, { type: 'application/json' }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).then(function () { state.lastBackup = Date.now(); save(); show('백업 파일을 보냈습니다.'); })
        .catch(function (e) { if (e.name !== 'AbortError') download(blob, name); });
    } else download(blob, name);
    closeDlg($('menu'));
  });
  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    state.lastBackup = Date.now(); save();
    show('백업 파일을 저장했습니다: ' + name);
  }
  function validItems(arr) {
    return Array.isArray(arr) && arr.every(function (i) {
      return i && typeof i.text === 'string' && typeof i.n === 'number' &&
        ['memo', 'link', 'reason'].every(function (k) { return i[k] === undefined || typeof i[k] === 'string'; }) &&
        (i.subs === undefined || (Array.isArray(i.subs) && i.subs.every(function (x) { return x && typeof x.text === 'string'; })));
    });
  }
  function validCrew(c) { return c === undefined || (Array.isArray(c) && c.every(function (x) { return x && typeof x.name === 'string'; })); }
  $('importBtn').addEventListener('click', function () { $('importFile').click(); });
  $('importFile').addEventListener('change', function () {
    var f = this.files[0]; this.value = '';
    if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      var data;
      try { data = JSON.parse(r.result); } catch (e) { data = null; }
      if (!data || typeof data.days !== 'object' || data.days === null) { show('백업 파일 형식이 아닙니다.', true); return; }
      var ok = Object.keys(data.days).every(function (k) {
        var d = data.days[k];
        return /^\d{4}-\d{2}-\d{2}$/.test(k) && d && validItems(d.items || []) && validCrew(d.crew);
      }) && (!data.mat || validItems(data.mat.items)) &&
        (!data.later || (Array.isArray(data.later.items) && data.later.items.every(function (i) { return i && typeof i.text === 'string'; })));
      if (!ok) { show('백업 파일 내용이 올바르지 않습니다.', true); return; }
      var issOk = !!(data.issues && window.Issues && Issues.valid(data.issues));
      var issNote = !window.Issues ? '' : issOk ? '\n(현장 이슈·쉬는 날도 백업 내용으로 바뀝니다)' : data.issues ? '\n(이 백업의 현장 이슈는 형식이 맞지 않아 지금 것을 그대로 둡니다)' : '\n(이 백업에는 현장 이슈가 없어 지금 것을 그대로 둡니다)';
      var lentOk = !!(data.lent && window.Lent && Lent.valid(data.lent));
      var lentNote = !window.Lent ? '' : lentOk ? '\n(빌려준 자재/공구도 백업 내용으로 바뀝니다)' : data.lent ? '\n(이 백업의 빌려준 자재/공구는 형식이 맞지 않아 지금 것을 그대로 둡니다)' : '\n(이 백업에는 빌려준 자재/공구가 없어 지금 것을 그대로 둡니다)';
      if (!confirm('지금 목록을 백업 파일 내용으로 바꿉니다' + (data.mat ? '' : ' (이 백업에는 자재 목록이 없어 자재 목록은 그대로 둡니다)') + '. 계속할까요?' + issNote + lentNote + '\n(잘못 불러오면 바로 "되돌리기"를 누르세요)')) return;
      snapshot();
      if (issOk) undoSnap.issues = Issues.exportData();
      var fix = function (i) { if (!i.id) i.id = uid(); i.done = !!i.done; };
      Object.keys(data.days).forEach(function (k) { if (!data.days[k].items) data.days[k].items = []; data.days[k].items.forEach(fix); });
      if (data.mat) data.mat.items.forEach(fix);
      state.days = data.days; if (data.mat) state.mat = { items: data.mat.items };
      if (data.later) { data.later.items.forEach(function (i) { if (!i.id) i.id = uid(); }); state.later = { items: data.later.items }; }
      if (data.contacts && typeof data.contacts === 'object') Object.keys(data.contacts).forEach(function (n) {
        if (typeof data.contacts[n] === 'string') state.contacts[n] = data.contacts[n];
      });
      var issSaved = !issOk || Issues.replace(data.issues); // 이슈·쉬는 날 (예전 백업에는 없어서 그대로 둔다)
      var lentSaved = !lentOk || Lent.replace(data.lent);   // 빌려준 자재/공구 (예전 백업에는 없어서 그대로 둔다)
      save(); viewDate = todayKey(); render();
      closeDlg($('menu'));
      var miss = [issSaved ? '' : '현장 이슈', lentSaved ? '' : '빌려준 자재/공구'].filter(Boolean).join('·');
      show(!miss ? '백업을 불러왔습니다.' : '할 일은 불러왔지만 ' + miss + '는 저장하지 못했습니다. 폰 저장 공간을 확인해 주세요.', !!miss, true);
    };
    r.readAsText(f);
  });

  // ---------- 설치(PWA) ----------
  var installEvt = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; $('installBtn').hidden = false; });
  $('installBtn').addEventListener('click', function () {
    if (!installEvt) return;
    installEvt.prompt();
    installEvt.userChoice.finally(function () { installEvt = null; $('installBtn').hidden = true; closeDlg($('menu')); });
  });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    var hadController = !!navigator.serviceWorker.controller, reloaded = false;
    var swReg = null;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) { swReg = reg; reg.update().catch(function () {}); }).catch(function () {});
    // 앱으로 돌아올 때마다 새 버전 확인 (설치한 앱은 새로고침이 잘 안 되므로)
    document.addEventListener('visibilitychange', function () { if (!document.hidden && swReg) swReg.update().catch(function () {}); });
    // 새 버전이 올라오면 한 번만 새로고침해서 옛 파일과 섞이지 않게 한다
    var reloadWanted = false;
    function busy() { return !!(drag || listening || document.querySelector('dialog[open]') || $('textInput').value.trim() || (window.Photos && Photos.busy && Photos.busy()) || (window.Issues && Issues.busy())); }
    function tryReload() { if (reloadWanted && !reloaded && !busy()) { reloaded = true; location.reload(); } }
    reloadHook = tryReload;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController) return;
      reloadWanted = true; tryReload(); // 입력·음성·대화상자 중이면 미뤘다가 끝난 뒤에
    });
    document.addEventListener('visibilitychange', function () { if (document.hidden) tryReload(); });
    document.querySelectorAll('dialog').forEach(function (d) { d.addEventListener('close', function () { setTimeout(tryReload, 300); }); });
    $('textForm').addEventListener('submit', function () { setTimeout(tryReload, 1500); });
  }

  // 자정이 지나거나 앱으로 돌아오면 '오늘'과 날씨를 다시 계산
  var lastToday = todayKey();
  function refresh() {
    if (drag) return;
    var tk = todayKey();
    if (tk !== lastToday) { if (viewDate === lastToday) viewDate = tk; lastToday = tk; }
    state = load(); render(); loadWeather(false);
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(); });
  setInterval(function () { if (todayKey() !== lastToday) refresh(); else loadWeather(false); }, 5 * 60000);

  render();
  loadWeather(false);
  if (!localStorage.getItem('voiceTodo.seenHelp2')) { localStorage.setItem('voiceTodo.seenHelp2', '1'); localStorage.setItem('voiceTodo.seenHelp', '1'); openDlg('help'); }
})();
