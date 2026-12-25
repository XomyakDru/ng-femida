// Накази, кадрові акти, рапорти, навчання та внутрішня безпека фракцій. Норми — внутрішні статути та Трудовий кодекс штату NG.
const {
  F, GAP, TOP, HEADS, CMD, CORE, ANY, FACTIONS, make, cap, dot, self, days, count, kv, sec, paras, items, person, kf, proofs, orgs, faction, rank, unit, unitName, to, numbered, lines, H, D, when, day, now, must,
} = require('./faction-base');
const { points, who, inForce } = require('./text');
const { SIDES, POS } = require('./positions');
const { money } = require('./util');
const { everyone, names, roll, more } = require('./personnel');

// ───────── посилання на статут органу ─────────
const short = (s) => s.replace(/(^|\s)(?:пунктів|пункту)(?=\s)/g, '$1п.').replace(/(^|\s)(?:статей|статті)(?=\s)/g, '$1ст.').replace(/(^|\s)(?:розділів|розділу)(?=\s)/g, '$1розд.');
const refOf = (me, k) => FACTIONS[faction(me)].refs[k];
/** Рядок під назвою виду в каталозі: норма саме цього органу. */
const lawBy = (k, rest = '') => (me) => `${cap(short(refOf(me, k)))}${rest ? `; ${rest}` : ''}`;
const STATUTE = 'Внутрішній статут органу';
const LABOR = 'Трудового кодексу штату NG';
const suggest = (k) => (me) => FACTIONS[faction(me)][k] ?? [];
const worker = (a) => (a.fac.soldier ? 'Військовослужбовець' : a.fac.civil ? 'Працівник' : 'Співробітник');
const post = (k, u) => (!k ? GAP : POS[k]?.of && SIDES[u]?.mark ? `${POS[k].of} ${SIDES[u].gen}` : POS[k]?.title ?? GAP);
const notSelf = (f, a, text) => must(!f.person || f.person.name !== a.signerName, text);
const reason = (t) => (t ? `Підстава: ${dot(t)}` : null);
const span = (from, till) => Math.round((till - from) / D) + 1;

// ───────── кадрові акти ─────────
const MODE = { order: ['НАКАЗ', 'наказую'], decision: ['РІШЕННЯ', 'вирішую'], ask: ['ПОДАННЯ', 'прошу'] };
/**
 * Керівник органу та його заступник видають наказ. Начальник підрозділу — те, на що має право за статутом (low):
 * order — наказ, decision — рішення, ask — подання керівникові. text(f, a, mode) → [підстава, пункти].
 */
const staff = ({ low = 'ask', text, body, ...def }) => {
  const mode = (a) => (TOP.includes(a.kind) ? 'order' : typeof low === 'function' ? low(a) : low);
  return make({
    group: 'f_staff', restricted: false, by: CMD, index: 'НАК', indexOf: (f, a) => (mode(a) === 'order' ? 'НАК' : 'СЛ'),
    heading: (f, a) => [MODE[mode(a)][0]],
    body: body ?? ((f, a) => {
      const m = mode(a);
      const [basis, list] = text(f, a, m);
      return [
        ...(m === 'ask' ? [kv('Кому', chief(a))] : []),
        `${self(a)}, ${basis} **${MODE[m][1]}:**`,
        ...numbered([...list.flat().filter(Boolean), ...(m === 'order' ? [inForce] : [])]),
      ];
    }),
    ...def,
  });
};
const chief = (a) => Object.values(POS).find((p) => p.faction === SIDES[a.actor.side]?.faction && p.kind === 'chief')?.title;

const PAPERS = ['Паспорт', 'Дійсна медична карта', 'Військовий квиток', 'Відсутність судимості', 'Немає в Чорному списку'];
const GROUNDS = [
  'За власним бажанням (ст. 11 Трудового кодексу)', 'Переведення до іншого державного органу (ст. 9-1 Трудового кодексу)', 'Накопичення трьох доган, 3/3 (ст. 12 Трудового кодексу)',
  'Прогул понад 3 календарні дні (ст. 12 Трудового кодексу)', 'Одноразове грубе порушення дисципліни (ст. 12 Трудового кодексу)', 'Невідповідність посаді за результатами переатестації (ст. 12 Трудового кодексу)',
  'Скорочення штату (ст. 12 Трудового кодексу)', 'Неактивність понад 3 календарні дні без схваленої відпустки',
];
const KINDS = [['remark', 'Усне зауваження (попередження)'], ['written', 'Письмова догана'], ['strict', 'Сувора догана'], ['fine', 'Дисциплінарний штраф']];
const WEIGHT = { written: 1, strict: 2 };
const WEEK = 7 * D;

