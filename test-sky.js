// 실행: node test-sky.js
const Sky = require('./sky.js');
let fail = 0;
function eq(a, b, m) { if (a !== b) { fail++; console.log('실패:', m, '→', a, '(기대', b + ')'); } }
const K = Sky.kindOf;
eq(K({ pty: 0, sky: 1 }), 'sun', 'KMA 맑음'); eq(K({ pty: 0, sky: 3 }), 'partly', 'KMA 구름많음'); eq(K({ pty: 0, sky: 4 }), 'cloudy', 'KMA 흐림');
eq(K({ pty: 1, sky: 4 }), 'rain', 'KMA 비'); eq(K({ pty: 4 }), 'rain', 'KMA 소나기'); eq(K({ pty: 2 }), 'sleet', 'KMA 비/눈'); eq(K({ pty: 3 }), 'snow', 'KMA 눈');
eq(K({ code: 0 }), 'sun', 'OM 0'); eq(K({ code: 2 }), 'partly', 'OM 2'); eq(K({ code: 45 }), 'cloudy', 'OM 안개'); eq(K({ code: 61 }), 'rain', 'OM 비');
eq(K({ code: 73 }), 'snow', 'OM 눈'); eq(K({ code: 95 }), 'rain', 'OM 뇌우'); eq(K({ code: 81 }), 'rain', 'OM 소나기');
eq(K({ t: 3, r: 1 }), 'rain', '코드 없고 강수'); eq(K({ t: 3, r: 0 }), null, '코드 없음'); eq(K(null), null, '빈 칸');
eq(K({ pty: 0, sky: 1, code: 61 }), 'sun', '기상청 우선');
const T = Sky.timeOf; // 해 뜸 7:40(460), 해 짐 17:15(1035)
eq(T(5 * 60, 460, 1035), 'night', '새벽 5시'); eq(T(7 * 60 + 20, 460, 1035), 'dawn', '해 뜨기 직전'); eq(T(8 * 60 + 30, 460, 1035), 'dawn', '해 뜬 직후'); eq(T(8 * 60 + 45, 460, 1035), 'day', '해 뜨고 1시간 뒤');
eq(T(12 * 60, 460, 1035), 'day', '정오'); eq(T(16 * 60 + 30, 460, 1035), 'dusk', '해 지기 전'); eq(T(17 * 60 + 50, 460, 1035), 'night', '해 진 뒤');
eq(T(12 * 60), 'day', '일출몰 없음 정오'); eq(T(21 * 60), 'night', '일출몰 없음 밤');
const day = { rise: 460, set: 1035, hours: { 9: { code: 3 }, 12: { code: 0 }, 13: { code: 61 } } };
eq(Sky.pick(day, 12, 720).key, 'sun-day', '정오 맑음'); eq(Sky.pick(day, 11, 660).key, 'sun-day', '빈 시간은 가까운 칸');
eq(Sky.pick(day, 20, 1200), null, '먼 빈 시간'); eq(Sky.pick(null, 12, 720), null, '날 없음');
['sun', 'partly', 'cloudy', 'rain', 'snow', 'sleet'].forEach(k => ['day', 'dawn', 'dusk', 'night'].forEach(t => {
  const b = Sky.build({ kind: k, time: t, key: k + '-' + t });
  if (!b || !b.cls || !b.html) { fail++; console.log('실패: 그림 없음', k, t); return; }
  if (/undefined|NaN/.test(b.html)) { fail++; console.log('실패: 값 이상', k, t); }
}));
eq(Sky.build({ kind: 'rain', time: 'night', key: 'rain-night' }).dark, true, '비 오는 밤은 어두운 글자');
eq(Sky.build({ kind: 'sun', time: 'dusk', key: 'sun-dusk' }).cls, 's-dusk', '맑은 해질녘');
eq(Sky.build({ kind: 'sun', time: 'dawn', key: 'sun-dawn' }).cls, 's-dawn', '맑은 아침은 해 뜨는 장면');
eq(Sky.build({ kind: 'partly', time: 'dawn', key: 'partly-dawn' }).cls, 's-dawn', '구름 조금 아침');
eq(Sky.build({ kind: 'rain', time: 'dawn', key: 'rain-dawn' }).cls, 's-rain', '비 오는 아침은 비');
eq(/sk-setsun|sk-bird/.test(Sky.build({ kind: 'sun', time: 'dawn', key: 'sun-dawn' }).html), false, '아침엔 지는 해·새 없음');
eq(Sky.build({ kind: 'rain', time: 'dusk', key: 'rain-dusk' }).cls, 's-rain', '비 오는 해질녘은 비');
console.log(fail ? fail + '건 실패' : '모두 통과');
process.exit(fail ? 1 : 0);
