// Справи підрозділу: кейс-файл, затримання, службова перевірка, пацієнт, засуджений, поставка, матеріал…
// Справа збирає документи докупи, веде їх за етапами, підставляє свої дані в нові бланки й пам’ятає строк.
// У Discord вона — гілка: картка справи зверху, документи під нею. link — її адреса, posted — яку картку туди вже скопійовано.
const { F, normalize } = require('./fields');
const { SIDES } = require('./positions');
const { H, D, must, now, day } = require('./util');

const MIN = 60 * 1000;
const title = (label, o = {}) => F.text('title', label, { req: true, max: 160, ...o });
const person = (label, o = {}) => F.citizen('person', label, { req: true, passport: false, ...o });
const article = (o = {}) => F.text('article', 'Кваліфікація (статті)', { max: 200, ...o });
const summary = (label = 'Суть', o = {}) => F.area('summary', label, { rows: 3, ...o });
const due = (label, o = {}) => F.datetime('due', label, o);
const note = () => F.area('note', 'Нотатки (лише для вас, у Discord не йдуть)', { rows: 3 });
const BUREAU = 'dbr';

/**
 * tags — у яких підрозділах; pre — перед номером (null — позначка підрозділу: «УВБ-001»); main — вид, що бере номер справи;
 * start — види, які самі відкривають справу; moves — куди справа переходить після підписання; stages — етапи; end — завершальні;
 * make — документи, які створюють просто зі справи; term(f, side) — строк, якщо його не вписали; what — як назвати строк у «Сьогодні»; event — нагадувати лише про майбутнє.
 */
