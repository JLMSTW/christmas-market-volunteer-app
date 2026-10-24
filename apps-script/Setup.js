/**
 * 模擬活動日：讓 App 把今天當成第 1 天，活動前也能測試簽到等功能。
 * 測完一定要執行 clearTestDay()，活動開始前務必確認已關閉。
 */
function testAsDay1() {
  const day = getSettings_().days[0];
  setTestDay_(day);
  Logger.log('已開啟模擬活動日：今天＝' + day + '。測完請執行 clearTestDay()。');
}

function clearTestDay() {
  setTestDay_('');
  Logger.log('已關閉模擬活動日，恢復使用真實日期。');
}

function setTestDay_(day) {
  const props = PropertiesService.getScriptProperties();
  if (day) props.setProperty('TEST_DAY', day);
  else props.deleteProperty('TEST_DAY');
  testDayCache_ = day;
}

/**
 * 資料檢查：只讀不改。把總表從頭檢查一遍，列出 ✗ 錯誤（一定要修）和 ⚠ 提醒（可能是故意的）。
 * 放新資料、大改排班之後執行一次。
 */
function checkData() {
  const errors = [];
  const warnings = [];
  const err = function (where, msg) { errors.push('✗ ' + where + '：' + msg); };
  const warn = function (where, msg) { warnings.push('⚠ ' + where + '：' + msg); };

  // 設定
  const s = getSettings_();
  if (!s.eventName) err('設定', '「活動名稱」沒填');
  if (s.days.length === 0) err('設定', '找不到「第 1 天」這類日期列');
  if (s.shifts.length === 0) err('設定', '找不到班次（值要寫成 11:00–16:00 這種格式）');
  if (!s.adminPassword || s.adminPassword === ADMIN_PASSWORD_PLACEHOLDER) err('設定', '「管理者密碼」還沒設定');
  if (s.mapUrl && !httpsUrl_(s.mapUrl)) warn('設定', '「地圖連結」不是網址');
  const shiftNames = s.shifts.map(function (x) { return x.name; });

  // 志工
  const volunteers = readTable_(SHEET.volunteers).filter(function (v) { return v['姓名'] || v['手機']; });
  const names = {};
  volunteers.forEach(function (v) {
    const where = '志工 第 ' + v._row + ' 列';
    if (!v['姓名']) { err(where, '有手機但沒有姓名'); return; }
    if (names[v['姓名']]) err(where, '「' + v['姓名'] + '」重複了（第 ' + names[v['姓名']] + ' 列也有）。同名請用不同寫法區分');
    names[v['姓名']] = v._row;
    if (!phoneLast4_(v['手機'])) err(where, v['姓名'] + ' 的手機沒有 4 碼以上數字，沒辦法登入');
    if (v['角色'] !== '管理者' && v['角色'] !== '志工') err(where, v['姓名'] + ' 的角色要是「管理者」或「志工」');
    if (v[LOCK_COLUMN]) warn(where, v['姓名'] + ' 目前被鎖定（' + v[LOCK_COLUMN] + '），清空「登入鎖定」才能登入');
  });
  if (!volunteers.some(function (v) { return v['角色'] === '管理者'; })) err('志工', '沒有任何「管理者」，沒人能進管理頁面');
  const pins = {};
  volunteers.forEach(function (v) {
    const pin = phoneLast4_(v['手機']);
    if (pin && pins[pin]) warn('志工', v['姓名'] + ' 和 ' + pins[pin] + ' 手機末 4 碼一樣（可以登入，只是提醒）');
    if (pin) pins[pin] = v['姓名'];
  });

  // 工作說明
  const jobs = {};
  readTable_(SHEET.jobs).filter(function (j) { return j['工作名稱']; }).forEach(function (j) {
    const where = '工作說明 第 ' + j._row + ' 列';
    if (jobs[j['工作名稱']]) err(where, '工作「' + j['工作名稱'] + '」重複了');
    jobs[j['工作名稱']] = j;
    if (!j['地點']) warn(where, '「' + j['工作名稱'] + '」沒填地點');
    if (j['每班需要人數'] && !/^\d+$/.test(j['每班需要人數'])) err(where, '「' + j['工作名稱'] + '」的每班需要人數要填數字');
  });

  // 可出勤：欄位名稱要是「日期＋班次」
  const availability = {};
  const availRows = readTable_(SHEET.availability);
  availRows.forEach(function (r) { if (r['姓名']) availability[r['姓名']] = r; });
  const availHeaders = Object.keys(availRows[0] || {});
  s.days.forEach(function (d) {
    shiftNames.forEach(function (sh) {
      if (availRows.length && availHeaders.indexOf(d + sh) === -1) err('可出勤', '找不到欄位「' + d + sh + '」，跟「設定」的日期或班次對不上');
    });
  });

  // 排班總表
  const raw = readTable_(SHEET.schedule);
  const keys = ['志工', '日期', '班次', '工作'];
  const tasks = [];
  raw.forEach(function (r) {
    const filled = keys.filter(function (k) { return r[k]; });
    if (filled.length === 0) return;
    const where = '排班總表 第 ' + r._row + ' 列';
    if (filled.length < keys.length) {
      err(where, '沒填完（' + keys.filter(function (k) { return !r[k]; }).join('、') + ' 空白），App 不會顯示這一列');
      return;
    }
    const label = r['志工'] + ' ' + r['日期'] + r['班次'] + ' ' + r['工作'];
    if (!names[r['志工']]) err(where, '志工「' + r['志工'] + '」在「志工」分頁找不到');
    if (!jobs[r['工作']]) err(where, '工作「' + r['工作'] + '」在「工作說明」找不到');
    if (s.days.indexOf(r['日期']) === -1) err(where, '日期「' + r['日期'] + '」不在「設定」的 4 天裡');
    if (shiftNames.indexOf(r['班次']) === -1) err(where, '班次「' + r['班次'] + '」不在「設定」裡');
    if (r['組別'] && !/^[A-Z]★?$/.test(r['組別'])) err(where, '組別「' + r['組別'] + '」要寫成 A 或 A★');
    if ((r['開始'] && !padTime_(r['開始'])) || (r['結束'] && !padTime_(r['結束']))) err(where, label + ' 的時間格式要是 11:00');
    const avail = availability[r['志工']];
    if (avail && avail[r['日期'] + r['班次']] !== '✓') warn(where, label + '：這班在「可出勤」沒打 ✓');
    tasks.push(r);
  });

  // 同一人同一天時間重疊、同一班組別不一致、同組多個組長或沒有組長
  const schedule = readSchedule_();
  const byPersonDay = {};
  schedule.forEach(function (r) {
    const k = r['志工'] + '|' + r['日期'];
    (byPersonDay[k] = byPersonDay[k] || []).push(r);
  });
  Object.keys(byPersonDay).forEach(function (k) {
    const list = byPersonDay[k].slice().sort(function (a, b) { return padTime_(a['開始']).localeCompare(padTime_(b['開始'])); });
    for (let i = 1; i < list.length; i++) {
      if (padTime_(list[i]['開始']) < padTime_(list[i - 1]['結束'])) {
        warn('排班總表 第 ' + list[i]._row + ' 列', list[i]['志工'] + ' ' + list[i]['日期'] + ' 的「' + list[i - 1]['工作'] + '」和「' + list[i]['工作'] + '」時間重疊');
      }
    }
  });
  const groupsBySlot = {};
  schedule.forEach(function (r) {
    const slot = r['日期'] + r['班次'];
    const g = String(r['組別'] || '').replace('★', '');
    const personKey = slot + '|' + r['志工'];
    groupsBySlot[personKey] = groupsBySlot[personKey] || {};
    groupsBySlot[personKey][g] = true;
  });
  Object.keys(groupsBySlot).forEach(function (k) {
    const gs = Object.keys(groupsBySlot[k]).filter(Boolean);
    if (gs.length > 1) warn('排班總表', k.split('|')[1] + ' 在 ' + k.split('|')[0] + ' 被分到不同組（' + gs.join('、') + '）');
  });
  const leaders = {};
  schedule.forEach(function (r) {
    const g = String(r['組別'] || '');
    if (!g) return;
    const k = r['日期'] + r['班次'] + ' ' + g.replace('★', '') + ' 組';
    leaders[k] = leaders[k] || {};
    if (g.indexOf('★') !== -1) leaders[k][r['志工']] = true;
  });
  Object.keys(leaders).forEach(function (k) {
    const n = Object.keys(leaders[k]).length;
    if (n > 1) warn('排班總表', k + ' 有 ' + n + ' 位組長（' + Object.keys(leaders[k]).join('、') + '）');
    if (n === 0) warn('排班總表', k + ' 沒有組長（★）');
  });

  // 資訊
  readTable_(SHEET.info).filter(function (r) { return r['類型'] || r['內容']; }).forEach(function (r) {
    const where = '資訊 第 ' + r._row + ' 列';
    if (!INFO_TYPES[r['類型']]) err(where, '類型「' + r['類型'] + '」要是 緊急聯絡人、主要活動、公告 或 地點');
    if (r['日期'] && r['日期'] !== '每天' && s.days.indexOf(r['日期']) === -1) err(where, '日期「' + r['日期'] + '」要是「每天」或 4 天其中一天');
    if (r['類型'] === '緊急聯絡人' && !/\d{4}/.test(String(r['電話']).replace(/\D/g, ''))) warn(where, '緊急聯絡人「' + r['內容'] + '」沒有電話，App 不會出現撥打按鈕');
    if (r['類型'] === '主要活動' && !padTime_(r['時間'])) warn(where, '主要活動「' + r['內容'] + '」沒有時間');
    if (/^\[.*\]$/.test(r['內容'])) warn(where, '內容還是預設文字「' + r['內容'] + '」');
  });

  // 志工須知
  readTable_(SHEET.notice).filter(function (r) { return r['標題'] || r['內容']; }).forEach(function (r) {
    if (/^\[.*\]$/.test(r['內容'])) warn('志工須知 第 ' + r._row + ' 列', '「' + r['標題'] + '」的內容還是預設文字');
  });

  Logger.log('志工 ' + volunteers.length + ' 人、工作 ' + Object.keys(jobs).length + ' 項、排班 ' + tasks.length + ' 筆');
  Logger.log(errors.length ? '錯誤 ' + errors.length + ' 個（一定要修）：' : '✓ 沒有錯誤');
  errors.forEach(function (x) { Logger.log('  ' + x); });
  Logger.log(warnings.length ? '提醒 ' + warnings.length + ' 個（可能是故意的，看一下就好）：' : '✓ 沒有提醒');
  warnings.forEach(function (x) { Logger.log('  ' + x); });
  Logger.log(getTestDay_() ? '⚠ 模擬活動日目前是開著的（今天＝' + getTestDay_() + '）' : '模擬活動日：關閉');
}