const STAFF = [
  staff({
    key: 'f_hire', title: 'Прийняття на службу', in: ['lead', 'hr'], low: 'order', law: `${STATUTE}; ст. 7 Трудового кодексу`, lawOf: lawBy('hire', 'ст. 7 Трудового кодексу'),
    fields: [
      person('Кого приймають'),
      rank('to', 'Звання або посада', ['tutor', 'staff', 'trainee'], { req: true }),
      unit('unit', 'Підрозділ'),
      F.checks('papers', 'Перевірено', PAPERS, { req: true, value: ['Паспорт', 'Дійсна медична карта', 'Немає в Чорному списку'] }),
      F.num('days', 'Випробувальний строк, днів', { min: 1, max: 30 }),
      F.text('basis', 'Підстава', { suggest: ['Висновок співбесіди', 'Рапорт кандидата', 'Міжвідомче переведення (ст. 9-1 Трудового кодексу)', 'Поновлення на службі'] }),
      more([F.citizen('person', 'Кого ще приймають', { req: true })], 'Груповий наказ: усіх приймають на те саме звання'),
    ],
    validate: (f, a) => {
      must(f.papers.includes('Дійсна медична карта'), 'Без дійсної медичної карти на службу не приймають (ст. 7 Трудового кодексу).');
      must(f.papers.includes('Немає в Чорному списку'), 'Перевірте Чорний список: особу з нього на державну службу не приймають (ст. 33.4 Закону про ДВВ).');
      must(!(a.fac.ticket === '*' || a.fac.ticket?.includes(f.unit)) || f.papers.includes('Військовий квиток'), 'Тут потрібен дійсний військовий квиток (ст. 8.3 Закону про державні документи).');
    },
    titleOf: (f, a) => `Про прийняття на ${a.fac.work} ${names(everyone(f).map((r) => r.person))}`,
    text: (f, a) => {
      const all = everyone(f);
      return [`відповідно до ${a.fac.refs.hire} та статті 7 ${LABOR},`, [
        all.length > 1 ? `Прийняти на ${a.fac.work} до ${a.fac.of}: ${roll(all, (r) => who(r.person))}.` : `Прийняти ${who(f.person)} на ${a.fac.work} до ${a.fac.of}.`,
        `Визначити звання (посаду): «${post(f.to)}»${f.unit ? `; підрозділ — ${unitName(f.unit)}` : ''}.`,
        `Перевірено: ${f.papers.map((x) => x[0].toLowerCase() + x.slice(1)).join(', ')}.`,
        f.days ? `Встановити випробувальний строк — ${days(f.days)}.` : null, reason(f.basis),
        `Провести первинний інструктаж з безпеки, правил поведінки й субординації та видати ${a.fac.name === 'ТСН' ? 'редакційне' : 'службове'} посвідчення.`,
      ]];
    },
  }),
  staff({
    key: 'f_rank', title: 'Підвищення або пониження у званні', in: '*', law: `${STATUTE}; система підвищень`, lawOf: lawBy('promote'),
    fields: [
      F.sel('action', 'Рішення', [['up', 'Чергове підвищення'], ['early', 'Дострокове підвищення'], ['down', 'Пониження']], { req: true, value: 'up' }),
      person('Кого'), rank('from', 'Теперішнє звання або посада', ANY, { card: 'Було' }), rank('to', 'Нове звання або посада', ANY, { req: true }),
      F.area('basis', 'Підстава: що виконано або що порушено', { req: true, rows: 3, card: 'Підстава' }),
      more([F.citizen('person', 'Кого ще', { req: true }), rank('to', 'Нове звання або посада', ANY, { req: true })], 'Груповий наказ: та сама підстава, звання в кожного своє'),
    ],
    validate: (f, a) => {
      notSelf(f, a, 'Присвоїти звання самому собі не можна.');
      const [x, y] = [POS[f.from]?.level, POS[f.to]?.level];
      must(!x || !y || x !== y, 'Нове звання збігається з теперішнім.');
      if (x && y && f.action !== 'down') must(y > x, 'Нове звання нижче за теперішнє — оберіть «Пониження».');
      if (x && y && f.action === 'down') must(y < x, 'Нове звання вище за теперішнє — оберіть підвищення.');
    },
    titleOf: (f) => `${f.action === 'down' ? 'Про пониження у званні' : f.action === 'early' ? 'Про дострокове присвоєння звання' : 'Про присвоєння звання'}: ${names(everyone(f).map((r) => r.person))}`,
    text: (f, a) => {
      const all = everyone(f);
      const verb = { up: 'Присвоїти', early: 'Достроково присвоїти', down: 'Понизити' }[f.action] ?? 'Присвоїти';
      const line = (r) => (f.action === 'down' ? `${who(r.person)} до звання (посади) «${post(r.to)}»` : `${who(r.person)} — «${post(r.to)}»`);
      return [`відповідно до ${a.fac.refs.promote},`, [
        all.length > 1 ? `${verb}${f.action === 'down' ? '' : ' чергові звання (посади)'}: ${roll(all, line)}.`
          : f.action === 'down' ? `Понизити ${line(f)}${f.from ? ` (було — «${post(f.from)}»)` : ''}.` : `${verb} ${who(f.person)} звання (посаду) «${post(f.to)}»${f.from ? `, попереднє — «${post(f.from)}»` : ''}.`,
        reason(f.basis), 'Внести зміни до обліку особового складу та службового посвідчення.',
      ]];
    },
  }),
  staff({
    key: 'f_move', title: 'Призначення, переведення, т.в.о.', in: '*', law: `${STATUTE}; ст. 9 Трудового кодексу`, lawOf: lawBy('appoint', 'ст. 9 Трудового кодексу'),
    fields: [
      F.sel('action', 'Рішення', [['appoint', 'Призначити на керівну посаду'], ['move', 'Перевести до підрозділу'], ['acting', 'Тимчасове виконання обов’язків (т.в.о.)'], ['free', 'Увільнити з керівної посади']], { req: true }),
      person('Кого'),
      rank('post', 'Посада', ['deputy', 'head', 'vice', 'tutor'], { req: true, showIf: { k: 'action', v: ['appoint', 'acting', 'free'] } }),
      unit('unit', 'Підрозділ', { req: true, showIf: { k: 'action', v: 'move' } }),
      unit('of', 'Якого підрозділу', { showIf: { k: 'action', v: ['appoint', 'acting', 'free'] }, hint: 'Для начальника підрозділу та його заступника' }),
      F.text('absent', 'На час відсутності кого', { showIf: { k: 'action', v: 'acting' } }),
      F.num('days', 'Строк, днів', { req: true, min: 1, max: 30, value: 7, showIf: { k: 'action', v: 'acting' } }),
      F.area('basis', 'Підстава', { rows: 3 }),
    ],
    validate: (f, a) => {
      if (f.action !== 'free') notSelf(f, a, 'Призначити самого себе не можна.');
      must(!f.post || !POS[f.post].of || f.of, 'Вкажіть, якого саме підрозділу посада.');
    },
    titleOf: (f) => `${{ move: 'Про переведення', acting: 'Про тимчасове виконання обов’язків', free: 'Про увільнення з посади' }[f.action] ?? 'Про призначення на посаду'}: ${f.person.name}`,
    text: (f, a) => [`відповідно до ${a.fac.refs.appoint} та статті 9 ${LABOR},`, [
      {
        appoint: `Призначити ${who(f.person)} на посаду «${post(f.post, f.of)}».`,
        move: `Перевести ${who(f.person)} до підрозділу «${unitName(f.unit)}» зі збереженням звання.`,
        acting: `Тимчасово покласти на ${who(f.person)} виконання обов’язків за посадою «${post(f.post, f.of)}»${f.absent ? ` на час відсутності: ${f.absent}` : ''}. Строк — ${days(f.days ?? 7)}, до ${day(now() + (f.days ?? 7) * D)}.`,
        free: `Увільнити ${who(f.person)} від обов’язків за посадою «${post(f.post, f.of)}» із залишенням на службі.`,
      }[f.action] ?? `Щодо ${who(f.person)}: ${GAP}.`,
      f.action === 'move' ? 'Справи й майно попереднього підрозділу передати до початку служби на новому місці.' : null, reason(f.basis),
    ]],
  }),
  staff({
    key: 'f_penalty', title: 'Догана, зауваження або штраф', in: '*', low: 'order', law: 'Дисциплінарний статут органу; ст. 25–26 Трудового кодексу', lawOf: lawBy('sanction', 'ст. 25–26 Трудового кодексу'),
    heading: () => ['НАКАЗ', 'про дисциплінарне стягнення'],
    fields: [
      person('Кого притягнуто'), F.text('post', 'Звання та посада', { max: 120 }),
      F.sel('kind', 'Вид стягнення', KINDS, { req: true, allow: (eff, me) => FACTIONS[faction(me)].sanctions, value: 'written' }),
      F.money('sum', 'Розмір штрафу', { req: true, min: 1, showIf: { k: 'kind', v: 'fine' } }),
      F.num('had', 'Скільки чинних доган уже є (0–2)', { min: 0, max: 2, value: 0 }),
      F.text('norm', 'Порушена норма', { req: true, suggest: suggest('norms') }),
      F.datetime('at', 'Коли сталося'),
      F.area('facts', 'Що встановлено', { req: true, rows: 4 }),
      F.text('evidence', 'Докази', { req: true, suggest: ['Відеозапис боді-камери', 'Службовий рапорт', 'Свідчення очевидців', 'Висновок службової перевірки'] }),
      F.text('workoff', 'Норматив для дострокового зняття', { suggest: suggest('workoff'), card: 'Зняти достроково за' }),
      proofs(),
    ],
    validate: (f, a) => {
      notSelf(f, a, 'Накласти стягнення на самого себе не можна.');
      must(!f.at || f.at > now() - WEEK, 'Стягнення застосовується не пізніше ніж через 7 календарних днів після виявлення проступку (ст. 26 Трудового кодексу).');
      must(!f.at || f.at < now() + H, 'Дата проступку — у майбутньому.');
    },
    titleOf: (f) => `Про дисциплінарне стягнення: ${f.person.name}`,
    body: (f, a) => {
      const total = Math.min(3, (f.had ?? 0) + (WEIGHT[f.kind] ?? 0));
      const label = a.optLabel('kind', f.kind) || GAP;
      return [
        `${self(a)}, відповідно до ${a.fac.refs.sanction} та статті 26 ${LABOR} **наказую** застосувати дисциплінарне стягнення:`,
        kv(worker(a), [who(f.person), f.post].filter(Boolean).join(', ')),
        kv('Підстава', /^п\. /.test(f.norm) ? `${f.norm} (${a.fac.code})` : f.norm),
        kv('Вид стягнення', `${label}${WEIGHT[f.kind] ? ` (${total}/3)` : ''}${f.kind === 'fine' ? ` — ${money(f.sum)}` : ''}`),
        WEIGHT[f.kind] ? kv('Строк дії', `7 календарних днів, до ${day(now() + WEEK)}`) : null,
        kv('Докази', f.evidence),
        ...sec('Обставини', f.at ? `Подія: ${when(f.at)}.` : null, paras(f.facts)),
        ...sec('Порядок виконання', numbered([
          WEIGHT[f.kind] ? 'До зняття стягнення не надаються підвищення та премії (ст. 26 Трудового кодексу).' : null,
          f.kind === 'fine' ? `Штраф сплатити до ${a.fac.budget} протягом 24 годин.` : null,
          f.workoff ? `Достроково стягнення знімається після виконання нормативу: ${dot(f.workoff)}` : null,
          total >= 3 ? 'Накопичено 3/3 чинних доган: підготувати матеріали про звільнення (ст. 12 Трудового кодексу).' : null,
          `Стягнення можна оскаржити ${a.fac.appeal} протягом 24 годин або до Суду першої інстанції протягом 48 годин з моменту ознайомлення.`,
        ].filter(Boolean))),
      ];
    },
  }),
  staff({
    key: 'f_lift', title: 'Зняття або скасування догани', in: '*', low: (a) => (['СБУ', 'ДБР'].includes(a.fac.name) ? 'ask' : 'order'), law: 'Дисциплінарний статут органу; ст. 26 Трудового кодексу', lawOf: lawBy('lift', 'ст. 26 Трудового кодексу'),
    fields: [
      F.sel('action', 'Рішення', [['lift', 'Зняти достроково: норматив виконано'], ['cancel', 'Скасувати за скаргою'], ['expire', 'Погасити: минуло 7 днів']], { req: true }),
      person('З кого'), F.sel('kind', 'Вид стягнення', KINDS.slice(0, 3), { req: true, value: 'written' }), F.text('repNo', 'Номер наказу про стягнення', { max: 40, hint: 'Напр.: НАК-012' }),
      F.area('basis', 'Що виконано або чому скасовано', { rows: 3, optionalIf: (out) => out.action === 'expire', req: true, card: 'Обставини' }),
      proofs(),
    ],
    titleOf: (f) => `Про ${f.action === 'cancel' ? 'скасування' : 'зняття'} стягнення: ${f.person.name}`,
    text: (f, a) => {
      const what = `стягнення «${a.optLabel('kind', f.kind) || GAP}»${f.repNo ? ` (${f.repNo})` : ''}`;
      return [`відповідно до ${a.fac.refs.lift} та статті 26 ${LABOR},`, [
        { cancel: `Скасувати ${what}, оголошене ${who(f.person)}.`, expire: `Вважати погашеним ${what}, оголошене ${who(f.person)}: строк дії минув.` }[f.action] ?? `Достроково зняти з ${who(f.person)} ${what}.`,
        f.basis ? `${f.action === 'cancel' ? 'Підстава' : 'Виконано'}: ${dot(f.basis)}` : null, 'Обмеження щодо підвищення та премій припинити.',
      ]];
    },
  }),
  staff({
    key: 'f_suspend', title: 'Тимчасове відсторонення', in: ['lead'], by: TOP, law: `${STATUTE}; ст. 13 Трудового кодексу`, lawOf: lawBy('suspend', 'ст. 13 Трудового кодексу'),
    fields: [person('Кого'), F.text('post', 'Звання та посада', { max: 120 }), F.num('hours', 'Строк, годин', { req: true, min: 1, max: 72, value: 48 }), F.area('ground', 'Підстава', { req: true, rows: 3, hint: 'Службова перевірка, кримінальне провадження, стан сп’яніння…' })],
    validate: (f, a) => {
      notSelf(f, a, 'Відсторонити самого себе не можна.');
      must(f.hours <= a.fac.suspendMax, `Відсторонення тут — не довше ${a.fac.suspendMax} годин.`);
    },
    titleOf: (f) => `Про тимчасове відсторонення ${f.person.name}`,
    text: (f, a) => [`відповідно до ${a.fac.refs.suspend} та статті 13 ${LABOR},`, [
      `Тимчасово відсторонити ${who(f.person)}${f.post ? `, ${f.post},` : ''} від виконання обов’язків строком на ${f.hours ?? 48} год, до ${when(now() + (f.hours ?? 48) * H)}.`,
      reason(f.ground), 'На цей час здати службове посвідчення, табельну зброю та спецзасоби. Якщо порушення не підтвердиться — поновити в повному обсязі прав.',
    ]],
  }),
  staff({
    key: 'f_dismiss', title: 'Звільнення', in: '*', law: `${STATUTE}; ст. 11–12 Трудового кодексу`, lawOf: lawBy('dismiss', 'ст. 11–12 Трудового кодексу'),
    fields: [
      person('Кого'), F.text('post', 'Звання та посада', { max: 120 }), F.text('ground', 'Підстава', { req: true, suggest: GROUNDS }), F.area('details', 'Обставини', { rows: 3 }),
      F.sel('ban', 'Обмеження', [['none', 'Без обмежень'], ['inner', 'Повторне прийняття — не раніше ніж через … днів'], ['state', 'Подання до Міністерства юстиції про Чорний список']], { value: 'none' }),
      F.num('days', 'Через скільки днів', { req: true, min: 1, max: 365, value: 30, showIf: { k: 'ban', v: 'inner' } }),
      F.bool('gear', 'Зброю, форму, посвідчення й майно здано', { card: 'Майно здано' }),
      more([F.citizen('person', 'Кого ще', { req: true })], 'Груповий наказ: та сама підстава'),
    ],
    titleOf: (f) => `Про звільнення ${names(everyone(f).map((r) => r.person))}`,
    text: (f, a) => {
      const all = everyone(f);
      const from = a.fac.civil ? 'з роботи' : 'зі служби';
      return [`відповідно до ${a.fac.refs.dismiss} та статей 11–12 ${LABOR},`, [
        all.length > 1 ? `Звільнити ${from}: ${roll(all, (r) => who(r.person))}.` : `Звільнити ${who(f.person)}${f.post ? `, ${f.post},` : ''} ${from}.`,
        reason(f.ground), f.details ? dot(f.details) : null,
        a.fac.civil ? (f.gear ? 'Посвідчення анулювати. Службове майно прийнято повністю.' : 'Посвідчення анулювати; форму та службове майно прийняти в день звільнення.')
          : f.gear ? 'Службове посвідчення анулювати. Зброю, форму та майно прийнято повністю.' : 'Службове посвідчення анулювати; зброю, форму та майно прийняти на склад у день звільнення.',
        { inner: `Повторне прийняття можливе не раніше ніж через ${days(f.days ?? 30)}, з ${day(now() + (f.days ?? 30) * D)}.`, state: 'Направити до Міністерства юстиції штату NG подання про внесення до Реєстру осіб з обмеженим доступом до державної служби (Чорного списку).' }[f.ban] ?? null,
      ]];
    },
  }),
  staff({
    key: 'f_award', title: 'Заохочення або премія', in: '*', law: 'ст. 22 Трудового кодексу', lawOf: lawBy('award'),
    fields: [
      F.sel('kind', 'Заохочення', [['thanks', 'Подяка'], ['letter', 'Грамота'], ['badge', 'Відомча відзнака'], ['money', 'Грошова премія']], { req: true }),
      F.text('badge', 'Назва відзнаки', { req: true, showIf: { k: 'kind', v: 'badge' } }), person('Кого'), F.money('sum', 'Сума премії', { req: true, min: 1, showIf: { k: 'kind', v: 'money' } }),
      F.area('basis', 'За що', { req: true, rows: 3 }),
      more([F.citizen('person', 'Кого ще', { req: true }), F.money('sum', 'Сума, якщо премія', { min: 1 })], 'Груповий наказ: та сама підстава'),
    ],
    validate: (f, a) => {
      for (const r of everyone(f)) must(r.person.name !== a.signerName, 'Нараховувати премію чи заохочення самому собі заборонено (ст. 22 Трудового кодексу).');
      if (f.kind === 'money') for (const r of everyone(f)) must(r.sum, `Вкажіть суму премії: ${r.person.name}.`);
    },
    titleOf: (f) => `Про ${f.kind === 'money' ? 'преміювання' : 'заохочення'} ${names(everyone(f).map((r) => r.person))}`,
    text: (f, a) => {
      const all = everyone(f);
      const verb = { thanks: 'Оголосити подяку', letter: 'Нагородити грамотою', badge: `Нагородити відзнакою «${f.badge || GAP}»` }[f.kind];
      return [`відповідно до ${a.fac.refs.award},`, [
        verb ? `${verb}: ${all.length > 1 ? roll(all, (r) => who(r.person)) : who(f.person)}.`
          : `Виплатити за рахунок ${a.fac.budget} премію: ${all.length > 1 ? `${roll(all, (r) => `${who(r.person)} — ${money(r.sum)}`)}; разом ${money(all.reduce((n, r) => n + (Number(r.sum) || 0), 0))}` : `${who(f.person)} — ${money(f.sum)}`}.`,
        reason(f.basis),
      ]];
    },
  }),
  staff({
    key: 'f_leave', title: 'Надання відпустки', in: '*', low: 'decision', law: 'ст. 19 Трудового кодексу (до 7 календарних днів)', lawOf: lawBy('leave', 'до 7 календарних днів'),
    fields: [person('Кому'), F.date('from', 'Перший день', { req: true }), F.date('till', 'Останній день', { req: true }), F.text('basis', 'Підстава', { suggest: ['Рапорт співробітника'], value: 'Рапорт співробітника' })],
    validate: (f) => {
      must(f.till >= f.from, 'Останній день раніше за перший.');
      must(span(f.from, f.till) <= 7, 'Відпустка — не довше 7 календарних днів поспіль (ст. 19 Трудового кодексу).');
    },
    titleOf: (f) => `Про надання відпустки ${f.person.name}`,
    text: (f, a) => [`відповідно до ${a.fac.refs.leave},`, [
      `Надати ${who(f.person)} відпустку з ${day(f.from)} по ${day(f.till)}${f.from && f.till >= f.from ? ` (${days(span(f.from, f.till))})` : ''}.`,
      a.fac.civil ? 'На час відпустки здати посвідчення та службове майно.' : 'На час відпустки здати службове посвідчення, табельну зброю, спецзасоби та службове майно на склад.', reason(f.basis),
    ]],
  }),
];

