// 介面文字。要加法文時，照同樣的 key 另外做一個 fr.js。
// {name} 這類寫法會換成實際的值。
export default {
  appName: '聖誕市集志工',
  loading: '讀取中…',
  retry: '再試一次',

  // 登入
  loginTitle: '志工登入',
  loginName: '姓名',
  loginNameHint: '跟報名時填的一樣',
  loginPin: '手機末 4 碼',
  loginSubmit: '登入',
  loginSubmitting: '登入中…',
  loginHelp: '登入不了，請聯絡志工負責人。',
  logout: '登出',

  // 錯誤訊息（key 對應後端回傳的錯誤代碼）
  error_login_failed: '姓名或手機末 4 碼不對，請再確認一次。',
  error_login_locked: '錯太多次了，請 15 分鐘後再試。',
  error_auth_required: '請重新登入。',
  error_network: '連不上網路，請確認網路後再試一次。',
  error_server_error: '系統出了問題，請稍後再試。',
  error_unknown: '發生錯誤，請稍後再試。',

  // 問候
  greetingMorning: '早安，{name}',
  greetingAfternoon: '午安，{name}',
  greetingEvening: '晚安，{name}',

  // 日期與班次
  dayN: '第 {n} 天',
  today: '今天',
  noShift: '無排班',
  dayAndDate: '第 {n} 天 · {date}',
  eventDates: '{first}–{last}',

  // 首頁
  homeMyTasks: '我的今日任務',
  homeUpcomingTasks: '我的任務',
  homeAllTasks: '全部 ›',
  homeNext: '下一項 · {time}',
  homeNow: '進行中 · {time}',
  homeFirstShift: '第一項 · {date} · {time}',
  homeTaskCount: '今天共 {n} 項任務',
  homeDoneToday: '今天的任務都結束了，辛苦了！',
  homeNoTaskToday: '今天沒有排班。',
  homeNoTaskAtAll: '目前還沒有排到你的任務。',
  homeEvents: '今日主要活動',
  homeNotices: '公告',
  homeEmergency: '緊急聯絡人',
  call: '撥打',

  // 我的任務
  tasksTitle: '我的任務',
  tasksShiftCount: '{shift} · 共 {n} 項',
  tasksNone: '這天沒有排班。',
  specialNote: '特殊事項：{note}',

  // 任務說明
  taskBack: '返回任務列表',
  taskHeading: '第 {n} 天 · {shift} · {time}',
  taskViewMap: '在地圖上查看',
  taskSpecial: '你的特殊事項',
  taskDescription: '工作說明',
  taskCaution: '注意事項',
  taskContact: '現場負責人',
  taskImage: '查看圖片',
  taskNotFound: '找不到這項任務，可能已經被調整了。',

  // 導覽列
  navHome: '首頁',
  navTasks: '任務',
  navMap: '地圖',
  navReport: '回報',

  // 還沒做的畫面
  comingSoon: '這個功能還在準備中。',
};
