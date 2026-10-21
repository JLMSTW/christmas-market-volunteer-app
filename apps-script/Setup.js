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
