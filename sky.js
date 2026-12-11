// 맨 위 날씨 배경 그림: 지금(또는 그날 정오) 날씨와 해 뜨고 지는 시각으로 장면을 고른다
//  Sky.pick(day, hour, minuteOfDay) → { kind, time, key } 또는 null
//  Sky.build(scene) → { cls, dark, dusk(밝은 하늘 위 진한 글자: 아침·해질녘), html }
(function (root) {
  'use strict';

  // 날씨 한 칸 → 'sun' | 'partly' | 'cloudy' | 'rain' | 'snow' | 'sleet' | null
  function kindOf(c) {
    if (!c) return null;
    // 기상청: 강수형태 PTY(0 없음 1 비 2 비/눈 3 눈 4 소나기), 하늘상태 SKY(1 맑음 3 구름많음 4 흐림)
    if (c.pty !== undefined && c.pty !== null) {
      if (c.pty === 1 || c.pty === 4) return 'rain';
      if (c.pty === 2) return 'sleet';
      if (c.pty === 3) return 'snow';
      if (c.sky === 1) return 'sun';
      if (c.sky === 3) return 'partly';
      if (c.sky === 4) return 'cloudy';
    }
    // Open-Meteo 날씨 코드(WMO)
    var w = c.code;
    if (typeof w === 'number') {
      if (w <= 1) return 'sun';
      if (w === 2) return 'partly';
      if (w === 3 || w === 45 || w === 48) return 'cloudy';
      if ((w >= 71 && w <= 77) || w === 85 || w === 86) return 'snow';
      if ((w >= 51 && w <= 67) || (w >= 80 && w <= 82) || w >= 95) return 'rain';
    }
    if (c.r > 0) return 'rain';
    return null;
  }

  // rise·set: 해 뜨는/지는 시각(자정부터 분). 없으면 7:30 / 17:30으로 어림
  function timeOf(m, rise, set) {
    if (typeof rise !== 'number') rise = 450;
    if (typeof set !== 'number') set = 1050;
    if (m < rise - 30 || m >= set + 30) return 'night';
    if (m < rise + 60) return 'dawn';   // 아침: 해 뜨는 장면
    if (m >= set - 60) return 'dusk';   // 저녁: 해 지는 장면
    return 'day';
  }

  function pick(day, hour, minute) {
    if (!day || !day.hours) return null;
    var c = day.hours[hour];
    for (var k = 1; !c && k <= 2; k++) c = day.hours[hour - k] || day.hours[hour + k]; // 빈 시간이면 가까운 시간
    var kind = kindOf(c);
    if (!kind) return null;
    var time = timeOf(minute, day.rise, day.set);
    return { kind: kind, time: time, key: kind + '-' + time };
  }

  // ── 그림 ──
  function rnd(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
  function cloud(y, w, fill, dur, delay, op) {
    return '<svg class="sk-cl" style="top:' + y + 'px;width:' + w + 'px;height:' + Math.round(w * .55) + 'px;opacity:' + (op || 1) +
      ';animation-duration:' + dur + 's;animation-delay:-' + delay + 's"><use href="#i-cloud" fill="' + fill + '"/></svg>';
  }
  function sun(small) {
    var rays = '';
    if (!small) for (var i = 0; i < 12; i++) rays += '<rect x="30.5" y="1" width="3" height="9" rx="1.5" fill="#ffc94a" transform="rotate(' + (i * 30) + ' 32 32)"/>';
    return '<svg class="sk-sun' + (small ? ' sk-half' : '') + '" viewBox="0 0 64 64"><g class="sk-rays">' + rays + '</g>' +
      '<g class="sk-core"><circle cx="32" cy="32" r="' + (small ? 16 : 17) + '" fill="#ffd84d"/>' +
      (small ? '' : '<circle cx="32" cy="32" r="17" fill="none" stroke="#ffbf2f" stroke-width="2"/>') + '</g></svg>';
  }
  function moon() {
    return '<svg class="sk-moon" viewBox="0 0 46 46"><defs><mask id="skyMoonMask"><rect width="46" height="46" fill="#fff"/><circle cx="31" cy="17" r="15" fill="#000"/></mask></defs>' +
      '<circle cx="23" cy="23" r="17" fill="#fff1bf" mask="url(#skyMoonMask)"/><circle cx="13" cy="26" r="2" fill="#f2dea0" mask="url(#skyMoonMask)"/>' +
      '<circle cx="18" cy="34" r="1.3" fill="#f2dea0"/></svg>';
  }
  function setSun() {
    return '<svg class="sk-setsun" viewBox="0 0 70 70"><circle cx="35" cy="35" r="26" fill="#ff9a62" opacity=".35"/><circle cx="35" cy="35" r="19" fill="#ff8a4c"/></svg>';
  }
  // 해 뜨는 장면: 지평선에서 천천히 올라오는 해
  function riseSun() {
    var rays = '';
    for (var i = -3; i <= 3; i++) rays += '<rect x="34" y="0" width="2.4" height="8" rx="1.2" fill="#ffc46b" transform="rotate(' + (i * 22) + ' 35 35)"/>';
    return '<svg class="sk-risesun" viewBox="0 0 70 70"><g class="sk-rays2">' + rays + '</g><circle cx="35" cy="35" r="24" fill="#ffd27a" opacity=".35"/>' +
      '<circle cx="35" cy="35" r="17" fill="#ffc24d"/></svg>';
  }
  function stars(r, n) {
    var s = '';
    for (var i = 0; i < n; i++) {
      // 글자가 있는 아래쪽 띠에는 작은 별만
      var y = r() * 62 + 3, band = y > 28, big = !band && r() < .25, z = big ? 2.4 : (band ? 1.2 : (r() < .5 ? 1.4 : 2));
      s += '<i class="sk-star' + (big ? ' sk-big' : '') + '" style="left:' + (r() * 96 + 2).toFixed(1) + '%;top:' + y.toFixed(1) + '%;width:' + z + 'px;height:' + z +
        'px;animation-duration:' + (2 + r() * 3).toFixed(1) + 's;animation-delay:-' + (r() * 4).toFixed(1) + 's"></i>';
    }
    return s;
  }
  function rain(r, n, night) {
    var s = '';
    for (var i = 0; i < n; i++) s += '<i class="sk-drop' + (night ? ' sk-n' : '') + '" style="left:' + (r() * 110).toFixed(1) + '%;animation-duration:' +
      (.55 + r() * .35).toFixed(2) + 's;animation-delay:-' + r().toFixed(2) + 's"></i>';
    return s;
  }
  function snow(r, n) {
    var s = '';
    for (var i = 0; i < n; i++) {
      var z = 3 + r() * 3.5;
      s += '<i class="sk-flake" style="left:' + (r() * 100).toFixed(1) + '%;width:' + z.toFixed(1) + 'px;height:' + z.toFixed(1) + 'px;opacity:' +
        (.6 + r() * .4).toFixed(2) + ';animation-duration:' + (5 + r() * 5).toFixed(1) + 's;animation-delay:-' + (r() * 10).toFixed(1) + 's"></i>';
    }
    return s;
  }
  function bird(y, d, delay) {
    return '<svg class="sk-bird" style="top:' + y + 'px;animation-duration:' + d + 's;animation-delay:-' + delay + 's" viewBox="0 0 14 6">' +
      '<path d="M1 4q3-4 6 0q3-4 6 0" fill="none" stroke="#5b4a63" stroke-width="1.3" stroke-linecap="round"/></svg>';
  }

  // 해·달은 앱 폭(720px) 안쪽 오른쪽에 둔다
  function inner(s) { return '<div class="skyIn">' + s + '</div>'; }

  function build(sc) {
    var r = rnd(sc.key.length * 977 + sc.key.charCodeAt(0) * 31 + 7), k = sc.kind;
    if (sc.time === 'night') {
      var dk = '#2c3658', dk2 = '#343f66', h = '';
      if (k === 'sun') h = stars(r, 40) + inner(moon()) + '<i class="sk-shoot"></i>';
      else if (k === 'partly') h = stars(r, 26) + inner(moon()) + cloud(-6, 96, dk2, 80, 20, .9) + cloud(26, 70, dk, 95, 60, .85);
      else {
        h = stars(r, k === 'cloudy' ? 8 : 6) + cloud(-10, 120, dk, 80, 12) + cloud(6, 100, dk2, 65, 45) + cloud(-2, 90, dk, 95, 75);
        if (k === 'rain' || k === 'sleet') h += rain(r, k === 'sleet' ? 22 : 36, true);
        if (k === 'snow' || k === 'sleet') h += snow(r, k === 'sleet' ? 22 : 40);
      }
      return { cls: 's-night', dark: true, dusk: false, html: h };
    }
    if (sc.time === 'dawn' && (k === 'sun' || k === 'partly')) {
      // 새벽하늘에 남은 별 몇 개 + 올라오는 해 + 옅은 아침 구름
      return { cls: 's-dawn', dark: false, dusk: true, html: '<div class="sk-fade">' + stars(r, 7) + '</div>' + inner(riseSun()) +
        cloud(34, 80, '#fde9e4', 95, 30, .85) + (k === 'partly' ? cloud(4, 96, '#f8e2e6', 75, 55, .9) : '') + cloud(58, 60, '#fff4e6', 80, 10, .8) };
    }
    if (sc.time === 'dusk' && (k === 'sun' || k === 'partly')) {
      return { cls: 's-dusk', dark: false, dusk: true, html: inner(setSun()) + cloud(22, 70, '#f9c1a6', 85, 15, .9) +
        (k === 'partly' ? cloud(0, 92, '#f6b79c', 70, 40, .9) : '') + cloud(50, 54, '#fbd0b6', 70, 50, .85) + bird(4, 18, 3) + bird(10, 18, 4.2) };
    }
    switch (k) {
      case 'sun': return { cls: 's-sun', html: inner(sun()) + cloud(40, 62, '#fff', 70, 20, .95) };
      case 'partly': return { cls: 's-partly', html: inner(sun(true)) + cloud(6, 92, '#fff', 60, 34) + cloud(30, 74, '#f4f8fb', 48, 5) +
        cloud(54, 56, '#fff', 80, 52, .9) + cloud(2, 50, '#eef3f8', 95, 80, .85) };
      case 'cloudy': return { cls: 's-cloudy', html: cloud(-6, 120, '#b9c0c9', 90, 10) + cloud(18, 100, '#cdd3da', 70, 40) + cloud(2, 90, '#c3c9d1', 110, 75) +
        cloud(44, 76, '#d6dbe0', 60, 22, .9) + cloud(30, 110, '#e1e4e8', 100, 60, .85) };
      case 'rain': return { cls: 's-rain', html: cloud(-10, 120, '#a2adba', 80, 12) + cloud(-4, 100, '#b0b9c4', 65, 45) + cloud(10, 90, '#a8b2be', 95, 70) + rain(r, 40) };
      case 'snow': return { cls: 's-snow', html: cloud(-8, 110, '#e9eef4', 90, 30, .9) + cloud(4, 80, '#f2f5f9', 70, 5, .9) + snow(r, 50) };
      case 'sleet': return { cls: 's-rain', html: cloud(-10, 120, '#a2adba', 80, 12) + cloud(-4, 100, '#b0b9c4', 65, 45) + rain(r, 22) + snow(r, 24) };
    }
    return null;
  }

  var Sky = { kindOf: kindOf, timeOf: timeOf, pick: pick, build: build };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sky; else root.Sky = Sky;
})(this);
