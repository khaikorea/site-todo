// node test-photos.js — 사진 분류 로직 검사
var L = require('./photos.js');
var assert = require('assert');
var D = 86400000;
function P(id, cats, sent, at) { return { id: id, cats: cats, sent: sent || {}, at: at || 0 }; }

// 업체 켜고 끄기 (업체모름은 혼자)
assert.deepStrictEqual(L.toggleCat(['가업체'], '나업체'), ['가업체', '나업체']);
assert.deepStrictEqual(L.toggleCat(['가업체', '나업체'], '가업체'), ['나업체']);
assert.deepStrictEqual(L.toggleCat(['가업체', '나업체'], '업체모름'), ['업체모름']);
assert.deepStrictEqual(L.toggleCat(['업체모름'], '다업체'), ['다업체']);
assert.deepStrictEqual(L.toggleCat(['업체모름'], '업체모름'), []);

// 업체 바꾸기: 빠진 업체의 보냄 기록 삭제, 비면 업체모름
var p = P('a', ['가업체', '나업체'], { '가업체': 5 });
L.setCats(p, ['나업체']);
assert.deepStrictEqual(p.cats, ['나업체']); assert.deepStrictEqual(p.sent, {});
L.setCats(p, []); assert.deepStrictEqual(p.cats, ['업체모름']);
// 보낸 업체모름 사진에 업체를 정하면 새 업체로는 안 보낸 상태
p = P('b', ['업체모름'], { '업체모름': 5 });
L.setCats(p, L.toggleCat(p.cats, '가업체'));
assert.deepStrictEqual(p.cats, ['가업체']); assert.strictEqual(L.isSent(p, '가업체'), false);

// 3일 뒤 삭제: 모든 업체에 보낸 뒤, 마지막 보낸 때부터
assert.strictEqual(L.deleteAt(P('c', ['가업체', '나업체'], { '가업체': 10 })), null);
assert.strictEqual(L.deleteAt(P('c', ['가업체', '나업체'], { '가업체': 10, '나업체': 20 })), 20 + 3 * D);
var ps = [P('x', ['가업체'], { '가업체': 0 }), P('y', ['가업체'], { '가업체': D }), P('z', ['나업체'])];
assert.deepStrictEqual(L.expired(ps, 3 * D), ['x']);
assert.deepStrictEqual(L.expired(ps, 3 * D - 1), []);

// 묶음: 업체 순서, 지운 업체는 뒤, 업체모름 맨 끝, 보낸 것 분리
var g = L.groups([P('1', ['다업체'], {}, 3), P('2', ['가업체', '나업체'], { '가업체': 9 }, 1), P('3', ['업체모름'], {}, 2), P('4', ['라업체'], {}, 4), P('5', ['가업체'], {}, 0)],
  ['가업체', '나업체', '다업체']);
assert.deepStrictEqual(g.open.map(function (x) { return x.cat + ':' + x.photos.map(function (q) { return q.id; }).join(''); }),
  ['가업체:5', '나업체:2', '다업체:1', '라업체:4', '업체모름:3']);
assert.deepStrictEqual(g.sent.map(function (x) { return x.cat + ':' + x.photos.length; }), ['가업체:1']);

// 보냄 표시·취소
var q = [P('m', ['가업체', '나업체'])];
L.markSent(q, '가업체', 7); assert.strictEqual(q[0].sent['가업체'], 7); assert.strictEqual(L.isSent(q[0], '나업체'), false);
L.unmarkSent(q, '가업체'); assert.strictEqual(L.isSent(q[0], '가업체'), false);

// 보내는 글 = 업체 이름만
assert.strictEqual(L.shareText('가업체'), '가업체');
assert.strictEqual(L.shareText('업체모름'), '업체모름');
assert.strictEqual(L.shareText('가업체', '나업체과 겹치는 내용 있음'), '가업체 - 나업체과 겹치는 내용 있음');
assert.strictEqual(L.shareText('가업체', '  '), '가업체');
assert.strictEqual(L.shareText('가업체', ' 2층\n 계단 '), '가업체 - 2층 계단');

// 묶음 나누기
var f = [1, 2, 3, 4, 5, 6, 7];
assert.deepStrictEqual(L.batches(f, function (t) { return t.length <= 3; }, 30), [[1, 2, 3], [4, 5, 6], [7]]);
assert.deepStrictEqual(L.batches(f, function () { return true; }, 5), [[1, 2, 3, 4, 5], [6, 7]]);
assert.deepStrictEqual(L.batches([], function () { return true; }, 5), []);

