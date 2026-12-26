// Процесуальні документи силових фракцій: затримання, обшук, допит, кейс-файл, клопотання, постанови, плани операцій.
// Обов’язкові відомості протоколу — ст. 41 Процесуального кодексу штату NG (далі ПК).
const { F, GAP, TOP, HEADS, CMD, CORE, make, dot, self, count, kv, sec, paras, items, person, kf, proofs, orgs, faction, to, numbered, lines, H, D, when, day, now, must } = require('./faction-base');
const { points, who } = require('./text');
const { SIDES } = require('./positions');
const { money } = require('./util');
const { is } = require('./faction-staff');

const CODE = 'Процесуального кодексу штату NG';
const RIGHTS = 'До першого запитання роз’яснено права: знати підстави затримання, мовчати й не свідчити проти себе та близьких, мати адвоката, зокрема безоплатного державного, на один дзвінок до 3 хвилин і на медичну допомогу. Попереджено, що сказане може бути використане в суді (ст. 15 ПК).';
const LAWYER = [['no', 'Захисника не вимагав'], ['state', 'Викликано державного адвоката'], ['own', 'Бере участь свій адвокат'], ['refused', 'Від захисника відмовився']];
// Внутрішня безпека лише відбирає пояснення у своїх: допит — справа слідства
const ROLES = [['suspect', 'Підозрюваний'], ['witness', 'Свідок'], ['victim', 'Потерпілий'], ['staff', 'Співробітник — пояснення у службовій перевірці']];
const LAWYER_TEXT = { no: 'не вимагав', state: 'викликано державного адвоката', own: 'свій адвокат', refused: 'відмовився' };
const lawyer = (f) => kv('Захисник', [LAWYER_TEXT[f.lawyer] ?? GAP, f.lawyerName].filter(Boolean).join(': '));
const process = (def) => make({ group: 'f_case', ...def });
const place = (o = {}) => F.text('place', 'Місце', { req: true, link: 'place', ...o });
const at = (label = 'Дата й час', o = {}) => F.datetime('at', label, { req: true, link: 'at', ...o });
const articles = (o = {}) => F.text('articles', 'Кваліфікація (статті)', { req: true, link: 'article', hint: 'Напр.: ч. 1 ст. 186 КК', ...o });
const team = (label = 'Інші учасники') => F.text('team', label, { hint: 'Посади та імена через кому' });
const remarks = () => F.area('remarks', 'Зауваження учасників', { rows: 2, hint: 'Порожньо — у протоколі буде «зауважень не надійшло»' });
const seized = (label = 'Вилучено', o = {}) => F.list('seized', label, [F.text('name', 'Предмет', { req: true }), F.text('n', 'Кількість', { max: 40 }), F.text('note', 'Серійний номер, ознаки')], { maxRows: 30, ...o });
const seizedRows = (rows) => numbered((rows ?? []).map((r) => `${r.name}${r.n ? ` — ${r.n}` : ''}${r.note ? ` (${r.note})` : ''}`));
const closing = (f) => [...sec('Зауваження учасників', f.remarks ? paras(f.remarks) : 'Зауважень не надійшло.'), 'Відеозапис зберігається щонайменше 48 годин (ст. 49 ПК).'];
const officer = (a) => kv('Посадова особа', `${a.signerTitle} ${a.signerName}${a.side.mark ? `, ${a.side.name} ${a.fac.name}` : `, ${a.fac.name}`}`);
const years = (s) => Math.max(0, ...[...String(s ?? '').matchAll(/(\d+)\s*(?:рок|рік|р\.)/giu)].map((m) => Number(m[1])));

const GROUNDS = ['Під час вчинення правопорушення', 'Одразу після вчинення, за слідами', 'Особа в розшуку, за орієнтуванням', 'Судовий ордер «ОРД-АРЕШТ»', 'Судовий ордер «ОРД-ІМУНІТЕТ»', 'Постанова прокурора про привід'];
const WARRANTS = [
  ['АРЕШТ', 'ОРД-АРЕШТ — затримання та взяття під варту'], ['ОБШУК', 'ОРД-ОБШУК — обшук приміщення чи транспорту'], ['ВИЛУЧЕННЯ', 'ОРД-ВИЛУЧЕННЯ — вилучення предметів, документів'],
  ['БЛОКУВАННЯ', 'ОРД-БЛОКУВАННЯ — блокування рахунків, 3–7 діб'], ['ІМУНІТЕТ', 'ОРД-ІМУНІТЕТ — призупинення недоторканності'], ['РЕЙД', 'ОРД-РЕЙД — рейд проти кримінальної організації'],
];
const RULINGS = [
  ['open', 'Початок розслідування, реєстрація кейс-файлу'], ['wanted', 'Оголошення в розшук'], ['cover', 'Оперативне впровадження'], ['block', 'Невідкладне блокування рахунків (до 48 год)'], ['term', 'Продовження строку розслідування'], ['close', 'Закриття кейс-файлу'], ['other', 'Інше'],
];
const RULING_LAW = { open: 'статті 39 Закону штату NG «Про державні документи»', wanted: `статей 38 та 39 ${CODE}`, cover: `статті 34.1 ${CODE}`, block: `статті 22.1 ${CODE}`, term: 'статті 4.2-1 Закону штату NG «Про Державне Бюро Розслідувань (ДБР)»', close: `статті 41 ${CODE}` };

