/**
 * 會場地圖：
 * - 地圖圖片：「設定」的「地圖連結」貼雲端硬碟「資料夾」的連結，資料夾裡的圖片全部顯示（依檔名排序，檔名＝標題）。
 *   管理者也可以在 App 裡上傳、刪除，一樣存在這個資料夾。圖片的共用設定由程式自動改成「知道連結的任何人可檢視」。
 *   （也可以貼單一圖片的連結，就只顯示那一張。）
 * - 連結：「設定」裡項目寫「連結：名稱」、值是網址（可以很多個，管理者也可以在 App 裡新增、刪除）；
 *   較早的「Google 地圖連結」那一列也照樣顯示
 * - 主要位置：「資訊」分頁類型＝地點，內容寫「名稱：說明」
 */
const MAP_CACHE_SECONDS = 5 * 60;
const MAX_MAP_BYTES = 10 * 1024 * 1024;
const GOOGLE_MAPS_LINK_NAME = 'Google 地圖';
const MAX_LINK_NAME = 30;

function getMap_() {
  const s = getSettings_();
  let images = [];
  let imageError = false;
  try {
    images = getMapImages_(s.mapUrl);
  } catch (err) {
    // 連結錯、資料夾被刪掉等：只有地圖顯示不出來，首頁其他內容照常
    console.error('讀不到地圖：', err);
    imageError = true;
  }
  // 「Google 地圖連結」那一列（較早的寫法）也當成一個連結
  const links = (httpsUrl_(s.googleMapsUrl) ? [{ name: GOOGLE_MAPS_LINK_NAME, url: s.googleMapsUrl }] : [])
    .concat(s.links.filter(function (l) { return httpsUrl_(l.url); }).map(function (l) { return { name: l.name, url: l.url }; }));
  return {
    images: images,
    imageError: imageError,
    links: links,
    canUpload: Boolean(driveFolderId_(s.mapUrl)),
    places: getInfo_()
      .filter(function (i) { return i.type === 'place'; })
      .map(function (i) {
        const parts = i.text.split(/[：:]/);
        return { name: parts[0].trim(), note: parts.slice(1).join('：').trim() };
      }),
  };
}

/**
 * 資料夾裡的圖片清單。讀雲端硬碟比讀 Sheets 慢，所以記 5 分鐘；上傳、刪除時清掉。
 * 在雲端硬碟直接加圖片的話，最多 5 分鐘後 App 才看得到。
 */
function getMapImages_(url) {
  url = httpsUrl_(url);
  if (!url) return [];
  const folderId = driveFolderId_(url);
  if (!folderId) {
    const fileId = driveFileId_(url);
    return [fileId ? driveImage_(fileId, '') : { id: '', title: '', src: url, open: url, download: url }];
  }

  const cache = CacheService.getScriptCache();
  const cached = cache.get('map:' + folderId);
  if (cached) return JSON.parse(cached);

  const files = [];
  const it = DriveApp.getFolderById(folderId).getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (f.getMimeType().indexOf('image/') !== 0) continue;
    ensurePublic_(f);
    files.push(f);
  }
  const images = files
    .sort(function (a, b) { return a.getName().localeCompare(b.getName(), 'zh-Hant', { numeric: true }); })
    .map(function (f) { return driveImage_(f.getId(), f.getName().replace(/\.[^.]+$/, '')); });
  cache.put('map:' + folderId, JSON.stringify(images), MAP_CACHE_SECONDS);
  return images;
}