// ───────── накази та листи ─────────
const AREAS = { npu: 'Управління поліції', ngu: 'Форт-Занкудо', sbu: 'Будівля Служби безпеки', dbr: 'Будівля Державного бюро розслідувань', dvk: 'Державна виправна колонія', emd: 'Центральна клінічна лікарня', tsn: 'Телецентр ТСН' };
const ORDERS = [
  make({
    key: 'f_order', index: 'НАК', group: 'f_orders', title: 'Наказ', in: ['lead'], by: TOP, restricted: false, law: 'ст. 37 Закону про державні документи', lawOf: lawBy('order', 'ст. 37 Закону про державні документи'),
    heading: () => ['НАКАЗ'],
    fields: [
      F.text('title', 'Назва', { req: true, hint: 'Про …', suggest: ['Про посилене патрулювання', 'Про загальне шикування', 'Про порядок подання звітів', 'Про проведення атестації', 'Про розподіл обов’язків'] }),
      F.text('basis', 'Підстава у вступі', { hint: 'Порожньо — посилання на статут органу', card: false }),
      F.area('points', 'Наказую (кожен пункт — з нового рядка)', { req: true, rows: 8 }),
      F.sel('control', 'Контроль за виконанням', [['self', 'Залишаю за собою'], ['deputy', 'Покладаю на заступника'], ['heads', 'Покладаю на начальників підрозділів'], ['none', 'Без цього пункту']], { value: 'self', card: false }),
    ],
    titleOf: (f) => f.title,
    body: (f, a) => [`${self(a)}, ${f.basis ? `${f.basis.replace(/[,.]+$/, '')},` : `відповідно до ${a.fac.refs.order},`} **наказую:**`, ...points(f.points, [
      ...({ self: ['Контроль за виконанням цього наказу залишаю за собою.'], deputy: ['Контроль за виконанням цього наказу покладаю на свого заступника.'], heads: ['Контроль за виконанням цього наказу покладаю на начальників підрозділів.'] }[f.control] ?? []), inForce,
    ])],
  }),
  make({
    key: 'f_pass', index: 'ПЕР', look: 'card', group: 'f_orders', title: 'Перепустка на закриту територію', in: ['lead'], by: TOP, law: 'ст. 29–32 Закону про державні документи',
    heading: () => ['ПЕРЕПУСТКА'],
    fields: [
      person('Кому видано'), F.text('org', 'Посада та організація', { max: 160 }), F.text('area', 'Територія', { req: true, suggest: (me) => [AREAS[faction(me)]], value: (me) => AREAS[faction(me)] }),
      F.text('purpose', 'Мета', { req: true }), F.datetime('from', 'Діє з', { req: true }), F.datetime('till', 'Діє до', { req: true }), F.text('car', 'Транспорт', { hint: 'Модель і номерний знак' }), F.bool('escort', 'Лише в супроводі'),
    ],
    validate: (f) => must(f.till > f.from && f.till > now(), 'Строк дії перепустки має бути в майбутньому.'),
    titleOf: (f) => `${f.person.name}: ${f.area}`,
    body: (f) => [
      'Пред’явникові дозволено перебувати на закритій (охоронюваній) території:',
      kv('Кому', who(f.person)), kv('Посада, організація', f.org), kv('Територія', f.area), kv('Мета', f.purpose), kv('Діє', `з ${when(f.from)} до ${when(f.till)}`), kv('Транспорт', f.car), kv('Супровід', f.escort ? 'обов’язковий' : 'не потрібен'),
      'Перепустка іменна. Передавати її іншій особі заборонено (ст. 31 Закону про державні документи).',
    ],
  }),
  make({
    key: 'f_letter', group: 'f_orders', title: 'Службовий лист або запит', in: '*', by: CMD, law: 'ст. 38 Закону про державні документи',
    heading: (f) => [f.hours ? 'СЛУЖБОВИЙ ЗАПИТ' : 'СЛУЖБОВИЙ ЛИСТ'],
    tracker: (f) => (f.hours ? f.hours * H : null),
    fields: [F.text('org', 'Кому: орган або посадова особа', { req: true, suggest: orgs, card: 'Кому' }), F.text('subject', 'Тема', { req: true }), kf(), F.area('text', 'Зміст', { req: true, rows: 7 }), F.num('hours', 'Відповідь протягом, годин', { min: 1, max: 168, hint: 'Порожньо — звичайний лист без строку' })],
    titleOf: (f) => f.subject,
    body: (f) => [kv('Кому', f.org), kv('Справа', f.kf), ...paras(f.text), f.hours ? `Відповідь просимо надати протягом ${f.hours} год з моменту отримання.` : null],
  }),
  make({
    key: 'f_ban', group: 'f_orders', title: 'Подання про внесення до Чорного списку', in: ['lead', 'hr'], by: HEADS, law: 'ст. 33 Закону про ДВВ; рішення ухвалює Міністерство юстиції',
    heading: () => ['ПОДАННЯ', 'до Міністерства юстиції'],
    fields: [
      person('Щодо кого'), F.text('post', 'Звання та посада до звільнення', { max: 120, card: 'Посада до звільнення' }),
      F.sel('ground', 'Підстава за статтею 33.3', ['Звільнення за корупційний чи тяжкий злочин', 'Зрада інтересам служби', 'Відкритий напад на органи влади', 'Неодноразове злісне порушення трудової дисципліни'], { req: true, data: true, card: 'Підстава' }),
      F.area('text', 'Обставини', { req: true, rows: 4 }), F.text('basisNo', 'Наказ про звільнення або інший документ', { req: true, hint: 'Номер і дата', card: 'Документ' }), F.num('days', 'Пропонований строк, днів (порожньо — безстроково)', { min: 1, max: 365 }), proofs(),
    ],
    titleOf: (f) => `Про внесення ${f.person.name} до Чорного списку`,
    body: (f, a) => [
      kv('Кому', 'Міністр юстиції штату NG'),
      `${self(a)}, відповідно до статті 33 Закону штату NG «Про Державну Виконавчу Владу (ДВВ) та Кабінет Міністрів штату NG» прошу внести до Реєстру осіб з обмеженим доступом до державної служби (Чорного списку):`,
      kv('Особа', [who(f.person), f.post].filter(Boolean).join(', ')), kv('Орган', a.fac.full), kv('Підстава', f.ground), kv('Документ', f.basisNo), kv('Строк', f.days ? days(f.days) : 'безстроково'), ...sec('Обставини', paras(f.text)),
    ],
  }),
  make({
    key: 'f_money', group: 'f_orders', title: 'Фінансовий звіт за тиждень', in: ['lead'], by: TOP, law: 'ст. 22.2 Закону про ДВВ: щотижня до Міністерства фінансів',
    heading: () => ['ФІНАНСОВИЙ ЗВІТ'],
    fields: [
      F.date('from', 'Період: з', { req: true, card: 'Початок періоду' }), F.date('till', 'по', { req: true, card: 'Кінець періоду' }), F.money('start', 'Залишок на початок', { min: 0 }), F.money('income', 'Надходження', { min: 0 }),
      F.list('rows', 'Витрати', [F.text('name', 'Стаття', { req: true, suggest: ['Премії особовому складу', 'Заробітна плата', 'Постачання', 'Спорядження', 'Пальне', 'Заходи'] }), F.money('sum', 'Сума', { req: true, min: 0 })], { req: true, maxRows: 20, hint: 'ДБР подає лише загальну суму, без списків і чисельності (ст. 1.1 Закону про ДБР)' }),
      F.num('people', 'Скільком людям виплачено премії', { min: 0, card: 'Премій, осіб' }), F.area('note', 'Примітки', { rows: 3 }),
    ],
    validate: (f) => must(f.till >= f.from, 'Кінець періоду раніше за початок.'),
    titleOf: (f) => `За період ${day(f.from)} – ${day(f.till)}`,
    body: (f, a) => {
      const spent = f.rows.reduce((n, r) => n + (Number(r.sum) || 0), 0);
      const left = f.start === null && f.income === null ? null : (f.start ?? 0) + (f.income ?? 0) - spent;
      return [
        kv('Кому', 'Міністр фінансів штату NG'), `Відповідно до статті 22.2 Закону про ДВВ подаю звіт про використання коштів ${a.fac.of} за період з ${day(f.from)} по ${day(f.till)}.`,
        ...sec('Кошти', f.start === null ? null : kv('Залишок на початок', money(f.start)), f.income === null ? null : kv('Надійшло', money(f.income)), kv('Витрачено', money(spent)), left === null ? null : kv('Залишок на кінець', money(left))),
        ...sec('Витрати за статтями', f.rows.map((r) => kv(r.name, money(r.sum)))), ...sec('Примітки', f.people ? `Премії отримали: ${count(f.people)} осіб.` : null, paras(f.note)),
      ];
    },
  }),
  make({
    key: 'f_cert', index: 'ДОВ', group: 'f_orders', title: 'Службова довідка', in: ['lead', 'hr'], by: CMD, restricted: false, law: 'ст. 38 Закону про державні документи',
    heading: () => ['ДОВІДКА'],
    fields: [
      person('Кому видано'), F.sel('kind', 'Про що', [['serve', 'Проходження служби'], ['train', 'Проходження навчання'], ['clean', 'Відсутність чинних доган'], ['other', 'Інше']], { req: true, value: 'serve' }),
      F.text('post', 'Звання та посада', { max: 120, req: true, showIf: { k: 'kind', v: ['serve', 'clean'] } }), F.date('since', 'З якого дня', { showIf: { k: 'kind', v: ['serve', 'train'] } }), F.area('text', 'Текст або доповнення', { rows: 3, req: true, optionalIf: (out) => out.kind !== 'other' }), F.text('where', 'Куди подається', { value: 'За місцем вимоги' }),
    ],
    titleOf: (f) => f.person.name,
    body: (f, a) => [
      { serve: `Видано ${who(f.person)} про те, що ця особа ${f.since ? `з ${day(f.since)} ` : ''}${a.fac.civil ? 'працює' : 'проходить службу'} в органі «${a.fac.full}». Звання, посада: ${f.post || GAP}.`, train: `Видано ${who(f.person)} про те, що ця особа ${f.since ? `з ${day(f.since)} ` : ''}проходить навчання в органі «${a.fac.full}».`, clean: `Видано ${who(f.person)}, ${f.post || GAP}, про те, що станом на ${day(now())} чинних доган ця особа не має.` }[f.kind] ?? `Видано ${who(f.person)}.`,
      ...paras(f.text), kv('Куди подається', f.where),
    ],
  }),
];

