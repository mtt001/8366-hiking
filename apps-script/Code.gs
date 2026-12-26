const events = {'2026-12-02': '261202 三貂嶺步道,三瀑連走(合谷,摩天,枇杷洞）', '2026-12-09': '261209 淡江大橋, 八里水岸,輕舟淡水', '2026-12-16': '261216 桃林鐵道/虎頭山'};
const photoName = /^[a-f0-9]{64}\.jpg$/;
// Photos the owner puts into an album folder by hand (e.g. 260224-01.jpg from a LINE album).
// sha256 of the owner's album admin key (key itself kept outside the repo).
const adminKeyHash = 'c561f37d9e7fa731b48ba47849bcdba65c245733e56fb6f16743d63facf2d452';
// sha256 of the shared group Admin password (owner choice 2026-12-07: any member who knows it may delete).
const groupPasswordHash = '3269656aff282ecbab7813b8f2c84adf2bfa0fe2b25a144cd6196f82a63d82fc';

// Run once from the editor as the owner. Only create app-owned folders.
function setupAlbums() {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const properties = PropertiesService.getScriptProperties();
    function ensureFolder(key, name, parent) {
      let id = properties.getProperty(key);
      if (!id) {
        const metadata = {name, mimeType:'application/vnd.google-apps.folder'};
        if (parent) metadata.parents = [parent];
        id = Drive.Files.create(metadata).id;
        properties.setProperty(key, id);
      }
      return id;
    }
    const root = ensureFolder('root', '8366 健行出發！活動相簿');
    for (const [date, title] of Object.entries(events)) ensureFolder(date, title, root);
  } finally { lock.releaseLock(); }
}
// Every folder under the album root is an album (owner 2026-12-07), keyed 20yy-mm-dd from a yymmdd
// name prefix, else from the folder's creation date; a second album on the same date gets ~2, ~3 ...
function albumFolders_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('albumFolders');
  if (hit) return JSON.parse(hit);
  const properties = PropertiesService.getScriptProperties();
  const root = properties.getProperty('root');
  const found = {};
  if (!root) return found;
  const own = {};
  for (const date of Object.keys(events)) { const id = properties.getProperty(date); if (id) own[id] = date; }
  const all = [];
  let pageToken;
  do {
    const page = Drive.Files.list({q:"'" + root + "' in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder'",fields:'nextPageToken,files(id,name,createdTime)',orderBy:'createdTime',pageSize:200,pageToken});
    all.push(...(page.files || []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  // The app's own outing folders keep their dates; others take the next free key.
  all.sort((a, b) => (own[b.id] ? 1 : 0) - (own[a.id] ? 1 : 0));
  {
    for (const file of all) {
      const m = /^(\d{2})(\d{2})(\d{2})/.exec(file.name.trim());
      let date = own[file.id] || (m && '20' + m[1] + '-' + m[2] + '-' + m[3]);
      if (!date || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date)) date = Utilities.formatDate(new Date(file.createdTime),'Asia/Taipei','yyyy-MM-dd');
      let key = date;
      for (let n = 2; found[key]; n++) key = date + '~' + n;
      found[key] = {id:file.id, name:file.name.trim(), own:!!own[file.id]};
    }
  }
  try { cache.put('albumFolders', JSON.stringify(found), 300); } catch {}
  return found;
}
function folder_(event) {
  if (!Object.prototype.hasOwnProperty.call(events,event)) {
    const album = /^\d{4}-\d{2}-\d{2}(~\d{1,3})?$/.test(event || '') && albumFolders_()[event];
    if (!album) throw Error('未知活動');
    return album.id;
  }
  const properties = PropertiesService.getScriptProperties();
  let id = properties.getProperty(event);
  if (id) return id;
  // A newly listed outing gets its folder the first time anyone opens it.
  const root = properties.getProperty('root');
  if (!root) throw Error('相簿尚未設定');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    id = properties.getProperty(event);
    if (!id) {
      id = Drive.Files.create({name:events[event], mimeType:'application/vnd.google-apps.folder', parents:[root]}).id;
      properties.setProperty(event, id);
    }
    return id;
  } finally { lock.releaseLock(); }
}
function files_(folder) {
  const files = [];
  let pageToken;
  do {
    // Any image the owner drops into a folder counts (HEIC, PNG, any file name).
    const page = Drive.Files.list({q:"'" + folder + "' in parents and trashed = false and mimeType contains 'image/'",fields:'nextPageToken,files(id,name,mimeType)',pageSize:100,pageToken});
    files.push(...(page.files || []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return files.filter(file => file.name && file.name.length <= 200);
}
// Photo count per album for the album list. A few Drive queries cover all folders; cached briefly.
function photoCounts_(folders) {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('albumCounts');
  if (hit) return JSON.parse(hit);
  const ids = [...new Set(Object.values(folders).filter(Boolean))];
  const perFolder = {};
  for (let i = 0; i < ids.length; i += 30) {
    const chunk = ids.slice(i, i + 30);
    let pageToken;
    do {
      const page = Drive.Files.list({q:'(' + chunk.map(id => "'" + id + "' in parents").join(' or ') + ") and trashed = false and mimeType contains 'image/'",fields:'nextPageToken,files(name,parents)',pageSize:1000,pageToken});
      for (const file of page.files || []) {
        if (!file.name || file.name.length > 200) continue;
        for (const parent of file.parents || []) if (chunk.includes(parent)) perFolder[parent] = (perFolder[parent] || 0) + 1;
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
  }
  // Drive now and then leaves a whole folder out of a combined query, so ask again before calling an album empty.
  for (const id of ids) if (!perFolder[id]) perFolder[id] = files_(id).length;
  const counts = {};
  for (const [date, id] of Object.entries(folders)) counts[date] = id ? perFolder[id] || 0 : 0;
  try { cache.put('albumCounts', JSON.stringify(counts), 300); } catch {}
  return counts;
}
function ownerPreview_(file) {
  // Hand-placed photos have no stored preview: use Drive's resized thumbnail, so large or HEIC photos still show.
  try {
    const link = Drive.Files.get(file.id,{fields:'thumbnailLink'}).thumbnailLink;
    if (link) {
      const response = UrlFetchApp.fetch(link.replace(/=s\d+$/,'') + '=s1600',{headers:{Authorization:'Bearer ' + ScriptApp.getOAuthToken()},muteHttpExceptions:true});
      const blob = response.getBlob();
      const type = blob.getContentType();
      if (response.getResponseCode() === 200 && /^image\/(jpeg|png|webp|gif)$/.test(type)) return 'data:' + type + ';base64,' + Utilities.base64Encode(blob.getBytes());
    }
  } catch {}
  // No thumbnail yet (new upload): send the file itself if a browser can show it.
  if (!/^image\/(jpeg|png|webp|gif)$/.test(file.mimeType)) return '';
  const blob = DriveApp.getFileById(file.id).getBlob();
  if (blob.getBytes().length > 8000000) return '';
  return 'data:' + file.mimeType + ';base64,' + Utilities.base64Encode(blob.getBytes());
}
// Every album accepts uploads (owner 2026-12-07); the full Drive scope can write into hand-made folders too.
function ownFolder_(event) {
  return folder_(event);
}
function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
function sha256_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value,Utilities.Charset.UTF_8).map(b => ('0'+(b&255).toString(16)).slice(-2)).join('');
}
function sameHash_(a,b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== 64 || b.length !== 64) return false;
  let diff = 0;
  for (let i=0;i<64;i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function makeAdminKey() {
  const key = Utilities.getUuid() + Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperty('ADMIN_KEY_HASH',sha256_(key));
  Logger.log('相簿管理員金鑰（只顯示這一次，請立即保存）：' + key);
}
function authorizeFetch() {
  // Run once from the editor to grant the fetch permission used for Drive thumbnails.
  Logger.log('縮圖權限 OK：' + UrlFetchApp.fetch('https://www.google.com/generate_204',{muteHttpExceptions:true}).getResponseCode());
}
function showAlbumFolders() {
  const properties = PropertiesService.getScriptProperties();
  const root = properties.getProperty('root');
  if (root) Logger.log('根資料夾：https://drive.google.com/drive/folders/' + root);
  for (const date of Object.keys(events)) {
    const id = properties.getProperty(date);
    if (id) Logger.log(date + ' 活動資料夾：https://drive.google.com/drive/folders/' + id);
  }
}
// Positions the hikers choose to share for one outing (owner 2026-12-25). Only each phone's newest point is
// kept; it disappears 24 hours after its fix, and stopping the share deletes it. MT needs the Admin password;
// other members share without one and get the next free number. Phone ids are never sent back to viewers.
function teamKey_(event) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(event)) return '';
  const day = 86400000, today = Date.parse(Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd')), at = Date.parse(event);
  // The day after still counts, so a position can last its full 12 hours past midnight.
  return at >= today - day && at <= today + 21 * day ? 'team:' + event : '';
}
function teamRead_(key) {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(key)) || {}; } catch { return {}; }
}
// Sharing lasts 12 hours from the first press, however often the phone updates.
function teamUntil_(m) { return m && m.at ? (m.from || m.at) + 12 * 3600000 : 0; }
function teamView_(members) {
  return Object.keys(members).map(id => members[id]).filter(m => Date.now() < teamUntil_(m))
    .sort((a, b) => a.n - b.n).map(m => ({n:m.n, lat:m.lat, lon:m.lon, acc:m.acc, at:m.at, until:teamUntil_(m)}));
}
function teamGet_(event) {
  const key = teamKey_(event);
  return json_({team:key ? teamView_(teamRead_(key)) : [], now:Date.now()});
}
function teamPost_(e) {
  const key = teamKey_(e.parameter.leader);
  const text = e.postData && e.postData.contents || '';
  if (!key) return json_({error:'這次活動還不能分享位置'});
  if (text.length > 500) return json_({error:'資料不正確'});
  let data;
  try { data = JSON.parse(text) || {}; } catch { return json_({error:'資料不正確'}); }
  const id = data.id || 'mt';
  if (id === 'mt') {
    if (!sameHash_(sha256_(String(data.password || '')), groupPasswordHash)) return json_({error:'密碼不正確'});
  } else if (!/^[a-f0-9]{16}$/.test(id)) return json_({error:'資料不正確'});
  const ok = (value, limit) => typeof value === 'number' && isFinite(value) && Math.abs(value) <= limit;
  if (!data.stop && (!ok(data.lat, 90) || !ok(data.lon, 180) || !ok(data.at, 1e14))) return json_({error:'資料不正確'});
  const properties = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const members = teamRead_(key);
    if (data.stop) {
      // The number stays with the phone while others still share; once nobody does, numbering starts over.
      if (members[id]) members[id] = {n:members[id].n};
      if (!teamView_(members).length) { properties.deleteProperty(key); return json_({stopped:true, n:null, team:[], now:Date.now()}); }
    } else {
      if (!members[id] && Object.keys(members).length >= 40) return json_({error:'分享人數已滿'});
      const n = members[id] ? members[id].n : id === 'mt' ? 0 : 1 + Object.keys(members).reduce((max, k) => Math.max(max, members[k].n), 0);
      const round = value => Math.round(value * 1e5) / 1e5;
      const from = teamUntil_(members[id]) > Date.now() ? members[id].from || members[id].at : Date.now();
      members[id] = {n, from, lat:round(data.lat), lon:round(data.lon), acc:ok(data.acc, 1e6) ? Math.round(data.acc) : null, at:Math.min(data.at, Date.now())};
      for (const old of properties.getKeys()) if (old === 'leader' || (old.startsWith('team:') && !teamKey_(old.slice(5)))) properties.deleteProperty(old);
    }
    // Once nobody is sharing, numbering starts over.
    if (Object.keys(members).some(k => members[k].at)) properties.setProperty(key, JSON.stringify(members)); else properties.deleteProperty(key);
    return json_({saved:!data.stop, stopped:!!data.stop, n:members[id] ? members[id].n : null, until:teamUntil_(members[id]) || null, team:teamView_(members), now:Date.now()});
  } finally { lock.releaseLock(); }
}
function doGet(e) {
  if (e.parameter.leader) return teamGet_(e.parameter.leader);
  if (e.parameter.albums) {
    // Menu labels follow the Drive folder names, so renaming a folder renames the album.
    const albums = {}, folders = {}, browseOnly = [];
    for (const [date, title] of Object.entries(events)) { albums[date] = title; folders[date] = PropertiesService.getScriptProperties().getProperty(date) || ''; }
    for (const [date, album] of Object.entries(albumFolders_())) {
      albums[date] = album.name; folders[date] = album.id;
    }
    let counts = {};
    try { counts = photoCounts_(folders); } catch {}
    return json_({albums, folders, browseOnly, counts});
  }
  const files = files_(folder_(e.parameter.event));
  if (!e.parameter.photo) return json_({names:files.map(file => file.name).sort()});
  const file = files.find(file => file.name === e.parameter.photo);
  if (!file) return json_({error:'找不到照片'});
  const preview = photoName.test(file.name) && previewFile_(folder_(e.parameter.event), file.name);
  if (!preview) {
    const src = ownerPreview_(file);
    return json_(src ? {src} : {error:'這張照片還在處理中，請稍後再看'});
  }
  const data = Drive.Files.get(preview.id,{alt:'media'});
  return json_({src:data.src});
}
function previewFile_(folder, name) {
  // name comes from a server digest or the folder's validated JPEG listing.
  const query = "'" + folder + "' in parents and trashed = false and name = '" + name + ".json'";
  return (Drive.Files.list({q:query,fields:'files(id)',pageSize:1}).files || [])[0];
}
function doPost(e) {
  if (e.parameter.leader) return teamPost_(e);
  // Uploads and deletes change the album list's photo counts.
  CacheService.getScriptCache().remove('albumCounts');
  let folder;
  try { folder = ownFolder_(e.parameter.event); } catch (error) { return json_({error:error.message}); }
  if (e.parameter.action === 'delete') {
    const name = e.parameter.photo || '';
    const token = e.postData && e.postData.contents || '';
    if (!photoName.test(name)) return json_({error:'找不到照片'});
    if (token.length > 200) return json_({error:'沒有刪除權限'});
    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      const file = files_(folder).find(item => item.name === name);
      if (!file) return json_({error:'找不到照片'});
      const preview = previewFile_(folder,name);
      let owner = '';
      if (preview) {
        try { owner = Drive.Files.get(preview.id,{alt:'media'}).owner || ''; } catch {}
      }
      const digest = sha256_(token);
      const admin = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY_HASH') || '';
      if (!sameHash_(digest,owner) && !sameHash_(digest,admin) && !sameHash_(digest,adminKeyHash) && !sameHash_(digest,groupPasswordHash)) return json_({error:'沒有刪除權限'});
      Drive.Files.update({trashed:true},file.id);
      if (preview) Drive.Files.update({trashed:true},preview.id);
      return json_({deleted:name});
    } finally { lock.releaseLock(); }
  }
  if (!e.postData || e.postData.contents.length > 4000000) return json_({error:'照片過大'});
  const bytes = Utilities.base64Decode(e.postData.contents);
  if (bytes.length < 4 || (bytes[0]&255)!==255 || (bytes[1]&255)!==216 || (bytes[bytes.length-2]&255)!==255 || (bytes[bytes.length-1]&255)!==217) return json_({error:'請選擇 JPEG 照片'});
  const name = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes).map(b => ('0'+(b&255).toString(16)).slice(-2)).join('') + '.jpg';
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const files = files_(folder);
    if (!files.some(file => file.name === name)) {
      if (files.length >= 400) return json_({error:'相簿已滿'});
      Drive.Files.create({name,parents:[folder]},Utilities.newBlob(bytes,'image/jpeg',name));
    }
    if (!previewFile_(folder,name)) {
      const owner = /^[a-f0-9]{64}$/.test(e.parameter.owner || '') ? e.parameter.owner : undefined;
      const data = {src:'data:image/jpeg;base64,' + Utilities.base64Encode(bytes)};
      if (owner) data.owner = owner;
      const preview = JSON.stringify(data);
      Drive.Files.create({name:name+'.json',parents:[folder]},Utilities.newBlob(preview,'application/json',name+'.json'));
    }
    return json_({name});
  } finally { lock.releaseLock(); }
}
