// 빌려준 자재/공구: 자재 관리 탭 아래 목록, 돌려받음(최근 30개만 보임), 엑셀(.xlsx) 받기
// item = { id, name, co(업체), who(빌려간 사람), date('YYYY-MM-DD' 빌려준 날, 없으면 ''), back(돌려받은 날, 없으면 ''), at(적은 시각 ms) }
(function (root, factory) {
  var L = factory();
  if (typeof module === 'object' && module.exports) module.exports = L; else root.LendLogic = L;
})(this, function () {
  var DK = /^\d{4}-\d{2}-\d{2}$/, WD = ['일', '월', '화', '수', '목', '금', '토'], SHOW = 30;
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function str(v, n) { return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : ''; }
  function key(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function parts(k) { var a = k.split('-'); return [+a[0], a[1] - 1, +a[2]]; }
  // 날짜끼리 며칠 차이 (서머타임과 상관없게 UTC로 셈)
  function days(a, b) { var x = parts(a), y = parts(b); return Math.round((Date.UTC(y[0], y[1], y[2]) - Date.UTC(x[0], x[1], x[2])) / 864e5); }
  function label(k, today) {
    if (!DK.test(k || '')) return '';
    var p = parts(k), d = new Date(p[0], p[1], p[2]), n = days(k, today);
    var s = (p[1] + 1) + '/' + p[2] + ' ' + WD[d.getDay()];
    return n === 0 ? '오늘(' + s + ')' : n === 1 ? '어제(' + s + ')' : n === 2 ? '그저께(' + s + ')' : s;
  }
  function normItem(it, seen) {
    if (!it || typeof it !== 'object') return null;
    var name = str(it.name, 60); if (!name) return null;
    var id = typeof it.id === 'string' && it.id && !seen[it.id] ? it.id : uid();
    seen[id] = 1;
    return { id: id, name: name, co: str(it.co, 20), who: str(it.who, 20),
      date: DK.test(it.date || '') ? it.date : '', back: DK.test(it.back || '') ? it.back : '',
      at: typeof it.at === 'number' && isFinite(it.at) ? it.at : 0 };
  }
  function norm(d) {
    var out = { items: [] }, seen = {};
    if (!d || !Array.isArray(d.items)) return out;
    d.items.forEach(function (it) { var n = normItem(it, seen); if (n) out.items.push(n); });
    return out;
  }
  function valid(d) { return !!d && Array.isArray(d.items) && d.items.every(function (it) { return it && typeof it.name === 'string'; }); }
  function find(data, id) { for (var i = 0; i < data.items.length; i++) if (data.items[i].id === id) return data.items[i]; return null; }
  function add(data, o, now) {
    var seen = {}; data.items.forEach(function (x) { seen[x.id] = 1; });
    var it = normItem({ name: o.name, co: o.co, who: o.who, date: o.date, at: now || Date.now() }, seen);
    if (it) data.items.push(it);
    return it;
  }
  function update(data, id, o) {
    var it = find(data, id); if (!it) return null;
    var name = str(o.name, 60); if (!name) return null;
    it.name = name; it.co = str(o.co, 20); it.who = str(o.who, 20); it.date = DK.test(o.date || '') ? o.date : '';
    return it;
  }
  function setBack(data, id, k) { var it = find(data, id); if (it) it.back = DK.test(k || '') ? k : ''; return it; }
  function remove(data, id) {
    for (var i = 0; i < data.items.length; i++) if (data.items[i].id === id) return { it: data.items.splice(i, 1)[0], idx: i };
    return null;
  }
  function restore(data, rm) { if (rm && !find(data, rm.it.id)) data.items.splice(Math.min(rm.idx, data.items.length), 0, rm.it); }
  function renameCo(data, from, to) {
    var n = 0; data.items.forEach(function (it) { if (it.co === from) { it.co = str(to, 20); n++; } }); return n;
  }
  // 빌려준 것(날짜 없는 것이 맨 위, 그다음 최근에 빌려준 것이 위·오래된 것이 아래), 돌려받은 것(최근에 받은 것이 위, max개만 보임)
  function view(data, max) {
    max = max || SHOW;
    var out = data.items.filter(function (i) { return !i.back; }).sort(function (a, b) {
      if (a.date !== b.date) { if (!a.date) return -1; if (!b.date) return 1; return a.date < b.date ? 1 : -1; }
      return b.at - a.at;
    });
    var ret = data.items.filter(function (i) { return i.back; }).sort(function (a, b) { return a.back < b.back ? 1 : a.back > b.back ? -1 : b.at - a.at; });
    return { out: out, ret: ret, shown: ret.slice(0, max), older: Math.max(0, ret.length - max) };
  }
  function rows(data, today) {
    var v = view(data, Infinity), r = [['상태', '자재/공구', '업체', '빌려간 사람', '빌려준 날', '돌려받은 날', '기간(일)']];
    v.out.concat(v.ret).forEach(function (it) {
      var end = it.back || today;
      r.push([it.back ? '돌려받음' : '빌려줌', it.name, it.co, it.who, it.date, it.back,
        it.date && days(it.date, end) >= 0 ? days(it.date, end) : '']);
    });
    return r;
  }

  // ---------- 엑셀(.xlsx): 라이브러리 없이 압축하지 않은 zip으로 만든다 ----------
  var CRC = (function () { var t = [], c, n, k; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u) { var c = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) {
    var enc = new TextEncoder(), chunks = [], cen = [], off = 0;
    function u16(v) { return [v & 255, (v >>> 8) & 255]; }
    function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
      var head = new Uint8Array([].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0)));
      chunks.push(head, name, data);
      cen.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), name);
      off += head.length + name.length + data.length;
    });
    var cs = 0; cen.forEach(function (p) { cs += p.length; });
    chunks = chunks.concat(cen, [new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cs), u32(off), u16(0)))]);
    var total = 0; chunks.forEach(function (p) { total += p.length; });
    var out = new Uint8Array(total), pos = 0;
    chunks.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  }
  // XML에 쓸 수 없는 제어문자는 빼고(엑셀이 "파일 손상"으로 열지 않게), 특수문자는 바꿔 넣는다
  function esc(s) { return String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function xlsx(rs) {
    var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    var sd = rs.map(function (r, ri) {
      return '<row r="' + (ri + 1) + '">' + r.map(function (v, ci) {
        var ref = String.fromCharCode(65 + ci) + (ri + 1), s = ri === 0 ? ' s="1"' : '';
        return typeof v === 'number' ? '<c r="' + ref + '"' + s + '><v>' + v + '</v></c>'
          : '<c r="' + ref + '" t="inlineStr"' + s + '><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('');
    var cols = [10, 24, 14, 12, 12, 12, 9].map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('');
    var R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/relationships';
    var M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    return zip([
      { name: '[Content_Types].xml', data: X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + CT + 'sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="' + CT + 'worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="' + CT + 'styles+xml"/></Types>' },
      { name: '_rels/.rels', data: X + '<Relationships xmlns="' + P + '"><Relationship Id="rId1" Type="' + R + '/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', data: X + '<workbook xmlns="' + M + '" xmlns:r="' + R + '"><sheets><sheet name="빌려준 자재공구" sheetId="1" r:id="rId1"/></sheets></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', data: X + '<Relationships xmlns="' + P + '"><Relationship Id="rId1" Type="' + R + '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + R + '/styles" Target="styles.xml"/></Relationships>' },
      { name: 'xl/styles.xml', data: X + '<styleSheet xmlns="' + M + '"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>' },
      { name: 'xl/worksheets/sheet1.xml', data: X + '<worksheet xmlns="' + M + '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' + cols + '</cols><sheetData>' + sd + '</sheetData></worksheet>' }
    ]);
  }

  return { SHOW: SHOW, key: key, days: days, label: label, norm: norm, valid: valid, find: find, add: add, update: update,
    setBack: setBack, remove: remove, restore: restore, renameCo: renameCo, view: view, rows: rows, xlsx: xlsx, crc32: crc32 };
});

// ---------- 화면 ----------
(function () {
  if (typeof document === 'undefined') return;
  var L = window.LendLogic, KEY = 'voiceTodo.lent';
  var $ = function (id) { return document.getElementById(id); };
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  var data = load(), opts = {}, showRet = false, editId = null, pickCo = '', noDate = false, justId = null;

  function load() {
    var raw = null, parsed, d;
    try { raw = localStorage.getItem(KEY); parsed = JSON.parse(raw); }
    catch (e) { keepBad(raw); return { items: [] }; }
    d = L.norm(parsed);
    // 형식이 틀리거나 정리하면서 빠지는 기록이 있으면 원본을 따로 남겨 둔다 (덮어쓰기 전에)
    if (raw && (!L.valid(parsed) || d.items.length !== parsed.items.length)) keepBad(raw);
    return d;
  }
  function keepBad(raw) {
    try { if (raw && !localStorage.getItem(KEY + '.bad')) localStorage.setItem(KEY + '.bad', raw); } catch (e) {}
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); return true; }
    catch (e) { // 저장 못 한 내용이 화면에만 남지 않게, 저장된 것으로 되돌린다
      data = load(); say('저장하지 못했습니다. 폰 저장 공간을 확인해 주세요.', true); return false;
    }
  }
  function say(m, err, undo) { if (opts.show) opts.show(m, err, undo); }
  function snap() { if (opts.snapshot) opts.snapshot(); }
  function today() { return opts.today ? opts.today() : L.key(new Date()); }
  function cats() { try { return window.Photos && Photos.cats ? Photos.cats() : []; } catch (e) { return []; } }

  // ---------- 목록 ----------
  function row(it) {
    var li = el('li', 'item lend' + (it.back ? ' done' : '') + (it.id === justId ? ' justDone' : ''));
    var c = el('button', 'chk'); c.type = 'button';
    c.appendChild(svgCheck());
    c.setAttribute('aria-label', it.name + (it.back ? ' 돌려받음 취소' : ' 돌려받음'));
    c.addEventListener('click', function () {
      if (it.back) { snap(); L.setBack(data, it.id, ''); if (save()) say('↩ 돌려받음 취소: ' + it.name, false, true); render(); return; }
      if (li.dataset.busy) return; li.dataset.busy = '1';
      li.classList.add('celebrate'); // 할 일 체크와 같은 효과
      if (navigator.vibrate) try { navigator.vibrate(12); } catch (x) {}
      setTimeout(function () {
        snap(); L.setBack(data, it.id, today());
        if (save()) { justId = it.id; say('✔ 돌려받음: ' + it.name, false, true); }
        render();
      }, 380);
    });
    var b = el('div', 'body');
    b.appendChild(el('div', 't', it.name));
    var m = el('div', 'lend-meta'), t = today();
    var who = [it.co, it.who].filter(Boolean).join(' · ');
    if (who) m.appendChild(el('span', 'lend-who', who));
    if (it.date) m.appendChild(el('span', 'lend-d', L.label(it.date, t))); else m.appendChild(el('span', 'lend-d none', '날짜 없음'));
    if (it.date && !it.back) {
      var n = L.days(it.date, t);
      if (n >= 1) m.appendChild(el('span', 'lend-ago' + (n >= 7 ? ' long' : ''), n + '일째'));
    }
    if (it.back) m.appendChild(el('span', 'lend-back', '→ ' + L.label(it.back, t) + ' 돌려받음'));
    b.appendChild(m);
    b.addEventListener('click', function () { openEdit(it.id); });
    li.append(c, b);
    return li;
  }
  function svgCheck() {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    u.setAttribute('href', '#i-check'); s.appendChild(u); return s;
  }
  function render() {
    var v = L.view(data, L.SHOW), ul = $('lendList'), rl = $('lendRetList');
    ul.textContent = ''; rl.textContent = '';
    v.out.forEach(function (it) { ul.appendChild(row(it)); });
    if (showRet) v.shown.forEach(function (it) { rl.appendChild(row(it)); });
    $('lendCount').textContent = v.out.length ? v.out.length + '건' : '';
    $('lendEmpty').hidden = v.out.length > 0;
    $('lendRetToggle').hidden = !v.ret.length;
    $('lendRetCount').textContent = v.older ? '최근 ' + L.SHOW + ' / 전체 ' + v.ret.length : v.ret.length;
    $('lendRetToggle').classList.toggle('closed', !showRet);
    $('lendOlder').hidden = !(showRet && v.older);
    $('lendOlder').textContent = '이전 ' + v.older + '건은 폰에 그대로 보관되어 있고, 아래 엑셀 파일에 모두 들어 있습니다.';
    $('lendXl').hidden = !data.items.length;
    justId = null;
  }

  // ---------- 적기·고치기 창 ----------
  function chips() {
    var box = $('lendCos'); box.textContent = '';
    var list = cats();
    if (pickCo && list.indexOf(pickCo) < 0) list = list.concat([pickCo]); // 목록에서 지운 업체라도 이 기록의 업체는 보이게
    list.forEach(function (c) {
      var b = el('button', 'ph-chip' + (c === pickCo ? ' on' : ''), c); b.type = 'button';
      b.setAttribute('aria-pressed', c === pickCo ? 'true' : 'false');
      b.addEventListener('click', function () { pickCo = pickCo === c ? '' : c; chips(); });
      box.appendChild(b);
    });
    var hasPhotos = !!(window.Photos && Photos.editCats);
    if (hasPhotos) {
      var a = el('button', 'ph-chip add', '+ 직접입력'); a.type = 'button';
      a.addEventListener('click', function () { Photos.editCats(function (name) { pickCo = name; chips(); }); });
      box.appendChild(a);
    }
    $('lendCoEdit').hidden = !hasPhotos;
    $('lendCoText').hidden = hasPhotos; // 사진 기능이 안 되면 글자로 적는다
  }
  function setNoDate(v) { noDate = v; $('lendNoDate').setAttribute('aria-pressed', v ? 'true' : 'false'); $('lendDate').classList.toggle('dim', v); hint(); }
  function hint() {
    var v = $('lendDate').value;
    $('lendToday').setAttribute('aria-pressed', !noDate && v === today() ? 'true' : 'false');
    $('lendDateHint').textContent = noDate ? '날짜 없이 저장합니다. 나중에 줄을 눌러 넣을 수 있습니다.' : v ? L.label(v, today()) : '';
  }
  function openEdit(id) {
    var it = id ? L.find(data, id) : null;
    editId = it ? it.id : null;
    $('lendTitle').textContent = it ? '빌려준 자재/공구 수정' : '빌려준 자재/공구 추가';
    $('lendName').value = it ? it.name : '';
    $('lendWho').value = it ? it.who : '';
    pickCo = it ? it.co : ''; $('lendCoText').value = pickCo;
    $('lendDate').value = it && it.date ? it.date : today();
    setNoDate(!!(it && !it.date));
    $('lendDel').hidden = !it;
    chips();
    var d = $('lendDlg'); if (d.showModal) d.showModal(); else d.setAttribute('open', '');
    if (!it) setTimeout(function () { $('lendName').focus(); }, 50);
  }
  function closeEdit() { var d = $('lendDlg'); if (d.close) d.close(); else d.removeAttribute('open'); editId = null; }
  function saveEdit() {
    var name = $('lendName').value.trim();
    if (!name) { $('lendName').focus(); return; }
    var co = $('lendCoText').hidden ? pickCo : $('lendCoText').value;
    var o = { name: name, co: co, who: $('lendWho').value, date: noDate ? '' : $('lendDate').value };
    var wasEdit = !!editId;
    if (wasEdit && !L.find(data, editId)) { // 다른 창에서 지워진 기록: 적은 내용은 새로 추가할지 묻는다
      if (!confirm('이 기록은 이미 지워졌습니다. 적은 내용을 새로 추가할까요?')) { closeEdit(); render(); return; }
      wasEdit = false; editId = null;
    }
    snap();
    var it = wasEdit ? L.update(data, editId, o) : L.add(data, o, Date.now());
    if (!it) { closeEdit(); render(); return; }
    if (!save()) { render(); return; } // 실패하면 적은 글이 남게 창을 열어 둔다
    closeEdit(); render();
    say((wasEdit ? '✎ 고쳤습니다: ' : '✔ 빌려준 것 추가: ') + it.name, false, true);
  }
  function delEdit() {
    var id = editId; if (!id) return;
    snap();
    var rm = L.remove(data, id);
    if (!rm || !save()) { render(); return; }
    closeEdit(); render();
    say('🗑 지웠습니다: ' + rm.it.name, false, true);
  }

  // ---------- 엑셀 받기 ----------
  function excel() {
    if (!data.items.length) return;
    var bytes;
    try { bytes = L.xlsx(L.rows(data, today())); } catch (e) { say('엑셀 파일을 만들지 못했습니다.', true); return; }
    var type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    var name = '빌려준자재공구_' + today() + '.xlsx', blob = new Blob([bytes], { type: type });
    var file = typeof File === 'function' ? new File([blob], name, { type: type }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).catch(function (e) { if (e && e.name !== 'AbortError') download(blob, name); });
    } else download(blob, name);
  }
  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
    say('엑셀 파일을 저장했습니다: ' + name);
  }

  function init(o) {
    opts = o || {};
    $('lendAdd').addEventListener('click', function () { openEdit(null); });
    $('lendRetToggle').addEventListener('click', function () { showRet = !showRet; render(); });
    $('lendXl').addEventListener('click', excel);
    $('lendSave').addEventListener('click', saveEdit);
    $('lendDel').addEventListener('click', delEdit);
    $('lendToday').addEventListener('click', function () { $('lendDate').value = today(); setNoDate(false); });
    $('lendNoDate').addEventListener('click', function () { setNoDate(!noDate); });
    $('lendDate').addEventListener('input', function () { if (noDate) setNoDate(false); else hint(); });
    $('lendDate').addEventListener('focus', function () { if (noDate) setNoDate(false); });
    $('lendDate').addEventListener('pointerdown', function () { if (noDate) setNoDate(false); });
    $('lendCoEdit').addEventListener('click', function () { if (window.Photos && Photos.editCats) Photos.editCats(null); });
    $('lendName').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('lendWho').focus(); } });
    $('lendDlg').addEventListener('close', function () { editId = null; });
    // 업체 목록이 바뀌면(넣기·지우기) 버튼을 다시 그리고, 이름을 바꾸면 기록도 같이 바꾼다
    window.addEventListener('voicetodo:cats', function () { if ($('lendDlg').open) chips(); });
    window.addEventListener('voicetodo:catrename', function (e) {
      var d = e.detail || {}; if (!d.from || !d.to) return;
      if (pickCo === d.from) pickCo = d.to;
      if (L.renameCo(data, d.from, d.to)) { save(); render(); }
      if ($('lendDlg').open) chips();
    });
    window.addEventListener('storage', function (e) { if (e.key === KEY) { data = load(); render(); } });
    render();
  }
  window.Lent = {
    init: init,
    render: function () { data = load(); render(); },
    exportData: function () { return L.norm(data); },
    valid: L.valid,
    replace: function (d) { data = L.norm(d); var ok = save(); render(); return ok; }
  };
})();
