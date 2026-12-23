/**
 * Lore Manager -> Google Drive receiver
 * Deploy as: Web app | Execute as: Me | Who has access: Anyone
 * Images and audio up to 50 MB are uploaded in chunks.
 * Files are saved in a Drive folder named "Lore Manager Files".
 */
const FOLDER_NAME = 'Lore Manager Files';
const TEMP_FOLDER_NAME = 'Lore Manager Upload Parts';
const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const MAX_AUDIO_BYTES = 50 * 1024 * 1024;
const MAX_CHUNK_BYTES = 2 * 1024 * 1024;
const MAX_UPLOADS_PER_DAY = 100;

function doGet() {
  return json_({ ok: true, service: 'Lore Manager Drive receiver', maxImageMb: 50 });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (data.action === 'chunk') return json_(saveChunk_(data));
    if (data.action === 'finalize') return json_(finalizeUpload_(data));
    return json_(saveSingle_(data));
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function saveSingle_(data) {
  const name = cleanName_(data.name || 'lore-file');
  const mimeType = String(data.mimeType || '');
  const bytes = decodeChecked_(data.data, maxBytesFor_(mimeType));
  checkDailyLimit_();
  return createSharedFile_(bytes, mimeType, name, data.loreId);
}

function saveChunk_(data) {
  const uploadId = cleanId_(data.uploadId);
  const index = Number(data.index);
  const total = Number(data.total);
  const mimeType = String(data.mimeType || '');
  if (!uploadId || !Number.isInteger(index) || !Number.isInteger(total) ||
      index < 0 || total < 1 || total > 40 || index >= total) {
    throw new Error('Invalid upload chunk.');
  }
  if (!/^(image|audio)\//.test(mimeType)) throw new Error('Only image and audio files are allowed.');
  const bytes = decodeChecked_(data.data, MAX_CHUNK_BYTES);
  if (index === 0) checkDailyLimit_();

  const folder = getOrCreateFolder_(TEMP_FOLDER_NAME);
  const partName = uploadId + '-' + pad_(index) + '.part';
  const existing = folder.getFilesByName(partName);
  while (existing.hasNext()) existing.next().setTrashed(true);
  folder.createFile(Utilities.newBlob(bytes, 'application/octet-stream', partName));
  return { ok: true, chunk: index, total: total };
}

function finalizeUpload_(data) {
  const uploadId = cleanId_(data.uploadId);
  const total = Number(data.total);
  const name = cleanName_(data.name || 'lore-image');
  const mimeType = String(data.mimeType || '');
  const expectedSize = Number(data.size || 0);
  if (!uploadId || !Number.isInteger(total) || total < 1 || total > 40) {
    throw new Error('Invalid upload.');
  }
  if (!/^(image|audio)\//.test(mimeType)) throw new Error('Only image and audio files are allowed.');
  if (expectedSize > maxBytesFor_(mimeType)) throw new Error('File is over 50 MB.');

  const folder = getOrCreateFolder_(TEMP_FOLDER_NAME);
  const parts = [];
  let size = 0;
  for (let i = 0; i < total; i++) {
    const files = folder.getFilesByName(uploadId + '-' + pad_(i) + '.part');
    if (!files.hasNext()) throw new Error('Upload part ' + (i + 1) + ' is missing. Please try again.');
    const file = files.next();
    const bytes = file.getBlob().getBytes();
    size += bytes.length;
    if (size > maxBytesFor_(mimeType)) throw new Error('File is over 50 MB.');
    parts.push({ file: file, bytes: bytes });
  }
  if (expectedSize && size !== expectedSize) throw new Error('Upload size mismatch. Please try again.');

  const all = new Array(size);
  let offset = 0;
  parts.forEach(function(part) {
    for (let i = 0; i < part.bytes.length; i++) all[offset++] = part.bytes[i];
  });

  const result = createSharedFile_(all, mimeType, name, data.loreId);
  parts.forEach(function(part) { part.file.setTrashed(true); });
  return result;
}

function createSharedFile_(bytes, mimeType, name, loreId) {
  const folder = getOrCreateFolder_(FOLDER_NAME);
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd-HHmmss');
  const file = folder.createFile(Utilities.newBlob(bytes, mimeType, stamp + '-' + name));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  file.setDescription('Uploaded through Lore Manager' + (loreId ? ' for lore ' + loreId : ''));
  const id = file.getId();
  return {
    ok: true,
    id: id,
    name: file.getName(),
    mimeType: mimeType,
    size: bytes.length,
    url: mimeType.indexOf('image/') === 0
      ? 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1600'
      : 'https://drive.google.com/uc?export=download&id=' + id,
    viewUrl: 'https://drive.google.com/file/d/' + id + '/view'
  };
}

function decodeChecked_(base64Value, maxBytes) {
  const base64 = String(base64Value || '');
  if (!base64 || base64.length > Math.ceil(maxBytes * 4 / 3) + 8) {
    throw new Error('File is empty or too large.');
  }
  const bytes = Utilities.base64Decode(base64);
  if (bytes.length > maxBytes) throw new Error('File is too large.');
  return bytes;
}

function maxBytesFor_(mimeType) {
  if (mimeType.indexOf('image/') === 0) return MAX_IMAGE_BYTES;
  if (mimeType.indexOf('audio/') === 0) return MAX_AUDIO_BYTES;
  throw new Error('Only image and audio files are allowed.');
}

function getOrCreateFolder_(name) {
  const folders = DriveApp.getFoldersByName(name);
  return folders.hasNext() ? folders.next() : DriveApp.createFolder(name);
}

function checkDailyLimit_() {
  const props = PropertiesService.getScriptProperties();
  const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const savedDay = props.getProperty('uploadDay');
  const count = savedDay === today ? Number(props.getProperty('uploadCount') || 0) : 0;
  if (count >= MAX_UPLOADS_PER_DAY) throw new Error('Daily upload limit reached. Try again tomorrow.');
  props.setProperties({ uploadDay: today, uploadCount: String(count + 1) });
}

function cleanName_(name) {
  return String(name).replace(/[\\/:*?"<>|]+/g, '_').slice(0, 120) || 'lore-file';
}
function cleanId_(id) {
  return String(id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
}
function pad_(n) { return ('000' + n).slice(-3); }
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
