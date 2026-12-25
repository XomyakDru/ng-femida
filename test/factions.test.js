// Фракції: посади й відділи, документи, канали, справи, картки й дзеркало Discord
const test = require('node:test');
const assert = require('node:assert/strict');
const { NOW, samples } = require('./faction-samples');
const { fakeDiscord } = require('./fake-discord');
const { Store, revive } = require('../src/engine/store');
const { Court } = require('../src/engine/court');
const { Docs, LawError } = require('../src/engine/docs');
const { TYPES, BY_KEY } = require('../src/engine/doctypes');
const { SIDES, POS, FACTIONS } = require('../src/engine/positions');
const { FACTION_POS, FACTION_SIDES } = require('../src/engine/factions');
const { KINDS, kindsOf } = require('../src/engine/folders');
const { channelsOf, channelOf } = require('../src/engine/channels');
const { docCard, folderCard, toEmbed } = require('../src/engine/card');
const { buildRegistry } = require('../src/engine/registry');
const { Targets } = require('../src/engine/targets');
const { createSender } = require('../src/sender');
const { Mirror } = require('../src/mirror');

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

test('ДВВ: місце публікації може надсилати саме — карткою, без каналів відділу', async () => {
  const x = mirrored('gov', 'kau', {});
  const id = x.targets.save({ kind: 'webhook', name: 'накази', auto: true, channel: 'cases', url: x.d.plain }).id;
  assert.deepEqual([x.targets.get(id).channel, x.targets.get(id).auto], ['', true], 'каналів відділу в ДВВ немає');
  x.sign('hr_hire', { person: petro, to: 'trainee' });
  await x.flush();
  const [m] = x.d.messages.values();
  assert.equal(m.payload.username, 'ДВВ · Уряд');
  assert.equal(m.payload.avatar_url, undefined);
  assert.match(m.payload.embeds[0].title, /№ РОЗ-001$/);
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
  good.sent = { abc: { msg: '900000000000000001', thread: 'не номер' }, '../x': { msg: '900000000000000001' }, bad: { msg: 'зло' } };
  const raw = JSON.parse(JSON.stringify(store.data));
  raw.folders.push({ ...raw.folders[0], id: 'x1', kind: '__proto__' }, { ...raw.folders[0], id: 'x2', stage: 'немає' }, { ...raw.folders[0], id: 'x3', side: 'чужий' });
  raw.targets.push({ id: 't1', side: 'emd_shmd', kind: 'webhook', name: 'x', types: [], auto: 'так', channel: '<b>', threads: { p1: 'зло', p2: '900000000000000001' }, forum: 5 });
  raw.outbox.push({ id: 'o1', target: 't1', at: 1, state: 'wait' }, { id: 'o2', target: 't1', doc: 'd', at: 1, state: 'wait' });
  const out = revive(raw);
  assert.deepEqual(out.folders.map((x) => x.id), [good.id]);
  assert.deepEqual(out.folders[0].sent, { abc: { msg: '900000000000000001', thread: '' } });
  assert.deepEqual([out.targets[0].auto, out.targets[0].channel, out.targets[0].forum, out.targets[0].threads], [false, '', null, { p2: '900000000000000001' }]);
  assert.deepEqual(out.outbox.map((x) => x.id), ['o2']);
});

