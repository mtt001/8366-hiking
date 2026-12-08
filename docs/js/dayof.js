/* Lightweight outing-day and weather panels for the 8366 plans. */
(function () {
  'use strict';

  var CWA_URL = 'https://www.cwa.gov.tw/V8/C/W/County/County.html?CID=65';
  var DAY_MS = 86400000;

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

  function dayState(route, now, meetPlace) {
    var idx = stepAt(route.steps, now);
    if (idx >= 0) {
      var following = route.steps[idx + 1];
      return {kind: 'active', index: idx, step: route.steps[idx], next: following || null,
        text: '現在大約在：' + route.steps[idx].label + '（' + route.steps[idx].start + '–' + route.steps[idx].end + '）' +
          (following ? '　下一站：' + following.to + '，預計 ' + following.end : '')};
    }
    for (var i = 0; i < route.steps.length; i += 1) {
      if (minutes(route.steps[i].start) > now) {
        if (now < minutes(route.steps[0].start)) {
          var remain = minutes(route.steps[0].start) - now;
          return {kind: 'before', index: -1, step: null, next: route.steps[0],
            text: '09:00 ' + (meetPlace || '集合') + '集合倒數 ' + Math.floor(remain / 60) + ' 小時 ' + (remain % 60) + ' 分鐘'};
        }
        return {kind: 'between', index: -1, step: null, next: route.steps[i],
          text: '目前是行程空檔。下一站：' + route.steps[i].to + '，預計 ' + route.steps[i].start};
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
    function vals(name) { return indices.map(function (i) { return Number(h[name][i]); }).filter(Number.isFinite); }
    var temps = vals('temperature_2m');
    var rainProb = vals('precipitation_probability');
    var rain = vals('precipitation');
    var gust = vals('wind_gusts_10m');
    if (!temps.length) throw new Error('temperature missing');
    var maxProb = Math.max.apply(null, rainProb.length ? rainProb : [0]);
    var maxGust = Math.max.apply(null, gust.length ? gust : [0]);
    var line = maxGust >= 40 ? '陣風強，過橋注意' :
      (maxProb >= 50 ? '可能下雨，請帶雨具' :
        (maxProb >= 30 ? '有短暫降雨機會，建議帶雨具' : '降雨機率 ' + maxProb + '%，大致不會下雨'));
    return {
      low: Math.round(Math.min.apply(null, temps)), high: Math.round(Math.max.apply(null, temps)),
      probability: Math.round(maxProb), rain: rain.reduce(function (a, b) { return a + b; }, 0),
      gust: Math.round(maxGust), line: line
    };
  }

  function init() {
    if (typeof document === 'undefined') return;
    var params = new URLSearchParams(location.search);
    var todayOverride = params.get('today');
    var today = /^\d{4}-\d{2}-\d{2}$/.test(todayOverride || '') ? todayOverride : dateInTaipei(new Date());
    var nowOverride = params.get('now');
    var now = 0;
    if (/^\d{2}:\d{2}$/.test(nowOverride || '')) now = minutes(nowOverride);
    else {
      var nowParts = new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(new Date()).split(':');
      now = Number(nowParts[0]) * 60 + Number(nowParts[1]);
    }

    var style = document.createElement('style');
    style.textContent = '.dayof{margin:14px 0;padding:14px;border:1px solid var(--line,#c6cbbb);border-left:5px solid #51775d;border-radius:8px;background:var(--paper,#faf8ef);color:var(--ink,#203d33);font:16px/1.55 system-ui,sans-serif}.dayof[hidden]{display:none!important}.dayof .dayof-title{font-size:19px;font-weight:750;margin:0 0 8px}.dayof p{margin:6px 0}.dayof button{font:inherit;min-height:48px;padding:8px 16px;border-radius:7px;border:1px solid currentColor;background:var(--paper,#faf8ef);color:inherit;font-weight:700}.dayof a{color:inherit;text-decoration:underline}.dayof .dayof-result{padding:8px 0}.dayof table tr.is-now{outline:3px solid #b38351;outline-offset:-3px;background:rgba(179,131,81,.18)}';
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
          try { cached = sessionStorage.getItem('dayof-weather-' + date); } catch (_) {}
          if (cached) return Promise.resolve(JSON.parse(cached));
          var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + encodeURIComponent(plan.weather.lat) +
            '&longitude=' + encodeURIComponent(plan.weather.lon) +
            '&hourly=temperature_2m,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m&timezone=Asia%2FTaipei&start_date=' + date + '&end_date=' + date;
          return fetch(url).then(function (r) { if (!r.ok) throw new Error('weather fetch failed'); return r.json(); }).then(function (data) {
            try { sessionStorage.setItem('dayof-weather-' + date, JSON.stringify(data)); } catch (_) {}
            return data;
          });
        };
        var cwa = '<a href="' + CWA_URL + '" target="_blank" rel="noopener">中央氣象署新北市預報 ↗</a>';
        weatherRequest().then(function (data) {
          var summary = weatherSummary(data);
          weatherBox.innerHTML = '<p class="dayof-title">出發日天氣（09:00–14:00）</p><p>' + summary.low + '–' + summary.high + '°C · 降雨機率最高 ' + summary.probability + '% · 累積雨量 ' + summary.rain.toFixed(1) + ' mm · 最大陣風 ' + summary.gust + ' km/h</p><p>' + summary.line + '</p><small>天氣資料：Open-Meteo</small><p>' + cwa + '</p>';
        }).catch(function () { weatherBox.innerHTML = '<p>' + cwa + '</p>'; });

        var outingToday = date === today && now >= 420 && now <= 1080;
        if (!outingToday) {
          mount.innerHTML = '';
          mount.appendChild(weatherBox);
          mount.hidden = false;
          return;
        }
        var dayPanel = document.createElement('div');
        dayPanel.className = 'dayof-live';
        var liveHeading = document.createElement('p');
        liveHeading.className = 'dayof-title';
        liveHeading.textContent = '健行當日資訊';
        var liveText = document.createElement('div');
        liveText.className = 'dayof-live-text';
        var gpsButton = document.createElement('button');
        gpsButton.type = 'button';
        gpsButton.textContent = '📍 我在哪';
        var gpsResult = document.createElement('div');
        gpsResult.className = 'dayof-result';
        gpsResult.setAttribute('aria-live', 'polite');
        dayPanel.appendChild(liveHeading);
        dayPanel.appendChild(liveText);
        dayPanel.appendChild(gpsButton);
        dayPanel.appendChild(gpsResult);
        mount.innerHTML = '';
        mount.appendChild(weatherBox);
        mount.appendChild(dayPanel);
        mount.hidden = false;

        function visibleRows() {
          return Array.prototype.filter.call(table.querySelectorAll('tr[data-route][data-start][data-end]'), function (row) {
            return !row.hidden && row.getAttribute('aria-hidden') !== 'true' && row.offsetParent !== null;
          });
        }
        function refresh() {
          var routes = plan.routes || [];
          var rows = visibleRows();
          var activeRouteIds = {};
          rows.forEach(function (r) { activeRouteIds[r.dataset.route] = true; r.classList.remove('is-now'); });
          var visibleRoutes = routes.filter(function (r) { return activeRouteIds[r.id]; });
          if (!visibleRoutes.length) visibleRoutes = routes;
          var t = now;
          if (date === today && !/^\d{2}:\d{2}$/.test(nowOverride || '')) {
            var np = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).split(':');
            t = Number(np[0]) * 60 + Number(np[1]);
          }
          var route = visibleRoutes[0];
          var state = dayState(route, t, plan.meet && plan.meet.place);
          if (state.kind === 'active') {
            rows.forEach(function (row) {
              if (row.dataset.route === route.id && t >= minutes(row.dataset.start) && t < minutes(row.dataset.end)) row.classList.add('is-now');
            });
          }
          liveText.textContent = state.text;
          gpsButton._target = state.next || state.step || route.steps[route.steps.length - 1];
          gpsButton._route = route;
        }
        refresh();
        window.setInterval(refresh, 60000);

        gpsButton.addEventListener('click', function () {
          gpsResult.textContent = '正在取得位置…';
          if (!navigator.geolocation) { gpsResult.textContent = '目前瀏覽器無法取得位置。若在 LINE 內開啟，請試試「用預設瀏覽器開啟」。'; return; }
          navigator.geolocation.getCurrentPosition(function (position) {
            var here = {lat: position.coords.latitude, lon: position.coords.longitude};
            var places = plan.places || {};
            var nearestName = '';
            var nearestDistance = Infinity;
            Object.keys(places).forEach(function (name) {
              var d = distanceKm(here, places[name]);
              if (d < nearestDistance) { nearestDistance = d; nearestName = name; }
            });
            if (nearestDistance > 5) { gpsResult.textContent = '你不在路線附近。'; return; }
            var targetStep = gpsButton._target;
            var dest = targetStep && places[targetStep.to];
            var html = '你在 ' + nearestName + ' 附近，約 ' + formatDistance(nearestDistance) + '。';
            if (dest) {
              html += ' 到 ' + targetStep.to + ' 還有約 ' + formatDistance(distanceKm(here, dest)) + '（直線）。';
              html += ' <a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&amp;destination=' +
                encodeURIComponent(dest.lat + ',' + dest.lon) + '&amp;travelmode=walking">導航到下一站</a>';
            }
            gpsResult.innerHTML = html;
          }, function () {
            gpsResult.textContent = '無法取得位置，請確認定位權限；若在 LINE 內開啟，請試試「用預設瀏覽器開啟」。';
          }, {enableHighAccuracy: true, timeout: 15000});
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
