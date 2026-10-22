/**
 * 管理者：「志工」分頁角色＝管理者，且輸入過「設定」分頁的管理者密碼。
 * 密碼正確後發一組管理者憑證（adminToken）。憑證裡帶著密碼的指紋，
 * 所以在「設定」改密碼後，舊的管理者憑證全部失效，要重新輸入。
 */
const ADMIN_PASSWORD_PLACEHOLDER = '[請設定]';

function adminLogin_(user, password) {
  if (!user.isAdmin) throw new AppError_('forbidden');
  const actual = getAdminPassword_();
  const volunteer = findVolunteer_(user.name);
  if (isAdminLocked_(volunteer)) throw new AppError_('admin_locked');

  const failKey = 'adminfail:' + user.name;
  if (String(password || '') !== actual) {
    if (recordFailure_(failKey, volunteer, LOCK_ADMIN)) throw new AppError_('admin_locked');
    throw new AppError_('admin_failed');
  }
  CacheService.getScriptCache().remove(failKey);
  return { adminToken: signAdminToken_(user.name, actual) };
}

/** 管理功能的檢查：要是管理者，而且帶著有效的管理者憑證。 */
function requireAdmin_(user, adminToken) {
  if (!user.isAdmin) throw new AppError_('forbidden');
  const parts = String(adminToken || '').split('.');
  if (parts.length !== 2 || sign_(parts[0]) !== parts[1]) throw new AppError_('admin_required');
  let payload;
  try {
    payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString('UTF-8'));
  } catch (err) {
    throw new AppError_('admin_required');
  }
  if (!payload.a || payload.n !== user.name || payload.p !== passwordFingerprint_(getAdminPassword_())) {
    throw new AppError_('admin_required');
  }
}

function getAdminPassword_() {
  const password = getSettings_().adminPassword;
  if (!password || password === ADMIN_PASSWORD_PLACEHOLDER) throw new AppError_('admin_not_set');
  return password;
}

function signAdminToken_(name, password) {
  const payload = Utilities.base64EncodeWebSafe(
    JSON.stringify({ n: name, a: 1, p: passwordFingerprint_(password), t: Date.now() }), Utilities.Charset.UTF_8);
  return payload + '.' + sign_(payload);
}

function passwordFingerprint_(password) {
  return sign_('pw:' + password).slice(0, 12);
}

// ---- 回報清單 ----

/** 全部回報，新的在前，附上回報人的電話、組別，管理者才拿得到。 */
function adminReports_() {
  const settings = getSettings_();
  const phones = {};
  readTable_(SHEET.volunteers).forEach(function (v) { phones[v['姓名']] = v['手機']; });
  const schedule = readTable_(SHEET.schedule);
  const codes = reportCategoryCodes_();

  const reports = readTable_(SHEET.reports).reverse().map(function (r) {
    const slot = schedule.filter(function (s) {
      return s['志工'] === r['志工'] && s['日期'] === r['日期'] && s['班次'] === r['班次'] && s['工作'] === r['工作'];
    })[0];
    const group = slot ? slot['組別'] : '';
    return {
      id: r._row,
      time: r['時間'],
      volunteer: r['志工'],
      phone: phones[r['志工']] || '',
      date: r['日期'],
      dayIndex: settings.days.indexOf(r['日期']),
      shift: r['班次'],
      job: r['工作'],
      group: group.replace('★', ''),
      isLeader: group.indexOf('★') !== -1,
      category: codes[r['類別']] || '',
      categoryText: r['類別'],
      text: r['說明'],
      status: r['狀態'] === REPORT_DONE ? 'done' : 'open',
      note: r['處理備註'] || '',
    };
  });
  return { reports: reports, updatedAt: nowText_('HH:mm') };
}

/**
 * 更新回報的狀態和處理備註。
 * 用列號找回報，再比對時間和志工，避免有人在 Sheets 插入或刪除列後改錯列。
 */
function adminUpdateReport_(id, time, volunteer, status, note) {
  if (status !== 'open' && status !== 'done') throw new AppError_('bad_request');
  withLock_(function () {
    const row = readTable_(SHEET.reports).filter(function (r) { return r._row === Number(id); })[0];
    if (!row || row['時間'] !== time || row['志工'] !== volunteer) throw new AppError_('report_changed');
    updateRecord_(SHEET.reports, row._row, {
      '狀態': status === 'done' ? REPORT_DONE : REPORT_OPEN,
      '處理備註': String(note || '').trim().slice(0, MAX_REPORT_LENGTH),
    });
  });
}

/** 未處理的回報數，給「管理」分頁的紅點用。 */
function countOpenReports_() {
  return readTable_(SHEET.reports).filter(function (r) { return r['狀態'] !== REPORT_DONE; }).length;
}

function reportCategoryCodes_() {
  const codes = {};
  Object.keys(REPORT_CATEGORIES).forEach(function (k) { codes[REPORT_CATEGORIES[k]] = k; });
  return codes;
}