test('картки вміщаються в межі Discord, нотатки зі справи в них не йдуть', () => {
  const size = (e) => [e.title, e.description, e.footer?.text, e.author?.name, ...e.fields.flatMap((x) => [x.name, x.value])].join('').length;
  const check = (e, name) => {
    assert.ok(size(e) <= 6000 && e.title.length <= 256 && (e.description ?? '').length <= 4096 && e.fields.length <= 25, name);
    for (const f of e.fields) assert.ok(f.name && f.name.length <= 256 && f.value && f.value.length <= 1024, `${name}: ${f.name}`);
  };
  for (const [side, position, type, input] of samples) {
    const { docs, store, sign } = setup(side, position);
    const d = sign(type, input);
    const card = docCard(d, BY_KEY[type], { db: docs.lookup(), folder: store.get('folders', d.folder ?? '') });
    assert.ok(card.rows.length, `${side} ${type}`);
    assert.doesNotMatch(JSON.stringify(card), /undefined|\[object/, type);
    check(toEmbed(card, 'femida-1.png'), type);
    // Найдовші значення: усі текстові поля — по 5000 знаків
    const long = Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, typeof v === 'string' && BY_KEY[type].fields.find((f) => f.k === k)?.type !== 'sel' ? '**x** _y_ '.repeat(500) : v]));
    check(toEmbed(docCard({ ...d, fields: long, title: 'я'.repeat(5000), signerTitle: 'п'.repeat(900) }, BY_KEY[type], { db: docs.lookup() }), 'a.png'), `${type}, довге`);
  }
  const { folders } = setup('npu_vkr', 'npu_uhead');
  const c = folders.save({ kind: 'case', title: 'Справа', note: 'мої думки', summary: 'я'.repeat(5000), source: 'я'.repeat(5000), article: 'ст. 1' });
  check(toEmbed(folderCard(c)), 'справа');
  assert.doesNotMatch(JSON.stringify(folderCard(c)), /мої думки/);
  // Чужа розмітка й згадки в картці — звичайний текст, посилання лишаються
  const e = toEmbed({ ...folderCard(c), title: '**жирно** @everyone', rows: [{ name: 'Докази', value: 'https://a.b/c_d_e ~~x~~' }] });
  assert.match(e.description, /\\\*\\\*жирно/);
  assert.equal(e.fields[0].value, 'https://a.b/c_d_e \\~\\~x\\~\\~');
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

// ───────── дзеркало Discord ─────────
function mirrored(side, position, urls) {
  const s = setup(side, position);
  const d = fakeDiscord();
  const box = { lock: (x) => Buffer.from(x).toString('base64'), open: (x) => Buffer.from(x, 'base64').toString() };
  const targets = new Targets(s.store, box);
  const notes = [];
  const m = new Mirror(s.store, { targets, docs: s.docs, sender: createSender(d.request), sheets: async (v) => [Buffer.from(v.status), Buffer.from('2')], notify: (...x) => notes.push(x), changed: () => {} });
  const ids = Object.fromEntries(Object.entries(urls).map(([channel, [kind, extra]]) => [channel, targets.save({ kind: 'webhook', channel, auto: true, name: channel, url: d[kind], ...extra }).id]));
  const flush = async (ahead = 5000) => { clock += ahead; do { await m.run(); await new Promise((r) => { setImmediate(r); }); } while (m.running); };
  const sign = (type, input, options) => { const doc = s.sign(type, input, options); const f = doc.folder && s.store.get('folders', doc.folder); m.doc(doc, { fresh: true }); if (f) m.folder(f); return doc; };
  return { ...s, d, m, targets, notes, ids, flush, sign };
}

test('форум: справа — гілка, документи в ній, новий етап оновлює першу картку', async () => {
  const x = mirrored('npu_vkr', 'npu_uhead', { cases: ['forum'] });
  const c = x.folders.save({ kind: 'case', title: 'Угруповання «Північ»', person: petro });
  x.m.folder(c, { fresh: true });
  await x.flush();
  assert.deepEqual([...x.d.threads.values()], ['КФ-ВКР-001 — Угруповання «Північ»']);
  const thread = c.sent[x.ids.cases].thread;
  const doc = x.sign('p_motion', null, { folder: c.id });
  await x.flush();
  assert.equal(x.d.threads.size, 1, 'нової гілки немає');
  const [first, second] = [...x.d.messages.values()];
  assert.deepEqual([first.thread, second.thread], [thread, thread]);
  assert.equal(second.files.length, 2);
  assert.equal(second.payload.username, 'НПУ · ВКР');
  assert.match(second.payload.avatar_url, /^https:\/\/raw\.githubusercontent\.com\/.+\/npu\.png$/);
  assert.equal(second.payload.embeds[0].image.url, `attachment://${second.files[0]}`);
  assert.match(second.payload.embeds[0].title, /№ СЛ-ВКР-001$/);
  assert.equal(first.payload.embeds[0].fields[0].value, 'На погодженні', 'стан справи оновлено');
  assert.deepEqual(doc.sent.map((s) => [s.msg, s.thread]), [[second.id, thread]]);
  assert.deepEqual(x.store.list('outbox'), []);
});

test('звичайний канал: документи без гілок, карток справ немає', async () => {
  const x = mirrored('npu_vkr', 'npu_uhead', { cases: ['plain'] });
  x.sign('kf');
  x.sign('p_motion');
  await x.flush();
  assert.equal(x.d.messages.size, 2);
  assert.equal(x.d.threads.size, 0);
  assert.equal(x.targets.get(x.ids.cases).forum, false);
  // Дізналися, що це не форум, один раз
  assert.equal(x.d.log.filter((r) => r.payload.thread_name).length, 1);
});