// ───────── рапорти, звіти, доручення ─────────
const RAPORT = {
  promo: ['Підвищення', 'Про підвищення'], leave: ['Відпустка', 'Про відпустку'], off: ['Відгул', 'Про відгул'], move: ['Переведення до іншого підрозділу', 'Про переведення'], resign: ['Звільнення', 'Про звільнення'],
  lift: ['Дострокове зняття догани', 'Про зняття догани'], bonus: ['Премія за роботу', 'Про преміювання'], cover: ['Робота під прикриттям', 'Про оперативне впровадження'], explain: ['Пояснення', 'Пояснення щодо події'], event: ['Доповідь про подію', 'Про подію'], other: ['Інше', ''],
};
const is = (...v) => ({ k: 'kind', v });
// Що звичайно рахують у звіті: за напрямами роботи підрозділу
const METRICS = {
  lead: ['Підписані накази', 'Наради', 'Перевірки підрозділів'], patrol: ['Затримання', 'Адміністративні матеріали', 'Патрулювання, год'], inv: ['Кейс-файли', 'Допити', 'Клопотання про ордери'], swat: ['Операції', 'Передано затриманих', 'Тренування'],
  hr: ['Співбесіди', 'Прийнято', 'Іспити', 'Лекції та тренування'], ib: ['Службові перевірки', 'Розглянуто скарг', 'Переатестації'], log: ['Поставки', 'Доставлено матеріалів', 'Супроводи колон'], air: ['Вильоти', 'Супроводи колон', 'Навчальні польоти'],
  guard: ['Прийнято засуджених', 'Обшуки', 'Вилучено контрабанди'], convoy: ['Етапування'], med: ['Допомога пацієнтам', 'Медичні карти', 'Довідки'], call: ['Виїзди на виклики'], san: ['Перевірки закладів', 'Профілактичні огляди'], news: ['Ефіри', 'Відредаговані оголошення', 'Репортажі та інтерв’ю'], eco: ['Фінансові перевірки', 'Блокування рахунків'],
};
const metrics = (me) => [...new Set((SIDES[me?.side]?.tags ?? []).flatMap((t) => METRICS[t] ?? []))];
const SERVICE = [
  make({
    key: 'f_raport', group: 'f_service', title: 'Рапорт', in: '*', by: ANY, law: 'ст. 38 Закону про державні документи; ст. 11, 19 Трудового кодексу',
    heading: (f) => [{ explain: 'ПОЯСНЮВАЛЬНА ЗАПИСКА', event: 'ДОПОВІДНА ЗАПИСКА' }[f.kind] ?? 'РАПОРТ'],
    fields: [
      F.sel('kind', 'Про що', Object.entries(RAPORT).map(([k, [l]]) => [k, l]), { req: true, allow: (eff, me) => Object.keys(RAPORT).filter((k) => k !== 'cover' || ['npu_vkr', 'sbu_orv', 'sbu_atc', 'sbu_alpha', 'dbr_otu'].includes(me?.side)) }),
      to(), rank('rank', 'До якого звання або посади', ANY, { req: true, showIf: is('promo') }),
      F.date('from', 'Перший день', { req: true, showIf: is('leave') }), F.date('till', 'Останній день', { req: true, showIf: is('leave') }), F.datetime('start', 'Початок', { req: true, showIf: is('off') }), F.datetime('end', 'Кінець', { req: true, showIf: is('off') }),
      unit('unit', 'До якого підрозділу', { req: true, showIf: is('move') }), F.sel('why', 'Причина', [['own', 'За власним бажанням'], ['org', 'Переведення до іншого органу']], { req: true, value: 'own', showIf: is('resign') }), F.text('org', 'Куди', { suggest: orgs, showIf: { k: 'why', v: 'org' } }),
      F.text('repNo', 'Номер наказу про догану', { max: 40, showIf: is('lift') }), F.money('sum', 'Яку суму просите', { min: 1, showIf: is('bonus') }), F.text('legend', 'Легенда', { showIf: is('cover'), hint: 'Ім’я та роль під прикриттям' }), kf({ showIf: is('cover', 'event') }),
      F.datetime('at', 'Коли сталося', { showIf: is('explain', 'event') }), F.text('place', 'Де', { showIf: is('explain', 'event') }), F.text('subject', 'Тема', { req: true, showIf: is('other') }),
      F.area('text', 'Що виконано, причина або обставини', { req: true, rows: 6, hint: 'Для підвищення, премії та зняття догани кожен рядок стане окремим пунктом', card: 'Зміст' }),
      F.bool('gear', 'Зброю, спецзасоби, форму й посвідчення здано', { showIf: is('resign'), card: 'Майно здано' }), proofs(),
    ],
    validate: (f) => {
      if (f.kind === 'leave') { must(f.till >= f.from, 'Останній день раніше за перший.'); must(span(f.from, f.till) <= 7, 'Відпустка — не довше 7 календарних днів поспіль (ст. 19 Трудового кодексу).'); }
      if (f.kind === 'off') must(f.end > f.start, 'Кінець відгулу раніше за початок.');
    },
    titleOf: (f) => (f.kind === 'other' ? f.subject : RAPORT[f.kind]?.[1]) || 'Рапорт',
    body: (f, a) => [
      kv('Кому', f.to), kv('Від кого', `${a.signerTitle} ${a.signerName}${a.side.mark ? `, ${a.side.name}` : ''}`),
      ...({
        promo: [`Прошу розглянути моє підвищення. Нове звання (посада) — «${post(f.rank)}». Виконано:`, ...items(f.text)], leave: [`Прошу надати відпустку з ${day(f.from)} по ${day(f.till)}. Причина: ${dot(f.text)}`],
        off: [`Прошу надати відгул з ${when(f.start)} до ${when(f.end)}. Причина: ${dot(f.text)}`], move: [`Прошу перевести мене до підрозділу «${unitName(f.unit)}».`, ...paras(f.text)],
        resign: [f.why === 'org' ? `Прошу звільнити мене у зв’язку з переведенням${f.org ? `: ${f.org}` : ' до іншого органу'} (ст. 9-1 Трудового кодексу).` : 'Прошу звільнити мене за власним бажанням (ст. 11 Трудового кодексу).', ...paras(f.text), f.gear ? 'Зброю, спецзасоби, форму та посвідчення здано повністю.' : null],
        lift: [`Прошу достроково зняти догану${f.repNo ? ` ${f.repNo}` : ''}. Виконано:`, ...items(f.text)], bonus: [`Прошу розглянути преміювання за виконану роботу${f.sum ? ` — ${money(f.sum)}` : ''}:`, ...items(f.text)],
        cover: ['Прошу погодити оперативне впровадження (ст. 34.1 Процесуального кодексу).', kv('Справа', f.kf), kv('Легенда', f.legend), ...sec('Мета й план', paras(f.text))],
      }[f.kind] ?? [f.at || f.place ? kv('Подія', [f.at ? when(f.at) : '', f.place].filter(Boolean).join(', ')) : null, kv('Справа', f.kf), ...paras(f.text)]),
    ],
  }),
  make({
    key: 'f_report', group: 'f_service', title: 'Звіт про роботу', in: '*', by: ANY, law: 'ст. 38 Закону про державні документи; підстава для премії — звіт за тиждень',
    heading: () => ['ЗВІТ ПРО РОБОТУ'],
    fields: [
      F.date('from', 'Період: з', { req: true, card: 'Початок періоду' }), F.date('till', 'по', { req: true, card: 'Кінець періоду' }),
      F.list('rows', 'Показники', [F.text('what', 'Що', { req: true, suggest: metrics }), F.num('n', 'Скільки', { min: 0 })], { maxRows: 15, value: (me) => metrics(me).map((what) => ({ what })), hint: 'Рядки без кількості у звіт не потраплять' }),
      F.area('text', 'Що зроблено', { req: true, rows: 5 }), F.area('next', 'Плани або проблемні питання', { rows: 3, card: 'Плани' }), proofs(),
    ],
    validate: (f) => must(f.till >= f.from, 'Кінець періоду раніше за початок.'),
    titleOf: (f) => (f.from === f.till ? `За ${day(f.from)}` : `За період ${day(f.from)} – ${day(f.till)}`),
    body: (f, a) => [
      kv(worker(a), `${a.signerTitle} ${a.signerName}`), kv('Підрозділ', a.side.full), kv('Період', f.from === f.till ? day(f.from) : `${day(f.from)} – ${day(f.till)}`),
      ...sec('Показники', (f.rows ?? []).filter((r) => Number(r.n) > 0).map((r) => kv(r.what, count(r.n)))), ...sec('Що зроблено', items(f.text)), ...sec('Плани та питання', paras(f.next)),
    ],
  }),
  make({
    key: 'f_task', index: 'ДО', group: 'f_service', title: 'Службове доручення', in: '*', by: CMD, law: 'ст. 54 Закону про державні документи (індекс «ДО»)',
    heading: () => ['СЛУЖБОВЕ ДОРУЧЕННЯ'], tracker: (f) => Math.max(H, (f.deadline ?? now() + D) - now()),
    fields: [F.text('to', 'Виконавець', { req: true, max: 160, hint: 'Посада, ім’я або підрозділ' }), kf(), F.area('task', 'Доручаю (кожен пункт — з нового рядка)', { req: true, rows: 6 }), F.datetime('deadline', 'Виконати до', { req: true })],
    validate: (f) => must(f.deadline > now(), 'Строк виконання має бути в майбутньому.'),
    titleOf: (f) => `Для: ${f.to}`,
    body: (f) => [kv('Виконавець', f.to), kv('Справа', f.kf), kv('Строк', `до ${when(f.deadline)}`), 'ДОРУЧАЮ:', ...points(f.task, ['Про виконання доповісти рапортом.'])],
  }),
  make({
    key: 'f_act', group: 'f_service', title: 'Акт', in: ['lead', 'log', 'air', 'guard', 'san', 'hr', 'ib', 'swat'], by: CORE, law: 'ст. 38 Закону про державні документи (акти інспекцій та перевірок)',
    heading: (f) => ['АКТ', { give: 'приймання-передачі', off: 'списання', find: 'огляду', stock: 'інвентаризації' }[f.kind] ?? ''],
    fields: [
      F.sel('kind', 'Вид акта', [['give', 'Приймання-передачі'], ['stock', 'Інвентаризації'], ['off', 'Списання або знищення'], ['find', 'Огляду']], { req: true }), F.datetime('at', 'Дата й час', { req: true }), F.text('place', 'Місце', { req: true }),
      F.text('giver', 'Хто передав', { req: true, showIf: is('give') }), F.text('taker', 'Хто прийняв', { req: true, showIf: is('give') }), F.text('members', 'Комісія або присутні'),
      F.list('rows', 'Перелік', [F.text('name', 'Назва', { req: true }), F.text('n', 'Кількість'), F.text('note', 'Стан, примітка')], { maxRows: 40 }), F.area('text', 'Що встановлено', { rows: 4 }), proofs(),
    ],
    validate: (f) => must((f.rows ?? []).length || f.text, 'Заповніть перелік або опишіть, що встановлено.'),
    titleOf: (f) => `${{ give: 'Приймання-передача', stock: 'Інвентаризація', off: 'Списання', find: 'Огляд' }[f.kind] ?? 'Акт'}: ${f.place}`,
    body: (f) => [
      kv('Дата й час', when(f.at)), kv('Місце', f.place), kv('Передав', f.giver), kv('Прийняв', f.taker), kv('Присутні', f.members),
      ...sec('Перелік', numbered((f.rows ?? []).map((r) => `${r.name}${r.n ? ` — ${r.n}` : ''}${r.note ? ` (${r.note})` : ''}`))), ...sec('Встановлено', paras(f.text)),
    ],
  }),
];

