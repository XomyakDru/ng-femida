// Дії, які може викликати інтерфейс. Усе виконується на цьому комп’ютері.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { clipboard, ClipboardItem, nativeImage, safeStorage, session } = require('electron');
const { Docs } = require('./engine/docs');
const { Court, KINDS, STATUS, FROM, PSTATUS, PTERM, parseIndictment } = require('./engine/court');
const { POS, MINISTRIES, SIDES } = require('./engine/positions');
const { must, clean, normPassport, PASSPORT_RE, now } = require('./engine/util');
const { Targets, discordApp } = require('./engine/targets');
const { createSender } = require('./sender');
const { createLogin } = require('./discord');
const { Scheduler } = require('./scheduler');
const { discordClientId } = require('../package.json');
const { toPng, toPdf } = require('./exporter');

const META = {
  positions: Object.entries(POS).map(([k, p]) => ({ k, title: p.title })), ministries: Object.entries(MINISTRIES).map(([k, m]) => ({ k, nick: m.nick, name: m.name })),
  sides: SIDES, kinds: KINDS, status: STATUS, from: FROM, pstatus: PSTATUS, pterm: PTERM,
};

const passport = (raw) => {
  const v = normPassport(raw);
  must(!v || PASSPORT_RE.test(v), 'Номер паспорта — лише цифри, від 1 до 7 знаків.');
  return v;
};
const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const fileName = (s) => String(s).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/, '').slice(0, 80) || 'Документ';

// Адреса вебхука шифрується ключем облікового запису Windows
const box = {
  lock: (text) => safeStorage.encryptString(text).toString('base64'),
  open: (text) => { try { return safeStorage.decryptString(Buffer.from(text, 'base64')); } catch { return ''; } },
};
const TMP = path.join(os.tmpdir(), 'ng-femida');

