// Документи окремих фракцій: режим у ДВК, медичні в ЕМД, медіа в ТСН, військові в НГУ, а також чистий бланк для всіх.
const { F, GAP, TOP, HEADS, CMD, CORE, ANY, make, dot, self, days, count, kv, sec, paras, items, person, kf, proofs, orgs, faction, FPOS, numbered, lines, H, D, when, day, now, must } = require('./faction-base');
const { ogpText, who } = require('./text');
const { SIDES, POS } = require('./positions');
const { money } = require('./util');
const { is, post } = require('./faction-staff');
const { at, place, articles, seized, seizedRows } = require('./faction-case');

const opened = (a) => `${a.signerTitle} ${a.signerName}`;

// ───────── ДВК ─────────
const guard = (def) => make({ group: 'f_guard', only: ['dvk'], ...def });
const convict = (o = {}) => person('Засуджений', o);
const term = (o = {}) => F.text('term', 'Строк покарання', { req: true, link: 'term', hint: 'Напр.: 4 роки (40 хв)', ...o });
const GUARD = [
  guard({
    key: 'd_intake', title: 'Акт прийому засудженого', in: ['guard'], law: 'ст. 11 Закону про ДВК: повний обшук і реєстрація кожного',
    heading: () => ['АКТ', 'прийому до установи'],
    fields: [
      convict(), at('Коли прийнято'), F.text('org', 'Хто доставив: орган і посадова особа', { req: true, hint: 'Напр.: НПУ, сержант …', card: 'Хто доставив' }), F.text('basis', 'Підстава: вирок або постанова', { req: true, hint: 'Номер і дата', card: 'Підстава' }), articles(), term(), F.datetime('till', 'Кінець строку', { link: 'due' }), F.text('cell', 'Блок і камера', { req: true, link: 'cell' }),
      F.bool('search', 'Повний обшук проведено (ст. 11.2)', { req: true }), F.bool('base', 'Внесено до бази даних ДВК (ст. 11.2)', { req: true }), seized('Вилучено як контрабанду'), F.text('state', 'Стан здоров’я', { req: true, value: 'Скарг немає' }), F.text('note', 'Особливі відмітки'), proofs(),
    ],
    titleOf: (f) => f.person.name,
    body: (f, a) => [
      ...sec('Прийом', kv('Засуджений', who(f.person)), kv('Прийнято', when(f.at)), kv('Доставив', f.org), kv('Прийняв', opened(a)), kv('Підстава', f.basis), kv('Кваліфікація', f.articles), kv('Строк покарання', f.term), f.till ? kv('Кінець строку', when(f.till)) : null, kv('Розміщення', f.cell)),
      ...sec('Перевірка', 'Повний обшук проведено, особу внесено до бази даних ДВК.', kv('Стан здоров’я', f.state), kv('Відмітки', f.note)), ...sec('Вилучено', (f.seized ?? []).length ? seizedRows(f.seized) : 'Заборонених предметів не виявлено.'),
    ],
  }),
  guard({
    key: 'd_shake', title: 'Протокол обшуку та вилучення', in: ['guard'], law: 'ст. 3 Закону про ДВК',
    heading: () => ['ПРОТОКОЛ', 'обшуку та вилучення'],
    fields: [F.sel('kind', 'Вид', [['plan', 'Плановий обшук'], ['sudden', 'Позаплановий обшук'], ['visit', 'Огляд відвідувача або транспорту']], { req: true }), at(), F.text('place', 'Блок, камера або місце', { req: true, link: 'cell' }), F.citizen('person', 'Щодо кого', { link: 'person' }), F.text('team', 'Хто проводив'), F.area('facts', 'Хід і результат', { req: true, rows: 4 }), seized('Вилучено як контрабанду'), F.text('offer', 'Пропозиція', { suggest: ['Помістити до ДІЗО', 'Попередити', 'Передати матеріали до НПУ', 'Без наслідків'] }), proofs()],
    titleOf: (f) => f.person?.name || f.place,
    body: (f, a) => [
      ...sec('Відомості', kv('Вид', a.optLabel('kind', f.kind)), kv('Дата й час', when(f.at)), kv('Місце', f.place), f.person ? kv('Щодо кого', who(f.person)) : null, kv('Проводили', [opened(a), f.team].filter(Boolean).join(', '))),
      ...sec('Хід і результат', paras(f.facts)), ...sec('Вилучено', (f.seized ?? []).length ? seizedRows(f.seized) : 'Заборонених предметів не виявлено.'), f.offer ? `Пропоную: ${dot(f.offer)}` : null,
    ],
  }),
  guard({
    key: 'd_cell', title: 'Рішення про поміщення до ДІЗО', in: ['guard', 'lead'], by: CMD, law: 'ст. 7 Закону про ДВК: до 10 хвилин',
    heading: () => ['РІШЕННЯ', 'про поміщення до дисциплінарного ізолятора'],
    fields: [convict(), F.sel('ground', 'Підстава (ст. 7.2)', ['Бійка', 'Зберігання контрабанди', 'Спроба підкупу офіцера', 'Непокора'], { req: true, data: true }), F.area('facts', 'Обставини', { req: true, rows: 3 }), at('Початок'), F.num('min', 'Строк, хвилин', { req: true, min: 1, max: 10, value: 10 }), F.num('left', 'Скільки лишилося до кінця покарання, хвилин', { min: 0, card: 'Лишилося, хвилин' }), proofs()],
    validate: (f) => must(f.left === null || f.min <= f.left, 'ДІЗО — не довше за невідбуту частину строку (ст. 7.1 Закону про ДВК).'),
    titleOf: (f) => f.person.name,
    body: (f, a) => [...sec('Обставини', kv('Засуджений', who(f.person)), kv('Підстава', f.ground), paras(f.facts)), `${self(a)}, відповідно до статті 7 Закону про ДВК **вирішую:**`, ...numbered([`Помістити засудженого до дисциплінарного ізолятора строком на ${f.min ?? 10} хв, з ${when(f.at)}.`, 'Вести спостереження та відеозапис; за потреби викликати медичного працівника.', 'Копію рішення долучити до особової справи.'])],
  }),
  guard({
    key: 'd_traits', title: 'Характеристика засудженого', in: ['guard', 'lead'], law: 'ст. 8–9 Закону про ДВК',
    heading: () => ['ХАРАКТЕРИСТИКА'],
    fields: [convict(), articles(), term(), F.text('served', 'Відбуто', { req: true }), F.sel('mood', 'Поведінка', ['Дотримується режиму', 'Є поодинокі порушення', 'Систематично порушує режим'], { req: true, data: true }), F.text('work', 'Виправні роботи', { hint: 'Скільки й де працював: норма важлива для позитивної характеристики (ст. 8.2)' }), F.text('bad', 'Стягнення', { value: 'Немає' }), F.area('text', 'Характеристика', { req: true, rows: 4 }), F.sel('verdict', 'Висновок', [['good', 'Позитивна'], ['mid', 'Задовільна'], ['bad', 'Негативна']], { req: true })],
    titleOf: (f) => f.person.name,
    body: (f, a) => [kv('Засуджений', who(f.person)), kv('Кваліфікація', f.articles), kv('Строк покарання', f.term), kv('Відбуто', f.served), kv('Поведінка', f.mood), kv('Виправні роботи', f.work), kv('Стягнення', f.bad), ...sec('Характеристика', paras(f.text)), ...sec('Висновок', `Характеристика — **${(a.optLabel('verdict', f.verdict) || GAP).toLowerCase()}**.`)],
  }),
  guard({
    key: 'd_parole', title: 'Умовно-дострокове звільнення (УДЗ)', in: ['guard', 'lead'], by: CMD, law: 'ст. 9 Закону про ДВК: погоджує черговий прокурор',
    heading: (f) => [f.alone ? 'ПОСТАНОВА' : 'ПОДАННЯ', 'про умовно-дострокове звільнення'],
    fields: [
      convict(), articles(), term(), F.text('served', 'Відбуто', { req: true }), F.area('text', 'Обґрунтування', { req: true, rows: 4, hint: 'Поведінка, праця, відсутність порушень' }), F.text('prosecutor', 'Черговий прокурор', { hint: 'Кого викликано через рацію департаменту' }),
      F.bool('alone', 'Прокурор не відповів за 3 хвилини або не прибув за 5 — зафіксовано на відео (ст. 9 ч. 3)', { card: 'Без прокурора' }), F.datetime('called', 'Коли надіслано виклик', { req: true, showIf: { k: 'alone', v: true } }), proofs(),
    ],
    validate: (f, a) => {
      must(!f.alone || TOP.includes(a.kind), 'Без прокурора постанову про УДЗ підписує лише Начальник ДВК або його заступник (ст. 9 Закону про ДВК).');
      must(f.alone || f.prosecutor, 'Вкажіть чергового прокурора, якого викликано для погодження (ст. 9 Закону про ДВК).');
    },
    titleOf: (f) => f.person.name,
    body: (f, a) => [
      kv('Засуджений', who(f.person)), kv('Кваліфікація', f.articles), kv('Строк покарання', f.term), kv('Відбуто', f.served), ...sec('Обґрунтування', paras(f.text)),
      ...(f.alone ? [`${self(a)}, відповідно до частини 3 статті 9 Закону про ДВК **постановляю:**`, ...numbered(['Звільнити засудженого умовно-достроково.', `Прокурора викликано ${when(f.called)}; відповіді або прибуття у встановлений строк не було, що зафіксовано на відеозаписі боді-камери.`, 'Копію особової справи та акт звільнення направити до Офісу Генерального прокурора.'])]
        : [kv('Черговий прокурор', f.prosecutor), `${self(a)}, відповідно до статті 9 Закону про ДВК **прошу погодити** умовно-дострокове звільнення засудженого. Особову справу додано.`]),
    ],
  }),
  guard({
    key: 'd_visit', title: 'Дозвіл на побачення', in: ['guard', 'lead'], law: 'ст. 10 Закону про ДВК',
    heading: () => ['ДОЗВІЛ', 'на побачення'],
    fields: [convict(), F.sel('kind', 'Хто відвідує', [['family', 'Рідні або близькі'], ['lawyer', 'Адвокат'], ['other', 'Інша особа']], { req: true }), F.citizen('guest', 'Відвідувач', { req: true }), F.text('paper', 'Документ відвідувача', { hint: 'Для адвоката — свідоцтво або ордер' }), at('Коли'), F.num('min', 'Тривалість, хвилин', { req: true, min: 1, max: 60, value: 10 }), F.bool('search', 'Речі відвідувача оглянуто', { req: true })],
    validate: (f) => must(f.kind !== 'lawyer' || f.paper, 'Адвокат має доступ за наявності документів (ст. 10.2 Закону про ДВК) — вкажіть, яких.'),
    titleOf: (f) => `${f.person.name} — ${f.guest.name}`,
    body: (f, a) => [kv('Засуджений', who(f.person)), kv('Відвідувач', `${who(f.guest)} (${(a.optLabel('kind', f.kind) || GAP).toLowerCase()})`), kv('Документ', f.paper), kv('Час', `${when(f.at)}, ${f.min ?? 10} хв`), 'Речі оглянуто на предмет контрабанди. Побачення проводиться у відведеній зоні під наглядом офіцера.'],
  }),
  guard({
    key: 'd_out', index: 'ДОВ', title: 'Довідка про звільнення', in: ['guard', 'lead'], restricted: false, law: 'ст. 38 Закону про державні документи; ст. 9 Закону про ДВК',
    heading: () => ['ДОВІДКА', 'про звільнення'],
    fields: [convict(), articles(), term(), F.sel('basis', 'Підстава', ['Відбуття строку покарання', 'Умовно-дострокове звільнення', 'Внесення застави', 'Помилування', 'Рішення суду'], { req: true, data: true }), F.text('doc', 'Документ', { hint: 'Номер постанови, указу чи рішення' }), at('Коли звільнено'), F.bool('things', 'Особисті речі повернуто', { value: true })],
    validate: (f) => must(f.basis === 'Відбуття строку покарання' || f.doc, 'Вкажіть документ, за яким звільнено.'),
    titleOf: (f) => f.person.name,
    body: (f) => [`Видано ${who(f.person)} про те, що ця особа відбувала покарання в Державній виправній колонії штату NG і звільнена ${when(f.at)}.`, kv('Кваліфікація', f.articles), kv('Строк покарання', f.term), kv('Підстава', f.basis), kv('Документ', f.doc), f.things ? 'Особисті речі повернуто, претензій немає.' : null],
  }),
  guard({
    key: 'd_convoy', title: 'Маршрутний лист конвою', in: ['convoy', 'dvk_gors', 'lead'], law: 'п. 5.1 Внутрішнього статуту ДВК',
    heading: () => ['МАРШРУТНИЙ ЛИСТ', 'конвою'],
    fields: [F.list('people', 'Кого перевозять', [F.citizen('person', 'Ім’я', { req: true, link: 'person' })], { req: true, maxRows: 12 }), F.text('from', 'Звідки', { req: true, suggest: ['КПЗ НПУ', 'ІТТ СБУ', 'ДВК', 'Суд'] }), F.text('goal', 'Куди', { req: true, value: 'ДВК' }), at('Виїзд'), F.text('basis', 'Підстава', { req: true }), F.text('lead', 'Старший конвою', { req: true }), F.text('team', 'Склад конвою', { req: true }), F.text('car', 'Транспорт', { req: true, value: 'Автозак' }), F.area('note', 'Порядок руху та зв’язок', { rows: 3, hint: 'Маршрут конвою — службова таємниця' }), F.text('result', 'Результат', { suggest: ['Доставлено без порушень', 'Напад на конвой', 'Затримка'] }), proofs()],
    titleOf: (f) => `${f.from} — ${f.goal}`,
    body: (f) => [...sec('Конвой', kv('Маршрут', `${f.from} — ${f.goal}`), kv('Виїзд', when(f.at)), kv('Старший', f.lead), kv('Склад', f.team), kv('Транспорт', f.car), kv('Підстава', f.basis)), ...sec('Кого перевозять', numbered(f.people.map((r) => who(r.person?.name ? r.person : { name: GAP })))), ...sec('Порядок руху', paras(f.note)), kv('Результат', f.result)],
  }),
];

