(function () {
  'use strict';
  var P = window.VoiceParser;
  var STORE = 'voiceTodo.v1';
  var $ = function (id) { return document.getElementById(id); };
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];

  // ---------- 저장 ----------
  // state = { days: {'YYYY-MM-DD': {items:[...]}}, mat: {items:[...]}, lastBackup, kmaKey }
  // item  = { id, n, text, memo?, done, doneAt?, createdAt, needBy? (자재 필요일) }
  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(STORE)); } catch (e) { /* 손상되면 새로 시작 */ }
    if (!s || typeof s.days !== 'object' || s.days === null) s = { days: {}, lastBackup: null };
    if (!s.mat || !Array.isArray(s.mat.items)) s.mat = { items: [] };
    return s;
  }
  var state = load();
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); }
    catch (e) { show('저장하지 못했습니다. 폰 저장 공간을 확인해 주세요.', true); }
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

  function todayKey() { return P.dateKey(new Date()); }
  var viewDate = todayKey();
  var tab = 'todo';

  function day(k) { return state.days[k] || (state.days[k] = { items: [] }); }
  function cleanup(k) { if (state.days[k] && !state.days[k].items.length) delete state.days[k]; }
  function nextNum(items) { return items.reduce(function (m, it) { return Math.max(m, it.n); }, 0) + 1; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function listItems(list, date) { return list === 'mat' ? state.mat.items : (state.days[date] ? state.days[date].items : []); }

  // ---------- 되돌리기 ----------
  var undoSnap = null;
  function snapshot() { undoSnap = { data: JSON.stringify({ days: state.days, mat: state.mat }), view: viewDate, tab: tab }; }

  // ---------- 날짜 표시 ----------
  function relName(k) {
    var diff = Math.round((P.keyToDate(k) - P.keyToDate(todayKey())) / 86400000);
    return { '-2': '그저께', '-1': '어제', '0': '오늘', '1': '내일', '2': '모레' }[diff] || null;
  }
  function longLabel(k) {
    var d = P.keyToDate(k), t = new Date();
    var y = d.getFullYear() !== t.getFullYear() ? d.getFullYear() + '년 ' : '';
    return y + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DOW[d.getDay()] + ')';
  }
  function shortDate(k) { var d = P.keyToDate(k); return (d.getMonth() + 1) + '/' + d.getDate() + '(' + DOW[d.getDay()] + ')'; }
  function shortName(k) { return relName(k) || longLabel(k); }

  // ---------- 그리기 ----------
  var flashId = null;
  function render() {
    var tk = todayKey();
    document.body.classList.toggle('mat', tab === 'mat');
    $('tabTodo').classList.toggle('on', tab === 'todo');
    $('tabMat').classList.toggle('on', tab === 'mat');
    $('todoView').hidden = tab !== 'todo';
    $('matView').hidden = tab !== 'mat';
    var pendMat = state.mat.items.filter(function (i) { return !i.done; }).length;
    $('matBadge').hidden = !pendMat; $('matBadge').textContent = pendMat;
    $('textInput').placeholder = tab === 'mat' ? '글자로 입력 (예: 철근 D13 50본)' : '글자로 입력 (예: 내일 할일 도면 출력)';

    var rel = relName(viewDate);
    $('dateRel').textContent = rel || longLabel(viewDate);
    $('dateLabel').textContent = rel ? longLabel(viewDate) : DOW[P.keyToDate(viewDate).getDay()] + '요일';
    $('goToday').hidden = tab !== 'todo' || viewDate === tk;
    renderWeather();

    if (tab === 'todo') {
      var items = listItems('todo', viewDate);
      var todo = items.filter(function (i) { return !i.done; }).sort(function (a, b) { return a.n - b.n; });
      var done = items.filter(function (i) { return i.done; }).sort(function (a, b) { return (a.doneAt || 0) - (b.doneAt || 0); });
      fill($('todoList'), todo, 'todo');
      fill($('doneList'), done, 'todo');
      $('todoCount').textContent = todo.length ? todo.length + '개' : '';
      $('doneCount').textContent = done.length ? done.length + '개' : '';
      $('todoEmpty').hidden = todo.length > 0;
      renderBanner(tk);
    } else {
      var m = state.mat.items;
      var pend = m.filter(function (i) { return !i.done; }).sort(function (a, b) {
        if ((a.needBy || '9') !== (b.needBy || '9')) return (a.needBy || '9') < (b.needBy || '9') ? -1 : 1;
        return a.n - b.n;
      });
      var fin = m.filter(function (i) { return i.done; }).sort(function (a, b) { return (b.doneAt || 0) - (a.doneAt || 0); });
      fill($('matList'), pend, 'mat');
      fill($('matDoneList'), fin, 'mat');
      $('matCount').textContent = pend.length ? pend.length + '개' : '';
      $('matDoneCount').textContent = fin.length ? fin.length + '개' : '';
      $('matEmpty').hidden = pend.length > 0;
      $('shareMat').hidden = !pend.length;
    }
    flashId = null;
  }

  function fill(ul, items, list) {
    ul.textContent = '';
    var tk = todayKey();
    items.forEach(function (it) {
      var li = document.createElement('li');
      li.className = 'item' + (it.id === flashId ? ' flash' : '');
      var num = document.createElement('span'); num.className = 'num'; num.textContent = it.n + '번';
      var chk = document.createElement('input'); chk.type = 'checkbox'; chk.className = 'chk'; chk.checked = !!it.done;
      chk.setAttribute('aria-label', it.n + '번 ' + (it.done ? '완료 취소' : '완료'));
      chk.addEventListener('change', function () { act({ type: it.done ? 'uncomplete' : 'complete', list: list, date: viewDate, n: it.n }, null); });
      var txt = document.createElement('span'); txt.className = 'txt'; txt.setAttribute('role', 'button');
      var t = document.createElement('span'); t.className = 't'; t.textContent = it.text; txt.appendChild(t);
      if (it.memo) { var mm = document.createElement('span'); mm.className = 'memo'; mm.textContent = it.memo; txt.appendChild(mm); }
      if (list === 'mat' && it.needBy) {
        var nb = document.createElement('span');
        nb.className = 'need' + (!it.done && it.needBy < tk ? ' late' : '');
        nb.textContent = (relName(it.needBy) || shortDate(it.needBy)) + '까지 필요';
        txt.appendChild(document.createElement('br')); txt.appendChild(nb);
      }
      txt.addEventListener('click', function () { openEdit(list, it); });
      var del = document.createElement('button'); del.className = 'del'; del.textContent = '✕';
      del.setAttribute('aria-label', it.n + '번 삭제');
      del.addEventListener('click', function () { act({ type: 'delete', list: list, date: viewDate, n: it.n }, null); });
      li.append(num, chk, txt, del);
      ul.appendChild(li);
    });
  }

  // 못 끝낸 일 넘기기 안내
  function pendingBefore(tk) {
    var out = [];
    Object.keys(state.days).forEach(function (k) {
      if (k < tk) state.days[k].items.forEach(function (it) { if (!it.done) out.push({ k: k, it: it }); });
    });
    return out;
  }
  function renderBanner(tk) {
    var b = $('carryBanner'), n = 0, label, from;
    if (viewDate === tk) { n = pendingBefore(tk).length; from = 'all'; label = '지난 날 못 끝낸 일 ' + n + '개'; }
    else if (viewDate < tk) {
      n = listItems('todo', viewDate).filter(function (i) { return !i.done; }).length;
      from = viewDate; label = '이 날 못 끝낸 일 ' + n + '개';
    }
    if (!n) { b.hidden = true; return; }
    b.hidden = false; b.textContent = '';
    var s = document.createElement('span'); s.textContent = label;
    var btn = document.createElement('button'); btn.textContent = '오늘로 옮기기';
    btn.addEventListener('click', function () { carryOver(from); });
    b.append(s, btn);
  }
  function carryOver(from) {
    var tk = todayKey();
    var list = pendingBefore(tk).filter(function (x) { return from === 'all' || x.k === from; });
    if (!list.length) return;
    snapshot();
    var td = day(tk);
    list.sort(function (a, b) { return a.k < b.k ? -1 : a.k > b.k ? 1 : a.it.n - b.it.n; });
    list.forEach(function (x) {
      var src = state.days[x.k];
      src.items = src.items.filter(function (i) { return i !== x.it; });
      td.items.push({ id: x.it.id, n: nextNum(td.items), text: x.it.text, memo: x.it.memo, done: false, createdAt: x.it.createdAt, from: x.k });
      cleanup(x.k);
    });
    save(); viewDate = tk; render();
    show('못 끝낸 일 ' + list.length + '개를 오늘로 옮겼습니다.', false, true);
  }

  // ---------- 명령 실행 ----------
  function act(cmd, heard) {
    var list = cmd.list || (cmd.dateSaid && cmd.type !== 'add' ? 'todo' : tab);
    if (cmd.type === 'unknown') { show(cmd.error, true, false, heard); return; }
    if (cmd.type === 'show') {
      tab = list;
      if (list === 'todo') viewDate = cmd.date;
      render();
      show((list === 'mat' ? '자재 신청 목록' : shortName(cmd.date) + ' 목록') + '을 엽니다.', false, false, heard);
      return;
    }
    if (cmd.type === 'add') {
      snapshot();
      var it = { id: uid(), text: cmd.text, done: false, createdAt: Date.now() }, msg;
      if (list === 'mat') {
        it.n = nextNum(state.mat.items);
        if (cmd.dateSaid) it.needBy = cmd.dateSaid;
        state.mat.items.push(it);
        msg = '✔ 자재 ' + it.n + '번 추가: ' + it.text + (it.needBy ? ' (' + shortName(it.needBy) + '까지)' : '');
      } else {
        var d = day(cmd.date);
        it.n = nextNum(d.items); d.items.push(it); viewDate = cmd.date;
        msg = '✔ ' + shortName(cmd.date) + ' ' + it.n + '번 추가: ' + it.text;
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
    snapshot();
    var pre = list === 'mat' ? '자재 ' : '', m;
    if (cmd.type === 'complete') {
      if (item.done) m = pre + cmd.n + '번은 이미 ' + (list === 'mat' ? '신청 완료' : '완료') + '되어 있습니다.';
      else { item.done = true; item.doneAt = Date.now(); m = '✔ ' + pre + cmd.n + '번 ' + (list === 'mat' ? '신청 완료' : '완료') + ': ' + item.text; }
    } else if (cmd.type === 'uncomplete') {
      if (!item.done) m = pre + cmd.n + '번은 아직 완료 전입니다.';
      else { item.done = false; delete item.doneAt; m = '↩ ' + pre + cmd.n + '번 완료 취소: ' + item.text; }
    } else if (cmd.type === 'delete') {
      if (list === 'mat') state.mat.items = items.filter(function (i) { return i !== item; });
      else { state.days[date].items = items.filter(function (i) { return i !== item; }); cleanup(date); }
      m = '🗑 ' + pre + cmd.n + '번 삭제: ' + item.text;
    } else if (cmd.type === 'edit') {
      var old = item.text; item.text = cmd.text;
      m = '✎ ' + pre + cmd.n + '번 수정: ' + old + ' → ' + cmd.text;
    }
    save(); tab = list; if (date) viewDate = date; flashId = item.id; render();
    show(m, false, true, heard);
  }

  function run(text, fromVoice) {
    var cmd = P.parse(text, viewDate, todayKey());
    act(cmd, fromVoice ? '들은 말: "' + text + '"' : null);
  }

  // ---------- 자세히 수정 ----------
  var editing = null;
  function openEdit(list, it) {
    editing = { list: list, id: it.id, date: viewDate };
    $('editTitle').textContent = (list === 'mat' ? '자재 ' : '') + it.n + '번 수정';
    $('editText').value = it.text;
    $('editMemo').value = it.memo || '';
    $('editDateLabel').textContent = list === 'mat' ? '필요일 (없으면 비워 두기)' : '날짜 (바꾸면 그 날로 옮겨짐)';
    $('editDate').value = list === 'mat' ? (it.needBy || '') : viewDate;
    openDlg('editDlg');
  }
  function findEditing() {
    var items = listItems(editing.list, editing.date);
    return items.filter(function (i) { return i.id === editing.id; })[0];
  }
  $('editSave').addEventListener('click', function () {
    if (!editing) return;
    var it = findEditing();
    var text = $('editText').value.trim();
    if (!it) { closeDlg($('editDlg')); return; }
    if (!text) { $('editText').focus(); return; }
    snapshot();
    it.text = text;
    var memo = $('editMemo').value.trim();
    if (memo) it.memo = memo; else delete it.memo;
    var dv = $('editDate').value, msg = '✎ ' + it.n + '번 수정했습니다.';
    if (editing.list === 'mat') { if (dv) it.needBy = dv; else delete it.needBy; }
    else if (dv && dv !== editing.date) {
      var src = state.days[editing.date];
      src.items = src.items.filter(function (i) { return i !== it; });
      cleanup(editing.date);
      var dst = day(dv); it.n = nextNum(dst.items); dst.items.push(it);
      viewDate = dv;
      msg = '✎ ' + shortName(dv) + ' ' + it.n + '번으로 옮겼습니다.';
    }
    save(); flashId = it.id; closeDlg($('editDlg')); editing = null; render();
    show(msg, false, true);
  });
  $('editDelete').addEventListener('click', function () {
    if (!editing) return;
    var it = findEditing(); closeDlg($('editDlg'));
    if (it) act({ type: 'delete', list: editing.list, date: editing.date, n: it.n }, null);
    editing = null;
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
    fbTimer = setTimeout(function () { fb.hidden = true; }, isErr ? 9000 : canUndo ? 12000 : 6000);
  }
  $('undoBtn').addEventListener('click', function () {
    if (!undoSnap) return;
    var d = JSON.parse(undoSnap.data);
    state.days = d.days; state.mat = d.mat; viewDate = undoSnap.view; tab = undoSnap.tab; undoSnap = null;
    save(); render(); show('되돌렸습니다.');
  });

  // ---------- 음성 ----------
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var rec = null, listening = false, finalText = '';
  function setListening(on) {
    listening = on;
    $('micBtn').classList.toggle('listening', on);
    $('micHint').textContent = on ? '듣고 있어요… (다시 누르면 멈춤)' : '눌러서 말하기';
  }
  function startVoice() {
    if (!SR) {
      show('이 브라우저는 음성 인식을 지원하지 않습니다. 글자 입력칸을 누르고 키보드의 🎤(받아쓰기)를 써 주세요.', true);
      $('textInput').focus();
      return;
    }
    rec = new SR();
    rec.lang = 'ko-KR'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    finalText = '';
    rec.onresult = function (e) {
      var interim = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      var fb = $('feedback'); fb.hidden = false; fb.classList.remove('err');
      $('heard').textContent = '듣는 중: ' + (finalText + interim);
      $('result').textContent = '…'; $('undoBtn').hidden = true;
      clearTimeout(fbTimer);
    };
    rec.onerror = function (e) {
      var m = {
        'not-allowed': '마이크 사용이 막혀 있습니다. 브라우저 설정에서 마이크를 허용해 주세요.',
        'service-not-allowed': '음성 인식을 쓸 수 없습니다. 글자 입력칸의 키보드 🎤를 써 주세요.',
        'no-speech': '말소리가 들리지 않았습니다. 다시 눌러 말해 주세요.',
        'network': '인터넷 연결이 약해 음성 인식이 안 됩니다. 글자로 입력해 주세요.',
        'audio-capture': '마이크를 찾지 못했습니다.'
      }[e.error];
      if (e.error !== 'aborted') show(m || '음성 인식 오류(' + e.error + '). 다시 눌러 주세요.', true);
      finalText = '';
    };
    rec.onend = function () {
      setListening(false);
      var t = finalText.trim(); finalText = '';
      if (t) run(t, true);
    };
    try { rec.start(); setListening(true); }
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
    run(v, false);
    $('textInput').value = '';
  });

  // ---------- 탭·날짜 넘기기 ----------
  $('tabTodo').addEventListener('click', function () { tab = 'todo'; render(); });
  $('tabMat').addEventListener('click', function () { tab = 'mat'; render(); });
  function shift(n) { if (tab !== 'todo') return; viewDate = P.addDays(viewDate, n); render(); }
  $('prevDay').addEventListener('click', function () { shift(-1); });
  $('nextDay').addEventListener('click', function () { shift(1); });
  $('goToday').addEventListener('click', function () { viewDate = todayKey(); render(); });
  var sx = null, sy = null, mainEl = document.querySelector('main');
  mainEl.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  mainEl.addEventListener('touchend', function (e) {
    if (sx === null) return;
    var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) shift(dx < 0 ? 1 : -1);
    sx = null;
  }, { passive: true });

  // 자재 목록 보내기 (카톡·문자 등으로 공유, 안 되면 복사)
  $('shareMat').addEventListener('click', function () {
    var pend = state.mat.items.filter(function (i) { return !i.done; }).sort(function (a, b) { return a.n - b.n; });
    var lines = ['[자재 구매 신청] ' + longLabel(todayKey())];
    pend.forEach(function (i) {
      lines.push(i.n + '. ' + i.text + (i.needBy ? ' (' + shortDate(i.needBy) + '까지)' : ''));
      if (i.memo) lines.push('   - ' + i.memo.replace(/\n/g, ' / '));
    });
    var text = lines.join('\n');
    if (navigator.share) navigator.share({ text: text }).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { show('목록을 복사했습니다. 카톡 등에 붙여 넣으세요.'); },
      function () { prompt('아래 내용을 복사하세요', text); });
    else prompt('아래 내용을 복사하세요', text);
  });

  // ---------- 날씨 ----------
  var weather = null, weatherErr = null, weatherLoading = false;
  function fmt(t) { return Math.round(t) + '°'; }
  function renderWeather() {
    var el = $('weather');
    if (tab !== 'todo') { el.hidden = true; return; }
    if (weatherErr && !weather) {
      el.hidden = false; el.classList.remove('stale');
      el.textContent = weatherErr === 'denied' ? '📍 날씨: 위치 권한을 허용해 주세요 (눌러서 다시)' :
        weatherErr === 'badKey' ? '⚠ 기상청 키가 맞지 않습니다 (메뉴에서 확인)' : '날씨를 불러오지 못했습니다 (눌러서 다시)';
      return;
    }
    if (!weather) { el.hidden = !weatherLoading; el.textContent = '날씨 불러오는 중…'; return; }
    var d = weather.days[viewDate];
    if (!d) { el.hidden = true; return; }
    var parts = [];
    if (d.min !== undefined) {
      var tp = '🌡 ' + (viewDate === todayKey() && weather.current ? fmt(weather.current.temp) + ' (' + Math.round(d.min) + '~' + fmt(d.max) + ')' : Math.round(d.min) + '~' + fmt(d.max));
      parts.push(tp);
    }
    if (d.uv !== undefined && d.uv !== null) parts.push('☀ 자외선 ' + Math.round(d.uv) + ' ' + Weather.uvLevel(d.uv));
    if (d.rain !== undefined) parts.push('☔ ' + (d.rain > 0 ? (d.rain < 1 ? '1mm 미만' : d.rain + 'mm') : '비 없음'));
    el.hidden = !parts.length;
    el.textContent = (weather.warn ? '⚠ ' : '') + parts.join(' · ') + (d.partial ? ' (남은 시간)' : '');
    el.classList.toggle('stale', !!weather.stale);
    el.title = '출처: ' + weather.source + (weather.uvSource && weather.uvSource !== weather.source ? ' / 자외선: ' + weather.uvSource : '');
  }
  function loadWeather(force) {
    if (weatherLoading) return;
    weatherLoading = true; renderWeather();
    Weather.get(state.kmaKey || '', force).then(function (w) { weather = w; weatherErr = null; },
      function (e) { weatherErr = e.message; if (force) weather = null; })
      .then(function () { weatherLoading = false; renderWeather(); });
  }
  $('weather').addEventListener('click', function () {
    loadWeather(true);
    if (weather && weather.warn) show(weather.warn === 'badKey' ? '기상청 키가 맞지 않아 Open-Meteo로 보여 주고 있습니다. 메뉴 → 기상청 날씨 키 설정에서 확인해 주세요.' : '기상청 서버 응답이 없어 Open-Meteo로 보여 주고 있습니다.', true);
    else if (weather) show('날씨 출처: ' + weather.source + (weather.uvSource && weather.uvSource !== weather.source ? ' (자외선: ' + weather.uvSource + ')' : '') + '. 새로 불러옵니다.');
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
  $('menuBtn').addEventListener('click', function () {
    $('backupInfo').textContent = state.lastBackup
      ? '마지막 백업: ' + new Date(state.lastBackup).toLocaleString('ko-KR')
      : '아직 백업한 적이 없습니다.';
    openDlg('menu');
  });
  $('helpBtn').addEventListener('click', function () { closeDlg($('menu')); openDlg('help'); });

  // ---------- 백업 ----------
  $('exportBtn').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify({ app: 'voice-todo', version: 2, exportedAt: new Date().toISOString(), days: state.days, mat: state.mat }, null, 1)],
      { type: 'application/json' });
    var name = '현장할일-백업-' + todayKey() + '.json';
    var file = typeof File === 'function' ? new File([blob], name, { type: 'application/json' }) : null;
    // 폰에서는 공유창(카톡·드라이브 저장 등)이 더 편하므로 먼저 시도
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
    return Array.isArray(arr) && arr.every(function (i) { return i && typeof i.text === 'string' && typeof i.n === 'number'; });
  }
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
        return /^\d{4}-\d{2}-\d{2}$/.test(k) && data.days[k] && validItems(data.days[k].items);
      }) && (!data.mat || validItems(data.mat.items));
      if (!ok) { show('백업 파일 내용이 올바르지 않습니다.', true); return; }
      if (!confirm('지금 목록을 백업 파일 내용으로 바꿉니다' + (data.mat ? '' : ' (이 백업에는 자재 목록이 없어 자재 목록은 그대로 둡니다)') + '. 계속할까요?\n(잘못 불러오면 바로 "되돌리기"를 누르세요)')) return;
      snapshot();
      var fix = function (i) { if (!i.id) i.id = uid(); i.done = !!i.done; };
      Object.keys(data.days).forEach(function (k) { data.days[k].items.forEach(fix); });
      if (data.mat) data.mat.items.forEach(fix);
      state.days = data.days; if (data.mat) state.mat = { items: data.mat.items }; save(); viewDate = todayKey(); render();
      closeDlg($('menu'));
      show('백업을 불러왔습니다.', false, true);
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
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }

  // 자정이 지나거나 앱으로 돌아오면 '오늘'과 날씨를 다시 계산
  var lastToday = todayKey();
  function refresh() {
    var tk = todayKey();
    if (tk !== lastToday) { if (viewDate === lastToday) viewDate = tk; lastToday = tk; }
    state = load(); render(); loadWeather(false);
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(); });
  setInterval(function () { if (todayKey() !== lastToday) refresh(); else loadWeather(false); }, 5 * 60000);

  render();
  loadWeather(false);
  if (!localStorage.getItem('voiceTodo.seenHelp')) { localStorage.setItem('voiceTodo.seenHelp', '1'); openDlg('help'); }
})();
