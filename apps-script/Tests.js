/**
 * 第 2 步的測試：登入、讀取自己的任務。只讀不改。
 * 在編輯器選這個函式按「執行」，結果在「執行記錄」。記錄裡不會出現手機號碼。
 */
function testLoginAndTasks() {
  const volunteers = readTable_(SHEET.volunteers);
  const v = volunteers.filter(function (x) { return x['角色'] !== '管理者'; })[0] || volunteers[0];
  const pin = phoneLast4_(v['手機']);
  check_('「志工」分頁第一位志工的手機有 4 碼以上數字', pin !== null);

  // 正確登入
  const res = callApi_({ action: 'login', name: v['姓名'], pin: pin });
  check_('用正確的末 4 碼可以登入', res.ok);
  const token = res.data.token;

  // 錯誤登入（用完清掉失敗次數，不影響之後登入）
  const wrongPin = pin === '0000' ? '1111' : '0000';
  const bad = callApi_({ action: 'login', name: v['姓名'], pin: wrongPin });
  check_('末 4 碼錯誤時登入失敗', !bad.ok && bad.error === 'login_failed');
  CacheService.getScriptCache().remove('fail:' + v['姓名']);

  const nobody = callApi_({ action: 'login', name: '不存在的人', pin: '1234' });
  check_('不存在的姓名，錯誤訊息跟末 4 碼錯誤一樣', !nobody.ok && nobody.error === 'login_failed');

  // token
  const me = callApi_({ action: 'me', token: token });
  check_('用 token 可以讀到自己的資料', me.ok && me.data.user.name === v['姓名']);
  Logger.log('    活動：' + me.data.event.name + '｜日期：' + me.data.event.days.join('、') +
    '｜班次：' + me.data.event.shifts.map(function (s) { return s.name + ' ' + s.start + '–' + s.end; }).join('、'));

  const forged = callApi_({ action: 'me', token: token.slice(0, -2) + 'xx' });
  check_('竄改過的 token 會被拒絕', !forged.ok && forged.error === 'auth_required');
  const noToken = callApi_({ action: 'myTasks' });
  check_('沒有 token 讀不到任務', !noToken.ok && noToken.error === 'auth_required');

  // 我的任務
  const tasks = callApi_({ action: 'myTasks', token: token });
  check_('可以讀到自己的任務', tasks.ok);
  Logger.log('    ' + v['姓名'] + ' 的任務：');
  tasks.data.days.forEach(function (d) {
    const list = d.tasks.map(function (t) {
      return t.start + '–' + t.end + ' ' + t.job + '（' + t.location + '）' +
        t.group + (t.isLeader ? '★' : '') + (t.note ? ' 特殊事項：' + t.note : '');
    });
    Logger.log('      ' + d.date + (d.isToday ? '［今天］' : '') + '：' + (list.join('；') || '無排班'));
  });
  const others = tasks.data.days.some(function (d) {
    return d.tasks.some(function (t) { return t.date !== d.date; });
  });
  check_('任務都放在正確的日期底下', !others);

  // 首頁
  const home = callApi_({ action: 'home', token: token });
  check_('可以讀到首頁資料', home.ok && home.data.days.length === me.data.event.days.length);
  const count = function (type) {
    return home.data.info.filter(function (i) { return i.type === type; }).length;
  };
  Logger.log('    資訊：緊急聯絡人 ' + count('emergency') + ' 筆、主要活動 ' + count('event') +
    ' 筆、公告 ' + count('notice') + ' 筆');
  const pub = callApi_({ action: 'event' });
  check_('沒登入也讀得到活動名稱，但讀不到管理者密碼',
    pub.ok && pub.data.name && !('adminPassword' in pub.data));

  Logger.log('全部測試完成。');
}

/**
 * 第 4 步的測試：簽到、志工須知、任務確認、回報。
 * 會暫時寫入「簽到」「確認紀錄」「回報」，測完自動還原成測試前的內容。
 */
