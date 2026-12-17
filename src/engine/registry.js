// Кадровий реєстр: історія кожної людини за підписаними документами журналу та перевірка, чи сходяться записи.
// Людина впізнається за записом у довіднику «Люди», а де документ його не зберігає — за паспортом або ім’ям.
const { POS, REPRIMANDS, posTitle } = require('./positions');
const { HIRE, postName } = require('./personnel');
const { normPassport, PASSPORT_RE, H, D, when } = require('./util');

const GAP = '……';
const nameKey = (s) => String(s ?? '').toLowerCase().replace(/[’'ʼ`]/g, '\'').replace(/\s+/g, ' ').trim();
const passOf = (v) => { const p = normPassport(v); return PASSPORT_RE.test(p) ? p : ''; };
const known = (s) => (s && !String(s).includes(GAP) ? String(s) : '');
const hireName = (v) => (HIRE.find((x) => x.v === v)?.l ?? '').split(' — ')[0];
const sure = (f, ...keys) => keys.every((k) => known(f[k]));

const LABEL = {
  hire: 'Прийняття на службу', appoint: 'Призначення', reprimand: 'Догана', remark: 'Усне зауваження', lift: 'Зняття стягнення', cancel: 'Скасування стягнення',
  suspend: 'Відсторонення', dismiss: 'Звільнення', blacklist: 'Внесення до чорного списку', unblacklist: 'Виключення з чорного списку', award: 'Нагорода',
};

/** Кадрові події одного документа: who — номер у довіднику або { name, passport }. */
const PICK = {
  hr_hire: (f) => [{ who: f.person, kind: 'hire', post: hireName(f.to) }],
  hr_appoint: (f) => [{ who: f.person, kind: 'appoint', post: sure(f, 'to') ? postName(f.to) : '' }],
  hr_reprimand: (f) => {
    // Друге усне зауваження прирівнюється до письмової догани (ст. 24.1)
    const level = f.kind === 'remark' && f.second ? 'written' : f.kind;
    return [{ who: f.person, kind: level === 'remark' ? 'remark' : 'reprimand', level, had: f.had ?? 0, from: sure(f, 'from') ? postName(f.from) : '', note: `${REPRIMANDS[level]?.name ?? ''}${known(f.violation) ? `: ${f.violation}` : ''}` }];
  },
  hr_lift: (f) => [{ who: f.person, kind: f.action === 'cancel' ? 'cancel' : 'lift', level: f.kind, ref: known(f.repNo).replace(/^№\s*/, ''), note: f.action === 'cancel' ? 'за скаргою' : REPRIMANDS[f.kind]?.name ?? '' }],
  hr_suspend: (f) => [{ who: f.person, kind: 'suspend', hours: f.hours ?? 72, from: sure(f, 'from') ? postName(f.from) : '', note: `на ${f.hours ?? 72} год` }],
  hr_dismiss: (f) => [{ who: f.person, kind: 'dismiss', from: sure(f, 'from') ? postName(f.from) : '', note: known(f.ground) }],
  nak_blacklist: (f) => [{ who: f.person, kind: 'blacklist', days: f.days ?? 0, note: f.days ? `на ${f.days} дн.` : 'безстроково' }],
  nak_unblacklist: (f) => [{ who: f.person, kind: 'unblacklist', note: known(f.reason) }],
  ukz_award: (f) => [{ who: f.recipient, kind: 'award', note: known(f.award) }],
  ukz_appoint: (f) => [f.action === 'dismiss' ? { who: f.person, kind: 'dismiss', note: known(f.ground) } : { who: f.person, kind: 'appoint', post: POS[f.position] ? posTitle(f.position) : '' }],
  roz_ka: (f) => [{ who: f.person, kind: 'appoint', post: POS[f.position]?.title ?? '' }],
  post: (f) => (f.kind === 'suspend' ? [{ who: f.person, kind: 'suspend', hours: f.hours ?? 72, note: `на ${f.hours ?? 72} год` }] : []),
  ukh: (f) => (f.kind === 'judge_suspend' ? [{ who: f.judgePerson, kind: 'suspend', hours: f.hours ?? 72, note: `на ${f.hours ?? 72} год` }] : []),
};

/**
 * docs — підписані документи органу; people — довідник; me(side) — профіль власника (для «me:…»); at — зараз.
 * Повертає { rows, audit, persons: Map(ключ → { ...рядок, history, audit }) }.
 */
function buildRegistry({ docs: signed, people = [], me = () => null, at = Date.now() }) {
  // «me:орган» у підписаному документі — той персонаж, що підписував (meAs), а не теперішній
  const freeze = (v, id, as, depth = 0) => {
    if (v === id) return { name: as.name, passport: as.passport };
    if (depth > 4 || !v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map((x) => freeze(x, id, as, depth + 1));
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, freeze(x, id, as, depth + 1)]));
  };
  const docs = signed.map((d) => (d.meAs && d.meAs.name ? { ...d, fields: freeze(d.fields, `me:${d.side}`, d.meAs) } : d));
  const byId = new Map(people.map((p) => [p.id, p]));
  const clean = (s) => String(s).replace(/\s+/g, ' ').trim();
  const who = (w) => {
    if (typeof w === 'string') {
      const p = w.startsWith('me:') ? me(w.slice(3)) : byId.get(w);
      return p && known(p.name) ? { id: w, name: p.name, passport: passOf(p.passport) } : null;
    }
    return w && known(w.name) ? { id: null, name: clean(w.name), passport: passOf(w.passport) } : null;
  };

  // ---------- хто є хто ----------
  const mentions = [];
  for (const d of [...docs].sort((a, b) => a.publishedAt - b.publishedAt || (a.createdAt ?? 0) - (b.createdAt ?? 0))) {
    let found = [];
    try { found = PICK[d.type]?.(d.fields ?? {}) ?? []; } catch { found = []; }
    for (const e of found) {
      const p = who(e.who);
      if (p) mentions.push({ ...e, person: p, doc: d });
    }
  }
  // Довідник: людина з таким паспортом, або з таким ім’ям, якщо паспорт збігається чи не вказаний (лише коли збіг один)
  const one = (list) => (list.length === 1 ? list[0].id : null);
  const fromBook = ({ name, passport }) => (passport ? one(people.filter((p) => passOf(p.passport) === passport))
    ?? one(people.filter((p) => nameKey(p.name) === nameKey(name) && !passOf(p.passport))) : one(people.filter((p) => nameKey(p.name) === nameKey(name))));
  for (const m of mentions) m.person.id ??= fromBook(m.person);
  // Без паспорта приєднуємо до того, в кого таке саме ім’я і хто має паспорт, якщо такий один
  const named = new Map();
  for (const { person: p } of mentions) {
    if (p.id || !p.passport) continue;
    const k = nameKey(p.name);
    named.set(k, new Set([...(named.get(k) ?? []), p.passport]));
  }
  const keyOf = (p) => {
    if (p.id) return `id:${p.id}`;
    if (p.passport) return `pp:${p.passport}`;
    const pp = named.get(nameKey(p.name));
    return pp?.size === 1 ? `pp:${[...pp][0]}` : `n:${nameKey(p.name)}`;
  };

  const persons = new Map();
  for (const m of mentions) {
    const key = keyOf(m.person);
    if (!persons.has(key)) persons.set(key, { key, personId: null, name: '', passport: '', mentions: [] });
    const x = persons.get(key);
    x.mentions.push(m);
    x.name = m.person.name;
    x.passport = m.person.passport || x.passport;
    if (m.person.id) x.personId = m.person.id;
  }

  // ---------- історія й стан ----------
  const audit = [];
  for (const x of persons.values()) {
    const book = x.personId && (x.personId.startsWith('me:') ? me(x.personId.slice(3)) : byId.get(x.personId));
    if (book) Object.assign(x, { name: book.name, passport: passOf(book.passport) || x.passport });
    const issue = (m, text) => audit.push({ key: x.key, name: x.name, docId: m?.doc.id ?? null, regNo: m?.doc.regNo ?? '', date: m?.doc.publishedAt ?? null, text });
    const s = { post: '', seen: '', ever: false, serving: false, gone: null, active: [], suspended: 0, black: null };
    x.history = x.mentions.map((m) => {
      const { doc: d } = m;
      const row = { docId: d.id, regNo: d.regNo, date: d.publishedAt, kind: m.kind, label: LABEL[m.kind], text: [m.post, m.from && m.kind !== 'appoint' ? `посада: ${m.from}` : '', m.note].filter(Boolean).join(' · '), annulled: d.status === 'annulled' };
      if (row.annulled) return row;
      const t = d.publishedAt;
      const tag = `${row.label} ${d.regNo}`;
      if (m.from) s.seen = m.from;
      switch (m.kind) {
        case 'hire':
        case 'appoint':
          if (s.black && (s.black.until === null || t < s.black.until)) issue(m, `${tag}: на той момент особа була в чорному списку (${s.black.regNo}).`);
          Object.assign(s, { post: m.post || s.post, ever: true, serving: true, gone: null });
          break;
        case 'reprimand': {
          const prev = s.active.filter((r) => r.level !== 'remark');
          if (prev.length) {
            const points = s.active.reduce((n, r) => n + (REPRIMANDS[r.level]?.points ?? 0), 0);
            issue(m, `${tag}: оголошена, коли ще не знята догана ${prev.at(-1).regNo}.${Math.min(3, points) !== m.had ? ` У документі вказано балів: ${m.had}, за журналом: ${points}.` : ''}`);
          }
          s.active.push({ level: m.level, regNo: d.regNo, docId: d.id });
          break;
        }
        case 'remark': s.active.push({ level: 'remark', regNo: d.regNo, docId: d.id }); break;
        case 'lift':
        case 'cancel': {
          // Спершу — стягнення з номером, указаним у документі, далі — того самого виду, далі — останнє
          const i = [(r) => m.ref && r.regNo === m.ref, (r) => m.level && r.level === m.level, () => true].map((ok) => s.active.findLastIndex(ok)).find((n) => n >= 0) ?? -1;
          if (i < 0) issue(m, `${tag}: у журналі немає чинного стягнення цієї особи на той момент.`);
          else s.active.splice(i, 1);
          break;
        }
        case 'suspend': s.suspended = Math.max(s.suspended, t + (Number(m.hours) || 72) * H); break;
        case 'dismiss':
          if (!s.ever) issue(m, `${tag}: у журналі немає прийняття чи призначення цієї особи. Можливо, її прийняли ще до ведення журналу.`);
          else if (s.gone) issue(m, `${tag}: особу вже звільнено документом ${s.gone}.`);
          Object.assign(s, { serving: false, gone: d.regNo, suspended: 0 });
          break;
        case 'blacklist': s.black = { regNo: d.regNo, docId: d.id, until: m.days ? t + m.days * D : null }; break;
        case 'unblacklist':
          if (!s.black || (s.black.until !== null && t >= s.black.until)) issue(m, `${tag}: у журналі немає чинного внесення цієї особи до чорного списку.`);
          s.black = null;
          break;
        default:
      }
      return row;
    });
    const reprimands = s.active.filter((r) => r.level !== 'remark');
    const points = s.active.reduce((n, r) => n + (REPRIMANDS[r.level]?.points ?? 0), 0);
    if (points >= 3 && !s.gone) issue(null, `Накопичено ${points}/3 балів стягнень, звільнення в журналі немає.`);
    if (!x.passport) issue(null, 'Не вказано номер паспорта. Допишіть його в довіднику «Люди» або в наступних документах.');
    const black = s.black && (s.black.until === null || at < s.black.until) ? { regNo: s.black.regNo, docId: s.black.docId, until: s.black.until } : null;
    Object.assign(x, {
      position: s.gone ? '' : s.post || s.seen, lastPosition: s.post || s.seen, state: s.gone ? 'dismissed' : s.serving ? 'serving' : '',
      dismissedBy: s.gone, reprimands: reprimands.map(({ regNo, docId, level }) => ({ regNo, docId, name: REPRIMANDS[level]?.name ?? '' })), points,
      suspendedUntil: s.suspended > at ? s.suspended : null, blacklisted: black,
      events: x.history.filter((h) => !h.annulled).length, last: x.history.at(-1)?.date ?? null,
    });
    delete x.mentions;
  }

  audit.sort((a, b) => (a.date ?? Infinity) - (b.date ?? Infinity) || a.name.localeCompare(b.name, 'uk'));
  for (const x of persons.values()) x.audit = audit.filter((a) => a.key === x.key);
  const rows = [...persons.values()].sort((a, b) => a.name.localeCompare(b.name, 'uk')).map(({ history, audit: own, ...r }) => ({ ...r, issues: own.length }));
  return { rows, audit, persons };
}

/** Стан людини одним рядком — для таблиці. */
const stateText = (r) => [
  r.state === 'dismissed' ? 'звільнено' : r.state === 'serving' ? 'на службі' : '',
  r.suspendedUntil ? `відсторонено до ${when(r.suspendedUntil)}` : '',
  r.blacklisted ? `у чорному списку${r.blacklisted.until ? ` до ${when(r.blacklisted.until)}` : ' безстроково'}` : '',
].filter(Boolean).join(', ');

module.exports = { buildRegistry, stateText, nameKey, LABEL };
