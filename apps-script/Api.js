/**
 * Web App 入口。前端一律用 POST，body 是 JSON：{ action, token, ...參數 }。
 * （用 text/plain 送出，瀏覽器才不會先送 CORS 預檢，Apps Script 不支援預檢。）
 *
 * 回傳格式：成功 { ok: true, data }，失敗 { ok: false, error: '錯誤代碼' }。
 * 錯誤代碼由前端翻成介面文字，後端不放介面文字。
 */
const ACTIONS = {
  // 不需要登入
  login: { public: true, run: function (req) { return login_(req.name, req.pin); } },
  event: { public: true, run: function () { return getEvent_(); } },

  // 需要登入
  me: { run: function (req, user) { return { user: user, event: getEvent_() }; } },
  myTasks: { run: function (req, user) { return getMyTasks_(user); } },
  // 打開 App 時一次拿齊需要的資料，少等幾次網路
  home: { run: function (req, user) { return getHome_(user); } },

  // 寫入：做完都回傳最新的 home 資料，前端直接換掉，不用再讀一次
  checkIn: { run: function (req, user) { checkIn_(user); return getHome_(user); } },
  checkOut: { run: function (req, user) { checkOut_(user); return getHome_(user); } },
  markOpened: { run: function (req, user) { markOpened_(user, req.item, req.date); return null; } },
  confirmNotice: { run: function (req, user) { confirmNotice_(user); return getHome_(user); } },
  confirmTasks: { run: function (req, user) { confirmTasks_(user, req.date); return getHome_(user); } },
  submitReport: { run: function (req, user) { submitReport_(user, req.category, req.text); return getHome_(user); } },

  // 管理者：先用密碼換管理者憑證，之後的管理功能都要帶著（admin: true）
  adminLogin: { run: function (req, user) { return adminLogin_(user, req.password); } },
  // 管理頁面一次讀齊：回報清單＋選定日期班次的出勤狀況
  adminData: { admin: true, run: function (req) { return getAdminData_(req.date, req.shift); } },
  adminUpdateReport: {
    admin: true,
    run: function (req) {
      adminUpdateReport_(req.id, req.time, req.volunteer, req.status, req.note);
      return getAdminData_(req.date, req.shift);
    },
  },
  // 排班：task 是 { date, shift, name, job, start, end, group, note }
  scheduleAdd: {
    admin: true,
    run: function (req) { scheduleAdd_(req.task); return getAdminData_(req.date, req.shift); },
  },
  scheduleUpdate: {
    admin: true,
    run: function (req) {
      scheduleUpdate_(req.id, req.expect, req.task, req.applyToGroup);
      return getAdminData_(req.date, req.shift);
    },
  },
  scheduleRemove: {
    admin: true,
    run: function (req) { scheduleRemove_(req.id, req.expect); return getAdminData_(req.date, req.shift); },
  },
  // 地圖：管理者在地圖頁上傳、刪除，回傳最新的 home 資料
  adminUploadMap: {
    admin: true,
    run: function (req, user) { adminUploadMap_(req.title, req.mimeType, req.data); return getHome_(user); },
  },
  adminDeleteMap: {
    admin: true,
    run: function (req, user) { adminDeleteMap_(req.id); return getHome_(user); },
  },
  adminAddMapLink: {
    admin: true,
    run: function (req, user) { adminAddMapLink_(req.name, req.url); return getHome_(user); },
  },
  adminDeleteMapLink: {
    admin: true,
    run: function (req, user) { adminDeleteMapLink_(req.name); return getHome_(user); },
  },
  // 內容編輯：kind 是 notice（公告）、event（主要活動）、emergency（緊急聯絡人）、guide（志工須知）、job（工作說明）
  adminContent: { admin: true, run: function () { return adminContent_(); } },
  adminSaveContent: {
    admin: true,
    run: function (req) { adminSaveContent_(req.kind, req.id, req.expect, req.values); return adminContent_(); },
  },
  adminDeleteContent: {
    admin: true,
    run: function (req) { adminDeleteContent_(req.kind, req.id, req.expect); return adminContent_(); },
  },
};

/** date、shift 沒給時，用今天和現在的班次（活動前用第 1 天第 1 班）。 */
function getAdminData_(date, shift) {
  const settings = getSettings_();
  const slot = date && shift ? { date: date, shift: shift } : defaultSlot_(settings);
  const reports = adminReports_();
  return {
    updatedAt: reports.updatedAt,
    reports: reports.reports,
    days: settings.days,
    shifts: settings.shifts,
    today: todayLabel_(settings),
    attendance: adminAttendance_(slot.date, slot.shift),
    day: adminDay_(slot.date),
    schedule: adminSchedule_(slot.date, slot.shift),
  };
}

function getHome_(user) {
  const settings = getSettings_();
  const days = getMyTasks_(user).days;
  return {
    user: user,
    event: getEvent_(),
    days: days,
    info: getInfo_(),
    map: getMap_(),
    notice: getNotice_(),
    status: getStatus_(user, settings, days),
    reports: getMyReports_(user),
    // 只有管理者拿得到，給「管理」分頁的紅點用
    openReports: user.isAdmin ? countOpenReports_() : 0,
  };
}

/** 活動基本資料（不含管理者密碼等內部設定）。 */
function getEvent_() {
  const s = getSettings_();
  return { name: s.eventName, days: s.days, shifts: s.shifts };
}

function doPost(e) {
  // 每次呼叫從頭讀 Sheets（正式環境本來就是；測試時連續呼叫也要一樣）
  clearTableCache_();
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const action = ACTIONS[req.action];
    if (!action) throw new AppError_('unknown_action');
    const user = action.public ? null : authenticate_(req.token);
    if (action.admin) requireAdmin_(user, req.adminToken);
    return json_({ ok: true, data: action.run(req, user) });
  } catch (err) {
    return json_({ ok: false, error: toErrorCode_(err) });
  }
}

/** 用瀏覽器打開 Web App 網址時，確認服務有在運作。 */
function doGet() {
  return json_({ ok: true, data: 'ok' });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/** 預期中的錯誤（登入失敗等），帶錯誤代碼給前端。 */
function AppError_(code) {
  this.code = code;
}

function toErrorCode_(err) {
  if (err instanceof AppError_) return err.code;
  if (err instanceof SyntaxError) return 'bad_request';
  console.error(err && err.stack || err);
  return 'server_error';
}