function testCheckInConfirmReport() {
  const v = readTable_(SHEET.volunteers).filter(function (x) { return x['角色'] !== '管理者'; })[0];
  const token = callApi_({ action: 'login', name: v['姓名'], pin: phoneLast4_(v['手機']) }).data.token;
  const snapshots = [SHEET.checkins, SHEET.confirmations, SHEET.reports].map(snapshotSheet_);
  const previousTestDay = getTestDay_();

  try {
    check_('「確認紀錄」有「任務摘要」欄位',
      (function () { try { columnIndex_(getSheet_(SHEET.confirmations), '任務摘要'); return true; } catch (e) { return false; } })());

    const firstDay = callApi_({ action: 'myTasks', token: token }).data.days
      .filter(function (d) { return d.tasks.length > 0; })[0];
    check_(v['姓名'] + ' 至少有一天有排班', Boolean(firstDay));
    setTestDay_(firstDay.date);
    Logger.log('    模擬今天＝' + firstDay.date);

    // 簽到／簽退
    let home = callApi_({ action: 'checkIn', token: token });
    check_('可以簽到', home.ok && home.data.status.checkIn !== '');
    callApi_({ action: 'checkIn', token: token });
    const rows = readTable_(SHEET.checkins).filter(function (r) {
      return r['志工'] === v['姓名'] && r['日期'] === firstDay.date;
    });
    check_('重複按簽到不會多一列', rows.length === 1);
    home = callApi_({ action: 'checkOut', token: token });
    check_('可以簽退', home.ok && home.data.status.checkOut !== '');

    // 志工須知
    check_('讀得到志工須知內容', home.data.notice.length > 0);
    callApi_({ action: 'markOpened', token: token, item: 'notice' });
    home = callApi_({ action: 'confirmNotice', token: token });
    check_('志工須知確認後狀態變成已確認', home.ok && home.data.status.noticeConfirmed);

    // 任務確認
    callApi_({ action: 'markOpened', token: token, item: 'tasks', date: firstDay.date });
    home = callApi_({ action: 'confirmTasks', token: token, date: firstDay.date });
    check_('任務確認後狀態變成已確認', home.ok && home.data.status.tasks[firstDay.date] === 'confirmed');

    // 模擬任務被改過：把記下的摘要換掉
    const conf = readTable_(SHEET.confirmations).filter(function (r) {
      return r['志工'] === v['姓名'] && r['項目'] === ITEM.tasks && r['日期'] === firstDay.date;
    })[0];
    updateRecord_(SHEET.confirmations, conf._row, { '任務摘要': 'changed' });
    home = callApi_({ action: 'home', token: token });
    check_('任務內容改過後，狀態變成「有更新」', home.data.status.tasks[firstDay.date] === 'updated');
    home = callApi_({ action: 'confirmTasks', token: token, date: firstDay.date });
    check_('重新確認後恢復成已確認', home.data.status.tasks[firstDay.date] === 'confirmed');

    // 回報
    home = callApi_({ action: 'submitReport', token: token, category: 'equipment', text: '測試回報' });
    check_('可以送出回報', home.ok && home.data.reports[0].text === '測試回報' && home.data.reports[0].status === 'open');
    const report = readTable_(SHEET.reports).pop();
    check_('回報自動帶入日期、班次、工作', report['日期'] === firstDay.date && report['班次'] !== '' && report['工作'] !== '');
    check_('空白的回報會被擋下',
      callApi_({ action: 'submitReport', token: token, category: 'other', text: '  ' }).error === 'report_empty');
    check_('不存在的類別會被擋下',
      callApi_({ action: 'submitReport', token: token, category: 'xxx', text: 'a' }).error === 'bad_request');

    // 非活動日
    setTestDay_('');
    if (!todayLabel_(getSettings_())) {
      check_('不是活動日不能簽到', callApi_({ action: 'checkIn', token: token }).error === 'not_event_day');
    }
  } finally {
    snapshots.forEach(restoreSheet_);
    setTestDay_(previousTestDay);
    Logger.log('    已還原「簽到」「確認紀錄」「回報」和模擬活動日設定。');
  }
  Logger.log('全部測試完成。');
}

/**
 * 總覽「出勤狀況」的測試。會暫時模擬活動日、寫入「簽到」「確認紀錄」，測完自動還原。
 */