const KINDS = {
  case: {
    tags: ['inv', 'dbr_lead'], many: 'Справи', one: 'Справа', add: 'Нова справа', pre: 'КФ', main: 'kf', start: ['kf'], what: 'строк розслідування',
    make: ['kf', 'p_talk', 'p_search', 'p_detain', 'p_motion', 'p_plan', 'p_wanted', 'p_ruling', 'p_sp', 'p_charge', 'f_letter', 'f_task'],
    stages: [['work', 'В роботі'], ['check', 'На погодженні'], ['court', 'У суді'], ['done', 'Закрито']], end: ['done'],
    fields: [title('Назва або суть справи'), person('Головний фігурант', { req: false }), article(), F.area('source', 'Підстава та джерело', { rows: 2 }), summary('Опис'), F.text('lead', 'Ведучий слідчий'), due('Строк розслідування', { hint: 'ДБР: 7 днів, керівник СУ продовжує до 14, Директор — до 30' }), note()],
    moves: { p_motion: 'check', p_charge: 'court', p_ruling: (f) => ({ close: 'done', open: 'work' }[f.kind]) }, term: (f, side, at) => (SIDES[side].faction === BUREAU ? at + 7 * D : null),
  },
  detain: {
    tags: ['patrol'], not: ['inv'], many: 'Затримання', one: 'Затримання', add: 'Нове затримання', pre: 'ЗТ', start: ['p_detain'], what: 'спливає 60 хв затримання',
    make: ['p_detain', 'p_search', 'p_talk', 'p_hand', 'p_admin', 'p_wanted'],
    stages: [['held', 'Затримано'], ['papers', 'Оформлено'], ['moved', 'Передано'], ['done', 'Завершено']], end: ['moved', 'done'],
    fields: [person('Кого затримано'), article({ req: true }), F.datetime('at', 'Коли обмежено свободу', { req: true }), F.text('place', 'Місце'), summary('Обставини'), note()],
    moves: { p_detain: (f) => (f.decision === 'release' ? 'done' : 'papers'), p_hand: 'moved' }, term: (f) => (f.at ? f.at + 60 * MIN : null),
  },
  check: {
    tags: ['ib'], many: 'Перевірки', one: 'Службова перевірка', add: 'Нова перевірка', pre: null, start: ['f_check_open', 't_review'], what: 'строк стягнення (7 днів)',
    make: ['f_check_open', 'p_talk', 't_review', 'f_check', 'f_penalty', 'f_suspend', 'f_dismiss', 'f_letter'],
    stages: [['open', 'Відкрито'], ['work', 'Збираються матеріали'], ['ready', 'На рішенні'], ['done', 'Закрито']], end: ['done'],
    fields: [person('Щодо кого'), F.text('post', 'Звання та посада', { max: 120 }), summary('Підстава', { req: true }), F.text('source', 'Хто звернувся'), due('Строк', { hint: 'Порожньо — 7 календарних днів (ст. 26 Трудового кодексу)' }), note()],
    moves: { f_check_open: 'work', p_talk: 'work', f_check: 'ready', t_review: 'ready', f_penalty: 'done' }, term: (f, side, at) => at + 7 * D,
  },
  op: {
    tags: ['swat'], many: 'Операції', one: 'Операція', add: 'Нова операція', pre: 'ОП', start: ['p_plan'], what: 'початок операції', event: true,
    make: ['p_plan', 'p_result', 'p_hand', 'f_report', 'f_act'],
    stages: [['plan', 'Планується'], ['ready', 'Затверджено'], ['run', 'Проводиться'], ['done', 'Завершено']], end: ['done'],
    fields: [title('Назва операції'), F.text('place', 'Місце'), F.datetime('at', 'Початок'), summary('Мета'), F.text('lead', 'Керівник операції'), note()],
    moves: { p_plan: 'ready', p_result: 'done' }, term: (f) => f.at ?? null,
  },
  convict: {
    tags: ['guard'], many: 'Засуджені', one: 'Засуджений', add: 'Прийняти засудженого', pre: 'ЗС', start: ['d_intake'], what: 'кінець строку покарання',
    make: ['d_intake', 'd_traits', 'd_visit', 'd_shake', 'd_cell', 'd_parole', 'd_convoy', 'd_out'],
    stages: [['in', 'Відбуває покарання'], ['cell', 'У ДІЗО'], ['parole', 'УДЗ на розгляді'], ['out', 'Звільнено']], end: ['out'],
    fields: [person('Засуджений'), article(), F.text('term', 'Строк покарання', { hint: 'Напр.: 4 роки (40 хв)' }), due('Кінець строку'), F.text('cell', 'Блок і камера'), summary('Особливі відмітки'), note()],
    moves: { d_intake: 'in', d_cell: 'cell', d_parole: 'parole', d_out: 'out' },
  },
  patient: {
    tags: ['med'], many: 'Пацієнти', one: 'Пацієнт', add: 'Новий пацієнт', pre: 'ПЦ', start: ['m_call', 'm_op'], what: 'повторний огляд', event: true,
    make: ['m_call', 'm_exam', 'm_op', 'm_rx', 'm_sick', 'm_card'],
    stages: [['new', 'Звернення'], ['care', 'Лікування'], ['watch', 'Спостереження'], ['done', 'Виписано']], end: ['done'],
    fields: [person('Пацієнт'), summary('Скарги або діагноз'), F.text('source', 'Лікар'), due('Повторний огляд'), note()],
    moves: { m_call: (f) => (['done', 'refuse', 'false'].includes(f.result) ? 'done' : 'care'), m_op: 'watch', m_sick: 'watch', m_card: 'done' },
  },
  place: {
    tags: ['san'], many: 'Заклади', one: 'Перевірка закладу', add: 'Нова перевірка закладу', pre: 'СН', start: ['m_san'], what: 'строк усунення порушень',
    make: ['m_san', 'f_letter'],
    stages: [['plan', 'Заплановано'], ['fix', 'Усувають порушення'], ['done', 'Закрито']], end: ['done'],
    fields: [title('Заклад'), F.text('place', 'Адреса'), summary('Що перевірити'), due('Строк'), note()], moves: { m_san: (f) => (f.demand ? 'fix' : 'done') },
  },
  cargo: {
    tags: ['log'], many: 'Поставки', one: 'Поставка', add: 'Нова поставка', pre: 'ПС', start: ['g_cargo'], what: 'виїзд колони', event: true,
    make: ['g_cargo', 'f_act', 'f_report'],
    stages: [['ask', 'Замовлено'], ['road', 'Колона в дорозі'], ['got', 'Доставлено'], ['lost', 'Втрачено']], end: ['got', 'lost'],
    fields: [F.text('org', 'Отримувач', { req: true, max: 120, suggest: ['НПУ', 'СБУ', 'ДВВ', 'ЕМД', 'ДВК', 'ДБР', 'НГУ'] }), F.sel('cargo', 'Вантаж', ['Зброя', 'Техніка', 'Медикаменти', 'Матеріали'], { req: true }), F.num('n', 'Кількість', { min: 1 }), F.datetime('at', 'Виїзд'), F.text('lead', 'Командир колони'), note()],
    moves: { g_cargo: (f) => (f.result === 'lost' ? 'lost' : 'got') }, term: (f) => f.at ?? null, titleOf: (f) => `${f.org}: ${String(f.cargo ?? '').toLowerCase()}${f.n ? `, ${f.n.toLocaleString('uk-UA').replace(/\s/g, ' ')}` : ''}`,
  },
  flight: {
    tags: ['air'], many: 'Вильоти', one: 'Виліт', add: 'Новий виліт', pre: 'ВЛ', start: ['g_flight'], what: 'виліт', event: true,
    make: ['g_flight', 'f_act', 'f_report'],
    stages: [['plan', 'Заплановано'], ['air', 'У повітрі'], ['done', 'Завершено']], end: ['done'],
    fields: [title('Завдання'), F.datetime('at', 'Виліт'), F.text('lead', 'Пілот'), summary('Маршрут і вказівки'), note()], moves: { g_flight: (f) => (f.result ? 'done' : 'plan') }, term: (f) => f.at ?? null,
  },
  story: {
    tags: ['news'], many: 'Матеріали', one: 'Матеріал', add: 'Новий матеріал', pre: 'МТ', start: ['t_air', 't_news'], what: 'вихід матеріалу', event: true,
    make: ['t_ask', 't_accr', 't_air', 't_news', 't_review', 't_fix'],
    stages: [['idea', 'Ідея'], ['work', 'Готується'], ['air', 'Вийшов'], ['done', 'Архів']], end: ['done'],
    fields: [title('Тема'), summary('Про що'), F.text('lead', 'Автор або ведучий'), F.datetime('at', 'Коли вихід'), note()], moves: { t_air: 'work', t_ask: 'work', t_accr: 'work', t_news: 'air', t_fix: 'done' }, term: (f) => f.at ?? null,
  },
  ad: {
    tags: ['news'], many: 'Реклама', one: 'Замовлення реклами', add: 'Нове замовлення', pre: 'РК', start: ['t_ad'], what: 'кінець розміщення',
    make: ['t_ad', 't_review', 'f_letter'],
    stages: [['ask', 'Заявка'], ['live', 'Виходить'], ['done', 'Завершено']], end: ['done'],
    fields: [title('Замовник'), person('Представник', { req: false }), summary('Що рекламуємо'), due('Розмістити до'), note()], moves: { t_ad: 'live' },
  },
  cadet: {
    tags: ['hr'], many: 'Кандидати', one: 'Кандидат', add: 'Новий кандидат', pre: 'КД', start: ['f_interview'], what: 'кінець навчання',
    make: ['f_interview', 'f_hire', 'f_lesson', 'f_exam', 'f_diploma', 'g_ticket', 'f_cert'],
    stages: [['talk', 'Співбесіда'], ['study', 'Навчання'], ['exam', 'Іспити'], ['done', 'На службі'], ['no', 'Відмова']], end: ['done', 'no'],
    fields: [person('Кандидат'), F.text('post', 'На яку посаду', { max: 120 }), summary('Досвід, враження'), due('Завершити навчання до'), note()],
    moves: { f_interview: (f) => (f.verdict === 'no' ? 'no' : 'study'), f_hire: 'study', f_lesson: 'study', f_exam: 'exam', f_diploma: 'done', g_ticket: 'done' },
  },
  task: {
    tags: ['lead'], many: 'На контролі', one: 'Питання', add: 'Нове питання', pre: 'ПТ', start: [], what: 'строк',
    make: ['f_order', 'f_task', 'f_letter', 'f_report'],
    stages: [['new', 'Нове'], ['work', 'Виконується'], ['wait', 'Чекає рішення'], ['done', 'Виконано']], end: ['done'],
    fields: [title('Питання'), F.text('lead', 'Відповідальний'), summary('Що потрібно'), due('Строк'), note()], moves: { f_task: 'work', f_letter: 'wait', f_order: 'work' },
  },
};

