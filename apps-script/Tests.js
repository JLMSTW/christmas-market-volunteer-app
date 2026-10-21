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

function callApi_(req) {
  const out = doPost({ postData: { contents: JSON.stringify(req) } });
  return JSON.parse(out.getContent());
}

function check_(label, passed) {
  Logger.log((passed ? '✓ ' : '✗ ') + label);
  if (!passed) throw new Error('測試失敗：' + label);
}