/**
 * 把「排班總表」第 2–301 列的公式欄（H 地點、J 檢查、K 系統用）重新填回範本的公式。
 * 在 Sheets 用剪下／貼上搬動資料時，公式的範圍會跟著跑掉，「每日總覽」就會出現 #VALUE!。
 * 只寫 H、J、K 三欄，不動填寫的資料。
 */
function repairScheduleFormulas() {
  const sheet = getSheet_(SHEET.schedule);
  const first = 2;
  const last = 301;
  const formulaFor = {
    H: function (r) {
      return '=IF(E' + r + '="","",IFERROR(INDEX(工作說明!$B$2:$B$41,MATCH(E' + r + ',工作說明!$A$2:$A$41,0)),"⚠ 找不到工作"))';
    },
    J: function (r) {
      return '=IF(OR(D' + r + '="",A' + r + '="",B' + r + '=""),"",IF(NOT(IFERROR(INDEX(可出勤!$B$2:$I$51,MATCH(D' + r +
        ',可出勤!$A$2:$A$51,0),MATCH(A' + r + '&B' + r + ',可出勤!$B$1:$I$1,0))="✓",FALSE())),"⚠ 沒空",IF(COUNTIFS($A$2:$A$301,A' + r +
        ',$B$2:$B$301,B' + r + ',$D$2:$D$301,D' + r + ',$C$2:$C$301,"<>"&C' + r + ')>0,"⚠ 組別不一致","✓")))';
    },
    K: function (r) {
      return '=IF(D' + r + '="",0,IF(COUNTIFS($A$2:A' + r + ',A' + r + ',$B$2:B' + r + ',B' + r + ',$D$2:D' + r + ',D' + r + ')=1,1,0))';
    },
  };

  Object.keys(formulaFor).forEach(function (col) {
    const range = sheet.getRange(col + first + ':' + col + last);
    const current = range.getFormulas();
    const wanted = [];
    const broken = [];
    for (let r = first; r <= last; r++) {
      const f = formulaFor[col](r);
      wanted.push([f]);
      // Sheets 會自動在分頁名稱加引號（'工作說明'!），比對時忽略
      if (current[r - first][0].replace(/'/g, '') !== f) broken.push(r);
    }
    range.setFormulas(wanted);
    Logger.log(col + ' 欄：' + (broken.length ? '修好第 ' + summarizeRows_(broken) + ' 列' : '原本就正確'));
  });
  Logger.log('完成。');
}

/** [3,4,5,9] → 「3–5、9」 */
function summarizeRows_(rows) {
  const parts = [];
  let start = rows[0];
  for (let i = 1; i <= rows.length; i++) {
    if (rows[i] !== rows[i - 1] + 1) {
      parts.push(start === rows[i - 1] ? String(start) : start + '–' + rows[i - 1]);
      start = rows[i];
    }
  }
  return parts.join('、');
}

/**
 * 列出每個分頁的名稱、大小和前 5 列內容，用來對照 SDD 的欄位。
 * 只讀不改。在編輯器選這個函式按「執行」，結果在「執行記錄」。
 */
function listSheetHeaders() {
  const sheets = SpreadsheetApp.getActive().getSheets();
  sheets.forEach(function (sheet) {
    const lastRow = sheet.getLastRow();
    const lastCol = sheet.getLastColumn();
    Logger.log('=== ' + sheet.getName() + '（' + lastRow + ' 列 × ' + lastCol + ' 欄）');
    if (lastRow === 0 || lastCol === 0) return;

    const rows = sheet.getRange(1, 1, Math.min(lastRow, 5), lastCol).getDisplayValues();
    rows.forEach(function (row, i) {
      // 去掉每列尾端的空白格
      let end = row.length;
      while (end > 0 && row[end - 1] === '') end--;
      if (end > 0) Logger.log('  ' + (i + 1) + ': ' + row.slice(0, end).join(' | '));
    });
  });
}
