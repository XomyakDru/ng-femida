const test = require('node:test');
const assert = require('node:assert/strict');
const { people, cases, samples } = require('./samples');
const { fakeCloud } = require('./fake-cloud');
const { Store } = require('../src/engine/store');
const { Court } = require('../src/engine/court');
const { Docs } = require('../src/engine/docs');
const { SIDES } = require('../src/engine/positions');
const { sample, hide, citizens } = require('../src/engine/sample');
const { describe, docsAs, FORMS } = require('../src/engine/shelf');
const { createLibrary } = require('../src/library');

function setup(position) {
  const store = new Store();
  const [key, ministry = null] = position.split(':');
  const side = Object.keys(SIDES).find((k) => SIDES[k].positions.includes(key));
  store.data.settings.side = side;
  Object.assign(store.data.settings.profiles[side], { name: 'Тест Підписант', passport: '1', position: key, ministry });
  Object.assign(store.data, { people: structuredClone(people), cases: structuredClone(cases) });
  return new Docs(store, new Court(store));
}

test('зразок кожного документа: без людей, паспортів і посилань, відкривається в іншої людини', () => {
  for (const [position, type, input] of samples) {
    const name = `${position} ${type}`;
    const s = sample(type, { input, layout: null }, hide([...people, ...citizens(input)]));
    const text = JSON.stringify(s);
    assert.doesNotMatch(text, /Умовн|https?:|"p\d"|"c\d"|777/, name);
    assert.deepEqual(sample(type, s), s, `${name}: повторний відбір нічого не змінює`);
    assert.ok(setup(position).preview({ type, input: s.input, options: { layout: s.layout, override: s.override } }).doc.body.length, name);
  }
});

test('імена в різних відмінках і паспорти стають пропусками', () => {
  const h = hide([{ name: 'Петро Умовний', passport: '777' }, { name: 'Din Manfredi' }, { name: 'Офіс Генерального прокурора штату NG' }]);
  assert.equal(h('Визнати Петра Умовного винним, Умовному призначити $5000.'), 'Визнати …… винним, …… призначити $5000.');
  assert.equal(h('Manfredi Din, паспорт № 12345, і 777'), '……, паспорт № ……, і ……');
  assert.equal(h('Офіс Генерального прокурора штату NG за статтею 5'), 'Офіс Генерального прокурора штату NG за статтею 5');
});

test('чужий зразок: зайве відкидається, пропуски не дають підписати випадково', () => {
  const s = sample('free', { input: { kind: 'УКЗ', title: 'Про ……', text: 'Текст', secret: 'x', __proto__: { a: 1 } }, layout: { items: { p1: { text: 'підміна' }, org: { dx: 5, text: 'підміна' } } }, override: 'сміття' });
  assert.deepEqual(Object.keys(s.input), ['kind', 'title', 'text']);
  assert.doesNotMatch(JSON.stringify(s), /підміна/);
  assert.equal(s.override, null);
  assert.equal(sample('немає', { input: {} }), null);
  const docs = setup('pm');
  assert.match(docs.preview({ type: 'free', input: s.input }).law, /пропуски/);
  assert.throws(() => docs.sign({ type: 'free', input: s.input }), /пропуски/);
  const d = docs.sign({ type: 'free', input: s.input, force: true });
  assert.equal(docs.isManual(d), false);
  delete d.manual;
  assert.equal(docs.isManual(d), false);
  d.body = ['Інше'];
  assert.equal(docs.isManual(d), true);
});

test('полиця: хто видає зразок', () => {
  const judge = { side: 'court', position: 'judge', ministry: null };
  const a = describe({ type: 'free', label: 'НАК' }, judge);
  assert.deepEqual([a.form, a.mine, a.sides.includes('gov'), a.sides.includes('court')], ['Наказ', false, true, false]);
  assert.equal(describe({ type: 'free', label: 'ВИР' }, judge).mine, true);
  assert.equal(describe({ type: 'майбутній' }, judge), null);
  for (const [position, type, input] of samples) {
    const [key, ministry = null] = position.split(':');
    const me = { side: Object.keys(SIDES).find((k) => SIDES[k].positions.includes(key)), position: key, ministry };
    const { label } = setup(position).preview({ type, input });
    const x = describe({ type, label }, me);
    assert.ok(FORMS[label] && x.mine, `${position} ${type} ${label}`);
    assert.ok(docsAs(x.post).preview({ type, input: sample(type, { input }).input }).doc.body.length);
  }
});