test('догани у форумі: одна людина — одна гілка; інший документ каналу не зачіпає', async () => {
  const x = mirrored('npu_vkr', 'npu_uhead', { penalties: ['forum'], raports: ['forum'] });
  x.sign('f_penalty');
  x.sign('f_lift', { action: 'expire', person: petro, kind: 'written' });
  x.sign('f_penalty', { ...of('f_penalty', 'npu_vkr'), person: { name: 'Ганна Приклад', passport: '55' } });
  x.sign('f_raport', { kind: 'other', to: 'Генерал', subject: 'Про позивний', text: 'Прошу затвердити.' });
  x.sign('f_letter');
  await x.flush();
  assert.deepEqual([...x.d.threads.values()], ['Петро Умовний | 777', 'Ганна Приклад | 55', 'СЛ-ВКР-001 — Про позивний']);
  assert.equal(x.d.messages.size, 4, 'листа без підключеного каналу немає');
  assert.equal(x.targets.list().some((t) => 'threads' in t || 'secret' in t), false, 'адреса й гілки до вікна не йдуть');
});

test('анулювання й новий номер змінюють те саме повідомлення', async () => {
  const x = mirrored('npu_vkr', 'npu_uhead', { orders: ['plain'] });
  const doc = x.sign('f_task');
  await x.flush();
  const act = x.docs.annul(doc.id, 'Доручення втратило актуальність');
  x.m.doc(x.docs.get(doc.id));
  x.m.doc(act, { fresh: true });
  await x.flush();
  const [first, second] = [...x.d.messages.values()];
  assert.equal(first.edits, 1);
  assert.match(first.payload.embeds[0].title, /^✖ /);
  assert.match(first.payload.embeds[0].description, /АНУЛЬОВАНО/);
  assert.match(second.payload.embeds[0].title, /СЛ-ВКР-001|НАК-ВКР-001/);
  // Повідомлення прибрали в Discord руками — нове саме не з’являється
  x.d.messages.delete(first.id);
  x.docs.renumber(doc.id, 'ДО-ВКР-009');
  x.m.doc(x.docs.get(doc.id));
  await x.flush();
  assert.equal(x.d.messages.size, 1);
  assert.equal(x.m.sentTo(x.docs.get(doc.id), x.targets.get(x.ids.orders)), null);
  // Видалення з журналу прибирає й повідомлення
  x.d.offline = true;
  x.m.erase(act.sent, act.regNo);
  await x.flush();
  assert.deepEqual([x.d.messages.size, x.m.list('npu_vkr')[0].no], [1, act.regNo], 'без інтернету видалення чекає');
  x.d.offline = false;
  await x.flush(60e3);
  assert.equal(x.d.messages.size, 0);
  assert.deepEqual(x.store.list('outbox'), []);
});

test('гілка в архіві: повідомлення однаково оновлюється й видаляється, зайвого не лишається', async () => {
  const x = mirrored('npu_vkr', 'npu_uhead', { cases: ['forum'] });
  const doc = x.sign('kf');
  await x.flush();
  const c = x.store.get('folders', doc.folder);
  const { thread, msg } = c.sent[x.ids.cases];
  x.d.asleep.add(thread);
  x.folders.setStage(c.id, 'done');
  x.m.folder(c);
  await x.flush();
  assert.equal(x.d.messages.get(msg).payload.embeds[0].fields[0].value, 'Закрито');
  assert.equal(x.d.messages.size, 2, 'допоміжне повідомлення прибрано');
  x.d.asleep.add(thread);
  x.m.erase(doc.sent, doc.regNo);
  await x.flush();
  assert.deepEqual([...x.d.messages.keys()], [msg]);
  assert.equal(x.notes.length, 0);
});

