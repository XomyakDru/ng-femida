// Дії, які може викликати інтерфейс. Усе виконується на цьому комп’ютері.
// host — файли, мережа й система (Rust, src-tauri/src/host.rs); info — шляхи, версія, система.
const path = require('path');
const { Docs, GAP } = require('./engine/docs');
const { BY_KEY } = require('./engine/doctypes');
const { Court, KINDS, STATUS, FROM, PSTATUS, PTERM, parseIndictment } = require('./engine/court');
const { POS, MINISTRIES, SIDES, FACTIONS } = require('./engine/positions');
const { must, fail, clean, normPassport, PASSPORT_RE, now, when, day, scrub, LONG, uid } = require('./engine/util');
const { CAST_MAX } = require('./engine/store');
const { seal, unseal, isSealed, MIN: TRANSFER_MIN } = require('./engine/transfer');
const { sample, sampleFields, hide, citizens } = require('./engine/sample');
const { describe, docsAs, offer } = require('./engine/shelf');
const { Targets, discordApp, isChannel, LINK } = require('./engine/targets');
const { buildRegistry, stateText } = require('./engine/registry');
const { normalizeOutside, fromTable, sameAs, HEAD: OUTSIDE_HEAD, EXAMPLE: OUTSIDE_EXAMPLE } = require('./engine/outside');
const { pairs } = require('./engine/similar');
const { toCsv, parseCsv } = require('./engine/csv');
const { createSender } = require('./sender');
const { createLogin } = require('./discord');
const { createLibrary } = require('./library');
const { sendProblem } = require('./problem');
const { createRules } = require('./rules');
const { Scheduler } = require('./scheduler');
const { channelsOf, channelOf } = require('./engine/channels');
const { KINDS: FOLDERS, kindsOf } = require('./engine/folders');
const { docCard, folderCard, toText, authorOf } = require('./engine/card');
const { publicFields } = require('./engine/fields');
const { discordClientId, libraryUrl } = require('../package.json');

// Назви посад може змінити пакет правил, тож список складається щоразу
const meta = () => ({
  positions: Object.entries(POS).map(([k, p]) => ({ k, title: p.title, ...(p.faction ? { faction: p.faction, kind: p.kind } : {}), ...(p.of ? { of: p.of } : {}) })), ministries: Object.entries(MINISTRIES).map(([k, m]) => ({ k, nick: m.nick, name: m.name })),
  sides: SIDES, factions: Object.fromEntries(Object.entries(FACTIONS).map(([k, f]) => [k, { name: f.name, full: f.full, about: f.about, accent: f.accent }])),
  folders: Object.fromEntries(Object.entries(FOLDERS).map(([k, x]) => [k, { many: x.many, one: x.one, add: x.add, what: x.what, stages: x.stages, end: x.end, make: x.make, fields: publicFields(x.fields) }])),
  kinds: KINDS, status: STATUS, from: FROM, pstatus: PSTATUS, pterm: PTERM,
});

const passport = (raw) => {
  const v = normPassport(raw);
  must(!v || PASSPORT_RE.test(v), 'Номер паспорта — лише цифри, від 1 до 7 знаків.');
  return v;
};
/** Ім’я, паспорт і посада персонажа — однаково для профілю й нового персонажа. */
const person = (side, { name, passport: raw, position, ministry }) => {
  must(SIDES[side], 'Оберіть орган.');
  must(SIDES[side].positions.includes(position), 'Оберіть посаду.');
  must(position !== 'dep_min' || MINISTRIES[ministry], 'Оберіть міністерство.');
  const n = clean(name, 60);
  must(n, 'Вкажіть ім’я та прізвище.');
  return { name: n, passport: passport(raw), position, ministry: position === 'dep_min' ? ministry : null };
};
const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const fileName = (s) => String(s).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/, '').slice(0, 80) || 'Документ';

const b64 = (buf) => Buffer.from(buf).toString('base64');