// ───────── навчання ─────────
const PASS = { yes: 'складено', no: 'не складено', again: 'на перескладання' };
const SCHOOL = [
  make({
    key: 'f_exam', group: 'f_school', title: 'Відомість іспиту або заліку', in: ['hr', 'lead'], by: CORE, law: 'Система підвищень органу; ст. 38 Закону про державні документи', lawOf: lawBy('promote'),
    heading: () => ['ВІДОМІСТЬ', 'іспиту (заліку)'],
    fields: [
      F.text('name', 'Іспит', { req: true, suggest: suggest('exams') }), F.datetime('at', 'Дата й час', { req: true }), F.text('place', 'Місце'), F.text('need', 'Прохідний бал', { max: 40, hint: 'Напр.: 8 з 10' }),
      F.list('rows', 'Хто складав', [F.citizen('person', 'Ім’я', { req: true, passport: false, link: 'person' }), F.text('score', 'Бали', { max: 40 }), F.sel('ok', 'Результат', Object.entries(PASS), { req: true, value: 'yes' })], { req: true, maxRows: 30 }), F.area('note', 'Примітки', { rows: 2 }), proofs(),
    ],
    titleOf: (f) => f.name,
    body: (f, a) => {
      const ok = f.rows.filter((r) => r.ok === 'yes').length;
      return [
        kv('Іспит', f.name), kv('Дата й час', when(f.at)), kv('Місце', f.place), kv('Прохідний бал', f.need), kv('Екзаменатор', `${a.signerTitle} ${a.signerName}`),
        ...sec('Результати', f.rows.map((r) => kv(`${r.person?.name ?? r.person ?? GAP}${r.person?.passport ? ` (${r.person.passport})` : ''}`, [r.score, PASS[r.ok] ?? GAP].filter(Boolean).join(' — ')))),
        `Усього: ${f.rows.length}, складено: ${ok}.`, ...sec('Примітки', paras(f.note)),
      ];
    },
  }),
  make({
    key: 'f_interview', group: 'f_school', title: 'Висновок співбесіди', in: ['hr', 'swat', 'lead'], by: CORE, law: 'ст. 7 Трудового кодексу', lawOf: lawBy('hire', 'ст. 7 Трудового кодексу'),
    heading: () => ['ВИСНОВОК', 'за результатами співбесіди'],
    fields: [
      person('Кандидат'), F.text('for', 'На яку посаду або до якого підрозділу', { req: true, card: 'Куди' }), F.checks('papers', 'Перевірено документи', PAPERS), F.text('before', 'Попередня служба, досвід'), F.area('text', 'Що з’ясовано', { req: true, rows: 5 }),
      F.sel('verdict', 'Висновок', [['yes', 'Рекомендувати до прийняття'], ['reserve', 'Зарахувати до кадрового резерву'], ['no', 'Відмовити']], { req: true }), F.text('why', 'Обґрунтування'),
    ],
    titleOf: (f) => `Кандидат: ${f.person.name}`,
    body: (f, a) => [
      kv('Кандидат', who(f.person)), kv('Посада, підрозділ', f.for), kv('Перевірено', (f.papers ?? []).join(', ')), kv('Досвід', f.before), kv('Співбесіду провів', `${a.signerTitle} ${a.signerName}`), kv('Дата', day(now())),
      ...sec('З’ясовано', paras(f.text)), ...sec('Висновок', `**${a.optLabel('verdict', f.verdict) || GAP}.**${f.why ? ` ${cap(dot(f.why))}` : ''}`),
    ],
  }),
  make({
    key: 'f_lesson', group: 'f_school', title: 'Акт заняття, тренування або присяги', in: ['hr', 'swat', 'lead'], by: CORE, law: 'Система підвищень органу', lawOf: lawBy('promote'),
    heading: (f) => ['АКТ', f.kind === 'oath' ? 'про прийняття присяги' : 'про проведене заняття'],
    fields: [
      F.sel('kind', 'Що проведено', [['lecture', 'Лекція'], ['drill', 'Практичне тренування'], ['brief', 'Інструктаж'], ['joint', 'Спільне навчання'], ['oath', 'Прийняття присяги']], { req: true }), F.text('topic', 'Тема', { req: true }), F.datetime('at', 'Дата й час', { req: true }), F.text('place', 'Місце'),
      F.area('people', 'Присутні (кожен — з нового рядка)', { req: true, rows: 5 }), F.area('text', 'Зміст і результат', { rows: 3 }), proofs(),
    ],
    titleOf: (f, a) => `${a.optLabel('kind', f.kind) || 'Заняття'}: ${f.topic}`,
    body: (f, a) => [
      kv('Вид', a.optLabel('kind', f.kind)), kv('Тема', f.topic), kv('Дата й час', when(f.at)), kv('Місце', f.place), kv('Провів', `${a.signerTitle} ${a.signerName}`),
      ...sec(`Присутні: ${lines(f.people).length}`, items(f.people)), ...sec('Зміст і результат', paras(f.text)),
    ],
  }),
  make({
    key: 'f_diploma', index: 'СВД', look: 'card', group: 'f_school', title: 'Свідоцтво про навчання', in: ['hr', 'lead'], by: CMD, restricted: false, law: 'ст. 5 Закону про державні документи',
    heading: () => ['СВІДОЦТВО', 'про проходження навчання'],
    fields: [person('Кому'), F.text('program', 'Програма', { req: true, suggest: (me) => ({ npu: ['Академія НПУ'], ngu: ['Курс молодого бійця (КМБ)'], sbu: ['Академія СБУ'], dbr: ['Стажування в ДБР'], dvk: ['Академія ДВК'], emd: ['Інтернатура ЕМД'], tsn: ['Первинна атестація ЦАК'] }[faction(me)] ?? []) }), F.text('result', 'Результат', { value: 'Програму опановано повністю, заліки складено' }), F.text('hours', 'Строк навчання', { max: 80 })],
    titleOf: (f) => f.person.name,
    body: (f, a) => [`Цим свідоцтвом підтверджується, що ${who(f.person)} успішно завершив навчання.`, kv('Програма', f.program), kv('Результат', f.result), kv('Строк навчання', f.hours), kv('Видано', `${a.side.full}, ${day(now())}`)],
  }),
];

