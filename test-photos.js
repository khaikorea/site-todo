// node test-photos.js — 사진 분류 로직 검사
var L = require('./photos.js');
var assert = require('assert');
var D = 86400000;
function P(id, cats, sent, at) { return { id: id, cats: cats, sent: sent || {}, at: at || 0 }; }

// 업체 켜고 끄기 (업체모름은 혼자)
assert.deepStrictEqual(L.toggleCat(['금후'], '동림'), ['금후', '동림']);
assert.deepStrictEqual(L.toggleCat(['금후', '동림'], '금후'), ['동림']);
assert.deepStrictEqual(L.toggleCat(['금후', '동림'], '업체모름'), ['업체모름']);
assert.deepStrictEqual(L.toggleCat(['업체모름'], '현대'), ['현대']);
assert.deepStrictEqual(L.toggleCat(['업체모름'], '업체모름'), []);

// 업체 바꾸기: 빠진 업체의 보냄 기록 삭제, 비면 업체모름
var p = P('a', ['금후', '동림'], { '금후': 5 });
L.setCats(p, ['동림']);
assert.deepStrictEqual(p.cats, ['동림']); assert.deepStrictEqual(p.sent, {});
L.setCats(p, []); assert.deepStrictEqual(p.cats, ['업체모름']);
// 보낸 업체모름 사진에 업체를 정하면 새 업체로는 안 보낸 상태
p = P('b', ['업체모름'], { '업체모름': 5 });
L.setCats(p, L.toggleCat(p.cats, '금후'));
assert.deepStrictEqual(p.cats, ['금후']); assert.strictEqual(L.isSent(p, '금후'), false);

// 3일 뒤 삭제: 모든 업체에 보낸 뒤, 마지막 보낸 때부터
assert.strictEqual(L.deleteAt(P('c', ['금후', '동림'], { '금후': 10 })), null);
assert.strictEqual(L.deleteAt(P('c', ['금후', '동림'], { '금후': 10, '동림': 20 })), 20 + 3 * D);
var ps = [P('x', ['금후'], { '금후': 0 }), P('y', ['금후'], { '금후': D }), P('z', ['동림'])];
assert.deepStrictEqual(L.expired(ps, 3 * D), ['x']);
assert.deepStrictEqual(L.expired(ps, 3 * D - 1), []);

// 묶음: 업체 순서, 지운 업체는 뒤, 업체모름 맨 끝, 보낸 것 분리
var g = L.groups([P('1', ['현대'], {}, 3), P('2', ['금후', '동림'], { '금후': 9 }, 1), P('3', ['업체모름'], {}, 2), P('4', ['대성'], {}, 4), P('5', ['금후'], {}, 0)],
  ['금후', '동림', '현대']);
assert.deepStrictEqual(g.open.map(function (x) { return x.cat + ':' + x.photos.map(function (q) { return q.id; }).join(''); }),
  ['금후:5', '동림:2', '현대:1', '대성:4', '업체모름:3']);
assert.deepStrictEqual(g.sent.map(function (x) { return x.cat + ':' + x.photos.length; }), ['금후:1']);

// 보냄 표시·취소
var q = [P('m', ['금후', '동림'])];
L.markSent(q, '금후', 7); assert.strictEqual(q[0].sent['금후'], 7); assert.strictEqual(L.isSent(q[0], '동림'), false);
L.unmarkSent(q, '금후'); assert.strictEqual(L.isSent(q[0], '금후'), false);

// 보내는 글 = 업체 이름만
assert.strictEqual(L.shareText('금후'), '금후');
assert.strictEqual(L.shareText('업체모름'), '업체모름');
assert.strictEqual(L.shareText('금후', '동림과 겹치는 내용 있음'), '금후 - 동림과 겹치는 내용 있음');
assert.strictEqual(L.shareText('금후', '  '), '금후');
assert.strictEqual(L.shareText('금후', ' 2층\n 계단 '), '금후 - 2층 계단');

// 묶음 나누기
var f = [1, 2, 3, 4, 5, 6, 7];
assert.deepStrictEqual(L.batches(f, function (t) { return t.length <= 3; }, 30), [[1, 2, 3], [4, 5, 6], [7]]);
assert.deepStrictEqual(L.batches(f, function () { return true; }, 5), [[1, 2, 3, 4, 5], [6, 7]]);
assert.deepStrictEqual(L.batches([], function () { return true; }, 5), []);

assert.ok(/^금후_\d{8}_\d{6}_1\.jpg$/.test(L.fileName('금후', Date.now(), 0)));
assert.ok(/^a_b_c_\d{8}/.test(L.fileName('a/b:c', Date.now(), 0)));
console.log('모두 통과');