const CASE_DOCS = [
  process({
    key: 'p_detain', title: 'Протокол затримання', in: ['patrol', 'inv'], law: 'ст. 15, 16, 41 Процесуального кодексу',
    heading: () => ['ПРОТОКОЛ', 'затримання'],
    fields: [
      at('Коли фактично обмежено свободу', { card: 'Затримано о' }), place(), person('Кого затримано'),
      F.sel('status', 'Хто це', [['civil', 'Цивільна особа'], ['state', 'Співробітник державного органу'], ['immune', 'Особа з недоторканністю']], { req: true, value: 'civil' }), F.text('org', 'Орган і посада', { req: true, showIf: { k: 'status', v: ['state', 'immune'] } }), F.text('prosecutor', 'Викликаний прокурор', { showIf: { k: 'status', v: ['state', 'immune'] } }),
      articles(), F.sel('ground', 'Підстава', GROUNDS, { req: true, data: true }), F.area('facts', 'Обставини', { req: true, rows: 5, link: 'summary' }), F.text('force', 'Застосована сила та спецзасоби', { hint: 'Порожньо — не застосовувалися', card: 'Сила та спецзасоби' }), seized('Вилучено під час поверхневого огляду', { card: 'Вилучено' }),
      F.bool('rights', 'Права роз’яснено до першого запитання (ст. 15)', { req: true, card: 'Права роз’яснено' }), F.sel('lawyer', 'Захисник', LAWYER, { req: true, value: 'no' }), F.text('lawyerName', 'Ім’я захисника', { showIf: { k: 'lawyer', v: ['state', 'own'] } }), F.bool('call', 'Надано телефонний дзвінок'), F.bool('medic', 'Надано медичну допомогу'),
      F.text('to', 'Куди доставлено', { req: true, value: 'КПЗ/ІТТ' }),
      F.sel('decision', 'Рішення', [['fast', 'Скорочене провадження: призначено покарання'], ['warrant', 'Клопотання про «ОРД-АРЕШТ»'], ['hand', 'Передати іншому органу'], ['release', 'Звільнити']], { req: true }), F.text('term', 'Покарання', { req: true, showIf: { k: 'decision', v: 'fast' }, hint: 'Напр.: позбавлення волі строком 4 роки' }), F.text('handTo', 'Кому передати', { req: true, suggest: orgs, showIf: { k: 'decision', v: 'hand' } }),
      team(), remarks(), proofs(),
    ],
    validate: (f) => {
      must(f.at < now() + H, 'Час затримання — у майбутньому.');
      must(f.status === 'civil' || f.prosecutor, 'Затримання співробітника державного органу чи особи з недоторканністю: обов’язково викликається прокурор (ст. 16, 16.2 ПК). Вкажіть, кого викликано.');
      if (f.status === 'immune') must(/ІМУНІТЕТ|Під час вчинення/.test(f.ground), 'Особу з недоторканністю затримують за «ОРД-ІМУНІТЕТ» або на місці злочину проти життя чи здоров’я (ст. 16.2 ПК).');
      if (f.decision !== 'fast') return;
      must(years(f.term) <= 9, 'У скороченому провадженні — не більше 9 років (ст. 16 ПК).');
      must(years(f.term) <= 6 || /особливо тяжк|сукупн/i.test(`${f.facts} ${f.term}`), 'Понад 6 років — лише за особливо тяжкий злочин або сукупність двох і більше тяжких (ст. 16 ПК). Зазначте це в обставинах.');
    },
    titleOf: (f) => f.person.name,
    body: (f, a) => [
      `${self(a)}, відповідно до статей 15, 16 та 41 ${CODE} склав цей протокол.`,
      ...sec('Затримання', kv('Дата й час', when(f.at)), kv('Місце', f.place), kv('Затримано', who(f.person)), kv('Статус', f.status === 'civil' ? null : `${a.optLabel('status', f.status).toLowerCase()}: ${f.org || GAP}`), kv('Кваліфікація', f.articles), kv('Підстава', f.ground), kv('Учасники', f.team)),
      ...sec('Обставини', paras(f.facts), kv('Сила та спецзасоби', f.force || 'не застосовувалися')),
      ...sec('Права затриманого', RIGHTS, lawyer(f), kv('Телефонний дзвінок', f.call ? 'надано' : 'вимоги не було'), f.medic ? kv('Медична допомога', 'надано') : null, kv('Прокурор', f.prosecutor)),
      ...sec('Вилучено', seizedRows(f.seized)),
      ...sec('Рішення', kv('Доставлено', f.to), { fast: `Скорочене провадження (ст. 16 ПК): ${dot(f.term || GAP)} Постанову можна оскаржити до суду протягом 24 годин з моменту оголошення.`, warrant: 'Підготувати клопотання про «ОРД-АРЕШТ». Строк затримання — 60 хвилин процесуального часу (ст. 16 ПК).', hand: `Передати затриманого: ${dot(f.handTo || GAP)}`, release: 'Особу звільнити.' }[f.decision] ?? null),
      ...closing(f),
    ],
  }),

  process({
    key: 'p_search', title: 'Протокол огляду або обшуку', in: ['patrol', 'inv'], law: 'ст. 17–21, 41 Процесуального кодексу',
    heading: (f) => ['ПРОТОКОЛ', { check: 'поверхневої перевірки', person: 'особистого обшуку', car: 'обшуку транспортного засобу', place: 'обшуку приміщення', scene: 'огляду місця події' }[f.kind] ?? 'обшуку'],
    fields: [
      F.sel('kind', 'Що проведено', [['check', 'Поверхнева перевірка на місці (ст. 17)'], ['person', 'Особистий обшук (ст. 18)'], ['car', 'Обшук транспортного засобу (ст. 19)'], ['place', 'Обшук приміщення (ст. 20)'], ['scene', 'Огляд місця події']], { req: true }),
      at(), place(), F.citizen('person', 'Особа', { req: true, link: 'person', showIf: is('check', 'person', 'car') }), F.citizen('owner', 'Власник або користувач', { passport: false, showIf: is('place') }), F.text('object', 'Що обшукано', { req: true, showIf: is('car', 'place'), hint: 'Модель і номерний знак або адреса' }), kf(),
      F.text('ord', 'Ордер', { hint: 'Напр.: ОРД-ОБШУК-004', showIf: is('person', 'car', 'place') }), F.sel('urgent', 'Невідкладний випадок (без ордера)', [['save', 'Врятування життя людей або майна'], ['chase', 'Безпосереднє переслідування підозрюваного']], { showIf: is('place') }), F.text('ground', 'Підстава', { req: true, hint: 'Чому проведено' }),
      F.area('facts', 'Хід і результат', { req: true, rows: 5 }), seized(), team(), remarks(), proofs(),
    ],
    validate: (f) => {
      if (f.kind === 'place') must(f.ord || f.urgent, 'Приміщення обшукують за ордером суду. Без ордера — лише невідкладний випадок із негайним повідомленням прокурора (ст. 20 ПК).');
      if (f.kind === 'person') must(f.ord || !/вулиц|дорог|шосе|зупинк/i.test(f.place), 'Повний особистий обшук на вулиці заборонено: лише в службовому приміщенні або за ордером (ст. 18 ПК).');
    },
    titleOf: (f, a) => f.object || f.person?.name || f.place || a.optLabel('kind', f.kind),
    body: (f, a) => [
      `${self(a)}, відповідно до статей 17–21 та 41 ${CODE} склав цей протокол.`,
      ...sec('Відомості', kv('Дата й час', when(f.at)), kv('Місце', f.place), kv('Особа', f.person ? who(f.person) : null), kv('Власник', f.owner ? who(f.owner) : null), kv('Об’єкт', f.object), kv('Справа', f.kf), kv('Підстава', f.ground), kv('Ордер', f.ord), f.urgent ? kv('Невідкладний випадок', `${a.optLabel('urgent', f.urgent).toLowerCase()}; прокурора повідомлено`) : null, kv('Учасники', f.team)),
      ...sec('Хід і результат', paras(f.facts)), ...sec('Вилучено', (f.seized ?? []).length ? seizedRows(f.seized) : 'Предметів не вилучено.'), ...closing(f),
    ],
  }),

  process({
    key: 'p_talk', title: 'Протокол допиту', in: ['patrol', 'inv', 'ib'], law: 'ст. 16, 23, 24, 41 Процесуального кодексу (до 30 хвилин)',
    heading: (f) => ['ПРОТОКОЛ', f.role === 'staff' ? 'надання пояснень' : 'допиту'],
    fields: [
      F.sel('role', 'Кого допитано', ROLES, { req: true, allow: (eff, me) => ROLES.map(([v]) => v).filter((v) => v === 'staff' || ['patrol', 'inv'].some((t) => SIDES[me?.side]?.tags.includes(t))) }), person('Ім’я'), kf(), articles({ req: false, showIf: { k: 'role', v: 'suspect' } }),
      F.datetime('from', 'Початок', { req: true }), F.datetime('till', 'Кінець', { req: true }), place({ value: 'Кімната допиту' }), F.bool('rights', 'Статус і права роз’яснено', { req: true }), F.sel('lawyer', 'Захисник', LAWYER, { req: true, value: 'no', showIf: { k: 'role', v: ['suspect', 'witness', 'victim'] } }), F.text('lawyerName', 'Ім’я захисника', { showIf: { k: 'lawyer', v: ['state', 'own'] } }),
      F.list('rows', 'Запитання й відповіді', [F.text('q', 'Запитання', { req: true }), F.area('a', 'Відповідь', { req: true, rows: 2 })], { req: true, maxRows: 40 }), team(), F.bool('read', 'З протоколом ознайомлено', { value: true }), remarks(), proofs(),
    ],
    validate: (f) => {
      must(f.till > f.from, 'Кінець допиту раніше за початок.');
      must(f.role !== 'suspect' || f.till - f.from <= 30 * 60 * 1000, 'Допит підозрюваного — до 30 хвилин (ст. 16 ПК).');
    },
    titleOf: (f) => f.person.name,
    body: (f, a) => [
      `${self(a)}, відповідно до ${f.role === 'staff' ? 'статті 26 Трудового кодексу штату NG' : `статей 23, 24 та 41 ${CODE}`} склав цей протокол.`,
      ...sec('Відомості', kv('Час', `${when(f.from)} — ${when(f.till).slice(-5)}`), kv('Місце', f.place), kv(a.optLabel('role', f.role).split(' — ')[0] || 'Особа', who(f.person)), kv('Кваліфікація', f.articles), kv('Справа', f.kf), f.role === 'staff' ? null : lawyer(f), kv('Учасники', f.team)),
      f.role === 'staff' ? 'Повідомлено, з якої причини проводиться перевірка. Роз’яснено право пояснити обставини, подати матеріали та ознайомитися з протоколом.'
        : 'Повідомлено про статус у процесуальній дії. Роз’яснено право на адвоката, право не свідчити проти себе, заявляти клопотання, вимагати фіксації та ознайомитися з протоколом (ст. 24 ПК).',
      ...sec('Запитання й відповіді', numbered(f.rows.map((r) => `**${r.q}** — ${r.a}`))), f.read ? 'З протоколом ознайомлено, відповіді записано правильно.' : null, ...closing(f),
    ],
  }),

  process({
    key: 'p_hand', title: 'Акт передачі затриманого', in: ['patrol', 'inv', 'swat', 'convoy'], law: 'ст. 15, 16.2 Процесуального кодексу',
    heading: () => ['АКТ', 'передачі затриманого'],
    fields: [person('Кого передано'), at(), place(), F.text('org', 'Кому: орган', { req: true, suggest: orgs, card: 'Кому' }), F.text('taker', 'Хто прийняв', { req: true, hint: 'Посада та ім’я' }), articles({ req: false }), kf(), F.text('basis', 'Підстава', { req: true, suggest: ['Силову фазу завершено', 'Протокол затримання', 'Постанова прокурора', 'Ордер «ОРД-АРЕШТ»', 'Вирок суду'] }), F.text('state', 'Стан здоров’я', { req: true, value: 'Скарг немає, видимих ушкоджень немає' }), F.checks('papers', 'Разом передано', ['Протокол затримання', 'Відеозапис', 'Вилучені предмети', 'Матеріали кейс-файлу', 'Особисті речі'], { data: true }), seized('Перелік переданих предметів', { card: 'Предмети' }), F.text('note', 'Примітка'), proofs()],
    titleOf: (f) => `${f.person.name} — ${f.org}`,
    body: (f, a) => [
      ...sec('Передача', kv('Затриманий', who(f.person)), kv('Дата й час', when(f.at)), kv('Місце', f.place), kv('Передав', `${a.signerTitle} ${a.signerName}, ${a.side.mark ? `${a.side.name} ` : ''}${a.fac.name}`), kv('Прийняв', `${f.taker}, ${f.org}`), kv('Кваліфікація', f.articles), kv('Справа', f.kf), kv('Підстава', f.basis), kv('Стан здоров’я', f.state)),
      ...sec('Разом передано', (f.papers ?? []).length ? `${f.papers.join(', ')}.` : null, seizedRows(f.seized)), f.note ? dot(f.note) : null,
      a.side.tags.includes('swat') ? 'Силову фазу завершено. Подальші процесуальні дії, роз’яснення прав і протокол затримання — за органом, що прийняв (ст. 15 ПК).' : 'Відповідальність за тримання та права затриманого переходить до органу, що прийняв.',
    ],
  }),

  process({
    key: 'kf', index: 'КФ', title: 'Кейс-файл', in: ['inv'], law: 'ст. 39 Закону про державні документи (індекс «КФ»)', main: true,
    heading: () => ['КРИМІНАЛЬНИЙ КЕЙС-ФАЙЛ'],
    fields: [
      F.text('title', 'Назва або суть справи', { req: true, link: 'title' }), F.area('source', 'Підстава та джерело', { req: true, rows: 2, link: 'source', hint: 'Заява, рапорт, орієнтування, власне виявлення' }), articles(), F.text('lead', 'Ведучий слідчий', { hint: 'Порожньо — ви' }), team('Учасники розслідування'),
      F.list('people', 'Фігуранти', [F.citizen('person', 'Ім’я', { req: true, passport: false }), F.text('role', 'Роль', { suggest: ['Підозрюваний', 'Організатор', 'Співучасник', 'Свідок', 'Потерпілий'] })], { maxRows: 30 }),
      F.area('group', 'Відомості про угруповання або організацію', { rows: 3, card: 'Угруповання' }), F.area('facts', 'Опис протиправної діяльності', { req: true, rows: 6, link: 'summary', card: 'Діяльність' }), F.area('evidence', 'Докази (кожен — з нового рядка)', { req: true, rows: 4 }), F.area('chrono', 'Хронологія (дата — подія, кожна з нового рядка)', { rows: 4 }), F.area('result', 'Висновки', { req: true, rows: 3 }), F.area('next', 'Подальші дії (кожна — з нового рядка)', { rows: 3 }), proofs(),
    ],
    titleOf: (f) => f.title,
    body: (f, a) => {
      let n = 0;
      const part = (name, ...rows) => { const s = sec(name, ...rows); if (s.length) s[0] = `# ${n += 1}. ${name}`; return s; };
      return [
        kv('Орган', `${a.side.full}, ${a.fac.name}`), kv('Кваліфікація', f.articles), kv('Ведучий слідчий', f.lead || `${a.signerTitle} ${a.signerName}`), kv('Учасники', f.team),
        ...part('Підстава та джерело', paras(f.source)), ...part('Фігуранти', (f.people ?? []).map((r) => kv(who(r.person), r.role || 'фігурант'))), ...part('Відомості про угруповання', paras(f.group)), ...part('Опис протиправної діяльності', paras(f.facts)),
        ...part('Докази', items(f.evidence)), ...part('Хронологія розслідування', lines(f.chrono).map((x) => { const m = x.match(/^(.{3,40}?)\s+[—–-]\s+(.+)$/); return m ? kv(m[1], m[2]) : `• ${x}`; })), ...part('Висновки', paras(f.result)), ...part('Подальші дії', items(f.next)),
      ];
    },
  }),

  process({
    key: 'p_motion', title: 'Клопотання про судовий ордер', in: ['inv', 'eco'], law: 'ст. 28–30 Процесуального кодексу',
    lawOf: (me) => (faction(me) === 'dbr' ? 'ст. 28–30, 47.1 ПК: ДБР подає безпосередньо до суду' : 'ст. 28–30 ПК: спершу погоджує прокурор, далі — до суду'),
    heading: () => ['КЛОПОТАННЯ', 'про видачу судового ордера'],
    fields: [
      F.sel('kind', 'Який ордер', WARRANTS, { req: true, allow: (eff, me) => WARRANTS.map(([v]) => v).filter((v) => (v === 'БЛОКУВАННЯ' ? ['sbu', 'dbr'] : v === 'ІМУНІТЕТ' ? ['dbr'] : v === 'РЕЙД' ? ['npu', 'sbu'] : ['npu', 'sbu', 'dbr']).includes(faction(me))) }),
      kf({ req: true }), F.citizen('person', 'Щодо кого', { req: true, link: 'person', passport: false }), articles(), F.text('object', 'Об’єкт', { hint: 'Адреса, транспорт, рахунок або територія' }), F.area('facts', 'Обґрунтування', { req: true, rows: 5, link: 'summary' }), F.area('evidence', 'Докази (кожен — з нового рядка)', { req: true, rows: 3 }), F.area('scope', 'Межі дозволених дій', { req: true, rows: 2 }), F.text('term', 'Строк дії', { req: true, value: '24 години' }), proofs(),
    ],
    validate: (f) => must(f.kind === 'АРЕШТ' || f.kind === 'ІМУНІТЕТ' || f.object, 'Вкажіть об’єкт, щодо якого потрібен ордер (ст. 30 ПК).'),
    titleOf: (f) => `ОРД-${f.kind || GAP}: ${f.person.name}`,
    body: (f, a) => [
      kv('Кому', a.fac.name === 'ДБР' ? (f.kind === 'ІМУНІТЕТ' ? 'Суддя Апеляційного суду штату NG' : 'Суддя Суду першої інстанції штату NG') : f.kind === 'РЕЙД' ? 'Генеральний прокурор штату NG або заступник — для постанови «ПОСТ-РД», далі до суду' : 'Черговий прокурор Офісу Генерального прокурора — для погодження та подання до суду'),
      `${self(a)}, на підставі матеріалів ${f.kf || GAP}, відповідно до статей 28–30 ${CODE} **прошу видати ордер «ОРД-${f.kind || GAP}»:**`,
      kv('Щодо кого', who(f.person)), kv('Кваліфікація', f.articles), kv('Об’єкт', f.object), kv('Межі дій', f.scope), kv('Строк дії', f.term), ...sec('Обґрунтування', paras(f.facts)), ...sec('Докази', items(f.evidence)),
    ],
  }),

  process({
    key: 'p_ruling', index: 'ПОСТ', title: 'Постанова слідчого органу', in: ['inv', 'eco', 'npu_lead', 'sbu_lead', 'dbr_lead'], by: HEADS, law: 'ст. 54 Закону про державні документи (індекс «ПОСТ»); ст. 22.1, 34.1, 38–39 Процесуального кодексу',
    heading: () => ['ПОСТАНОВА'],
    fields: [
      F.sel('kind', 'Про що', RULINGS, { req: true, allow: (eff, me) => RULINGS.map(([v]) => v).filter((v) => (v === 'block' ? ['sbu', 'dbr'].includes(faction(me)) : v !== 'term' || faction(me) === 'dbr')) }), F.text('subject', 'Назва', { req: true, showIf: is('other'), hint: 'Про …' }),
      kf({ req: true }), F.citizen('person', 'Щодо кого', { link: 'person', passport: false }), articles({ req: false }), F.area('facts', 'Встановлено', { req: true, rows: 4, link: 'summary' }),
      F.text('agent', 'Хто працює під прикриттям', { req: true, showIf: is('cover'), hint: 'Позивний або номер жетона' }), F.text('account', 'Рахунки та картки', { req: true, showIf: is('block') }), F.text('prosecutor', 'Погодив прокурор', { showIf: is('block'), hint: 'Для СБУ — обов’язково' }), F.num('days', 'Новий строк від реєстрації, днів', { req: true, min: 8, max: 30, value: 14, showIf: is('term'), card: 'Новий строк, днів' }),
      F.area('extra', 'Додаткові пункти (кожен — з нового рядка)', { rows: 3, optionalIf: (out) => out.kind !== 'other', req: true }), proofs(),
    ],
    validate: (f, a) => {
      if (f.kind === 'cover') must(a.kind === 'chief', 'Оперативне впровадження починається за постановою керівника органу: Генерала поліції, Голови СБУ чи Директора ДБР (ст. 34.1 ПК).');
      if (f.kind === 'block' && a.fac.name === 'ДБР') must(TOP.includes(a.kind), 'У ДБР рахунки невідкладно блокує Директор або його заступник (ст. 22.1 ПК).');
      if (f.kind === 'block' && a.fac.name === 'СБУ') must(f.prosecutor, 'Постанову СБУ про блокування погоджує прокурор (ст. 22.1 ПК) — вкажіть, хто погодив.');
      if (f.kind === 'term') must(f.days <= 14 || a.kind === 'chief', 'До 14 днів строк продовжує керівник слідства, до 30 — Директор ДБР (ст. 4.2-1 Закону про ДБР).');
    },
    titleOf: (f) => (f.kind === 'other' ? f.subject : { open: 'Про початок розслідування', wanted: 'Про оголошення в розшук', cover: 'Про оперативне впровадження', block: 'Про блокування рахунків', term: 'Про продовження строку розслідування', close: 'Про закриття кейс-файлу' }[f.kind]) || 'Постанова',
    body: (f, a) => {
      const name = f.person?.name ? who(f.person) : null;
      return [
        kv('Справа', f.kf), kv('Щодо', name), kv('Кваліфікація', f.articles), ...sec('Встановлено', paras(f.facts)),
        `${self(a)}, відповідно до ${RULING_LAW[f.kind] ?? CODE} **постановляю:**`,
        ...numbered([
          ...({
            open: [`Розпочати розслідування та зареєструвати кейс-файл ${f.kf || GAP}.`, a.fac.name === 'ДБР' ? 'Строк розслідування — до 7 календарних днів (ст. 4.2-1 Закону про ДБР).' : 'Матеріали збирати з дотриманням вимог Процесуального кодексу.'],
            wanted: [`Оголосити в розшук ${name ?? GAP}.`, 'Направити орієнтування всім нарядам і внести відомості до бази даних правопорядку.'],
            cover: [`Дозволити оперативне впровадження: ${f.agent || GAP}.`, 'Провокувати на злочин, чинити насильство та посягати на життя заборонено.', a.fac.name === 'ДБР' ? 'Захід проводиться автономно, без повідомлення прокуратури.' : 'Повідомити прокуратуру протягом 24 годин.', 'Аудіо-, відео- та фотоматеріали долучити до кейс-файлу.'],
            block: [`Заблокувати видаткові операції: ${f.account || GAP}. Строк — до 48 годин, до ${when(now() + 48 * H)}.`, ...(f.prosecutor ? [`Погоджено прокурором: ${f.prosecutor}.`] : []), 'У цей строк отримати «ОРД-БЛОКУВАННЯ» або зняти блокування.', 'Копію вручити власникові на його вимогу. Блокування можна оскаржити до суду протягом 48 годин.'],
            term: [`Продовжити строк розслідування за ${f.kf || GAP} до ${count(f.days ?? 14)} календарних днів від реєстрації.`, 'Письмово повідомити заявника.'],
            close: [`Закрити кейс-файл ${f.kf || GAP}.`, 'Матеріали передати до архіву.'],
          }[f.kind] ?? []), ...lines(f.extra),
        ]),
      ];
    },
  }),

  process({
    key: 'p_sp', index: 'ПОСТ', sub: () => 'СП', title: 'Постанова про спеціальну операцію', in: ['dbr_lead'], by: TOP, law: 'ст. 47.1 Процесуального кодексу; індекс «ПОСТ-СП»',
    heading: () => ['ПОСТАНОВА', 'про проведення спеціальної операції'],
    fields: [kf({ req: true }), F.area('facts', 'Підстави', { req: true, rows: 4, link: 'summary' }), F.text('org', 'Щодо якого органу', { req: true, suggest: orgs }), F.area('people', 'Фігуранти (кожен — з нового рядка)', { rows: 3 }), at('Початок операції', { link: undefined }), place(), F.text('lead', 'Керівник операції', { req: true }), F.area('points', 'Дозволяю та доручаю (кожен пункт — з нового рядка)', { req: true, rows: 5 })],
    validate: (f) => must(f.at > now() - D, 'Початок операції вже минув.'),
    titleOf: (f) => `Посадові особи: ${f.org}`,
    body: (f, a) => [
      kv('Справа', f.kf), kv('Орган', f.org), kv('Початок', when(f.at)), kv('Місце', f.place), kv('Керівник операції', f.lead), ...sec('Підстави', paras(f.facts)), ...sec('Фігуранти', items(f.people)),
      `${self(a)}, відповідно до статті 47.1 ${CODE} **постановляю:**`,
      ...numbered(['Провести спеціальну операцію.', ...lines(f.points), 'Затриманим негайно оголосити статті, роз’яснити права та забезпечити адвоката; після затримання державного службовця викликати чергового прокурора.', 'Приватне житло та особистий транспорт обшукувати лише за «ОРД-ОБШУК», осіб із недоторканністю — лише за «ОРД-ІМУНІТЕТ».']),
    ],
  }),

  process({
    key: 'p_charge', index: 'ОБВ', title: 'Обвинувальний акт ДБР', in: ['dbr_lead'], by: TOP, restricted: false, law: 'ст. 41, 54 Закону про державні документи; ст. 18.1 Закону про судоустрій',
    heading: () => ['ОБВИНУВАЛЬНИЙ АКТ'],
    fields: [
      F.sel('court', 'До якого суду', [['first', 'Суд першої інстанції'], ['appeal', 'Апеляційний суд (особи з недоторканністю)']], { req: true, value: 'first' }), kf({ req: true }),
      F.list('people', 'Обвинувачені', [F.citizen('person', 'Ім’я', { req: true }), F.text('post', 'Посада'), F.text('articles', 'Статті КК', { req: true })], { req: true, maxRows: 12 }), F.area('facts', 'Встановлені обставини', { req: true, rows: 6, link: 'summary' }), F.area('evidence', 'Докази (кожен — з нового рядка)', { req: true, rows: 4 }), F.area('ask', 'Прошу суд (кожен пункт — з нового рядка)', { req: true, rows: 4 }), F.text('rep', 'Представник ДБР у суді', { req: true, hint: 'Посада та ім’я: участь обов’язкова (ст. 18.1)' }),
    ],
    titleOf: (f) => f.people.map((r) => r.person?.name ?? GAP).join(', '),
    body: (f, a) => [
      kv('Кому', f.court === 'appeal' ? 'Апеляційний суд штату NG' : 'Суд першої інстанції штату NG'), kv('Справа', f.kf), ...sec('Обвинувачені', f.people.map((r) => kv(who(r.person?.name ? r.person : { name: GAP }), [r.post, r.articles].filter(Boolean).join('; ')))),
      ...sec('Встановлено', paras(f.facts)), ...sec('Докази', items(f.evidence)), `${self(a)}, затверджую результати досудового розслідування та **прошу суд:**`, ...points(f.ask), kv('Обвинувачення підтримує', f.rep),
    ],
  }),

  process({
    key: 'p_plan', index: 'СП', sub: (f) => (f.kind === 'raid' ? 'РД' : null), title: 'План операції', in: ['swat', 'inv'], by: CMD, law: 'ст. 54 Закону про державні документи (індекси «СП», «РД»); ст. 47 Процесуального кодексу',
    heading: (f) => ['ПЛАН', { raid: 'проведення рейду', storm: 'штурмової операції', guard: 'охорони та супроводу', riot: 'дій під час заворушень' }[f.kind] ?? 'спеціальної операції'],
    fields: [
      F.sel('kind', 'Вид', [['op', 'Спеціальна операція'], ['storm', 'Штурм, звільнення заручників'], ['raid', 'Рейд проти кримінальної організації'], ['guard', 'Охорона заходу, супровід'], ['riot', 'Придушення заворушень']], { req: true }), F.text('title', 'Назва', { req: true, link: 'title' }), at('Початок'), place(), kf(), F.text('basis', 'Підстава', { req: true, hint: 'Ордер, постанова, наказ або виклик' }),
      F.area('goal', 'Мета', { req: true, rows: 2, link: 'summary' }), F.text('lead', 'Керівник операції', { hint: 'Порожньо — ви' }), F.list('groups', 'Групи', [F.text('name', 'Група', { req: true, suggest: ['Штурмова', 'Прикриття', 'Оточення', 'Снайперська', 'Резерв', 'Медики', 'Конвой'] }), F.text('who', 'Склад'), F.text('task', 'Завдання', { req: true })], { req: true, maxRows: 12 }),
      F.area('steps', 'Порядок дій (кожен крок — з нового рядка)', { req: true, rows: 6 }), F.text('radio', 'Зв’язок і позивні'), F.area('risk', 'Якщо обстановка зміниться', { rows: 2 }), F.text('after', 'Кому передають затриманих', { suggest: orgs }),
    ],
    validate: (f) => {
      if (f.kind === 'raid') must(/ОРД-РЕЙД/i.test(f.basis), 'Рейд — лише за ордером «ОРД-РЕЙД»: кейс-файл → «ПОСТ-РД» → ордер (ст. 47 ПК). Вкажіть його номер у підставі.');
    },
    titleOf: (f) => f.title,
    body: (f, a) => [
      ...sec('Загальне', kv('Початок', when(f.at)), kv('Місце', f.place), kv('Підстава', f.basis), kv('Справа', f.kf), kv('Керівник', f.lead || `${a.signerTitle} ${a.signerName}`), kv('Зв’язок', f.radio)), ...sec('Мета', paras(f.goal)),
      ...sec('Групи', f.groups.map((r) => kv(r.name, [r.who, r.task].filter(Boolean).join(' — ')))), ...sec('Порядок дій', items(f.steps)), ...sec('Якщо обстановка зміниться', paras(f.risk)), ...sec('Після операції', f.after ? `Затриманих передати: ${dot(f.after)}` : null, 'Записи боді-камер зберегти щонайменше 48 годин.'),
    ],
  }),

  process({
    key: 'p_result', title: 'Рапорт про результати операції', in: ['swat', 'inv'], law: 'ст. 38 Закону про державні документи',
    heading: () => ['РАПОРТ', 'про результати операції'],
    fields: [
      to(), F.text('title', 'Операція', { req: true, link: 'title' }), F.text('plan', 'План або наказ', { max: 60, hint: 'Напр.: СП-КОРД-003' }), at(), place(), team('Склад групи'), F.area('facts', 'Перебіг і результат', { req: true, rows: 6 }), F.list('people', 'Затримані', [F.citizen('person', 'Ім’я', { req: true, passport: false }), F.text('to', 'Кому передано')], { maxRows: 20 }), seized(), F.text('loss', 'Втрати, поранені', { value: 'Немає' }), proofs(),
    ],
    titleOf: (f) => f.title,
    body: (f, a) => [
      kv('Кому', f.to), officer(a), ...sec('Операція', kv('Назва', f.title), kv('План', f.plan), kv('Дата й час', when(f.at)), kv('Місце', f.place), kv('Склад групи', f.team)), ...sec('Перебіг і результат', paras(f.facts)),
      ...sec('Затримані', (f.people ?? []).map((r) => kv(who(r.person), r.to ? `передано: ${r.to}` : 'затримано'))), ...sec('Вилучено', seizedRows(f.seized)), kv('Втрати, поранені', f.loss),
    ],
  }),

  process({
    key: 'p_wanted', title: 'Орієнтування на розшук', in: ['patrol', 'inv'], law: 'ст. 38–39 Процесуального кодексу',
    heading: () => ['ОРІЄНТУВАННЯ', 'на розшук та затримання особи'],
    fields: [
      F.citizen('person', 'Кого розшукують', { req: true, link: 'person', passport: false }), articles(), F.area('ground', 'Підстава розшуку', { req: true, rows: 2, link: 'summary' }), F.area('look', 'Прикмети', { req: true, rows: 3, hint: 'Зріст, одяг, маска, особливі прикмети' }), F.text('car', 'Транспорт'), F.text('seen', 'Де бачили востаннє'),
      F.sel('danger', 'Застереження', [['armed', 'Може бути озброєний, особливо небезпечний'], ['resist', 'Може чинити опір'], ['calm', 'Без особливих застережень']], { req: true }), kf(), F.text('contact', 'Кому повідомити', { req: true, hint: 'Посада, ім’я або позивний' }), proofs(),
    ],
    titleOf: (f) => f.person.name,
    body: (f, a) => [
      ...sec('Особа', kv('Ім’я', who(f.person)), kv('Кваліфікація', f.articles), kv('Справа', f.kf)), ...sec('Прикмети', paras(f.look), kv('Транспорт', f.car), kv('Востаннє бачили', f.seen)), ...sec('Підстава розшуку', paras(f.ground)),
      ...sec('Дії наряду', f.danger ? `**${a.optLabel('danger', f.danger)}.**` : null, 'Під час виявлення затримати з дотриманням статті 15 Процесуального кодексу, роз’яснити права, доставити до найближчого КПЗ/ІТТ.', kv('Повідомити', f.contact)),
    ],
  }),

  process({
    key: 'p_admin', title: 'Протокол про адміністративне правопорушення', in: ['patrol'], only: ['npu'], law: 'Адміністративний кодекс штату NG; ст. 41 Процесуального кодексу',
    heading: () => ['ПРОТОКОЛ', 'про адміністративне правопорушення'],
    fields: [at(), place(), person('Порушник'), F.text('articles', 'Стаття Адміністративного кодексу', { req: true, link: 'article', card: 'Стаття АК' }), F.text('car', 'Транспорт', { hint: 'Модель і номерний знак' }), F.area('facts', 'Суть правопорушення', { req: true, rows: 4, link: 'summary' }), F.area('said', 'Пояснення порушника', { rows: 2 }), F.money('fine', 'Штраф', { min: 1 }), F.text('other', 'Інше рішення', { hint: 'Попередження, евакуація, вилучення прав' }), remarks(), proofs()],
    validate: (f) => must(f.fine || f.other, 'Вкажіть штраф або інше рішення.'),
    titleOf: (f) => `${f.person.name}: ${f.articles}`,
    body: (f, a) => [
      `${self(a)}, склав цей протокол.`, ...sec('Відомості', kv('Дата й час', when(f.at)), kv('Місце', f.place), kv('Порушник', who(f.person)), kv('Транспорт', f.car), kv('Норма', f.articles)), ...sec('Суть правопорушення', paras(f.facts)), ...sec('Пояснення порушника', paras(f.said)),
      ...sec('Рішення', f.fine ? kv('Штраф', money(f.fine)) : null, kv('Інше', f.other)), ...closing(f),
    ],
  }),
];

module.exports = { CASE_DOCS, CODE, at, place, articles, seized, seizedRows, officer, remarks };