// ───────── внутрішня безпека ─────────
const CHECK = [['start', 'Початок службової перевірки'], ['call', 'Виклик для надання пояснень'], ['video', 'Витребування запису боді-камери'], ['retest', 'Призначення переатестації'], ['suspend', 'Подання про тимчасове відсторонення']];
const INNER = [
  make({
    key: 'f_check_open', group: 'f_inner', title: 'Рішення у службовій перевірці', in: ['ib'], by: CORE, law: `${STATUTE}; ст. 13, 26 Трудового кодексу`, lawOf: lawBy('check', 'ст. 13, 26 Трудового кодексу'),
    heading: (f) => [f.kind === 'suspend' ? 'ПОДАННЯ' : 'РІШЕННЯ', 'у службовій перевірці'],
    tracker: (f) => (f.kind === 'video' ? (f.hours ?? 24) * H : null),
    fields: [
      F.sel('kind', 'Що вирішено', CHECK, { req: true }), kf({ label: 'Номер перевірки', hint: 'Напр.: УВБ-001' }), person('Щодо кого'), F.text('post', 'Звання та посада', { max: 120 }), F.area('ground', 'Підстава', { req: true, rows: 3, hint: 'Скарга, рапорт, відеозапис' }),
      F.datetime('at', 'Коли з’явитися', { req: true, showIf: is('call', 'retest') }), F.text('place', 'Куди', { req: true, showIf: is('call', 'retest') }), F.text('period', 'За який час запис', { req: true, showIf: is('video'), hint: 'Дата й проміжок часу' }), F.num('hours', 'Надати протягом, годин', { req: true, min: 1, max: 48, value: 24, showIf: is('video') }), F.num('stop', 'Відсторонити на, годин', { req: true, min: 1, max: 72, value: 48, showIf: is('suspend') }),
    ],
    titleOf: (f, a) => `${a.optLabel('kind', f.kind) || 'Рішення'}: ${f.person.name}`,
    body: (f, a) => [
      ...(f.kind === 'suspend' ? [kv('Кому', chief(a))] : []), kv('Щодо', [who(f.person), f.post].filter(Boolean).join(', ')), kv('Перевірка', f.kf), ...sec('Підстава', paras(f.ground)),
      `${self(a)}, відповідно до ${a.fac.refs.check} **${f.kind === 'suspend' ? 'прошу' : 'вирішую'}:**`,
      ...numbered({
        start: ['Розпочати службову перевірку за викладеними обставинами.', 'Зібрати рапорти, записи боді-камер і пояснення учасників.', 'За результатами скласти висновок не пізніше ніж за 7 календарних днів від виявлення проступку (ст. 26 Трудового кодексу).'],
        call: [`Викликати ${f.person.name} для надання пояснень: ${when(f.at)}, ${f.place || GAP}.`, 'Відмова від пояснень фіксується і не зупиняє перевірку (ст. 26 Трудового кодексу).'],
        video: [`Надати запис персональної боді-камери за ${f.period || GAP}.`, `Строк — ${f.hours ?? 24} год з моменту отримання цього рішення.`, 'Записи зберігаються не менше ніж 48 годин; ненадання запису без поважних причин оцінюється на користь скаржника (ст. 49 Процесуального кодексу).'],
        retest: [`Призначити переатестацію: ${when(f.at)}, ${f.place || GAP}.`, 'Ухилення від переатестації є підставою для відсторонення (ст. 13 Трудового кодексу).'],
        suspend: [`Тимчасово відсторонити ${f.person.name} від виконання обов’язків строком на ${f.stop ?? 48} год на час перевірки (ст. 13 Трудового кодексу).`],
      }[f.kind] ?? [GAP]),
    ],
  }),
  make({
    key: 'f_check', group: 'f_inner', title: 'Висновок службової перевірки', in: ['ib', 'lead'], by: CORE, law: `${STATUTE}; ст. 26 Трудового кодексу`, lawOf: lawBy('check', 'ст. 26 Трудового кодексу'),
    heading: () => ['ВИСНОВОК', 'службової перевірки'],
    fields: [
      kf({ label: 'Номер перевірки', hint: 'Напр.: УВБ-001' }), person('Щодо кого'), F.text('post', 'Звання та посада', { max: 120 }), F.area('ground', 'Підстава перевірки', { req: true, rows: 2, link: 'summary' }), F.area('facts', 'Що встановлено', { req: true, rows: 5 }),
      F.area('said', 'Пояснення особи', { rows: 3 }), F.area('evidence', 'Докази (кожен — з нового рядка)', { req: true, rows: 3 }), F.text('norm', 'Порушена норма', { suggest: suggest('norms') }),
      F.sel('verdict', 'Висновок', [['yes', 'Порушення підтверджено'], ['part', 'Порушення підтверджено частково'], ['no', 'Порушення не підтверджено']], { req: true }), F.text('offer', 'Пропозиція керівництву', { suggest: ['Оголосити письмову догану', 'Оголосити сувору догану', 'Призначити переатестацію', 'Понизити у званні', 'Звільнити', 'Передати матеріали до ДБР', 'Перевірку закрити'] }), proofs(),
    ],
    titleOf: (f) => f.person.name,
    body: (f, a) => [
      kv('Перевірка', f.kf), kv('Щодо', [who(f.person), f.post].filter(Boolean).join(', ')), kv('Перевірку провів', `${a.signerTitle} ${a.signerName}`),
      ...sec('Підстава', paras(f.ground)), ...sec('Встановлено', paras(f.facts)), ...sec('Пояснення особи', paras(f.said)), ...sec('Докази', items(f.evidence)),
      ...sec('Висновок', `**${a.optLabel('verdict', f.verdict) || GAP}.**${f.norm && f.verdict !== 'no' ? ` Норма: ${f.norm}${/^п\. /.test(f.norm) ? ` (${a.fac.code})` : ''}.` : ''}`, f.offer ? `Пропоную: ${dot(f.offer)}` : null),
    ],
  }),
];

module.exports = { STAFF_DOCS: [...ORDERS, ...STAFF, ...SERVICE, ...SCHOOL, ...INNER], lawBy, chief, worker, post, notSelf, reason, is, suggest, PAPERS };
