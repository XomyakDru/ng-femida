// Дані застосунку: один JSON-файл на цьому комп’ютері. Запис — через тимчасовий файл, попередня версія лишається як .bak,
// тож збій живлення чи пошкоджений файл не знищують роботу.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { uid, must } = require('./util');
const { cleanLayout } = require('./layout');
const { SIDES } = require('./positions');

const PHRASE = 'на Державному порталі штату NG';
const LISTS = ['people', 'cases', 'pcases', 'docs', 'drafts', 'stamps', 'targets', 'jobs', 'favs'];
const JOB = ['wait', 'sending', 'failed', 'missed', 'remind'];
const IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const ID = /^[\w:-]{1,40}$/;

const profiles = (saved) => Object.fromEntries(Object.entries(SIDES).map(([k, s]) => [k, { name: '', passport: '', position: s.positions[0], ministry: null, signature: null, seal: null, ...saved?.[k] }]));
const blank = () => ({
  v: 1,
  secret: crypto.randomBytes(16).toString('hex'),
  settings: { side: null, phrase: PHRASE, verify: true, exportDir: '', autostart: false, profiles: profiles() },
  // Вхід у бібліотеку зразків, зашифрований
  library: '',
  counters: {}, numbering: {}, layouts: {}, assets: {}, ...Object.fromEntries(LISTS.map((k) => [k, []])),
});

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Дані з файлу чи резервної копії: чуже й пошкоджене відкидається, нестача доповнюється. */
function revive(raw) {
  must(isObject(raw) && raw.v === 1 && isObject(raw.settings), 'Це не файл даних «Феміди NG».');
  const base = blank();
  const out = { ...base, secret: typeof raw.secret === 'string' && raw.secret ? raw.secret : base.secret };
  for (const k of LISTS) out[k] = Array.isArray(raw[k]) ? raw[k].filter((x) => isObject(x) && typeof x.id === 'string' && ID.test(x.id)) : [];
  out.counters = Object.fromEntries(Object.entries(isObject(raw.counters) ? raw.counters : {}).filter(([, n]) => Number.isInteger(n) && n >= 0));
  out.numbering = Object.fromEntries(Object.entries(isObject(raw.numbering) ? raw.numbering : {}).filter(([, r]) => isObject(r) && typeof r.pre === 'string' && typeof r.post === 'string' && Number.isInteger(r.width) && r.width > 0 && r.width < 10));
  out.assets = Object.fromEntries(Object.entries(isObject(raw.assets) ? raw.assets : {}).filter(([, v]) => IMAGE.test(v)));
  out.docs = out.docs.filter((d) => Array.isArray(d.body) && Array.isArray(d.heading) && typeof d.regNo === 'string');
  out.targets = out.targets.filter((t) => ['webhook', 'discord', 'forum'].includes(t.kind) && typeof t.name === 'string' && Array.isArray(t.types));
  out.jobs = out.jobs.filter((j) => Number.isFinite(j.at) && JOB.includes(j.state) && typeof j.text === 'string');
  out.favs = out.favs.filter((f) => typeof f.type === 'string' && typeof f.title === 'string' && isObject(f.payload));
  out.library = typeof raw.library === 'string' ? raw.library : '';
  out.layouts = Object.fromEntries(Object.entries(isObject(raw.layouts) ? raw.layouts : {}).map(([k, v]) => [k, cleanLayout(v)]).filter(([, v]) => v));
  const s = raw.settings;
  out.settings = {
    side: Object.hasOwn(SIDES, s.side ?? '') ? s.side : null,
    phrase: typeof s.phrase === 'string' ? s.phrase : PHRASE, verify: s.verify !== false, exportDir: typeof s.exportDir === 'string' ? s.exportDir : '', autostart: s.autostart === true,
    profiles: profiles(s.profiles),
  };
  return out;
}

class Store {
  /** file = null — лише в пам’яті (тести). */
  constructor(file = null) {
    this.file = file;
    this.restored = false;
    this.data = this.load();
  }

  load() {
    if (!this.file) return blank();
    const found = [this.file, `${this.file}.bak`].filter((f) => fs.existsSync(f));
    for (const f of found) {
      try {
        const data = revive(JSON.parse(fs.readFileSync(f, 'utf8')));
        this.restored = f !== this.file;
        return data;
      } catch { /* пошкоджений файл — пробуємо попередню версію */ }
    }
    // Обидва файли нечитабельні: відкладаємо їх, а не перезаписуємо
    for (const f of found) { try { fs.renameSync(f, `${f}.broken-${Date.now()}`); } catch { /* лишається на місці */ } }
    return blank();
  }

  save() {
    if (!this.file) return;
    const tmp = `${this.file}.tmp`;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const fd = fs.openSync(tmp, 'w');
    try { fs.writeFileSync(fd, JSON.stringify(this.data)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    // Після відновлення з .bak основний файл пошкоджений — справну копію ним не затираємо
    if (!this.restored && fs.existsSync(this.file)) fs.copyFileSync(this.file, `${this.file}.bak`);
    fs.renameSync(tmp, this.file);
    this.restored = false;
  }

  replace(raw) { this.data = revive(raw); this.save(); }

  list(name) { return this.data[name] ?? []; }
  get(name, id) { return this.list(name).find((x) => x.id === id) ?? null; }
  insert(name, row) {
    const item = { id: uid(), createdAt: Date.now(), ...row };
    this.data[name].push(item);
    return item;
  }
  remove(name, id) { this.data[name] = this.list(name).filter((x) => x.id !== id); }

  /** Зображення зберігається один раз — за вмістом; у документах лише ключ. */
  asset(dataUrl) {
    must(typeof dataUrl === 'string' && dataUrl.length < 6e6 && IMAGE.test(dataUrl), 'Потрібне зображення PNG, JPG або WEBP.');
    const id = crypto.createHash('sha256').update(dataUrl).digest('hex').slice(0, 16);
    this.data.assets[id] = dataUrl;
    return id;
  }
  image(id) { return (id && this.data.assets[id]) || null; }
}

module.exports = { Store, PHRASE };