function testAttendance() {
  const volunteers = readTable_(SHEET.volunteers);
  const admin = volunteers.filter(function (x) { return x['角色'] === '管理者'; })[0];
  const vol = volunteers.filter(function (x) { return x['角色'] !== '管理者'; })[0];
  const adminLoginToken = callApi_({ action: 'login', name: admin['姓名'], pin: phoneLast4_(admin['手機']) }).data.token;
  const volToken = callApi_({ action: 'login', name: vol['姓名'], pin: phoneLast4_(vol['手機']) }).data.token;
  const adminToken = signAdminToken_(admin['姓名'], getAdminPassword_());
  const snapshots = [SHEET.checkins, SHEET.confirmations].map(snapshotSheet_);
  const previousTestDay = getTestDay_();
  const adminApi = function (params) {
    return callApi_(Object.assign({ action: 'adminData', token: adminLoginToken, adminToken: adminToken }, params));
  };
  const personIn = function (res) {
    return res.data.attendance.people.filter(function (p) { return p.name === vol['姓名']; })[0];
  };

  try {
    const firstDay = callApi_({ action: 'myTasks', token: volToken }).data.days
      .filter(function (d) { return d.tasks.length > 0; })[0];
    const shift = firstDay.tasks[0].shift;
    setTestDay_(firstDay.date);
    Logger.log('    模擬今天＝' + firstDay.date + '，看' + shift);

    const def = adminApi({});
    check_('沒指定時，預設顯示今天', def.ok && def.data.attendance.date === firstDay.date);

    let res = adminApi({ date: firstDay.date, shift: shift });
    let p = personIn(res);
    check_(vol['姓名'] + ' 在這班的名單裡', Boolean(p));
    check_('今天的班會統計簽到', res.data.attendance.checkinApplies);

    // 先清掉這個人的紀錄，從「都還沒做」開始
    restoreSheet_({ name: SHEET.checkins, values: [[]].concat(snapshots[0].values.slice(1).filter(function (r) { return r[0] !== vol['姓名']; })) });
    restoreSheet_({ name: SHEET.confirmations, values: [[]].concat(snapshots[1].values.slice(1).filter(function (r) { return r[0] !== vol['姓名']; })) });
    p = personIn(adminApi({ date: firstDay.date, shift: shift }));
    check_('還沒簽到、沒確認時，三項都是未完成', !p.checkedIn && !p.noticeConfirmed && p.taskStatus === 'none');

    callApi_({ action: 'checkIn', token: volToken });
    callApi_({ action: 'confirmNotice', token: volToken });
    callApi_({ action: 'confirmTasks', token: volToken, date: firstDay.date });
    res = adminApi({ date: firstDay.date, shift: shift });
    p = personIn(res);
    check_('志工簽到、確認後，總覽看到三項都完成', p.checkedIn && p.noticeConfirmed && p.taskStatus === 'confirmed');

    const a = res.data.attendance;
    const count = function (fn) { return a.people.filter(fn).length + ' / ' + a.people.length; };
    Logger.log('    簽到 ' + count(function (x) { return x.checkedIn; }) +
      '｜志工須知 ' + count(function (x) { return x.noticeConfirmed; }) +
      '｜任務確認 ' + count(function (x) { return x.taskStatus === 'confirmed'; }));
    Logger.log('    有空但未排班：' + (a.available.join('、') || '（沒有）'));

    const later = adminApi({ date: res.data.days[res.data.days.length - 1], shift: shift });
    check_('還沒到的日子不統計簽到', later.ok && !later.data.attendance.checkinApplies);
    check_('不存在的日期會被擋下', adminApi({ date: '13/40', shift: shift }).error === 'bad_request');
  } finally {
    snapshots.forEach(restoreSheet_);
    setTestDay_(previousTestDay);
    Logger.log('    已還原「簽到」「確認紀錄」和模擬活動日設定。');
  }
  Logger.log('全部測試完成。');
}

/**
 * 總覽「全天場景」的測試。只讀不改（暫時模擬活動日，測完還原）。
 */
function testAdminDay() {
  const volunteers = readTable_(SHEET.volunteers);
  const admin = volunteers.filter(function (x) { return x['角色'] === '管理者'; })[0];
  const vol = volunteers.filter(function (x) { return x['角色'] !== '管理者'; })[0];
  const loginToken = callApi_({ action: 'login', name: admin['姓名'], pin: phoneLast4_(admin['手機']) }).data.token;
  const volToken = callApi_({ action: 'login', name: vol['姓名'], pin: phoneLast4_(vol['手機']) }).data.token;
  const adminToken = signAdminToken_(admin['姓名'], getAdminPassword_());
  const previousTestDay = getTestDay_();

  try {
    const firstDay = callApi_({ action: 'myTasks', token: volToken }).data.days
      .filter(function (d) { return d.tasks.length > 0; })[0];
    setTestDay_(firstDay.date);

    const res = callApi_({
      action: 'adminData', token: loginToken, adminToken: adminToken,
      date: firstDay.date, shift: firstDay.tasks[0].shift,
    });
    check_('讀得到全天場景', res.ok && res.data.day.date === firstDay.date && res.data.day.isToday);
    const day = res.data.day;
    const mine = day.tasks.filter(function (t) { return t.name === vol['姓名']; });
    const describe = function (list) {
      return list.map(function (t) { return t.shift + ' ' + t.start + '–' + t.end + ' 工作「' + t.job + '」'; }).join('；');
    };
    Logger.log('    志工端：' + describe(firstDay.tasks));
    Logger.log('    時間軸：' + describe(mine));
    check_(vol['姓名'] + ' 的任務都在時間軸上', mine.length === firstDay.tasks.length);
    check_('每項任務都有工作列', day.tasks.every(function (t) {
      return day.jobs.some(function (j) { return j.name === t.job; });
    }));

    const shiftCount = function (name) {
      return day.tasks.filter(function (t) { return t.shift === name; })
        .map(function (t) { return t.name; })
        .filter(function (n, i, all) { return all.indexOf(n) === i; }).length;
    };
    Logger.log('    ' + day.date + '：' + res.data.shifts.map(function (s) { return s.name + ' ' + shiftCount(s.name) + ' 人'; }).join('、') +
      '、工作 ' + day.jobs.length + ' 項、主要活動 ' + day.events.length + ' 項');
    const unavailable = day.tasks.filter(function (t) { return !t.available; });
    Logger.log('    排到沒空的人：' + (unavailable.map(function (t) { return t.name + '（' + t.shift + ' ' + t.job + '）'; }).join('、') || '沒有'));
  } finally {
    setTestDay_(previousTestDay);
  }
  Logger.log('全部測試完成。');
}