// ───────── ЕМД ─────────
const med = (def) => make({ group: 'f_med', only: ['emd'], cls: 'ЛІКАРСЬКА ТАЄМНИЦЯ', ...def });
const patient = (o = {}) => person('Пацієнт', o);
const PAY = 1500;
const MED = [
  med({
    key: 'm_card', index: 'МК', title: 'Медична карта', in: ['med'], law: 'ст. 7 Закону про охорону здоров’я: $1 500, наркологічний огляд обов’язковий',
    heading: () => ['МЕДИЧНА КАРТА'],
    fields: [
      patient(), F.sel('goal', 'Для чого', ['Державна служба', 'Ліцензія на зброю', 'Ліцензія парамедика', 'Адвокатська діяльність', 'Особиста вимога'], { req: true, data: true }), F.text('body', 'Фізичний стан', { req: true, value: 'Без відхилень' }), F.text('eyes', 'Зір і слух', { value: 'Без відхилень' }), F.text('mind', 'Психічний стан', { req: true, value: 'Без відхилень' }),
      F.sel('drug', 'Наркологічний огляд', [['clean', 'Речовин не виявлено'], ['found', 'Виявлено заборонені речовини']], { req: true }), F.text('allergy', 'Алергії, хронічні стани', { value: 'Не виявлено' }), F.sel('verdict', 'Висновок', [['fit', 'Придатний'], ['part', 'Придатний з обмеженнями'], ['unfit', 'Непридатний']], { req: true }), F.text('limits', 'Обмеження', { req: true, showIf: { k: 'verdict', v: 'part' } }), F.date('till', 'Дійсна до', { req: true }), F.bool('paid', `Тариф ${money(PAY)} сплачено`, { req: true }), proofs(),
    ],
    validate: (f) => {
      must(f.drug !== 'found' || f.verdict !== 'fit', 'Виявлено заборонені речовини — висновок «Придатний» неможливий.');
      must(f.till > now(), 'Строк дії карти має бути в майбутньому.');
    },
    titleOf: (f) => f.person.name,
    body: (f, a) => [
      kv('Пацієнт', who(f.person)), kv('Мета', f.goal), kv('Огляд провів', opened(a)), kv('Дата огляду', day(now())),
      ...sec('Результати огляду', kv('Фізичний стан', f.body), kv('Зір і слух', f.eyes), kv('Психічний стан', f.mind), kv('Наркологічний огляд', a.optLabel('drug', f.drug)), kv('Алергії, хронічні стани', f.allergy)),
      ...sec('Висновок', `**${a.optLabel('verdict', f.verdict) || GAP}.**`, kv('Обмеження', f.limits), kv('Дійсна до', day(f.till))), `Тариф ${money(PAY)} сплачено: ${money(PAY / 2)} — до казни закладу, ${money(PAY / 2)} — лікареві (ст. 7.5 Закону про охорону здоров’я).`,
    ],
  }),
  med({
    key: 'm_sick', index: 'ДОВ', title: 'Довідка про тимчасову непрацездатність', in: ['med'], law: 'ст. 8 Закону про охорону здоров’я: до 7 календарних днів',
    heading: () => ['МЕДИЧНА ДОВІДКА', 'про тимчасову непрацездатність'],
    fields: [patient(), F.text('work', 'Місце служби або роботи'), F.text('cause', 'Причина', { req: true, link: 'summary', hint: 'Без подробиць: травма, застуда, відновлення після операції' }), F.date('from', 'Звільнено від обов’язків з', { req: true }), F.date('till', 'по', { req: true, card: 'Кінець періоду' }), F.area('advice', 'Рекомендації', { rows: 2 })],
    validate: (f) => {
      must(f.till >= f.from, 'Кінець раніше за початок.');
      must(Math.round((f.till - f.from) / D) + 1 <= 7, 'Довідка — не довше ніж на 7 календарних днів (ст. 8.1 Закону про охорону здоров’я).');
    },
    titleOf: (f) => f.person.name,
    body: (f, a) => [kv('Пацієнт', who(f.person)), kv('Місце служби', f.work), kv('Причина', f.cause), kv('Звільнено від обов’язків', `з ${day(f.from)} по ${day(f.till)}${f.till >= f.from ? ` (${days(Math.round((f.till - f.from) / D) + 1)})` : ''}`), kv('Черговий лікар', opened(a)), ...sec('Рекомендації', paras(f.advice)), 'Довідку внесено до облікового журналу закладу (ст. 8.2).'],
  }),
  med({
    key: 'm_exam', index: 'ДОВ', title: 'Довідка про разовий медичний огляд', in: ['med'], law: 'ст. 26 Закону про державні документи',
    heading: () => ['МЕДИЧНА ДОВІДКА', 'про разовий огляд'],
    fields: [patient(), F.sel('kind', 'Вид огляду', [['drug', 'На стан сп’яніння'], ['harm', 'Тілесні ушкодження'], ['held', 'Стан затриманої особи'], ['prof', 'Профілактичний огляд'], ['help', 'Факт надання допомоги']], { req: true }), F.text('by', 'Хто направив', { hint: 'Напр.: НПУ, ВРПП; порожньо — сам пацієнт' }), at('Коли оглянуто'), F.area('facts', 'Що виявлено', { req: true, rows: 4 }), F.area('result', 'Висновок', { req: true, rows: 2 })],
    titleOf: (f, a) => `${a.optLabel('kind', f.kind) || 'Огляд'}: ${f.person.name}`,
    body: (f, a) => [kv('Пацієнт', who(f.person)), kv('Вид огляду', a.optLabel('kind', f.kind)), kv('Направив', f.by), kv('Оглянуто', when(f.at)), kv('Лікар', opened(a)), ...sec('Виявлено', paras(f.facts)), ...sec('Висновок', paras(f.result))],
  }),
  med({
    key: 'm_rx', index: 'РЦ', title: 'Рецепт', in: ['med'], law: 'ст. 9–10 Закону про охорону здоров’я',
    heading: () => ['РЕЦЕПТ'],
    fields: [patient(), F.text('cause', 'Діагноз або скарга', { req: true, link: 'summary' }), F.list('rows', 'Призначення', [F.text('name', 'Препарат', { req: true }), F.text('n', 'Кількість', { max: 60 }), F.text('how', 'Як приймати')], { req: true, maxRows: 10 }), F.date('till', 'Дійсний до', { req: true }), F.text('note', 'Застереження')],
    validate: (f) => must(f.till > now(), 'Строк дії рецепта має бути в майбутньому.'),
    titleOf: (f) => f.person.name,
    body: (f, a) => [kv('Пацієнт', who(f.person)), kv('Діагноз', f.cause), ...sec('Призначено', numbered(f.rows.map((r) => `${r.name}${r.n ? ` — ${r.n}` : ''}${r.how ? `: ${r.how}` : ''}`))), kv('Застереження', f.note), kv('Дійсний до', day(f.till)), kv('Лікар', opened(a))],
  }),
  med({
    key: 'm_call', title: 'Картка виклику', in: ['call', 'med'], by: ANY, law: 'ст. 12 Закону про охорону здоров’я',
    heading: () => ['КАРТКА ВИКЛИКУ'],
    fields: [at('Коли прийнято виклик'), place(), F.citizen('person', 'Пацієнт', { req: true, passport: false, link: 'person', hint: 'Особу не встановлено — напишіть «Невідомий»' }), F.sel('state', 'Стан на момент прибуття', ['Притомний, стабільний', 'Поранення середньої тяжкості', 'Критичний стан', 'Без свідомості'], { req: true, data: true }), F.text('cause', 'Причина виклику', { req: true, link: 'summary' }), F.text('team', 'Екіпаж'), F.area('facts', 'Надана допомога (кожна дія — з нового рядка)', { req: true, rows: 5 }), F.sel('result', 'Результат', [['done', 'Допомогу надано на місці'], ['ward', 'Госпіталізовано'], ['held', 'Передано під охороною'], ['refuse', 'Пацієнт відмовився від допомоги'], ['false', 'Виклик не підтвердився'], ['danger', 'Допомогу призупинено через збройну загрозу (ст. 13.2)']], { req: true }), proofs()],
    titleOf: (f) => `${f.person.name}: ${f.place}`,
    body: (f, a) => [...sec('Виклик', kv('Прийнято', when(f.at)), kv('Місце', f.place), kv('Пацієнт', who(f.person)), kv('Причина', f.cause), kv('Стан', f.state), kv('Екіпаж', [opened(a), f.team].filter(Boolean).join(', '))), ...sec('Надана допомога', items(f.facts)), ...sec('Результат', `**${a.optLabel('result', f.result) || GAP}.**`)],
  }),
  med({
    key: 'm_op', title: 'Протокол операції', in: ['med'], law: 'ст. 12 Закону про охорону здоров’я',
    heading: () => ['ПРОТОКОЛ', 'хірургічної операції'],
    fields: [patient(), at('Початок'), F.text('cause', 'Діагноз', { req: true, link: 'summary' }), F.text('name', 'Операція', { req: true }), F.text('team', 'Операційна бригада', { req: true }), F.area('facts', 'Хід операції (кожен крок — з нового рядка)', { req: true, rows: 6 }), F.sel('result', 'Результат', ['Операція успішна, стан стабільний', 'Потрібне спостереження', 'Ускладнення'], { req: true, data: true }), F.area('next', 'Подальше лікування', { rows: 2 }), proofs()],
    titleOf: (f) => f.person.name,
    body: (f, a) => [kv('Пацієнт', who(f.person)), kv('Діагноз', f.cause), kv('Операція', f.name), kv('Початок', when(f.at)), kv('Хірург', opened(a)), kv('Бригада', f.team), ...sec('Хід операції', items(f.facts)), ...sec('Результат', `**${dot(f.result || GAP)}**`, paras(f.next))],
  }),
  med({
    key: 'm_san', title: 'Акт санітарного нагляду', in: ['san', 'emd_lead'], cls: undefined, law: 'Внутрішній статут ЕМД: відділ ПСіД',
    heading: () => ['АКТ', 'санітарного нагляду'], tracker: (f) => (f.fix ? Math.max(H, f.fix - now()) : null),
    fields: [F.text('org', 'Заклад або орган', { req: true, link: 'title' }), place({ label: 'Адреса' }), at(), F.text('owner', 'Представник закладу'), F.text('basis', 'Підстава', { req: true, suggest: ['Планова перевірка', 'Наказ Головного лікаря', 'Звернення громадянина'] }), F.list('rows', 'Що перевірено', [F.text('what', 'Напрям', { req: true, suggest: ['Чистота приміщень', 'Медичні карти персоналу', 'Умови зберігання продуктів', 'Форма та засоби захисту', 'Аптечки'] }), F.sel('ok', 'Стан', [['ok', 'Відповідає'], ['bad', 'Порушення']], { req: true, value: 'ok' }), F.text('note', 'Примітка')], { req: true, maxRows: 15 }), F.area('demand', 'Вимоги (кожна — з нового рядка)', { rows: 3 }), F.date('fix', 'Усунути до'), proofs()],
    validate: (f) => must(!f.demand || f.fix, 'Вкажіть, до якого дня усунути порушення.'),
    titleOf: (f) => f.org,
    body: (f, a) => [
      kv('Заклад', f.org), kv('Адреса', f.place), kv('Дата й час', when(f.at)), kv('Представник', f.owner), kv('Підстава', f.basis), kv('Перевірку провів', opened(a)),
      ...sec('Перевірено', f.rows.map((r) => kv(r.what, `${r.ok === 'bad' ? 'порушення' : 'відповідає'}${r.note ? ` — ${r.note}` : ''}`))), ...sec('Вимоги', items(f.demand), f.fix ? `Усунути до ${day(f.fix)} та повідомити відділ ПСіД.` : null), f.rows.some((r) => r.ok === 'bad') ? null : 'Порушень не виявлено.',
    ],
  }),
  med({
    key: 'm_para', index: 'ЛІЦ', title: 'Ліцензія парамедика', in: ['emd_lead'], by: TOP, restricted: false, cls: undefined, look: 'card', law: 'ст. 23.1 Закону про державні документи: МОЗ та Головний лікар',
    heading: () => ['ЛІЦЕНЗІЯ', 'на діяльність парамедика'],
    fields: [person('Кому видано'), F.text('card', 'Медична карта', { req: true, hint: 'Номер і строк дії' }), F.text('exam', 'Іспит', { req: true, value: 'Іспит із першої допомоги складено' }), F.text('approved', 'Погодження Міністерства охорони здоров’я', { req: true, hint: 'Посада, ім’я, документ', card: 'Погоджено МОЗ' }), F.date('till', 'Дійсна до', { req: true })],
    validate: (f) => must(f.till > now(), 'Строк дії має бути в майбутньому.'),
    titleOf: (f) => f.person.name,
    body: (f) => ['Надає право на діяльність парамедика в штаті NG.', kv('Власник', who(f.person)), kv('Медична карта', f.card), kv('Підтвердження', f.exam), kv('Погоджено МОЗ', f.approved), kv('Дійсна до', day(f.till)), 'Ліцензія іменна, передавати її іншій особі заборонено (ст. 57 Закону про державні документи).'],
  }),
];

