/**
 * 「資訊」分頁：緊急聯絡人、主要活動、公告。所有志工都看得到。
 * 類型轉成代碼給前端，介面文字由前端決定。
 */
const INFO_TYPES = {
  '緊急聯絡人': 'emergency',
  '主要活動': 'event',
  '公告': 'notice',
  '地點': 'place', // 地圖頁的「主要位置」，內容寫「名稱：說明」
};

function getInfo_() {
  return readTable_(SHEET.info)
    .filter(function (r) { return INFO_TYPES[r['類型']] && r['內容']; })
    .map(function (r) {
      const time = parseTimeRange_(r['時間']);
      return {
        type: INFO_TYPES[r['類型']],
        // 空白或「每天」都當成每天
        date: r['日期'] === '每天' ? '' : r['日期'],
        time: time.start,
        end: time.end, // 時間是範圍（13:00～22:00）時才有
        text: r['內容'],
        phone: r['電話'] || '',
      };
    });
}

/** 「13:00～22:00」「13:00-22:00」「13:00 到 22:00」→ { start, end }；單一時間 end 是空字串。 */
function parseTimeRange_(text) {
  const m = String(text || '').match(/(\d{1,2}:\d{2})\s*(?:[~～〜–—\-]|到|至)\s*(\d{1,2}:\d{2})/);
  if (m) return { start: padTime_(m[1]), end: padTime_(m[2]) };
  return { start: padTime_(text), end: '' };
}
