import { call, getToken, setToken, getAdminToken } from './api.js';
import { t, errorText } from './i18n.js';
import { messageScreen, setNavState } from './views/common.js';
import { adminPasswordView, adminReportsView, adminAttendanceView } from './views/admin.js';
import { adminContentView, adminContentListView, adminContentEditView } from './views/adminContent.js';
import { adminDayView } from './views/adminDay.js';
import { adminScheduleView, adminReassignView } from './views/adminSchedule.js';
import { loginView } from './views/login.js';
import { homeView } from './views/home.js';
import { tasksView } from './views/tasks.js';
import { taskView } from './views/task.js';
import { noticeView } from './views/notice.js';
import { reportView } from './views/report.js';
import { mapView } from './views/map.js';
import { defaultDayIndex } from './model.js';

// 打開 App 後超過這麼久，回到畫面時重新讀一次資料
const REFRESH_AFTER_MS = 60 * 1000;
// 管理頁面開著時，每隔這麼久自動更新
const ADMIN_REFRESH_MS = 60 * 1000;

const root = document.getElementById('app');
const state = {
  data: null, loadedAt: 0, loading: null, opened: new Set(),
  admin: null, adminLoading: null, reportFilter: 'open',
  // 總覽選的日期班次；null 時由後端決定（今天、現在的班次）
  adminSlot: null,
  scheduleView: 'job', // 排班畫面：依工作 'job' 或依組別 'group'
  content: null, // 內容編輯的資料（進內容編輯時才讀）
};

/** 傳給各畫面用的工具。 */
const ctx = {
  /** 送出寫入動作（簽到、確認等）。成功後用後端回傳的最新資料重畫；失敗時丟出錯誤給畫面顯示。 */
  async act(action, params) {
    try {
      const data = await call(action, params);
      if (data) { state.data = data; state.loadedAt = Date.now(); }
      render({ keepScroll: true });
    } catch (err) {
      if (err.code === 'auth_required') logout();
      throw err;
    }
  },
  /** 記錄第一次打開志工須知或某天任務的時間。不等結果，失敗也不影響畫面。 */
  markOpened(item, date) {
    const key = item + ':' + (date || '');
    if (state.opened.has(key)) return;
    state.opened.add(key);
    call('markOpened', { item, date }).catch(() => state.opened.delete(key));
  },
  logout,
};

/** 管理頁面的寫入動作：成功後用後端回傳的最新管理資料重畫。 */
async function adminAct(action, params) {
  try {
    state.admin = await call(action, Object.assign({}, state.adminSlot, params));
    render({ keepScroll: true });
  } catch (err) {
    if (err.code === 'auth_required') logout();
    else if (err.code === 'admin_required' || err.code === 'forbidden') { state.admin = null; render(); }
    throw err;
  }
}

/** 內容編輯的寫入動作。成功後重畫；志工端的首頁資料也在背景重新讀，讓管理者自己的首頁跟著更新。 */
async function contentAct(action, params) {
  try {
    state.content = await call(action, params);
    load();
    render({ keepScroll: true });
  } catch (err) {
    if (err.code === 'auth_required') logout();
    else if (err.code === 'admin_required' || err.code === 'forbidden') { state.admin = null; state.content = null; render(); }
    throw err;
  }
}

/**
 * 網址 hash 對應畫面：
 *   #/            首頁
 *   #/tasks       我的任務（預設日）    #/tasks/1    第 2 天
 *   #/tasks/1/0   第 2 天第 1 項任務的說明
 *   #/notice  #/map  #/report  #/login
 *   #/admin/overview  #/admin/schedule  #/admin/reports  #/admin/content（管理者）
 *   #/admin/schedule/edit/12?date=…&shift=…   重新指派排班總表第 12 列（日期班次可省略）
 *   #/admin/schedule/add?job=…&name=…         加人
 *   #/admin/content/job   #/admin/content/job/5   #/admin/content/job/new   內容編輯（job、event、emergency、guide）
 */