/** box — шифрування адрес вебхуків і входу (ключем, захищеним обліковим записом Windows). */
function createApi({ store, host, info, box, notify, changed, update = () => '', lastError = () => '', request, rulesKey }) {
  const TMP = path.join(info.temp);
  // Файли для друку й перетягування з минулого запуску
  host.remove(TMP).catch(() => { /* ще відкриті в іншій програмі */ });
  const toPng = async (d) => (await host.render('png', d)).map((x) => Buffer.from(x, 'base64'));
  const toPdf = async (d) => Buffer.from((await host.render('pdf', d))[0], 'base64');
  const targets = new Targets(store, box);
  const sender = createSender(request);
  const login = createLogin({ clientId: discordClientId, request, open: (url) => host.openUrl(url), host });
  const library = createLibrary({
    url: libraryUrl, request, session: { get: () => (store.data.library ? box.open(store.data.library) : ''), set: (v) => { store.data.library = v ? box.lock(v) : ''; store.save(); } },
  });
  const rules = createRules({ store, url: libraryUrl, request, ...(rulesKey === undefined ? {} : { key: rulesKey }) });
  rules.load();
  // Канал, щойно обраний на сторінці Discord: адреса чекає тут, поки людина не збереже місце
  let linked = null;
  const court = new Court(store);
  const docs = new Docs(store, court);
  const settings = () => store.data.settings;
  /** Працюємо в цьому органі чи відділі; останні лишаються в перемикачі меню. */
  const enter = (side) => { settings().side = side; settings().recent = [side, ...settings().recent.filter((k) => k !== side)].slice(0, 10); };
  const sideRows = (name) => store.list(name).filter((x) => x.side === settings().side);

  const defaultDir = () => path.join(info.documents, 'Феміда NG');
  const exportDir = async () => {
    const own = settings().exportDir;
    const dir = own && await host.exists(own) ? own : defaultDir();
    await host.mkdir(dir);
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

  // ---------- канали й справи підрозділу ----------
  const folderRow = (x) => ({ id: x.id, kind: x.kind, no: x.no, title: x.title, stage: x.stage, due: x.due, docs: x.docs.length, lead: x.f?.lead ?? '', article: x.f?.article ?? '', updatedAt: x.updatedAt ?? x.createdAt });
  /** Канали підрозділу з лічильниками. Канал, у якому посада нічого не створює й нічого немає, не показується. */
  const channelList = () => {
    const { side } = settings();
    const can = new Set(docs.catalogue().map((t) => t.key));
    const by = new Map();
    for (const d of sideRows('docs')) { const k = channelOf(d, store)?.key; if (k) { const c = by.get(k) ?? { n: 0, last: 0 }; by.set(k, { n: c.n + 1, last: Math.max(c.last, d.publishedAt) }); } }
    return channelsOf(side).map((c) => ({ ...c, write: c.types.filter((t) => can.has(t)), n: by.get(c.key)?.n ?? 0, last: by.get(c.key)?.last ?? 0, link: targets.linkOf(side, c.key)?.url ?? '' }))
      .filter((c) => c.write.length || c.n || c.link || (c.folder && sideRows('folders').some((x) => x.kind === c.folder)));
  };

  // ---------- дубль у Discord ----------
  // Без вебхуків, ботів і прав на сервері: картинка чи текст лягають у буфер обміну, у Discord самої людини відкривається потрібний канал,
  // і вона вставляє їх від свого імені (Ctrl+V, Enter)
  const folderOf = (d) => (d.folder && store.get('folders', d.folder)) || null;
  const slotOf = (doc, row) => (doc ? channelOf(doc, store) : channelsOf(row.side).find((c) => c.folder === row.kind)) ?? null;
  /** Гілка справи, а без неї — канал відділу. '' — посилання ще не додано. */
  const homeOf = (doc, row) => {
    const slot = slotOf(doc, row);
    if (!slot) return '';
    return (row?.link && slot.folder === row.kind && row.link) || (targets.linkOf((doc ?? row).side, slot.key)?.url ?? '');
  };
  const openPage = async (url) => { const direct = discordApp(url); await host.openUrl(direct && await host.hasProtocol('discord') ? direct : url); };
  /** Документа в Discord ще немає: ні скопійовано, ні опубліковано деінде. */
  const unposted = (d) => d.status === 'published' && !d.posted && !d.sent?.length;
  /** Чого з каналу ще немає в Discord, від давнішого: документи й справи, у яких документів ще немає (решту справ показують їхні документи). */
  const waiting = (key) => {
    const kind = channelsOf(settings().side).find((c) => c.key === key)?.folder;
    return [
      ...sideRows('docs').filter((d) => unposted(d) && channelOf(d, store)?.key === key).map((d) => ({ id: d.id, at: d.publishedAt, row: d })),
      ...sideRows('folders').filter((x) => x.kind === kind && !x.posted && !x.docs.length && !FOLDERS[kind].end.includes(x.stage)).map((x) => ({ folder: x.id, at: x.createdAt, row: x })),
    ].sort((a, b) => a.at - b.at);
  };
  /** Справа змінилася після того, як її картку скопіювали. */
  const stale = (row) => Boolean(row.posted) && (row.posted.stage !== row.stage || row.posted.n !== row.docs.length);
  const cardOf = (doc, row) => (doc ? docCard(doc, BY_KEY[doc.type], { db: docs.lookup(), folder: row }) : folderCard(row));
  /** Що малює ui/post.js: картка й бланк документа або картка справи, її етапи й документи. */
  const postOf = (doc, row) => ({
    card: cardOf(doc, row),
    ...(doc ? { sheet: printable(doc.id) } : { stages: FOLDERS[row.kind].stages, stage: row.stage, docs: row.docs.map((x) => store.get('docs', x)).filter(Boolean).map((d) => ({ no: d.regNo, title: BY_KEY[d.type]?.title ?? d.title, at: d.publishedAt, gone: d.status === 'annulled' })) }),
  });
  const message = (d) => {
    const folder = folderOf(d);
    return { id: d.id, type: d.type, typeName: BY_KEY[d.type]?.title ?? '', signer: d.signerName, card: docCard(d, BY_KEY[d.type], { db: docs.lookup(), folder }), folder: folder ? { id: folder.id, no: folder.no, title: folder.title } : null, posted: d.posted ?? null };
  };
  const folderView = (id) => {
    const row = docs.folders.get(id);
    const can = new Set(docs.catalogue().map((t) => t.key));
    return {
      ...folderRow(row), f: row.f, createdAt: row.createdAt, card: folderCard(row), log: row.log.filter((x) => !x.doc), own: row.side === settings().side,
      messages: row.docs.map((x) => store.get('docs', x)).filter(Boolean).map(message), make: FOLDERS[row.kind].make.filter((t) => can.has(t)).map((t) => ({ key: t, title: BY_KEY[t].title })),
      channel: slotOf(null, row)?.key ?? '', link: row.link ?? '', posted: row.posted?.at ?? null, stale: stale(row),
    };
  };

  // ---------- бібліотека ----------
  const post = () => ({ side: settings().side, ...settings().profiles[settings().side] });
  const onShelf = (row) => describe(row, post());
  const favOf = (id) => store.list('favs').find((f) => f.ref === id);
  /** Зразок із сервера або з обраного: лише відомі поля, без чужого. */
  const getSample = async (id) => {
    const fav = favOf(id);
    const { payload, ...row } = fav ? { ...fav, id } : await library.item(id);
    const full = onShelf(row);
    must(full, 'Цей зразок — для новішої версії застосунку. Оновіть її.');
    const clear = sample(full.type, payload);
    must(clear, 'Зразок пошкоджено.');
    return { ...full, payload: clear };
  };
  const SORT = { top: 'popular', new: 'new', useful: 'useful' };
  const byName = (a, b) => a[1].localeCompare(b[1], 'uk');
  /**
   * Сторінка бібліотеки. Вид, форму, час, текст і порядок відбирає сервер; орган — теж, через перелік видів, які той видає.
   * Точна відповідність (форми чистого бланка, дозволені посаді) перевіряється тут, на отриманій сторінці.
   */
  const libraryPage = async ({ after = '', q = '', who = '', form = '', type = '', days = '', sort = 'top' } = {}) => {
    const offered = offer(who, post());
    // Форма чи вид, яких цей орган не видає, скидаються
    const forms = [...new Map(offered.flatMap((x) => x.forms.map((f) => [f.label, f.form])))].sort(byName);
    if (!forms.some(([k]) => k === form)) form = '';
    const kinds = offered.filter((x) => !form || x.forms.some((f) => f.label === form));
    if (!kinds.some((x) => x.type === type)) type = '';
    const types = type ? [type] : who ? kinds.map((x) => x.type) : [];
    const options = { forms, types: kinds.map((x) => [x.type, x.typeName]).sort(byName) };
    const filters = { form, type, sort: SORT[sort] ? sort : 'top' };
    if (who && !types.length) return { items: [], next: '', options, filters };
    const query = { sort: SORT[sort] ?? 'popular', limit: '60' };
    if (after) query.after = String(after);
    if (String(q).trim()) query.q = clean(q, 100);
    if (types.length) query.type = types.join(',');
    if (form) query.label = form;
    if (Number(days) > 0) query.since = String(Date.now() - Number(days) * 864e5);
    // Сторінка, де після точного відбору нічого не лишилося, не показується порожньою: беремо наступну, до 5 поспіль
    let items = [];
    let next = '';
    for (let pages = 0; pages < 5 && !items.length && (pages === 0 || next); pages += 1) {
      if (next) query.after = next;
      const r = await library.list(query);
      next = typeof r.next === 'string' ? r.next : '';
      items = r.items.map(onShelf).filter((x) => x && (!who || (who === 'mine' ? x.mine : x.sides.includes(who)))).map((x) => ({ ...x, fav: Boolean(favOf(x.id)) }));
    }
    return { items, next, options, filters };
  };
  const optionsOf = (payload) => ({ layout: payload.layout, override: payload.override });
  const everyone = () => [
    ...store.list('people'), ...Object.values(settings().profiles), ...Object.values(settings().cast).flat(), ...citizens([store.list('cases'), store.list('pcases'), store.list('folders').map((x) => x.f)]), ...store.list('docs').map((d) => ({ name: d.signerName })),
  ];
  // Помилка для звіту: без імен, пошти, посилань і шляхів
  const scrubError = (text) => scrub(hide(everyone())(String(text ?? '')));
  const problemInfo = () => ({
    version: info.version, os: info.os, error: scrubError(lastError()),
  });

  // ---------- кадровий реєстр і таблиці ----------
  const staff = () => buildRegistry({ docs: sideRows('docs'), people: store.list('people'), me: (side) => settings().profiles[side] ?? null, at: now(), outside: sideRows('outside'), faction: FACTIONS[SIDES[settings().side]?.faction]?.organ ? SIDES[settings().side].faction : '' });
  // Таблиця з файлу: UTF-8 (Google Таблиці, «CSV UTF-8» в Excel) або windows-1251 (звичайний «CSV» в українському Excel)
  const decode = (buf) => {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1251').decode(buf); }
  };
  // Замінити посилання на людину в усьому, що її згадує: поля документів, чернеток і справ
  const swap = (v, from, to, depth = 0) => {
    if (v === from) return to;
    if (depth > 6 || !v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map((x) => swap(x, from, to, depth + 1));
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x, from, to, depth + 1)]));
  };
  const TABLES = {
    journal: () => ({
      name: 'Журнал', head: ['Номер', 'Дата', 'Вид документа', 'Назва', 'Підписав', 'Стан', 'Код перевірки', 'Строк', 'Анулювання'],
      rows: sideRows('docs').sort((a, b) => b.publishedAt - a.publishedAt).map((d) => [
        d.regNo, when(d.publishedAt), BY_KEY[d.type]?.title ?? '', d.title, d.signerName, d.status === 'annulled' ? 'анульовано' : 'чинний', d.verify ?? '',
        d.due ? `${d.done ? 'виконано' : 'до'} ${when(d.due)}` : '', d.annul ? `${d.annul.docNo}: ${d.annul.reason}` : '',
      ]),
    }),
    registry: () => ({
      name: 'Кадри', head: ['Ім’я та прізвище', 'Паспорт', 'Посада', 'Стан', 'Чинні догани', 'Бали стягнень', 'Звільнено документом', 'Подій', 'Остання подія', 'Зауваження аудиту'],
      rows: staff().rows.map((r) => [r.name, r.passport, r.position, stateText(r), r.reprimands.map((x) => x.regNo).join(', '), String(r.points).replace('.', ','), r.dismissedBy ?? '', r.events, when(r.last), r.issues]),
    }),
    cases: () => {
      const docNo = (c) => (c.docs ?? []).map((id) => store.get('docs', id)?.regNo).filter(Boolean).join(', ');
      if (settings().side === 'ogp') {
        return {
          name: 'Справи прокуратури', head: ['Номер', 'Назва', 'Від кого', 'Прийнято', 'Стан', 'Документи'],
          rows: store.list('pcases').slice().sort((a, b) => b.createdAt - a.createdAt).map((c) => [c.no, c.title, c.from, when(c.receivedAt), PSTATUS[c.status] ?? '', docNo(c)]),
        };
      }
      return {
        name: 'Судові справи', head: ['Номер', 'Назва', 'Вид', 'Стан', 'Позивач / обвинувач', 'Відповідач / обвинувачений', 'Засідання', 'Суддя', 'Документи'],
        rows: store.list('cases').slice().sort((a, b) => b.createdAt - a.createdAt).map((c) => [
          c.no ?? '', c.title, KINDS[c.kind] ?? '', STATUS[c.status] ?? '', c.plaintiff?.name ?? '', c.defendant?.name ?? '', c.hearing?.at ? when(c.hearing.at) : '', c.judgeName ?? '', docNo(c),
        ]),
      };
    },
  };

  TABLES.folders = ({ kind }) => {
    const def = FOLDERS[kind];
    must(def, 'Невідома таблиця.');
    const own = def.fields.filter((f) => !['title', 'note', 'due'].includes(f.k));
    const text = (f, v) => (!v ? '' : f.type === 'citizen' ? [v.name, v.passport].filter(Boolean).join(', ') : f.type === 'datetime' ? when(v) : String(v));
    return {
      name: def.many, head: ['Номер', 'Назва', 'Стан', ...own.map((f) => f.label), 'Строк', 'Документи'],
      rows: sideRows('folders').filter((x) => x.kind === kind).sort((a, b) => b.createdAt - a.createdAt).map((x) => [
        x.no, x.title, def.stages.find(([k]) => k === x.stage)?.[1] ?? '', ...own.map((f) => text(f, x.f?.[f.k])), x.due ? when(x.due) : '', x.docs.map((id) => store.get('docs', id)?.regNo).filter(Boolean).join(', '),
      ]),
    };
  };

  // Файл переносу, що чекає на пароль
  let pending = null;
  const adopt = (raw) => {
    // Пакет правил — з сервера, а не з копії: старіший пакет із файлу не замінює новіший
    const keep = { ...store.data.rules };
    store.replace(raw);
    store.data.rules = keep;
    store.save();
    rules.load();
    changed();
    return true;
  };

  const actions = {
    state() {
      const s = settings();
      const profile = (p) => ({ ...p, stdSeal: docs.seal(p.position), signatureImage: store.image(p.signature), sealImage: store.image(p.seal) });
      return {
        meta: meta(), rules: rules.info(), version: info.version, os: /^macos/i.test(info.os ?? '') ? 'macOS' : 'Windows', update: update(), ready: docs.ready(), dataDir: info.userData,
        settings: { ...s, exportDir: s.exportDir || defaultDir(), profiles: Object.fromEntries(Object.entries(s.profiles).map(([k, p]) => [k, profile(p)])) },
        catalogue: s.side ? docs.catalogue() : [], docs: s.side ? docs.list() : [], people: store.list('people'), cases: store.list('cases'), pcases: store.list('pcases'),
        drafts: sideRows('drafts').sort((a, b) => b.updatedAt - a.updatedAt), targets: s.side ? targets.list() : [], jobs: scheduler.list(), discord: Boolean(discordClientId), library: library.on, signedIn: library.signedIn(), layouts: docs.templates(), numbering: docs.ready() ? docs.numbering() : [], channels: docs.ready() ? channelList() : [], folderKinds: kindsOf(s.side), folders: sideRows('folders').map(folderRow).sort((a, b) => b.updatedAt - a.updatedAt), numberingIssues: docs.ready() ? docs.numberingIssues() : [], today: docs.ready() ? docs.today() : [], stamps: store.list('stamps').map((x) => ({ id: x.id, name: x.name, image: store.image(x.asset) })),
      };
    },

    // ---------- профіль і налаштування ----------
    setSide({ side }) {
      must(SIDES[side], 'Оберіть орган.');
      enter(side);
      store.save();
    },
    saveProfile({ side, ...fields }) {
      Object.assign(settings().profiles[side], person(side, fields));
      enter(side);
      store.save();
    },

    // ---------- кілька персонажів в одному органі ----------
    /** Новий персонаж стає поточним, попередній чекає в списку. Журнал і нумерація органу спільні. */
    addCharacter({ side, ...fields }) {
      const fresh = person(side, fields);
      const list = settings().cast[side];
      const cur = settings().profiles[side];
      must(list.length + (cur.name ? 1 : 0) <= CAST_MAX, `Персонажів в одному органі може бути до ${CAST_MAX + 1}.`);
      if (cur.name) list.push({ ...cur, id: uid() });
      settings().profiles[side] = { ...cur, ...fresh, signature: null, seal: null };
      enter(side);
      store.save();
    },
    switchCharacter({ side, id }) {
      must(SIDES[side], 'Оберіть орган.');
      const list = settings().cast[side];
      const i = list.findIndex((p) => p.id === id);
      must(i >= 0, 'Такого персонажа вже немає.');
      const { id: _, ...next } = list[i];
      const cur = settings().profiles[side];
      list.splice(i, 1, ...(cur.name ? [{ ...cur, id }] : []));
      settings().profiles[side] = { ...cur, ...next };
      delete settings().profiles[side].id;
      enter(side);
      store.save();
    },
    removeCharacter({ side, id }) {
      must(SIDES[side], 'Оберіть орган.');
      const list = settings().cast[side];
      must(list.some((p) => p.id === id), 'Такого персонажа вже немає.');
      settings().cast[side] = list.filter((p) => p.id !== id);
      store.save();
    },
    /** kind: signature | seal; image = null — повернути стандартний вигляд. */
    saveProfileImage({ side, kind, image }) {
      must(SIDES[side] && ['signature', 'seal'].includes(kind), 'Невідоме зображення.');
      settings().profiles[side][kind] = image ? store.asset(image) : null;
      store.save();
    },
    /** «Повернути вбудовані»: пакет правил не діє, доки не прийде новіший. */
    rulesBuiltin: () => rules.builtin(),
    saveSettings({ phrase, verify }) {
      Object.assign(settings(), { phrase: clean(phrase, 120), verify: Boolean(verify) });
      store.save();
    },
    async pickExportDir() {
      const dir = await host.folder('Папка для документів', await exportDir());
      if (!dir) return false;
      settings().exportDir = dir;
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
    parseIndictment: ({ text }) => parseIndictment(clean(text, LONG)),
    removeRow({ list, id }) {
      must(['people', 'cases', 'pcases', 'stamps', 'drafts', 'targets'].includes(list), 'Невідомий список.');
      if (list === 'targets') scheduler.forget('target', String(id));
      store.remove(list, String(id));
      store.save();
    },

    // ---------- документи ----------
    /** post — канал відділу, куди документ продублюють у Discord, і чи відомо, де він (null — у ДВВ каналів немає). */
    preview(x) {
      const options = plain(x.options);
      const r = docs.preview({ type: x.type, input: plain(x.input), options });
      const draft = { side: settings().side, type: String(x.type), folder: typeof options.folder === 'string' ? options.folder : '' };
      const slot = channelOf(draft, store);
      return { ...r, post: slot ? { channel: slot.name, link: Boolean(homeOf(draft, folderOf(draft))) } : null };
    },
    sign(x) {
      const doc = docs.sign({ type: x.type, input: plain(x.input), options: plain(x.options), draftId: x.draftId, force: x.force === true });
      return { id: doc.id, folder: folderOf(doc)?.id ?? '' };
    },
    saveDraft(x) {
      const type = docs.catalogue().find((t) => t.key === x?.type);
      must(type, 'Цей документ ваша посада не видає.');
      const row = { side: settings().side, type: type.key, title: type.title, input: plain(x.input), options: plain(x.options), updatedAt: now() };
      const old = x.id ? store.get('drafts', x.id) : null;
      const d = old ? Object.assign(old, row) : store.insert('drafts', row);
      store.save();
      return { id: d.id };
    },
    view({ id }) {
      const d = docs.view(id);
      const folder = folderOf(d);
      const channel = channelOf(d, store);
      return { ...d, channel: channel ? { key: channel.key, name: channel.name, link: Boolean(homeOf(docs.get(id), folder)) } : null, folder: folder ? { id: folder.id, no: folder.no, title: folder.title } : null };
    },
    annul: ({ id, reason }) => ({ id: docs.annul(id, reason).id }),
    removeDoc({ id }) { docs.remove(id); scheduler.forget('doc', id); },
    saveLayout: ({ id, layout, stamps }) => docs.saveLayout(id, layout, stamps),
    saveTemplate: ({ type, layout }) => docs.saveTemplate(type, layout),
    renumber: ({ id, regNo, force }) => docs.renumber(id, regNo, force === true),
    saveNumbering: ({ rows }) => docs.saveNumbering(rows),
    numberingIssues: () => docs.numberingIssues(),
    /** Пошук у журналі: id документів, у яких є текст q (вид type — за бажанням). */
    searchDocs: ({ q, type }) => docs.search(q, type),
    setDone: ({ id, done }) => docs.setDone(id, done),

    // ---------- канали підрозділу ----------
    /** Стрічка каналу: картки документів від нових до давніших. left — скільки карток ще немає в Discord, next — з якої почати: { id } або { folder }. */
    feed({ key, q = '', count = 30 }) {
      const want = clean(q, 200).toLowerCase();
      const mine = sideRows('docs').filter((d) => channelOf(d, store)?.key === key).sort((a, b) => b.publishedAt - a.publishedAt);
      const all = want ? mine.filter((d) => docs.haystack(d).includes(want)) : mine;
      const n = Math.min(300, Math.max(1, Number(count) || 30));
      const [next, ...rest] = waiting(key);
      return { items: all.slice(0, n).map(message), total: all.length, left: next ? rest.length + 1 : 0, next: next ? { id: next.id, folder: next.folder } : null };
    },
    /** Адреси каналів відділу в Discord: { ключ: посилання }. */
    saveLinks: ({ links }) => targets.saveLinks(plain(links)),
    /** Гілка справи в Discord. */
    linkFolder({ id, url }) {
      const row = docs.folders.get(String(id));
      const link = clean(url, 500).trim();
      must(!link || isChannel(link), LINK);
      row.link = link;
      store.save();
    },
    /** Чи копіювати картинку одразу після підписання. */
    savePost({ on }) { settings().post = on === true; store.save(); },
    /**
     * Дубль у Discord: документ (id) або справа (folder) — у буфері обміну, канал чи гілка відкриті, позначка «у Discord» стоїть.
     * what: 'text' — готове повідомлення, інакше картинка. n з total — скільки картинок скопійовано, opened — чи відкрито канал.
     */
    async post({ id, folder, what }) {
      const doc = folder ? null : docs.get(String(id));
      const row = folder ? docs.folders.get(String(folder)) : folderOf(doc);
      let [n, total] = [0, 0];
      if (what === 'text') await host.clipText(toText(cardOf(doc, row)));
      else {
        const pics = await host.render('png', { post: postOf(doc, row) });
        total = pics.length;
        // Кілька картинок одним Ctrl+V — лише файлами
        if (total > 1) {
          const dir = path.join(TMP, String(now()));
          const files = pics.map((_, i) => path.join(dir, `${fileName(doc.regNo)} (${i + 1}).png`));
          for (const [i, x] of pics.entries()) await host.write(files[i], Buffer.from(x, 'base64'));
          if (await host.clipFiles(files)) n = total;
        }
        if (!n) { await host.clipPng(pics[0]); n = 1; }
      }
      const link = homeOf(doc, row);
      if (link) await openPage(link);
      if (doc) doc.posted = now(); else row.posted = { at: now(), stage: row.stage, n: row.docs.length };
      store.save();
      return { n, total, opened: Boolean(link) };
    },
    /** Прибрати позначку «у Discord» (не вставили) або поставити її всьому каналу (key). */
    unpost({ id, folder }) {
      if (folder) docs.folders.get(String(folder)).posted = null; else delete docs.get(String(id)).posted;
      store.save();
    },
    postedAll({ key }) { for (const { folder, row } of waiting(key)) row.posted = folder ? { at: now(), stage: row.stage, n: 0 } : now(); store.save(); },

    // ---------- справи підрозділу ----------
    folder: ({ id }) => folderView(String(id)),
    saveFolder: (x) => ({ id: docs.folders.save(plain(x)).id }),
    moveFolder({ id, stage }) { docs.folders.setStage(String(id), stage); return { id: String(id) }; },
    removeFolder: ({ id }) => docs.folders.remove(String(id)),
    /** Підписаний документ — у справу або (folder порожній) з неї. */
    fileDoc({ id, folder }) { docs.folders.file(id, folder || null); },
    /** Дані справи для нового бланка. */
    fromFolder({ type, folder }) { const row = docs.folders.get(String(folder)); must(row.side === settings().side && BY_KEY[type], 'Справу не знайдено.'); return docs.folders.prefill(BY_KEY[type], row); },

    // ---------- кадровий реєстр ----------
    registry() {
      const { rows, audit } = staff();
      return { people: rows, audit, outside: sideRows('outside').sort((a, b) => b.date - a.date) };
    },

    // ---------- документи інших посадових осіб ----------
    saveOutside({ id, ...input }) {
      const row = normalizeOutside(plain(input), settings().side);
      const old = id ? store.get('outside', String(id)) : null;
      must(!id || (old && old.side === settings().side), 'Цього запису вже немає.');
      const r = old ? Object.assign(old, row) : store.insert('outside', row);
      store.save();
      return { id: r.id };
    },
    removeOutside({ id }) {
      store.remove('outside', String(id));
      store.save();
    },
    /** Таблиця CSV з документами інших посадових осіб. Повторні рядки (та сама дата, подія, людина й номер) не додаються. */
    async importOutside() {
      const file = await host.open('Таблиця з кадровими документами', 'Таблиця CSV', 'csv,txt');
      if (!file) return null;
      const { rows, skipped, more } = fromTable(parseCsv(decode(await host.readBytes(file))), settings().side);
      const had = sideRows('outside');
      let dup = 0;
      for (const r of rows) {
        if (had.some((x) => sameAs(x, r))) { dup += 1; continue; }
        had.push(store.insert('outside', r));
      }
      store.save();
      return { added: rows.length - dup, dup, skipped: skipped.slice(0, 20), skippedCount: skipped.length, more };
    },
    /** Порожня таблиця з назвами стовпців і прикладом — у папку з документами. */
    async outsideTemplate() {
      const file = path.join(await exportDir(), 'Феміда NG — зразок таблиці кадрових документів.csv');
      await host.write(file, toCsv(OUTSIDE_HEAD, OUTSIDE_EXAMPLE));
      return { file };
    },

    // ---------- схожі люди в довіднику ----------
    /** Пари записів довідника, схожих на одну людину: однаковий паспорт або схоже ім’я без різних паспортів. */
    peopleTwins: () => pairs(store.list('people')).map(([a, b, why]) => ({ a: a.id, b: b.id, why })),
    /** Лишити keep, а drop прибрати: документи, чернетки й справи посилаються на keep; порожні поля keep доповнюються з drop. */
    mergePeople({ keep, drop }) {
      const [k, d] = [store.get('people', String(keep)), store.get('people', String(drop))];
      must(k && d && k.id !== d.id, 'Цих людей уже немає в довіднику.');
      if (!k.passport && d.passport) k.passport = d.passport;
      if (!k.position && d.position) Object.assign(k, { position: d.position, title: d.title, ministry: d.ministry });
      for (const row of store.list('docs')) if (row.fields) row.fields = swap(row.fields, d.id, k.id);
      for (const row of store.list('drafts')) if (row.input) row.input = swap(row.input, d.id, k.id);
      for (const list of ['cases', 'pcases']) {
        for (const row of store.list(list)) for (const [key, v] of Object.entries(row)) if (key !== 'id') row[key] = swap(v, d.id, k.id);
      }
      store.remove('people', d.id);
      store.save();
      return { id: k.id };
    },

    registryPerson({ key }) {
      const p = staff().persons.get(String(key ?? ''));
      must(p, 'Цієї людини в кадровому реєстрі немає.');
      return p;
    },
    /** Таблиця для Excel у папку з документами: what = journal | registry | cases | folders (kind — вид справ). */
    async exportCsv({ what, kind }) {
      must(Object.hasOwn(TABLES, what), 'Невідома таблиця.');
      const { name, head, rows } = TABLES[what]({ kind });
      const file = path.join(await exportDir(), fileName(`${name} — ${authorOf(settings().side).replace(/^ДВВ · /, '')} ${day(now())}`) + '.csv');
      try { await host.write(file, toCsv(head, rows)); } catch (e) {
        if (['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) fail('Файл відкритий в іншій програмі. Закрийте його в Excel і спробуйте ще раз.');
        throw e;
      }
      return { file, count: rows.length };
    },

    // ---------- файли ----------
    async savePng({ id }) {
      const d = printable(id);
      const pages = await png(d);
      const dir = await exportDir();
      const files = pages.map((_, i) => path.join(dir, sheetName(d, i, pages.length)));
      for (const [i, buf] of pages.entries()) await host.write(files[i], buf);
      return { file: files[0], count: files.length };
    },
    async savePdf({ id }) {
      const d = printable(id);
      const file = path.join(await exportDir(), `${baseName(d)}.pdf`);
      await host.write(file, await toPdf(d));
      return { file, count: 1 };
    },
    /** Друк — через переглядач PDF: він є в кожній Windows і має повне вікно друку. */
    async print({ id }) {
      const d = printable(id);
      const file = path.join(TMP, `${baseName(d)} ${now()}.pdf`);
      await host.write(file, await toPdf(d));
      const err = await host.openPath(file);
      must(!err, 'Не знайдено програму для PDF. Збережіть PDF і надрукуйте його з іншої програми.');
    },
    async copyPage({ id, page }) {
      const pages = await png(printable(id));
      const sheet = pages[Math.min(Number(page) || 0, pages.length - 1)];
      await host.clipPng(b64(sheet));
    },
    copyText: ({ text }) => host.clipText(clean(text, LONG)),
    async reveal({ file }) {
      const dir = await exportDir();
      if (file && typeof file === 'string' && path.dirname(file).toLowerCase() === dir.toLowerCase() && await host.exists(file)) await host.reveal(file);
      else await host.openPath(dir);
      return null;
    },

    // ---------- публікація ----------
    /** Людина входить на сторінці Discord і обирає канал. Адреса каналу до вікна не потрапляє. */
    async discordLogin() {
      const { url, author, avatar } = await login.channel();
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
      if (text) await host.clipText(clean(text, LONG));
      await openPage(url);
    },
    async prepareDrag({ id }) {
      const d = printable(id);
      const pages = await png(d);
      const dir = path.join(TMP, String(now()));
      const files = pages.map((_, i) => path.join(dir, sheetName(d, i, pages.length)));
      for (const [i, buf] of pages.entries()) await host.write(files[i], buf);
      drag.clear();
      drag.set(id, { files });
      await host.prepareDrag(id, files, b64(pages[0]));
      return { count: files.length };
    },
    /** Усі аркуші в буфері обміну як файли: одне Ctrl+V прикріплює їх до повідомлення. */
    async copySheets({ id }) {
      await this.prepareDrag({ id });
      must(await host.clipFiles(drag.get(id).files), 'Не вдалося скопіювати аркуші. Перетягніть їх мишею.');
      return { count: drag.get(id).files.length };
    },

    // ---------- бібліотека зразків ----------
    /** Обране й перша сторінка зразків за фільтрами; mine — ті, що видає ця посада. Без зв’язку — лише обране й пояснення. */
    async library(filters) {
      const favs = store.list('favs').map(({ ref, type, label, title, note, author, at, taken }) => onShelf({ id: ref, type, label, title, note, author, at, taken, fav: true })).filter(Boolean);
      const base = { favs, items: [], next: '', options: { forms: [], types: [] }, filters: {}, error: '', signedIn: library.signedIn() };
      try {
        return { ...base, ...(await libraryPage(filters)) };
      } catch (e) {
        return { ...base, error: e.message };
      }
    },
    /** Наступна сторінка (after) або та сама перша за новими фільтрами. */
    libraryPage: (filters) => libraryPage(filters),
    /** «Корисно»: { on, useful } */
    voteSample: ({ id, on }) => library.vote(String(id), on === true),
    async sample({ id }) {
      const { payload, ...row } = await getSample(String(id));
      const options = optionsOf(payload);
      // Зразок іншої посади показуємо так, як він виглядає в неї
      const { doc } = (row.mine ? docs : docsAs(row.post)).preview({ type: row.type, input: payload.input, options });
      return { ...row, fav: Boolean(favOf(row.id)), input: payload.input, options, doc };
    },
    async toggleFav({ id }) {
      const old = favOf(id);
      if (old) store.remove('favs', old.id);
      else {
        const { id: ref, type, label, title, note, author, at, taken, payload } = await getSample(String(id));
        store.insert('favs', { ref, type, label, title, note, author, at, taken, payload });
        library.take(ref).catch(() => {});
      }
      store.save();
      return !old;
    },
    // Обране вже пораховано
    sampleTaken({ id }) { if (!favOf(id)) library.take(String(id)).catch(() => {}); },
    /** Підписаний документ → зразок без імен. Далі людина переглядає й править його сама. */
    shareStart({ id }) {
      const d = docs.get(id);
      const { key, title, fields } = docs.catalogue().find((t) => t.key === docs.def(d.type).key);
      const override = docs.isManual(d) ? { head1: d.heading[0], head2: d.heading[1], title: d.title, body: d.body.join('\n\n') } : null;
      return { type: key, title, fields: sampleFields(fields), ...sample(key, { input: d.fields, layout: d.layout, override }, hide([...everyone(), ...citizens(d.fields)])) };
    },
    samplePreview({ type, payload }) {
      const p = sample(type, payload);
      must(p, 'Зразок пошкоджено.');
      const { doc } = docs.preview({ type, input: p.input, options: optionsOf(p) });
      // Бланк складено від вашого імені, а інші побачать своє
      const text = hide([docs.me()]);
      return { ...doc, title: text(doc.title), heading: doc.heading.map(text), body: doc.body.map(text), signerName: GAP, signatureImage: null, sealImage: null };
    },
    async share({ type, title, note, anonymous, payload }) {
      const def = docs.def(type);
      const ready = sample(type, payload);
      must(ready, 'Зразок пошкоджено.');
      const { label } = docs.preview({ type, input: ready.input });
      return library.share({ type: def.key, label, title: clean(title, 80), note: clean(note, 300), anonymous: anonymous === true, payload: ready });
    },
    /** Бібліотека дізнається від Discord лише те, хто це: ні серверів, ні повідомлень. */
    libraryLogin: () => login.person((token) => library.login(token)),
    libraryLogout: () => library.logout(),
    async mySamples() {
      const r = await library.mine();
      return { ...r, items: r.items.map((x) => ({ ...x, typeName: BY_KEY[x.type]?.title ?? '' })) };
    },
    reportSample: ({ id, reason }) => library.report(id, reason),
    removeSample: ({ id }) => library.remove(id),
    /** Для рішення власника: увесь текст, навіть коли цей вид видає інша посада. */
    async sampleText({ id }) {
      const { type, payload } = await library.item(String(id));
      const p = sample(type, payload);
      const lines = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(lines) : []);
      return p ? lines([p.input, p.override, p.layout?.extra.map((x) => x.text)]).filter(Boolean).join('\n\n') : 'Невідомий вид документа.';
    },
    libraryDesk: () => library.desk(),
    libraryDecide: ({ id, action, who }) => library.decide({ id, action, who }),

    // ---------- резервна копія і перенос ----------
    /** Копія — один файл із вбудованими зображеннями (як у версіях до 1.2.0); відновлення розкладає їх у файли.
     * З паролем — файл переносу: зашифрований і разом з адресами каналів Discord (без пароля їх у файлі немає). */
    async backup({ sealed = false, password = '' } = {}) {
      // Файл переносу без пароля не стає тихо звичайною копією
      if (sealed) must(String(password).length >= TRANSFER_MIN, `Пароль — щонайменше ${TRANSFER_MIN} знаків.`);
      const day = new Date().toISOString().slice(0, 10);
      const file = sealed
        ? await host.save('Файл переносу', path.join(await exportDir(), `Феміда NG — перенос ${day}.femida`), 'Файл переносу «Феміди NG»', 'femida')
        : await host.save('Резервна копія', path.join(await exportDir(), `Феміда NG — копія ${day}.json`), 'Копія «Феміди NG»', 'json');
      if (!file) return null;
      const hooks = (t) => (sealed && t.kind === 'webhook' && t.secret ? { hook: box.open(t.secret) || null } : {});
      const data = { ...store.full(), library: '', rules: undefined, jobs: [], targets: store.list('targets').map((t) => ({ ...t, secret: null, ...hooks(t) })) };
      await host.write(file, sealed ? await seal(data, password) : JSON.stringify(data));
      return { file, sealed };
    },
    /** Звичайна копія відновлюється одразу; файл переносу спершу просить пароль (restoreUnlock). */
    async restore() {
      pending = null;
      const file = await host.open('Відновити з копії або файлу переносу', 'Копія або файл переносу «Феміди NG»', 'json,femida');
      if (!file) return false;
      let raw = null;
      try { raw = JSON.parse(await host.read(file)); } catch { /* пояснення дасть перевірка */ }
      if (isSealed(raw)) {
        pending = raw;
        return { locked: true };
      }
      pending = null;
      return adopt(raw);
    },
    restoreCancel() { pending = null; },
    async restoreUnlock({ password }) {
      must(pending, 'Спершу оберіть файл переносу.');
      const raw = await unseal(pending, password);
      pending = null;
      // Адреси каналів шифруються ключем цього комп’ютера
      if (raw && Array.isArray(raw.targets)) {
        raw.targets = raw.targets.filter((t) => t && typeof t === 'object').map(({ hook, ...t }) => ({ ...t, secret: typeof hook === 'string' && hook ? box.lock(hook) : null }));
      }
      return adopt(raw);
    },

    // ---------- звіт про проблему ----------
    /** Що піде разом із текстом людини: версія, система й остання помилка без імен, посилань і шляхів. Тексти документів не надсилаються. */
    problemInfo,
    /** Розробникові в Telegram через сервер бібліотеки; сервер недоступний — форма на GitHub з тим самим. */
    // error — та помилка, яку показало вікно, коли відкрилося (а не та, що сталася після): надсилається рівно показане, ще раз очищене
    reportProblem: ({ text, contact, error }) => sendProblem({ library, open: (url) => host.openUrl(url), info: { ...problemInfo(), error: scrubError(error) }, text, contact }),
  };
  return { actions, scheduler, rules };
}

module.exports = { createApi };