/**
 * 第 5 步（管理者密碼、回報清單）的測試。
 * 會暫時寫入「回報」，測完自動還原。記錄裡不會出現密碼和電話。
 */
function testAdminReports() {
  const volunteers = readTable_(SHEET.volunteers);
  const admin = volunteers.filter(function (x) { return x['角色'] === '管理者'; })[0];
  const vol = volunteers.filter(function (x) { return x['角色'] !== '管理者'; })[0];
  check_('「志工」分頁至少有一位管理者', Boolean(admin));
  const adminToken0 = callApi_({ action: 'login', name: admin['姓名'], pin: phoneLast4_(admin['手機']) }).data.token;
  const volToken = callApi_({ action: 'login', name: vol['姓名'], pin: phoneLast4_(vol['手機']) }).data.token;
  const snapshot = snapshotSheet_(SHEET.reports);

  try {
    const password = getSettings_().adminPassword;
    check_('「設定」已經填了管理者密碼', Boolean(password) && password !== ADMIN_PASSWORD_PLACEHOLDER);

    // 密碼
    const notAdmin = callApi_({ action: 'adminLogin', token: volToken, password: password });
    check_('一般志工就算知道密碼也進不了管理頁面', !notAdmin.ok && notAdmin.error === 'forbidden');
    const wrong = callApi_({ action: 'adminLogin', token: adminToken0, password: password + 'x' });
    check_('密碼錯誤進不去', !wrong.ok && wrong.error === 'admin_failed');
    CacheService.getScriptCache().remove('adminfail:' + admin['姓名']);
    const noPass = callApi_({ action: 'adminData', token: adminToken0 });
    check_('沒輸入密碼讀不到回報清單', !noPass.ok && noPass.error === 'admin_required');
    const ok = callApi_({ action: 'adminLogin', token: adminToken0, password: password });
    check_('密碼正確可以進入', ok.ok && Boolean(ok.data.adminToken));
    const adminToken = ok.data.adminToken;
    const stolen = callApi_({ action: 'adminData', token: volToken, adminToken: adminToken });
    check_('一般志工拿到管理者憑證也沒用', !stolen.ok && stolen.error === 'forbidden');

    // 回報清單
    callApi_({ action: 'submitReport', token: volToken, category: 'staffing', text: '測試：管理者回報清單' });
    const home = callApi_({ action: 'home', token: adminToken0 });
    check_('管理者首頁有未處理回報數', home.data.openReports >= 1);
    let list = callApi_({ action: 'adminData', token: adminToken0, adminToken: adminToken });
    const r = list.data.reports[0];
    check_('回報清單最上面是剛送出的回報', r.text === '測試：管理者回報清單' && r.status === 'open');
    check_('回報附上志工電話', r.phone !== '');
    Logger.log('    ' + r.time + ' ' + r.volunteer + ' · ' + (r.group ? r.group + ' 組' + (r.isLeader ? '組長' : '') : '無組別') +
      ' · ' + (r.job || '無工作') + ' · ' + r.categoryText);

    list = callApi_({
      action: 'adminUpdateReport', token: adminToken0, adminToken: adminToken,
      id: r.id, time: r.time, volunteer: r.volunteer, status: 'done', note: '測試備註',
    });
    const updated = list.data.reports[0];
    check_('可以標成已處理並寫備註', updated.status === 'done' && updated.note === '測試備註');
    const mine = callApi_({ action: 'home', token: volToken }).data.reports[0];
    check_('志工那邊看到狀態變成已處理', mine.status === 'done');

    const bad = callApi_({
      action: 'adminUpdateReport', token: adminToken0, adminToken: adminToken,
      id: r.id, time: 'xx', volunteer: r.volunteer, status: 'open', note: '',
    });
    check_('回報對不上時不會改錯列', !bad.ok && bad.error === 'report_changed');
  } finally {
    restoreSheet_(snapshot);
    Logger.log('    已還原「回報」。');
  }
  Logger.log('全部測試完成。');
}

/**
 * 錯 5 次鎖定的測試。會暫時在「志工」分頁的「登入鎖定」欄寫入鎖定，測完自動清掉。
 */
