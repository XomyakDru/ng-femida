// Фракції: посади й відділи, документи, канали, справи, картки й дубль у Discord
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { NOW, samples } = require('./faction-samples');
const { nodeHost, box } = require('./node-host');
const { Store, revive } = require('../src/engine/store');
const { Court } = require('../src/engine/court');
const { Docs, LawError } = require('../src/engine/docs');
const { TYPES, BY_KEY } = require('../src/engine/doctypes');
const { SIDES, POS, FACTIONS } = require('../src/engine/positions');
const { FACTION_POS, FACTION_SIDES } = require('../src/engine/factions');
const { KINDS, kindsOf } = require('../src/engine/folders');
const { channelsOf, channelOf } = require('../src/engine/channels');
const { docCard, folderCard, toText } = require('../src/engine/card');
const { buildRegistry } = require('../src/engine/registry');
const { createApi } = require('../src/api');

const H = 3600e3;
const D = 24 * H;
let clock = NOW;
Date.now = () => clock;
test.beforeEach(() => { clock = NOW; });

const units = Object.keys(SIDES).filter((k) => SIDES[k].faction !== 'dvv');
function setup(side, position) {
  const store = new Store();
  store.data.settings.side = side;
  Object.assign(store.data.settings.profiles[side], { name: 'Юрій Макет', passport: '107', position });
  const docs = new Docs(store, new Court(store));
  return { store, docs, folders: docs.folders, sign: (type, input, options = {}) => { clock += 1000; return docs.sign({ type, input: input ?? of(type, side), options, force: true }); } };
}
const of = (type, side) => structuredClone((samples.find((x) => x[2] === type && x[0] === side) ?? samples.find((x) => x[2] === type))[3]);
const petro = { name: 'Петро Умовний', passport: '777' };

