// node test-lent.js — 빌려준 자재/공구 로직 검사
var L = require('./lent.js');
var assert = require('assert');

// 날짜 이름 (2026-12-13 일요일 기준)
var T = '2026-12-13';
assert.strictEqual(L.label(T, T), '오늘(12/13 일)');
assert.strictEqual(L.label('2026-12-12', T), '어제(12/12 토)');
assert.strictEqual(L.label('2026-12-11', T), '그저께(12/11 금)');
assert.strictEqual(L.label('2026-12-04', T), '12/4 금');
assert.strictEqual(L.label('', T), '');
assert.strictEqual(L.days('2026-12-31', '2027-01-01'), 1);
assert.strictEqual(L.days('2026-03-28', '2026-03-30'), 2);

// 정리: 이름 없는 것은 빼고, 날짜 형식이 틀리면 비우고, id가 겹치면 새로
var d = L.norm({ items: [{ name: '  드릴  2대 ', co: '가업체', who: '김', date: '2026-12-13', id: 'a' },
  { name: '' }, null, { name: '사다리', date: '12/13', back: 'x', id: 'a' }] });
assert.strictEqual(d.items.length, 2);
assert.strictEqual(d.items[0].name, '드릴 2대');
assert.strictEqual(d.items[1].date, '');
assert.strictEqual(d.items[1].back, '');
assert.notStrictEqual(d.items[1].id, 'a');
assert.deepStrictEqual(L.norm(null), { items: [] });
assert.ok(L.valid({ items: [{ name: 'x' }] }));
assert.ok(!L.valid({ items: [{ name: 3 }] }));
assert.ok(!L.valid({}));

// 넣기·고치기·돌려받음·지우기·되돌리기
d = L.norm(null);
assert.strictEqual(L.add(d, { name: '   ' }, 1), null);
var a = L.add(d, { name: '전동드릴', co: '가업체', who: '김반장', date: T }, 100);
var b = L.add(d, { name: '레벨기', date: '' }, 200);
assert.strictEqual(d.items.length, 2);
assert.strictEqual(L.view(d).out[0], b); // 새로 적은 것이 위
L.update(d, b.id, { name: '레이저 레벨기', co: '나업체', who: '', date: '2026-12-11' });
assert.strictEqual(b.name, '레이저 레벨기');
assert.strictEqual(b.date, '2026-12-11');
assert.strictEqual(L.view(d).out[0], a); // 날짜가 최근인 것이 위, 오래된 것이 아래
var c0 = L.add(d, { name: '옛 공구', date: '2026-12-01' }, 300);
var c1 = L.add(d, { name: '날짜 모름', date: '' }, 50);
assert.deepStrictEqual(L.view(d).out.map(function (i) { return i.name; }), ['날짜 모름', '전동드릴', '레이저 레벨기', '옛 공구']);
L.remove(d, c0.id); L.remove(d, c1.id);
assert.strictEqual(L.update(d, b.id, { name: ' ' }), null);
L.setBack(d, a.id, T);
var v = L.view(d);
assert.strictEqual(v.out.length, 1);
assert.strictEqual(v.ret[0], a);
L.setBack(d, a.id, '');
assert.strictEqual(L.view(d).out.length, 2);
var rm = L.remove(d, a.id);
assert.strictEqual(d.items.length, 1);
L.restore(d, rm);
assert.strictEqual(d.items[0], a); // 원래 자리로
L.restore(d, rm); // 두 번 되돌려도 하나만
assert.strictEqual(d.items.length, 2);

// 업체 이름 바꾸기
assert.strictEqual(L.renameCo(d, '가업체', '가건설'), 1);
assert.strictEqual(a.co, '가건설');

// 돌려받음은 최근 30개만 보이고 나머지는 남아 있음
d = L.norm(null);
for (var i = 0; i < 34; i++) { var x = L.add(d, { name: 'T' + i, date: '2026-10-01' }, i); L.setBack(d, x.id, L.key(new Date(2026, 10, 1 + i))); }
L.add(d, { name: '빌려줌', date: T }, 999);
v = L.view(d, 30);
assert.strictEqual(v.ret.length, 34);
assert.strictEqual(v.shown.length, 30);
assert.strictEqual(v.older, 4);
assert.strictEqual(v.shown[0].name, 'T33'); // 최근에 받은 것이 위
assert.strictEqual(d.items.length, 35);   // 지우지 않음

// 엑셀 줄: 빌려준 것 먼저, 전부(30개 넘은 것 포함), 기간(일)
var r = L.rows(d, T);
assert.deepStrictEqual(r[0], ['상태', '자재/공구', '업체', '빌려간 사람', '빌려준 날', '돌려받은 날', '기간(일)']);
assert.strictEqual(r.length, 36);
assert.deepStrictEqual(r[1], ['빌려줌', '빌려줌', '', '', T, '', 0]);
assert.strictEqual(r[2][0], '돌려받음');
assert.strictEqual(r[35][6], 31); // 10/1 → 11/1
var nd = L.norm({ items: [{ name: '날짜없음' }] });
assert.strictEqual(L.rows(nd, T)[1][6], '');

// xlsx: zip 구조와 CRC
var bytes = L.xlsx([['a', 1], ['<&>\u0001', '  공백  ']]);
assert.deepStrictEqual(Array.from(bytes.slice(0, 4)), [0x50, 0x4b, 0x03, 0x04]);
var text = Buffer.from(bytes).toString('utf8');
assert.ok(text.indexOf('&lt;&amp;&gt;</t>') >= 0);     // 특수문자 바꿈 + 제어문자 뺌
assert.ok(text.indexOf('xml:space="preserve">  공백  </t>') >= 0);
assert.ok(text.indexOf('<v>1</v>') >= 0);
assert.strictEqual(L.crc32(Buffer.from('123456789')), 0xCBF43926);

if (process.argv[2]) require('fs').writeFileSync(process.argv[2], Buffer.from(L.xlsx(r)));
console.log('test-lent: 모두 통과');
