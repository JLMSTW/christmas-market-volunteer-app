/**
 * 管理：內容編輯。公告、主要活動、緊急聯絡人（「資訊」分頁）、志工須知、工作說明。
 *
 * 每一種內容的設定：存在哪個分頁、App 欄位對應哪個 Sheets 欄位、用哪一欄確認「是同一筆」。
 * 修改、刪除時會比對那一欄，對不上（有人同時在 Sheets 改了）就停下來。
 * 刪除只清空內容不刪整列，「每日總覽」等公式參照的列號不會跑掉。
 */
const CONTENT_KINDS = {
  notice: { sheet: SHEET.info, type: '公告', key: '內容', fields: { date: '日期', text: '內容' } },
  event: { sheet: SHEET.info, type: '主要活動', key: '內容', fields: { date: '日期', time: '時間', text: '內容' } },
  emergency: { sheet: SHEET.info, type: '緊急聯絡人', key: '內容', fields: { date: '日期', text: '內容', phone: '電話' } },
  guide: { sheet: SHEET.notice, key: '標題', fields: { order: '順序', title: '標題', text: '內容' } },
  job: {
    sheet: SHEET.jobs,
    key: '工作名稱',
    fields: {
      name: '工作名稱', location: '地點', description: '工作說明', caution: '注意事項',
      contactName: '現場負責人', contactPhone: '負責人電話', imageUrl: '圖片連結', needed: '每班需要人數',
    },
  },
};
const MAX_CONTENT_LENGTH = 2000;

/** 內容編輯頁的資料：每一種內容的清單（含列號 id），以及總表網址。 */
function adminContent_() {
  const out = { spreadsheetUrl: SpreadsheetApp.getActive().getUrl(), days: getSettings_().days };
  Object.keys(CONTENT_KINDS).forEach(function (kind) {
    const k = CONTENT_KINDS[kind];
    out[kind] = readTable_(k.sheet)
      .filter(function (r) { return r[k.key] && (!k.type || r['類型'] === k.type); })
      .map(function (r) {
        const item = { id: r._row };
        Object.keys(k.fields).forEach(function (f) { item[f] = r[k.fields[f]] || ''; });
        return item;
      });
  });
  out.guide.sort(function (a, b) { return Number(a.order) - Number(b.order); });
  return out;
}

/** 新增（沒有 id）或修改一筆內容。expect 是畫面上看到的那一筆的 key 欄內容。 */
function adminSaveContent_(kind, id, expect, values) {
  const k = CONTENT_KINDS[kind];
  if (!k) throw new AppError_('bad_request');
  const record = validateContent_(kind, values || {}, Boolean(id));

  withLock_(function () {
    if (id) {
      requireContentRow_(k, id, expect);
      if (kind === 'job') delete record['工作名稱']; // 工作名稱不能在 App 裡改（排班總表靠名稱對應）
      updateRecord_(k.sheet, Number(id), record);
      return;
    }
    if (kind === 'job' && getJobsByName_()[record['工作名稱']]) throw new AppError_('job_exists');
    if (kind === 'guide' && !record['順序']) record['順序'] = String(nextGuideOrder_());
    if (k.type) record['類型'] = k.type;
    updateRecord_(k.sheet, firstEmptyRow_(k.sheet, Object.keys(record)), record);
  });
}

/** 刪除一筆內容（清空那一列）。已經排了人的工作不能刪。 */
function adminDeleteContent_(kind, id, expect) {
  const k = CONTENT_KINDS[kind];
  if (!k) throw new AppError_('bad_request');
  withLock_(function () {
    const row = requireContentRow_(k, id, expect);
    if (kind === 'job' && readSchedule_().some(function (r) { return r['工作'] === row['工作名稱']; })) {
      throw new AppError_('job_in_use');
    }
    const blank = {};
    Object.keys(k.fields).forEach(function (f) { blank[k.fields[f]] = ''; });
    if (k.type) blank['類型'] = '';
    updateRecord_(k.sheet, row._row, blank);
  });
}

function requireContentRow_(k, id, expect) {
  const row = readTable_(k.sheet).filter(function (r) { return r._row === Number(id); })[0];
  if (!row || row[k.key] !== expect || (k.type && row['類型'] !== k.type)) throw new AppError_('content_changed');
  return row;
}

/** 檢查並轉成 Sheets 的欄位。isEdit 時工作名稱可以不填（不會改）。 */
function validateContent_(kind, v, isEdit) {
  const k = CONTENT_KINDS[kind];
  const text = function (x) { return String(x === undefined || x === null ? '' : x).trim().slice(0, MAX_CONTENT_LENGTH); };
  const record = {};
  Object.keys(k.fields).forEach(function (f) { record[k.fields[f]] = text(v[f]); });

  if (k.fields.date) {
    const days = getSettings_().days;
    const date = record['日期'];
    if (date && date !== '每天' && days.indexOf(date) === -1) throw new AppError_('bad_request');
    record['日期'] = date || '每天';
  }
  if (kind === 'event' && record['時間'] && !parseTimeRange_(record['時間']).start) throw new AppError_('bad_time_format');
  if (kind === 'guide') {
    if (!record['標題']) throw new AppError_('content_empty');
    if (record['順序'] && !/^\d+$/.test(record['順序'])) throw new AppError_('bad_request');
  } else if (kind === 'job') {
    if (!isEdit && !record['工作名稱']) throw new AppError_('content_empty');
    if (record['每班需要人數'] && !/^\d+$/.test(record['每班需要人數'])) throw new AppError_('bad_request');
    if (record['圖片連結'] && !httpsUrl_(record['圖片連結'])) throw new AppError_('link_url_invalid');
  } else if (!record['內容']) {
    throw new AppError_('content_empty');
  }
  return record;
}

function nextGuideOrder_() {
  return readTable_(SHEET.notice).reduce(function (max, r) { return Math.max(max, Number(r['順序']) || 0); }, 0) + 1;
}

/**
 * 第一個這些欄位都空著的列（先用刪除後留下的空列），都滿了就是最後一列的下一列。
 * 「工作說明」的列號會被「每日總覽」等公式參照，所以盡量填回空列。
 */
function firstEmptyRow_(sheetName, headers) {
  const sheet = getSheet_(sheetName);
  const values = sheet.getDataRange().getDisplayValues();
  const cols = headers.map(function (h) { return columnIndex_(sheet, h) - 1; });
  for (let i = 1; i < values.length; i++) {
    if (cols.every(function (c) { return !String(values[i][c] || '').trim(); })) return i + 1;
  }
  return values.length + 1;
}
