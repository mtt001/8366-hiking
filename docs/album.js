(() => {
  const panel = document.querySelector('#pic8366');
  const event = panel.querySelector('select');
  // Default to the latest outing on or before today (Taipei); on hike day it is that day's album.
  const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei'}).format(new Date());
  const latestDone = () => {
    const dates = [...event.options].map(option => option.value).sort();
    return dates.filter(date => date.slice(0,10) <= today).pop() || dates[0];
  };
  event.value = latestDone();
  // Opening or reloading the page starts at the top with the default album (owner 2026-12-07),
  // so an old #photos-… address from an earlier visit is dropped.
  if (location.hash.startsWith('#photos-')) history.replaceState(null,'',location.pathname + location.search);
  if (performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') {
    history.scrollRestoration = 'manual';
    window.scrollTo(0, 0);
  }
  let userPicked = false;
  const files = panel.querySelector('input');
  const selection = document.querySelector('#selection');
  const uploadNote = document.querySelector('#upload-note');
  const albumNote = document.querySelector('#album-note');
  const meter = document.querySelector('#transfer');
  const uploadList = document.querySelector('#upload-list');
  const rows = new Map();
  function mark(photo, state, text) {
    const row = rows.get(photo);
    if (!row) return;
    row.dataset.state = state;
    row.querySelector('span').textContent = text;
  }
  function listPhotos(photos) {
    for (const row of rows.values()) URL.revokeObjectURL(row.querySelector('img').src);
    rows.clear();
    uploadList.replaceChildren();
    photos.forEach((photo, index) => {
      const row = document.createElement('li');
      const img = document.createElement('img');
      img.alt = '第 ' + (index + 1) + ' 張';
      img.src = URL.createObjectURL(photo);
      row.append(img, document.createElement('span'));
      rows.set(photo, row);
      uploadList.append(row);
      mark(photo, 'waiting', '等待中');
    });
  }
  const submit = document.querySelector('#save-photo');
  const retry = document.querySelector('#retry-album');
  const gallery = document.querySelector('#drive-gallery');
  const backend = panel.dataset.backend;
  const adminKey = '8366.album.admin.v2';
  const adminPassword = '8366';
  function readAdmin() { try { return localStorage.getItem(adminKey) || ''; } catch { return ''; } }
  function saveAdmin(value) { try { value ? localStorage.setItem(adminKey, value) : localStorage.removeItem(adminKey); } catch {} }
  const adminBox = document.createElement('div');
  adminBox.className = 'admin-login';
  document.querySelector('#album-admin').replaceWith(adminBox);
  function renderAdmin(open = false) {
    if (readAdmin()) {
      adminBox.innerHTML = '<p>目前是 Admin 身份，可以刪除照片。</p><button type="button">退出 Admin</button>';
      adminBox.querySelector('button').onclick = () => { saveAdmin(''); renderAdmin(); };
    } else if (!open) {
      adminBox.innerHTML = '<button type="button">Admin</button>';
      adminBox.querySelector('button').onclick = () => { renderAdmin(true); adminBox.querySelector('input').focus(); };
    } else {
      adminBox.innerHTML = '<form><label>Admin 密碼 <input type="password" inputmode="numeric" autocomplete="off" required></label><button type="submit">確定</button><p role="status"></p></form>';
      adminBox.querySelector('form').onsubmit = e => {
        e.preventDefault();
        const value = adminBox.querySelector('input').value.trim();
        if (value !== adminPassword) { adminBox.querySelector('p').textContent = '密碼不正確'; return; }
        saveAdmin(value);
        renderAdmin();
      };
    }
  }
  renderAdmin();
  const toast = document.createElement('div');
  toast.className = 'admin-toast';
  toast.setAttribute('role','alert');
  toast.hidden = true;
  panel.append(toast);
  let toastTimer;
  // Show each outing under its current Drive folder name (only names in the 8366 yymmdd style).
  if (backend) {
    const labels = new URL(backend);
    labels.searchParams.set('albums','1');
    fetch(labels.href,{credentials:'omit'}).then(response => response.json()).then(({albums, browseOnly: readOnly, counts}) => {
      if (Array.isArray(readOnly)) browseOnly = new Set(readOnly);
      if (counts && typeof counts === 'object') countsReady = true;
      if (counts && typeof counts === 'object') for (const [key, n] of Object.entries(counts)) if (Number.isInteger(n) && !photoCounts.has(key)) photoCounts.set(key, n);
      for (const [date, raw] of Object.entries(albums || {})) {
        if (!/^\d{4}-\d{2}-\d{2}(~\d{1,3})?$/.test(date) || typeof raw !== 'string' || !raw.trim()) continue;
        let option = [...event.options].find(item => item.value === date);
        if (!option) { option = document.createElement('option'); option.value = date; event.append(option); }
        // Keep the corrected HTML label until the original Drive folder is renamed.
        if (date === '2026-12-16' && raw.trim() === '261216 草嶺古道(福隆-望遠坑-啞口-大里)' && option.textContent) continue;
        option.textContent = raw.trim().slice(0,80);
      }
      // 活動照片 pressed before this list arrived points at an older album: move on to the latest one.
      if (wantLatest && location.hash === '#photos-' + event.value) {
        userPicked = false;
        history.replaceState(history.state, '', '#photos-' + latestDone());
      }
      wantLatest = false;
      if (!userPicked) event.value = latestDone();
      showOuting();
      if (activeAlbum) { activeAlbum = ''; refresh(); }
    }).catch(() => {});
  }
  // Albums by year: year buttons on top, that year's outings in a short scrolling list (owner 2026-12-07).
  const years = panel.querySelector('.album-years');
  const list = panel.querySelector('.album-list');
  const albumTitle = panel.querySelector('#album-title');
  let shownYear = '';
  // Albums the owner moved into Drive by hand: members can view and save, not upload or delete.
  let browseOnly = new Set();
  // Photos per album, shown after each name; finished albums with none stand out so the owner refills them.
  const photoCounts = new Map();
  function countBadge(key) {
    const span = document.createElement('span');
    span.className = 'album-count';
    const n = photoCounts.get(key);
    if (n === undefined) return span;
    const empty = n === 0 && key.slice(0,10) <= today;
    span.classList.toggle('empty', empty);
    span.textContent = empty ? '(0) Empty' : '(' + n + ')';
    return span;
  }
  // Totals next to the heading, e.g. 最近活動相簿 (85 本, 共 1,030 張相片).
  const stats = document.createElement('small');
  stats.className = 'album-stats';
  panel.querySelector('h2')?.append(stats);
  let countsReady = false;
  let wantLatest = false;
  function updateStats() {
    if (!countsReady) { stats.textContent = ''; return; }
    const keys = [...event.options].map(option => option.value);
    const known = keys.filter(key => photoCounts.has(key));
    const photos = known.reduce((sum, key) => sum + photoCounts.get(key), 0);
    stats.textContent = ' (' + keys.length + '本' + (known.length ? ', 共 ' + photos.toLocaleString('en-US') + ' 張相片' : '') + ')';
  }
  function setCount(key, n) {
    photoCounts.set(key, n);
    updateStats();
    const old = list.querySelector('button[data-album="' + key + '"] .album-count');
    old?.replaceWith(countBadge(key));
  }
  function tag(text) {
    const small = document.createElement('small');
    small.className = 'album-tag';
    small.textContent = text;
    return small;
  }
  function buildBrowser() {
    const options = [...event.options].sort((a, b) => b.value.localeCompare(a.value));
    const chosen = event.value;
    event.replaceChildren(...options);
    event.value = chosen;
    const all = [...new Set(options.map(option => option.value.slice(0,4)))];
    if (!all.includes(shownYear)) shownYear = event.value.slice(0,4);
    years.replaceChildren(...all.map(year => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = year + ' (' + options.filter(option => option.value.startsWith(year)).length + ')';
      button.setAttribute('aria-pressed', String(year === shownYear));
      button.onclick = () => { shownYear = year; buildBrowser(); };
      return button;
    }));
    list.replaceChildren(...options.filter(option => option.value.startsWith(shownYear)).map(option => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      const date = document.createElement('b');
      date.textContent = option.value.slice(2,10).replaceAll('-','');
      button.dataset.album = option.value;
      const name = document.createElement('span');
      name.textContent = option.textContent.replace(/^\d{6}\s*/,'') + ' ';
      name.append(countBadge(option.value));
      button.append(date, name);
      if (option.value === event.value) button.setAttribute('aria-current','true');
      // Latest finished outing stands out; planned outings (after today) are faded.
      if (option.value === latestDone()) { button.classList.add('latest'); button.append(tag('最近完成')); }
      else if (option.value.slice(0,10) > today) { button.classList.add('upcoming'); button.append(tag('規劃中')); }
      button.onclick = () => {
        userPicked = true;
        if (busy || option.value === event.value) return;
        event.value = option.value;
        event.onchange();
      };
      item.append(button);
      return item;
    }));
    albumTitle.textContent = event.selectedOptions[0]?.textContent || '';
    updateStats();
    // Scroll only the list (not the page) so the chosen album is visible.
    const current = list.querySelector('[aria-current]');
    if (current) {
      const top = current.getBoundingClientRect().top - list.getBoundingClientRect().top;
      if (top < 0 || top + current.offsetHeight > list.clientHeight) list.scrollTop += top - 8;
    }
  }
  function needAdmin() {
    toast.textContent = '🔒 刪除照片,需要 Admin 權限：請先按上方「Admin」輸入密碼。';
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 4000);
    renderAdmin(true);
    adminBox.classList.add('flash');
    setTimeout(() => adminBox.classList.remove('flash'), 1600);
    adminBox.scrollIntoView({behavior:'smooth', block:'center'});
    adminBox.querySelector('input')?.focus({preventScroll:true});
  }
  function albumUrl(date = event.value) {
    if (!backend) return '';
    const url = new URL(backend);
    url.searchParams.set('event', date);
    return url.href;
  }
  let request;
  let pending = [];
  let busy = false;
  let activeAlbum = '';
  const cache = new Map();

  const previews = new Map();
  // SHA-256 filenames of the four published SanDiaoling originals in Drive.
  const publishedNames = new Set([
    'c021f051480ace3eeee68e8c3532609393b1403c0d1a34031a0dcd954dd40260.jpg',
    '247f9c6757d25a56e27f52d359fee03f0844d15269db2a720036fdb4d69cdd6a.jpg',
    'db9066a890e59fc0649168244d2f40b9bc8eeaeee290b354c3586df685c5fb7d.jpg',
    '652d5b8733b4ef9f7e610f9f587a63b90bdae673fca41673e3ccc3f634783fd8.jpg',
  ]);
  const highlights = document.querySelector('#outing-highlights');

  // Keep only a few small previews per outing across reloads in this tab.
  function snapshotKey(url) { return '8366.album.v1.' + url; }
  function restore(url) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(snapshotKey(url)));
      if (!Array.isArray(saved?.names)) return;
      cache.set(url, saved.names);
      for (const [key, src] of saved.thumbs) previews.set(key, src);
    } catch { /* Storage can be disabled. */ }
  }
  function remember(url) {
    const names = cache.get(url);
    if (!names) return;
    const thumbs = [...previews].filter(([key]) => key.startsWith(url + '&photo=')).slice(-8);
    try { sessionStorage.setItem(snapshotKey(url), JSON.stringify({names, thumbs})); } catch {}
  }
  function thumbnail(image) {
    const scale = Math.min(1, 320 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.68);
  }
  let observer;
  let queue = [];
  let loading = 0;

  async function loadPreview({img, url, signal}) {
    try {
      const response = await fetch(url, {credentials:'omit', signal});
      if (!response.ok) throw Error();
      const {src} = await response.json();
      if (!/^data:image\/(jpeg|png|webp|gif);base64,/.test(src)) throw Error();
      img.src = src;
      delete img.dataset.thumb;
      const decoded = new Image();
      decoded.src = src;
      await decoded.decode();
      if (signal.aborted) return;
      if (previews.size >= 8) previews.delete(previews.keys().next().value);
      previews.set(url, thumbnail(decoded));
      remember(activeAlbum);
    } catch {
      if (signal.aborted || !img.isConnected || img.dataset.thumb) return;
      img.alt = '照片未載入，可重試讀取相簿。';
      retry.hidden = false;
    }
  }

  function drain() {
    while (loading < 3 && queue.length) {
      const job = queue.shift();
      if (!job.img.isConnected || job.signal.aborted) continue;
      loading++;
      loadPreview(job).finally(() => {loading--; drain();});
    }
  }

  // Saving photos: phones get the share sheet ("儲存影像" puts them in the photo library);
  // computers download, and Chrome/Edge can write a whole album into a folder the member picks.
  const phone = matchMedia('(pointer: coarse)').matches;
  const saveOne = document.querySelector('#view-save');
  const saveAll = document.querySelector('#save-all');
  saveOne.textContent = phone ? '⬇ 存相簿' : '⬇ 下載';
  saveOne.setAttribute('aria-label', phone ? '存到手機相簿' : '下載這張照片');
  function photoFile(src, number) {
    const bytes = atob(src.slice(src.indexOf(',') + 1));
    const data = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) data[i] = bytes.charCodeAt(i);
    const prefix = (event.selectedOptions[0].text.match(/^\d{6}/) || [event.value])[0];
    const type = src.slice(5, src.indexOf(';'));
    const ext = {'image/png':'.png','image/webp':'.webp','image/gif':'.gif'}[type] || '.jpg';
    return new File([data], prefix + '-' + String(number).padStart(2,'0') + ext, {type});
  }
  function download(file) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }
  async function shareFiles(files) {
    try { await navigator.share({files}); return true; }
    catch (error) { return error?.name === 'AbortError' ? false : null; }
  }
  const canShare = files => phone && navigator.canShare?.({files});
  let viewing = null;
  function openAlbumPhoto(card) {
    const dialog = document.querySelector('#route-view');
    if (!dialog || typeof dialog.showModal !== 'function') return;
    const cards = [...gallery.querySelectorAll('.album-photo:not(.deleting)')];
    const index = cards.indexOf(card);
    if (index < 0) return;
    viewing = card;
    const img = card.querySelector('img');
    const sheet = dialog.querySelector('.map-sheet img');
    const note = document.querySelector('#route-note');
    document.querySelector('#route-name').textContent = event.selectedOptions[0].text;
    document.querySelector('#open-original').hidden = true;
    sheet.classList.remove('zoomed');
    sheet.alt = img.alt;
    const fetchPhoto = photo => {
      if (photo.getAttribute('src') && !photo.dataset.thumb) return Promise.resolve();
      observer?.unobserve(photo);
      return loadPreview({img:photo, url:photo.dataset.preview, signal:request.signal});
    };
    const ready = '';
    if (img.getAttribute('src') && !img.dataset.thumb) {
      sheet.src = img.src;
      note.textContent = ready;
    } else {
      if (img.getAttribute('src')) sheet.src = img.src; else sheet.removeAttribute('src');
      note.textContent = '清晰照片載入中…';
      fetchPhoto(img).then(() => {
        if (viewing !== card) return;
        if (img.getAttribute('src') && !img.dataset.thumb) { sheet.src = img.src; note.textContent = ready; }
        else note.textContent = '清晰照片暫時無法載入。';
      });
    }
    const next = cards[index + 1]?.querySelector('img');
    if (next) fetchPhoto(next);
    window.setViewerNav?.({index, total:cards.length, go:i => openAlbumPhoto(cards[i])});
    saveOne.hidden = false;
    saveOne.onclick = async () => {
      if (!img.getAttribute('src') || img.dataset.thumb) { note.textContent = '清晰照片載入中，請稍候再存。'; return; }
      const file = photoFile(img.src, index + 1);
      if (canShare([file])) {
        const shared = await shareFiles([file]);
        if (shared === null) download(file);
      } else download(file);
    };
    if (!dialog.open) dialog.showModal();
    sheet.parentElement.scrollTop = 0;
  }

  function render(names) {
    // Before the first answer the list is only a blank placeholder, not an empty album.
    if (cache.has(albumUrl())) setCount(event.value, names.length);
    observer?.disconnect();
    queue = [];
    const signal = request.signal;
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const img = entry.target;
        if (!entry.isIntersecting || !img.isConnected) continue;
        observer.unobserve(img);
        queue.push({img, url:img.dataset.preview, signal});
      }
      drain();
    }, {rootMargin:'350px'});
    const fragment = document.createDocumentFragment();
    for (const name of names) {
      if (!highlights.hidden && publishedNames.has(name)) continue;
      const url = new URL(albumUrl());
      url.searchParams.set('photo', name);
      const card = document.createElement('div');
      card.className = 'album-photo';
      card.dataset.name = name;
      const link = document.createElement('a');
      link.href = '#';
      link.setAttribute('aria-label','看大圖：' + event.selectedOptions[0].text + '活動照片');
      const img = document.createElement('img');
      img.style.minHeight = '90px';
      img.alt = event.selectedOptions[0].text + '活動照片';
      img.dataset.preview = url.href;
      link.append(img);
      link.addEventListener('click', e => { e.preventDefault(); openAlbumPhoto(card); });
      card.append(link);
      if (!browseOnly.has(event.value)) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'album-delete';
        remove.textContent = '🗑';
        remove.setAttribute('aria-label','刪除這張照片');
        remove.onclick = () => {
          if (!readAdmin()) { needAdmin(); return; }
          if (remove.dataset.armed) { clearTimeout(remove.timer); deletePhoto(name, remove); return; }
          remove.dataset.armed = '1';
          remove.textContent = '確定刪除？';
          remove.classList.add('armed');
          remove.timer = setTimeout(() => { delete remove.dataset.armed; remove.textContent = '🗑'; remove.classList.remove('armed'); }, 5000);
        };
        card.append(remove);
      }
      fragment.append(card);
      // A saved thumbnail shows at once; the sharp 1600px preview replaces it when it scrolls into view.
      if (previews.has(url.href)) { img.src = previews.get(url.href); img.dataset.thumb = '1'; }
      observer.observe(img);
    }
    gallery.replaceChildren(fragment);
  }
  async function deletePhoto(name, button) {
    const card = button?.closest('.album-photo');
    if (button) { button.disabled = true; button.textContent = '刪除中…'; }
    card?.classList.add('deleting');
    const token = readAdmin();
    if (!token) {
      albumNote.textContent = '刪除照片,需要 Admin 權限：請先按上方「Admin」輸入密碼。';
      if (button) { button.disabled = false; delete button.dataset.armed; button.classList.remove('armed'); button.textContent = '🗑'; }
      return;
    }
    const url = new URL(albumUrl());
    url.searchParams.set('action','delete');
    url.searchParams.set('photo',name);
    albumNote.textContent = '正在刪除照片…';
    try {
      const response = await fetch(url.href,{method:'POST',body:token,headers:{'Content-Type':'text/plain'},credentials:'omit'});
      const result = await response.json();
      if (result.error === '沒有刪除權限') { saveAdmin(''); renderAdmin(); throw Error('Admin 密碼已變更，請重新按「Admin」輸入。'); }
      if (!response.ok || result.deleted !== name) throw Error(result.error || '相簿暫時無法確認刪除。');
      const current = albumUrl();
      const names = (cache.get(current) || []).filter(item => item !== name);
      cache.set(current, names);
      const photoUrl = new URL(current);
      photoUrl.searchParams.set('photo', name);
      previews.delete(photoUrl.href);
      if (warmList?.url === current) warmList = null;
      remember(current);
      card?.remove();
      albumNote.textContent = '已刪除 · 相簿共 ' + names.length + ' 張照片'; resetSaveAll(); setCount(event.value, names.length);
    } catch (error) {
      card?.classList.remove('deleting');
      albumNote.textContent = '無法刪除：' + (error.message || '請稍後重試。');
      if (button) { button.disabled = false; delete button.dataset.armed; button.classList.remove('armed'); button.textContent = '🗑'; }
    }
  }
  async function readNames(url, signal) {
    const response = await fetch(url, {credentials:'omit', signal});
    if (!response.ok) throw Error();
    const {names} = await response.json();
    if (!Array.isArray(names)) throw Error();
    return names;
  }

  let warmList;
  function preloadRecentAlbum() {
    const connection = navigator.connection;
    if (request || document.hidden || connection?.saveData || /2g/.test(connection?.effectiveType)) return;
    // Warm the default (latest) album so it opens fast.
    const url = albumUrl(event.value);
    if (!url) return;
    for (const img of highlights.querySelectorAll('img')) {
      img.fetchPriority = 'low';
      img.loading = 'eager';
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const names = readNames(url, controller.signal).catch(() => null).finally(() => clearTimeout(timer));
    warmList = {url, names, started:Date.now()};
  }
  window.addEventListener('load', () => {
    if ('requestIdleCallback' in window) requestIdleCallback(preloadRecentAlbum, {timeout:1500});
    else setTimeout(preloadRecentAlbum, 300);
  }, {once:true});

  async function refresh() {
    if (!backend) {
      albumNote.textContent = '活動相簿正在設定中。';
      submit.disabled = files.disabled = true;
      return;
    }
    request?.abort();
    const controller = new AbortController();
    request = controller;
    const current = albumUrl();
    highlights.hidden = true; // one grid for every outing (owner 2026-12-07)
    if (!cache.has(current)) restore(current);
    if (activeAlbum !== current) {
      render(cache.get(current) || []);
      activeAlbum = current;
    }
    retry.hidden = true;
    albumNote.textContent = cache.has(current) ? '正在確認最新照片…' : '正在讀取活動相簿…';
    gallery.setAttribute('aria-busy','true');
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      let names;
      if (warmList?.url === current && Date.now() - warmList.started < 30000) {
        const warm = warmList;
        warmList = null;
        names = await warm.names;
      }
      if (controller.signal.aborted) return;
      if (!names) names = await readNames(current, controller.signal);
      if (request !== controller) return;
      cache.set(current,names);
      render(names);
      remember(current);
      const total = highlights.hidden ? names.length : new Set([...publishedNames, ...names]).size;
      albumNote.textContent = total ? '相簿共 ' + total + ' 張照片' : '相簿還沒有照片，可上傳第一張。';
      resetSaveAll();
    } catch {
      if (request !== controller) return;
      albumNote.textContent = cache.has(current) ? '連線暫時中斷，顯示上次讀取的相簿。' : '暫時無法讀取相簿。';
      retry.hidden = false;
    } finally {
      clearTimeout(timer);
      if (request === controller) gallery.setAttribute('aria-busy','false');
    }
  }


  // "全部下載": phones prepare every photo first, then a second tap opens the share sheet
  // (iOS only allows the sheet straight from a tap).
  let prepared = null;
  function resetSaveAll() {
    prepared = null;
    const count = (cache.get(albumUrl()) || []).length;
    saveAll.hidden = !count;
    saveAll.disabled = false;
    saveAll.textContent = phone ? '⬇ 全部存到手機（' + count + ' 張）' : '⬇ 下載全部照片（' + count + ' 張）';
  }
  async function fullSrc(name) {
    const card = [...gallery.querySelectorAll('.album-photo')].find(item => item.dataset.name === name);
    const img = card?.querySelector('img');
    if (img?.getAttribute('src') && !img.dataset.thumb) return img.src;
    const url = new URL(albumUrl());
    url.searchParams.set('photo', name);
    const response = await fetch(url, {credentials:'omit'});
    const {src} = await response.json();
    if (!/^data:image\/(jpeg|png|webp|gif);base64,/.test(src || '')) throw Error();
    return src;
  }
  async function collect(names) {
    const files = [];
    for (const [i, name] of names.entries()) {
      saveAll.textContent = '準備中… ' + (i + 1) + ' / ' + names.length;
      files.push(photoFile(await fullSrc(name), i + 1));
    }
    return files;
  }
  saveAll.onclick = async () => {
    const album = albumUrl();
    const names = cache.get(album) || [];
    if (!names.length) return;
    if (prepared?.album === album) {
      const shared = await shareFiles(prepared.files);
      if (shared === null) prepared.files.forEach(download);
      if (shared !== false) { albumNote.textContent = '已交給手機儲存 ' + prepared.files.length + ' 張照片。'; resetSaveAll(); }
      return;
    }
    let folder = null;
    if (!phone && window.showDirectoryPicker) {
      try { folder = await showDirectoryPicker({mode:'readwrite'}); }
      catch { return; }
    }
    saveAll.disabled = true;
    try {
      const files = await collect(names);
      if (albumUrl() !== album) return;
      if (folder) {
        for (const file of files) {
          const writer = await (await folder.getFileHandle(file.name, {create:true})).createWritable();
          await writer.write(file);
          await writer.close();
        }
        albumNote.textContent = '已存 ' + files.length + ' 張照片到「' + folder.name + '」資料夾。';
        resetSaveAll();
      } else if (canShare(files)) {
        prepared = {album, files};
        saveAll.disabled = false;
        saveAll.textContent = '✓ 已準備好，點這裡存 ' + files.length + ' 張到手機';
      } else {
        for (const file of files) { download(file); await new Promise(done => setTimeout(done, 400)); }
        albumNote.textContent = '已下載 ' + files.length + ' 張照片。';
        resetSaveAll();
      }
    } catch {
      albumNote.textContent = '下載照片時連線中斷，請再試一次。';
      resetSaveAll();
    }
  };

  async function send(photo, url, position, done) {
    meter.hidden = false;
    meter.value = done + 0.1;
    mark(photo, 'sending', '準備中…');
    uploadNote.textContent = position + ' · 正在準備照片…';
    const objectUrl = URL.createObjectURL(photo);
    let encoded;
    try {
      const image = new Image();
      image.src = objectUrl;
      await image.decode();
      const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      encoded = canvas.toDataURL('image/jpeg', 0.82).split(',')[1];
    } catch {
      throw Error('無法讀取照片，請選擇手機可預覽的圖片。');
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
    meter.value = done + 0.3;
    mark(photo, 'sending', '上傳中…');
    uploadNote.textContent = position + ' · 正在上傳，請保持此頁開啟…';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120000);
    try {
      const response = await fetch(url, {
        method:'POST', body:encoded, credentials:'omit', signal:controller.signal
      });
      const result = await response.json();
      if (!response.ok || !/^[a-f0-9]{64}\.jpg$/.test(result.name)) {
        throw Error(result.error || '相簿暫時無法確認儲存。');
      }
    } finally {
      clearTimeout(timer);
    }
  }
  files.onchange = () => {
    pending = Array.from(files.files);
    listPhotos(pending.length <= 30 ? pending : []);
    const large = pending.some(file => file.size > 15*1024*1024);
    submit.disabled = !pending.length || large;
    submit.textContent = '儲存到活動相簿';
    uploadNote.textContent = '';
    selection.textContent = large ? '其中有照片超過 15 MB，請重新選取。' : pending.length ? '已選 '+pending.length+' 張 · '+(pending.reduce((sum,p)=>sum+p.size,0)/1048576).toFixed(1)+' MB' : '';
  };
  submit.onclick = async () => {
    if (busy || !pending.length) return;
    busy = true;
    submit.disabled = event.disabled = files.disabled = true;
    const total = pending.length;
    const url = albumUrl();
    try {
      while (pending.length) {
        const done = total - pending.length;
        meter.max = total;
        await send(pending[0],url,'第 '+(done+1)+' / '+total+' 張',done);
        mark(pending[0], 'done', '✓ 已儲存');
        meter.value = done + 1;
        pending.shift();
      }
      uploadNote.textContent = '已儲存 '+total+' 張照片到「'+event.selectedOptions[0].text+'」。';
      files.value = selection.textContent = '';
      submit.textContent = '儲存到活動相簿';
    } catch(e) {
      mark(pending[0], 'failed', '未完成');
      uploadNote.textContent = e.message+' 已確認 '+(total-pending.length)+' 張，剩餘 '+pending.length+' 張已保留。';
      submit.textContent = '重試剩餘照片';
    } finally {
      busy = event.disabled = files.disabled = false;
      submit.disabled = !pending.length;
      meter.hidden = true;
      refresh();
    }
  };
  retry.onclick = refresh;
  // Hikingbook track map per outing (embed pages stay in the browser instead of the app).
  const tracks = {
    '2026-12-02': 'https://zh-tw.hikingbook.net/hikes/embed/2026-12-02-%E4%B8%89%E8%B2%82%E5%B6%BA%E6%AD%A5%E9%81%93-01a23562',
  };
  const track = document.querySelector('#album-track');
  const uploadLink = document.querySelector('.hero-links a[href^="#photos-"]');
  uploadLink?.addEventListener('click', () => { wantLatest = !countsReady; });
  function showOuting() {
    buildBrowser();
    panel.querySelector('.album-upload').hidden = browseOnly.has(event.value);
    track.hidden = !tracks[event.value];
    if (tracks[event.value]) track.href = tracks[event.value];
    if (uploadLink) uploadLink.href = '#photos-' + event.value;
  }
  showOuting();
  event.onchange = () => {
    uploadNote.textContent = '';
    showOuting();
    refresh();
    if (typeof updateShare === 'function') updateShare();
  };
  function selectAlbum() {
    const id = location.hash.slice(1);
    if (!busy && id.startsWith('photos-') && [...event.options].some(option => option.value === id.slice(7))) {
      userPicked = true;
      if (event.value !== id.slice(7) || !activeAlbum) { event.value = id.slice(7); shownYear = ''; showOuting(); refresh(); }
      panel.scrollIntoView();
      return true;
    }
    return false;
  }
  window.addEventListener('hashchange', selectAlbum);
  document.querySelectorAll('a[href^="#photos-"]').forEach(link => link.addEventListener('click',()=>{if(location.hash===link.hash)selectAlbum()}));
  // The latest outing's album is open by default; load it when it comes near the screen.
  if (!selectAlbum()) {
    if ('IntersectionObserver' in window) {
      const near = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        near.disconnect();
        if (!activeAlbum && !busy) refresh();
      }, {rootMargin:'600px'});
      near.observe(panel);
    } else refresh();
  }
})();

