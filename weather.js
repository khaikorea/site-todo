// 날씨: 윗줄 = 동 이름·자외선 / 아랫줄 = 시간별 기온·풍속·강수량
//  - 시간별 값: 기상청 단기예보(공공데이터포털 키를 넣었을 때, 3일 안쪽) / 그 밖에는 Open-Meteo
//  - 자외선: Open-Meteo (기상청 자외선지수는 별도 API·지역코드가 필요해 사용하지 않음)
// Weather.get(key, force) → Promise<{ source, place, warn, days:{'YYYY-MM-DD':{uv, rise, set, hours:{시:{t,w,r,code?,sky?,pty?}}}} }>
//  - 배경 그림용: 하늘상태(기상청 SKY·PTY 또는 Open-Meteo 날씨 코드), 해 뜨고 지는 시각(Open-Meteo, 자정부터 분)
(function (root) {
  'use strict';
  var CACHE = 'voiceTodo.weather', LOC = 'voiceTodo.loc';
  var TTL = 30 * 60 * 1000;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()); }
  function dashed(s) { return s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8); }

  // 위경도 → 기상청 격자(nx, ny) (기상청 Lambert 투영 공식)
  function toGrid(lat, lon) {
    var RE = 6371.00877 / 5.0, DEG = Math.PI / 180;
    var s1 = 30 * DEG, s2 = 60 * DEG, olon = 126 * DEG, olat = 38 * DEG;
    var sn = Math.log(Math.cos(s1) / Math.cos(s2)) / Math.log(Math.tan(Math.PI * 0.25 + s2 * 0.5) / Math.tan(Math.PI * 0.25 + s1 * 0.5));
    var sf = Math.pow(Math.tan(Math.PI * 0.25 + s1 * 0.5), sn) * Math.cos(s1) / sn;
    var ro = RE * sf / Math.pow(Math.tan(Math.PI * 0.25 + olat * 0.5), sn);
    var ra = RE * sf / Math.pow(Math.tan(Math.PI * 0.25 + lat * DEG * 0.5), sn);
    var th = lon * DEG - olon;
    if (th > Math.PI) th -= 2 * Math.PI;
    if (th < -Math.PI) th += 2 * Math.PI;
    th *= sn;
    return { nx: Math.floor(ra * Math.sin(th) + 43 + 0.5), ny: Math.floor(ro - ra * Math.cos(th) + 136 + 0.5) };
  }

  function getLocation() {
    var cached = null;
    try { cached = JSON.parse(localStorage.getItem(LOC)); } catch (e) {}
    if (cached && Date.now() - cached.t < 60 * 60 * 1000) return Promise.resolve(cached);
    return new Promise(function (res, rej) {
      if (!navigator.geolocation) { cached ? res(cached) : rej(new Error('noGeo')); return; }
      navigator.geolocation.getCurrentPosition(function (p) {
        var v = { lat: p.coords.latitude, lon: p.coords.longitude, t: Date.now() };
        localStorage.setItem(LOC, JSON.stringify(v)); res(v);
      }, function (err) {
        if (cached) res(cached); else rej(new Error(err.code === 1 ? 'denied' : 'noGeo'));
      }, { timeout: 12000, maximumAge: 30 * 60 * 1000, enableHighAccuracy: false });
    });
  }

  // 기상청 1시간 강수량(PCP) 문자열 → mm
  function pcp(v) {
    v = String(v);
    if (/없음/.test(v)) return 0;
    if (/미만/.test(v)) return 0.5;
    var m = v.match(/[\d.]+/);
    return m ? parseFloat(m[0]) : 0;   // "30.0~50.0mm" → 30, "50.0mm 이상" → 50 (낮은 쪽)
  }

  function kmaFetch(op, key, params) {
    var k = key.indexOf('%') >= 0 ? key : encodeURIComponent(key); // 인코딩 키·디코딩 키 모두 허용
    var q = Object.keys(params).map(function (p) { return p + '=' + params[p]; }).join('&');
    var url = 'https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/' + op + '?serviceKey=' + k + '&dataType=JSON&pageNo=1&' + q;
    return fetch(url).then(function (r) { return r.text(); }).then(function (t) {
      var j;
      try { j = JSON.parse(t); } catch (e) { throw new Error(/SERVICE_KEY|등록되지/.test(t) ? 'badKey' : 'kmaError'); }
      if (j.OpenAPI_ServiceResponse) throw new Error('badKey');
      var h = j.response && j.response.header;
      if (!h || h.resultCode !== '00') throw new Error('kmaError');
      return j.response.body.items.item || [];
    });
  }

  // 기상청 단기예보 → { 'YYYY-MM-DD': { 시(0~23): {t, w, r} } }
  function fromKma(key, loc) {
    var g = toGrid(loc.lat, loc.lon), now = new Date();
    // 단기예보: 02·05·08·11·14·17·20·23시 발표, 10분 뒤부터 제공
    var b = new Date(now.getTime() - 15 * 60000), hrs = [23, 20, 17, 14, 11, 8, 5, 2], bh = null;
    for (var i = 0; i < hrs.length; i++) if (b.getHours() >= hrs[i]) { bh = hrs[i]; break; }
    if (bh === null) { b.setDate(b.getDate() - 1); bh = 23; }
    var fc = kmaFetch('getVilageFcst', key, { numOfRows: 3000, base_date: ymd(b), base_time: pad(bh) + '00', nx: g.nx, ny: g.ny });
    // 오늘 이른 시간대까지 채우려고 당일 02시 발표분도 받는다
    var early = (bh !== 2 && ymd(b) === ymd(now))
      ? kmaFetch('getVilageFcst', key, { numOfRows: 3000, base_date: ymd(now), base_time: '0200', nx: g.nx, ny: g.ny }).catch(function () { return []; })
      : Promise.resolve([]);
    return Promise.all([fc, early]).then(function (r) {
      var days = {};
      // 이른 발표분을 먼저 넣고 최신 발표분으로 덮어쓴다
      r[1].concat(r[0]).forEach(function (it) {
        var dk = dashed(it.fcstDate), h = parseInt(it.fcstTime.slice(0, 2), 10);
        var d = days[dk] || (days[dk] = {}), c = d[h] || (d[h] = {});
        if (it.category === 'TMP') c.t = parseFloat(it.fcstValue);
        else if (it.category === 'WSD') c.w = parseFloat(it.fcstValue);
        else if (it.category === 'PCP') c.r = pcp(it.fcstValue);
        else if (it.category === 'SKY') c.sky = parseInt(it.fcstValue, 10);
        else if (it.category === 'PTY') c.pty = parseInt(it.fcstValue, 10);
      });
      return days;
    });
  }

  // 'YYYY-MM-DDTHH:MM' → 자정부터 분
  function mins(t) { return typeof t === 'string' && t.length >= 16 ? parseInt(t.slice(11, 13), 10) * 60 + parseInt(t.slice(14, 16), 10) : null; }

  // Open-Meteo: 자외선(하루 최고)·해 뜨고 지는 시각 + 시간별 기온·풍속·강수량·날씨 코드
  function fromOpenMeteo(loc) {
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + loc.lat.toFixed(3) + '&longitude=' + loc.lon.toFixed(3) +
      '&daily=uv_index_max,sunrise,sunset&hourly=temperature_2m,wind_speed_10m,precipitation,weather_code' +
      '&wind_speed_unit=ms&timezone=Asia%2FSeoul&forecast_days=10';
    return fetch(url).then(function (r) { if (!r.ok) throw new Error('omError'); return r.json(); }).then(function (j) {
      var days = {};
      j.daily.time.forEach(function (t, i) {
        days[t] = { uv: j.daily.uv_index_max[i], rise: mins(j.daily.sunrise && j.daily.sunrise[i]), set: mins(j.daily.sunset && j.daily.sunset[i]), hours: {} };
      });
      j.hourly.time.forEach(function (t, i) {
        var dk = t.slice(0, 10), h = parseInt(t.slice(11, 13), 10);
        if (!days[dk] || j.hourly.temperature_2m[i] === null) return;
        days[dk].hours[h] = { t: j.hourly.temperature_2m[i], w: j.hourly.wind_speed_10m[i], r: j.hourly.precipitation[i] || 0,
          code: j.hourly.weather_code ? j.hourly.weather_code[i] : null };
      });
      return days;
    });
  }

  // 동 이름: BigDataCloud(무료·키 없음) → 안 되면 OpenStreetMap
  function placeName(loc) {
    var PK = 'voiceTodo.place', c = null, id = loc.lat.toFixed(3) + ',' + loc.lon.toFixed(3);
    var lat = loc.lat.toFixed(3), lon = loc.lon.toFixed(3); // 정밀 좌표 대신 약 100m 단위로만 보낸다
    try { c = JSON.parse(localStorage.getItem(PK)); } catch (e) {}
    if (c && c.id === id) return Promise.resolve(c.name);
    function keep(n) { if (n) localStorage.setItem(PK, JSON.stringify({ id: id, name: n })); return n || ''; }
    return fetch('https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + lat + '&longitude=' + lon + '&localityLanguage=ko')
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.locality || /[A-Za-z]/.test(j.locality)) throw new Error('none'); return keep(j.locality); })
      .catch(function () {
        return fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&accept-language=ko&lat=' + lat + '&lon=' + lon)
          .then(function (r) { return r.json(); })
          .then(function (j) { var a = j.address || {}; return keep(a.quarter || a.suburb || a.neighbourhood || a.village || a.town || a.borough || ''); })
          .catch(function () { return c ? c.name : ''; });
      });
  }

  function combine(key, loc) {
    var om = fromOpenMeteo(loc).catch(function () { return null; });
    var km = key ? fromKma(key, loc).catch(function (e) { return { failed: e.message }; }) : Promise.resolve(null);
    return Promise.all([om, km, placeName(loc)]).then(function (r) {
      var days = r[0] || {}, warn = null, source = 'Open-Meteo';
      if (r[1] && r[1].failed) warn = r[1].failed === 'badKey' ? 'badKey' : 'kmaError';
      else if (r[1]) {
        source = '기상청 단기예보';
        Object.keys(r[1]).forEach(function (dk) {
          var d = days[dk] || (days[dk] = { uv: null, hours: {} });
          Object.keys(r[1][dk]).forEach(function (h) {
            var k = r[1][dk][h];
            if (k.t === undefined) return;
            var o = d.hours[h] || {};
            d.hours[h] = { t: k.t, w: k.w !== undefined ? k.w : o.w, r: k.r !== undefined ? k.r : (o.r || 0), kma: true,
              code: o.code, sky: k.sky, pty: k.pty };
          });
        });
      }
      if (!r[0] && !(r[1] && !r[1].failed)) throw new Error('omError');
      return { source: source, uvSource: 'Open-Meteo', place: r[2], warn: warn, days: days };
    });
  }

  function get(key, force) {
    var c = null;
    try { c = JSON.parse(localStorage.getItem(CACHE)); } catch (e) {}
    var mode = (key ? 'kma' : 'om') + '3'; // 3: 하늘상태·일출몰 추가
    if (!force && c && c.mode === mode && Date.now() - c.t < TTL) return Promise.resolve(c.data);
    return getLocation().then(function (loc) {
      return combine(key, loc).then(function (data) {
        localStorage.setItem(CACHE, JSON.stringify({ t: Date.now(), mode: mode, data: data }));
        return data;
      });
    }).catch(function (e) {
      if (c && c.mode === mode) { c.data.stale = true; c.data.error = e.message; return c.data; } // 인터넷이 끊기면 지난 값
      throw e;
    });
  }

  function uvLevel(u) {
    if (u === undefined || u === null) return '';
    return u < 3 ? '낮음' : u < 6 ? '보통' : u < 8 ? '높음' : u < 11 ? '매우높음' : '위험';
  }

  root.Weather = { get: get, toGrid: toGrid, uvLevel: uvLevel, pcp: pcp };
})(this);
