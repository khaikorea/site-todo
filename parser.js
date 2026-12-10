// 음성/글자 명령 해석기 — AI 없이 정해진 규칙으로 처리
// parse(text, viewDate, today) → { type, date, text?, n?, error? }
//   type: 'add' | 'complete' | 'uncomplete' | 'delete' | 'show' | 'unknown'
(function (root) {
  'use strict';

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function keyToDate(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(k, n) { var d = keyToDate(k); d.setDate(d.getDate() + n); return dateKey(d); }

  // 한글 숫자 → 정수 (일, 이, 삼 … / 한, 두, 세 … / 열한 …)
  var SINO = { '일': 1, '이': 2, '삼': 3, '사': 4, '오': 5, '육': 6, '륙': 6, '칠': 7, '팔': 8, '구': 9 };
  var NATIVE = [['다섯', 5], ['여섯', 6], ['일곱', 7], ['여덟', 8], ['아홉', 9], ['스무', 20], ['스물', 20],
                ['하나', 1], ['한', 1], ['첫', 1], ['둘', 2], ['두', 2], ['셋', 3], ['세', 3], ['넷', 4], ['네', 4], ['열', 10]];
  var NUM_SRC = '(\\d{1,3}|[일이삼사오육륙칠팔구십]{1,4}|(?:열|스물|스무)?\\s?(?:다섯|여섯|일곱|여덟|아홉|하나|한|첫|둘|두|셋|세|넷|네)|열|스물|스무)';

  function koNum(s) {
    s = s.replace(/\s+/g, '');
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    if (/^[일이삼사오육륙칠팔구십]+$/.test(s)) {
      var total = 0, cur = 0;
      for (var i = 0; i < s.length; i++) {
        var c = s[i];
        if (c === '십') { total += (cur || 1) * 10; cur = 0; } else cur = SINO[c];
      }
      return total + cur;
    }
    var v = 0, rest = s;
    while (rest.length) {
      var hit = false;
      for (var j = 0; j < NATIVE.length; j++) {
        if (rest.indexOf(NATIVE[j][0]) === 0) { v += NATIVE[j][1]; rest = rest.slice(NATIVE[j][0].length); hit = true; break; }
      }
      if (!hit) return NaN;
    }
    return v || NaN;
  }

  var WEEK = { '일': 0, '월': 1, '화': 2, '수': 3, '목': 4, '금': 5, '토': 6 };

  // 문장 앞쪽의 날짜 표현을 떼어 낸다
  function takeDate(s, today) {
    var m;
    var rel = [
      [/^(오늘|금일)/, 0], [/^(내일|명일)/, 1], [/^(모레|내일\s*모레)/, 2], [/^글피/, 3],
      [/^어제/, -1], [/^(그제|그저께)/, -2]
    ];
    // '내일 모레'는 '모레'로 보아야 하므로 먼저 검사
    if ((m = s.match(/^내일\s*모레/))) return { date: addDays(today, 2), rest: s.slice(m[0].length) };
    for (var i = 0; i < rel.length; i++) {
      if ((m = s.match(rel[i][0]))) return { date: addDays(today, rel[i][1]), rest: s.slice(m[0].length) };
    }
    var t = keyToDate(today);
    if ((m = s.match(/^(\d{1,2})\s*월\s*(\d{1,2})\s*일/))) {
      var mo = +m[1], da = +m[2];
      if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
      var d = new Date(t.getFullYear(), mo - 1, da);
      if (d.getMonth() !== mo - 1) return null;
      // 반년 넘게 지난 날짜면 내년으로 본다 (12월에 "1월 5일")
      if ((t - d) / 86400000 > 180) d = new Date(t.getFullYear() + 1, mo - 1, da);
      return { date: dateKey(d), rest: s.slice(m[0].length) };
    }
    if ((m = s.match(/^(\d{1,2})\s*일(?![요])/))) {
      var dd = +m[1];
      var d2 = new Date(t.getFullYear(), t.getMonth(), dd);
      if (dd < 1 || d2.getMonth() !== t.getMonth()) return null;
      return { date: dateKey(d2), rest: s.slice(m[0].length) };
    }
    if ((m = s.match(/^(이번\s*주|금주|다음\s*주|담주|다다음\s*주)?\s*([일월화수목금토])\s*요일/))) {
      var target = WEEK[m[2]];
      var cur = t.getDay();
      var mondayOffset = -((cur + 6) % 7); // 이번 주 월요일까지
      var idx = (target + 6) % 7;          // 월=0 … 일=6
      var off;
      if (!m[1]) {
        off = (target - cur + 7) % 7;      // 다가오는 그 요일 (오늘 포함)
      } else {
        var w = /다다음/.test(m[1]) ? 2 : /다음|담/.test(m[1]) ? 1 : 0;
        off = mondayOffset + idx + 7 * w;
      }
      return { date: addDays(today, off), rest: s.slice(m[0].length) };
    }
    return null;
  }

  var KEYWORD = /^(해야\s*할\s*일|할\s*일|할일|투두|to\s*do)\s*(은|는|에|:|으로|로)?\s*/i;
  var MAT = /^(자재\s*구매\s*신청|자재\s*신청|자재\s*구매|구매\s*신청|자재|구매)\s*(목록|리스트)?\s*(은|는|에|:)?(?=\s|$)\s*/;
  var LEAD_PARTICLE = /^\s*(?:(?:의|에는|에도|에)(?=\s|할\s*일|해야|투두|자재|구매))?\s*/;

  function parse(input, viewDate, today) {
    var s = String(input || '').replace(/[​]/g, '').replace(/\s+/g, ' ').trim();
    s = s.replace(/[.,!?~。]+$/g, '').trim();
    if (!s) return { type: 'unknown', error: '아무 말도 들리지 않았습니다.' };

    var date = null, hadKeyword = false, r;
    if ((r = takeDate(s, today))) { date = r.date; s = r.rest.replace(LEAD_PARTICLE, '').trim(); }
    if (KEYWORD.test(s)) { hadKeyword = true; s = s.replace(KEYWORD, '').trim(); }
    if (!date && (r = takeDate(s, today))) { date = r.date; s = r.rest.replace(LEAD_PARTICLE, '').trim(); }
    if (!hadKeyword && KEYWORD.test(s)) { hadKeyword = true; s = s.replace(KEYWORD, '').trim(); }
    // 목록 구분: "자재 …", "구매 신청 …" → 자재 목록 / "할일 …" → 할 일 / 없으면 지금 보는 탭
    var list = hadKeyword ? 'todo' : null;
    if (!hadKeyword && MAT.test(s)) {
      list = 'mat'; s = s.replace(MAT, '').trim();
      if (!date && (r = takeDate(s, today))) { date = r.date; s = r.rest.replace(LEAD_PARTICLE, '').trim(); }
    }
    var target = date || viewDate;
    function out(o) { o.list = list; o.dateSaid = date; if (!o.date) o.date = target; return o; }

    // 번호 명령: "3번 완료", "삼번 취소", "세 번째 삭제"
    var numRe = new RegExp('^' + NUM_SRC + '\\s*번\\s*(?:째|쨰)?\\s*(?:항목|거|것|일|할\\s*일)?\\s*(?:을|를|은|는|도)?\\s*(.*)$');
    var nm = s.match(numRe);
    var hangulNum = nm && !/^\d/.test(nm[1]);
    if (nm && hangulNum && /^(이|한)$/.test(nm[1]) && /^(이|한)\s*번\s*(거|것|주|만|더|쯤|에|은|씩)/.test(s)) nm = null; // "이번 거", "한번 더"
    if (nm) {
      var n = koNum(nm[1]);
      var act = nm[2].trim();
      var END = '\\s*(?:해|해줘|해 줘|해주세요|해 주세요|해요|합니다|했어|했어요|했음|함|처리|시켜|시켜줘|요|됨|됐어|됐음|좀|줘|주세요|습니다|어요|됐습니다)*\\s*$';
      var type = null;
      if (new RegExp('^(?:완료\\s*|체크\\s*)?(?:취소|되돌려|되돌리기|되돌림|복구|해제|원래대로)' + END).test(act) ||
          new RegExp('^(?:안\\s*했|미완료|아직)' + '.{0,6}$').test(act)) type = 'uncomplete';
      else if (new RegExp('^(?:삭제|지워|지우기|지움|빼|빼줘|없애|없애줘|제거)' + END).test(act)) type = 'delete';
      else if (new RegExp('^(?:완료|완료됨|끝|끝남|끝났어|끝났|끝냈어|끝냈|끝냄|다\\s*했어|다\\s*했음|했어|했음|체크|done)' + END).test(act)) type = 'complete';
      if (type && n > 0) return out({ type: type, n: n });
      // 수정: "3번 수정 거푸집 점검" / "3번 거푸집 점검으로 바꿔줘"
      var em = act.match(/^(?:내용\s*)?(?:수정|변경|고쳐|바꿔)\s*(?:줘|해줘|해)?\s*[:,]?\s*(.+)$/) ||
               act.match(/^(?:내용\s*)?(?:을|를)?\s*(.+?)\s*(?:으로|로)\s*(?:수정|변경|고쳐|바꿔|바꾸)(?:줘|\s*줘|해줘|해|주세요|기)?$/);
      if (em && n > 0 && em[1].trim()) return out({ type: 'edit', n: n, text: em[1].trim() });
      if (!hadKeyword && n > 0 && !hangulNum) {
        return out({ type: 'unknown', error: n + '번을 어떻게 할지 못 알아들었습니다. "' + n + '번 완료", "' + n + '번 취소", "' + n + '번 삭제", "' + n + '번 수정 (새 내용)"처럼 말해 주세요.' });
      }
    }

    // 날짜만 말했거나 "보여줘" → 그 날짜(또는 자재 목록)로 이동
    var SHOW = /^(목록|리스트|일정|할\s*일)?\s*(보여\s*줘|보여줘|보기|열어\s*줘|열어|가자|가|확인)?$/;
    if ((s === '' || SHOW.test(s)) && (hadKeyword || date || list === 'mat')) {
      return out({ type: 'show' });
    }

    // 추가: 끝의 "추가해줘" 등을 떼고 나머지를 할 일로
    var text = s.replace(/\s*(?:을|를)?\s*(?:추가|추가해|추가해줘|추가해 줘|추가해주세요|넣어|넣어줘|넣어 줘|적어|적어줘|적어 줘|등록|등록해줘)\s*$/, '').trim();
    text = text.replace(/^(?:은|는|:)\s*/, '').trim();
    if (!text) return out({ type: 'unknown', error: '추가할 내용을 못 알아들었습니다. 예: "오늘 할일 자재 발주 확인", "자재 철근 D13 50본"' });
    return out({ type: 'add', text: text });
  }

  var api = { parse: parse, dateKey: dateKey, keyToDate: keyToDate, addDays: addDays, koNum: koNum };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VoiceParser = api;
})(this);