function createApi({ store, app, shell, dialog, window, notify, changed, update = () => '', request = (url, init) => session.fromPartition('send').fetch(url, init) }) {
  // Файли для друку й перетягування з минулого запуску
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* ще відкриті в іншій програмі */ }
  const targets = new Targets(store, box);
  const sender = createSender(request);
  const login = createLogin({ clientId: discordClientId, request, open: (url) => shell.openExternal(url) });
  // Канал, щойно обраний на сторінці Discord: адреса чекає тут, поки людина не збереже місце
  let linked = null;
  const court = new Court(store);
  const docs = new Docs(store, court);
  const settings = () => store.data.settings;
  const sideRows = (name) => store.list(name).filter((x) => x.side === settings().side);

  const exportDir = () => {
    const own = settings().exportDir;
    const dir = own && fs.existsSync(own) ? own : path.join(app.getPath('documents'), 'Феміда NG');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  };
  const baseName = (d) => fileName(`${d.regNo}${d.status === 'annulled' ? ' (анульовано)' : ''}`);
  const printable = (id) => docs.view(id);
  // Останній бланк лишається в пам’яті: копіювання й надсилання в кілька місць не малюють його щоразу
  let last = { key: '', pages: null };
  const png = (d) => {
    const key = JSON.stringify({ ...d, sent: null });
    if (last.key !== key) {
      const pages = toPng(d);
      last = { key, pages };
      pages.catch(() => { if (last.pages === pages) last = { key: '', pages: null }; });
    }
    return last.pages;
  };
  const sheetName = (d, i, n) => `${baseName(d)}${n > 1 ? ` (${i + 1} з ${n})` : ''}.png`;
  const drag = new Map();

  const deliver = async ({ id, target, text, thread }) => {
    const url = targets.webhook(target);
    const { author, avatar } = targets.get(target);
    const d = printable(id);
    const pages = await png(d);
    await sender.send(url, { text: clean(text, 10000), thread: clean(thread, 100), name: author || d.signerName, avatar, files: pages.map((data, i) => ({ name: sheetName(d, i, pages.length), data })) });
    targets.mark(docs.get(id), target);
  };
  const scheduler = new Scheduler(store, { send: (job) => deliver({ ...job, id: job.doc }), notify, changed });

  const actions = {
    state() {
      const s = settings();
      const profile = (p) => ({ ...p, stdSeal: docs.seal(p.position), signatureImage: store.image(p.signature), sealImage: store.image(p.seal) });
      return {
        meta: META, version: app.getVersion(), update: update(), ready: docs.ready(), dataDir: app.getPath('userData'),
        settings: { ...s, exportDir: s.exportDir || path.join(app.getPath('documents'), 'Феміда NG'), profiles: Object.fromEntries(Object.entries(s.profiles).map(([k, p]) => [k, profile(p)])) },
        catalogue: s.side ? docs.catalogue() : [], docs: s.side ? docs.list() : [], people: store.list('people'), cases: store.list('cases'), pcases: store.list('pcases'),
        drafts: sideRows('drafts').sort((a, b) => b.updatedAt - a.updatedAt), targets: s.side ? targets.list() : [], jobs: scheduler.list(), discord: Boolean(discordClientId), layouts: docs.templates(), numbering: docs.ready() ? docs.numbering() : [], stamps: store.list('stamps').map((x) => ({ id: x.id, name: x.name, image: store.image(x.asset) })),
      };
    },

    // ---------- профіль і налаштування ----------
    setSide({ side }) {
      must(SIDES[side], 'Оберіть орган.');
      settings().side = side;
      store.save();
    },
    saveProfile({ side, name, passport: raw, position, ministry }) {
      must(SIDES[side], 'Оберіть орган.');
      must(SIDES[side].positions.includes(position), 'Оберіть посаду.');
      must(position !== 'dep_min' || MINISTRIES[ministry], 'Оберіть міністерство.');
      const n = clean(name, 60);
      must(n, 'Вкажіть ім’я та прізвище.');
      Object.assign(settings().profiles[side], { name: n, passport: passport(raw), position, ministry: position === 'dep_min' ? ministry : null });
      settings().side = side;
      store.save();
    },
    /** kind: signature | seal; image = null — повернути стандартний вигляд. */
    saveProfileImage({ side, kind, image }) {
      must(SIDES[side] && ['signature', 'seal'].includes(kind), 'Невідоме зображення.');
      settings().profiles[side][kind] = image ? store.asset(image) : null;
      store.save();
    },
    saveSettings({ phrase, verify }) {
      Object.assign(settings(), { phrase: clean(phrase, 120), verify: Boolean(verify) });
      store.save();
    },
    async pickExportDir() {
      const r = await dialog.showOpenDialog(window(), { title: 'Папка для документів', defaultPath: exportDir(), properties: ['openDirectory', 'createDirectory'] });
      if (r.canceled) return false;
      settings().exportDir = r.filePaths[0];
      store.save();
      return true;
    },

    // ---------- довідники ----------
    savePerson({ id, name, passport: raw, position, title, ministry }) {
      const n = clean(name, 60);
      must(n, 'Вкажіть ім’я та прізвище.');
      must(POS[position] || position === 'other', 'Оберіть посаду.');
      const own = clean(title, 120);
      must(position !== 'other' || own, 'Вкажіть назву посади.');
      const row = { name: n, passport: passport(raw), position, title: position === 'other' ? own : '', ministry: position === 'dep_min' && MINISTRIES[ministry] ? ministry : null };
      const old = id ? store.get('people', id) : null;
      const p = old ? Object.assign(old, row) : store.insert('people', row);
      store.save();
      return p;
    },
    saveStamp({ name, image }) {
      const s = store.insert('stamps', { name: clean(name, 60) || 'Штамп', asset: store.asset(image) });
      store.save();
      return { id: s.id };
    },
    saveCase: (input) => court.saveCase(plain(input)),
    savePcase: (input) => court.savePcase(plain(input)),
    parseIndictment: ({ text }) => parseIndictment(clean(text, 20000)),
    removeRow({ list, id }) {
      must(['people', 'cases', 'pcases', 'stamps', 'drafts', 'targets'].includes(list), 'Невідомий список.');
      if (list === 'targets') scheduler.forget('target', String(id));
      store.remove(list, String(id));
      store.save();
    },

    // ---------- документи ----------
    preview: (x) => docs.preview({ type: x.type, input: plain(x.input), options: plain(x.options) }),
    sign: (x) => ({ id: docs.sign({ type: x.type, input: plain(x.input), options: plain(x.options), draftId: x.draftId, force: x.force === true }).id }),
    saveDraft(x) {
      const type = docs.catalogue().find((t) => t.key === x?.type);
      must(type, 'Цей документ ваша посада не видає.');
      const row = { side: settings().side, type: type.key, title: type.title, input: plain(x.input), options: plain(x.options), updatedAt: now() };
      const old = x.id ? store.get('drafts', x.id) : null;
      const d = old ? Object.assign(old, row) : store.insert('drafts', row);
      store.save();
      return { id: d.id };
    },
    view: ({ id }) => docs.view(id),
    annul: ({ id, reason }) => ({ id: docs.annul(id, reason).id }),
    removeDoc({ id }) { docs.remove(id); scheduler.forget('doc', id); },
    saveLayout: ({ id, layout, stamps }) => docs.saveLayout(id, layout, stamps),
    saveTemplate: ({ type, layout }) => docs.saveTemplate(type, layout),
    renumber: ({ id, regNo, force }) => docs.renumber(id, regNo, force === true),
    saveNumbering: ({ rows }) => docs.saveNumbering(rows),
    setDone: ({ id, done }) => docs.setDone(id, done),

    // ---------- файли ----------
    async savePng({ id }) {
      const d = printable(id);
      const pages = await png(d);
      const dir = exportDir();
      const files = pages.map((_, i) => path.join(dir, sheetName(d, i, pages.length)));
      pages.forEach((buf, i) => fs.writeFileSync(files[i], buf));
      return { file: files[0], count: files.length };
    },
    async savePdf({ id }) {
      const d = printable(id);
      const file = path.join(exportDir(), `${baseName(d)}.pdf`);
      fs.writeFileSync(file, await toPdf(d));
      return { file, count: 1 };
    },
    /** Друк — через переглядач PDF: він є в кожній Windows і має повне вікно друку. */
    async print({ id }) {
      const d = printable(id);
      fs.mkdirSync(TMP, { recursive: true });
      const file = path.join(TMP, `${baseName(d)} ${now()}.pdf`);
      fs.writeFileSync(file, await toPdf(d));
      const err = await shell.openPath(file);
      must(!err, 'Не знайдено програму для PDF. Збережіть PDF і надрукуйте його з іншої програми.');
    },
    async copyPage({ id, page }) {
      const pages = await png(printable(id));
      const sheet = pages[Math.min(Number(page) || 0, pages.length - 1)];
      await clipboard.write([new ClipboardItem({ 'image/png': new Blob([sheet], { type: 'image/png' }) })]);
    },
    copyText: ({ text }) => clipboard.writeText(clean(text, 100000)),
    reveal({ file }) {
      if (file && fs.existsSync(file) && path.dirname(file) === exportDir()) shell.showItemInFolder(file);
      else return shell.openPath(exportDir()).then(() => null);
      return null;
    },

    // ---------- публікація ----------
    /** Людина входить на сторінці Discord і обирає канал. Адреса каналу до вікна не потрапляє. */
    async discordLogin() {
      const { url, author, avatar } = await login();
      linked = { ref: String(now()), url };
      return { ref: linked.ref, author, avatar };
    },
    saveTarget({ ref, ...x }) {
      must(!ref || linked?.ref === ref, 'Увійдіть через Discord ще раз.');
      return targets.save(ref ? { ...x, url: linked.url } : x);
    },
    async checkTarget({ target }) { return { name: clean((await sender.check(targets.webhook(target))).name, 80) }; },
    async send(x) { await deliver(x); scheduler.settle(x.id, x.target); },
    markSent({ id, target }) { targets.mark(docs.get(id), target); scheduler.settle(id, target); },
    schedule({ id, target, text, thread, at }) {
      if (targets.get(target).kind === 'webhook') targets.webhook(target);
      return scheduler.add({ doc: id, target, text, thread, at });
    },
    moveJob: ({ id, at }) => scheduler.move(id, at),
    sendJob: ({ id }) => scheduler.now(id),
    removeJob: ({ id }) => scheduler.remove(id),
    saveAutostart({ on }) { settings().autostart = on === true; store.save(); changed(); },
    /** Сторінка відкривається там, де людина вже ввійшла: у програмі Discord або у браузері. */
    async openTarget({ target, text }) {
      const { url, kind } = targets.get(target);
      must(kind !== 'webhook' && /^https:\/\//.test(url), 'У цього місця немає сторінки.');
      if (text) await clipboard.writeText(clean(text, 100000));
      const direct = discordApp(url);
      await shell.openExternal(direct && app.getApplicationNameForProtocol('discord://') ? direct : url);
    },
    async prepareDrag({ id }) {
      const d = printable(id);
      const pages = await png(d);
      const dir = path.join(TMP, String(now()));
      fs.mkdirSync(dir, { recursive: true });
      const files = pages.map((_, i) => path.join(dir, sheetName(d, i, pages.length)));
      pages.forEach((buf, i) => fs.writeFileSync(files[i], buf));
      drag.clear();
      drag.set(id, { files, icon: nativeImage.createFromBuffer(pages[0]).resize({ width: 96 }) });
      return { count: files.length };
    },
    /** Усі аркуші в буфері обміну як файли: одне Ctrl+V прикріплює їх до повідомлення. Electron так не вміє, тому — засобом Windows. */
    async copySheets({ id }) {
      await this.prepareDrag({ id });
      const shellPath = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const done = await new Promise((ok) => {
        execFile(shellPath, ['-NoProfile', '-NonInteractive', '-STA', '-Command', "$ErrorActionPreference = 'Stop'; Set-Clipboard -LiteralPath ($env:FEMIDA_FILES -split '\\|')"],
          { windowsHide: true, timeout: 20000, env: { ...process.env, FEMIDA_FILES: drag.get(id).files.join('|') } }, (err) => ok(!err));
      });
      must(done, 'Не вдалося скопіювати аркуші. Перетягніть їх мишею.');
      return { count: drag.get(id).files.length };
    },
    dragItem: ({ id }) => drag.get(id),

    // ---------- резервна копія ----------
    async backup() {
      const r = await dialog.showSaveDialog(window(), { title: 'Резервна копія', defaultPath: path.join(exportDir(), `Феміда NG — копія ${new Date().toISOString().slice(0, 10)}.json`), filters: [{ name: 'Копія «Феміди NG»', extensions: ['json'] }] });
      if (r.canceled) return null;
      fs.writeFileSync(r.filePath, JSON.stringify({ ...store.data, jobs: [], targets: store.list('targets').map((t) => ({ ...t, secret: null })) }));
      return { file: r.filePath };
    },
    async restore() {
      const r = await dialog.showOpenDialog(window(), { title: 'Відновити з копії', filters: [{ name: 'Копія «Феміди NG»', extensions: ['json'] }], properties: ['openFile'] });
      if (r.canceled) return false;
      let raw = null;
      try { raw = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')); } catch { /* пояснення дасть перевірка */ }
      store.replace(raw);
      changed();
      return true;
    },
  };
  return { actions, scheduler };
}

module.exports = { createApi };
