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