test('сервер: вхід, перевірка, межі, скарги, рішення власника', async (t) => {
  let verdict = { verdict: 'publish', reason: '' };
  let seen = null;
  const cloud = await fakeCloud(async (x) => { seen = x; if (!verdict) throw new Error('немає кредитів'); return verdict; });
  t.after(cloud.stop);
  const user = async (id, name = 'user') => {
    let key = '';
    const lib = createLibrary({ url: 'http://library.test', request: (url, init) => cloud.handle(new Request(url, { method: init.method, headers: init.headers, body: init.body })), session: { get: () => key, set: (v) => { key = v; } } });
    if (id) await lib.login(`token-${id}-${name}`);
    return lib;
  };
  const doc = (n) => ({ type: 'free', label: 'НАК', title: `Зразок ${n}`, note: '', payload: { input: { text: `Текст ${n}` }, override: null, layout: null } });
  const guest = await user();
  const [boss, ann] = [await user(1, 'boss'), await user(2, 'ann')];

  await assert.rejects(user(666), /ще раз/);
  await assert.rejects(guest.share(doc(0)), /Увійдіть/);
  await assert.rejects(ann.desk(), /лише власник/);
  const a = await ann.share({ ...doc(1), anonymous: true });
  assert.equal(a.status, 'published');
  assert.equal(seen.payload.input.text, 'Текст 1');
  await assert.rejects(boss.share(doc(1)), /уже є/);
  await guest.take(a.id);
  let [row] = (await guest.list()).items;
  assert.deepEqual([row.title, row.label, row.author, row.taken], ['Зразок 1', 'НАК', '', 1]);
  assert.deepEqual((await guest.item(a.id)).payload, doc(1).payload);

  verdict = { verdict: 'reject', reason: 'Приберіть ім’я.' };
  assert.deepEqual((({ status, reason }) => [status, reason])(await ann.share(doc(2))), ['rejected', 'Приберіть ім’я.']);
  verdict = { verdict: 'hold', reason: 'Сумнів' };
  const held = await ann.share(doc(3));
  await assert.rejects(guest.item(held.id));
  assert.equal((await boss.item(held.id)).title, 'Зразок 3');
  verdict = null;
  const wait = await ann.share(doc(4));
  assert.equal(wait.status, 'queue');
  verdict = { verdict: 'publish', reason: '' };
  for (const n of [5, 11, 12, 13, 14, 15]) await ann.share(doc(n));
  await assert.rejects(ann.share(doc(6)), /За добу/);
  assert.equal((await guest.list()).items.length, 7);

  // Кредити повернулися: черга перевіряється сама
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 3 * 60000);
  await cloud.tidy();
  assert.equal((await guest.list()).items.length, 8);

  assert.deepEqual((await boss.desk()).items.map((x) => [x.title, x.reason]), [['Зразок 3', 'Сумнів']]);
  await boss.decide({ id: held.id, action: 'keep' });
  assert.equal((await guest.list()).items.length, 9);

  for (const id of [3, 4, 4, 5]) await (await user(id)).report(a.id, 'Погано складено');
  assert.equal((await guest.list()).items.some((x) => x.id === a.id), false);
  assert.equal((await boss.desk()).items.find((x) => x.id === a.id).reports.length, 3);
  // Схвалене власником скарги вже не ховають
  for (const id of [3, 4, 5]) await (await user(id)).report(held.id, 'Погано складено');
  assert.ok((await guest.list()).items.some((x) => x.id === held.id));

  await assert.rejects((await user(3)).remove(wait.id), /не ваш/);
  await ann.remove(wait.id);
  assert.equal((await ann.mine()).items.some((x) => x.id === wait.id), false);
  await boss.decide({ id: held.id, action: 'block' });
  assert.equal((await guest.list()).items.length, 0);
  await assert.rejects(ann.share(doc(7)), /закрив/);
  const [{ who, author }] = (await boss.desk()).blocked;
  assert.equal(author, 'ann');
  await boss.decide({ action: 'unblock', who });
  await assert.rejects(ann.share(doc(7)), /За добу/);

  t.mock.method(Date, 'now', () => now + 70 * 24 * 3600e3);
  await cloud.tidy();
  await assert.rejects(ann.mine(), /Увійдіть/);
  assert.equal(ann.signedIn(), false);
});
