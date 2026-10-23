/**
 * 分頁名稱與共用的讀取工具。
 * 活動名稱、日期、班次一律從「設定」分頁讀，不寫在程式裡。
 */
const SHEET = {
  schedule: '排班總表',
  volunteers: '志工',
  availability: '可出勤',
  jobs: '工作說明',
  notice: '志工須知',
  info: '資訊',
  settings: '設定',
  checkins: '簽到',
  confirmations: '確認紀錄',
  reports: '回報',
};

const TIME_ZONE = Session.getScriptTimeZone();

function getSheet_(sheetName) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(sheetName);
  if (!sheet) throw new Error('找不到分頁：' + sheetName);
  return sheet;
}

/**
 * 同一次呼叫裡讀過的分頁先記住，不重複讀（讀一次分頁要 0.1–0.3 秒）。
 * 每次呼叫結束就消失，所以下一次呼叫一定讀到 Sheets 的最新內容。
 * 寫入時（withLock_、appendRecord_、updateRecord_）會清掉。
 */
let tableCache_ = {};
let headerCache_ = {};

function clearTableCache_() {
  tableCache_ = {};
  headerCache_ = {};
}

/**
 * 讀一個分頁，第一列當欄位名稱，回傳物件陣列。略過整列空白的列。
 * 每個物件的 _row 是它在分頁裡的列號，更新資料時用。
 * 回傳的是複本陣列，呼叫端 reverse()、pop() 不會影響記住的內容。
 */
function readTable_(sheetName) {
  if (!tableCache_[sheetName]) tableCache_[sheetName] = readTableFromSheet_(sheetName);
  return tableCache_[sheetName].slice();
}

function readTableFromSheet_(sheetName) {
  const values = getSheet_(sheetName).getDataRange().getDisplayValues();
  const headers = values[0].map(function (h) { return h.trim(); });
  headerCache_[sheetName] = headers;
  return values.slice(1)
    .map(function (row, i) {
      const obj = { _row: i + 2 };
      headers.forEach(function (h, j) { if (h) obj[h] = row[j].trim(); });
      return { obj: obj, blank: !row.some(function (v) { return v !== ''; }) };
    })
    .filter(function (x) { return !x.blank; })
    .map(function (x) { return x.obj; });
}

/** 依欄位名稱找欄號（1 起算）。缺欄位時直接報錯，提醒要在 Sheets 加上。 */
function columnIndex_(sheet, header) {
  const name = sheet.getName();
  if (!headerCache_[name]) {
    headerCache_[name] = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0]
      .map(function (h) { return h.trim(); });
  }
  const i = headerCache_[name].indexOf(header);
  if (i === -1) throw new Error('「' + name + '」缺少欄位：' + header);
  return i + 1;
}

/** 在分頁最後加一列。record 的 key 是欄位名稱；一律存成純文字，Sheets 才不會自動轉格式。 */
function appendRecord_(sheetName, record) {
  const sheet = getSheet_(sheetName);
  const width = sheet.getLastColumn();
  const row = new Array(width).fill('');
  Object.keys(record).forEach(function (key) {
    row[columnIndex_(sheet, key) - 1] = record[key];
  });
  const range = sheet.getRange(sheet.getLastRow() + 1, 1, 1, width);
  range.setNumberFormat('@').setValues([row]);
  delete tableCache_[sheetName];
}

/** 更新某一列的幾個欄位。 */
function updateRecord_(sheetName, rowNumber, fields) {
  const sheet = getSheet_(sheetName);
  Object.keys(fields).forEach(function (key) {
    sheet.getRange(rowNumber, columnIndex_(sheet, key)).setNumberFormat('@').setValue(fields[key]);
  });
  delete tableCache_[sheetName];
}

/**
 * 寫入時上鎖，避免兩個人同時寫造成重複或覆蓋。
 * 拿到鎖之後清掉記住的分頁：等鎖的期間別人可能剛寫入，要重新讀才準。
 */
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    clearTableCache_();
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/** 現在時間的文字，例如 format 'HH:mm' → 11:05。 */
function nowText_(format) {
  return Utilities.formatDate(new Date(), TIME_ZONE, format);
}

/**
 * 讀「設定」分頁（一列一個項目：項目｜值｜說明）。
 * 日期：項目是「第 N 天」的列；班次：值是時間範圍（例如 11:00–16:00）的列。
 */
function getSettings_() {
  const rows = readTable_(SHEET.settings);
  const map = {};
  rows.forEach(function (r) { map[r['項目']] = r['值']; });

  const days = rows
    .filter(function (r) { return /^第\s*\d+\s*天$/.test(r['項目']) && r['值']; })
    .sort(function (a, b) { return dayNumber_(a['項目']) - dayNumber_(b['項目']); })
    .map(function (r) { return r['值']; });

  const shifts = rows
    .map(function (r) {
      const m = r['值'].match(/^(\d{1,2}:\d{2})\s*[–—-]\s*(\d{1,2}:\d{2})$/);
      return m ? { name: r['項目'], start: m[1], end: m[2] } : null;
    })
    .filter(Boolean);

  // 地圖頁的連結：項目寫「連結：名稱」，值是網址
  const links = rows
    .map(function (r) {
      const m = r['項目'].match(/^連結\s*[：:]\s*(.+)$/);
      return m && r['值'] ? { name: m[1].trim(), url: r['值'], row: r._row } : null;
    })
    .filter(Boolean);

  return {
    eventName: map['活動名稱'] || '',
    days: days,
    shifts: shifts,
    mapUrl: map['地圖連結'] || '',
    googleMapsUrl: map['Google 地圖連結'] || '',
    links: links,
    adminPassword: map['管理者密碼'] || '',
  };
}

function dayNumber_(label) {
  return Number(label.replace(/\D/g, ''));
}

/**
 * 比對「12/3（四）」這類日期文字和今天的月/日。只比月日，不看年份。
 * 有設定模擬活動日（testAsDay1）時，改用模擬的日期。
 */
function isToday_(dayLabel) {
  const testDay = getTestDay_();
  if (testDay) return dayLabel === testDay;
  const m = dayLabel.match(/(\d{1,2})\/(\d{1,2})/);
  if (!m) return false;
  const today = Utilities.formatDate(new Date(), TIME_ZONE, 'M/d');
  return Number(m[1]) + '/' + Number(m[2]) === today;
}

/** 今天是哪一個活動日（日期文字），不是活動日回傳空字串。 */
function todayLabel_(settings) {
  return settings.days.filter(isToday_)[0] || '';
}

let testDayCache_;
function getTestDay_() {
  if (testDayCache_ === undefined) {
    testDayCache_ = PropertiesService.getScriptProperties().getProperty('TEST_DAY') || '';
  }
  return testDayCache_;
}
