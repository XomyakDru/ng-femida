// Спільне для документів фракцій (НПУ, НГУ, СБУ, ДБР, ДВК, ЕМД, ТСН): де є вид документа, хто його підписує,
// як звучить вступ, розділи й таблиці на бланку. Самі документи — faction-staff.js, faction-case.js, faction-special.js.
const { F } = require('./fields');
const { SIDES, POS, FACTIONS, sidesOf } = require('./positions');
const { numbered, lines } = require('./text');
const { H, D, when, day, now, must } = require('./util');

const GAP = '……';
// Види посад (positions.js → kind), від вужчого кола до ширшого
const TOP = ['chief', 'deputy'];
const HEADS = [...TOP, 'head'];
const CMD = [...HEADS, 'vice'];
const CORE = [...CMD, 'tutor', 'staff'];
const ANY = [...CORE, 'trainee'];

const UNITS = Object.keys(SIDES).filter((k) => SIDES[k].faction !== 'dvv');
const tagged = (key, where) => where === '*' || where.some((t) => t === key || t === SIDES[key].faction || SIDES[key].tags.includes(t));

/**
 * Вид документа фракції. in — теги (inv, hr, lead…), фракції чи підрозділи, де він є; only — лише в цих фракціях; by — види посад, які підписують.
 * Гриф — «для службового користування», якщо не вказано restricted: false.
 */
const make = ({ in: where = '*', only = null, by = CORE, ...def }) => ({
  index: 'СЛ', restricted: true, brand: true, ...def,
  sides: UNITS.filter((k) => (!only || only.includes(SIDES[k].faction)) && tagged(k, where)),
  issuers: Object.keys(POS).filter((k) => POS[k].faction && by.includes(POS[k].kind)),
});

// ───────── слова ─────────
const low = (s) => (/^\p{Lu}\p{Ll}/u.test(s ?? '') ? s[0].toLowerCase() + s.slice(1) : s ?? '');
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const dot = (s) => { const t = String(s ?? '').trim(); return !t || /[.!?…]$/.test(t) ? t : `${t}.`; };
/** «Я, сержант поліції **Ім’я**»: з великої — лише керівник органу та його заступники. */
const self = (a) => `Я, ${TOP.includes(a.kind) ? a.signerTitle : low(a.signerTitle)} **${a.signerName}**`;
/** «особа», «особи», «осіб» */
const many = (n, one, few, lots) => (n % 10 === 1 && n % 100 !== 11 ? one : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? few : lots);
const days = (n) => `${n} ${many(n, 'день', 'дні', 'днів')}`;
const count = (n) => (Number(n) || 0).toLocaleString('uk-UA').replace(/\s/g, ' ');

// ───────── бланк: «# Розділ» і «| Рядок | значення» (paper.js малює заголовок і таблицю) ─────────
const flat = (v) => String(v ?? '').replace(/\s*\n\s*/g, '; ').trim();
const kv = (k, v) => (flat(v) ? `| ${k} | ${flat(v)}` : null);
/** Розділ з’являється, лише коли в ньому щось є. */
const sec = (name, ...rows) => { const list = rows.flat(2).filter(Boolean); return list.length ? [`# ${name}`, ...list] : []; };
const paras = (t) => String(t ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
/** Список людей чи речей: кожен рядок — окремий пункт. */
const items = (t) => numbered(lines(t));

// ───────── поля, які є майже в кожному документі ─────────
const person = (label = 'Особа', o = {}) => F.citizen('person', label, { req: true, link: 'person', ...o });
const kf = (o = {}) => F.text('kf', 'Номер справи (кейс-файлу)', { max: 40, link: 'no', hint: 'Напр.: КФ-ВКР-001', ...o });
/** Посилання на докази: на бланку не друкуються, а йдуть у картку повідомлення Discord. */
const proofs = (o = {}) => F.area('proofs', 'Посилання на докази', { rows: 2, card: 'Докази', hint: 'Відео, скріншоти, запис боді-камери. На бланку посилань немає: вони підуть у картку Discord', ...o });
const orgs = ['НПУ', 'СБУ', 'ДБР', 'НГУ', 'ДВК', 'ЕМД', 'ТСН', 'УДО', 'ДВВ', 'Офіс Генерального прокурора', 'Суд першої інстанції', 'Апеляційний суд'];

// ───────── списки, що залежать від підрозділу того, хто працює (me.side) ─────────
const faction = (me) => SIDES[me?.side]?.faction;
const FPOS = Object.keys(POS).filter((k) => POS[k].faction);
/** Посада чи звання своєї фракції; kinds — які саме. */
const rank = (k, label, kinds = ANY, o = {}) => F.sel(k, label, FPOS.filter((p) => kinds.includes(POS[p].kind)).map((p) => [p, POS[p].title]), { allow: (eff, me) => FPOS.filter((p) => POS[p].faction === faction(me)), ...o });
/** Підрозділ своєї фракції (без керівництва). */
const unit = (k, label, o = {}) => F.sel(k, label, UNITS.filter((s) => !SIDES[s].lead).map((s) => [s, `${SIDES[s].name} — ${SIDES[s].full}`]), { allow: (eff, me) => sidesOf(faction(me)), ...o });
const unitName = (k) => SIDES[k]?.full ?? GAP;
/** Кому адресовано: керівник органу, його заступники, начальник свого підрозділу. */
const bosses = (me) => {
  const f = faction(me);
  const own = SIDES[me?.side];
  return [...(own?.mark ? FPOS.filter((k) => POS[k].faction === f && POS[k].of && POS[k].kind === 'head').map((k) => `${POS[k].of} ${own.gen}`) : []), ...FPOS.filter((k) => POS[k].faction === f && TOP.includes(POS[k].kind)).map((k) => POS[k].title)];
};
const to = (o = {}) => F.text('to', 'Кому', { req: true, max: 160, suggest: bosses, card: false, hint: 'Посада та ім’я', ...o });

module.exports = {
  F, GAP, TOP, HEADS, CMD, CORE, ANY, UNITS, FACTIONS, make, low, cap, dot, self, many, days, count, flat, kv, sec, paras, items, person, kf, proofs, orgs, faction, FPOS, rank, unit, unitName, bosses, to,
  numbered, lines, H, D, when, day, now, must,
};