/** Які справи веде підрозділ — у порядку його напрямів роботи. */
const kindsOf = (side) => {
  const { tags = [] } = SIDES[side] ?? {};
  const list = [side, ...tags].flatMap((t) => Object.keys(KINDS).filter((k) => KINDS[k].tags.includes(t) && !KINDS[k].not?.some((x) => tags.includes(x))));
  return [...new Set(list)];
};
const nameOf = (kind, f = {}) => KINDS[kind].titleOf?.(f) ?? (f.title || f.person?.name || KINDS[kind].one);
const stageOf = (row) => KINDS[row.kind].stages.find(([k]) => k === row.stage)?.[1] ?? '';
const empty = (v) => v === undefined || v === null || v === '' || (typeof v === 'object' && !v.name && !Array.isArray(v));

class Folders {
  constructor(store, docs) { Object.assign(this, { store, docs }); }

  list(side = this.docs.side) { return this.store.list('folders').filter((x) => x.side === side); }
  get(id) {
    const row = this.store.get('folders', id);
    must(row && KINDS[row.kind], 'Справу не знайдено.');
    return row;
  }

  // ---------- номер ----------
  counter(side, kind) { return `folder:${side}:${kind}`; }
  prefix(side, kind) {
    const { mark } = SIDES[side];
    const { pre } = KINDS[kind];
    return [pre, mark].filter(Boolean).join('-') || 'СПРАВА';
  }
  /** Кейс-файл нумерується разом із документами «КФ», решта — власним рахунком. */
  takeNo(side, kind) {
    if (KINDS[kind].main) return this.docs.takeNo(KINDS[kind].pre, '');
    const key = this.counter(side, kind);
    const n = (this.store.data.counters[key] ?? 0) + 1;
    this.store.data.counters[key] = n;
    return `${this.prefix(side, kind)}-${String(n).padStart(3, '0')}`;
  }

