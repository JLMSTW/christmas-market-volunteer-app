/**
 * 志工寫入的紀錄：簽到、確認紀錄、回報。
 * 讀取時只回傳登入者自己的資料。
 */
const ITEM = { notice: '志工須知', tasks: '今日任務' };

const REPORT_CATEGORIES = {
  equipment: '設備／物品',
  visitor: '遊客狀況',
  staffing: '人力不足',
  other: '其他',
};
const REPORT_OPEN = '未處理';
const REPORT_DONE = '已處理';
const MAX_REPORT_LENGTH = 1000;

// ---- 狀態 ----

/** 首頁要用的狀態：今天的簽到、志工須知是否確認、每天的任務確認狀態。 */
function getStatus_(user, settings, days) {
  const today = todayLabel_(settings);
  const checkin = today ? findCheckin_(user, today) : null;
  const confirmations = readTable_(SHEET.confirmations).filter(function (r) { return r['志工'] === user.name; });

  const taskStatus = {};
  days.forEach(function (d) {
    if (d.tasks.length === 0) return;
    const r = findConfirmation_(confirmations, ITEM.tasks, d.date);
    if (!r || !r['確認時間']) return;
    taskStatus[d.date] = r['任務摘要'] === taskDigest_(d.tasks) ? 'confirmed' : 'updated';
  });

  const notice = findConfirmation_(confirmations, ITEM.notice, '');
  return {
    today: today,
    checkIn: checkin ? checkin['簽到時間'] : '',
    checkOut: checkin ? checkin['簽退時間'] : '',
    noticeConfirmed: Boolean(notice && notice['確認時間']),
    tasks: taskStatus,
  };
}

/**
 * 一天任務內容的摘要。確認時記下來，之後內容改了（從管理頁面或直接改 Sheets）
 * 摘要就會不同，App 據此顯示「你的任務有更新」。
 */
function taskDigest_(tasks) {
  const content = JSON.stringify(tasks.map(function (t) {
    return [t.shift, t.group + (t.isLeader ? '★' : ''), t.job, t.start, t.end, t.note];
  }));
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, content, Utilities.Charset.UTF_8);
  return bytes.slice(0, 5).map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

// ---- 簽到／簽退 ----

function checkIn_(user) {
  const today = requireToday_();
  withLock_(function () {
    if (findCheckin_(user, today)) return; // 已經簽過，不重複寫
    appendRecord_(SHEET.checkins, { '志工': user.name, '日期': today, '簽到時間': nowText_('HH:mm') });
  });
}

function checkOut_(user) {
  const today = requireToday_();
  withLock_(function () {
    const row = findCheckin_(user, today);
    if (!row) throw new AppError_('not_checked_in');
    if (!row['簽退時間']) updateRecord_(SHEET.checkins, row._row, { '簽退時間': nowText_('HH:mm') });
  });
}

function findCheckin_(user, day) {
  return readTable_(SHEET.checkins).filter(function (r) {
    return r['志工'] === user.name && r['日期'] === day;
  })[0] || null;
}

function requireToday_() {
  const today = todayLabel_(getSettings_());
  if (!today) throw new AppError_('not_event_day');
  return today;
}

// ---- 志工須知、任務確認 ----

/** 記錄第一次打開的時間。item 是 'notice' 或 'tasks'；tasks 要帶日期。 */
function markOpened_(user, item, date) {
  const key = itemKey_(item, date);
  withLock_(function () {
    const rows = readTable_(SHEET.confirmations).filter(function (r) { return r['志工'] === user.name; });
    if (findConfirmation_(rows, key.item, key.date)) return;
    appendRecord_(SHEET.confirmations, {
      '志工': user.name, '項目': key.item, '日期': key.date, '開啟時間': nowText_('M/d HH:mm'),
    });
  });
}

/** 志工須知：整個活動確認一次。 */
function confirmNotice_(user) {
  confirm_(user, ITEM.notice, '', {});
}

/** 任務：每個出勤日確認一次；任務被改過後再確認，會更新確認時間和摘要。 */
function confirmTasks_(user, date) {
  const day = getMyTasks_(user).days.filter(function (d) { return d.date === date; })[0];
  if (!day || day.tasks.length === 0) throw new AppError_('no_tasks');
  confirm_(user, ITEM.tasks, date, { '任務摘要': taskDigest_(day.tasks) });
}

function confirm_(user, item, date, extra) {
  const now = nowText_('M/d HH:mm');
  withLock_(function () {
    const rows = readTable_(SHEET.confirmations).filter(function (r) { return r['志工'] === user.name; });
    const row = findConfirmation_(rows, item, date);
    const fields = Object.assign({ '確認時間': now }, extra);
    if (row) {
      if (!row['開啟時間']) fields['開啟時間'] = now;
      updateRecord_(SHEET.confirmations, row._row, fields);
    } else {
      appendRecord_(SHEET.confirmations, Object.assign({
        '志工': user.name, '項目': item, '日期': date, '開啟時間': now,
      }, fields));
    }
  });
}

function findConfirmation_(rows, item, date) {
  return rows.filter(function (r) { return r['項目'] === item && r['日期'] === date; })[0] || null;
}

function itemKey_(item, date) {
  if (item === 'notice') return { item: ITEM.notice, date: '' };
  if (item === 'tasks' && getSettings_().days.indexOf(date) !== -1) return { item: ITEM.tasks, date: date };
  throw new AppError_('bad_request');
}

// ---- 回報 ----

/** 送出回報。日期、班次、工作依現在時間從自己的任務自動帶入。 */
function submitReport_(user, category, text) {
  text = String(text || '').trim();
  if (!REPORT_CATEGORIES[category]) throw new AppError_('bad_request');
  if (!text) throw new AppError_('report_empty');
  if (text.length > MAX_REPORT_LENGTH) throw new AppError_('report_too_long');

  const task = currentTask_(user);
  withLock_(function () {
    appendRecord_(SHEET.reports, {
      '時間': nowText_('M/d HH:mm'),
      '志工': user.name,
      '日期': task ? task.date : '',
      '班次': task ? task.shift : '',
      '工作': task ? task.job : '',
      '類別': REPORT_CATEGORIES[category],
      '說明': text,
      '狀態': REPORT_OPEN,
    });
  });
}

/** 今天進行中的任務；沒有就取下一項，再沒有就取最後一項。不是活動日回傳 null。 */
function currentTask_(user) {
  const day = getMyTasks_(user).days.filter(function (d) { return d.isToday; })[0];
  if (!day || day.tasks.length === 0) return null;
  const now = nowText_('HH:mm');
  return day.tasks.filter(function (t) { return t.end > now; })[0] || day.tasks[day.tasks.length - 1];
}

/** 自己送出的回報，新的在前。 */
function getMyReports_(user) {
  const codes = {};
  Object.keys(REPORT_CATEGORIES).forEach(function (k) { codes[REPORT_CATEGORIES[k]] = k; });
  return readTable_(SHEET.reports)
    .filter(function (r) { return r['志工'] === user.name; })
    .reverse()
    .map(function (r) {
      return {
        time: r['時間'],
        category: codes[r['類別']] || '',
        categoryText: r['類別'],
        text: r['說明'],
        status: r['狀態'] === REPORT_DONE ? 'done' : 'open',
      };
    });
}

// ---- 志工須知內容 ----

function getNotice_() {
  return readTable_(SHEET.notice)
    .filter(function (r) { return r['標題'] || r['內容']; })
    .sort(function (a, b) { return Number(a['順序']) - Number(b['順序']); })
    .map(function (r) { return { title: r['標題'], text: r['內容'] }; });
}
