// Прохід застосунку як користувач: npm run smoke (node test/smoke.js [тека знімків]). Справжні інтерфейс і ядро — у Chromium
// через test/harness.js (команди Rust на Node). Дані — у тимчасовій теці, знімки — у теці з першого аргументу (необов’язково).
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch } = require('./harness');
const { people, samples } = require('./samples');
const { fakeCloud } = require('./fake-cloud');
const { SIDES } = require('../src/engine/positions');
const factions = require('./faction-samples');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'femida-smoke-'));
const shots = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const VERSION = require('../package.json').version;
const LIBRARY = new URL(require('../package.json').libraryUrl).host;

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
let h;
let page;
const js = (code) => page.evaluate(`(async () => { ${code} })()`);
const until = async (code, what, ms = 5000) => {
  for (let i = 0; i < ms / 50; i += 1) { if (await js(`return Boolean(${code})`)) return; await wait(50); }
  throw new Error(`Не дочекалися: ${what ?? code} [${await js("return document.querySelector('#toasts').textContent + ' / ' + (document.querySelector('.box')?.textContent ?? '')")}]`);
};
// Кнопки вікна мають бути на екрані: ту, що сховалася за край, людина не натисне
const inView = (sel) => js(`const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth`);
const click = async (sel) => {
  await until(`document.querySelector(${JSON.stringify(sel)})`, sel);
  if (/data-(ok|no)\b/.test(sel)) assert.ok(await inView(sel), `${sel}: кнопка за краєм вікна`);
  await js(`document.querySelector(${JSON.stringify(sel)}).click()`);
};
const fill = async (sel, value) => { await until(`document.querySelector(${JSON.stringify(sel)})`, sel); await js(`const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));`); };
const call = async (name, arg) => { const r = await js(`return femida.call(${JSON.stringify(name)}, ${JSON.stringify(arg ?? {})})`); assert.ok(r.ok, `${name}: ${r.error}`); return r.value; };
const shot = async (name) => { if (!shots) return; await wait(350); await page.screenshot({ path: path.join(shots, `${name}.png`) }); };
const field = (k, inner = '[data-v]') => `[data-fields] > [data-k="${k}"] ${inner}`;
const pdfPages = (file) => (fs.readFileSync(file, 'latin1').match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length;
// Шлях, який повернуло ядро (C:\t\...), — справжній файл у тимчасовій теці
const real = (p) => h.real(p);
// Запит ядра в мережу (команда net) → Request для сервера бібліотеки → { status, body }
const toRequest = (req) => {
  let body;
  if (req.form) {
    body = new FormData();
    for (const x of req.form) { if (x.data === undefined) body.append(x.name, x.value); else body.append(x.name, new Blob([Buffer.from(x.data, 'base64')], { type: x.mime }), x.filename); }
  } else body = req.body;
  const headers = { ...req.headers };
  if (req.form) delete headers['content-type'];
  return new Request(req.url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body });
};
const reply = async (res) => ({ status: res.status, body: await res.text() });

