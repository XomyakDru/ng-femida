// Вікно застосунку. Вікно мережі не має: дозволено лише власний протокол app://femida/ з файлами цього застосунку.
// Назовні виходять тільки sender.js (документ у канал Discord), discord.js (вхід через Discord),
// library.js (бібліотека зразків), rules.js (пакет правил) і updater.js (нова версія).
const { app, BrowserWindow, dialog, ipcMain, Notification, protocol, session, shell, Menu, Tray } = require('electron');
const fs = require('fs');
const path = require('path');
const { Store } = require('./engine/store');
const { createApi } = require('./api');
const { createUpdater } = require('./updater');
const { LawError } = require('./engine/docs');
const { UserError } = require('./engine/util');

const UI = path.join(__dirname, 'ui');
const ORIGIN = 'app://femida';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'";

const ICON = path.join(UI, 'img', 'icon.png');

let win = null;
let tray = null;
let api = null;
let scheduler = null;
let rules = null;
// Пакет правил: перевірка після запуску й далі раз на кілька годин
const RULES_EVERY = 6 * 3600e3;
let active = 0;
let toldTray = false;
let updater = null;
let update = '';
// Остання помилка, яку побачила людина: лише в пам’яті, для «Повідомити про проблему»
let lastError = '';
// Дії, помилок яких людина не бачить (фонові або тихі), і сам звіт: їхня помилка не стає «останньою»
const QUIET = new Set(['reportProblem', 'problemInfo', 'saveDraft', 'sampleTaken', 'searchDocs', 'mySamples', 'library']);

// Малює процесор, а не відеокарта: поруч працює гра, і її відеопам’ять лишається їй
app.disableHardwareAcceleration();

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true } }]);

function serveUi() {
  protocol.handle('app', async (req) => {
    const url = new URL(req.url);
    const file = path.normalize(path.join(UI, decodeURIComponent(url.pathname)));
    if (url.host !== 'femida' || !file.startsWith(UI + path.sep) || !MIME[path.extname(file)]) return new Response('', { status: 404 });
    try {
      return new Response(await fs.promises.readFile(file), { headers: { 'Content-Type': MIME[path.extname(file)], 'Content-Security-Policy': CSP } });
    } catch {
      return new Response('', { status: 404 });
    }
  });
}

function lockDown() {
  session.defaultSession.webRequest.onBeforeRequest((d, done) => done({ cancel: !/^(app:|data:|blob:|devtools:)/.test(d.url) }));
  session.defaultSession.setPermissionRequestHandler((_wc, permission, done) => done(permission === 'clipboard-sanitized-write'));
  app.on('web-contents-created', (_e, wc) => {
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
  });
}

function createWindow(doc = '') {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1080, minHeight: 680, show: false, backgroundColor: '#070a14', title: 'Феміда NG',
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#c9d3ea', height: 44 },
    icon: ICON,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    win = null;
    if (!scheduler.pending().length || toldTray) return;
    toldTray = true;
    notify('Феміда NG працює далі', 'Є заплановані публікації. Значок застосунку — біля годинника.');
  });
  win.loadURL(`${ORIGIN}/index.html${doc ? `#doc=${doc}` : ''}`);
}

function openWindow(doc = '') {
  if (!win) { createWindow(doc); return; }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (doc) win.webContents.send('open', doc);
}

// Сповіщення тримаємо в пам’яті, інакше натискання на нього не спрацює
const shown = new Set();
function notify(title, body, doc = '') {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: ICON });
  shown.add(n);
  if (shown.size > 10) shown.delete([...shown][0]);
  n.on('click', () => openWindow(doc));
  n.show();
}

// Без вікна застосунок живе, лише поки є що надсилати
function quitIfIdle() { if (!win && !active && !scheduler?.running && !scheduler?.pending().length) app.quit(); }