function testLoginLock() {
  const volunteers = readTable_(SHEET.volunteers);
  const admin = volunteers.filter(function (x) { return x['角色'] === '管理者'; })[0];
  const vol = volunteers.filter(function (x) { return x['角色'] !== '管理者'; })[0];
  check_('「志工」分頁有「登入鎖定」欄位',
    (function () { try { columnIndex_(getSheet_(SHEET.volunteers), LOCK_COLUMN); return true; } catch (e) { return false; } })());
  check_('測試用的兩個人目前都沒有被鎖定', !vol[LOCK_COLUMN] && !admin[LOCK_COLUMN]);

  const pin = phoneLast4_(vol['手機']);
  const wrongPin = pin === '0000' ? '1111' : '0000';
  const lockOf = function (person) { return findVolunteer_(person['姓名'])[LOCK_COLUMN] || ''; };

  try {
    // 志工登入
    for (let i = 1; i <= 4; i++) {
      callApi_({ action: 'login', name: vol['姓名'], pin: wrongPin });
    }
    check_('錯 4 次還沒鎖', lockOf(vol) === '');
    const fifth = callApi_({ action: 'login', name: vol['姓名'], pin: wrongPin });
    check_('錯第 5 次被鎖定，顯示請聯絡管理者', fifth.error === 'login_locked');
    check_('「登入鎖定」欄寫入鎖定原因', lockOf(vol).indexOf(LOCK_LOGIN) === 0);
    Logger.log('    「登入鎖定」欄：' + lockOf(vol));
    check_('鎖定後就算末 4 碼正確也進不去',
      callApi_({ action: 'login', name: vol['姓名'], pin: pin }).error === 'login_locked');
    updateRecord_(SHEET.volunteers, findVolunteer_(vol['姓名'])._row, { [LOCK_COLUMN]: '' });
    check_('管理者清空那一格後可以登入', callApi_({ action: 'login', name: vol['姓名'], pin: pin }).ok);

    // 管理者密碼
    const password = getSettings_().adminPassword;
    const adminToken = callApi_({ action: 'login', name: admin['姓名'], pin: phoneLast4_(admin['手機']) }).data.token;
    let res;
    for (let i = 1; i <= 5; i++) {
      res = callApi_({ action: 'adminLogin', token: adminToken, password: password + 'x' });
    }
    check_('管理者密碼錯 5 次被鎖定', res.error === 'admin_locked' && lockOf(admin).indexOf(LOCK_ADMIN) === 0);
    check_('鎖定後密碼正確也進不了管理頁面',
      callApi_({ action: 'adminLogin', token: adminToken, password: password }).error === 'admin_locked');
    check_('管理者密碼被鎖，一般登入照常可以用',
      callApi_({ action: 'login', name: admin['姓名'], pin: phoneLast4_(admin['手機']) }).ok);
  } finally {
    [vol, admin].forEach(function (p) {
      updateRecord_(SHEET.volunteers, findVolunteer_(p['姓名'])._row, { [LOCK_COLUMN]: '' });
      CacheService.getScriptCache().removeAll(['fail:' + p['姓名'], 'adminfail:' + p['姓名']]);
    });
    Logger.log('    已清除測試造成的鎖定。');
  }
  Logger.log('全部測試完成。');
}

/**
 * 排班（加人、修改、套用到整組、移除）的測試。
 * 會暫時改「排班總表」，測完連公式一起還原。
 */
