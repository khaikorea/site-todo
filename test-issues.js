// node test-issues.js — 현장 주요 이슈 로직 검사
var L = require('./issues.js');
var assert = require('assert');

// 날짜 이름 (2026-12-12 토요일 기준)
var T = '2026-12-12';
assert.strictEqual(L.relLabel(T, T), '오늘');
assert.strictEqual(L.relLabel('2026-12-13', T), '내일');
assert.strictEqual(L.relLabel('2026-12-14', T), '모레');
assert.strictEqual(L.relLabel('2026-12-11', T), '어제');
assert.strictEqual(L.relLabel('2026-12-10', T), '그저께');
assert.strictEqual(L.relLabel('2026-12-15', T), '12/15');
assert.strictEqual(L.relLabel('2027-01-01', '2026-12-31'), '내일');
assert.strictEqual(L.addDays('2026-12-31', 1), '2027-01-01');
assert.strictEqual(L.dayTitle(T), '12월 12일 (토)');

// 넣기·중요 먼저·지우기·되돌리기
var d = L.norm(null);
assert.deepStrictEqual(d, { days: {} });
assert.strictEqual(L.add(d, T, '   '), null);
var a = L.add(d, T, ' 레미콘  타설 ');
var b = L.add(d, T, '감리 검측', true);
var c = L.add(d, T, '크레인 점검');
assert.strictEqual(a.t, '레미콘 타설');
assert.deepStrictEqual(L.sorted(d, T).map(function (x) { return x.t; }), ['감리 검측', '레미콘 타설', '크레인 점검']);
L.toggleImp(d, T, b.id); L.toggleImp(d, T, c.id);
assert.deepStrictEqual(L.sorted(d, T).map(function (x) { return x.t; }), ['크레인 점검', '레미콘 타설', '감리 검측']);
var r = L.remove(d, T, a.id);
assert.strictEqual(r.at, 0);
assert.deepStrictEqual(L.list(d, T).map(function (x) { return x.t; }), ['감리 검측', '크레인 점검']);
L.restore(d, r);
assert.deepStrictEqual(L.list(d, T).map(function (x) { return x.t; }), ['레미콘 타설', '감리 검측', '크레인 점검']);
assert.strictEqual(L.remove(d, T, 'nope'), null);

// 마지막 이슈를 지우면 그 날은 정리, 되돌리면 다시 생김
var e = L.norm(null), x = L.add(e, T, '하나');
var rx = L.remove(e, T, x.id);
assert.deepStrictEqual(e.days, {});
L.restore(e, rx);
assert.strictEqual(L.list(e, T).length, 1);

// 쉬는 날
L.setRest(e, '2026-12-20', true);
assert.strictEqual(L.isRest(e, '2026-12-20'), true);
L.setRest(e, '2026-12-20', false);
assert.strictEqual(e.days['2026-12-20'], undefined);
L.setRest(e, T, true); L.setRest(e, T, false);
assert.strictEqual(L.list(e, T).length, 1); // 쉬는 날을 꺼도 이슈는 남는다

// 할 일 위 줄: 최대 3줄, 넘치면 +N
var f = L.norm(null);
['1', '2', '3', '4', '5'].forEach(function (t) { L.add(f, T, t); });
var rw = L.rows(f, T, 3);
assert.strictEqual(rw.items.length, 3); assert.strictEqual(rw.more, 2);
rw = L.rows(f, T, 1); assert.strictEqual(rw.items.length, 1); assert.strictEqual(rw.more, 4);
rw = L.rows(f, '2026-12-13', 3); assert.deepStrictEqual(rw, { items: [], more: 0, rest: false });

// 달력 칸: 2026년 12월은 화요일 1일 → 11/29(일)부터 5주
var mk = L.monthKeys(2026, 11);
assert.strictEqual(mk.length, 35); assert.strictEqual(mk[0], '2026-11-29'); assert.strictEqual(mk[34], '2027-01-02');
// 2027년 1월은 금요일 1일, 31일 → 6주
mk = L.monthKeys(2027, 0);
assert.strictEqual(mk.length, 42); assert.strictEqual(mk[0], '2026-12-27');
// 2026년 2월은 일요일 1일, 28일 → 4주
assert.strictEqual(L.monthKeys(2026, 1).length, 28);

// 저장 자료 정리·백업 검사
var n = L.norm({ days: { 'bad': { items: [{ t: 'x' }] }, '2026-12-01': { items: [{ t: ' a ', imp: 1 }, { t: '' }, null, { x: 1 }] }, '2026-12-02': { items: [] }, '2026-12-03': { rest: 1 } } });
assert.deepStrictEqual(Object.keys(n.days).sort(), ['2026-12-01', '2026-12-03']);
assert.strictEqual(n.days['2026-12-01'].items.length, 1);
assert.strictEqual(n.days['2026-12-01'].items[0].t, 'a');
assert.strictEqual(n.days['2026-12-01'].items[0].imp, true);
assert.ok(n.days['2026-12-01'].items[0].id);
assert.deepStrictEqual(n.days['2026-12-03'], { rest: true });
assert.strictEqual(L.valid({ days: {} }), true);
assert.strictEqual(L.valid({ days: { '2026-12-01': { items: [{ t: 'a' }], rest: true } } }), true);
assert.strictEqual(L.valid({ days: { '2026-1-1': {} } }), false);
assert.strictEqual(L.valid({ days: { '2026-12-01': { items: [{ t: 3 }] } } }), false);
assert.strictEqual(L.valid(null), false);

console.log('모두 통과');