/** Заплановане змінилося: значок біля годинника, автозапуск, перевірка часу. */
let lastLogin = null;
function jobsChanged(store) {
  if (!scheduler) return;
  const count = scheduler.pending().length;
  if (count) scheduler.start(); else scheduler.stop();
  if (count && !tray) {
    tray = new Tray(ICON);
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Відкрити', click: () => openWindow() }, { label: 'Вийти (заплановане не надішлеться)', click: () => app.quit() }]));
    tray.on('click', () => openWindow());
  }
  if (count) tray.setToolTip(`Феміда NG: заплановано ${count}`);
  else if (tray) { tray.destroy(); tray = null; }
  const auto = count > 0 && store.data.settings.autostart;
  if (app.isPackaged && auto !== lastLogin) { app.setLoginItemSettings({ openAtLogin: auto, name: 'NG Femida', args: ['--tray'] }); lastLogin = auto; }
  win?.webContents.send('jobs');
  // Хвилина, щоб встигнути натиснути на сповіщення
  if (!count && !win) setTimeout(quitIfIdle, 60000);
}

// Відповідь інтерфейсу — завжди об’єкт: зрозуміле повідомлення замість технічної помилки
// remember: false — помилка цієї дії не стає «останньою» (звіт про проблему не має підмінити ту, про яку звітують)
async function answer(run, remember = true) {
  try {
    return { ok: true, value: (await run()) ?? null };
  } catch (e) {
    const known = e instanceof UserError;
    const text = known ? e.message : ['EACCES', 'EPERM', 'EBUSY', 'EROFS'].includes(e?.code) ? 'Немає доступу до файлу. Закрийте його в інших програмах або оберіть іншу папку.'
      : e?.code === 'ENOSPC' ? 'На диску немає місця.' : `Не вдалося виконати дію: ${e?.message ?? e}`;
    if (remember) lastError = text;
    return { ok: false, law: e instanceof LawError, error: text };
  }
}

function start() {
  Menu.setApplicationMenu(null);
  serveUi();
  lockDown();
  const store = new Store(path.join(app.getPath('userData'), 'femida.json'));
  const changed = () => jobsChanged(store);
  ({ actions: api, scheduler, rules } = createApi({ store, app, shell, dialog, window: () => win, notify, changed, update: () => update, lastError: () => lastError }));
  api.installUpdate = () => {
    if (!update) throw new UserError('Нової версії ще немає.');
    // Одна дія — це саме натискання
    if (active > 1 || scheduler.running) throw new UserError('Зачекайте: застосунок ще надсилає документ.');
    updater.install();
  };
  ipcMain.handle('call', async (_e, name, arg) => {
    // Закрили вікно під час надсилання — застосунок спершу закінчить. Вхід через Discord чекати не треба
    const counts = ['discordLogin', 'libraryLogin'].includes(name) ? 0 : 1;
    active += counts;
    try {
      return await answer(() => {
        if (!Object.hasOwn(api, name) || name === 'dragItem') throw new UserError('Невідома дія.');
        return api[name](arg ?? {});
      }, !QUIET.has(name));
    } finally {
      active -= counts;
      quitIfIdle();
    }
  });
  ipcMain.on('drag', (e, id) => {
    const item = api.dragItem({ id });
    if (item) e.sender.startDrag({ file: item.files[0], files: item.files, icon: item.icon });
  });
  // Закриття вікна: чернетка, яку ще не встигли зберегти
  ipcMain.on('flush', (e, draft) => { try { api.saveDraft(draft); } catch { /* вікно закривається */ } e.returnValue = true; });
  if (app.isPackaged) {
    updater = createUpdater({
      ready: (version) => {
        if (update === version) return;
        update = version;
        if (win) win.webContents.send('update', version);
        else notify(`Вийшла Феміда NG ${version}`, 'Відкрийте застосунок і натисніть «Оновити».');
      },
    });
  }
  const fresh = async () => { if (await rules.check()) win?.webContents.send('rules'); };
  setTimeout(fresh, 15000).unref?.();
  setInterval(fresh, RULES_EVERY).unref?.();
  if (!process.argv.includes('--tray')) createWindow();
  changed();
  quitIfIdle();
}

if (app.requestSingleInstanceLock()) {
  app.setAppUserModelId('ng.femida.app');
  app.on('second-instance', () => { if (scheduler) openWindow(); });
  app.on('window-all-closed', quitIfIdle);
  app.whenReady().then(start).catch((e) => { dialog.showErrorBox('Феміда NG', `Не вдалося запустити застосунок.\n${e?.message ?? e}`); app.quit(); });
} else {
  app.quit();
}