function testSchedule() {
  const volunteers = readTable_(SHEET.volunteers);
  const admin = volunteers.filter(function (x) { return x['角色'] === '管理者'; })[0];
  const vol = volunteers.filter(function (x) { return x['角色'] !== '管理者'; })[0];
  const loginToken = callApi_({ action: 'login', name: admin['姓名'], pin: phoneLast4_(admin['手機']) }).data.token;
  const volToken = callApi_({ action: 'login', name: vol['姓名'], pin: phoneLast4_(vol['手機']) }).data.token;
  const adminToken = signAdminToken_(admin['姓名'], getAdminPassword_());
  const api = function (action, params) {
    return callApi_(Object.assign({ action: action, token: loginToken, adminToken: adminToken }, params));
  };
  const snapshot = snapshotSheetWithFormulas_(SHEET.schedule);
  const formulaColumn = '地點（自動）';

  try {
    const firstDay = callApi_({ action: 'myTasks', token: volToken }).data.days
      .filter(function (d) { return d.tasks.length > 0; })[0];
    const date = firstDay.date;
    const shift = firstDay.tasks[0].shift;
    const slot = { date: date, shift: shift };

    let data = api('adminData', slot).data;
    const before = data.schedule.rows.length;
    const volRow = data.schedule.rows.filter(function (r) { return r.name === vol['姓名']; })[0];
    check_('排班畫面讀得到 ' + vol['姓名'] + ' 這班的任務', Boolean(volRow));
    const job = data.schedule.jobs.filter(function (j) { return j.name !== volRow.job; })[0] || data.schedule.jobs[0];

    // 加人：寫進空著的列，公式要還在
    const task = { date: date, shift: shift, name: admin['姓名'], job: job.name, start: '', end: '', group: volRow.group, note: '測試' };
    data = api('scheduleAdd', Object.assign({ task: task }, slot)).data;
    const added = data.schedule.rows.filter(function (r) { return r.name === admin['姓名'] && r.note === '測試'; })[0];
    check_('可以加人', data.schedule.rows.length === before + 1 && Boolean(added));
    check_('沒填時間時用班次時間', added.start === data.schedule.shiftStart && added.end === data.schedule.shiftEnd);
    const sheet = getSheet_(SHEET.schedule);
    check_('加人的那一列，公式欄還在', sheet.getRange(added.id, columnIndex_(sheet, formulaColumn)).getFormula() !== '');

    // 修改
    const expect = { name: admin['姓名'], date: date, shift: shift, job: job.name };
    data = api('scheduleUpdate', Object.assign({
      id: added.id, expect: expect,
      task: Object.assign({}, task, { start: '12:00', end: '13:30', note: '測試改過' }),
    }, slot)).data;
    const updated = data.schedule.rows.filter(function (r) { return r.id === added.id; })[0];
    check_('可以改時間和特殊事項', updated.start === '12:00' && updated.end === '13:30' && updated.note === '測試改過');

    // 套用到整組：同組的人工作和時間一起改
    if (volRow.group) {
      data = api('scheduleUpdate', Object.assign({
        id: added.id, expect: expect, applyToGroup: true,
        task: Object.assign({}, task, { start: '12:15', end: '13:45' }),
      }, slot)).data;
      const volAfter = data.schedule.rows.filter(function (r) { return r.id === volRow.id; })[0];
      check_('套用到整組時，同組的人時間一起改', volAfter.start === '12:15' && volAfter.end === '13:45' && volAfter.job === job.name);
      const volHome = callApi_({ action: 'home', token: volToken }).data;
      Logger.log('    ' + vol['姓名'] + ' 的任務確認狀態：' + (volHome.status.tasks[date] || '尚未確認'));
    }

    // 防呆
    check_('有人同時改過時，不會蓋掉',
      api('scheduleUpdate', Object.assign({ id: added.id, expect: Object.assign({}, expect, { job: 'xx' }), task: task }, slot)).error === 'schedule_changed');
    check_('結束時間早於開始時間會被擋下',
      api('scheduleUpdate', Object.assign({ id: added.id, expect: expect, task: Object.assign({}, task, { start: '15:00', end: '14:00' }) }, slot)).error === 'bad_time');
    check_('不存在的志工會被擋下',
      api('scheduleAdd', Object.assign({ task: Object.assign({}, task, { name: '不存在的人' }) }, slot)).error === 'bad_request');

    // 移除：清空內容，公式留著
    data = api('scheduleRemove', Object.assign({ id: added.id, expect: expect }, slot)).data;
    check_('可以移除', data.schedule.rows.every(function (r) { return r.id !== added.id; }));
    check_('移除後那一列的公式還在', sheet.getRange(added.id, columnIndex_(sheet, formulaColumn)).getFormula() !== '');
  } finally {
    restoreSheetWithFormulas_(snapshot);
    Logger.log('    已還原「排班總表」（含公式）。');
  }
  Logger.log('全部測試完成。');
}

/**
 * 會場地圖的測試。「地圖連結」是資料夾時，會上傳一張 1 像素的測試圖再刪掉（進垃圾桶）。
 * 第一次執行會要求雲端硬碟的權限，按「允許」。
 */