const ROUTES = [
  [/^#\/login$/, () => loginView(afterLogin), { public: true }],
  [/^(#\/?)?$/, () => homeView(state.data, ctx)],
  [/^#\/tasks(?:\/(\d+))?$/, (m) => tasksView(state.data, pickDay(m[1]), selectDay, ctx)],
  [/^#\/tasks\/(\d+)\/(\d+)$/, (m) => taskView(state.data, Number(m[1]), Number(m[2]))],
  [/^#\/notice$/, () => noticeView(state.data, ctx)],
  [/^#\/map$/, () => mapView(state.data, ctx)],
  [/^#\/report$/, () => reportView(state.data, ctx)],
  // 「管理」先打開總覽的全天場景（設計稿的預設畫面）
  [/^#\/admin\/?$/, () => { location.replace('#/admin/overview'); return null; }],
  [/^#\/admin\/overview$/, () => adminDayView(state.admin, selectAdminDay), { admin: true }],
  [/^#\/admin\/overview\/attendance$/, () => adminAttendanceView(state.admin, selectAdminSlot), { admin: true }],
  [/^#\/admin\/reports$/, () => adminReportsView(state.admin, state.reportFilter, selectReportFilter, adminAct), { admin: true }],
  [/^#\/admin\/schedule$/, () => adminScheduleView(state.admin, state.scheduleView, selectAdminSlot, selectScheduleView), { admin: true }],
  [/^#\/admin\/schedule\/edit\/(\d+)(?:\?(.*))?$/, (m) => {
    const row = state.admin.schedule.rows.find((r) => r.id === Number(m[1]));
    return adminReassignView(state.admin, row || null, { missing: !row }, adminAct);
  }, { admin: true, slotFromQuery: true }],
  [/^#\/admin\/schedule\/add(?:\?(.*))?$/, (m) => {
    const q = new URLSearchParams(m[1] || '');
    return adminReassignView(state.admin, null, { job: q.get('job'), name: q.get('name') }, adminAct);
  }, { admin: true }],
  [/^#\/admin\/content$/, () => adminContentView(state.admin, state.content, contentAct), { admin: true, content: true }],
  [/^#\/admin\/content\/(job|event|emergency|guide)$/, (m) => adminContentListView(state.admin, state.content, m[1]), { admin: true, content: true }],
  [/^#\/admin\/content\/(job|event|emergency|guide)\/(\d+|new)$/, (m) => adminContentEditView(state.admin, state.content, m[1], m[2], contentAct), { admin: true, content: true }],
];

async function render(opts) {
  const keepScroll = opts && opts.keepScroll;
  const hash = location.hash;
  const match = ROUTES.map(([re, view, o]) => [hash.match(re), view, o || {}]).find(([m]) => m);
  if (!match) { location.replace('#/'); return; }
  const [m, view, routeOpts] = match;

  if (!routeOpts.public) {
    if (!getToken()) { location.replace('#/login'); return; }
    if (!state.data) {
      show(messageScreen(t('loading')));
      const ok = await load();
      if (!ok || location.hash !== hash) return;
    }
  }

  if (routeOpts.admin) {
    if (!state.data.user.isAdmin) { location.replace('#/'); return; }
    if (!getAdminToken()) { state.admin = null; updateNav(); show(adminPasswordView(() => render())); return; }
    // 從時間軸點進來時，網址帶著日期班次：跟目前不同就切過去並重新讀
    if (routeOpts.slotFromQuery && state.admin) {
      const q = new URLSearchParams(hash.split('?')[1] || '');
      const date = q.get('date');
      const shift = q.get('shift');
      if (date && shift && (state.admin.schedule.date !== date || state.admin.schedule.shift !== shift)) {
        state.adminSlot = { date, shift };
        state.admin = null;
      }
    }
    if (!state.admin) {
      show(messageScreen(t('loading')));
      const result = await loadAdmin();
      if (location.hash !== hash) return;
      if (result === 'auth') { render(); return; } // 憑證失效：重畫後會顯示密碼畫面
      if (result !== 'ok') return; // 其他錯誤：loadAdmin 已顯示錯誤畫面
    }
    if (routeOpts.content && !state.content) {
      show(messageScreen(t('loading')));
      try {
        state.content = await call('adminContent');
      } catch (err) {
        if (err.code === 'admin_required' || err.code === 'forbidden') { state.admin = null; render(); return; }
        show(messageScreen(errorText(err.code), { label: t('retry'), run: () => render() }));
        return;
      }
      if (location.hash !== hash) return;
    }
  }

  updateNav();
  const y = window.scrollY;
  let nodes;
  try {
    nodes = view(m);
  } catch (err) {
    // 畫面畫不出來（例如後端還是舊版本、資料少了欄位）：顯示錯誤，不要一直停在讀取中
    console.error(err);
    show(messageScreen(errorText('server_error'), { label: t('retry'), run: () => location.reload() }));
    return;
  }
  if (!nodes) return;
  show(nodes);
  window.scrollTo(0, keepScroll ? y : 0);
}

/** 「管理」分頁的紅點：有回報清單時用清單的數字（比較新），否則用首頁資料的數字。 */
function updateNav() {
  if (!state.data) return;
  const open = state.admin
    ? state.admin.reports.filter((r) => r.status === 'open').length
    : state.data.openReports;
  setNavState(state.data.user.isAdmin, open);
}

/**
 * 讀回報清單。回傳 'ok'、'auth'（憑證失效，已清掉）或 'error'。
 * 第一次讀就失敗時顯示錯誤畫面；自動更新失敗時保留舊資料，不打擾。
 */
async function loadAdmin() {
  if (!state.adminLoading) {
    state.adminLoading = call('adminData', state.adminSlot || {})
      .then((data) => { state.admin = data; return 'ok'; })
      .catch((err) => {
        if (err.code === 'auth_required') { logout(); return 'error'; }
        if (err.code === 'admin_required' || err.code === 'forbidden') { state.admin = null; return 'auth'; }
        if (!state.admin) show(messageScreen(errorText(err.code), { label: t('retry'), run: () => render() }));
        return 'error';
      })
      .finally(() => { state.adminLoading = null; });
  }
  return state.adminLoading;
}

/** 換總覽的日期班次：重新讀資料後重畫。讀取中選單會先停用。 */
async function selectAdminSlot(slot) {
  state.adminSlot = slot;
  if (state.adminLoading) await state.adminLoading; // 等自動更新讀完，免得拿到舊班次的資料
  const result = await loadAdmin();
  if (result === 'ok') render({ keepScroll: true });
  else if (result === 'auth') render();
}

/** 全天場景換日期：班次沿用出勤狀況目前選的。 */
function selectAdminDay(date) {
  return selectAdminSlot({ date, shift: state.admin.attendance.shift });
}

function selectScheduleView(view) {
  state.scheduleView = view;
  render({ keepScroll: true });
}

function selectReportFilter(filter) {
  state.reportFilter = filter;
  render({ keepScroll: true });
}

function show(nodes) {
  root.replaceChildren(...[].concat(nodes).filter(Boolean));
}

/** 讀首頁資料。失敗時顯示錯誤畫面（或回到登入），回傳是否成功。 */
async function load() {
  if (!state.loading) {
    state.loading = call('home')
      .then((data) => { state.data = data; state.loadedAt = Date.now(); return true; })
      .catch((err) => {
        if (err.code === 'auth_required') { state.data = null; location.replace('#/login'); return false; }
        if (!state.data) show(messageScreen(errorText(err.code), { label: t('retry'), run: () => render() }));
        return false;
      })
      .finally(() => { state.loading = null; });
  }
  return state.loading;
}

function pickDay(param) {
  const i = Number(param);
  return param !== undefined && state.data.days[i] ? i : defaultDayIndex(state.data.days);
}

function selectDay(i) {
  // 切換天數不留在瀏覽紀錄裡，按返回鍵直接回上一個畫面
  history.replaceState(null, '', `#/tasks/${i}`);
  render({ keepScroll: true });
}

function afterLogin() {
  state.data = null;
  state.admin = null;
  state.opened.clear();
  location.hash = '#/';
}

function logout() {
  setToken(null);
  state.data = null;
  state.admin = null;
  state.content = null;
  state.opened.clear();
  location.hash = '#/login';
}

// 管理頁面開著時每分鐘更新。正在輸入處理備註時先不更新，免得打到一半被清掉。
setInterval(async () => {
  if (!location.hash.startsWith('#/admin') || !state.admin || document.visibilityState !== 'visible') return;
  // 重新指派、加人的表單填到一半，不能被重畫清掉
  if (/^#\/admin\/(schedule\/(edit|add)|content)/.test(location.hash)) return;
  const focused = document.activeElement;
  if (focused && (focused.tagName === 'INPUT' || focused.tagName === 'TEXTAREA')) return;
  const result = await loadAdmin();
  if (result === 'ok') render({ keepScroll: true });
  else if (result === 'auth') render();
}, ADMIN_REFRESH_MS);

// 從背景回到 App 時，資料太舊就重新讀
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !state.data) return;
  if (Date.now() - state.loadedAt < REFRESH_AFTER_MS) return;
  if (await load()) render({ keepScroll: true });
});

window.addEventListener('hashchange', () => render());
render();
