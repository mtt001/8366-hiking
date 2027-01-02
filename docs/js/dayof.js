/* Lightweight outing-day and weather panels for the 8366 plans. */
(function () {
  'use strict';

  var CWA_URL = 'https://www.cwa.gov.tw/V8/C/W/County/County.html?CID=65';
  var DAY_MS = 86400000;
  var leafletPromise;

  function loadLeaflet() {
    if (leafletPromise) return leafletPromise;
    if (window.L) return Promise.resolve(window.L);
    leafletPromise = new Promise(function (resolve, reject) {
      var css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';
      // Labels are measured when they are added, so the map must wait for its styles.
      var styled = new Promise(function (done) { css.onload = css.onerror = done; window.setTimeout(done, 5000); });
      document.head.appendChild(css);
      var script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
      script.onload = function () { if (window.L) styled.then(function () { resolve(window.L); }); else { leafletPromise = null; reject(new Error('Leaflet unavailable')); } };
      script.onerror = function () { leafletPromise = null; reject(new Error('Leaflet failed to load')); };
      document.head.appendChild(script);
    });
    return leafletPromise;
  }

  function dateInTaipei(date) {
    var parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(date);
    var values = {};
    parts.forEach(function (p) { values[p.type] = p.value; });
    return values.year + '-' + values.month + '-' + values.day;
  }

  function minutes(value) {
    var p = String(value || '').split(':');
    return Number(p[0]) * 60 + Number(p[1] || 0);
  }

  function stepAt(steps, now) {
    for (var i = 0; i < steps.length; i += 1) {
      if (now >= minutes(steps[i].start) && now < minutes(steps[i].end)) return i;
    }
    return -1;
  }

  // Some plans describe a step without naming its destination; then say what comes next instead.
  function upNext(step) { return step ? '\n接著 ' + step.start + '：' + step.label : ''; }

  function dayState(route, now, meet) {
    var idx = stepAt(route.steps, now);
    if (idx >= 0) {
      var following = route.steps[idx + 1];
      return {kind: 'active', index: idx, step: route.steps[idx], next: following || null,
        text: '現在大約在：' + route.steps[idx].label + '（' + route.steps[idx].start + '–' + route.steps[idx].end + '）' +
          (route.steps[idx].to ? '\n下一站：' + route.steps[idx].to + '，預計 ' + route.steps[idx].end : upNext(following))};
    }
    for (var i = 0; i < route.steps.length; i += 1) {
      if (minutes(route.steps[i].start) > now) {
        if (now < minutes(route.steps[0].start)) {
          var meetTime = meet && meet.time || route.steps[0].start;
          var meeting = meetTime + ' ' + (meet && meet.place || '集合');
          var toMeet = minutes(meetTime) > now;
          var remain = (toMeet ? minutes(meetTime) : minutes(route.steps[0].start)) - now;
          var left = '還有 ' + (remain >= 60 ? Math.floor(remain / 60) + ' 小時' + (remain % 60 ? ' ' : '') : '') + (remain % 60 || remain < 60 ? (remain % 60) + ' 分鐘' : '');
          return {kind: 'before', index: -1, step: null, next: route.steps[0],
            text: meetTime === route.steps[0].start ? meeting + '集合，' + left :
              (toMeet ? meeting + '，' + left + '\n' + route.steps[0].start + ' 開始走' : route.steps[0].start + ' 開始走，' + left)};
        }
        if (route.steps[i].mode === 'bus' && route.steps[i].wait_at) {
          return {kind: 'between', index: -1, step: null, next: route.steps[i],
            text: '在' + route.steps[i].wait_at + '候車，' + route.steps[i].start + ' 發車'};
        }
        return {kind: 'between', index: -1, step: null, next: route.steps[i],
          text: '目前是行程空檔。' + (route.steps[i].to ? '下一站：' + route.steps[i].to + '，預計 ' + route.steps[i].start : upNext(route.steps[i]))};
      }
    }
    return {kind: 'finished', index: -1, step: null, next: null, text: '今天行程已結束，平安到家！'};
  }

  function distanceKm(a, b) {
    var rad = Math.PI / 180;
    var dLat = (b.lat - a.lat) * rad;
    var dLon = (b.lon - a.lon) * rad;
    var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  }

  function formatDistance(km) {
    return km < 1 ? Math.round(km * 1000) + ' 公尺' : km.toFixed(1) + ' 公里';
  }

  function weatherSummary(data) {
    var h = data.hourly;
    if (!h || !Array.isArray(h.time)) throw new Error('weather data missing');
    var indices = [];
    h.time.forEach(function (time, i) {
      var hour = Number(time.slice(11, 13));
      if (hour >= 9 && hour <= 14) indices.push(i);
    });
    if (!indices.length) throw new Error('weather hours missing');
    function vals(name) { return indices.map(function (i) { return h[name] && h[name][i]; }).filter(function (v) { return v !== null && v !== undefined && Number.isFinite(Number(v)); }).map(Number); }
    var temps = vals('temperature_2m');
    var rainProb = vals('precipitation_probability');
    var rain = vals('precipitation');
    var gust = vals('wind_gusts_10m');
    if (!temps.length || !rainProb.length || !rain.length || !gust.length) throw new Error('weather values missing');
    var maxProb = Math.max.apply(null, rainProb);
    var maxGust = Math.max.apply(null, gust);
    var line = maxGust >= 40 ? '陣風強，空曠處注意' :
      (maxProb >= 50 ? '可能下雨，請帶雨具' :
        (maxProb >= 30 ? '有短暫降雨機會，建議帶雨具' : '降雨機率 ' + maxProb + '%，大致不會下雨'));
    return {
      low: Math.round(Math.min.apply(null, temps)), high: Math.round(Math.max.apply(null, temps)),
      probability: Math.round(maxProb), rain: rain.reduce(function (a, b) { return a + b; }, 0),
      gust: Math.round(maxGust), line: line
    };
  }

  function init() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
    if (window.caches) {
      window.addEventListener('load', function () {
        window.setTimeout(function () {
          // Keep a copy of the page and its files for use with no signal.
          var urls = [location.pathname];
          performance.getEntriesByType('resource').forEach(function (e) {
            var u = new URL(e.name);
            if ((u.origin === location.origin && !/\/photos\//.test(u.pathname)) || u.hostname === 'cdnjs.cloudflare.com') urls.push(u.href);
          });
          caches.open('shell-v1').then(function (c) {
            urls.slice(0, 120).forEach(function (u) {
              c.match(u).then(function (hit) { if (!hit) return fetch(u).then(function (res) { if (res.status === 200) return c.put(u, res); }); }).catch(function () {});
            });
          });
          // Drop map tiles of outings more than a week old.
          caches.keys().then(function (keys) {
            keys.forEach(function (k) {
              var m = /^tiles-(\d{4}-\d{2}-\d{2})$/.exec(k);
              if (m && Date.now() - Date.parse(m[1] + 'T00:00:00Z') > 8 * 86400000) caches.delete(k);
            });
          });
        }, 3000);
      });
    }
    if (typeof document === 'undefined') return;
    var params = new URLSearchParams(location.search);
    var todayOverride = params.get('today');
    var today = /^\d{4}-\d{2}-\d{2}$/.test(todayOverride || '') ? todayOverride : dateInTaipei(new Date());
    var nowOverride = params.get('now');
    var style = document.createElement('style');
    style.textContent = '#club8366 .team-jump{display:block;width:100%;min-height:44px;margin:8px 0 0;padding:4px 8px;border:1px solid #c4280f;border-radius:7px;background:#c4280f;color:#fff;font-size:17px;font-weight:750}#club8366 .team-jump[hidden]{display:none}html.text-large #club8366 .team-jump{font-size:20px}.leaflet-container .leaflet-control a,.leaflet-container .leaflet-popup a{color:#1d4937!important}.dayof{margin:10px 0;padding:8px 10px;border:1px solid var(--line,#c6cbbb);border-left:5px solid #51775d;border-radius:8px;background:var(--paper,#faf8ef);color:var(--ink,#203d33);font:16px/1.55 system-ui,sans-serif}.dayof[hidden]{display:none!important}.dayof .dayof-title{font-size:17px;font-weight:750;margin:6px 0 2px}.dayof p{margin:3px 0;white-space:pre-line}.dayof .dayof-wx{line-height:1.4}.dayof .dayof-wx-line{font-weight:700}.dayof .dayof-fine,.dayof .dayof-privacy{font-size:13px!important;opacity:.85;margin:2px 0}.dayof small{color:#c9d6c8!important;opacity:1;font-size:15px}.dayof .dayof-live-text{white-space:pre-line}.dayof button{font:inherit;min-height:40px;padding:4px 12px;border-radius:7px;border:1px solid currentColor;background:var(--paper,#faf8ef);color:inherit;font-weight:700}.dayof a{color:inherit;text-decoration:underline}.dayof .dayof-result{padding:8px 0}.dayof .dayof-map{width:100%;height:210px;margin:6px 0 2px;border-radius:10px;overflow:hidden;background:#e6eadf}.dayof .dayof-map.is-tall:not(.is-full){height:330px}.dayof-map[hidden]{display:none}.dayof .dayof-privacy{font-size:14px}.dayof-locate a{width:44px;height:44px;line-height:44px;display:flex;align-items:center;justify-content:center;background:#fff}.dayof .dayof-maprow{display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px;margin:4px 0}.dayof .dayof-maprow button{padding:4px 9px!important;font-size:15px!important;min-height:40px!important}.dayof .dayof-result{font-size:15px;padding:2px 0!important}.dayof .dayof-live-text{line-height:1.4}.dayof .dayof-elev{font-size:18px;font-weight:750;font-variant-numeric:tabular-nums}.dayof .dayof-elev[hidden]{display:none}.dayof-map.is-full{background:#e6eadf;position:fixed!important;left:0;top:0;right:0;bottom:0;width:100vw;height:100vh;height:100dvh;margin:0;border-radius:0;z-index:9999}.dayof-toast{display:none}.is-full .dayof-toast:not([hidden]){display:block;position:absolute;left:12px;right:12px;bottom:calc(34px + env(safe-area-inset-bottom));z-index:1100;padding:9px 12px;border-radius:9px;background:rgba(20,47,39,.94);color:#fff;font:700 16px/1.4 system-ui,sans-serif;pointer-events:none}.dayof-full a{width:auto!important;min-width:44px;height:44px!important;line-height:44px!important;padding:0 10px;font-size:16px;font-weight:700;background:#fff;color:#1d4937;white-space:nowrap}.dayof .dayof-profile{margin:4px 0 2px;padding:4px 7px;border-radius:8px;background:#142f27;color:#f4f3e8}.dayof .dayof-profile[hidden],.dayof-profile-status:empty{display:none}.dayof .dayof-profile-summary,.dayof .dayof-profile-status{font-size:13px;line-height:1.25;margin:2px 0}.dayof .dayof-profile svg{display:block;width:100%;height:auto;max-height:110px}.dayof .dayof-profile svg text{font:13px system-ui,sans-serif;fill:#f4f3e8}.dayof .dayof-profile .grid{stroke:#668075;stroke-width:1}.dayof .dayof-profile .area{fill:#337458;opacity:.55}.dayof .dayof-profile .line{fill:none;stroke:#9ce0b5;stroke-width:3}.dayof .dayof-profile .you{fill:#ffca58;stroke:#fff;stroke-width:2}.dayof .leaflet-container{font:14px/1.5 system-ui,sans-serif}.dayof table tr.is-now{outline:3px solid #b38351;outline-offset:-3px;background:rgba(179,131,81,.18)}.dayof-poi span{display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:50%;background:#e8590c;border:2px solid #fff;font-size:14px;line-height:1;box-shadow:0 1px 3px rgba(0,0,0,.4)}.dayof-poi-label{display:none;padding:1px 5px!important;font:700 12px/1.3 system-ui,sans-serif!important;color:#7a2e00!important;background:rgba(255,255,255,.92)!important;border:1px solid #e8590c!important;border-radius:4px!important;box-shadow:none!important}.dayof-poi-label::before{display:none!important}.poi-labels .dayof-poi-label{display:block}.dayof .dayof-offline{font-weight:700}.dayof .dayof-offline[data-tap="1"]{text-decoration:underline;cursor:pointer}.dayof .dayof-team{margin:6px 0}.dayof .dayof-team[hidden],.dayof .dayof-share-row[hidden]{display:none}.dayof .dayof-share-row{display:flex;align-items:center;gap:10px;margin:6px 0}.dayof .dayof-share-row p{flex:1;min-width:0;margin:0;font-size:14px;line-height:1.35}#club8366 .dayof .dayof-share{flex:none;width:50%;max-width:200px;min-height:44px;margin:0;background:#c4280f;color:#fff;border-color:#c4280f}#club8366 .dayof .dayof-team button{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;margin:0;padding:4px 0;border:0;border-bottom:1px solid rgba(127,127,127,.35);border-radius:0;background:transparent;color:inherit;font-size:15px;line-height:1.35;text-align:left}.dayof .dayof-team .is-old span{opacity:.75}.dayof .dayof-team b,.dayof-mt span{display:flex;align-items:center;justify-content:center;box-sizing:border-box;flex:none;border-radius:50%;color:#fff;font:800 14px/1 system-ui,sans-serif}.dayof .dayof-team b{width:32px;height:32px}.dayof-mt span{width:38px;height:38px;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.5)}.dayof-mt.is-me span{outline:3px solid #ffca58}#club8366 .dayof .dayof-share.is-on{background:transparent;color:inherit;border-color:#ffca58}html.text-large .dayof .dayof-live-text{font-size:20px;font-weight:700}html.text-large .dayof .dayof-result{font-size:18px}html.text-large .dayof .dayof-maprow button{font-size:18px!important}html.text-large .dayof .dayof-profile-summary,html.text-large .dayof .dayof-profile-status{font-size:15px}';
    document.head.appendChild(style);

    Array.prototype.forEach.call(document.querySelectorAll('section.plan[data-date]'), function (section) {
      var date = section.getAttribute('data-date');
      var mount = document.getElementById('dayof-' + date);
      if (!mount) return;
      var table = document.getElementById('timeline-' + date);
      if (!table) return;
      mount.hidden = true;
      if (date < today) return;
      var deltaDays = (Date.parse(date + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / DAY_MS;
      if (deltaDays > 7) return;
      var jsonPath = section.getAttribute('data-json') || 'plans/' + date + '.json';
      fetch(jsonPath).then(function (r) { if (!r.ok) throw new Error('plan fetch failed'); return r.json(); }).then(function (plan) {
        var weatherBox = document.createElement('div');
        weatherBox.className = 'dayof-weather';
        var weatherRequest = function () {
          var cached;
          try { cached = sessionStorage.getItem('dayof-weather-' + date + '@' + plan.weather.lat); } catch (_) {}
          try {
            var saved = cached && JSON.parse(cached);
            // A forecast older than 30 minutes is fetched again, so a page left open never shows an old one.
            if (saved && saved.data && Date.now() - saved.fetchedAt < 1800000) return Promise.resolve(saved);
          } catch (_) {}
          var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + encodeURIComponent(plan.weather.lat) +
            '&longitude=' + encodeURIComponent(plan.weather.lon) +
            '&hourly=temperature_2m,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m&timezone=Asia%2FTaipei&start_date=' + date + '&end_date=' + date;
          return fetch(url).then(function (r) { if (!r.ok) throw new Error('weather fetch failed'); return r.json(); }).then(function (data) {
            var result = {data:data, fetchedAt:Date.now()};
            try { sessionStorage.setItem('dayof-weather-' + date + '@' + plan.weather.lat, JSON.stringify(result)); } catch (_) {}
            return result;
          });
        };
        var cwa = '<a href="' + CWA_URL + '" target="_blank" rel="noopener">中央氣象署縣市預報 ↗</a>';
        var weatherShown = false, weatherBusy = false;
        var showWeather = function () {
          if (weatherBusy) return;
          weatherBusy = true;
          weatherRequest().then(function (weather) {
          var summary = weatherSummary(weather.data);
          var md = Number(date.slice(5, 7)) + '/' + Number(date.slice(8, 10));
          var fetched = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(weather.fetchedAt));
          var fetchedDay = dateInTaipei(new Date(weather.fetchedAt));
          fetched = Number(fetchedDay.slice(5, 7)) + '/' + Number(fetchedDay.slice(8, 10)) + ' ' + fetched;
          weatherBox.innerHTML = '<p class="dayof-wx"><b>' + md + ' 天氣</b> ' + (summary.low === summary.high ? summary.high : summary.low + '–' + summary.high) + '°C · 雨 ' + summary.probability + '%' + (summary.rain >= 1 ? ' ' + summary.rain.toFixed(1) + 'mm' : '') + ' · 陣風 ' + summary.gust + 'km/h<br><span class="dayof-wx-line">' + summary.line + '</span></p><p class="dayof-fine">9–14 時預報 · Open-Meteo ' + fetched + ' 更新 · <a href="' + CWA_URL + '" target="_blank" rel="noopener">氣象署預報 ↗</a></p>';
          weatherShown = true;
          }).catch(function () {
            // Keep the last good forecast (with its time) when a refresh fails.
            if (!weatherShown) weatherBox.innerHTML = '<p>天氣資料不足 · ' + cwa + '</p>';
          }).then(function () { weatherBusy = false; });
        };
        showWeather();
        window.setInterval(function () { if (!document.hidden) showWeather(); }, 300000);
        document.addEventListener('visibilitychange', function () { if (!document.hidden) showWeather(); });

        // A plan without a mapped route (only meeting point and lunch) shows the weather alone.
        if (!(plan.routes || []).length) {
          mount.innerHTML = '';
          mount.appendChild(weatherBox);
          mount.hidden = false;
          return;
        }
        var isOutingDate = date === today;
        function inDayWindow() { var t = currentMinutes(); return isOutingDate && t >= 420 && t <= 1080; }
        var dayPanel = document.createElement('div');
        dayPanel.className = 'dayof-live';
        var liveHeading = document.createElement('p');
        liveHeading.className = 'dayof-title';
        liveHeading.textContent = '健行中';
        var liveText = document.createElement('div');
        liveText.className = 'dayof-live-text';
        var gpsButton = document.createElement('button');
        gpsButton.type = 'button';
        gpsButton.textContent = '📍我在哪';
        var gpsResult = document.createElement('div');
        gpsResult.className = 'dayof-result';
        gpsResult.setAttribute('aria-live', 'polite');
        var mapToggle = document.createElement('button');
        mapToggle.type = 'button';
        mapToggle.textContent = '看路線地圖';
        mapToggle.setAttribute('aria-label', '地圖回到目前路線');
        var mapRow = document.createElement('div');
        mapRow.className = 'dayof-maprow';
        var elevBox = document.createElement('span');
        elevBox.className = 'dayof-elev';
        elevBox.setAttribute('aria-live', 'polite');
        elevBox.hidden = true;
        mapRow.appendChild(mapToggle);
        mapRow.appendChild(elevBox);

        var mapBox = document.createElement('div');
        mapBox.className = 'dayof-map';
        var mapCaption = document.createElement('p');
        mapCaption.className = 'dayof-privacy';
        mapCaption.textContent = '路線為示意 · 按「分享」才會讓大家看到你的位置 · ';
        if (plan.mapReference) {
          mapCaption.textContent = plan.mapReference.note + '按「分享」才會讓大家看到你的位置 · ';
          [['official', '桃園官方導覽'], ['track', '實走軌跡']].forEach(function (source) {
            if (!plan.mapReference[source[0]]) return;
            var link = document.createElement('a');
            link.href = plan.mapReference[source[0]];
            link.textContent = source[1];
            link.target = '_blank';
            link.rel = 'noopener';
            mapCaption.append(link, ' · ');
          });
        }
        var offlineBox = document.createElement('span');
        offlineBox.className = 'dayof-offline';
        offlineBox.textContent = '點此下載離線地圖';
        offlineBox.setAttribute('role', 'button');
        offlineBox.tabIndex = 0;
        offlineBox.dataset.tap = '1';
        mapCaption.appendChild(offlineBox);
        function offlineNote(text, tappable) { offlineBox.textContent = text; offlineBox.dataset.tap = tappable ? '1' : ''; }
        offlineBox.addEventListener('click', function () { if (offlineBox.dataset.tap && map && map.fetchCorridor) map.fetchCorridor(); });
        var profileBox = document.createElement('div');
        profileBox.className = 'dayof-profile';
        var profileSummary = document.createElement('p');
        profileSummary.className = 'dayof-profile-summary';
        var profileStatus = document.createElement('p');
        profileStatus.className = 'dayof-profile-status';
        profileStatus.setAttribute('aria-live', 'polite');
        profileBox.hidden = !(plan.elevation && plan.paths);
        if (!profileBox.hidden) profileBox.appendChild(profileSummary);
        var mapError = document.createElement('p');
        mapError.className = 'dayof-result';
        mapError.hidden = true;
        if (isOutingDate) {
          dayPanel.appendChild(liveText);
          mapRow.insertBefore(gpsButton, mapToggle);
        }
        dayPanel.appendChild(mapRow);
        dayPanel.appendChild(gpsResult);
        dayPanel.appendChild(mapBox);
        if (!profileBox.hidden) { profileBox.appendChild(profileStatus); dayPanel.appendChild(profileBox); }
        dayPanel.appendChild(mapCaption);
        if (plan.mapReference) {
          var legend = document.createElement('ol');
          legend.setAttribute('aria-label', '導覽地圖標註');
          legend.style.margin = '4px 0';
          Object.keys(plan.places).filter(function (name) {
            return plan.places[name].number;
          }).forEach(function (name) {
            var stop = document.createElement('li');
            stop.textContent = name;
            legend.appendChild(stop);
          });
          mapCaption.after(legend);
        }
        dayPanel.appendChild(mapError);
        mount.innerHTML = '';
        mount.appendChild(weatherBox);
        mount.appendChild(dayPanel);
        mount.hidden = false;

        var map = null;
        var routeLayers = {};
        var userMarker = null;
        var accuracyCircle = null;
        var locateControl = null;
        var wantCenter = false;
        var tileArea = null;
        var following = false;
        var mapHome = null;
        var routeFitted = false;
        function fitRoute() {
          if (!map) return;
          var route = selectedRoute();
          if (!route) return;
          var coords = (plan.paths || {})[route.id] || [];
          var state = dayState(route, currentMinutes(), plan.meet);
          if (inDayWindow() && state.kind !== 'finished') {
            var step = state.index >= 0 ? state.index : (state.next ? route.steps.indexOf(state.next) : -1);
            var seg = ((plan.path_segments || {})[route.id] || []).filter(function (x) { return x.step === step; })[0];
            if (seg) coords = coords.slice(seg.start, seg.end + 1);
          }
          if (coords.length) map.fitBounds(coords, {padding:[28,28], maxZoom:16});
        }
        function showRoute() {
          following = false;
          wantCenter = false;
          mapBox.hidden = false;
          mapCaption.hidden = false;
          var route = selectedRoute();
          var p = ensureMap(route, 0);
          refresh();
          if (p && p.then) p.then(fitRoute);
        }
        var tracking = false;
        var watchId = null;
        var lastPosition = null;
        var allTimes = {};
        (plan.routes || []).forEach(function (r) {
          r.steps.forEach(function (s) {
            if (!allTimes[s.to]) allTimes[s.to] = [];
            allTimes[s.to].push(s.start);
          });
        });
        if (plan.meet && plan.meet.place) allTimes[plan.meet.place] = [plan.meet.time || '09:00'];

        function visibleRows() {
          return Array.prototype.filter.call(table.querySelectorAll('tr[data-route][data-start][data-end]'), function (row) {
            return !row.hidden && row.getAttribute('aria-hidden') !== 'true' && row.offsetParent !== null;
          });
        }
        function selectedRoute() {
          var ids = {};
          visibleRows().forEach(function (r) { ids[r.dataset.route] = true; });
          return (plan.routes || []).filter(function (r) { return ids[r.id]; })[0] || (plan.routes || [])[0];
        }
        function currentMinutes() {
          if (/^\d{2}:\d{2}$/.test(nowOverride || '')) return minutes(nowOverride);
          var p = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).split(':');
          return Number(p[0]) * 60 + Number(p[1]);
        }
        function distanceToPath(point, coords) {
          var best = Infinity;
          coords.forEach(function (p) {
            var dx = (p[0] - point.lat) * 111;
            var dy = (p[1] - point.lon) * 101;
            best = Math.min(best, dx * dx + dy * dy);
          });
          return best;
        }
        function updateStyles(route, activeStep) {
          Object.keys(routeLayers).forEach(function (id) {
            var activeRoute = id === route.id;
            routeLayers[id].forEach(function (entry) {
              var current = activeRoute && entry.segment.step === activeStep;
              entry.layer.setStyle({
                color: current ? '#d46a17' : (activeRoute ? '#24714c' : '#6b7e71'),
                weight: current ? 8 : (activeRoute ? 5 : 4),
                opacity: current ? 1 : (activeRoute ? 0.88 : 0.22),
                dashArray: entry.segment.mode === 'ferry' || entry.segment.mode === 'rail' ? '8 9' : null
              });
            });
          });
        }
        function ensureMap(route, activeStep) {
          mapError.hidden = true;
          return loadLeaflet().then(function (L) {
            if (!map) {
              map = L.map(mapBox, {scrollWheelZoom: false});
              var bounds = [];
              Object.keys(plan.paths || {}).forEach(function (id) { bounds = bounds.concat(plan.paths[id]); });
              Object.keys(plan.places || {}).forEach(function (name) { bounds.push([plan.places[name].lat, plan.places[name].lon]); });
              // No route or places yet: centre on the plan's own weather point, never on another hike's area.
              if (!bounds.length && plan.weather && plan.weather.lat) bounds.push([plan.weather.lat, plan.weather.lon]);
              var south = 90, west = 180, north = -90, east = -180;
              bounds.forEach(function (p) { south = Math.min(south,p[0]); west = Math.min(west,p[1]); north = Math.max(north,p[0]); east = Math.max(east,p[1]); });
              // A long north-south route gets a taller small map, so it is not shrunk to a dot.
              if (bounds.length && (north - south) > 1.6 * (east - west)) { mapBox.classList.add('is-tall'); map.invalidateSize(); }
              var area = bounds.length ? [[south - 0.009, west - 0.011], [north + 0.009, east + 0.011]] : [[25.15,121.42],[25.19,121.46]];
              var tiles = L.latLngBounds(area);
              tileArea = tiles;
              L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
                minZoom: 5, maxNativeZoom: 15, maxZoom: 18,
                attribution: '© OpenStreetMap contributors'
              }).addTo(map);
              function tileY(lat, z) { var rad = lat * Math.PI / 180; return Math.floor((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2 * Math.pow(2,z)); }
              var baseList = [];
              for (var z = 12; z <= 15; z += 1) {
                var n = Math.pow(2,z), xMin = Math.floor((area[0][1] + 180) / 360 * n), xMax = Math.floor((area[1][1] + 180) / 360 * n);
                var yMin = tileY(area[1][0],z), yMax = tileY(area[0][0],z);
                var count = (xMax - xMin + 1) * (yMax - yMin + 1);
                if (baseList.length + count > 250) break;
                for (var tx = xMin; tx <= xMax; tx += 1) for (var ty = yMin; ty <= yMax; ty += 1) baseList.push(z + '/' + tx + '/' + ty);
              }
              // High-resolution map, downloaded as a whole (like an offline map): z16 for the full
              // route area and z17 for a ~600 m band around the route. Requests never follow the GPS position.
              var osm = 'https://tile.openstreetmap.org/';
              var hiList = [], band = {};
              (function () {
                var n = Math.pow(2, 16), xMin = Math.floor((area[0][1] + 180) / 360 * n), xMax = Math.floor((area[1][1] + 180) / 360 * n);
                var yMin = tileY(area[1][0], 16), yMax = tileY(area[0][0], 16);
                for (var tx = xMin; tx <= xMax; tx += 1) for (var ty = yMin; ty <= yMax; ty += 1) hiList.push('16/' + tx + '/' + ty);
                var n17 = Math.pow(2, 17);
                bounds.forEach(function (p) {
                  var x = Math.floor((p[1] + 180) / 360 * n17), y = tileY(p[0], 17);
                  for (var dx = -2; dx <= 2; dx += 1) for (var dy = -2; dy <= 2; dy += 1) {
                    var k = '17/' + (x + dx) + '/' + (y + dy);
                    if (!band[k]) { band[k] = 1; hiList.push(k); }
                  }
                });
              })();
              var blankTile = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
              var BandLayer = L.TileLayer.extend({
                getTileUrl: function (c) { var k = c.z + '/' + c.x + '/' + c.y; return band[k] ? osm + k + '.png' : blankTile; }
              });
              // Offline storage: tiles go into the Cache API (kept for use with no signal; sw.js serves them).
              var tileCache = window.caches ? caches.open('tiles-' + date) : null;
              function storeTile(key) {
                var url = osm + key + '.png';
                if (!tileCache) return new Promise(function (done) { var im = new Image(); im.onload = function () { done(true); }; im.onerror = function () { done(false); }; im.src = url; });
                return tileCache.then(function (c) {
                  return c.match(url).then(function (hit) {
                    if (hit) return true;
                    return fetch(url, {mode: 'cors'}).then(function (res) { if (res.status !== 200) return false; return c.put(url, res).then(function () { return true; }); });
                  });
                }).catch(function () { return false; });
              }
              function storeAll(list, onProgress) {
                var queue = list.slice(), running = 0, ok = 0, done = 0;
                return new Promise(function (resolve) {
                  function next() {
                    if (!queue.length && !running) { resolve(ok); return; }
                    while (running < 6 && queue.length) {
                      running += 1;
                      storeTile(queue.shift()).then(function (good) { running -= 1; done += 1; if (good) ok += 1; if (onProgress) onProgress(ok, done); next(); });
                    }
                  }
                  next();
                });
              }
              var hiStarted = false;
              var offlineTotal = baseList.length + Math.min(hiList.length, 700);
              function fetchHiRes() {
                if (hiStarted) return; hiStarted = true;
                if (navigator.storage && navigator.storage.persist) { try { navigator.storage.persist(); } catch (_) {} }
                var baseOk = baseList.length;
                offlineNote(tileCache ? '離線地圖下載中 0/' + offlineTotal : '地圖下載中');
                storeAll(baseList).then(function (b) {
                  baseOk = b;
                  return storeAll(hiList.slice(0, 700), function (ok) { if (ok % 20 === 0) offlineNote((tileCache ? '離線地圖下載中 ' : '地圖下載中 ') + (baseOk + ok) + '/' + offlineTotal); });
                }).then(function (h) {
                  var got = baseOk + h;
                  if (got >= offlineTotal) offlineNote(tileCache ? '離線地圖 ✓ 已存 ' + got + ' 張，沒訊號也能看' : '地圖已載入（此瀏覽器不保證離線，建議用 Safari／Chrome 開）');
                  else { hiStarted = false; offlineNote('離線地圖只存了 ' + got + '/' + offlineTotal + '，點此再試', true); }
                });
              }
              storeAll(baseList);
              var userTouched = false;
              ['touchstart','wheel','mousedown','dblclick'].forEach(function (ev) { mapBox.addEventListener(ev, function () { userTouched = true; }, {passive: true}); });
              map.on('zoomend', function () { if (userTouched && map.getZoom() >= 15) fetchHiRes(); });
              map.fetchCorridor = fetchHiRes;
              var daysAway = Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000);
              if (daysAway >= 0 && daysAway <= 2) window.setTimeout(fetchHiRes, 1500);
              L.tileLayer(osm + '{z}/{x}/{y}.png', {bounds: tiles, minZoom: 16, maxNativeZoom: 16, maxZoom: 18}).addTo(map);
              new BandLayer('', {minZoom: 17, maxNativeZoom: 17, maxZoom: 18, bounds: tiles, errorTileUrl: blankTile}).addTo(map);
              // Leaflet needs a view before vector layers are added.
              if (bounds.length) map.fitBounds(bounds, {padding:[18,18], maxZoom:15}); else map.setView([25.168,121.44], 13);
              Object.keys(plan.paths || {}).forEach(function (id) {
                var coords = plan.paths[id];
                var group = L.layerGroup().addTo(map);
                routeLayers[id] = (plan.path_segments && plan.path_segments[id] || [{start:0,end:coords.length-1,step:-1,mode:'walk'}]).map(function (segment) {
                  var line = L.polyline(coords.slice(segment.start, segment.end + 1), {color:'#24714c',weight:5}).addTo(group);
                  return {layer:line,segment:segment};
                });
              });
              Object.keys(plan.places || {}).forEach(function (name) {
                var place = plan.places[name];
                var times = allTimes[name] || [];
                var popup = '<strong>' + name + '</strong>' + (times.length ? '<br>預計 ' + times.join('、') : '');
                var marker = L.circleMarker([place.lat,place.lon], {radius:6,color:'#1d4937',weight:2,fillColor:'#fff',fillOpacity:1}).bindPopup(popup).addTo(map);
                if (place.number) {
                  marker.bindTooltip(String(place.number), {
                    permanent:true, direction: ['right', 'left'][place.number % 2], offset:[0,-3], opacity:1
                  });
                }
              });
              (plan.pois || []).forEach(function (poi) {
                var icon = L.divIcon({className: 'dayof-poi', html: '<span>🍴</span>', iconSize: [26, 26], iconAnchor: [13, 13]});
                var nav = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(poi.query || poi.name);
                L.marker([poi.lat, poi.lon], {icon: icon, title: poi.name}).addTo(map)
                  .bindPopup('<strong>🍴 ' + poi.name + '</strong>' + (poi.note ? '<br>' + poi.note : '') + '<br><a href="' + nav + '" target="_blank" rel="noopener">導航到這裡</a>')
                  .bindTooltip(poi.short || poi.name, {permanent: true, direction: 'right', offset: [12, 0], className: 'dayof-poi-label'});
              });
              function poiLabels() { mapBox.classList.toggle('poi-labels', map.getZoom() >= 14); }
              map.on('zoomend', poiLabels); poiLabels();
            }
            if (!locateControl) {
              var Locate = L.Control.extend({options:{position:'topleft'}, onAdd: function () {
                var box = L.DomUtil.create('div', 'leaflet-bar dayof-locate');
                var a = L.DomUtil.create('a', '', box);
                a.href = '#'; a.setAttribute('role', 'button');
                a.title = '回到我的位置'; a.setAttribute('aria-label', '回到我的位置');
                a.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="#1687ff"/><circle cx="12" cy="12" r="8" fill="none" stroke="#1d4937" stroke-width="2"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4" stroke="#1d4937" stroke-width="2"/></svg>';
                L.DomEvent.on(a, 'click', function (e) { L.DomEvent.stop(e); startLocate(true); if (map.sayOnMap) map.sayOnMap(); });
                L.DomEvent.disableClickPropagation(box);
                return box;
              }});
              locateControl = new Locate().addTo(map);
              map.on('dragstart', function () { following = false; });
              var Full = L.Control.extend({options:{position:'topright'}, onAdd: function () {
                var box = L.DomUtil.create('div', 'leaflet-bar dayof-full');
                var a = L.DomUtil.create('a', '', box);
                a.href = '#'; a.setAttribute('role', 'button');
                a.textContent = '⛶ 放大';
                L.DomEvent.on(a, 'click', function (e) {
                  L.DomEvent.stop(e);
                  var full = !mapBox.classList.contains('is-full');
                  if (map.fetchCorridor) map.fetchCorridor();
                  if (full) {
                    mapHome = document.createComment('dayof-map');
                    mapBox.parentNode.insertBefore(mapHome, mapBox);
                    document.body.appendChild(mapBox);
                  } else if (mapHome && mapHome.parentNode) {
                    mapHome.parentNode.insertBefore(mapBox, mapHome);
                    mapHome.parentNode.removeChild(mapHome);
                    mapHome = null;
                  }
                  mapBox.classList.toggle('is-full', full);
                  a.textContent = full ? '✕ 縮回' : '⛶ 放大';
                  document.documentElement.style.overflow = full ? 'hidden' : '';
                  window.setTimeout(function () { map.invalidateSize(); if (!following) fitRoute(); }, 200);
                });
                L.DomEvent.disableClickPropagation(box);
                return box;
              }});
              new Full().addTo(map);
              // The text under the map is covered in full screen, so repeat it on the map for a while.
              var toast = document.createElement('div'), toastTimer = null;
              toast.className = 'dayof-toast'; toast.hidden = true; toast.setAttribute('aria-hidden', 'true');
              mapBox.appendChild(toast);
              var sayOnMap = function () {
                var text = gpsResult.firstChild ? gpsResult.firstChild.textContent : '';
                toast.hidden = !text; toast.textContent = text;
                window.clearTimeout(toastTimer);
                toastTimer = window.setTimeout(function () { toast.hidden = true; }, 8000);
              };
              var lastSaid = '';
              new MutationObserver(function () {
                var text = gpsResult.firstChild ? gpsResult.firstChild.textContent : '';
                if (text !== lastSaid) { lastSaid = text; sayOnMap(); }
              }).observe(gpsResult, {childList: true, characterData: true, subtree: true});
              map.sayOnMap = sayOnMap;
              if (gpsResult.firstChild) sayOnMap();
            }
            map.invalidateSize();
            updateStyles(route, activeStep);
            if (lastPosition && !userMarker) setUserMarker(L, lastPosition);
            return L;
          }).catch(function (err) {
            if (window.console) console.warn('dayof map', err);
            mapError.textContent = '地圖暫時無法載入，請確認網路連線後重新開啟。';
            mapError.hidden = false;
          });
        }
        function routeSnap(position, route) {
          var path = (plan.paths || {})[route.id] || [], heights = (plan.elevation || {})[route.id] || [];
          if (path.length < 2 || heights.length !== path.length) return null;
          var cumulative = [0], best = {distance: Infinity};
          for (var i = 1; i < path.length; i += 1) {
            var a = path[i - 1], b = path[i], cos = Math.cos(position.coords.latitude * Math.PI / 180);
            var ax = (a[1] - position.coords.longitude) * 111320 * cos, ay = (a[0] - position.coords.latitude) * 111320;
            var bx = (b[1] - position.coords.longitude) * 111320 * cos, by = (b[0] - position.coords.latitude) * 111320;
            var dx = bx - ax, dy = by - ay, den = dx * dx + dy * dy;
            var t = den ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / den)) : 0;
            var dist = Math.hypot(ax + t * dx, ay + t * dy);
            if (dist < best.distance) best = {distance:dist,index:i-1,t:t,elevation:heights[i-1] + (heights[i]-heights[i-1])*t};
            cumulative.push(cumulative[i-1] + distanceKm({lat:a[0],lon:a[1]},{lat:b[0],lon:b[1]}) * 1000);
          }
          best.distanceAlong = cumulative[best.index] + (cumulative[best.index+1]-cumulative[best.index])*best.t;
          best.pointIndex = best.index + best.t;
          return best;
        }
        function drawElevation(route, snap) {
          if (profileBox.hidden || !route) return;
          var path = plan.paths[route.id], heights = plan.elevation[route.id], profile = (plan.profile || {})[route.id];
          if (!path || !heights || heights.length !== path.length) return;
          var cumulative=[0]; for(var i=1;i<path.length;i++) cumulative.push(cumulative[i-1]+distanceKm({lat:path[i-1][0],lon:path[i-1][1]},{lat:path[i][0],lon:path[i][1]}));
          var total=cumulative[cumulative.length-1]||1, max=Math.max.apply(null,heights), min=Math.min.apply(null,heights), maxIndex=heights.indexOf(max);
          var left=36,right=354,top=8,bottom=64,span=Math.max(1,max-min),xy=function(i){return [left+(cumulative[i]/total)*(right-left),bottom-((heights[i]-min)/span)*(bottom-top)]};
          var points=heights.map(function(_,i){var p=xy(i);return p[0].toFixed(1)+','+p[1].toFixed(1)}).join(' '), maxXY=xy(maxIndex);
          var dot='';
          if(snap&&snap.distance<=300){var sx=left+(snap.distanceAlong/(total*1000))*(right-left), sy=bottom-((snap.elevation-min)/span)*(bottom-top);dot='<circle class="you" cx="'+sx.toFixed(1)+'" cy="'+sy.toFixed(1)+'" r="6"/><text x="'+(sx > 195 ? sx-9 : sx+9).toFixed(1)+'" y="'+Math.min(60,sy+16).toFixed(1)+'" text-anchor="'+(sx > 195 ? 'end' : 'start')+'">你在這裡</text>'}
          var ascent=profile&&Number.isFinite(profile.ascent_m)?profile.ascent_m:0;
          profileSummary.textContent='最高 約 '+max+' m（'+((profile&&profile.max_place)||'路線高點')+'） · 總爬升 約 '+ascent+' m';
          var ticks=[0,Math.round(total/2),Math.round(total)];
          profileBox.querySelector('svg')?.remove();
          var svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 360 90');svg.setAttribute('role','img');svg.setAttribute('aria-label','路線海拔剖面，最高約 '+max+' 公尺，總爬升約 '+ascent+' 公尺');
          svg.innerHTML='<line class="grid" x1="36" y1="64" x2="354" y2="64"/><line class="grid" x1="36" y1="8" x2="36" y2="64"/><polygon class="area" points="36,64 '+points+' 354,64"/><polyline class="line" points="'+points+'"/><text x="36" y="84">0 km</text><text x="158" y="84">'+(total/2).toFixed(1)+' km</text><text x="300" y="84">'+total.toFixed(1)+' km</text><text x="40" y="18">'+max+' m</text><text x="'+Math.min(330,Math.max(70,maxXY[0])).toFixed(1)+'" y="'+Math.max(13,maxXY[1]-7).toFixed(1)+'" text-anchor="middle">最高點</text>'+dot;
          profileBox.insertBefore(svg,profileStatus);
        }
        function showElevation(position) {
          var alt = position && position.coords ? position.coords.altitude : null;
          var route = selectedRoute(), snap = route && position && plan.elevation ? routeSnap(position, route) : null;
          elevBox.hidden = false;
          if (snap && snap.distance <= 300) {
            elevBox.textContent = '海拔 ' + Math.round(snap.elevation) + 'm'; elevBox.title = '依路線海拔剖面估算';
            var maxIndex=(plan.elevation[route.id]||[]).indexOf(Math.max.apply(null,plan.elevation[route.id]||[0]));
            if(snap.pointIndex <= maxIndex){var climb=0,hs=plan.elevation[route.id];for(var i=Math.floor(snap.pointIndex);i<maxIndex;i++)climb+=Math.max(0,hs[i+1]-hs[i]);profileStatus.textContent='路線海拔約 '+Math.round(snap.elevation)+' m · 到最高點還要爬約 '+climb+' m'}else profileStatus.textContent='路線海拔約 '+Math.round(snap.elevation)+' m · 已過最高點';
          } else {
            if(plan.elevation){profileStatus.textContent='你不在路線上';} else profileStatus.textContent='';
            if (typeof alt === 'number' && isFinite(alt)) { elevBox.textContent='海拔 '+Math.round(alt)+'m';elevBox.title='GPS 高度，誤差約 ±'+Math.round(position.coords.altitudeAccuracy||20)+' m'; }
            else { elevBox.textContent='海拔：手機未提供';elevBox.title=''; }
          }
          drawElevation(route,snap);
        }
        function setUserMarker(L, position) {
          showElevation(position);
          var latlng = [position.coords.latitude, position.coords.longitude];
          var accuracy = Number(position.coords.accuracy);
          if (isFinite(accuracy) && accuracy > 0) {
            if (!accuracyCircle) accuracyCircle = L.circle(latlng, {radius:accuracy,color:'#1687ff',weight:1,fillColor:'#1687ff',fillOpacity:.12}).addTo(map);
            else accuracyCircle.setLatLng(latlng).setRadius(accuracy);
          }
          if (!userMarker) userMarker = L.circleMarker(latlng, {radius:9,color:'#fff',weight:3,fillColor:'#1687ff',fillOpacity:1}).bindPopup('你在這裡').addTo(map);
          else userMarker.setLatLng(latlng);
          userMarker.bringToFront();
          var onMap = !tileArea || tileArea.contains(latlng);
          if (!onMap) {
            // Still on the way (owner 2026-12-30): show the blue dot and the route together.
            if (wantCenter) map.fitBounds(tileArea.pad(-0.3).extend(latlng), {padding: [40, 60], maxZoom: 15});
            wantCenter = false; following = false;
          } else if (wantCenter) { wantCenter = false; following = true; map.setView(latlng, Math.max(map.getZoom(), 15)); }
          else if (following) map.panTo(latlng, {animate:true});
          var route = selectedRoute();
          var nearest = -1;
          var best = Infinity;
          ((plan.path_segments && plan.path_segments[route.id]) || []).forEach(function (segment) {
            var coords = plan.paths[route.id].slice(segment.start, segment.end + 1);
            var d = distanceToPath({lat:latlng[0],lon:latlng[1]}, coords);
            if (d < best) { best = d; nearest = segment.step; }
          });
          if (best < 25) updateStyles(route, nearest);
          var places = plan.places || {};
          var closestName = '';
          var closest = Infinity;
          Object.keys(places).forEach(function (name) {
            var d = distanceKm({lat:latlng[0],lon:latlng[1]}, places[name]);
            if (d < closest) { closest = d; closestName = name; }
          });
          var accuracy = Number(position.coords.accuracy);
          var accuracyNote = isFinite(accuracy) && accuracy > 50 ? '精度約 ±' + Math.round(accuracy) + ' 公尺，' : '';
          if (isFinite(accuracy) && accuracy > 200) {
            gpsResult.textContent = '定位不準（±' + Math.round(accuracy) + ' 公尺），先別依此判斷是否偏離路線';
            return;
          }
          if (!onMap || closest > 5) {
            var meetPlace = plan.meet && places[plan.meet.place] ? plan.meet.place : (places[route.steps[0].from] ? route.steps[0].from : Object.keys(places)[0]);
            gpsResult.textContent = '你離路線還遠（最近的 ' + closestName + ' 約 ' + formatDistance(closest) + '）。藍點是你現在的位置。';
            if (meetPlace && places[meetPlace]) {
              var go = document.createElement('a');
              go.href = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(places[meetPlace].lat + ',' + places[meetPlace].lon) + '&travelmode=transit';
              go.target = '_blank'; go.rel = 'noopener'; go.textContent = '導航到 ' + meetPlace;
              gpsResult.appendChild(document.createTextNode(' '));
              gpsResult.appendChild(go);
            }
            return;
          }
          if (!isOutingDate) {
            gpsResult.textContent = accuracyNote + '你在 ' + closestName + ' 附近，約 ' + formatDistance(closest) + '。';
            return;
          }
          var state = dayState(route, currentMinutes(), plan.meet);
          var target = state.step || state.next || route.steps[route.steps.length - 1];
          gpsResult.textContent = accuracyNote + '你在 ' + closestName + ' 附近，約 ' + formatDistance(closest) + '。' +
            (target && places[target.to] ? ' 到 ' + target.to + ' 還有約 ' + formatDistance(distanceKm({lat:latlng[0],lon:latlng[1]}, places[target.to])) + '（直線）。' : '');
          if (target && places[target.to]) {
            var link = document.createElement('a');
            link.href = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(places[target.to].lat + ',' + places[target.to].lon) + '&travelmode=walking';
            link.target = '_blank'; link.rel = 'noopener'; link.textContent = '導航到下一站';
            gpsResult.appendChild(document.createTextNode(' '));
            gpsResult.appendChild(link);
          }
        }
        function locationHint() {
          var ua = navigator.userAgent || '';
          if (/Line\//i.test(ua) && /Android/i.test(ua)) return 'LINE 內可能無法定位，請點右上 ⋯ 用 Chrome 開啟';
          if (/Line\//i.test(ua) && /iPhone|iPad|iPod/i.test(ua)) return '若無法定位，請到設定允許 LINE 使用位置';
          return '無法取得位置，請確認瀏覽器已允許定位服務。';
        }
        function refresh() {
          var rows = visibleRows();
          rows.forEach(function (r) { r.classList.remove('is-now'); });
          var route = selectedRoute();
          if (!route) return;
          var t = currentMinutes();
          var state = dayState(route, t, plan.meet);
          var dayWindow = inDayWindow();
          if (dayWindow && state.kind === 'active') {
            rows.forEach(function (row) {
              if (row.dataset.route === route.id && t >= minutes(row.dataset.start) && t < minutes(row.dataset.end)) row.classList.add('is-now');
            });
            liveText.textContent = state.text;
          } else if (isOutingDate) {
            liveText.textContent = dayWindow ? state.text : '行程時間外，仍可查看路線地圖。';
          }
          var activeStep = state.index;
          if (activeStep < 0) activeStep = state.next ? route.steps.indexOf(state.next) : route.steps.length - 1;
          if (plan.elevation) { var profileSnap = lastPosition ? routeSnap(lastPosition, route) : null; drawElevation(route, profileSnap); if (lastPosition) showElevation(lastPosition); }
          if (!mapBox.hidden) ensureMap(route, activeStep).then(function () { if (!routeFitted && map) { routeFitted = true; fitRoute(); } });
          else if (map) updateStyles(route, activeStep);
          if (lastPosition && map && routeLayers[route.id]) {
            var best = Infinity, nearest = -1;
            (plan.path_segments[route.id] || []).forEach(function (segment) {
              var d = distanceToPath({lat:lastPosition.coords.latitude,lon:lastPosition.coords.longitude}, plan.paths[route.id].slice(segment.start,segment.end+1));
              if (d < best) { best=d;nearest=segment.step; }
            });
            if (best < 25) updateStyles(route, nearest);
          }
        }
        mapToggle.addEventListener('click', showRoute);
        document.addEventListener('click', function (e) {
          var t = e.target && e.target.closest && e.target.closest('.timeline-tabs button');
          if (t) window.setTimeout(function () { refresh(); if (!following) fitRoute(); }, 60);
        }, true);
        refresh();
        window.setInterval(refresh, 60000);
        function stopWatching() {
          if (watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchId);
          watchId = null;
        }
        function stopLocate() {
          stopWatching(); tracking = false; following = false; wantCenter = false; lastPosition = null;
          if (userMarker) { userMarker.remove(); userMarker = null; }
          if (accuracyCircle) { accuracyCircle.remove(); accuracyCircle = null; }
          elevBox.hidden = true; profileStatus.textContent = '';
          gpsResult.textContent = '';
          gpsButton.textContent = '📍我在哪';
        }
        function startLocate(center) {
          tracking = true;
          gpsButton.textContent = '⏹ 停止定位';
          if (center) wantCenter = true;
          if (map && map.fetchCorridor) map.fetchCorridor();
          if (mapBox.hidden) {
            mapBox.hidden = false;
            mapToggle.setAttribute('aria-expanded', 'true');
            mapCaption.hidden = false;
            privacy.hidden = false;
            refresh();
          }
          if (lastPosition && map) setUserMarker(window.L, lastPosition);
          if (watchId !== null) return;
          if (!navigator.geolocation) { tracking = false; gpsButton.textContent = '📍我在哪'; gpsResult.textContent = locationHint(); return; }
          if (!lastPosition) gpsResult.textContent = '正在取得位置…';
          try {
            watchId = navigator.geolocation.watchPosition(function (position) {
              lastPosition = position;
              if (map) setUserMarker(window.L, position);
              else ensureMap(selectedRoute(), 0).then(function () { if (map) setUserMarker(window.L, position); });
            }, function (error) {
              // Slow fix (bus, indoors): the watch goes on by itself. Only a refusal ends it.
              if (error.code !== 1) { if (!lastPosition) gpsResult.textContent = '還在找位置，會自動再試…'; return; }
              gpsResult.textContent = locationHint();
              stopWatching();
              tracking = false;
              gpsButton.textContent = '📍我在哪';
            }, {enableHighAccuracy:true,maximumAge:10000,timeout:15000});
          } catch (_) {
            watchId = null;
            tracking = false;
            gpsButton.textContent = '📍我在哪';
            gpsResult.textContent = locationHint();
          }
        }
        // Shared positions (owner 2026-12-25): anyone may share during the outing and everyone sees all markers.
        // The phone opened once with ?mt=1 is MT (red, Admin password); other phones get a letter and a colour.
        (function teamPositions() {
          var album = document.getElementById('pic8366');
          var api = album && album.dataset.backend;
          if (!api || date < today) return;
          api += '?leader=' + date;
          var store = function (key, value) {
            try {
              if (value === undefined) return localStorage.getItem(key) || '';
              if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
            } catch (_) {}
            return '';
          };
          var asMT = new URLSearchParams(location.search).get('mt') === '1';
          if (asMT) store('8366-mt', '1');
          var isMT = asMT || store('8366-mt') === '1';
          var id = isMT ? 'mt' : store('8366-phone');
          if (!id) {
            id = Array.from(crypto.getRandomValues(new Uint8Array(8)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
            store('8366-phone', id);
          }
          var mine = isMT ? 0 : Number(store('8366-number-' + date)) || null;
          var password = isMT ? store('8366-mt-key') : '';
          var colours = ['#c4280f', '#1558c0', '#7a2fa8', '#00706b', '#a34700', '#b0186b', '#4a5a00', '#3a3f9e', '#6b3e26'];
          function colour(n) { return n ? colours[1 + (n - 1) % (colours.length - 1)] : colours[0]; }
          var until = Number(store('8366-until-' + date)) || 0;
          var team = [], offset = 0, markers = {}, sharing = false, timer = null, lock = null, busy = false;
          var list = document.createElement('div');
          list.className = 'dayof-team'; list.hidden = true;
          var share = document.createElement('button');
          share.type = 'button'; share.className = 'dayof-share';
          var idle = '分享位置';
          share.textContent = idle;
          var state = document.createElement('p');
          state.setAttribute('role', 'status'); state.textContent = '讓隊友在地圖上看到你';
          var shareRow = document.createElement('div');
          shareRow.className = 'dayof-share-row';
          shareRow.append(share, state);
          mapRow.before(list, shareRow);

          // On the home card, shown only while somebody is sharing.
          var jump = document.createElement('button');
          jump.type = 'button'; jump.className = 'team-jump'; jump.hidden = true;
          jump.addEventListener('click', function () {
            ensureMap(selectedRoute(), 0).then(function () {
              if (!map) { list.scrollIntoView({block: 'center'}); return; }
              following = false;
              var points = team.map(function (p) { return [p.lat, p.lon]; });
              mapBox.scrollIntoView({block: 'center'});
              if (points.length) map.fitBounds(points, {padding: [45, 45], maxZoom: 15}); else fitRoute();
            });
          });
          // Letters, because the numbered tags on the map are places.
          function label(n) { return n ? String.fromCharCode(65 + (n - 1) % 26) + (n > 26 ? Math.ceil(n / 26) : '') : 'MT'; }
          function describe(p) {
            var age = Math.max(0, Math.round((Date.now() + offset - p.at) / 60000));
            var closest = Infinity, name = '';
            Object.keys(plan.places || {}).forEach(function (key) {
              var d = distanceKm(p, plan.places[key]);
              if (d < closest) { closest = d; name = key.replace(/（.*）$/, ''); }
            });
            return {
              old: age >= 10,
              name: label(p.n),
              me: (sharing || until > Date.now() + offset) && p.n === mine,
              time: new Intl.DateTimeFormat('zh-TW', {timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(p.at),
              ago: age < 1 ? '剛剛' : age < 60 ? age + ' 分鐘前' : Math.floor(age / 60) + ' 小時 ' + age % 60 + ' 分鐘前',
              place: (closest <= 0.05 ? '在' + name : closest <= 5 ? '離' + name + '約 ' + formatDistance(closest) : '還不在路線附近') + (p.acc > 200 ? '，定位誤差約 ' + p.acc + ' 公尺' : ''),
              maps: 'https://www.google.com/maps/search/?api=1&query=' + p.lat + ',' + p.lon
            };
          }
          function popup(p, d) {
            var box = document.createElement('div'), title = document.createElement('strong'), link = document.createElement('a');
            title.textContent = d.name + (d.me ? '（我）' : '');
            link.href = d.maps; link.target = '_blank'; link.rel = 'noopener'; link.textContent = '用 Google 地圖導航';
            box.append(title, document.createElement('br'), d.time + '（' + d.ago + '）', document.createElement('br'), d.place, document.createElement('br'), link);
            return box;
          }
          function draw() {
            // Members can join once the outing day comes, or as soon as anyone is sharing (for a trial run).
            // Before that, say when it opens: the home button promises 位置分享.
            var open = isMT || isOutingDate || sharing || team.length > 0;
            share.hidden = !open;
            if (!open) state.textContent = '📍 位置分享：活動當天（' + Number(date.slice(5, 7)) + '/' + Number(date.slice(8)) + '）打開這裡，就能看到領隊和隊友的位置，也能分享自己的位置。';
            else if (state.textContent.indexOf('📍 位置分享：') === 0) state.textContent = '讓隊友在地圖上看到你';
            list.hidden = !team.length;
            var chips = document.getElementById('quick-glance');
            if (chips && section.classList.contains('lead-plan') && !jump.isConnected) chips.before(jump);
            jump.hidden = !team.length;
            jump.textContent = '📍 團員位置分享（' + team.length + ' 人）';
            list.replaceChildren();
            var seen = {};
            team.forEach(function (p) {
              var d = describe(p), row = document.createElement('button'), badge = document.createElement('b'), text = document.createElement('span');
              seen[p.n] = true;
              row.type = 'button'; row.classList.toggle('is-old', d.old);
              badge.textContent = label(p.n); badge.style.background = colour(p.n);
              text.textContent = (d.me ? '（我）' : '') + d.ago + '，' + d.place;
              row.setAttribute('aria-label', '在地圖上看 ' + d.name + '：' + text.textContent);
              row.append(badge, text);
              row.addEventListener('click', function () { focus(p); });
              list.append(row);
              if (!map || !window.L) return;
              var m = markers[p.n];
              if (!m) {
                // Above the numbered place tags (650), below popups (700).
                if (!map.getPane('team')) map.createPane('team').style.zIndex = 660;
                m = markers[p.n] = window.L.marker([p.lat, p.lon], {pane: 'team', title: d.name, zIndexOffset: p.n ? 900 : 1000, icon: window.L.divIcon({className: 'dayof-mt', html: '<span style="background:' + colour(p.n) + '">' + label(p.n) + '</span>', iconSize: [38, 38], iconAnchor: [19, 19]})}).bindPopup('').addTo(map);
              }
              m.setLatLng([p.lat, p.lon]).setOpacity(d.old ? 0.65 : 1).setPopupContent(popup(p, d));
              m.getElement().classList.toggle('is-me', d.me);
            });
            Object.keys(markers).forEach(function (n) { if (!seen[n]) { markers[n].remove(); delete markers[n]; } });
            if (team.length && !map) ensureMap(selectedRoute(), 0).then(function () { if (map) draw(); });
          }
          function focus(p) {
            if (!map) return;
            following = false;
            map.setView([p.lat, p.lon], Math.max(map.getZoom(), 15));
            if (markers[p.n]) markers[p.n].openPopup();
            mapBox.scrollIntoView({block: 'nearest', behavior: 'smooth'});
          }
          function take(data) { if (!data.team) return; offset = data.now - Date.now(); team = data.team; draw(); }
          function load() {
            if (document.hidden) return;
            fetch(api).then(function (r) { return r.json(); }).then(take).catch(draw);
          }
          function keepAwake() {
            if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { if (sharing) lock = l; else l.release(); }).catch(function () {});
          }
          function clock(at) { return new Intl.DateTimeFormat('zh-TW', {timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(at); }
          function active() { return '分享中，有效到 ' + clock(until) + '。請保持螢幕亮著，再按一次取消。'; }
          function post(body) {
            body.id = id;
            if (isMT) body.password = password;
            return fetch(api, {method: 'POST', headers: {'Content-Type': 'text/plain'}, body: JSON.stringify(body)}).then(function (r) { return r.json(); });
          }
          function end(message) {
            sharing = false; window.clearInterval(timer);
            store('8366-until-' + date, null);
            if (lock) { lock.release().catch(function () {}); lock = null; }
            share.textContent = idle; share.classList.remove('is-on'); state.textContent = message; draw();
          }
          function send() {
            if (!sharing) return;
            if (until && Date.now() + offset >= until) { until = 0; end('已滿 12 小時，自動停止分享。'); post({stop: true}).then(take).catch(function () {}); return; }
            if (busy || document.hidden) return;
            busy = true;
            navigator.geolocation.getCurrentPosition(function (position) {
              if (!sharing) { busy = false; return; }
              var c = position.coords;
              post({lat: c.latitude, lon: c.longitude, acc: Math.round(c.accuracy), at: Math.min(position.timestamp, Date.now())}).then(function (data) {
                busy = false;
                if (data.error === '密碼不正確') { password = ''; store('8366-mt-key', null); end('密碼不正確，請再按一次。'); return; }
                if (data.error) { end(data.error); return; }
                if (!sharing) { post({stop: true}).then(take).catch(function () {}); return; }
                if (isMT) store('8366-mt-key', password);
                else { mine = data.n; store('8366-number-' + date, String(mine)); }
                until = data.until; store('8366-until-' + date, String(until));
                state.textContent = '你是 ' + label(mine) + '。' + active();
                take(data);
              }).catch(function () { busy = false; if (sharing) state.textContent = '目前送不出去（可能沒訊號），會自動再試。'; draw(); });
            }, function (error) {
              busy = false;
              if (error.code === 1) end('手機沒有允許定位。請到「設定」允許瀏覽器使用位置，再按一次。'), until = 0, post({stop: true}).then(take).catch(function () {});
              else if (sharing) { state.textContent = '正在找位置，會自動再試。'; load(); }
            }, {enableHighAccuracy: true, maximumAge: 15000, timeout: 25000});
          }
          share.addEventListener('click', function () {
            if (sharing) {
              team = team.filter(function (p) { return p.n !== mine; });
              var last = until || Date.now() + 432e5;
              until = 0;
              end('正在取消…');
              post({stop: true}).then(function (data) { state.textContent = data.stopped ? '已取消分享，你的位置已刪除。' : '取消失敗，請再試一次。'; take(data); })
                .catch(function () { state.textContent = '已停止更新，但沒訊號，大家還會看到你最後的位置（到 ' + clock(last) + '）。'; });
              return;
            }
            if (!navigator.geolocation) { state.textContent = locationHint(); return; }
            if (isMT && !password) { password = (window.prompt('請輸入 Admin 密碼') || '').trim(); if (!password) return; }
            if (until <= Date.now() + offset) until = 0;
            begin((until ? '有效到 ' + clock(until) : '有效 12 小時，到 ' + clock(Date.now() + 432e5)) + '。正在取得位置…');
          });
          function begin(message) {
            sharing = true; share.textContent = '取消分享'; share.classList.add('is-on');
            state.textContent = message;
            keepAwake(); send(); timer = window.setInterval(send, 60000);
          }
          draw(); load();
          // Reopened within the 12 hours: carry on by itself if the phone allows it. Safari would ask again on
          // every visit, so there wait for a press instead of showing its question unasked.
          if (until > Date.now()) {
            share.textContent = '繼續分享';
            state.textContent = '有效到 ' + clock(until) + '。按一下就繼續更新位置。';
            if (navigator.permissions && (!isMT || password)) navigator.permissions.query({name: 'geolocation'}).then(function (p) {
              if (p.state === 'granted' && !sharing && until > Date.now()) begin(active());
            }).catch(function () {});
          } else { until = 0; store('8366-until-' + date, null); }
          window.setInterval(function () { draw(); if (!sharing && (isOutingDate || team.length)) load(); }, 60000);
          document.addEventListener('visibilitychange', function () { if (!document.hidden) { if (sharing) { keepAwake(); send(); } else load(); } });
        }());
        gpsButton.addEventListener('click', function () { if (tracking) stopLocate(); else startLocate(true); });
        window.addEventListener('pagehide', stopWatching);
        document.addEventListener('visibilitychange', function () {
          if (document.hidden) stopWatching();
          else if (tracking) startLocate(false);
        });
      }).catch(function () { /* A missing plan or mount/table is an intentional no-op. */ });
    });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {dateInTaipei: dateInTaipei, minutes: minutes, stepAt: stepAt, dayState: dayState, distanceKm: distanceKm, formatDistance: formatDistance, weatherSummary: weatherSummary};
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
}());