// ───────── ТСН ─────────
const media = (def) => make({ group: 'f_media', only: ['tsn'], ...def });
const MEDIA = [
  media({
    key: 't_air', title: 'План ефіру', in: ['news', 'lead'], by: ANY, law: 'Правила проведення ефірів (П.П.Е.)',
    heading: () => ['ПЛАН ЕФІРУ'],
    fields: [F.text('title', 'Тема', { req: true, link: 'title' }), at('Початок ефіру'), F.sel('kind', 'Формат', ['Новини', 'Інтерв’ю', 'Репортаж з місця', 'Розважальний ефір', 'Опитування', 'Звернення посадовця'], { req: true, data: true }), F.text('host', 'Ведучий', { hint: 'Порожньо — ви' }), F.text('place', 'Студія або місце', { value: 'Студія ТСН' }), F.area('guests', 'Гості (кожен — з нового рядка)', { rows: 2 }), F.list('rows', 'Хід ефіру', [F.text('t', 'Час', { max: 30, hint: '00:00–02:00' }), F.text('what', 'Що', { req: true })], { req: true, maxRows: 20 }), F.area('ask', 'Запитання гостям (кожне — з нового рядка)', { rows: 4 }), F.text('source', 'Джерела, перевірка фактів', { req: true })],
    titleOf: (f) => f.title,
    body: (f, a) => [kv('Тема', f.title), kv('Формат', f.kind), kv('Початок', when(f.at)), kv('Ведучий', f.host || opened(a)), kv('Місце', f.place), ...sec('Гості', items(f.guests)), ...sec('Хід ефіру', f.rows.map((r) => kv(r.t || '•', r.what))), ...sec('Запитання', items(f.ask)), ...sec('Перевірка', dot(f.source))],
  }),
  media({
    key: 't_ad', title: 'Замовлення на рекламу', in: ['news', 'lead', 'tsn_kef'], law: 'ст. 10 Закону про медіа; Внутрішній статут ТСН: лише для зареєстрованих організацій',
    heading: () => ['ЗАМОВЛЕННЯ', 'на розміщення реклами'],
    fields: [F.text('title', 'Замовник', { req: true, link: 'title', hint: 'Назва організації' }), F.text('regNo', 'Реєстраційний номер', { req: true, hint: 'Реклама — лише для зареєстрованих організацій' }), F.citizen('person', 'Представник', { req: true, link: 'person', passport: false }), F.sel('kind', 'Де', ['Стрічка оголошень', 'Рекламний блок в ефірі', 'Окремий рекламний ефір', 'Репортаж'], { req: true, data: true }), F.date('from', 'З', { req: true }), F.date('till', 'По', { req: true }), F.num('n', 'Скільки виходів', { req: true, min: 1, value: 1 }), F.area('text', 'Текст реклами', { req: true, rows: 5 }), F.money('sum', 'Вартість', { req: true, min: 1 }), F.bool('ok', 'Забороненої інформації немає (ст. 10.1 Закону про медіа)', { req: true, card: false })],
    validate: (f) => {
      must(f.till >= f.from, 'Кінець розміщення раніше за початок.');
      must(!/зброя|зброї|зброю|набої|набоїв|наркот|бронежилет|відмичк|тайзер|кайдан/i.test(f.text), 'У тексті є слова із забороненого переліку: зброя, набої, наркотики, бронежилети, спецзасоби (ст. 10.1 Закону про медіа). Перевірте текст.');
    },
    titleOf: (f) => f.title,
    body: (f, a) => [kv('Замовник', f.title), kv('Реєстраційний номер', f.regNo), kv('Представник', who(f.person)), kv('Розміщення', f.kind), kv('Період', `${day(f.from)} – ${day(f.till)}, виходів: ${count(f.n ?? 1)}`), kv('Вартість', money(f.sum)), kv('Прийняв', opened(a)), ...sec('Текст реклами', paras(f.text)), 'Текст перевірено: забороненої інформації немає. Відповідальність за достовірність несе замовник.'],
  }),
  media({
    key: 't_ask', title: 'Інформаційний запит', in: ['news', 'lead'], law: 'ст. 12.1 Закону про медіа',
    heading: () => ['ІНФОРМАЦІЙНИЙ ЗАПИТ'], tracker: (f) => (f.hours ?? 24) * H,
    fields: [F.text('org', 'Кому', { req: true, suggest: orgs }), F.text('title', 'Тема', { req: true, link: 'title' }), F.area('ask', 'Запитання (кожне — з нового рядка)', { req: true, rows: 5 }), F.num('hours', 'Відповідь протягом, годин', { req: true, min: 1, max: 72, value: 24 }), F.text('contact', 'Кому відповісти', { hint: 'Порожньо — вам' })],
    titleOf: (f) => f.title,
    body: (f, a) => [kv('Кому', f.org), `${self(a)}, відповідно до статті 12.1 Закону штату NG «Про медіа» прошу надати публічну інформацію:`, ...items(f.ask), `Відповідь просимо надати протягом ${f.hours ?? 24} год. Її буде використано в матеріалі «${f.title}».`, kv('Контакт', f.contact || opened(a))],
  }),
  media({
    key: 't_news', title: 'Матеріал для оприлюднення', in: ['news', 'lead'], by: ANY, restricted: false, law: 'ст. 13 Закону про медіа: достовірність, презумпція невинуватості',
    heading: () => ['НОВИНА'],
    fields: [F.text('title', 'Заголовок', { req: true, link: 'title' }), F.area('lead', 'Головне в одному реченні', { req: true, rows: 2, link: 'summary' }), F.area('text', 'Текст', { req: true, rows: 8 }), F.area('quote', 'Коментар або цитата', { rows: 2 }), F.text('source', 'Джерело', { req: true, hint: 'Конфіденційне джерело не називайте' }), F.bool('ok', 'Факти перевірено, вину до вироку не стверджуємо', { req: true, card: false })],
    titleOf: (f) => f.title,
    body: (f, a) => [`**${f.lead}**`, ...paras(f.text), ...sec('Коментар', paras(f.quote)), kv('Джерело', f.source), kv('Автор', opened(a))],
  }),
  media({
    key: 't_fix', title: 'Спростування', in: ['news', 'lead'], by: CMD, restricted: false, law: 'ст. 19.2 Закону про медіа: протягом 48 годин, у тому самому обсязі та каналі',
    heading: () => ['СПРОСТУВАННЯ'],
    fields: [F.text('title', 'Який матеріал', { req: true, link: 'title' }), at('Коли вийшов'), F.text('where', 'Де вийшов', { req: true, suggest: ['Стрічка оголошень', 'Ефір ТСН', 'Репортаж'] }), F.text('by', 'Хто звернувся', { req: true }), F.area('wrong', 'Що не відповідає дійсності', { req: true, rows: 3 }), F.area('right', 'Як правильно', { req: true, rows: 3 }), F.bool('sorry', 'Додати вибачення', { value: true })],
    validate: (f) => must(f.at < now(), 'Матеріал мав уже вийти.'),
    titleOf: (f) => f.title,
    body: (f) => [`У матеріалі «${f.title}» (${f.where}, ${when(f.at)}) було оприлюднено відомості, що не відповідають дійсності.`, ...sec('Не відповідає дійсності', paras(f.wrong)), ...sec('Правильно', paras(f.right)), f.sorry ? 'Редакція ТСН приносить вибачення за неточність.' : null, kv('За зверненням', f.by), 'Спростування виходить у тому самому обсязі та на тому самому каналі (ст. 19.2 Закону про медіа).'],
  }),
  media({
    key: 't_accr', title: 'Заявка на акредитацію', in: ['news', 'lead'], by: CMD, law: 'ст. 12 Закону про медіа',
    heading: () => ['ЗАЯВКА', 'на акредитацію'],
    fields: [F.text('org', 'Кому', { req: true, suggest: orgs }), F.text('title', 'Захід', { req: true, link: 'title' }), at('Коли'), place(), F.list('people', 'Знімальна група', [F.citizen('person', 'Ім’я', { req: true }), F.text('role', 'Роль', { suggest: ['Журналіст', 'Оператор', 'Ведучий'] })], { req: true, maxRows: 8 }), F.text('gear', 'Техніка', { value: 'Камера, мікрофон' })],
    titleOf: (f) => f.title,
    body: (f, a) => [kv('Кому', f.org), `${self(a)}, відповідно до статті 12 Закону штату NG «Про медіа» прошу акредитувати знімальну групу ТСН.`, kv('Захід', f.title), kv('Коли', when(f.at)), kv('Місце', f.place), kv('Техніка', f.gear), ...sec('Знімальна група', f.people.map((r) => kv(who(r.person?.name ? r.person : { name: GAP }), r.role || 'учасник'))), 'Група дотримується вимог безпеки та має редакційні посвідчення.'],
  }),
  media({
    key: 't_press', index: 'ПОСВ', title: 'Редакційне посвідчення', in: ['tsn_lead'], by: TOP, restricted: false, look: 'card', law: 'ст. 11 Закону про медіа',
    heading: () => ['РЕДАКЦІЙНЕ ПОСВІДЧЕННЯ'],
    fields: [person('Кому видано'), F.text('post', 'Посада', { req: true, suggest: (me) => FPOS.filter((k) => POS[k].faction === faction(me)).map((k) => POS[k].title) }), F.text('dept', 'Відділ', { suggest: ['ДОЖ', 'ЦАК', 'КЕФ', 'Дирекція'] }), F.date('till', 'Дійсне до', { req: true })],
    validate: (f) => must(f.till > now(), 'Строк дії має бути в майбутньому.'),
    titleOf: (f) => f.person.name,
    body: (f) => ['Пред’явник є працівником Телевізійної служби новин штату NG.', kv('Ім’я', who(f.person)), kv('Посада', f.post), kv('Відділ', f.dept), kv('Дійсне до', day(f.till)), 'Посвідчення іменне. Передавати його третім особам заборонено (ст. 11.4 Закону про медіа).'],
  }),
  media({
    key: 't_review', title: 'Висновок щодо матеріалу', in: ['tsn_kef', 'tsn_lead'], law: 'П.Р.О., П.П.Е.; ст. 10.1 та 13 Закону про медіа',
    heading: () => ['ВИСНОВОК', 'за перевіркою матеріалу'],
    fields: [F.text('title', 'Матеріал', { req: true, link: 'title' }), F.text('author', 'Автор або редактор', { req: true }), at('Коли вийшов'), F.sel('kind', 'Що перевірено', ['Оголошення (П.Р.О.)', 'Ефір (П.П.Е.)', 'Реклама', 'Новина або репортаж'], { req: true, data: true }), F.area('facts', 'Що встановлено', { req: true, rows: 4 }), F.sel('verdict', 'Висновок', [['ok', 'Порушень немає'], ['small', 'Є недоліки'], ['bad', 'Є порушення']], { req: true }), F.text('offer', 'Пропозиція', { suggest: ['Без наслідків', 'Повторно вивчити П.Р.О.', 'Усне зауваження', 'Письмова догана', 'Дисциплінарний штраф', 'Опублікувати спростування'] }), proofs()],
    titleOf: (f) => f.title,
    body: (f, a) => [kv('Матеріал', f.title), kv('Автор', f.author), kv('Вихід', when(f.at)), kv('Перевірено', f.kind), kv('Перевірку провів', opened(a)), ...sec('Встановлено', paras(f.facts)), ...sec('Висновок', `**${a.optLabel('verdict', f.verdict) || GAP}.**`, f.offer ? `Пропоную: ${dot(f.offer)}` : null)],
  }),
];

