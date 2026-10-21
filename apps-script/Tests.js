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
}

function callApi_(req) {
  const out = doPost({ postData: { contents: JSON.stringify(req) } });
  return JSON.parse(out.getContent());
}

function check_(label, passed) {
  Logger.log((passed ? '✓ ' : '✗ ') + label);
  if (!passed) throw new Error('測試失敗：' + label);
}
