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
  var SAFETY = /^(\[안전\]|안전\s*업무|안전\s*작업)\s*(로|으로|:)?(?=\s|$)\s*/;
  var IMPORTANT = /^(\[중요\]|중요\s*업무|중요\s*작업|중요한\s*일|중요)\s*(로|으로|:)?(?=\s|$)\s*/;
  var CREW = /^(안전\s*용역|용역|출역|인부)\s*(은|는|:|명단)?(?=\s|$)\s*/;
  // '나중에 할일 …' → 번호 없이 매일 아래에 붙는 목록
  var LATER = /^(나중에\s*할\s*일|나중\s*할\s*일)\s*(은|는|에|:|로|으로)?(?=\s|$)\s*/;
  var LEAD_PARTICLE = /^\s*(?:(?:의|에는|에도|에)(?=\s|할\s*일|해야|투두|자재|구매|안전|중요|용역|출역))?\s*/;
  // 음성 인식이 '번'을 '본·분·뻔'으로, '일번'을 '일본'으로 받아쓰는 경우까지 받는다
  var BEON = '(번|본|분|뻔|벌)';

  function laterCmd(s, viewDate) {
    var lt = s.replace(LATER, '').replace(/\s*(?:을|를)?\s*(?:추가|추가해|추가해줘|넣어|넣어줘|적어|적어줘|등록)\s*$/, '').trim();
    if (/^(?:목록|리스트)?\s*(?:보여\s*줘|보여|보기|열어\s*줘|열어|확인)?$/.test(lt) && lt) return { type: 'show', list: 'todo', date: viewDate, dateSaid: null, laterShow: true };
    var lsafe = false, limp = false;
    for (var lg = 0; lg < 2; lg++) {
      if (!lsafe && SAFETY.test(lt)) { lsafe = true; lt = lt.replace(SAFETY, '').trim(); }
      if (!limp && IMPORTANT.test(lt)) { limp = true; lt = lt.replace(IMPORTANT, '').trim(); }
    }
    if (!lt) return { type: 'unknown', error: '나중에 할 일 내용을 같이 말해 주세요. 예: "나중에 할일 창고 정리"' };
    var lo = { type: 'add', list: 'later', text: lt, date: viewDate, dateSaid: null };
    if (lsafe) lo.safety = true; if (limp) lo.important = true;
    return lo;
  }

  function parse(input, viewDate, today) {
    var s = String(input || '').replace(/[​]/g, '').replace(/\s+/g, ' ').trim();
    s = s.replace(/[.,!?~。]+$/g, '').trim();
    if (!s) return { type: 'unknown', error: '아무 말도 들리지 않았습니다.' };
    // '구분선' 한 단어만 입력하면 목록에 옮길 수 있는 구분선을 넣는다
    if (/^(?:구분\s*선|-{3,}|—+|―+)$/.test(s)) return { type: 'divider', date: viewDate };

    if (LATER.test(s)) return laterCmd(s, viewDate);
    var date = null, hadKeyword = false, safety = false, important = false, list = null, crewWord = '', r;
    function eatDate() { if (!date && (r = takeDate(s, today))) { date = r.date; s = r.rest.replace(LEAD_PARTICLE, '').trim(); return true; } return false; }
    // 날짜·"할일"·"안전업무"·"자재"·"용역" 머리말은 순서에 상관없이 떼어 낸다
    for (var guard = 0; guard < 5; guard++) {
      var hit = eatDate();
      if (!hadKeyword && KEYWORD.test(s)) { hadKeyword = true; list = 'todo'; s = s.replace(KEYWORD, '').trim(); hit = true; }
      if (!safety && SAFETY.test(s)) { safety = true; s = s.replace(SAFETY, '').trim(); hit = true; }
      if (!important && IMPORTANT.test(s)) { important = true; s = s.replace(IMPORTANT, '').trim(); hit = true; }
      if (!list && MAT.test(s) && !/^(자재|구매)\s*(발주|입고|반입|검수|확인|정리|요청|신청서|단가|견적|대금|반출|하차|수량|계획|현황)/.test(s)) { list = 'mat'; s = s.replace(MAT, '').trim(); hit = true; }
      if (!list && CREW.test(s)) { list = 'crew'; crewWord = s.match(CREW)[0]; s = s.replace(CREW, '').trim(); hit = true; }
      if (!hit) break;
    }
    if (!list && LATER.test(s)) return laterCmd(s, viewDate); // "내일 나중에 할일 …"도 나중에 할 일
    var target = date || viewDate;
    function out(o) { o.list = list === 'crew' ? null : list; o.dateSaid = date; if (!o.date) o.date = target; if (safety) o.safety = true; if (important) o.important = true; return o; }

    // 용역 이름: "오늘 용역 김철수 박영희", "용역 김철수, 이영희"
    if (list === 'crew') {
      var body = s.replace(/\s*(?:추가|등록|기록|적어|넣어)\s*(?:해|해줘|줘|주세요)?\s*$/, '').trim();
      if (!body) return out({ type: 'show' });
      body = body.replace(/\s+(씨|님)(?=\s|,|$)/g, '$1');
      var toks = body.split(/\s*(?:,|，|\s|그리고)\s*/).filter(Boolean).map(function (x) {
        var y = x.replace(/(하고|이랑|랑|와|과|씨|님)$/, '');   // 끝에 붙은 조사·호칭만 뗌
        return y.length >= 2 ? y : x;
      });
      var NOT_NAME = /안전|확인|연락|요청|단가|인원|업체|추가|계약|투입|정산|명단|관리|배치|전화|일정|비용|교육|현황|작업|청소|정리|\d/;
      var nameLike = toks.length && toks.every(function (x) { return /^[가-힣]{2,4}$/.test(x) && !NOT_NAME.test(x); });
      if (nameLike) { var co = out({ type: 'crew', names: toks.slice(0, 6) }); if (/^안전/.test(crewWord)) co.safe = true; return co; }
      // 이름이 아니면 '용역 단가 확인' 같은 할 일로 본다
      s = (crewWord.trim() + ' ' + s).trim(); list = null;
    }

    // 번호 명령: "3번 완료", "1번완료", "삼번 취소", "세 번째 삭제", "일본 완료"(=1번 완료)
    var numRe = new RegExp('^' + NUM_SRC + '\\s*' + BEON + '\\s*(?:째|쨰)?\\s*(?:항목|거|것|일|할\\s*일)?\\s*(?:을|를|은|는|도|에|의)?\\s*(.*)$');
    var nm = s.match(numRe);
    var hangulNum = nm && !/^\d/.test(nm[1]), numLike = false;
    var fuzzy = nm && nm[2] !== '번';
    if (nm && hangulNum && /^(이|한)$/.test(nm[1]) && /^(이|한)\s*번\s*(거|것|주|만|더|쯤|에|은|씩)/.test(s)) nm = null; // "이번 거", "한번 더"
    if (nm) {
      var n = koNum(nm[1]);
      var act = nm[3].trim();
      var END = '\\s*(?:해|해줘|해 줘|해주세요|해 주세요|해요|합니다|했어|했어요|했음|함|처리|시켜|시켜줘|요|됨|됐어|됐음|좀|줘|주세요|습니다|어요|됐습니다|표시|체크)*\\s*$';
      var type = null;
      if (new RegExp('^(?:완료\\s*|체크\\s*)?(?:취소|되돌려|되돌리기|되돌림|복구|해제|원래대로)' + END).test(act) ||
          new RegExp('^(?:안\\s*했|미완료|아직)' + '.{0,6}$').test(act)) type = 'uncomplete';
      else if (new RegExp('^(?:삭제|지워|지우기|지움|빼|빼줘|없애|없애줘|제거)' + END).test(act)) type = 'delete';
      else if (new RegExp('^(?:완료|완요|왈료|완뇨|완료됨|끝|끝남|끝났어|끝났|끝냈어|끝냈|끝냄|다\\s*했어|다\\s*했음|했어|했음|체크|done)' + END).test(act)) type = 'complete';
      else if (new RegExp('^안전\\s*(?:업무|작업)?\\s*(?:해제|취소|빼)' + END).test(act)) type = 'unsafety';
      else if (new RegExp('^중요\\s*(?:표시)?\\s*(?:해제|취소|빼)' + END).test(act)) type = 'unimportant';
      else if (new RegExp('^(?:중요|중요해|별표)' + END).test(act)) type = 'important';
      else if (new RegExp('^안전\\s*(?:업무|작업)?' + END).test(act)) type = 'safety';
      else if (new RegExp('^(?:내일|다음\\s*날)\\s*(?:목록|할\\s*일)?\\s*(?:에|로|으로)?\\s*(?:도)?\\s*(?:추가|복사|넣어|넣기|이어서|계속)' + END).test(act)) type = 'copynext';
      else if (new RegExp('^나중에?\\s*(?:할\\s*일)?\\s*(?:로|으로|에)?\\s*(?:옮겨|옮기기|이동|넣어|보내|빼|미뤄|미루기|추가)?' + END).test(act) && /^나중/.test(act)) type = 'later';
      if (type && n > 0) return out({ type: type, n: n });
      // 세부 작업: "3번 세부 1 완료" / "3번 세부작업 거푸집 확인" / "3번에 하위 작업으로 도면 검토 추가"
      var SUB = '(?:세부|하위|서브|소)\\s*(?:작업|항목|업무)?';
      var sd = act.match(new RegExp('^' + SUB + '\\s*' + NUM_SRC + '\\s*(?:번)?\\s*(?:을|를|은|는)?\\s*(.*)$'));
      if (sd && n > 0) {
        var sn = koNum(sd[1]), sa = sd[2].trim(), st = null;
        if (new RegExp('^(?:완료\\s*)?(?:취소|되돌려|복구|해제)' + END).test(sa)) st = 'subundo';
        else if (new RegExp('^(?:삭제|지워|빼|제거)' + END).test(sa)) st = 'subdel';
        else if (new RegExp('^(?:완료|완요|끝|끝났|했어|했음|체크)' + END).test(sa)) st = 'subdone';
        if (st && sn > 0) return out({ type: st, n: n, sub: sn });
      }
      if (n > 0 && new RegExp('^' + SUB + '\\s*(?:0\\s*(?:번)?\\s*)?(?:완료|취소|삭제|끝)').test(act)) {
        return out({ type: 'unknown', error: '몇 번째 세부 작업인지 말해 주세요. 예: "' + n + '번 세부 1 완료"' });
      }
      var sa2 = act.match(new RegExp('^' + SUB + '\\s*(?:으로|로|에|:)?\\s*(?:추가)?\\s*[:,]?\\s*(.+?)\\s*(?:추가|추가해|추가해줘|넣어|넣어줘|적어줘)?$'));
      if (sa2 && n > 0 && sa2[1].trim()) return out({ type: 'sub', n: n, text: sa2[1].trim() });
      // 수정: "3번 수정 거푸집 점검" / "3번 거푸집 점검으로 바꿔줘"
      var em = act.match(/^(?:내용\s*)?(?:수정|변경|고쳐|바꿔)\s*(?:줘|해줘|해)?\s*[:,]?\s*(.+)$/) ||
               act.match(/^(?:내용\s*)?(?:을|를)?\s*(.+?)\s*(?:으로|로)\s*(?:수정|변경|고쳐|바꿔|바꾸)(?:줘|\s*줘|해줘|해|주세요|기)?$/);
      if (em && n > 0 && em[1].trim()) return out({ type: 'edit', n: n, text: em[1].trim() });
      numLike = true;
      if (!hadKeyword && n > 0 && !hangulNum && !fuzzy) {
        return out({ type: 'unknown', error: n + '번을 어떻게 할지 못 알아들었습니다. "' + n + '번 완료", "' + n + '번 취소", "' + n + '번 삭제", "' + n + '번 수정 (새 내용)"처럼 말해 주세요.' });
      }
    }

    // 날짜만 말했거나 "보여줘" → 그 날짜(또는 자재 목록)로 이동
    var SHOW = /^(목록|리스트|일정|할\s*일)?\s*(보여\s*줘|보여줘|보기|열어\s*줘|열어|가자|가|확인)?$/;
    if (!safety && !important && (s === '' || SHOW.test(s)) && (hadKeyword || date || list === 'mat')) {
      return out({ type: 'show' });
    }

    // 추가: 끝의 "추가해줘" 등을 떼고 나머지를 할 일로
    var text = s.replace(/\s*(?:을|를)?\s*(?:추가|추가해|추가해줘|추가해 줘|추가해주세요|넣어|넣어줘|넣어 줘|적어|적어줘|적어 줘|등록|등록해줘)\s*$/, '').trim();
    text = text.replace(/^(?:은|는|:)\s*/, '').trim();
    if (!text) return out({ type: 'unknown', error: '추가할 내용을 못 알아들었습니다. 예: "오늘 할일 자재 발주 확인", "자재 철근 D13 50본"' });
    return out({ type: 'add', text: text, numLike: numLike || undefined });
  }

  // 음성 인식 후보 여러 개 중 명령으로 알아들을 수 있는 것을 고른다
  // 첫 후보가 가장 확실하다. 첫 후보가 못 알아들은 말이거나 '번호로 시작했는데 명령이 안 붙은 말'일 때만 다른 후보에서 번호 명령을 찾는다
  var COMMANDS = { complete: 1, uncomplete: 1, delete: 1, edit: 1, safety: 1, unsafety: 1, important: 1, unimportant: 1, sub: 1, subdone: 1, subundo: 1, subdel: 1, copynext: 1, later: 1 };
  function parseBest(alts, viewDate, today) {
    alts = alts.filter(Boolean);
    var first = parse(alts[0] || '', viewDate, today);
    first.heard = alts[0] || '';
    if (COMMANDS[first.type] || !(first.type === 'unknown' || first.numLike)) return first;
    for (var i = 1; i < alts.length; i++) {
      var c = parse(alts[i], viewDate, today);
      c.heard = alts[i];
      if (COMMANDS[c.type]) return c;
    }
    return first;
  }

  var api = { parse: parse, parseBest: parseBest, dateKey: dateKey, keyToDate: keyToDate, addDays: addDays, koNum: koNum };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VoiceParser = api;
})(this);