// ───────── НГУ ─────────
const army = (def) => make({ group: 'f_army', only: ['ngu'], ...def });
const SERGEANT = FPOS.filter((k) => POS[k].faction === 'ngu' && POS[k].level >= POS.ngu_sgt.level);
const ARMY = [
  army({
    key: 'g_ticket', index: 'ВК', title: 'Військовий квиток', in: ['ngu_lead', 'ngu_ncp'], by: CMD, restricted: false, look: 'card', law: 'ст. 8.1–8.2 Закону про державні документи: КМБ і звання від сержанта',
    heading: () => ['ВІЙСЬКОВИЙ КВИТОК'],
    fields: [person('Кому видано'), F.sel('rank', 'Військове звання', SERGEANT.map((k) => [k, POS[k].title]), { req: true, hint: 'Квиток видають від звання сержанта' }), F.text('dept', 'Підрозділ', { suggest: ['НЦП', 'ВСП', 'ССО', 'ЗЛП', 'ОАЗ', 'Штаб'] }), F.sel('kind', 'Статус', ['Дійсна служба', 'Резерв'], { req: true, data: true, value: 'Дійсна служба' }), F.bool('kmb', 'Іспити КМБ складено', { req: true }), F.bool('oath', 'Присягу прийнято', { req: true }), F.date('till', 'Дійсний до', { req: true, hint: 'Зазвичай 90 днів' })],
    validate: (f) => must(f.till > now(), 'Строк дії має бути в майбутньому.'),
    titleOf: (f) => f.person.name,
    body: (f) => ['Підтверджує проходження військової служби в Національній гвардії України штату NG.', kv('Власник', who(f.person)), kv('Звання', f.rank ? post(f.rank) : GAP), kv('Підрозділ', f.dept), kv('Статус', f.kind), kv('Підготовка', 'КМБ складено, присягу прийнято'), kv('Дійсний до', day(f.till)), 'Квиток іменний, передавати його іншій особі заборонено (ст. 57 Закону про державні документи).'],
  }),
  army({
    key: 'g_guard', title: 'Наряд варти', in: ['ngu_lead', 'ngu_ncp', 'ngu_vsp'], by: CMD, law: 'ст. 31–32 Статуту НГУ',
    heading: () => ['НАРЯД ВАРТИ'],
    fields: [F.datetime('from', 'Початок зміни', { req: true }), F.datetime('till', 'Кінець зміни', { req: true }), F.text('chief', 'Начальник варти', { req: true }), F.list('rows', 'Пости', [F.text('post', 'Пост', { req: true, suggest: ['КПП-1', 'КПП-2', 'Склад', 'Авіаційна зона', 'Стоянка техніки', 'Периметр'] }), F.text('who', 'Хто', { req: true }), F.text('time', 'Час')], { req: true, maxRows: 20 }), F.area('note', 'Особливі вказівки', { rows: 3 })],
    validate: (f) => must(f.till > f.from, 'Кінець зміни раніше за початок.'),
    titleOf: (f) => `${when(f.from)} — ${when(f.till).slice(-5)}`,
    body: (f) => [kv('Зміна', `${when(f.from)} — ${when(f.till)}`), kv('Начальник варти', f.chief), ...sec('Пости', f.rows.map((r) => kv(r.post, [r.who, r.time].filter(Boolean).join(', ')))), ...sec('Вказівки', numbered(['Прийняти пост, перевірити зв’язок, стан об’єктів і майна; приймання та здавання зафіксувати.', 'Пост залишати лише після належної заміни (ст. 32.3 Статуту НГУ).', ...lines(f.note)]))],
  }),
  army({
    key: 'g_cargo', title: 'Накладна на постачання', in: ['log', 'ngu_lead'], cls: 'ДЕРЖАВНА ТАЄМНИЦЯ', law: 'ст. 13 Статуту НГУ; маршрут і обсяг — державна таємниця (ст. 13.2)',
    heading: () => ['НАКЛАДНА', 'на постачання'],
    fields: [F.text('org', 'Отримувач', { req: true, suggest: orgs.slice(0, 7), link: 'org' }), F.sel('kind', 'Вантаж', ['Зброя', 'Техніка', 'Медикаменти', 'Матеріали'], { req: true, data: true, link: 'cargo' }), F.num('n', 'Кількість', { req: true, min: 1, link: 'n' }), at('Виїзд колони'), F.text('lead', 'Командир колони', { req: true }), F.text('team', 'Склад колони та супровід', { req: true }), F.text('car', 'Транспорт'), F.sel('result', 'Результат', [['ok', 'Доставлено повністю'], ['part', 'Доставлено частково'], ['lost', 'Вантаж втрачено']], { req: true }), F.num('got', 'Скільки прийнято', { req: true, min: 0, showIf: { k: 'result', v: 'part' } }), F.text('taker', 'Прийняв від отримувача', { req: true, showIf: { k: 'result', v: ['ok', 'part'] } }), F.area('note', 'Обставини', { rows: 3 }), proofs()],
    validate: (f) => must(f.result !== 'part' || f.got < f.n, 'Прийнято частково — кількість має бути меншою за відправлену.'),
    titleOf: (f) => `${f.org}: ${(f.kind || GAP).toLowerCase()}`,
    body: (f, a) => [...sec('Постачання', kv('Отримувач', f.org), kv('Вантаж', `${f.kind || GAP}, ${count(f.n)}`), kv('Виїзд', when(f.at)), kv('Командир колони', f.lead), kv('Склад', f.team), kv('Транспорт', f.car)), ...sec('Результат', `**${a.optLabel('result', f.result) || GAP}.**`, f.result === 'part' ? kv('Прийнято', count(f.got)) : null, kv('Прийняв', f.taker), paras(f.note))],
  }),
  army({
    key: 'g_flight', title: 'Польотне завдання', in: ['air', 'ngu_lead'], law: 'ст. 14, 44 Статуту НГУ: ліцензія та внутрішній допуск пілота',
    heading: () => ['ПОЛЬОТНЕ ЗАВДАННЯ'],
    fields: [F.text('title', 'Завдання', { req: true, link: 'title', suggest: ['Супровід колони', 'Повітряна розвідка', 'Перевезення особового складу', 'Навчальний політ', 'Патрулювання повітряного простору'] }), F.text('pilot', 'Пілот', { req: true }), F.text('license', 'Ліцензія та допуск', { req: true, hint: 'Номер ліцензії (Повітря)' }), F.text('craft', 'Повітряне судно', { req: true }), F.text('team', 'Екіпаж і пасажири'), at('Виліт'), F.text('route', 'Маршрут', { req: true }), F.text('height', 'Висота та зв’язок'), F.area('note', 'Вказівки', { rows: 3 }), F.text('result', 'Результат', { suggest: ['Завдання виконано', 'Повернення через погоду', 'Аварійна посадка'] }), proofs()],
    titleOf: (f) => f.title,
    body: (f) => [kv('Завдання', f.title), kv('Пілот', f.pilot), kv('Ліцензія та допуск', f.license), kv('Повітряне судно', f.craft), kv('Екіпаж', f.team), kv('Виліт', when(f.at)), kv('Маршрут', f.route), kv('Висота, зв’язок', f.height), ...sec('Вказівки', items(f.note), 'Перед вильотом перевірити справність судна та дозвіл на виліт.'), kv('Результат', f.result)],
  }),
];