test('адреса веде просто в гілку: усе йде туди, а зміни — у ті самі повідомлення', async () => {
  const x = mirrored('npu_vkr', 'npu_uhead', {});
  x.d.threads.set('123456789012345678', 'наша гілка');
  const { id } = x.targets.save({ kind: 'webhook', channel: 'cases', auto: true, name: 'гілка', url: `${x.d.forum}?thread_id=123456789012345678` });
  const doc = x.sign('kf');
  await x.flush();
  assert.equal(x.d.threads.size, 1);
  assert.deepEqual([...x.d.messages.values()].map((m) => m.thread), ['123456789012345678']);
  x.docs.renumber(doc.id, 'КФ-ВКР-007');
  x.m.doc(x.docs.get(doc.id));
  await x.flush();
  const [m] = [...x.d.messages.values()];
  assert.deepEqual([m.edits, /КФ-ВКР-007/.test(m.payload.embeds[0].title)], [1, true]);
  // Та сама адреса ще раз — позначки лишаються, інша — документ можна надіслати знову
  x.targets.save({ id, kind: 'webhook', channel: 'cases', auto: true, name: 'гілка', url: `${x.d.forum}?thread_id=123456789012345678` });
  assert.equal(x.m.missing(id).docs.length, 0);
  x.targets.save({ id, kind: 'webhook', channel: 'cases', auto: true, name: 'гілка', url: x.d.forum });
  assert.deepEqual([x.m.missing(id).docs.length, x.m.missing(id).folders.length], [1, 1]);
  assert.equal(x.m.fill(id), 2);
  await x.flush();
  assert.equal(x.d.threads.size, 2);
});

test('без інтернету черга чекає; видалений вебхук зупиняє її одним сповіщенням; «час вийшов» сам не повторюється', async () => {
  const x = mirrored('npu_vkr', 'npu_uhead', { raports: ['plain'] });
  x.d.offline = true;
  x.sign('f_raport');
  x.sign('f_raport');
  await x.flush();
  assert.deepEqual(x.store.list('outbox').map((r) => r.state), ['wait', 'wait']);
  assert.equal(x.notes.length, 0);
  x.d.offline = false;
  await x.flush(60e3);
  assert.equal(x.d.messages.size, 2);
  x.d.dead = true;
  x.sign('f_raport');
  x.sign('f_raport');
  await x.flush();
  assert.deepEqual(x.store.list('outbox').map((r) => r.state), ['failed', 'failed']);
  assert.equal(x.notes.length, 1);
  assert.match(x.m.list('npu_vkr')[0].error, /вебхук видалено/);
  x.d.dead = false;
  for (const r of x.store.list('outbox').slice()) x.m.retry(r.id);
  await x.flush();
  assert.equal(x.d.messages.size, 4);
  x.d.slow = true;
  x.sign('f_raport');
  await x.flush();
  x.d.slow = false;
  await x.flush(600e3);
  assert.equal(x.d.messages.size, 4, 'могло дійти — людина перевіряє сама');
  assert.deepEqual(x.store.list('outbox').map((r) => r.state), ['failed']);
});

test('тихий документ, лише певні види, попередні документи', async () => {
  const x = mirrored('npu_vkr', 'npu_uhead', { penalties: ['plain', { types: ['f_lift'] }] });
  const quiet = x.sign('f_lift', { action: 'expire', person: petro, kind: 'written' });
  x.store.data.outbox = [];
  quiet.quiet = true;
  x.m.doc(quiet, { fresh: true });
  x.sign('f_penalty');
  await x.flush();
  assert.equal(x.d.messages.size, 0);
  assert.equal(x.m.missing(x.ids.penalties).docs.length, 1);
  assert.equal(x.m.fill(x.ids.penalties), 1);
  await x.flush();
  assert.equal(x.d.messages.size, 1);
  assert.equal(x.m.fill(x.ids.penalties), 0, 'двічі те саме не йде');
});

test('гілку видалили в Discord — справа отримує нову разом із наступним документом', async () => {
  const x = mirrored('npu_vkr', 'npu_uhead', { cases: ['forum'] });
  const doc = x.sign('kf');
  await x.flush();
  const c = x.store.get('folders', doc.folder);
  x.d.threads.clear();
  x.d.messages.clear();
  x.sign('p_talk', null, { folder: c.id });
  await x.flush();
  assert.equal(x.d.threads.size, 1);
  const { thread, msg } = c.sent[x.ids.cases];
  assert.ok(x.d.threads.has(thread));
  // Картка справи — окреме перше повідомлення: наступний етап не затирає документа
  x.folders.setStage(c.id, 'court');
  x.m.folder(c);
  await x.flush();
  assert.equal(x.d.messages.size, 2);
  assert.equal(x.d.messages.get(msg).payload.embeds[0].fields[0].value, 'У суді');
  assert.match([...x.d.messages.values()].find((m) => m.id !== msg).payload.embeds[0].title, /СЛ-ВКР-001/);
});