function testMap() {
  const volunteers = readTable_(SHEET.volunteers);
  const admin = volunteers.filter(function (x) { return x['角色'] === '管理者'; })[0];
  const vol = volunteers.filter(function (x) { return x['角色'] !== '管理者'; })[0];
  const loginToken = callApi_({ action: 'login', name: admin['姓名'], pin: phoneLast4_(admin['手機']) }).data.token;
  const volToken = callApi_({ action: 'login', name: vol['姓名'], pin: phoneLast4_(vol['手機']) }).data.token;
  const adminToken = signAdminToken_(admin['姓名'], getAdminPassword_());

  let map = callApi_({ action: 'home', token: volToken }).data.map;
  check_('讀得到地圖資料', Boolean(map) && !map.imageError);
  Logger.log('    地圖圖片 ' + map.images.length + ' 張：' + (map.images.map(function (i) { return i.title || '（未命名）'; }).join('、') || '沒有'));
  Logger.log('    連結：' + (map.links.map(function (l) { return l.name; }).join('、') || '沒有') + '｜主要位置 ' + map.places.length + ' 個');

  // 連結：新增、同名更新、刪除（測完還原「設定」）
  const settingsSnapshot = snapshotSheetWithFormulas_(SHEET.settings);
  try {
    const linkCount = map.links.length;
    check_('一般志工不能新增連結',
      callApi_({ action: 'adminAddMapLink', token: volToken, adminToken: adminToken, name: 'x', url: 'https://example.com' }).error === 'forbidden');
    check_('網址要是 https 開頭',
      callApi_({ action: 'adminAddMapLink', token: loginToken, adminToken: adminToken, name: '測試連結', url: 'example.com' }).error === 'link_url_invalid');
    map = callApi_({ action: 'adminAddMapLink', token: loginToken, adminToken: adminToken, name: '測試連結', url: 'https://example.com/a' }).data.map;
    check_('可以新增連結', map.links.length === linkCount + 1 && map.links.some(function (l) { return l.name === '測試連結'; }));
    map = callApi_({ action: 'adminAddMapLink', token: loginToken, adminToken: adminToken, name: '測試連結', url: 'https://example.com/b' }).data.map;
    check_('同名的連結會換成新網址，不會多一個',
      map.links.length === linkCount + 1 && map.links.filter(function (l) { return l.name === '測試連結'; })[0].url === 'https://example.com/b');
    map = callApi_({ action: 'adminDeleteMapLink', token: loginToken, adminToken: adminToken, name: '測試連結' }).data.map;
    check_('可以刪除連結', map.links.length === linkCount);
  } finally {
    restoreSheetWithFormulas_(settingsSnapshot);
  }

  if (!map.canUpload) {
    Logger.log('    「地圖連結」還不是雲端硬碟資料夾，略過上傳測試。');
    Logger.log('全部測試完成。');
    return;
  }

  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  check_('一般志工不能上傳',
    callApi_({ action: 'adminUploadMap', token: volToken, adminToken: adminToken, title: 'x', mimeType: 'image/png', data: png }).error === 'forbidden');

  const before = map.images.length;
  map = callApi_({
    action: 'adminUploadMap', token: loginToken, adminToken: adminToken,
    title: 'zz 測試地圖', mimeType: 'image/png', data: png,
  }).data.map;
  const uploaded = map.images.filter(function (i) { return i.title === 'zz 測試地圖'; })[0];
  check_('管理者可以上傳，馬上出現在清單', map.images.length === before + 1 && Boolean(uploaded));
  check_('上傳的圖片已設成知道連結的人可以看',
    DriveApp.getFileById(uploaded.id).getSharingAccess() === DriveApp.Access.ANYONE_WITH_LINK);

  map = callApi_({ action: 'adminDeleteMap', token: loginToken, adminToken: adminToken, id: uploaded.id }).data.map;
  check_('可以刪除', map.images.length === before);
  check_('不在地圖資料夾裡的檔案不能刪',
    callApi_({ action: 'adminDeleteMap', token: loginToken, adminToken: adminToken, id: SpreadsheetApp.getActive().getId() }).error === 'bad_request');
  Logger.log('全部測試完成。');
}

/**
 * 內容編輯的測試：公告、主要活動、緊急聯絡人、志工須知、工作說明的新增、修改、刪除。
 * 會暫時改「資訊」「志工須知」「工作說明」，測完連公式一起還原。
 */