(() => {
  const dialog = document.querySelector('#route-view');
  if (typeof dialog.showModal !== 'function') return;
  const sheet = dialog.querySelector('.map-sheet img');
  const note = document.querySelector('#route-note');
  let generation = 0;
  const navBar = dialog.querySelector('.viewer-nav');
  const prevButton = dialog.querySelector('#view-prev');
  const nextButton = dialog.querySelector('#view-next');
  const counter = dialog.querySelector('#view-count');
  let nav = null;
  // The original opens inside this viewer: a home-screen app has no back button on a bare image.
  const original = dialog.querySelector('#open-original');
  function showOriginal(on) {
    sheet.classList.remove('zoomed');
    sheet.classList.toggle('original', on);
    original.textContent = on ? '縮小看全圖' : '看原圖';
    sheet.parentElement.scrollTop = 0;
  }
  original.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    showOriginal(!sheet.classList.contains('original'));
  });
  window.setViewerNav = value => {
    nav = value;
    navBar.hidden = !nav || nav.total < 2;
    if (!nav) return;
    counter.textContent = `${nav.index + 1} / ${nav.total}`;
    prevButton.disabled = nav.index === 0;
    nextButton.disabled = nav.index === nav.total - 1;
  };
  const go = step => {
    if (!nav) return;
    const target = nav.index + step;
    if (target >= 0 && target < nav.total) nav.go(target);
  };
  prevButton.onclick = () => go(-1);
  nextButton.onclick = () => go(1);
  dialog.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
  });
  let touch = null;
  const sheetBox = sheet.parentElement;
  sheetBox.addEventListener('touchstart', e => {
    touch = e.touches.length === 1 && !sheet.classList.contains('zoomed') ? {x:e.touches[0].clientX, y:e.touches[0].clientY} : null;
  }, {passive:true});
  sheetBox.addEventListener('touchend', e => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.x, dy = e.changedTouches[0].clientY - touch.y;
    touch = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  }, {passive:true});
  function openLink(link) {
      const id = ++generation;
      const label = (link.getAttribute('aria-label') || link.textContent.replace('↗','').trim()).replace(/^(放大|開啟|看大圖：)/,'');
      document.querySelector('#route-name').textContent = label;
      original.hidden = false;
      document.querySelector('#view-save').hidden = true;
      original.href = link.href;
      sheet.alt = label;
      showOriginal(false);
      dialog.classList.toggle('art', link.classList.contains('art-peek'));
      const preview = link.querySelector('img');
      sheet.src = preview ? preview.currentSrc || preview.src : link.href;
      note.textContent = '顯示預覽，正在載入完整圖…';
      const group = link.closest('.falls-gallery');
      const siblings = group ? [...group.querySelectorAll('a')] : [link];
      // A single plan image fills the screen with only an ✕ on it, so screenshots stay clean.
      const plain = siblings.length < 2 && !link.classList.contains('art-peek');
      dialog.classList.toggle('plain', plain);
      if (plain) showOriginal(true);
      window.setViewerNav({index:siblings.indexOf(link), total:siblings.length, go:i => openLink(siblings[i])});
      if (!dialog.open) dialog.showModal();
      sheet.parentElement.scrollTop = 0;
      const full = new Image();
      full.onload = () => {
        if(id !== generation) return;
        sheet.src = full.src;
        note.textContent = link.dataset.note || '完整圖已載入 · 點圖可放大';
      };
      full.onerror = () => { if(id === generation) { dialog.classList.remove('plain'); note.textContent = '完整圖暫時無法載入，請關閉後再開一次。'; } };
      full.src = link.href;
  }
  for (const link of document.querySelectorAll('a.map, a.poster, .ideas a[href^="plans/"], .falls-gallery a, .plan-links a[href*=".png"]')) {
    link.addEventListener('click', e => {
      if(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      openLink(link);
    });
  }
  sheet.addEventListener('click', e => {
    const box = sheet.parentElement, x = e.offsetX / sheet.clientWidth, y = e.offsetY / sheet.clientHeight;
    const zoomed = sheet.classList.toggle('zoomed');
    if (zoomed) {
      box.scrollLeft = x * sheet.clientWidth - box.clientWidth / 2;
      box.scrollTop = y * sheet.clientHeight - box.clientHeight / 2;
    }
  });
  document.querySelector('#dismiss-map').onclick = () => dialog.close();
  dialog.addEventListener('close',()=>{generation++; showOriginal(false); dialog.classList.remove('plain'); window.setViewerNav(null);});
})();
