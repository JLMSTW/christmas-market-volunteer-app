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