function testContent() {
  const volunteers = readTable_(SHEET.volunteers);
  const admin = volunteers.filter(function (x) { return x['角色'] === '管理者'; })[0];
  const vol = volunteers.filter(function (x) { return x['角色'] !== '管理者'; })[0];
  const loginToken = callApi_({ action: 'login', name: admin['姓名'], pin: phoneLast4_(admin['手機']) }).data.token;
  const volToken = callApi_({ action: 'login', name: vol['姓名'], pin: phoneLast4_(vol['手機']) }).data.token;
  const adminToken = signAdminToken_(admin['姓名'], getAdminPassword_());
  const api = function (action, params) {
    return callApi_(Object.assign({ action: action, token: loginToken, adminToken: adminToken }, params));
  };
  const snapshots = [SHEET.info, SHEET.notice, SHEET.jobs].map(snapshotSheetWithFormulas_);

  try {
    let c = api('adminContent', {}).data;
    check_('讀得到內容編輯資料', Boolean(c.spreadsheetUrl) && Array.isArray(c.job));
    Logger.log('    公告 ' + c.notice.length + '、主要活動 ' + c.event.length + '、緊急聯絡人 ' + c.emergency.length +
      '、志工須知 ' + c.guide.length + '、工作 ' + c.job.length);
    check_('一般志工讀不到', callApi_({ action: 'adminContent', token: volToken, adminToken: adminToken }).error === 'forbidden');

    // 公告：發布 → 志工首頁看得到 → 下架
    c = api('adminSaveContent', { kind: 'notice', values: { text: '測試公告', date: '' } }).data;
    const notice = c.notice.filter(function (n) { return n.text === '測試公告'; })[0];
    check_('可以發布公告（沒選日期＝每天）', Boolean(notice) && notice.date === '每天');
    const home = callApi_({ action: 'home', token: volToken }).data;
    check_('志工首頁拿得到這則公告', home.info.some(function (i) { return i.type === 'notice' && i.text === '測試公告'; }));
    c = api('adminDeleteContent', { kind: 'notice', id: notice.id, expect: '測試公告' }).data;
    check_('可以下架公告', !c.notice.some(function (n) { return n.text === '測試公告'; }));

    // 主要活動：時間範圍
    c = api('adminSaveContent', { kind: 'event', values: { text: '測試活動', date: c.days[0], time: '13:00～15:00' } }).data;
    const ev = c.event.filter(function (e) { return e.text === '測試活動'; })[0];
    check_('可以新增主要活動', Boolean(ev) && ev.date === c.days[0]);
    check_('時間格式錯會被擋下',
      api('adminSaveContent', { kind: 'event', values: { text: 'x', time: '下午' } }).error === 'bad_time_format');
    c = api('adminSaveContent', { kind: 'event', id: ev.id, expect: '測試活動', values: { text: '測試活動改', date: c.days[0], time: '14:00' } }).data;
    check_('可以修改主要活動', c.event.some(function (e) { return e.id === ev.id && e.text === '測試活動改' && e.time === '14:00'; }));
    check_('畫面上的資料過時時不會蓋掉',
      api('adminSaveContent', { kind: 'event', id: ev.id, expect: '測試活動', values: { text: 'x' } }).error === 'content_changed');

    // 志工須知：沒填順序時排最後
    const lastOrder = c.guide.reduce(function (m, g) { return Math.max(m, Number(g.order) || 0); }, 0);
    c = api('adminSaveContent', { kind: 'guide', values: { title: '測試須知', text: '內容' } }).data;
    const guide = c.guide.filter(function (g) { return g.title === '測試須知'; })[0];
    check_('新增志工須知，排在最後', Boolean(guide) && Number(guide.order) === lastOrder + 1);

    // 工作說明：不能重複、不能改名、排了人不能刪
    const usedJob = readSchedule_()[0];
    if (usedJob) {
      const j = c.job.filter(function (x) { return x.name === usedJob['工作']; })[0];
      check_('已經排了人的工作不能刪',
        api('adminDeleteContent', { kind: 'job', id: j.id, expect: j.name }).error === 'job_in_use');
      check_('工作名稱不能重複',
        api('adminSaveContent', { kind: 'job', values: { name: j.name } }).error === 'job_exists');
    }
    c = api('adminSaveContent', { kind: 'job', values: { name: '測試工作', location: '測試區', needed: '2' } }).data;
    const job = c.job.filter(function (x) { return x.name === '測試工作'; })[0];
    check_('可以新增工作', Boolean(job) && job.location === '測試區' && job.needed === '2');
    c = api('adminSaveContent', { kind: 'job', id: job.id, expect: '測試工作', values: { name: '改名', location: '新地點' } }).data;
    check_('修改工作時名稱不會變', c.job.some(function (x) { return x.id === job.id && x.name === '測試工作' && x.location === '新地點'; }));
    c = api('adminDeleteContent', { kind: 'job', id: job.id, expect: '測試工作' }).data;
    check_('沒排人的工作可以刪', !c.job.some(function (x) { return x.name === '測試工作'; }));
  } finally {
    snapshots.forEach(restoreSheetWithFormulas_);
    Logger.log('    已還原「資訊」「志工須知」「工作說明」。');
  }
  Logger.log('全部測試完成。');
}

/** 連公式一起備份：有公式的格子存公式，其他存值。 */
function snapshotSheetWithFormulas_(sheetName) {
  const range = getSheet_(sheetName).getDataRange();
  const values = range.getValues();
  const formulas = range.getFormulas();
  return {
    name: sheetName,
    cells: values.map(function (row, i) {
      return row.map(function (v, j) { return formulas[i][j] || v; });
    }),
    formats: range.getNumberFormats(),
  };
}

function restoreSheetWithFormulas_(snapshot) {
  const sheet = getSheet_(snapshot.name);
  const rows = snapshot.cells.length;
  const cols = snapshot.cells[0].length;
  // 測試可能加在最後面的列，先清掉
  if (sheet.getLastRow() > rows) sheet.getRange(rows + 1, 1, sheet.getLastRow() - rows, sheet.getLastColumn()).clearContent();
  const range = sheet.getRange(1, 1, rows, cols);
  range.setNumberFormats(snapshot.formats);
  range.setValues(snapshot.cells);
  clearTableCache_();
}

function snapshotSheet_(sheetName) {
  const sheet = getSheet_(sheetName);
  return { name: sheetName, values: sheet.getDataRange().getValues() };
}

function restoreSheet_(snapshot) {
  const sheet = getSheet_(snapshot.name);
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).clearContent();
  const rows = snapshot.values.slice(1);
  if (rows.length) sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  clearTableCache_();
}

function callApi_(req) {
  const out = doPost({ postData: { contents: JSON.stringify(req) } });
  return JSON.parse(out.getContent());
}

function check_(label, passed) {
  Logger.log((passed ? '✓ ' : '✗ ') + label);
  if (!passed) throw new Error('測試失敗：' + label);
}
