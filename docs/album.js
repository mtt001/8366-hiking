(() => {
  const panel = document.querySelector('#pic8366');
  const event = panel.querySelector('select');
  const files = panel.querySelector('input');
  const selection = document.querySelector('#selection');
  const uploadNote = document.querySelector('#upload-note');
  const albumNote = document.querySelector('#album-note');
  const meter = document.querySelector('#transfer');
  const submit = document.querySelector('#save-photo');
  const retry = document.querySelector('#retry-album');
  const gallery = panel.querySelector('.falls-gallery');
  const backend = location.hostname === '127.0.0.1' ? 'http://127.0.0.1:18367' : (panel.dataset.backend || location.origin);
  const albumUrl = () => backend + '/albums/' + event.value;
  let request;
  let pending = [];
  let busy = false;
  let activeAlbum = '';
  const cache = new Map();

  function render(names) {
    const fragment = document.createDocumentFragment();
    for (const name of names) {
      const link = document.createElement('a');
      link.href = albumUrl() + '/' + encodeURIComponent(name);
      const img = document.createElement('img');
      img.alt = event.selectedOptions[0].text + '活動照片';
      img.loading = 'lazy';
      img.src = link.href;
      link.append(img);
      fragment.append(link);
    }
    gallery.replaceChildren(fragment);
  }
  async function refresh() {
    request?.abort();
    const controller = new AbortController();
    request = controller;
    const current = albumUrl();
    if (activeAlbum !== current) {
      render(cache.get(current) || []);
      activeAlbum = current;
    }
    retry.hidden = true;
    albumNote.textContent = cache.has(current) ? '正在確認最新照片…' : '正在讀取活動相簿…';
    gallery.setAttribute('aria-busy','true');
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(current, {signal:controller.signal});
      if (!response.ok) throw Error();
      const names = await response.json();
      if (request !== controller) return;
      if (JSON.stringify(cache.get(current)) !== JSON.stringify(names)) render(names);
      cache.set(current,names);
      albumNote.textContent = names.length ? '相簿共 ' + names.length + ' 張照片' : '相簿還沒有照片，可上傳第一張。';
    } catch {
      if (request !== controller) return;
      albumNote.textContent = cache.has(current) ? '連線暫時中斷，顯示上次讀取的相簿。' : '暫時無法讀取相簿。';
      retry.hidden = false;
    } finally {
      clearTimeout(timer);
      if (request === controller) gallery.setAttribute('aria-busy','false');
    }
  }

  function send(photo, url, position) {
    return new Promise((resolve,reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      xhr.timeout = 120000;
      xhr.setRequestHeader('Content-Type','application/octet-stream');
      meter.hidden = false;
      meter.removeAttribute('value');
      uploadNote.textContent = position + ' · 正在連線…';
      xhr.upload.onprogress = e => {
        if (e.lengthComputable) {
          meter.max = e.total;
          meter.value = e.loaded;
        }
        uploadNote.textContent = position + ' · 正在傳送照片…';
      };
      xhr.upload.onload = () => {
        meter.removeAttribute('value');
        uploadNote.textContent = position + ' · 已送出，正在等候相簿確認儲存…';
      };
      xhr.onload = () => {
        if (xhr.status === 200) return resolve();
        const errors = {413:'單張照片超過大小限制。',415:'相簿無法讀取這個圖片格式。',429:'相簿忙碌中，請稍後重試。'};
        reject(Error(errors[xhr.status] || '相簿暫時無法確認儲存。'));
      };
      xhr.onerror = xhr.ontimeout = () => reject(Error('連線中斷或等候逾時。'));
      xhr.send(photo);
    });
  }
  files.onchange = () => {
    pending = Array.from(files.files);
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
        await send(pending[0],url,'第 '+(total-pending.length+1)+' / '+total+' 張');
        pending.shift();
      }
      uploadNote.textContent = '已儲存 '+total+' 張照片到「'+event.selectedOptions[0].text+'」。';
      files.value = selection.textContent = '';
      submit.textContent = '儲存到活動相簿';
    } catch(e) {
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
  const tab = document.querySelector('[aria-controls="pic8366"]');
  event.onchange = () => {
    history.replaceState(null,'','#photos-'+event.value);
    uploadNote.textContent = '';
    refresh();
    if (typeof updateShare === 'function') updateShare();
  };
  tab.addEventListener('click',()=>{if(!panel.hidden && !busy) refresh()});
  function selectAlbum() {
    const id = location.hash.slice(1);
    if (!busy && ['photos-2026-12-02','photos-2026-12-09'].includes(id)) {
      event.value = id.slice(7);
      tab.click();
      panel.scrollIntoView();
    }
  }
  window.addEventListener('hashchange', selectAlbum);
  document.querySelectorAll('a[href^="#photos-"]').forEach(link => link.addEventListener('click',()=>{if(location.hash===link.hash)selectAlbum()}));
  selectAlbum();
})();

(() => {
  const dialog = document.querySelector('#route-view');
  if (typeof dialog.showModal !== 'function') return;
  const sheet = dialog.querySelector('.map-sheet img');
  const note = document.querySelector('#route-note');
  let generation = 0;
  for (const link of document.querySelectorAll('a.map, a.poster')) {
    link.addEventListener('click', e => {
      if(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const id = ++generation;
      const label = link.getAttribute('aria-label').replace(/^(放大|開啟)/,'');
      document.querySelector('#route-name').textContent = label;
      document.querySelector('#open-original').href = link.href;
      sheet.alt = label;
      sheet.src = link.querySelector('img').currentSrc || link.querySelector('img').src;
      note.textContent = '顯示預覽，正在載入完整路線圖…';
      dialog.showModal();
      dialog.scrollTop = 0;
      const full = new Image();
      full.onload = () => {
        if(id !== generation) return;
        sheet.src = full.src;
        note.textContent = '完整路線圖已載入';
      };
      full.onerror = () => { if(id === generation) note.textContent = '完整圖暫時無法載入，可重開原圖。'; };
      full.src = link.href;
    });
  }
  document.querySelector('#dismiss-map').onclick = () => dialog.close();
  dialog.addEventListener('close',()=>{generation++});
})();