async function run() {
  h = await launch({ dir, version: VERSION });
  page = h.main;
  const { sys } = h;
  await until("document.querySelectorAll('.pickfac').length === 8", 'вітання');
  await shot('01-welcome');

  // Перший запуск: фракція, орган — прокурор
  await click('[data-f=dvv]');
  await until("document.querySelectorAll('.pickside').length === 5", 'органи ДВВ');
  await click('[data-s=ogp]');
  await fill('[name=name]', 'Юрій Макет');
  await fill('[name=passport]', '107');
  await fill('[name=position]', 'pros');
  await shot('02-profile');
  await click('.start .pri');
  await until("document.querySelector('.tile')", 'каталог');
  await shot('03-create');
  assert.equal(await js("return document.querySelector('.today')"), null, 'порожній блок «Сьогодні» не показується');

  for (const p of people) await call('savePerson', p);

  // Документ через форму
  await click('[data-type=post]');
  await until("document.querySelector('[data-desk] article.sheet')", 'бланк');
  await fill(field('kind', 'select'), 'open');
  await fill(field('text'), 'за результатами розгляду матеріалів НПУ,\n- Відкрити кримінальне провадження щодо **Петра Умовного** за ч. 1 ст. 5 КК штату NG.\n- Доручити НПУ проведення слідчих дій та надати звіт протягом 24 годин.\n- Контроль за виконанням залишаю за собою.');
  await until("document.querySelector('.note.ok')", 'форма заповнена');
  await shot('04-editor-ogp');
  // Редактор аркуша: справжня миша — герб, напрямна по центру, скасування
  const at = (k) => js(`const r = [...document.querySelectorAll('[data-desk] [data-b]')].find((e) => e.dataset.b === '${k}').getBoundingClientRect(); const s = document.querySelector('[data-desk] article.sheet').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, mid: s.left + s.width / 2, z: s.width / 794 }`);
  const mouse = async (type, x, y, { clickCount = 1 } = {}) => {
    await page.mouse.move(Math.round(x), Math.round(y));
    if (type === 'mouseDown') await page.mouse.down({ button: 'left', clickCount });
    if (type === 'mouseUp') await page.mouse.up({ button: 'left', clickCount });
    await wait(25);
  };
  const dragTo = async (k, x, y, name) => { const a = await at(k); await mouse('mouseDown', a.x, a.y); await mouse('mouseMove', (a.x + x) / 2, (a.y + y) / 2); await mouse('mouseMove', x, y); if (name) await shot(name); await mouse('mouseUp', x, y); await wait(80); return a; };
  const arms = await at('arms');
  await dragTo('arms', arms.x - 120, arms.y + 10);
  assert.ok(Math.abs((await at('arms')).x - arms.x + 120) < 8, 'герб пересунуто');
  await dragTo('arms', arms.mid + 3, arms.y + 14, '18-guides');
  assert.ok(Math.abs((await at('arms')).x - arms.mid) < 0.6, 'герб прилип до центру');
  await js("document.querySelector('[data-do=undo]').click()");
  assert.ok(Math.abs((await at('arms')).x - arms.x + 120) < 8, 'скасовано');
  await js("document.querySelector('[data-do=undo]').click()");
  assert.ok(Math.abs((await at('arms')).x - arms.x) < 0.6);
  assert.equal(await js("return document.querySelectorAll('[data-desk] .over .sel').length"), 1);
  // Зміна тексту на місці подвійним натисканням
  const p1 = await at('p4');
  for (const n of [1, 2]) { await mouse('mouseDown', p1.x, p1.y, { clickCount: n }); await mouse('mouseUp', p1.x, p1.y, { clickCount: n }); }
  await until("document.querySelector('[contenteditable=true]')", 'текст на аркуші');
  await js("document.execCommand('insertText', false, 'Відкрити провадження щодо Петра Зміненого.')");
  await js("document.activeElement.blur()");
  await until("document.querySelector('[data-desk]').textContent.includes('Петра Зміненого')", 'текст змінено');
  // Новий абзац перед ним у формі: змінений текст лишається своєму абзацу
  await js(`const t = document.querySelector(${JSON.stringify(field('text'))}); t.value = t.value.replace('НПУ,\\n', 'НПУ,\\n- Ще один пункт.\\n'); t.dispatchEvent(new Event('input', { bubbles: true }));`);
  await until("document.querySelector('[data-desk]').textContent.includes('Ще один пункт')", 'новий абзац');
  assert.ok(await js("return document.querySelector('[data-desk]').textContent.includes('Петра Зміненого')"));
  await js("document.querySelector('[data-do=text]').click(); document.execCommand('insertText', false, 'Копія'); document.activeElement.blur();");
  await until("document.querySelector('[data-desk] .xtext')?.textContent === 'Копія'", 'власний напис');
  await wait(400);
  await shot('19-arranged');
  for (const w of [1440, 1300, 1200, 1080]) {
    await page.setViewportSize({ width: w, height: 680 });
    await wait(300);
    assert.ok(await js("const b = document.querySelector('.sheetbar'); return b.scrollHeight <= b.clientHeight"), `панель уміщується: ${w}`);
  }
  await shot('24-small');
  await page.setViewportSize({ width: 1440, height: 900 });
  await wait(300);
  // Чернетка зберігається сама й зникає після підписання
  await wait(1200);
  assert.equal((await call('state')).drafts.length, 1);
  await click('[data-sign]');
  await until("document.querySelector('[data-a=png]')", 'документ підписано');
  assert.equal((await call('state')).drafts.length, 0);
  await shot('05-doc-ogp');
  const first = (await call('state')).docs[0];
  const png = await call('savePng', { id: first.id });
  assert.equal(png.count, 1);
  const head = fs.readFileSync(real(png.file));
  assert.deepEqual([head.readUInt32BE(16), head.readUInt32BE(20)], [1588, 2246]);
  assert.equal(pdfPages(real((await call('savePdf', { id: first.id })).file)), 1);
  if (shots) fs.copyFileSync(real(png.file), path.join(shots, 'sheet-post.png'));
  assert.match(await js(`return Paper.plain((await femida.call('view', { id: ${JSON.stringify(first.id)} })).value)`), /Петра Зміненого/);
  // Підписаний документ: печатку пересунуто, зміна збережена
  await click('[data-a=arrange]');
  await js("const d = document.querySelector('[data-desk]'); d.scrollTop = d.scrollHeight;");
  await wait(200);
  const seal = await at('seal');
  await dragTo('seal', seal.x - 150, seal.y - 60);
  await shot('20-signed-arrange');
  assert.ok((await call('view', { id: first.id })).layout.items.seal.dx < -50);
  await click('[data-ready]');
  await until("document.querySelector('.sheetbar.hidden')", 'редагування завершено');

  // Зауваження за законом: обвинувальний акт без затвердження
  await js("UI.go('edit', { type: 'obv', input: { court: 'first', text: '- Визнати **Петра Умовного** винним' } })");
  await until("document.querySelector('.note.warn')", 'зауваження');
  await click('[data-sign]');
  await until("document.querySelector('.box')", 'вікно зауваження');
  await shot('06-law');
  await click('[data-no]');
  await until("!document.querySelector('.box') && !document.querySelector('[data-sign]').disabled", 'вікно закрито');
  await fill('[name=approver]', 'Ірина Затверджувач');
  await click('[data-sign]');
  await until("document.querySelector('[data-a=png]') && document.querySelector('.foot').textContent.includes('затверджено: Ірина Затверджувач')", 'затверджений акт');

  // Анулювання
  await click('[data-a=annul]');
  await fill('.box textarea', 'Помилка в тексті');
  await click('.box [data-ok]');
  await until("document.querySelector('.kv')?.textContent.includes('Акт про анулювання')", 'акт про анулювання');

  // Суд: другий профіль
  await click('[data-swap]');
  await click('[data-f=dvv]');
  await click('[data-s=court]');
  await fill('[name=name]', 'Леся Тестова');
  await fill('[name=position]', 'judge_appeal');
  await click('.start .pri');
  await until("document.body.dataset.side === 'court' && document.querySelector('.tile')", 'суд');
  await shot('07-create-court');
  const pen = await js("const c = document.createElement('canvas'); c.width = 600; c.height = 240; const x = c.getContext('2d'); x.fillStyle = '#f4f2ee'; x.fillRect(0, 0, 600, 240); x.strokeStyle = '#1b2d6a'; x.lineWidth = 7; x.beginPath(); x.moveTo(60, 160); x.bezierCurveTo(150, 20, 190, 260, 280, 110); x.bezierCurveTo(330, 40, 380, 220, 540, 90); x.stroke(); return Paper.sigProcess(c.toDataURL())");
  await call('saveProfileImage', { side: 'court', kind: 'signature', image: pen });
  const mark = await js("const c = document.createElement('canvas'); c.width = 500; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 500, 200); x.strokeStyle = x.fillStyle = '#b3212b'; x.lineWidth = 10; x.strokeRect(20, 20, 460, 160); x.font = '700 58px Arial'; x.textAlign = 'center'; x.fillText('КОПІЯ ВІРНА', 250, 120); return UI.stampImage(c.toDataURL(), true)");
  const stamp = await call('saveStamp', { name: 'Копія вірна', image: mark });
  const kase = await call('saveCase', { kind: 'criminal', court: 'first', title: 'Обвинувачення Петра Умовного за ч. 1 ст. 5 КК', plaintiffName: 'Офіс Генерального прокурора штату NG', defendantName: 'Петро Умовний', defendantPassport: '777' });

  // Багатосторінковий вирок зі штампом
  const long = Array.from({ length: 26 }, (_, i) => `Встановлена обставина ${i + 1}: суд дослідив докази, допитав свідків і дійшов висновку, що подія мала місце за описаних умов.`).join('\n\n');
  const verdict = { case: kase.id, defendant: { name: 'Петро Умовний', passport: '777' }, articles: 'ч. 1 ст. 5 КК', verdict: 'guilty', punishment: 'позбавлення волі строком 4 роки', defense: 'lawyer', defender: 'Ігор Шаблон', descr: long, motive: long, extra: 'Речові докази знищити' };
  await js(`UI.go('edit', { type: 'vyr', input: ${JSON.stringify(verdict)}, options: { stamps: [{ id: ${JSON.stringify(stamp.id)}, page: 99, x: 8, y: 70, w: 24 }] } })`);
  await until("document.querySelector('.note.ok')", 'вирок заповнено');
  const pages = await js("return document.querySelectorAll('[data-desk] article.sheet').length");
  assert.ok(pages > 1);
  // Перетягування штампа на перший аркуш
  await js(`const d = document.querySelector('[data-desk]'); d.scrollTop = d.scrollHeight; const s = d.querySelector('.xstamp'); const r = s.getBoundingClientRect(); const ev = (t, x, y, el) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }));
    ev('pointerdown', r.left + 5, r.top + 5, s); d.scrollTop = 0; const p = d.querySelector('article.sheet').getBoundingClientRect(); ev('pointermove', p.left + p.width * 0.6, p.top + p.height * 0.05, window); ev('pointerup', 0, 0, window);`);
  await wait(500);
  assert.equal(await js("return document.querySelector('[data-desk] article.sheet').querySelectorAll('.xstamp').length"), 1);
  await js("document.querySelectorAll('details.more')[0].open = true; document.querySelector('[data-form]').scrollTop = 1e6;");
  await shot('08-editor-court');
  // Підпис — на попередній аркуш
  await js("document.querySelector('.work').classList.add('wide')");
  await wait(150);
  await js("const d = document.querySelector('[data-desk]'); d.scrollTop = [...d.querySelectorAll('article.sheet')].at(-1).offsetTop * 1; [...d.querySelectorAll('article.sheet')].at(-1).scrollIntoView();");
  await js("const d = document.querySelector('[data-desk]'); d.scrollTop -= 260;");
  await wait(100);
  const hand = await js("const d = document.querySelector('[data-desk]'); const b = (e) => e.getBoundingClientRect(); const h = b(d.querySelector('[data-b=hand]')); const pre = b([...d.querySelectorAll('article.sheet')].at(-2)); return { y: pre.bottom - 120, x: pre.left + 200, inside: h.top < innerHeight }");
  if (hand.inside) {
    await dragTo('hand', hand.x, hand.y);
    assert.equal(await js("const d = document.querySelector('[data-desk]'); return [...d.querySelectorAll('article.sheet')].indexOf(d.querySelector('[data-b=hand]').closest('article'))"), pages - 2);
    await shot('21-other-sheet');
    await js("document.querySelector('[data-do=undo]').click()");
  } else throw new Error('підпис поза вікном');
  await js("document.querySelector('.work').classList.remove('wide')");
  await wait(200);
  await click('[data-sign]');
  await until("document.querySelector('[data-a=png]')", 'вирок підписано');
  const v = (await call('state')).docs[0];
  const many = await call('savePng', { id: v.id });
  assert.equal(many.count, pages);
  assert.equal(pdfPages(real((await call('savePdf', { id: v.id })).file)), pages);
  const pngDir = path.dirname(real(many.file));
  const sheets = fs.readdirSync(pngDir).filter((x) => x.startsWith('ВИР') && x.endsWith('.png'));
  assert.equal(sheets.length, pages);
  for (const f of sheets) {
    const b = fs.readFileSync(path.join(pngDir, f));
    assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1588, 2246], f);
    if (shots) fs.copyFileSync(path.join(pngDir, f), path.join(shots, `sheet-${f}`));
  }
  await shot('09-doc-court');
  await call('copyText', { text: 'Текст' });
  assert.equal(sys.clipboard.text, 'Текст');
  await call('copyPage', { id: v.id, page: 0 });
  assert.ok(sys.clipboard.png?.subarray(1, 4).toString() === 'PNG', 'аркуш у буфері обміну');

  // Журнал: пошук по тексту документа
  await js("await UI.go('journal')");
  await fill('.tools input[type=search]', 'допитав свідків');
  await until(`document.querySelector('.list [data-id="${v.id}"]')`, 'пошук по тексту');
  await fill('.tools input[type=search]', 'такого тексту немає');
  await until("document.querySelector('.list .empty')", 'нічого не знайдено');

  // Повідомити про проблему: вікно показує, що буде надіслано; сервер бібліотеки недоступний — форма на GitHub з текстом
  let report = '';
  sys.onOpen = (url) => { report = url; };
  assert.equal((await js("return femida.call('renumber', { id: " + JSON.stringify(v.id) + ", regNo: '' })")).error, 'Впишіть номер.');
  // Помилка фонової дії (автозбереження чернетки) людині не показується й «останньою» не стає
  assert.equal((await js("return femida.call('saveDraft', { type: 'немає' })")).ok, false);
  await js("await UI.go('settings')");
  // Ключа пакета правил у збірці ще немає: діють вбудовані, кнопки повернення немає
  assert.equal(await js("return document.querySelector('[data-rules]').textContent.trim()"), 'Правила: вбудовані');
  assert.equal(await js("return document.querySelector('[data-a=builtin]')"), null);
  await click('[data-a=report]');
  await until("document.querySelector('.box [data-sends]')", 'вікно звіту');
  const sends = await js("return document.querySelector('.box [data-sends]').textContent");
  assert.ok(sends.includes(`Феміда NG ${VERSION}`) && sends.includes('Впишіть номер.'), sends);
  await click('.box [data-ok]');
  await until("document.querySelector('#toasts').textContent.includes('від 5 знаків')", 'порожній звіт не надсилається');
  await fill('.box [name=text]', 'Не змінюється номер документа.\nНатискаю «Зберегти» — пише помилку.');
  await fill('.box [name=contact]', 'Telegram @yurii');
  await shot('10-settings-report');
  await click('.box [data-ok]');
  await until("document.querySelector('#toasts').textContent.includes('відкрилася форма на GitHub')", 'форма звіту');
  assert.equal(await js("return document.querySelector('.box')"), null, 'вікно звіту закрито');
  const issue = new URL(report);
  assert.equal(`${issue.origin}${issue.pathname}`, 'https://github.com/XomyakDru/ng-femida/issues/new');
  assert.deepEqual([issue.searchParams.get('template'), issue.searchParams.get('version'), issue.searchParams.get('error'), issue.searchParams.get('steps')], ['bug.yml', VERSION, 'Впишіть номер.', 'Не змінюється номер документа.\nНатискаю «Зберегти» — пише помилку.']);
  assert.ok(issue.searchParams.get('os'));
  sys.onOpen = null;

  // Другий персонаж в органі: додається вікном, стає поточним, перший чекає у списку й повертається
  await js("await UI.go('settings')");
  const castFirst = await js('return UI.state.settings.profiles[UI.state.settings.side].name');
  await click('[data-a=cast]');
  await fill('.box [name=name]', 'Марія Друга');
  await shot('10-cast-new');
  await click('.box [data-ok]');
  await until("!document.querySelector('.box') && document.querySelector('.who b').textContent === 'Марія Друга'", 'новий персонаж у меню');
  await until(`document.querySelector('[data-cast]').textContent.includes(${JSON.stringify(castFirst)})`, 'перший персонаж у списку');
  await shot('10-cast');
  await click('[data-cast-go]');
  await until(`document.querySelector('.who b').textContent === ${JSON.stringify(castFirst)}`, 'повернулися до першого');
  assert.ok(await js("return document.querySelector('[data-cast]').textContent.includes('Марія Друга')"));

  // Файл переносу з паролем: зберігається, у файлі нічого не видно, відкривається лише з правильним паролем
  const moved = 'C:\\t\\перенос.femida';
  sys.dialogs.push(moved);
  await click('[data-a=transfer]');
  await fill('.box [name=password]', 'пароль-123');
  await fill('.box [name=again]', 'пароль-12');
  await click('.box [data-ok]');
  await until("document.querySelector('#toasts').textContent.includes('Паролі не збігаються')", 'різні паролі');
  await fill('.box [name=again]', 'пароль-123');
  await shot('10-transfer');
  await click('.box [data-ok]');
  await until("!document.querySelector('.box') && document.querySelector('#toasts').textContent.includes('Файл переносу збережено')", 'файл переносу');
  const movedText = fs.readFileSync(path.join(dir, 'перенос.femida'), 'utf8');
  assert.ok(movedText.includes('femida-transfer') && !movedText.includes(castFirst), 'файл зашифровано');
  const docsBefore = await js('return UI.state.docs.length');
  sys.dialogs.push(moved);
  await click('[data-a=restore]');
  await click('.box [data-ok]');
  await until("document.querySelector('.box [name=password]')", 'питає пароль');
  await fill('.box [name=password]', 'не той');
  await click('.box [data-ok]');
  await until("document.querySelector('#toasts').textContent.includes('Неправильний пароль')", 'неправильний пароль');
  await fill('.box [name=password]', 'пароль-123');
  await click('.box [data-ok]');
  await until("document.querySelector('#toasts').textContent.includes('Дані відновлено')", 'дані з файлу переносу');
  assert.equal(await js('return UI.state.docs.length'), docsBefore);

  // «Сьогодні»: засідання за 5 годин відкривається з першої сторінки
  const soon = await call('saveCase', { kind: 'civil', court: 'appeal', title: 'Позов про поновлення на посаді', plaintiffName: 'Ганна Позивач', status: 'hearing', hearingAt: Date.now() + 5 * 3600e3, hearingPlace: 'Капітолій' });
  await js("await UI.go('create')");
  await until("document.querySelector('.today [data-today]')?.textContent.includes('Позов про поновлення')", 'блок «Сьогодні»');
  await shot('25-today');
  await click('.today [data-today]');
  await until("document.querySelector('.box')", 'картка справи');
  await click('.box [data-no]');
  await until("!document.querySelector('.box')", 'картку закрито');
  // Перевірка нумерації: пропущений номер видно в налаштуваннях
  const gap = await call('sign', { type: 'vyr', input: { ...verdict, case: soon.id }, options: { regNo: 'ВИР-003' }, force: true });
  await js("await UI.go('settings')");
  await until("document.querySelector('[data-numwarn]')?.textContent.includes('ВИР: пропущено номер 2')", 'попередження про нумерацію');
  await js("document.querySelector('[data-numwarn]').scrollIntoView({ block: 'center' })");
  await shot('26-numbering');
  await call('removeDoc', { id: gap.id });
  await call('removeRow', { list: 'cases', id: soon.id });
  await js("await UI.go('settings')");
  assert.equal(await js("return document.querySelector('[data-numwarn]')"), null, 'без пропусків попередження немає');

  // Таблиці для Excel: журнал і справи — у папку з документами
  const csvDir = real(h.win('docs', 'Феміда NG'));
  const csv = async (start) => {
    for (let i = 0; i < 100; i += 1) {
      const f = fs.existsSync(csvDir) && fs.readdirSync(csvDir).find((x) => x.startsWith(start) && x.endsWith('.csv'));
      if (f) return fs.readFileSync(path.join(csvDir, f), 'utf8');
      await wait(50);
    }
    throw new Error(`Не дочекалися таблиці: ${start}`);
  };
  await js("await UI.go('journal')");
  await click('[data-csv]');
  assert.match(await csv('Журнал'), /^\uFEFFНомер;Дата;.*\r\nВИР-001;/s);
  await until("document.querySelector('#toasts').textContent.includes('Вивантажено рядків: 1')", 'журнал вивантажено');
  await js("await UI.go('cases')");
  await click('[data-csv]');
  assert.match(await csv('Судові справи'), /Обвинувачення Петра Умовного за ч\. 1 ст\. 5 КК;/);
  // Кадри: дві догани судді, історія й аудит
  for (const violation of ['Запізнення на засідання', 'Неявка без поважної причини']) {
    await call('sign', { type: 'hr_reprimand', input: { person: { name: 'Орест Взірець', passport: '101' }, from: 'judge', kind: 'written', had: 0, violation }, force: true });
  }
  await js("await UI.go('staff')");
  await until("document.querySelector('[data-key]')?.textContent.includes('догани: 2')", 'кадри');
  assert.match(await js("return document.querySelector('[data-audit]').textContent"), /оголошена, коли ще не знята догана/);
  await shot('32-staff');
  await click('[data-key]');
  await until("document.querySelectorAll('button.entry[data-doc]').length === 2", 'історія людини');
  await shot('33-staff-person');
  await click('button.entry[data-doc]');
  await until("document.querySelector('.doc .top h2')", 'догана з історії');
  await js("await UI.go('staff')");
  await click('[data-csv]');
  assert.match(await csv('Кадри'), /\r\nОрест Взірець;101;Суддя першої інстанції;;[^;]+, [^;]+;2;/);
  // Кадри: документ іншої посадової особи через картку людини, потім таблицею
  await click('[data-people] [data-key]');
  await click('[data-out]');
  await until("document.querySelector('.box [name=kind]')", 'вікно чужого документа');
  assert.equal(await js("return document.querySelector('.box [name=name]').value"), 'Орест Взірець');
  await fill('.box [name=kind]', 'lift');
  await fill('.box [name=regNo]', 'РОЗ-777');
  await fill('.box [name=signer]', 'Голова Апеляційного суду');
  assert.ok(await js("return !document.querySelector('.box [data-show=ref]').classList.contains('hidden') && document.querySelector('.box [data-show=level]').classList.contains('hidden')"));
  await shot('34-staff-outside');
  await click('.box [data-ok]');
  await until("document.querySelector('button.entry[data-ext]')?.textContent.includes('інша посадова особа')", 'чужий документ в історії');
  await shot('35-staff-person-outside');
  // Дія з картки: звільнення з підставленою людиною, груповий рядок
  await click('[data-act=hr_dismiss]');
  await until(`document.querySelector(${JSON.stringify(field('person', '[data-n]'))})?.value === 'Орест Взірець'`, 'людина підставлена');
  assert.equal(await js(`return document.querySelector(${JSON.stringify(field('person', '[data-p]'))}).value`), '101');
  await click('[data-fields] > [data-k="more"] > button');
  await fill(field('more', '.lrow [data-n]'), 'Mimi Diamond');
  await shot('35b-group-dismiss');
  await js("await UI.leaveEditor(); await UI.go('staff')");
  const table = h.win('кадри.csv');
  fs.mkdirSync(path.dirname(real(table)), { recursive: true });
  fs.writeFileSync(real(table), '\uFEFFДата;Номер;Подія;Ім’я;Паспорт;Посада\r\n01.12.2026;НАК-1;Прийняття;Mimi Diamond;;Стажер\r\n02.12.2026;НАК-2;Прийняття;Mimi Diamond/Anton;55;Стажер\r\n03.12.2026;;обід;Хтось;;\r\n');
  sys.dialogs.push(table);
  await js("await UI.go('staff')");
  await click('[data-out-import]');
  await until("document.querySelector('.box')?.textContent.includes('Додано записів: 2')", 'таблицю прочитано');
  assert.match(await js("return document.querySelector('.box').textContent"), /рядок 4невідома подія «обід»/);
  await shot('36-staff-import');
  await click('.box [data-ok]');
  await until("document.querySelector('[data-audit]')?.textContent.includes('Схоже на «Mimi Diamond/Anton»')", 'схожі імена в аудиті');
  await shot('37-staff-audit');

  // Каталог: пошук виду документа й часті
  await js("await UI.go('create')");
  await fill('[data-find]', 'вирок');
  await until("document.querySelectorAll('[data-tiles] [data-type]').length === 1", 'знайдено вирок');
  await shot('38-catalogue-search');
  await fill('[data-find]', '');
  await until("document.querySelector('[data-tiles] .group h2')", 'каталог');

  // Бібліотека: поділитися вироком, знайти його, додати в обране, створити за ним новий
  let answer = { verdict: 'reject', reason: 'У тексті лишилося ім’я. Замініть його на «……».' };
  const cloud = await fakeCloud(async () => answer);
  // Сервер бібліотеки — справжній код у пам’яті; Discord видає ключ доступу людини з id 1
  let libraryUp = true;
  sys.net = async (req) => {
    const { host } = new URL(req.url);
    if (host === LIBRARY) {
      if (!libraryUp) throw new Error('ERR_INTERNET_DISCONNECTED: немає мережі');
      return reply(await cloud.handle(toRequest(req)));
    }
    return { status: 200, body: JSON.stringify({ access_token: 'token-1-yurii' }) };
  };
  // Звіт про проблему з сервером: розробникові в Telegram, лише те, що показано у вікні
  await js("await UI.go('settings')");
  await click('[data-a=report]');
  await fill('.box [name=text]', 'Звіт через сервер бібліотеки');
  // Помилка, що сталася вже після відкриття вікна, у звіт не потрапляє: надсилається показане
  const later = await js("return femida.call('renumber', { id: 'немає', regNo: 'А-1' })");
  assert.ok(later.ok === false && later.error !== 'Впишіть номер.', later.error);
  await click('.box [data-ok]');
  await until("document.querySelector('#toasts').textContent.includes('Дякуємо! Повідомлення надіслано.')", 'звіт надіслано');
  assert.equal(cloud.telegram.sent.length, 1);
  assert.match(cloud.telegram.sent[0].text, /^Феміда NG \d[\w.-]* · .+\nПомилка: Впишіть номер\.\n─+\nТекст:\n│ Звіт через сервер бібліотеки\n─+\nЗв’язок: не вказано$/);
  assert.equal(cloud.telegram.sent[0].parse_mode, undefined);
  // Браузер людини: Discord одразу повертає на адресу застосунку з кодом
  const authorized = [];
  sys.onOpen = (url) => { const q = new URL(url).searchParams; authorized.push(q.get('scope')); fetch(`${q.get('redirect_uri')}?code=1&state=${q.get('state')}`).catch(() => {}); };
  await js("await UI.go('library')");
  await until("document.querySelector('.empty')", 'порожня бібліотека');
  await shot('12-library-empty');
  await js(`await UI.go('doc', { id: ${JSON.stringify(v.id)} })`);
  await click('[data-a=share]');
  await until("document.querySelector('[name=title]') && document.querySelector('[data-desk] article.sheet')", 'зразок на бланку');
  assert.doesNotMatch(await js("return [...document.querySelectorAll('.work textarea, .work input')].map((x) => x.value).join(' ') + document.querySelector('[data-desk]').textContent"), /Умовн|Леся/);
  await fill('[name=title]', 'Вирок зі штрафом');
  await fill('[name=note]', 'Коли обвинувачений визнав вину');
  await shot('12-library-share');
  await click('[data-send]');
  await click('.box [data-ok]');
  await until("document.querySelector('.note.warn')?.textContent.includes('лишилося ім’я')", 'пояснення відмови');
  answer = { verdict: 'publish', reason: '' };
  await until("!document.querySelector('[data-send]').disabled", 'кнопка знову доступна');
  await click('[data-send]');
  await until("document.querySelector('.list .chip.ok')", 'мій зразок у бібліотеці');
  await shot('12-library-mine');
  await click('[data-tab=desk]');
  await click('[data-tab=all]');
  await until("document.querySelector('.tiles [data-id]')", 'зразок у списку');
  await shot('12-library');
  // Зразки приходять сторінками: після зміни фільтра чекаємо на відповідь сервера
  const shownCards = async () => { await wait(20); await until("!document.querySelector('.tiles.busy')", 'сторінка зразків'); return js("return document.querySelectorAll('.tiles [data-id]').length"); };
  assert.ok((await js("return [...document.querySelectorAll('[data-f=form] option')].map((o) => o.textContent)")).includes('Вирок'));
  await fill('[data-f=who]', 'gov');
  assert.equal(await shownCards(), 0);
  await click('[data-reset]');
  await fill('.filters input', 'штраф');
  assert.equal(await shownCards(), 1);
  // Зразки інших посад: видно з фільтром «Усі органи», створити за ними не можна
  const other = [['ukz_appoint', 'УКЗ', 'Указ про призначення міністра'], ['free', 'НАК', 'Наказ про чергування'], ['post', 'ПОСТ', 'Постанова про відкриття провадження']];
  for (const [i, [type, label, title]] of other.entries()) await cloud.env.DB.prepare("INSERT INTO items (id, type, label, title, note, payload, hash, who, author, shown, status, at) VALUES (?, ?, ?, ?, 'Короткий приклад', '{\"input\":{}}', '', 'x', 'Олег', 1, 'published', ?)").bind(`00000000-0000-0000-0000-00000000000${i}`, type, label, title, Date.now()).run();
  await js("await UI.go('library')");
  await until("document.querySelector('[data-reset]')", 'фільтри');
  await click('[data-reset]');
  assert.equal(await shownCards(), 4);
  await shot('12-library-all');
  await fill('[data-f=form]', 'НАК');
  assert.equal(await shownCards(), 1);
  await click('.tiles [data-id]');
  await until("document.querySelector('.doc [data-desk] article.sheet')", 'зразок іншої посади');
  assert.equal(await js("return Boolean(document.querySelector('[data-a=use]'))"), false);
  // «Корисно»: увійшли раніше, голос рахується й знімається
  await click('[data-a=useful]');
  await until("document.querySelector('[data-a=useful].on')?.textContent.includes('Корисно · 1')", 'корисно');
  await shot('12-library-other');
  await click('[data-a=useful]');
  await until("!document.querySelector('[data-a=useful].on') && document.querySelector('[data-a=useful]').textContent.trim() === 'Корисно'", 'голос знято');
  await click('[data-a=useful]');
  await until("document.querySelector('[data-a=useful].on')", 'корисно знову');
  await js("await UI.go('library')");
  await until("document.querySelector('[data-reset]')", 'фільтри');
  await click('[data-reset]');
  await fill('[data-f=who]', 'mine');
  await click('.tiles [data-id]');
  await until("document.querySelector('.doc [data-desk] article.sheet')", 'перегляд зразка');
  await shot('12-library-sample');
  // Багато зразків: перша сторінка й «Показати ще»
  for (let i = 0; i < 70; i += 1) await cloud.env.DB.prepare("INSERT INTO items (id, type, label, title, note, payload, hash, who, author, shown, status, at) VALUES (?, 'free', 'НАК', ?, '', '{\"input\":{}}', '', 'y', 'Ніна', 1, 'published', ?)").bind(`10000000-0000-0000-0000-${String(i).padStart(12, '0')}`, `Наказ ${i}`, Date.now() - 1e6 - i).run();
  await js("await UI.go('library')");
  await until("document.querySelector('[data-reset]')", 'фільтри');
  await click('[data-reset]');
  assert.equal(await shownCards(), 60);
  await until("!document.querySelector('.loadmore').classList.contains('hidden')", 'кнопка «Показати ще»');
  await fill('[data-f=sort]', 'useful');
  assert.equal(await shownCards(), 60);
  assert.equal(await js("return document.querySelector('.tiles [data-id] b').textContent"), 'Наказ про чергування');
  await click('[data-more]');
  for (let i = 0; i < 100 && (await shownCards()) < 74; i += 1) await wait(50);
  assert.equal(await shownCards(), 74);
  assert.ok(await js("return document.querySelector('.loadmore').classList.contains('hidden')"));
  await shot('12-library-more');
  await js(`await UI.go('sample', { id: ${JSON.stringify((await js("return document.querySelector('.tiles [data-id]').dataset.id")))} })`);
  await until("document.querySelector('[data-a=fav]')", 'зразок');
  await js("await UI.go('library')");
  await until("document.querySelector('[data-reset]')", 'фільтри');
  await fill('[data-f=who]', 'mine');
  await shownCards();
  await click('.tiles [data-id]');
  await until("document.querySelector('.doc [data-desk] article.sheet')", 'перегляд зразка');
  await click('[data-a=fav]');
  await until("document.querySelector('[data-a=fav]')?.textContent.includes('Прибрати')", 'в обраному');
  // Без зв’язку обране працює
  assert.deepEqual(authorized, ['identify'], 'вхід у бібліотеку через Discord — один раз, лише identify');
  libraryUp = false;
  await js("await UI.go('library')");
  await until("document.querySelector('[data-again]')", 'немає зв’язку');
  await shot('12-library-offline');
  await click('[data-tab=fav]');
  await click('.tiles [data-id]');
  await click('[data-a=use]');
  await until("document.querySelector('[data-sign]') && document.querySelector('[data-desk] article.sheet')", 'редактор за зразком');
  await shot('12-library-use');
  await js("await UI.go('create')");
  for (const d of (await call('state')).drafts) await call('removeRow', { list: 'drafts', id: d.id });
  sys.net = null;
  cloud.stop();
  sys.onOpen = null;

  // Публікація: два сервери Discord одним натисканням, форум — у браузері
  const got = [];
  sys.net = async (req) => {
    const form = await toRequest(req).formData();
    got.push({ url: req.url, ...JSON.parse(form.get('payload_json')), files: await Promise.all(v.pages.map(async (_, i) => Buffer.from(await form.get(`files[${i}]`).arrayBuffer()))) });
    return { status: 200, body: '{"id":"1","channel_id":"2"}' };
  };
  v.pages = Array(pages).fill(0);
  let opened = '';
  sys.onOpen = (url) => { opened = url; };
  await js("await UI.go('publish')");
  await shot('13-publish-empty');
  const hook = (n) => `https://discord.com/api/webhooks/${String(n).repeat(19)}/${'a'.repeat(68)}`;
  // Нових вебхуків застосунок не пропонує, а налаштовані в попередніх версіях працюють далі
  await click('[data-new]');
  assert.deepEqual(await js("return [...document.querySelectorAll('.box [name=kind] option')].map((o) => o.value)"), ['discord', 'forum']);
  await shot('13-target-own');
  await click('.box [data-no]');
  for (const [name, url] of [['Сервер ДВВ · вироки', hook(1)], ['Сервер State · рішення', hook(2)]]) await call('saveTarget', { kind: 'webhook', name, url, text: '**{вид} № {номер}**\n{назва}', types: [], on: true });
  await call('saveTarget', { kind: 'forum', name: 'Форум NG · Судова влада', url: 'https://forum.ng-gta5.com/forums/412', text: '{текст}', types: [], on: true });
  await js("await UI.go('publish')");
  await shot('15-publish');
  await js(`await UI.go('doc', { id: ${JSON.stringify(v.id)} })`);
  await click('[data-a=publish]');
  await until("document.querySelectorAll('.dest').length === 3", 'вікно публікації');
  await shot('16-send');
  await click('.box [data-ok]');
  await until("document.querySelectorAll('.dest .chip.ok').length === 2", 'надіслано на два сервери');
  assert.deepEqual(got.map((x) => new URL(x.url).pathname.split('/')[3][0]), ['1', '2']);
  assert.deepEqual([got[0].content, got[0].username], ['**ВИРОК № ВИР-001**\nВирок у справі щодо Петро Умовний', 'Леся Тестова']);
  assert.ok(got.every((x) => x.files.length === pages && x.files.every((b) => b.readUInt32BE(16) === 1588)));
  await click('.dest [data-open]');
  await until("document.querySelector('#toasts').textContent.includes('Текст скопійовано')", 'форум відкрито');
  assert.equal(opened, 'https://forum.ng-gta5.com/forums/412');
  assert.match(sys.clipboard.text, /^ВИРОК ІМЕНЕМ ШТАТУ NG № ВИР-001/);
  assert.equal((await call('prepareDrag', { id: v.id })).count, pages);
  // Перетягування аркушів: файли підготовлено для системи (prepare_drag)
  const dragged = [...sys.drags.values()];
  assert.equal(dragged.length, 1);
  assert.equal(dragged[0].length, pages);
  assert.ok(dragged[0].every((f) => fs.existsSync(real(f)) && f.endsWith('.png')), 'аркуші для перетягування є на диску');
  await shot('17-sent');
  await js("document.querySelector('.box [data-no]').click()");
  // З власного акаунта: канал відкрито, усі аркуші в буфері обміну файлами
  const own = await call('saveTarget', { kind: 'discord', name: 'ДВВ · вироки', url: `https://discord.com/channels/${'3'.repeat(19)}/${'4'.repeat(19)}`, text: '**{вид} № {номер}**', types: [], on: true });
  await js('await UI.refresh()');
  await click('[data-a=publish]');
  await click(`.dest[data-t="${own.id}"] [data-open]`);
  await until("document.querySelector('#toasts').textContent.includes('Аркуші скопійовано')", 'канал відкрито', 25000);
  assert.match(opened, /channels\/3{19}\/4{19}$/);
  // У буфері обміну — файли аркушів (clip_files)
  assert.equal(sys.clipboard.files.length, pages);
  assert.ok(sys.clipboard.files.every((f) => fs.existsSync(real(f)) && f.endsWith('.png')), 'аркуші в буфері є на диску');
  await shot('17-own');
  await click(`.dest[data-t="${own.id}"] [data-copy]`);
  await until("document.querySelector('#toasts').textContent.includes('Текст скопійовано')", 'текст');
  // Інший канал просто з вікна публікації: уписане для решти місць лишається, надіслане не позначається знову
  const when = await js("const t = document.querySelector('[data-at]'); t.value = UI.localTime(Date.now() + 7200000); document.querySelector('.dest [data-text]').value = 'Свій текст'; return t.value;");
  await click(`.dest[data-t="${own.id}"] [data-edit]`);
  await until("document.querySelectorAll('.veil').length === 2", 'зміна місця');
  await js(`const b = [...document.querySelectorAll('.box')].at(-1); b.querySelector('[name=name]').value = 'ДВВ · архів'; b.querySelector('[name=url]').value = 'https://discord.com/channels/${'3'.repeat(19)}/${'5'.repeat(19)}'; b.querySelector('[data-ok]').click();`);
  await until("document.querySelectorAll('.veil').length === 1 && document.querySelector('.box').textContent.includes('ДВВ · архів')", 'вікно з новим каналом');
  assert.deepEqual(await js("return [document.querySelector('[data-at]').value, document.querySelector('.dest [data-text]').value, document.querySelectorAll('.dest .check input:checked').length, document.querySelectorAll('.dest .chip.ok').length]"), [when, 'Свій текст', 0, 2]);
  await shot('17-changed');
  await click(`.dest[data-t="${own.id}"] [data-open]`);
  for (let i = 0; i < 200 && !/5{19}$/.test(opened); i += 1) await wait(50);
  assert.match(opened, /channels\/3{19}\/5{19}$/);
  await js("document.querySelector('.box [data-no]').click()");
  await call('removeRow', { list: 'targets', id: own.id });
  await js('await UI.refresh()');
  // Заплановане: надходить саме, нагадування — для форуму
  const jobs = async () => (await call('state')).jobs;
  const [auto] = (await call('state')).targets;
  await click('[data-a=publish]');
  await js(`document.querySelector('.dest .check input').checked = true; const t = document.querySelector('[data-at]'); t.value = UI.localTime(Date.now() + 7200000); t.dispatchEvent(new Event('input')); document.querySelector('[data-remind]').click();`);
  await until("document.querySelector('#toasts').textContent.includes('Нагадаю')", 'нагадування');
  assert.match(await js("return document.querySelector('.box [data-ok]').textContent"), /Запланувати/);
  await shot('22-schedule');
  await click('.box [data-ok]');
  await until("document.querySelectorAll('.veil').length === 2", 'повтор у те саме місце');
  await js("[...document.querySelectorAll('[data-ok]')].at(-1).click()");
  await until("document.querySelector('#toasts').textContent.includes('Заплановано')", 'заплановано');
  await js("document.querySelector('.box [data-no]').click()");
  assert.equal((await jobs()).length, 2);
  await js("await UI.go('publish')");
  await shot('23-jobs');
  const plan = (await jobs()).find((j) => j.to === auto.id);
  await call('sendJob', { id: plan.id });
  for (let i = 0; i < 100 && (await jobs()).length > 1; i += 1) await wait(50);
  assert.deepEqual([got.length, (await jobs()).length], [3, 1]);
  await call('removeJob', { id: (await jobs())[0].id });
  await js(`await UI.go('doc', { id: ${JSON.stringify(v.id)} })`);
  // Номер підписаного документа
  await click('[data-a=no]');
  await fill('.box [name=regNo]', '00-14');
  await click('.box [data-ok]');
  await until("document.querySelector('.doc .top h2')?.textContent === '00-14'", 'номер змінено');

  for (const p of ['journal', 'cases', 'people', 'sign', 'settings']) { await js(`await UI.go('${p}')`); await shot(`10-${p}`); }
  await js('UI.caseModal(UI.state.cases[0])');
  await shot('11-case');
  await js("document.querySelector('.box [data-no]').click()");
  await js("await UI.go('edit', { type: 'ukh', input: { kind: 'composition' } })");
  await wait(400);
  await shot('12-ukh');
  // Ручна правка: текст бланка береться з поля
  await js(`await UI.go('edit', { type: 'sud', input: { kind: 'civil', case: ${JSON.stringify(kase.id)}, decision: 'yes', descr: 'а', motive: 'б' } })`);
  await until("document.querySelector('.note.ok')", 'рішення заповнено');
  await js("document.querySelectorAll('details.more')[1].open = true");
  await click('[data-on]');
  await fill('[data-over] [name=body]', 'Зовсім інший текст.');
  await until("document.querySelector('[data-desk]').textContent.includes('Зовсім інший текст.')", 'ручна правка');
  await js("await UI.go('create')");
  assert.ok((await call('state')).drafts.some((d) => d.options.override?.body === 'Зовсім інший текст.'), 'чернетка з ручною правкою');

  // Уряд: вибір органу, «Назад», заступник міністра з міністерством, указ і кадровий акт
  await click('[data-swap]');
  await shot('25-sides');
  await click('[data-back]');
  await until("document.body.dataset.side === 'court' && document.querySelector('.tile')", 'повернулися до суду');
  await click('[data-swap]');
  await click('[data-f=dvv]');
  await click('[data-s=gov]');
  await fill('[name=name]', 'Ніна Бланк');
  await fill('[name=position]', 'dep_min');
  await until("!document.querySelector('[data-m]').classList.contains('hidden')", 'міністерство');
  await fill('[name=ministry]', 'mf');
  await shot('26-profile-gov');
  await fill('[name=position]', 'pm');
  assert.ok(await js("return document.querySelector('[data-m]').classList.contains('hidden')"));
  await click('.start .pri');
  await until("document.body.dataset.side === 'gov' && document.querySelector('[data-type=ukz]')", 'каталог уряду');
  assert.equal(await js("return Boolean(document.querySelector('[data-go=cases]'))"), false);
  await shot('27-create-gov');
  const guard = (await call('state')).people.find((p) => p.name === people[2].name);
  await js(`UI.go('edit', { type: 'ukz_appoint', input: { action: 'appoint', person: ${JSON.stringify(guard.id)}, position: 'udo_head', basis: 'за результатами відбору' } })`);
  await until("document.querySelector('.note.ok')", 'указ заповнено');
  await shot('28-ukz');
  await click('[data-sign]');
  await until("document.querySelector('.doc .top h2')?.textContent === 'УКЗ-001'", 'указ підписано');
  await shot('29-ukz-doc');
  await js("UI.go('edit', { type: 'hr_suspend' })");
  await fill(field('person', 'input'), people[2].name);
  await until(`document.querySelector(${JSON.stringify(field('from', 'select'))}).value === '${people[2].position}'`, 'посада зі списку людей');
  await shot('30-hr');
  for (const [side, name, position] of [['ka', 'Олег Довірник', 'ka_head'], ['udo', 'Тарас Вартовий', 'udo_head']]) {
    await call('saveProfile', { side, name, passport: '5', position });
    await js("await UI.refresh(); await UI.go('create')");
    await shot(`31-create-${side}`);
  }

  await factionPass(sys);

  // Кожен вид документа відкривається у формі без помилок
  const positions = [...new Set(samples.map((s) => s[0]))];
  for (const position of positions) {
    const [key, ministry] = position.split(':');
    const side = Object.keys(SIDES).find((k) => SIDES[k].positions.includes(key));
    await call('saveProfile', { side, name: 'Тест Підписант', passport: '1', position: key, ministry });
    await js('await UI.refresh()');
    for (const t of (await call('state')).catalogue) {
      await js(`await UI.go('edit', { type: '${t.key}' })`);
      await until("document.querySelector('[data-desk] article.sheet')", `${position} ${t.key}`);
    }
  }
  // …і кожен вид документа фракцій: у першому відділі, де він є в прикладах
  for (const [side, position, type] of new Map(factions.samples.map((s) => [s[2], s])).values()) {
    await call('saveProfile', { side, name: 'Тест Підписант', passport: '1', position });
    await js('await UI.refresh()');
    await js(`await UI.go('edit', { type: '${type}' })`);
    await until("document.querySelector('[data-desk] article.sheet.fac')", `${side} ${type}`);
  }
  assert.deepEqual(sys.problems, []);
  console.log('Прохід успішний');
}