/** 管理者上傳地圖圖片（前端已縮小、轉成 base64）。 */
function adminUploadMap_(title, mimeType, base64) {
  const folderId = driveFolderId_(getSettings_().mapUrl);
  if (!folderId) throw new AppError_('map_folder_not_set');
  if (!/^image\/(jpeg|png|webp)$/.test(String(mimeType))) throw new AppError_('bad_request');
  const bytes = Utilities.base64Decode(String(base64 || ''));
  if (bytes.length === 0 || bytes.length > MAX_MAP_BYTES) throw new AppError_('map_too_large');

  const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[mimeType];
  const name = (String(title || '').trim().replace(/[\\/:*?"<>|]/g, '').slice(0, 60) || '地圖 ' + nowText_('M-d HHmm')) + ext;
  const file = DriveApp.getFolderById(folderId).createFile(Utilities.newBlob(bytes, mimeType, name));
  ensurePublic_(file);
  CacheService.getScriptCache().remove('map:' + folderId);
}

/** 管理者刪除地圖圖片：移到雲端硬碟的垃圾桶（30 天內救得回來）。只能刪地圖資料夾裡的檔案。 */
function adminDeleteMap_(fileId) {
  const folderId = driveFolderId_(getSettings_().mapUrl);
  if (!folderId) throw new AppError_('map_folder_not_set');
  let file;
  try {
    file = DriveApp.getFileById(String(fileId));
  } catch (err) {
    throw new AppError_('bad_request');
  }
  const parents = file.getParents();
  let inFolder = false;
  while (parents.hasNext()) { if (parents.next().getId() === folderId) inFolder = true; }
  if (!inFolder) throw new AppError_('bad_request');
  file.setTrashed(true);
  CacheService.getScriptCache().remove('map:' + folderId);
}

/** 管理者新增連結：寫進「設定」分頁一列「連結：名稱｜網址」。同名的連結直接換成新網址。 */
function adminAddMapLink_(name, url) {
  name = String(name || '').trim().replace(/[：:]/g, ' ').slice(0, MAX_LINK_NAME);
  url = httpsUrl_(url);
  if (!name) throw new AppError_('link_name_empty');
  if (!url) throw new AppError_('link_url_invalid');
  withLock_(function () {
    const existing = getSettings_().links.filter(function (l) { return l.name === name; })[0];
    if (existing) updateRecord_(SHEET.settings, existing.row, { '值': url });
    else appendRecord_(SHEET.settings, { '項目': '連結：' + name, '值': url });
  });
}

/** 管理者刪除連結：清空「設定」裡那一列（不刪整列，避免影響其他公式的參照）。 */
function adminDeleteMapLink_(name) {
  withLock_(function () {
    const s = getSettings_();
    if (name === GOOGLE_MAPS_LINK_NAME && s.googleMapsUrl) {
      const row = readTable_(SHEET.settings).filter(function (r) { return r['項目'] === 'Google 地圖連結'; })[0];
      updateRecord_(SHEET.settings, row._row, { '值': '' });
      return;
    }
    const link = s.links.filter(function (l) { return l.name === name; })[0];
    if (!link) throw new AppError_('bad_request');
    updateRecord_(SHEET.settings, link.row, { '項目': '', '值': '' });
  });
}

/** 讓志工不用登入 Google 也看得到圖片。 */
function ensurePublic_(file) {
  try {
    if (file.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK) {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    }
  } catch (err) {
    console.error('無法改共用設定：' + file.getName(), err);
  }
}

/** 雲端硬碟圖片的三種網址：src 顯示用、open 開新視窗看原圖、download 下載。 */
function driveImage_(id, title) {
  return {
    id: id,
    title: title,
    src: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w2000',
    open: 'https://drive.google.com/file/d/' + id + '/view',
    download: 'https://drive.google.com/uc?export=download&id=' + id,
  };
}

/** 雲端硬碟「資料夾」連結的 ID（.../folders/ID）。 */
function driveFolderId_(url) {
  const m = String(url || '').match(/drive\.google\.com\/.*folders\/([\w-]{10,})/);
  return m ? m[1] : '';
}

/** 雲端硬碟「檔案」連結的 ID（/d/ID/... 或 ?id=ID）。 */
function driveFileId_(url) {
  if (!/drive\.google\.com|docs\.google\.com/.test(url)) return '';
  const m = url.match(/\/d\/([\w-]{20,})/) || url.match(/[?&]id=([\w-]{20,})/);
  return m ? m[1] : '';
}

/** 只接受 https 開頭的網址（「[上傳後貼上連結]」這類預設文字當成沒填）。 */
function httpsUrl_(url) {
  url = String(url || '').trim();
  return /^https:\/\/\S+$/.test(url) ? url : '';
}
