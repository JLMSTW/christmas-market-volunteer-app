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

/** 讀一個分頁，第一列當欄位名稱，回傳物件陣列。略過整列空白的列。 */
function readTable_(sheetName) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(sheetName);
  if (!sheet) throw new Error('找不到分頁：' + sheetName);
  const values = sheet.getDataRange().getDisplayValues();
  const headers = values[0].map(function (h) { return h.trim(); });
  return values.slice(1)
    .filter(function (row) { return row.some(function (v) { return v !== ''; }); })
    .map(function (row) {
      const obj = {};
      headers.forEach(function (h, i) { if (h) obj[h] = row[i].trim(); });
      return obj;
    });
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

  return {
    eventName: map['活動名稱'] || '',
    days: days,
    shifts: shifts,
    mapUrl: map['地圖連結'] || '',
    adminPassword: map['管理者密碼'] || '',
  };
}

function dayNumber_(label) {
  return Number(label.replace(/\D/g, ''));
}

/** 比對「12/3（四）」這類日期文字和今天的月/日。只比月日，不看年份。 */
function isToday_(dayLabel) {
  const m = dayLabel.match(/(\d{1,2})\/(\d{1,2})/);
  if (!m) return false;
  const today = Utilities.formatDate(new Date(), TIME_ZONE, 'M/d');
  return Number(m[1]) + '/' + Number(m[2]) === today;
}