// ───────── чистий бланк ─────────
const FREE = {
  НАК: ['НАКАЗ', (k) => TOP.includes(k)], СЛ: ['СЛУЖБОВА ЗАПИСКА', () => true], ДО: ['СЛУЖБОВЕ ДОРУЧЕННЯ', (k) => CMD.includes(k)],
  КФ: ['МАТЕРІАЛИ КЕЙС-ФАЙЛУ', (k, t) => t.includes('inv') && CORE.includes(k)], ПОСТ: ['ПОСТАНОВА', (k, t) => t.includes('inv') && HEADS.includes(k)], СП: ['СПЕЦІАЛЬНИЙ ПЛАН', (k, t) => (t.includes('swat') || t.includes('inv')) && CMD.includes(k)],
};
const freeOf = (me) => Object.keys(FREE).filter((k) => FREE[k][1](POS[me?.position]?.kind, SIDES[me?.side]?.tags ?? []));
const BLANK = make({
  key: 'f_free', index: 'СЛ', catIndex: 'Будь-який', indexOf: (f) => f.kind || 'СЛ', group: 'free', title: 'Чистий бланк — довільний документ', in: '*', by: ANY,
  law: 'ст. 5, 54 Закону про державні документи: бланк ваш, текст пишете самі', publicIf: (f) => f.kind === 'НАК',
  heading: (f) => [f.head1 || FREE[f.kind]?.[0] || 'СЛУЖБОВА ЗАПИСКА', f.head2],
  fields: [
    F.sel('kind', 'Вид документа (індекс номера)', Object.entries(FREE).map(([k, [h]]) => [k, `${k} — ${h.toLowerCase()}`]), { req: true, allow: (eff, me) => freeOf(me) }), F.text('head1', 'Шапка: назва документа', { max: 80, hint: 'Порожньо — за видом', card: false }), F.text('head2', 'Шапка: другий рядок', { max: 120, card: false }), F.text('title', 'Назва', { req: true, hint: 'Так документ видно в журналі' }), kf({ card: true }),
    F.area('text', 'Текст документа', { req: true, rows: 16, hint: 'Кожен рядок — окремий абзац. «- » на початку — нумерований пункт, «# » — розділ, «| назва | значення» — рядок таблиці. Жирний — **так**.' }), proofs(),
  ],
  validate: (f, a) => must(freeOf(a.actor).includes(f.kind), `Документ з індексом ${f.kind} ваша посада не видає.`),
  titleOf: (f) => f.title,
  body: (f) => ogpText(f.text),
});

module.exports = { SPECIAL_DOCS: [...GUARD, ...MED, ...MEDIA, ...ARMY, BLANK], freeOf };
