const events = {'2026-12-02': '三貂嶺健行', '2026-12-09': '淡江大橋・八里水岸'};
const photoName = /^[a-f0-9]{64}\.jpg$/;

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
    for (const [date, title] of Object.entries(events)) ensureFolder(date, date + ' ' + title, root);
  } finally { lock.releaseLock(); }
}
function folder_(event) {
  if (!Object.prototype.hasOwnProperty.call(events,event)) throw Error('未知活動');
  const id = PropertiesService.getScriptProperties().getProperty(event);
  if (!id) throw Error('相簿尚未設定');
  return id;
}
function files_(folder) {
  const files = [];
  let pageToken;
  do {
    const page = Drive.Files.list({q:"'" + folder + "' in parents and trashed = false and mimeType = 'image/jpeg'",fields:'nextPageToken,files(id,name)',pageSize:100,pageToken});
    files.push(...(page.files || []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return files.filter(file => photoName.test(file.name));
}
function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
function doGet(e) {
  const files = files_(folder_(e.parameter.event));
  if (!e.parameter.photo) return json_({names:files.map(file => file.name).sort()});
  const file = files.find(file => file.name === e.parameter.photo);
  if (!file) return json_({error:'找不到照片'});
  const preview = previewFile_(folder_(e.parameter.event), file.name);
  if (!preview) return json_({error:'預覽尚未建立'});
  const data = Drive.Files.get(preview.id,{alt:'media'});
  return json_({src:data.src});
}
function previewFile_(folder, name) {
  // name comes from a server digest or the folder's validated JPEG listing.
  const query = "'" + folder + "' in parents and trashed = false and name = '" + name + ".json'";
  return (Drive.Files.list({q:query,fields:'files(id)',pageSize:1}).files || [])[0];
}
function doPost(e) {
  const folder = folder_(e.parameter.event);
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
      const preview = JSON.stringify({src:'data:image/jpeg;base64,' + Utilities.base64Encode(bytes)});
      Drive.Files.create({name:name+'.json',parents:[folder]},Utilities.newBlob(preview,'application/json',name+'.json'));
    }
    return json_({name});
  } finally { lock.releaseLock(); }
}