/** Фракція: головна → НПУ → ВКР, справа з документами, канали, дубль у Discord через буфер обміну, дошка мишею, інший відділ. */
async function factionPass(sys) {
  const of = (type, side) => structuredClone(factions.samples.find((x) => x[2] === type && x[0] === side)[3]);
  await click('[data-swap]');
  await until("document.querySelectorAll('.mychip').length >= 3", 'мої відділи на головній');
  await click('[data-f=npu]');
  await until("document.querySelectorAll('.unit').length === 6 && document.body.dataset.fac === 'npu'", 'відділи НПУ');
  await shot('40-units');
  await click('[data-s=npu_vkr]');
  await fill('[name=name]', 'Юрій Макет');
  await fill('[name=passport]', '107');
  await fill('[name=position]', 'npu_uhead');
  assert.equal(await js("return document.querySelector('[name=position]').selectedOptions[0].textContent"), 'Начальник ВКР');
  await click('.start .pri');
  await until("document.querySelector('.hero') && document.querySelectorAll('[data-ch]').length === 11", 'відділ із каналами');
  await shot('41-dept');

  // Нова справа з форми, документ у ній: номер і людина підставляються, справа переходить далі
  await click('[data-newfolder]');
  await fill('.box [data-k=title] input', 'Угруповання «Північ»');
  await fill('.box [data-k=person] [data-n]', 'Петро Умовний');
  await fill('.box [data-k=person] [data-p]', '777');
  await fill('.box [data-k=article] input', 'ст. 289 КК');
  await click('.box [data-ok]');
  await until("document.querySelector('.thread')", 'сторінка справи');
  const [folder] = (await call('state')).folders;
  assert.deepEqual([folder.no, folder.stage], ['КФ-ВКР-001', 'work']);
  await js("const s = document.querySelector('select[data-more]'); s.value = 'p_motion'; s.dispatchEvent(new Event('change'));");
  await until("document.querySelector('[data-case] select')", 'справа у формі');
  assert.equal(await js(`return document.querySelector(${JSON.stringify(field('kf', 'input'))}).value`), 'КФ-ВКР-001');
  await fill(field('facts', 'textarea'), 'Там зберігають викрадені авто.');
  await fill(field('evidence', 'textarea'), 'Відео');
  await fill(field('scope', 'textarea'), 'Огляд гаража');
  await until("document.querySelector('.note.ok')", 'клопотання заповнено');
  await shot('42-motion');
  await click('[data-sign]');
  await until("document.querySelector('.doc .top h2')?.textContent === 'СЛ-ВКР-001'", 'клопотання підписано');
  await click('[data-folder]');
  await until("document.querySelector('.stages .on')?.textContent === 'На погодженні'", 'етап справи');
  await shot('43-folder');

  // Посилання на канали: один список, вставлений у будь-яке поле, заповнює всі
  const room = (n) => `https://discord.com/channels/${'7'.repeat(18)}/${String(n).repeat(18)}`;
  await js("await UI.go('channel', { key: 'cases' })");
  await click('.dbar.off [data-link]');
  await until("document.querySelectorAll('.box [data-l]').length === 11", 'канали відділу');
  await js(`const t = new DataTransfer(); t.setData('text', ${JSON.stringify(`Феміда NG · канали НПУ · ВКР\nкейс-файли-справ: ${room(1)}\n# догани — ${room(2)}\nчужий: ${room(3)}`)}); document.querySelector('.box [data-l=raports]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: t, bubbles: true, cancelable: true }));`);
  assert.deepEqual(await js("return [...document.querySelectorAll('.box [data-l]')].filter((x) => x.value).map((x) => x.dataset.l)"), ['cases', 'penalties']);
  await shot('43-links');
  await click('.box [data-share]');
  await until("document.querySelector('.box [data-said]').textContent.includes('Список скопійовано')", 'список для колег');
  assert.equal(sys.clipboard.text, `Феміда NG · канали НПУ · ВКР\nкейс-файли-справ: ${room(1)}\nдогани: ${room(2)}`);
  await click('.box [data-ok]');
  await until("document.querySelector('.dbar.on') && document.querySelectorAll('.nav.ch u').length === 2", 'канали мають посилання');
  // Документ, підписаний раніше: картинка в буфері обміну, канал відкрито в програмі Discord
  sys.discord = true;
  const size = () => { const b = sys.clipboard.png; return b && [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  sys.clipboard = { text: '', png: null, files: [] };
  await click('[data-next]');
  await until("document.querySelector('#toasts').textContent.includes('Ctrl+V і Enter') && document.querySelector('.dbar')?.textContent.includes('Усе з цього каналу')", 'картинку скопійовано', 20000);
  assert.deepEqual(size(), [2400, 1500]);
  assert.match(sys.opened.at(-1), /^discord:\/\/-\/channels\/7{18}\/1{18}$/);
  if (shots) fs.writeFileSync(path.join(shots, 'post-doc.png'), sys.clipboard.png);
  // Картку перетягнуто мишею в іншу колонку: стан у застосунку й у першому повідомленні гілки
  await wait(400);
  await until(`document.querySelector('[data-drag="${folder.id}"]')`, 'картка справи на дошці');
  const spot = (sel) => js(`const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + 24]`);
  const [ax, ay] = await spot(`[data-drag="${folder.id}"]`);
  const [bx, by] = await spot('.col[data-stage=court]');
  await page.mouse.move(ax, ay);
  await page.mouse.down();
  await page.mouse.move((ax + bx) / 2, (ay + by) / 2, { steps: 4 });
  // Колонка порожня: картку кидають посередині неї, а не на назву
  await page.mouse.move(bx, by + 150, { steps: 4 });
  await shot('44-board-drag');
  await page.mouse.up();
  await until(`document.querySelector('.col[data-stage=court] [data-drag="${folder.id}"]')`, 'справа в іншій колонці');
  // Картка справи з власною гілкою; після зміни застосунок нагадує її оновити
  await js(`await UI.go('folder', { id: ${JSON.stringify(folder.id)} })`);
  await click('[data-title]');
  await until("document.querySelector('#toasts').textContent.includes('Назву скопійовано')", 'назва гілки');
  assert.equal(sys.clipboard.text, 'КФ-ВКР-001 · Угруповання «Північ»');
  await fill('[data-thread-link]', room(4));
  await until("document.querySelector('#toasts').textContent.includes('Гілку запам') && document.querySelector('[data-thread-link]') && !document.querySelector('[data-title]')", 'гілка справи');
  await shot('44-case');
  sys.clipboard = { text: '', png: null, files: [] };
  await js("const t = document.querySelector('.thread'); t.style.maxHeight = '300px'; t.scrollTop = 0;");
  await click('[data-folder-post] [data-image]');
  await until("document.querySelector('.thread > .msg:first-child .mail.ok')", 'картку справи скопійовано', 20000);
  assert.deepEqual(size(), [2400, 1500]);
  assert.match(sys.opened.at(-1), /4{18}$/);
  assert.equal(await js("return document.querySelector('.thread').scrollTop"), 0, 'стрічка справи лишається на місці');
  if (shots) fs.writeFileSync(path.join(shots, 'post-case.png'), sys.clipboard.png);
  await click('.stages [data-stage=done]');
  await until("document.querySelector('.thread')?.textContent.includes('оновіть картку в Discord')", 'нагадування оновити картку');
  await click('.stages [data-stage=court]');
  await until("document.querySelector('.stages .on')?.textContent === 'У суді'", 'етап повернуто');

  // Підписання: з позначкою картинка копіюється одразу й відкривається канал; без неї — лише документ. Вибір запам’ятовується
  for (const copy of [true, false]) {
    sys.clipboard = { text: '', png: null, files: [] };
    await js(`UI.go('edit', ${JSON.stringify({ type: 'f_penalty', input: { ...of('f_penalty', 'npu_vkr'), at: '' } })})`);
    await until("document.querySelector('.note.ok') && !document.querySelector('[data-post]').classList.contains('hidden')", 'догана заповнена, канал видно');
    assert.equal(await js("return document.querySelector('[data-post] input').checked"), true, 'є посилання — позначено');
    if (copy) await shot('45-post-line'); else await click('[data-post] input');
    await click('[data-sign]');
    await until(`document.querySelector('.doc .top h2')?.textContent === 'НАК-ВКР-00${copy ? 1 : 2}'`, 'догану підписано');
    if (copy) { await until("document.querySelector('[data-a=unpost]')", 'картинку скопійовано після підписання', 20000); assert.deepEqual(size(), [2400, 1500]); assert.match(sys.opened.at(-1), /2{18}$/); await shot('45-signed'); }
  }
  await wait(300);
  assert.equal(sys.clipboard.png, null, 'без позначки буфер не чіпається');
  assert.equal((await call('state')).settings.post, false);
  await click('[data-a=words]');
  await until("document.querySelector('[data-a=unpost]')", 'повідомлення скопійовано');
  assert.match(sys.clipboard.text, /^\*\*НАКАЗ про дисциплінарне стягнення № НАК-ВКР-002\*\*/);
  await click('[data-a=unpost]');
  await until("!document.querySelector('[data-a=unpost]')", 'позначку прибрано');
  await js("await UI.go('channel', { key: 'penalties' })");
  await until("document.querySelectorAll('.msg').length === 2 && document.querySelectorAll('.mail.ok').length === 1 && document.querySelector('.dbar b')?.textContent === '1'", 'стрічка доган');
  await shot('46-feed');
  await click('[data-all]');
  await until("document.querySelectorAll('.mail.ok').length === 2", 'усі позначено');

  // Кадри з документів відділу; вузьке вікно нічого не обрізає
  await js("await UI.go('staff')");
  await until("document.querySelector('[data-people] [data-key]')", 'кадри відділу');
  await click('[data-people] [data-key]');
  await until("document.querySelector('[data-act=f_lift]')", 'дії фракції з картки');
  await shot('47-staff');
  for (const w of [1080, 1440]) {
    await page.setViewportSize({ width: w, height: 680 });
    for (const [name, arg] of [['create', {}], ['channel', { key: 'cases' }], ['channel', { key: 'penalties' }], ['folder', { id: folder.id }]]) {
      await js(`await UI.go(${JSON.stringify(name)}, ${JSON.stringify(arg)})`);
      assert.ok(await js("const m = document.querySelector('.main'); return m.scrollWidth <= m.clientWidth + 1"), `${name} уміщується: ${w}`);
      if (w === 1080) await shot(`48-narrow-${name}${arg.key ?? ''}`);
    }
    // Довгі форми гортаються всередині вікна, а «Створити» й «Скасувати» лишаються на видноті
    for (const open of ["UI.folderModal('case')", "UI.links('orders')", 'UI.targetModal()', 'UI.personModal()']) {
      await js(`void ${open};`);
      await until("document.querySelector('.box [data-ok]')", open);
      if (w === 1080 && open.includes('folder')) await shot('49-narrow-modal');
      await click('.box [data-no]');
      await until("!document.querySelector('.box')", `${open}: закрито`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // Інший відділ тієї ж фракції: ім’я вже відоме; перемикач у меню повертає назад
  await click('[data-swap]');
  await click('[data-f=npu]');
  await click('[data-s=npu_vrpp]');
  assert.equal(await js("return document.querySelector('[name=name]').value"), 'Юрій Макет');
  await click('.start .pri');
  await until("document.querySelector('.hero h1')?.textContent.includes('патрульної')", 'ВРПП');
  await click('[data-hop=npu_vkr]');
  await until("document.querySelector('.hero h1')?.textContent.includes('карного')", 'повернулися до ВКР');
}

run().then(() => 0, (e) => { console.error(e); if (h) console.error('Повідомлення консолі:', h.sys.problems); return 1; }).then(async (code) => {
  await h?.stop().catch(() => {});
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* теку ще тримає застосунок */ }
  process.exit(code);
});
