/**
 * 「資訊」分頁：緊急聯絡人、主要活動、公告。所有志工都看得到。
 * 類型轉成代碼給前端，介面文字由前端決定。
 */
const INFO_TYPES = {
  '緊急聯絡人': 'emergency',
  '主要活動': 'event',
  '公告': 'notice',
};

function getInfo_() {
  return readTable_(SHEET.info)
    .filter(function (r) { return INFO_TYPES[r['類型']] && r['內容']; })
    .map(function (r) {
      return {
        type: INFO_TYPES[r['類型']],
        // 空白或「每天」都當成每天
        date: r['日期'] === '每天' ? '' : r['日期'],
        time: padTime_(r['時間']),
        text: r['內容'],
        phone: r['電話'] || '',
      };
    });
}