  /** Індекс документів, з якими справа ділить рахунок («КФ»), або порожньо. */
  label(row) { return KINDS[row.kind]?.main ? KINDS[row.kind].pre : ''; }
  /** Кейс-файл перейменовано — справа має той самий номер. */
  renumbered(doc, old) {
    const row = doc.folder && this.store.get('folders', doc.folder);
    if (row && KINDS[row.kind].main === doc.type && row.no === old) { row.no = doc.regNo; this.note(row, `Новий номер: ${doc.regNo}`); }
  }
  /** Прибрано справу з останнім номером — він знову вільний, якщо його не має документ. */
  freeNo(row) {
    const label = this.label(row);
    const key = label ? this.docs.counterKey(label) : this.counter(row.side, row.kind);
    const n = label ? this.docs.countOf(label, row.no) : Number(row.no.match(/-(\d+)$/)?.[1]);
    if (n && this.store.data.counters[key] === n && !this.store.list('docs').some((d) => d.side === row.side && d.regNo === row.no)) this.store.data.counters[key] = n - 1;
  }

  // ---------- картка ----------
  save({ id, kind, stage, no, ...input }) {
    const side = this.docs.side;
    const old = id ? this.get(id) : null;
    const key = old?.kind ?? kind;
    must(KINDS[key] && kindsOf(side).includes(key), 'Такі справи цей підрозділ не веде.');
    const def = KINDS[key];
    const f = normalize(def.fields, input, { db: this.docs.lookup() });
    const row = old ?? this.store.insert('folders', { side, kind: key, no: '', stage: def.stages[0][0], docs: [], log: [], link: '', posted: null });
    const at = old?.createdAt ?? now();
    if (!row.no) row.no = String(no ?? '').trim().slice(0, 40) || this.takeNo(side, key);
    else if (String(no ?? '').trim()) row.no = String(no).trim().slice(0, 40);
    row.f = f;
    row.title = nameOf(key, f);
    row.due = f.due ?? def.term?.(f, side, at) ?? null;
    row.updatedAt = now();
    if (!old) this.note(row, 'Відкрито');
    if (stage) this.move(row, stage);
    this.store.save();
    return row;
  }

  /** doc — рядок про документ: на сторінці справи його показує сам документ. */
  note(row, text, doc = '') { row.log = [...(row.log ?? []), { at: now(), text, ...(doc ? { doc } : {}) }].slice(-200); row.updatedAt = now(); }

  /** Новий етап справи. Повертає true, якщо він змінився. */
  move(row, stage, why = '') {
    const def = KINDS[row.kind];
    must(def.stages.some(([k]) => k === stage), 'Невідомий етап.');
    if (row.stage === stage) return false;
    row.stage = stage;
    this.note(row, `${stageOf(row)}${why ? ` — ${why}` : ''}`);
    return true;
  }
  setStage(id, stage) {
    const row = this.get(id);
    const moved = this.move(row, stage);
    this.store.save();
    return moved;
  }

  /** Справу прибрано; її документи лишаються в журналі. */
  remove(id) {
    const row = this.get(id);
    for (const d of row.docs) { const doc = this.store.get('docs', d); if (doc?.folder === id) delete doc.folder; }
    this.store.remove('folders', id);
    this.freeNo(row);
    this.store.save();
  }
  /** Покласти в справу вже підписаний документ (null — забрати з неї). */
  file(docId, id) {
    const doc = this.docs.get(docId);
    const old = doc.folder && this.store.get('folders', doc.folder);
    if (old) { old.docs = old.docs.filter((x) => x !== docId); this.note(old, `Вилучено ${doc.regNo}`); }
    delete doc.folder;
    if (id) {
      const row = this.get(id);
      must(row.side === doc.side, 'Справа належить іншому підрозділу.');
      row.docs = [...row.docs, docId].sort((a, b) => (this.store.get('docs', a)?.publishedAt ?? 0) - (this.store.get('docs', b)?.publishedAt ?? 0));
      doc.folder = id;
      this.note(row, `Додано ${doc.regNo}`, docId);
    }
    this.store.save();
    return doc;
  }