test('посади й відділи фракцій не перекривають посад ДВВ і мають усе потрібне', () => {
  const fresh = require('fs').readFileSync(require.resolve('../src/engine/positions'), 'utf8');
  const own = [...fresh.slice(0, fresh.indexOf('const GEN')).matchAll(/^ {2}(\w+): (?:P\(|\{ \.\.\.P\()/gm)].map((m) => m[1]);
  assert.ok(own.length > 30);
  for (const k of own) assert.ok(!Object.hasOwn(FACTION_POS, k), k);
  for (const k of Object.keys(FACTION_SIDES)) assert.match(k, /^[a-z]{3}_[a-z]+$/);
  for (const [k, f] of Object.entries(FACTIONS)) {
    assert.match(f.accent, /^#[0-9a-f]{6}$/, k);
    if (k === 'dvv') continue;
    assert.ok(f.organ && f.seal && f.city && f.ink && units.some((s) => SIDES[s].faction === k), k);
    assert.ok(Object.values(POS).some((p) => p.faction === k && p.kind === 'chief'), k);
  }
  for (const s of units) for (const p of SIDES[s].positions) assert.equal(POS[p].faction, SIDES[s].faction, `${s} ${p}`);
});

test('кожен вид документа фракцій має приклад, складається без пропусків і зауважень', () => {
  const seen = new Set();
  for (const [side, position, type, input] of samples) {
    const name = `${side} / ${position} / ${type}`;
    const { docs } = setup(side, position);
    const p = docs.preview({ type, input });
    assert.equal(p.missing, null, name);
    assert.equal(p.law, null, name);
    const d = docs.sign({ type, input });
    assert.deepEqual(d.body, p.doc.body, name);
    assert.doesNotMatch(JSON.stringify([d.title, d.body, d.heading]), /undefined|null|NaN|\[object|……|https?:/, name);
    assert.equal(d.brand, SIDES[side].faction);
    assert.equal(d.seal.mark, d.brand);
    const { mark } = SIDES[side];
    assert.equal(d.regNo, `${d.label}-${mark ? `${mark}-` : ''}001`, name);
    seen.add(type);
  }
  assert.deepEqual(TYPES.filter((t) => t.brand && !seen.has(t.key)).map((t) => t.key), []);
});

test('відділ видає лише свої документи, посада — лише дозволені', () => {
  const keys = (side, position) => setup(side, position).docs.catalogue().map((t) => t.key);
  const patrol = keys('npu_vrpp', 'npu_private');
  assert.ok(patrol.includes('p_detain') && patrol.includes('f_raport'));
  for (const k of ['kf', 'f_order', 'f_penalty', 'm_card', 'hr_hire', 'nak']) assert.ok(!patrol.includes(k), k);
  assert.ok(!keys('npu_vkr', 'npu_cadet').includes('p_detain'), 'кадет процесуальних документів не підписує');
  assert.ok(keys('npu_lead', 'npu_chief').includes('f_order'));
  // Наказ — лише від керівника організації (ст. 37 Закону про державні документи)
  assert.ok(!keys('npu_vkr', 'npu_uhead').includes('f_order'));
  assert.throws(() => setup('npu_vrpp', 'npu_private').docs.sign({ type: 'm_card', input: {} }), /посада не видає/);
  // Документи ДВВ у фракціях і навпаки
  assert.ok(!keys('emd_lead', 'emd_chief').some((k) => /^(ukz|roz|hr|nak|ukh|vyr|post|obv)/.test(k)));
  assert.ok(!keys('npu_vkr', 'npu_uhead').includes('raport'));
});

test('межі закону фракцій: зауваження, яке можна свідомо пропустити', () => {
  const { docs } = setup('npu_lead', 'npu_chief');
  const f = of('f_suspend');
  assert.throws(() => docs.sign({ type: 'f_suspend', input: { ...f, hours: 72 } }), LawError);
  docs.sign({ type: 'f_suspend', input: { ...f, hours: 72 }, force: true });
  assert.throws(() => docs.sign({ type: 'f_dismiss', input: { ...of('f_dismiss', 'npu_lead'), person: { name: '', passport: '' } } }), /вкажіть ім’я/);
});

test('канали: кожен документ — рівно в одному, кожен вид справ має свій форум', () => {
  assert.deepEqual(channelsOf('gov'), []);
  for (const side of units) {
    const list = channelsOf(side);
    assert.ok(list.length >= 6 && list.length <= 15, side);
    assert.equal(new Set(list.map((c) => c.key)).size, list.length);
    const types = list.flatMap((c) => c.types);
    assert.equal(new Set(types).size, types.length, side);
    for (const t of TYPES) if (t.brand && t.sides.includes(side)) assert.ok(types.includes(t.key), `${side} ${t.key}`);
    for (const k of kindsOf(side)) assert.ok(list.some((c) => c.folder === k), `${side} ${k}`);
    for (const c of list) assert.match(c.name, /^[\p{Ll}\d-]+$/u, c.name);
  }
});

test('справа: номер, документи, етапи, строк, підстановка в бланки', () => {
  const { store, docs, folders, sign } = setup('npu_vkr', 'npu_uhead');
  const c = folders.save({ kind: 'case', title: 'Угруповання «Північ»', person: petro, article: 'ст. 289 КК', summary: 'Викрадення авто', note: 'таємно' });
  assert.deepEqual([c.no, c.stage, c.due], ['КФ-ВКР-001', 'work', null]);
  assert.deepEqual(folders.prefill(BY_KEY.p_motion, c), { kf: 'КФ-ВКР-001', person: petro, articles: 'ст. 289 КК', facts: 'Викрадення авто' });
  // Кейс-файл — це сама справа: номер той самий, наступна редакція — «/2», рахунок не зсувається
  assert.equal(sign('kf', null, { folder: c.id }).regNo, 'КФ-ВКР-001');
  assert.equal(sign('kf', null, { folder: c.id }).regNo, 'КФ-ВКР-001/2');
  const own = sign('kf');
  assert.equal(own.regNo, 'КФ-ВКР-002');
  assert.equal(store.get('folders', own.folder).title, 'Угруповання «Північ»');
  assert.deepEqual(docs.numberingIssues(), []);
  // Номер справи вписано вручну — документ лягає в неї, справа переходить далі
  assert.equal(sign('p_motion', { ...of('p_motion', 'npu_vkr'), kf: c.no }).folder, c.id);
  assert.equal(c.stage, 'check');
  sign('p_ruling', { kind: 'close', kf: c.no, facts: 'Немає складу злочину.' }, { folder: c.id });
  assert.equal(c.stage, 'done');
  assert.throws(() => folders.setStage(c.id, 'немає'), /етап/);
  assert.throws(() => folders.save({ kind: 'patient', person: petro }), /не веде/);
  // Документ можна забрати зі справи й покласти назад; справа зникає, документи — ні
  const last = c.docs.at(-1);
  folders.file(last, null);
  assert.ok(!c.docs.includes(last) && !docs.get(last).folder);
  folders.file(last, c.id);
  assert.equal(docs.get(last).folder, c.id);
  folders.remove(c.id);
  assert.ok(docs.get(last) && !docs.get(last).folder);
});

test('номери справ і кейс-файлів: спільний рахунок без хибних пропусків і повторів', () => {
  const { store, docs, folders, sign } = setup('npu_vkr', 'npu_uhead');
  const add = (title) => folders.save({ kind: 'case', title });
  const [a, b, c] = [add('А'), add('Б'), add('В')];
  sign('kf', null, { folder: a.id });
  const doc = sign('kf', null, { folder: c.id });
  assert.deepEqual([doc.regNo, docs.numberingIssues()], ['КФ-ВКР-003', []], 'номер 002 тримає справа «Б»');
  // Кейс-файл видалено — номер лишається за справою; прибрано й справу — він вільний
  docs.remove(doc.id);
  assert.equal(add('Г').no, 'КФ-ВКР-004');
  folders.remove(store.list('folders').at(-1).id);
  folders.remove(c.id);
  assert.equal(add('Ґ').no, 'КФ-ВКР-003');
  docs.renumber(sign('kf', null, { folder: b.id }).id, 'КФ-ВКР-020');
  assert.equal(b.no, 'КФ-ВКР-020');
  const p = setup('emd_shmd', 'emd_para');
  assert.equal(p.folders.save({ kind: 'patient', person: petro }).no, 'ПЦ-ШМД-001');
  p.folders.remove(p.store.list('folders')[0].id);
  assert.equal(p.folders.save({ kind: 'patient', person: petro }).no, 'ПЦ-ШМД-001');
});

test('строки справ: 7 днів у ДБР і продовження, 60 хвилин затримання, службова перевірка', () => {
  const a = setup('dbr_su', 'dbr_uhead');
  const c = a.folders.save({ kind: 'case', title: 'Хабар' });
  assert.equal(c.due, NOW + 7 * D);
  a.sign('p_ruling', { kind: 'term', kf: c.no, facts: 'Потрібна експертиза.', days: 14 }, { folder: c.id });
  assert.equal(c.due, c.createdAt + 14 * D);
  assert.deepEqual(a.docs.today().map((x) => x.id), []);
  clock = c.due - H;
  assert.deepEqual(a.docs.today().filter((x) => x.kind === 'folder').map((x) => [x.no, x.late]), [[c.no, false]]);

  clock = NOW;
  const b = setup('npu_vrpp', 'npu_sgt');
  b.sign('p_detain');
  const [z] = b.store.list('folders');
  assert.deepEqual([z.no, z.title, z.due], ['ЗТ-ВРПП-001', 'Петро Умовний', of('p_detain').at + H]);

  const u = setup('npu_uvb', 'npu_captain');
  const q = u.folders.save({ kind: 'check', person: petro, summary: 'Скарга' });
  assert.deepEqual([q.no, q.due], ['УВБ-001', q.createdAt + 7 * D]);
});

test('дані справ із файлу: чуже й пошкоджене відкидається', () => {
  const { store, folders } = setup('emd_shmd', 'emd_para');
  const good = folders.save({ kind: 'patient', person: petro });
  good.link = 'https://discord.com/channels/123456789012345678/223456789012345678';
  good.posted = { at: 5, stage: 'new', n: 1, зайве: true };
  const raw = JSON.parse(JSON.stringify(store.data));
  raw.folders.push({ ...raw.folders[0], id: 'x1', kind: '__proto__' }, { ...raw.folders[0], id: 'x2', stage: 'немає' }, { ...raw.folders[0], id: 'x3', side: 'чужий' }, { ...raw.folders[0], id: 'x4', link: 'javascript:alert(1)', posted: { at: 'зло' } });
  raw.targets.push({ id: 't1', side: 'emd_shmd', kind: 'discord', name: 'x', types: [], channel: '<b>' });
  raw.settings.post = 'так';
  const out = revive(raw);
  assert.deepEqual(out.folders.map((x) => [x.id, x.link, x.posted]), [[good.id, good.link, { at: 5, stage: 'new', n: 1 }], ['x4', '', null]]);
  assert.deepEqual([out.targets[0].channel, out.settings.post], ['', null]);
});

test('картка й повідомлення: межа Discord, без нотаток зі справи й чужої розмітки', () => {
  const check = (card, name) => { const t = toText(card); assert.ok(t.length <= 2000 && t.includes(card.no), name); assert.doesNotMatch(t, /undefined|\[object/, name); return t; };
  for (const [side, position, type, input] of samples) {
    const { docs, store, sign } = setup(side, position);
    const d = sign(type, input);
    const card = docCard(d, BY_KEY[type], { db: docs.lookup(), folder: store.get('folders', d.folder ?? '') });
    assert.ok(card.rows.length, `${side} ${type}`);
    assert.doesNotMatch(JSON.stringify(card), /undefined|\[object/, type);
    assert.match(check(card, type), new RegExp(`Юрій Макет.*код ${d.verify}$`));
    // Найдовші значення: усі текстові поля — по 5000 знаків
    const long = Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, typeof v === 'string' && BY_KEY[type].fields.find((f) => f.k === k)?.type !== 'sel' ? '**x** _y_ '.repeat(500) : v]));
    check(docCard({ ...d, fields: long, title: 'я'.repeat(5000), signerTitle: 'п'.repeat(900) }, BY_KEY[type], { db: docs.lookup() }), `${type}, довге`);
  }
  // Суцільний текст (ДВВ, акт про анулювання): у картці сам припис — без вступу й набрання чинності
  const v = setup('npu_vkr', 'npu_uhead');
  const act = docCard(v.docs.annul(v.sign('f_penalty').id, 'Помилково зазначено особу.'), undefined, {});
  assert.deepEqual(act.rows.map((r) => r.name), ['Зміст']);
  assert.match(act.rows[0].value, /^1\. Анулювати документ НАК-ВКР-001 .*Підстава: Помилково зазначено особу\.\n2\. /);
  assert.match(toText(act), /^\*\*РІШЕННЯ № СЛ-ВКР-001\*\*\n\*\*[^\n]+\*\*\n\nЗміст:\n1\. Анулювати/);
  const g = setup('gov', 'kau');
  const hire = docCard(g.sign('hr_hire', { person: petro, to: 'trainee' }), BY_KEY.hr_hire, { db: g.docs.lookup() });
  assert.match(hire.rows.at(-1).value, /^1\. Прийняти Петро Умовний/);
  assert.doesNotMatch(JSON.stringify(hire), /набирає чинності|Відповідно до/);
  const { folders } = setup('npu_vkr', 'npu_uhead');
  const c = folders.save({ kind: 'case', title: 'Справа', note: 'мої думки', summary: 'я'.repeat(5000), source: 'я'.repeat(5000), article: 'ст. 1' });
  check(folderCard(c), 'справа');
  assert.doesNotMatch(JSON.stringify(folderCard(c)), /мої думки/);
  const t = toText({ ...folderCard(c), title: '**жирно**', rows: [{ name: 'Докази', value: 'https://a.b/c_d_e ~~x~~' }, { name: 'Опис', value: 'перше\n# друге' }] });
  assert.match(t, /\\\*\\\*жирно/);
  assert.match(t, /^Опис:\nперше\n\\# друге$/m);
  assert.match(t, /^Докази: https:\/\/a\.b\/c_d_e \\~\\~x\\~\\~$/m);
});

test('кадри фракції: стягнення діє 7 днів, подання не рахується, посади — свої', () => {
  const { store, sign } = setup('npu_vkr', 'npu_uhead');
  const reg = () => [...buildRegistry({ docs: store.list('docs'), at: clock, faction: 'npu' }).persons.values()][0];
  sign('f_penalty', { person: petro, post: 'сержант поліції', kind: 'written', norm: 'п. 2.1', facts: 'х', evidence: 'х' });
  sign('f_penalty', { person: petro, kind: 'strict', had: 1, norm: 'п. 2.2', facts: 'х', evidence: 'х' });
  sign('f_rank', { action: 'up', person: petro, to: 'npu_srsgt', basis: 'норматив' });
  const p = reg();
  assert.deepEqual([p.points, p.reprimands.length, p.position], [3, 2, 'сержант поліції']);
  assert.deepEqual(p.audit.map((a) => a.fix?.type), ['f_dismiss']);
  assert.ok(!p.history.some((h) => h.label === 'Підвищення'), 'подання до керівника — ще не підвищення');
  clock += 8 * D;
  assert.deepEqual([reg().points, reg().reprimands.length], [0, 0]);

  const lead = setup('npu_lead', 'npu_chief');
  lead.sign('f_hire', { person: petro, to: 'npu_cadet', papers: ['Дійсна медична карта', 'Немає в Чорному списку'] });
  lead.sign('f_rank', { action: 'up', person: petro, from: 'npu_cadet', to: 'npu_private', basis: 'іспит' });
  const [x] = buildRegistry({ docs: lead.store.list('docs'), at: clock, faction: 'npu' }).persons.values();
  assert.deepEqual([x.position, x.postKey, x.state], ['Рядовий поліції', 'npu_private', 'serving']);
});

// ───────── дубль у Discord ─────────
const ROOM = 'https://discord.com/channels/123456789012345678/223456789012345678';
const THREAD = 'https://discord.com/channels/123456789012345678/323456789012345678';
/** Застосунок від імені начальника відділу; pictures — скільки картинок «намалює» вікно, files — чи вміє система копіювати файли. */
async function app({ side = 'npu_vkr', position = 'npu_uhead', pictures = 1, files = true, discord = true } = {}) {
  const store = new Store();
  const { host, sys } = nodeHost();
  const drawn = [];
  Object.assign(host, {
    render: async (kind, doc) => { drawn.push(doc.post); return Array.from({ length: pictures }, (_, i) => Buffer.from(`png${i + 1}`).toString('base64')); },
    clipPng: async (x) => { sys.clipboard = { png: Buffer.from(x, 'base64').toString() }; }, clipText: async (text) => { sys.clipboard = { text }; },
    clipFiles: async (list) => { if (files) sys.clipboard = { files: list }; return files; }, hasProtocol: async () => discord,
  });
  const info = { version: '2.3.0', os: 'Windows 11', userData: '/tmp/fem', documents: '/tmp/fem', temp: '/tmp/fem-test' };
  const { actions } = createApi({ store, host, info, box, notify: () => {}, changed: () => {}, request: async () => { throw new Error('у мережу ніхто не ходить'); } });
  await actions.saveProfile({ side, name: 'Юрій Макет', passport: '107', position });
  const sign = (type, options = {}, input = of(type, side)) => { clock += 1000; return actions.sign({ type, input, options, force: true }).id; };
  return { store, sys, drawn, actions, sign };
}

test('дубль у Discord: картинка в буфері, канал відкрито, документ позначено; без посилання — лише картинка', async () => {
  const x = await app();
  const id = x.sign('f_penalty');
  assert.deepEqual((({ left, next, items }) => [left, next.id, items[0].posted])(x.actions.feed({ key: 'penalties' })), [1, id, null]);
  assert.deepEqual(await x.actions.post({ id }), { n: 1, total: 1, opened: false });
  assert.deepEqual([x.sys.clipboard, x.sys.opened], [{ png: 'png1' }, []]);
  assert.equal(x.drawn[0].card.no, 'НАК-ВКР-001');
  assert.equal(x.drawn[0].sheet.regNo, 'НАК-ВКР-001', 'поруч із карткою — сам бланк');
  assert.equal(x.actions.feed({ key: 'penalties' }).left, 0);
  x.actions.unpost({ id });
  x.actions.saveLinks({ links: { penalties: ` ${ROOM} `, cases: '' } });
  assert.equal(x.actions.state().channels.find((c) => c.key === 'penalties').link, ROOM);
  assert.deepEqual(x.actions.preview({ type: 'f_penalty', input: of('f_penalty', 'npu_vkr') }).post, { channel: 'догани', link: true });
  assert.equal((await x.actions.post({ id })).opened, true);
  assert.deepEqual(x.sys.opened, ['discord://-/channels/123456789012345678/223456789012345678'], 'одразу в програмі Discord');
  await x.actions.post({ id, what: 'text' });
  assert.match(x.sys.clipboard.text, /^\*\*НАКАЗ про дисциплінарне стягнення № НАК-ВКР-001\*\*\n/);
  assert.ok(x.actions.view({ id }).posted);
});

test('справа: картка з етапами, власна гілка, нагадування після змін', async () => {
  const x = await app({ discord: false });
  x.actions.saveLinks({ links: { cases: ROOM, penalties: ROOM } });
  const { id: folder } = x.actions.saveFolder({ kind: 'case', title: 'Угруповання «Північ»', person: petro });
  assert.deepEqual((({ left, next }) => [left, next.folder])(x.actions.feed({ key: 'cases' })), [1, folder], 'нова справа теж чекає на дубль');
  assert.equal((await x.actions.post({ folder })).opened, true);
  assert.deepEqual(x.sys.opened, [ROOM], 'без програми Discord — у браузері');
  assert.deepEqual([x.drawn[0].stage, x.drawn[0].docs, 'sheet' in x.drawn[0]], ['work', [], false]);
  assert.deepEqual((({ posted, stale }) => [Boolean(posted), stale])(x.actions.folder({ id: folder })), [true, false]);
  assert.deepEqual((({ left, next }) => [left, next])(x.actions.feed({ key: 'cases' })), [0, null]);
  assert.throws(() => x.actions.linkFolder({ id: folder, url: 'https://example.com' }), /посилання на канал Discord/);
  x.actions.linkFolder({ id: folder, url: THREAD });
  const doc = x.sign('p_motion', { folder });
  assert.equal(x.actions.folder({ id: folder }).stale, true, 'новий етап і документ — картку варто оновити');
  await x.actions.post({ id: doc });
  assert.equal(x.sys.opened.at(-1), THREAD, 'документ справи — у її гілку');
  await x.actions.post({ folder });
  assert.equal(x.actions.folder({ id: folder }).stale, false);
  assert.deepEqual(x.drawn.at(-1).docs.map((d) => [d.no, d.title]), [['СЛ-ВКР-001', 'Клопотання про судовий ордер']]);
  // Догана зі справи все одно йде у свій канал, а не в гілку
  await x.actions.post({ id: x.sign('f_penalty', { folder }) });
  assert.equal(x.sys.opened.at(-1), ROOM);
  assert.equal(x.store.get('folders', folder).link, THREAD);
});

test('кілька аркушів: усі картинки одним Ctrl+V; де система не вміє — перша, і про решту сказано', async () => {
  const x = await app({ pictures: 3 });
  const id = x.sign('p_detain');
  assert.deepEqual(await x.actions.post({ id }), { n: 3, total: 3, opened: false });
  assert.deepEqual(x.sys.clipboard.files.map((f) => path.basename(f)), ['СЛ-ВКР-001 (1).png', 'СЛ-ВКР-001 (2).png', 'СЛ-ВКР-001 (3).png']);
  const mac = await app({ pictures: 3, files: false });
  assert.deepEqual(await mac.actions.post({ id: mac.sign('p_detain') }), { n: 1, total: 3, opened: false });
  assert.deepEqual(mac.sys.clipboard, { png: 'png1' });
});

test('посилання каналів: неправильне не зберігається, порожнє прибирає, у ДВВ каналів немає', async () => {
  const x = await app();
  assert.throws(() => x.actions.saveLinks({ links: { cases: ROOM, penalties: 'https://discord.com/api/webhooks/1/x' } }), /# догани: потрібне посилання/);
  assert.equal(x.store.list('targets').length, 0, 'разом із неправильним не зберігається й решта');
  x.actions.saveLinks({ links: { cases: ROOM, чужий: ROOM } });
  x.actions.saveLinks({ links: { cases: THREAD } });
  assert.deepEqual(x.store.list('targets').map((t) => [t.kind, t.channel, t.url]), [['discord', 'cases', THREAD]]);
  x.actions.saveLinks({ links: { cases: '' } });
  assert.equal(x.store.list('targets').length, 0);
  // «Позначити всі»: дублювати старе не змушує
  for (let i = 0; i < 3; i += 1) x.sign('f_raport');
  x.sign('f_penalty');
  x.actions.postedAll({ key: 'raports' });
  x.actions.saveFolder({ kind: 'case', title: 'Стара справа' });
  x.actions.postedAll({ key: 'cases' });
  assert.equal(x.actions.feed({ key: 'cases' }).left, 0);
  assert.deepEqual([x.actions.feed({ key: 'raports' }).left, x.actions.feed({ key: 'penalties' }).left], [0, 1]);

  const dvv = await app({ side: 'gov', position: 'kau' });
  const id = dvv.sign('hr_hire', {}, { person: petro, to: 'trainee' });
  assert.equal(dvv.actions.preview({ type: 'hr_hire', input: {} }).post, null);
  assert.deepEqual(await dvv.actions.post({ id }), { n: 1, total: 1, opened: false });
});
