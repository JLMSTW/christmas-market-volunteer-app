/**
 * 登入：姓名＋手機末 4 碼。
 * 成功後發一組簽章過的登入憑證（token），前端存在瀏覽器裡，之後每次呼叫都帶著。
 * 每次驗證都會重新查「志工」分頁，所以從名單刪掉的人會立刻失效，角色改了也立刻生效。
 */
const MAX_FAILED_LOGINS = 5;
// 錯誤次數在這段時間內累計（CacheService 最長 6 小時）
const FAIL_WINDOW_SECONDS = 6 * 60 * 60;

/**
 * 錯太多次會在「志工」分頁的「登入鎖定」欄寫入鎖定原因，要管理者清空那一格才解鎖。
 * 「鎖定：管理者密碼」只擋管理頁面；其他任何內容（包括管理者手動填的）都會擋登入。
 */
const LOCK_COLUMN = '登入鎖定';
const LOCK_LOGIN = '鎖定：登入';
const LOCK_ADMIN = '鎖定：管理者密碼';

function login_(name, pin) {
  name = String(name || '').trim();
  pin = String(pin || '').trim();
  if (!name || !/^\d{4}$/.test(pin)) throw new AppError_('login_failed');

  const volunteer = findVolunteer_(name);
  if (volunteer && isLoginLocked_(volunteer)) throw new AppError_('login_locked');

  if (!volunteer || phoneLast4_(volunteer['手機']) !== pin) {
    // 不在名單上的姓名沒有地方記鎖定，只用錯誤次數擋，回應跟鎖定的人一樣
    if (recordFailure_('fail:' + name, volunteer, LOCK_LOGIN)) throw new AppError_('login_locked');
    throw new AppError_('login_failed');
  }

  CacheService.getScriptCache().remove('fail:' + name);
  return { token: signToken_(volunteer['姓名']), user: toUser_(volunteer) };
}

function isLoginLocked_(volunteer) {
  const lock = volunteer[LOCK_COLUMN] || '';
  return lock !== '' && lock.indexOf(LOCK_ADMIN) !== 0;
}

function isAdminLocked_(volunteer) {
  return (volunteer[LOCK_COLUMN] || '') !== '';
}

/**
 * 記一次錯誤。達到上限時，名單上的人在「登入鎖定」欄寫入鎖定原因。
 * 回傳是否已鎖定。
 */
function recordFailure_(failKey, volunteer, lockLabel) {
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get(failKey) || 0) + 1;
  if (fails < MAX_FAILED_LOGINS) {
    cache.put(failKey, String(fails), FAIL_WINDOW_SECONDS);
    return false;
  }
  if (volunteer) {
    cache.remove(failKey); // 鎖定改由 Sheets 記，管理者清空那格後重新計算
    withLock_(function () {
      updateRecord_(SHEET.volunteers, volunteer._row, { [LOCK_COLUMN]: lockLabel + '（' + nowText_('M/d HH:mm') + '）' });
    });
  } else {
    cache.put(failKey, String(fails), FAIL_WINDOW_SECONDS);
  }
  return true;
}

/** 驗證 token，回傳目前的使用者；無效就丟出 auth_required。 */
function authenticate_(token) {
  const name = verifyToken_(token);
  const volunteer = name && findVolunteer_(name);
  if (!volunteer) throw new AppError_('auth_required');
  return toUser_(volunteer);
}

function findVolunteer_(name) {
  return readTable_(SHEET.volunteers).filter(function (v) { return v['姓名'] === name; })[0] || null;
}

function toUser_(volunteer) {
  return { name: volunteer['姓名'], isAdmin: volunteer['角色'] === '管理者' };
}

function phoneLast4_(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : null;
}

// ---- token ----

function signToken_(name) {
  const payload = Utilities.base64EncodeWebSafe(
    JSON.stringify({ n: name, t: Date.now() }), Utilities.Charset.UTF_8);
  return payload + '.' + sign_(payload);
}

function verifyToken_(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2 || sign_(parts[0]) !== parts[1]) return null;
  try {
    const bytes = Utilities.base64DecodeWebSafe(parts[0]);
    return JSON.parse(Utilities.newBlob(bytes).getDataAsString('UTF-8')).n;
  } catch (err) {
    return null;
  }
}

function sign_(payload) {
  const sig = Utilities.computeHmacSha256Signature(payload, getTokenSecret_());
  return Utilities.base64EncodeWebSafe(sig);
}

/** 簽章用的密鑰存在指令碼屬性，第一次用到時自動產生。 */
function getTokenSecret_() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('TOKEN_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('TOKEN_SECRET', secret);
  }
  return secret;
}

/**
 * 讓所有人登出（換掉密鑰，舊的 token 全部失效）。
 * 活動結束後或懷疑 token 外流時，在編輯器手動執行。
 */
function resetAllLogins() {
  PropertiesService.getScriptProperties().deleteProperty('TOKEN_SECRET');
  Logger.log('已重設，所有人需要重新登入。');
}