assert.ok(/^가업체_\d{8}_\d{6}_1\.jpg$/.test(L.fileName('가업체', Date.now(), 0)));
assert.ok(/^a_b_c_\d{8}/.test(L.fileName('a/b:c', Date.now(), 0)));
// 업체 이름 바꾸기 (사진의 업체·보냄 기록도 같이)
var rp = [P('r1', ['가업체', '나업체'], { '가업체': 5 }), P('r2', ['다업체'], {}), P('r3', ['가업체', '다업체'], { '가업체': 3, '다업체': 4 }), P('r4', ['가업체', '다업체'], { '가업체': 3 })];
var ch = L.renameCat(rp, '가업체', '마업체');
assert.deepStrictEqual(ch.map(function (x) { return x.id; }), ['r1', 'r3', 'r4']);
assert.deepStrictEqual(rp[0].cats, ['마업체', '나업체']); assert.deepStrictEqual(rp[0].sent, { '마업체': 5 });
// 이미 있는 업체로 합치기: 둘 다 보냈으면 늦은 시각, 하나라도 안 보냈으면 안 보냄
L.renameCat(rp, '마업체', '다업체');
assert.deepStrictEqual(rp[2].cats, ['다업체']); assert.deepStrictEqual(rp[2].sent, { '다업체': 4 });
assert.deepStrictEqual(rp[3].cats, ['다업체']); assert.deepStrictEqual(rp[3].sent, {});
assert.deepStrictEqual(rp[1].cats, ['다업체']);
// 찍은 사진에서 업체 목록 만들기 (업체모름 제외, 처음 나온 순서)
assert.deepStrictEqual(L.catsFromPhotos([P('a', ['나업체'], {}, 2), P('b', ['가업체', '업체모름'], {}, 1), P('c', ['나업체', '다업체'], {}, 3)]), ['가업체', '나업체', '다업체']);
assert.deepStrictEqual(L.DEFAULT_CATS, []);
// 흔들림 판별: 합성 장면(사각형·짧은 선) → 선명/흔들림/민무늬
(function () {
  var w = 800, h = 600, seed = 7;
  var R = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  var g = new Float32Array(w * h).fill(128), k, x, y;
  for (k = 0; k < 120; k++) { var x0 = R() * w | 0, y0 = R() * h | 0, ww = 5 + R() * 120 | 0, hh = 5 + R() * 80 | 0, v = R() * 255; for (y = y0; y < Math.min(h, y0 + hh); y++) for (x = x0; x < Math.min(w, x0 + ww); x++) g[y * w + x] = v; }
  for (k = 0; k < 400; k++) { x0 = R() * w | 0; y0 = R() * h | 0; v = R() < 0.5 ? 20 : 235; for (var t = 0; t < 12; t++) if (x0 + t < w) g[y0 * w + x0 + t] = v; }
  function blur(src, n, dx, dy) { var o = new Float32Array(w * h); for (var yy = 0; yy < h; yy++) for (var xx = 0; xx < w; xx++) { var s = 0, c = 0; for (var q = -(n >> 1); q <= n >> 1; q++) { var X = xx + q * dx, Y = yy + q * dy; if (X >= 0 && X < w && Y >= 0 && Y < h) { s += src[Y * w + X]; c++; } } o[yy * w + xx] = s / c; } return o; }
  var sharp = blur(blur(g, 3, 1, 0), 3, 0, 1);
  assert.strictEqual(L.blurCheck(sharp, w, h).blurry, false);
  assert.strictEqual(L.blurCheck(blur(sharp, 9, 1, 0), w, h).blurry, true);  // 가로로 흔들림
  assert.strictEqual(L.blurCheck(blur(sharp, 9, 0, 1), w, h).blurry, true);  // 세로로 흔들림
  assert.strictEqual(L.blurCheck(blur(sharp, 7, 1, 1), w, h).blurry, true);  // 비스듬히
  var flat = new Float32Array(w * h).fill(120);
  assert.deepStrictEqual(L.blurCheck(flat, w, h), { score: null, blurry: false }); // 민무늬 벽: 판단 안 함
})();
// 날짜 표시 (2026-12-12 토요일 기준)
(function () {
  var now = new Date(2026, 11, 12, 15, 0).getTime();
  var at = function (d, h) { return new Date(2026, 11, d, h || 9).getTime(); };
  assert.strictEqual(L.dayLabel(at(12, 0), now), '오늘(12/12 토)');
  assert.strictEqual(L.dayLabel(at(11, 23), now), '어제(12/11 금)');
  assert.strictEqual(L.dayLabel(at(10), now), '그저께(12/10 목)');
  assert.strictEqual(L.dayLabel(at(9), now), '12/9 수');
  assert.strictEqual(L.dayLabel(new Date(2027, 0, 1, 9).getTime(), new Date(2027, 0, 1, 23).getTime()), '오늘(1/1 금)');
  assert.strictEqual(L.dateSpan([P('a', [], {}, at(12, 8)), P('b', [], {}, at(12, 14))], now), '오늘(12/12 토)');
  assert.strictEqual(L.dateSpan([P('a', [], {}, at(12)), P('b', [], {}, at(10))], now), '그저께(12/10 목)~오늘(12/12 토)');
  assert.strictEqual(L.dateSpan([P('a', [], {}, 0)], now), '');
})();

// 흔들린 사진 대신 화면 장면을 쓸지
var A = { score: 0.5, blurry: false };
assert.strictEqual(L.useAlt({ score: 0.1, blurry: true }, A), true);
assert.strictEqual(L.useAlt({ score: 0.3, blurry: false }, A), false); // 찍은 사진이 흐리지 않으면 그대로 (화질이 더 좋다)
assert.strictEqual(L.useAlt({ score: null, blurry: false }, A), false);
assert.strictEqual(L.useAlt({ score: 0.19, blurry: true }, { score: 0.21, blurry: false }), false); // 차이가 작으면 그대로
assert.strictEqual(L.useAlt({ score: 0.1, blurry: true }, { score: 0.15, blurry: true }), false);
assert.strictEqual(L.useAlt({ score: 0.1, blurry: true }, null), false);

console.log('모두 통과');