  // ---------- документи справи ----------
  /** Дані справи → поля бланка (поля з link у faction-*.js). */
  prefill(def, row) {
    const from = (link) => (link === 'no' ? row.no : row.f?.[link]);
    const out = {};
    for (const x of def.fields) {
      if (x.type === 'list') {
        const inner = x.fields.find((y) => y.link);
        const v = inner && from(inner.link);
        if (inner && !empty(v)) out[x.k] = [{ [inner.k]: v }];
      } else if (x.link && !empty(from(x.link))) out[x.k] = from(x.link);
    }
    return out;
  }
  /** Чого бракувало у справі — з підписаного документа. */
  learn(def, row, fields) {
    const known = new Set(KINDS[row.kind].fields.map((x) => x.k));
    for (const x of def.fields) if (x.link && known.has(x.link) && empty(row.f?.[x.link]) && !empty(fields[x.k])) row.f = { ...row.f, [x.link]: fields[x.k] };
    row.title = nameOf(row.kind, row.f);
    row.due = row.f.due ?? row.due ?? KINDS[row.kind].term?.(row.f, row.side, row.createdAt) ?? null;
  }
  /** Номер документа, що і є справою («КФ»): перший — номер справи, наступні редакції — «/2», «/3». */
  mainNo(def, folderId) {
    const row = folderId && this.store.get('folders', folderId);
    if (!row || KINDS[row.kind]?.main !== def.key) return null;
    const n = row.docs.filter((id) => this.store.get('docs', id)?.type === def.key).length;
    return n ? `${row.no}/${n + 1}` : row.no;
  }

  /** Підписано документ: він лягає у свою справу, справа переходить на наступний етап. Без справи — відкривається нова, якщо цей вид її починає. */
  onSigned(def, doc, folderId) {
    let row = folderId ? this.store.get('folders', folderId) : null;
    if (row && row.side !== doc.side) row = null;
    if (!row) {
      const kind = kindsOf(doc.side).find((k) => KINDS[k].start.includes(def.key));
      if (!kind || (def.key === 'f_check_open' && doc.fields.kf)) return this.byNo(doc);
      row = this.store.insert('folders', { side: doc.side, kind, no: KINDS[kind].main === def.key ? doc.regNo : this.takeNo(doc.side, kind), stage: KINDS[kind].stages[0][0], docs: [], log: [], link: '', posted: null, f: {}, title: '', due: null });
      this.note(row, 'Відкрито');
    }
    return this.attach(def, doc, row);
  }
  /** У документі вписано номер наявної справи — він належить їй. */
  byNo(doc) {
    const row = doc.fields.kf && this.list(doc.side).find((x) => x.no === doc.fields.kf);
    return row ? this.attach({ ...this.docs.typeOf(doc) }, doc, row) : null;
  }
  attach(def, doc, row) {
    row.docs = [...(row.docs ?? []).filter((x) => x !== doc.id), doc.id];
    this.learn(def, row, doc.fields);
    this.note(row, `${def.title} ${doc.regNo}`, doc.id);
    if (def.key === 'p_ruling' && doc.fields.kind === 'term' && doc.fields.days) { row.due = row.createdAt + doc.fields.days * D; row.f = { ...row.f, due: row.due }; this.note(row, `Строк продовжено до ${day(row.due)}`); }
    const to = KINDS[row.kind].moves[def.key];
    const stage = typeof to === 'function' ? to(doc.fields) : to;
    if (stage) this.move(row, stage, doc.regNo);
    doc.folder = row.id;
    return row;
  }

  /** Строки справ для «Сьогодні»: що минуло або настає протягом within. */
  deadlines(side, within = 24 * H) {
    const t = now();
    return this.list(side).filter((x) => KINDS[x.kind] && x.due && !KINDS[x.kind].end.includes(x.stage) && x.due - t <= within && (!KINDS[x.kind].event || x.due >= t))
      .map((x) => ({ kind: 'folder', id: x.id, no: x.no, title: x.title, what: KINDS[x.kind].what, at: x.due, late: x.due < t, event: Boolean(KINDS[x.kind].event) }));
  }
}

module.exports = { Folders, KINDS, kindsOf, stageOf };
