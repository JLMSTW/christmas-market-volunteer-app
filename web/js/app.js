import { call, getToken, setToken } from './api.js';
import { t, errorText } from './i18n.js';
import { messageScreen, comingSoonView } from './views/common.js';
import { loginView } from './views/login.js';
import { homeView } from './views/home.js';
import { tasksView } from './views/tasks.js';
import { taskView } from './views/task.js';
import { defaultDayIndex } from './model.js';

// 打開 App 後超過這麼久，回到畫面時重新讀一次資料
const REFRESH_AFTER_MS = 60 * 1000;

const root = document.getElementById('app');
const state = { data: null, loadedAt: 0, loading: null };

/**
 * 網址 hash 對應畫面：
 *   #/            首頁
 *   #/tasks       我的任務（預設日）    #/tasks/1    第 2 天
 *   #/tasks/1/0   第 2 天第 1 項任務的說明
 *   #/map  #/report  #/login
 */
const ROUTES = [
  [/^#\/login$/, () => loginView(afterLogin), { public: true }],
  [/^(#\/?)?$/, () => homeView(state.data, logout)],
  [/^#\/tasks(?:\/(\d+))?$/, (m) => tasksView(state.data, pickDay(m[1]), selectDay)],
  [/^#\/tasks\/(\d+)\/(\d+)$/, (m) => taskView(state.data, Number(m[1]), Number(m[2]))],
  [/^#\/map$/, () => comingSoonView('map')],
  [/^#\/report$/, () => comingSoonView('report')],
];

async function render() {
  const hash = location.hash;
  const match = ROUTES.map(([re, view, opts]) => [hash.match(re), view, opts || {}]).find(([m]) => m);
  if (!match) { location.replace('#/'); return; }
  const [m, view, opts] = match;

  if (!opts.public) {
    if (!getToken()) { location.replace('#/login'); return; }
    if (!state.data) {
      show(messageScreen(t('loading')));
      const ok = await load();
      if (!ok || location.hash !== hash) return;
    }
  }
  show(view(m));
  window.scrollTo(0, 0);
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
        if (!state.data) show(messageScreen(errorText(err.code), { label: t('retry'), run: render }));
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
  render();
}

function afterLogin() {
  state.data = null;
  location.hash = '#/';
}

function logout() {
  setToken(null);
  state.data = null;
  location.hash = '#/login';
}

// 從背景回到 App 時，資料太舊就重新讀
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !state.data) return;
  if (Date.now() - state.loadedAt < REFRESH_AFTER_MS) return;
  if (await load()) render();
});

window.addEventListener('hashchange', render);
render();
