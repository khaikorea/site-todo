// 날씨: 온도 · 자외선 · 강수량만
//  - 온도·강수량: 기상청 단기예보(공공데이터포털 키를 넣었을 때) / 키가 없으면 Open-Meteo
//  - 자외선: Open-Meteo (기상청 자외선지수는 별도 API·지역코드가 필요해 사용하지 않음)
// Weather.get(key, force) → Promise<{ source, uvSource, current:{temp}|null, days:{'YYYY-MM-DD':{min,max,rain,uv}} }>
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

  function fromKma(key, loc) {
    var g = toGrid(loc.lat, loc.lon), now = new Date();
    // 단기예보: 02·05·08·11·14·17·20·23시 발표, 10분 뒤부터 제공
    var b = new Date(now.getTime() - 15 * 60000), hrs = [23, 20, 17, 14, 11, 8, 5, 2], bh = null;
    for (var i = 0; i < hrs.length; i++) if (b.getHours() >= hrs[i]) { bh = hrs[i]; break; }
    if (bh === null) { b.setDate(b.getDate() - 1); bh = 23; }
    var fc = kmaFetch('getVilageFcst', key, { numOfRows: 3000, base_date: ymd(b), base_time: pad(bh) + '00', nx: g.nx, ny: g.ny });
    // 초단기실황(현재 기온): 매시 정각 관측, 40분 뒤 제공
    // 오늘 최저·최고·강수량을 하루치로 맞추려고 당일 02시 발표분도 받는다 (02시 이후 발표를 쓸 때)
    var early = (bh !== 2 && ymd(b) === ymd(now))
      ? kmaFetch('getVilageFcst', key, { numOfRows: 3000, base_date: ymd(now), base_time: '0200', nx: g.nx, ny: g.ny }).catch(function () { return []; })
      : Promise.resolve([]);
    var o = new Date(now.getTime() - 45 * 60000);
    var nc = kmaFetch('getUltraSrtNcst', key, { numOfRows: 20, base_date: ymd(o), base_time: pad(o.getHours()) + '00', nx: g.nx, ny: g.ny })
      .catch(function () { return []; });
    return Promise.all([fc, nc, early]).then(function (r) {
      var acc = {}, todayK = dashed(ymd(now)), hasEarly = r[2].length > 0;
      var rows = r[0].filter(function (it) { return !(hasEarly && dashed(it.fcstDate) === todayK); })
        .concat(r[2].filter(function (it) { return dashed(it.fcstDate) === todayK; }));
      rows.forEach(function (it) {
        var dk = dashed(it.fcstDate), d = acc[dk] || (acc[dk] = { tmp: [], tmn: null, tmx: null, rain: 0 });
        if (it.category === 'TMP') d.tmp.push(parseFloat(it.fcstValue));
        else if (it.category === 'TMN') d.tmn = parseFloat(it.fcstValue);
        else if (it.category === 'TMX') d.tmx = parseFloat(it.fcstValue);
        else if (it.category === 'PCP') d.rain += pcp(it.fcstValue);
      });
      var days = {};
      Object.keys(acc).forEach(function (k) {
        var d = acc[k];
        if (!d.tmp.length && d.tmn === null) return;
        days[k] = { min: d.tmn !== null ? d.tmn : Math.min.apply(null, d.tmp), max: d.tmx !== null ? d.tmx : Math.max.apply(null, d.tmp),
          rain: Math.round(d.rain * 10) / 10, partial: k === todayK && !hasEarly && bh !== 2 && !(bh === 23 && ymd(b) !== ymd(now)) };
      });
      var cur = null;
      r[1].forEach(function (it) { if (it.category === 'T1H') cur = { temp: parseFloat(it.obsrValue) }; });
      return { source: '기상청 단기예보', current: cur, days: days };
    });
  }

  function fromOpenMeteo(loc, withTempRain) {
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + loc.lat.toFixed(3) + '&longitude=' + loc.lon.toFixed(3) +
      '&daily=uv_index_max' + (withTempRain ? ',temperature_2m_max,temperature_2m_min,precipitation_sum&current=temperature_2m' : '') +
      '&timezone=Asia%2FSeoul&forecast_days=10';
    return fetch(url).then(function (r) { if (!r.ok) throw new Error('omError'); return r.json(); }).then(function (j) {
      var days = {}, d = j.daily;
      d.time.forEach(function (t, i) {
        var o = { uv: d.uv_index_max[i] };
        if (withTempRain) {
          if (d.temperature_2m_max[i] === null) return;
          o.min = d.temperature_2m_min[i]; o.max = d.temperature_2m_max[i]; o.rain = d.precipitation_sum[i] || 0;
        }
        days[t] = o;
      });
      var cur = withTempRain && j.current && j.current.temperature_2m !== null ? { temp: j.current.temperature_2m } : null;
      return { source: 'Open-Meteo', current: cur, days: days };
    });
  }

  function combine(key, loc) {
    var uv = fromOpenMeteo(loc, !key).catch(function () { return null; });
    if (!key) return uv.then(function (om) { if (!om) throw new Error('omError'); om.uvSource = 'Open-Meteo'; return om; });
    return Promise.all([fromKma(key, loc).catch(function (e) { return { failed: e.message }; }), uv]).then(function (r) {
      var k = r[0];
      if (k.failed) {
        return fromOpenMeteo(loc, true).then(function (om) { om.uvSource = 'Open-Meteo'; om.warn = k.failed === 'badKey' ? 'badKey' : 'kmaError'; return om; });
      }
      if (r[1]) Object.keys(k.days).forEach(function (d) { if (r[1].days[d]) k.days[d].uv = r[1].days[d].uv; });
      k.uvSource = r[1] ? 'Open-Meteo' : null;
      return k;
    });
  }

  function get(key, force) {
    var c = null;
    try { c = JSON.parse(localStorage.getItem(CACHE)); } catch (e) {}
    var mode = key ? 'kma' : 'om';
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
