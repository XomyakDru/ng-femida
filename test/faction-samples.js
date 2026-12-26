// Приклади документів фракцій з вигаданими людьми: [підрозділ, посада, вид, поля]. NOW — той самий незмінний час, що й у samples.js.
const { NOW } = require('./samples');

const H = 3600e3;
const D = 24 * H;
const petro = { name: 'Петро Умовний', passport: '777' };
const hanna = { name: 'Ганна Приклад', passport: '55' };
const ivan = { name: 'Іван Зразок', passport: '1204' };
const link = 'https://imgur.com/abc';
const S = [];
const add = (side, position, type, ...inputs) => { for (const i of inputs) S.push([side, position, type, i]); };

// ───────── накази та листи ─────────
add('npu_lead', 'npu_chief', 'f_order', { title: 'Про посилене патрулювання', points: 'ВРПП забезпечити патрулювання центру міста з 19:00 до 23:00.\nКОРД перебувати в резерві.', control: 'self' }, { title: 'Про порядок звітів', basis: 'з метою впорядкування звітності,', points: 'Подавати звіти щосуботи.', control: 'heads' });
add('sbu_lead', 'sbu_deputy', 'f_order', { title: 'Про шикування', points: 'Провести шикування о 20:00.', control: 'none' });
add('ngu_lead', 'ngu_chief', 'f_pass', { person: petro, org: 'Прокурор, ОГП', area: 'Форт-Занкудо', purpose: 'Перевірка умов служби', from: NOW, till: NOW + 5 * H, escort: true });
add('dbr_su', 'dbr_uhead', 'f_letter', { org: 'НПУ', subject: 'Про надання відеозапису', text: 'Просимо надати запис боді-камери.\nПеріод: 05.12.2026, 18:00–19:00.', kf: 'КФ-СУ-003', hours: 12 });
add('tsn_cak', 'tsn_uvice', 'f_letter', { org: 'ЕМД', subject: 'Про спільний ефір', text: 'Запрошуємо на ефір про першу допомогу.' });
add('emd_lead', 'emd_chief', 'f_ban', { person: petro, post: 'Фельдшер', ground: 'Звільнення за корупційний чи тяжкий злочин', text: 'Привласнення коштів каси.', basisNo: 'НАК-014 від 05.12.2026', days: 90 });
add('dvk_lead', 'dvk_deputy', 'f_money', { from: NOW - 6 * D, till: NOW, start: 100000, income: 250000, rows: [{ name: 'Премії особовому складу', sum: 180000 }, { name: 'Спорядження', sum: 20000 }], people: 12, note: 'Без зауважень.' });
add('sbu_vkpp', 'sbu_uhead', 'f_cert', { person: petro, kind: 'serve', post: 'Агент', since: NOW - 30 * D, where: 'За місцем вимоги' }, { person: hanna, kind: 'clean', post: 'Стажер', where: 'НПУ' });

// ───────── кадрові акти ─────────
add('npu_ukz', 'npu_uhead', 'f_hire', { person: petro, to: 'npu_cadet', papers: ['Паспорт', 'Дійсна медична карта', 'Немає в Чорному списку'], days: 7, basis: 'Висновок співбесіди' });
add('ngu_lead', 'ngu_chief', 'f_hire', { person: petro, to: 'ngu_cadet', papers: ['Паспорт', 'Дійсна медична карта', 'Немає в Чорному списку'], more: [{ person: hanna }, { person: ivan }] });
add('sbu_lead', 'sbu_chief', 'f_hire', { person: petro, to: 'sbu_trainee', unit: 'sbu_vkpp', papers: ['Паспорт', 'Дійсна медична карта', 'Військовий квиток', 'Немає в Чорному списку'] });
add('npu_lead', 'npu_chief', 'f_rank', { action: 'up', person: petro, from: 'npu_private', to: 'npu_corporal', basis: 'виконано нормативи системи підвищень' }, { action: 'up', person: petro, to: 'npu_corporal', basis: 'звіти прийнято', more: [{ person: hanna, to: 'npu_sgt' }] }, { action: 'down', person: petro, from: 'npu_sgt', to: 'npu_corporal', basis: 'систематичні порушення дисципліни' });
add('ngu_sso', 'ngu_uhead', 'f_rank', { action: 'early', person: petro, to: 'ngu_sgt', basis: 'звільнення заручників 04.12.2026' });
add('npu_lead', 'npu_deputy', 'f_move', { action: 'appoint', person: petro, post: 'npu_uhead', of: 'npu_vkr', basis: 'рішення керівництва' }, { action: 'move', person: petro, unit: 'npu_kord', basis: 'рапорт співробітника' }, { action: 'acting', person: petro, post: 'npu_uhead', of: 'npu_uvb', absent: 'Ганна Приклад', days: 5 }, { action: 'free', person: petro, post: 'npu_uvice', of: 'npu_vrpp' });
add('emd_al', 'emd_uhead', 'f_move', { action: 'move', person: hanna, unit: 'emd_psid', basis: 'власне бажання' });
add('npu_vkr', 'npu_uhead', 'f_penalty', { person: petro, post: 'сержант поліції', kind: 'written', had: 1, norm: 'п. 2.1 — недбалість на посту', at: NOW - 20 * H, facts: 'Спав на робочому місці під час зміни.', evidence: 'Відеозапис боді-камери', workoff: 'Повторний залік зі Статуту НПУ', proofs: link });
add('ngu_vsp', 'ngu_uhead', 'f_penalty', { person: petro, kind: 'fine', sum: 5000, norm: 'п. 2.4 — порушення форми одягу', facts: 'Ніс службу в цивільному одязі.', evidence: 'Службовий рапорт' });
add('dvk_lead', 'dvk_chief', 'f_penalty', { person: petro, kind: 'strict', had: 1, norm: 'п. 1.4 — суперечка з керівництвом', facts: 'Публічно оскаржував наказ.', evidence: 'Свідчення очевидців' });
add('emd_shmd', 'emd_uvice', 'f_lift', { action: 'lift', person: petro, kind: 'written', repNo: 'НАК-ШМД-002', basis: 'допомогу надано 30 пацієнтам' }, { action: 'expire', person: petro, kind: 'written' });
add('sbu_orv', 'sbu_uhead', 'f_lift', { action: 'cancel', person: petro, kind: 'strict', repNo: 'НАК-003', basis: 'порушення не підтверджено' });
add('dbr_lead', 'dbr_chief', 'f_suspend', { person: petro, post: 'агент ДБР', hours: 48, ground: 'службова перевірка СЛ-СУ-004' });
add('npu_lead', 'npu_chief', 'f_dismiss', { person: petro, post: 'капрал поліції', ground: 'За власним бажанням (ст. 11 Трудового кодексу)', ban: 'none', gear: true }, { person: petro, ground: 'Прогул понад 3 календарні дні (ст. 12 Трудового кодексу)', ban: 'inner', days: 30, more: [{ person: hanna }] });
add('tsn_dozh', 'tsn_uhead', 'f_dismiss', { person: petro, ground: 'Одноразове грубе порушення дисципліни (ст. 12 Трудового кодексу)', details: 'Неперевірена інформація в ефірі', ban: 'state' });
add('emd_lead', 'emd_chief', 'f_award', { kind: 'thanks', person: petro, basis: 'порятунок потерпілих у ДТП' }, { kind: 'money', person: petro, sum: 15000, basis: 'найкращий показник тижня', more: [{ person: hanna, sum: 10000 }] }, { kind: 'badge', badge: 'За відданість', person: petro, basis: 'рік служби' });
add('dvk_sb', 'dvk_uhead', 'f_leave', { person: petro, from: NOW + D, till: NOW + 4 * D, basis: 'Рапорт співробітника' });

// ───────── рапорти, звіти, доручення ─────────
add('npu_vrpp', 'npu_cadet', 'f_raport',
  { kind: 'promo', to: 'Начальник ВРПП Іван Зразок', rank: 'npu_private', text: '7 затримань\nзалік зі Статуту складено', proofs: link }, { kind: 'leave', to: 'Начальник ВРПП', from: NOW + D, till: NOW + 3 * D, text: 'особисті справи' }, { kind: 'off', to: 'Начальник ВРПП', start: NOW + H, end: NOW + 3 * H, text: 'особисті справи' },
  { kind: 'move', to: 'Начальник ВКР', unit: 'npu_vkr', text: 'Маю досвід слідчої роботи.' }, { kind: 'resign', to: 'Генерал', why: 'own', text: 'Немає часу на службу.', gear: true }, { kind: 'lift', to: 'Начальник ВРПП', repNo: 'НАК-ВРПП-001', text: 'залік складено' }, { kind: 'bonus', to: 'Начальник ВРПП', sum: 5000, text: '12 затримань\n4 чергування' },
  { kind: 'explain', to: 'Начальник УВБ', at: NOW - D, place: 'КПЗ', text: 'Камера розрядилася.' }, { kind: 'event', to: 'Начальник ВРПП', at: NOW, place: 'Капітолій', text: 'Затримано озброєну особу.' }, { kind: 'other', to: 'Начальник ВРПП', subject: 'Про позивний', text: 'Прошу затвердити позивний «Клен».' });
add('npu_vkr', 'npu_sgt', 'f_raport', { kind: 'cover', to: 'Генерал Національної поліції України', legend: 'Марко, автослюсар', kf: 'КФ-ВКР-001', text: 'Встановити канали збуту викрадених авто.' });
add('ngu_zlp', 'ngu_sgt', 'f_report', { from: NOW - 6 * D, till: NOW, rows: [{ what: 'Поставки', n: 4 }, { what: 'Доставлено матеріалів', n: 120000 }, { what: 'Супроводи колон', n: null }], text: 'Поставки для НПУ та ЕМД.\nТренування водіїв.', next: 'Потрібен ремонт двох вантажівок.' });
add('sbu_atc', 'sbu_uhead', 'f_task', { to: 'Старший агент Петро Умовний', task: 'Перевірити склад у порту.\nСкласти схему об’єкта.', deadline: NOW + D, kf: 'КФ-АТЦ-002' });
add('ngu_oaz', 'ngu_lt', 'f_act', { kind: 'give', at: NOW, place: 'Авіаційна зона', giver: 'Лейтенант Іван Зразок', taker: 'Сержант Петро Умовний', rows: [{ name: 'Гелікоптер Maverick', n: '1', note: 'справний' }], text: 'Зауважень немає.' }, { kind: 'stock', at: NOW, place: 'Склад ОАЗ', rows: [{ name: 'Парашут', n: '12' }], members: 'Комісія ЗЛП' });

// ───────── навчання, внутрішня безпека ─────────
add('ngu_ncp', 'ngu_lt', 'f_exam', { name: 'Тен-коди та радіообмін', at: NOW, place: 'Клас НЦП', need: '8 з 10', rows: [{ person: { name: 'Петро Умовний', passport: '777' }, score: '9', ok: 'yes' }, { person: { name: 'Ганна Приклад' }, score: '5', ok: 'again' }], note: 'Перескладання завтра.' });
add('sbu_vkpp', 'sbu_tutor', 'f_interview', { person: petro, for: 'Стажер, ОРВ', papers: ['Паспорт', 'Військовий квиток'], before: 'НГУ, 5 ранг', text: 'Знає Процесуальний кодекс.', verdict: 'yes', why: 'відповідає вимогам' });
add('dvk_academy', 'dvk_uhead', 'f_lesson', { kind: 'drill', topic: 'Повний обшук', at: NOW, place: 'Навчальний клас', people: 'Петро Умовний\nГанна Приклад', text: 'Усі виконали норматив.' });
add('npu_ukz', 'npu_uvice', 'f_lesson', { kind: 'oath', topic: 'Присяга Національної поліції', at: NOW, people: 'Петро Умовний' });
add('emd_ins', 'emd_uhead', 'f_diploma', { person: petro, program: 'Інтернатура ЕМД', result: 'Програму опановано повністю', hours: '5 днів' });
add('npu_uvb', 'npu_captain', 'f_check_open', { kind: 'start', kf: 'УВБ-001', person: petro, post: 'сержант ВРПП', ground: 'Скарга громадянина' }, { kind: 'call', person: petro, ground: 'Скарга', at: NOW + D, place: 'Кабінет УВБ' }, { kind: 'video', person: petro, ground: 'Скарга', period: '05.12.2026, 18:00–19:00', hours: 24 }, { kind: 'retest', person: petro, ground: 'Незнання Статуту', at: NOW + D, place: 'Клас УКЗ' }, { kind: 'suspend', person: petro, ground: 'Тяжке порушення', stop: 48 });
add('tsn_kef', 'tsn_spec', 'f_check', { person: petro, post: 'Молодший спеціаліст', ground: 'Скарга замовника', facts: 'Оголошення вийшло без редагування.', said: 'Поспішав.', evidence: 'Знімок стрічки\nПояснення', norm: 'порушення правил редагування оголошень (П.Р.О.)', verdict: 'yes', offer: 'Оголосити письмову догану' });
add('ngu_vsp', 'ngu_uvice', 'f_check', { kf: 'ВСП-002', person: petro, ground: 'Рапорт', facts: 'Порушення не було.', evidence: 'Відеозапис', verdict: 'no', offer: 'Перевірку закрити' });

// ───────── процесуальні ─────────
const seized = [{ name: 'Пістолет Glock', n: '1', note: '№ 123' }, { name: 'Набої', n: '17' }];
add('npu_vrpp', 'npu_sgt', 'p_detain', { at: NOW - H, place: 'Капітолій', person: petro, status: 'civil', articles: 'ч. 1 ст. 263 КК', ground: 'Під час вчинення правопорушення', facts: 'Під час перевірки документів виявлено зброю.', seized, rights: true, lawyer: 'state', lawyerName: 'Ганна Приклад', call: true, to: 'КПЗ НПУ', decision: 'fast', term: 'позбавлення волі строком 4 роки', team: 'капрал Іван Зразок', proofs: link });
add('dbr_su', 'dbr_agent', 'p_detain', { at: NOW - H, place: 'Управління поліції', person: petro, status: 'state', org: 'НПУ, сержант', prosecutor: 'Прокурор Ганна Приклад', articles: 'ч. 1 ст. 368 КК', ground: 'Під час вчинення правопорушення', facts: 'Отримав неправомірну вигоду.', force: 'кайданки', rights: true, lawyer: 'no', to: 'ІТТ ДБР', decision: 'warrant' });
add('sbu_orv', 'sbu_oper', 'p_search', { kind: 'place', at: NOW, place: 'вул. Портова, 5', object: 'Склад № 3', kf: 'КФ-ОРВ-001', ord: 'ОРД-ОБШУК-004', ground: 'ордер суду', facts: 'Виявлено схованку.', seized, remarks: '' }, { kind: 'check', at: NOW, place: 'Парковка', person: petro, ground: 'схожий на розшукуваного', facts: 'Зброї немає.' }, { kind: 'place', at: NOW, place: 'вул. Портова, 7', object: 'Гараж', urgent: 'chase', ground: 'переслідування', facts: 'Підозрюваного затримано.' });
add('npu_vkr', 'npu_lt', 'p_talk', { role: 'suspect', person: petro, kf: 'КФ-ВКР-001', articles: 'ст. 289 КК', from: NOW - H, till: NOW - H + 20 * 60e3, place: 'Кімната допиту', rights: true, lawyer: 'own', lawyerName: 'Ганна Приклад', rows: [{ q: 'Де ви були о 20:00?', a: 'Удома.' }, { q: 'Хто може підтвердити?', a: 'Сусід.' }], read: true });
add('sbu_vvb', 'sbu_agent', 'p_talk', { role: 'staff', person: petro, from: NOW, till: NOW + 10 * 60e3, place: 'Кабінет ВВБ', rights: true, lawyer: 'no', rows: [{ q: 'Чому камера вимкнена?', a: 'Розрядилася.' }] });
add('npu_kord', 'npu_captain', 'p_hand', { person: petro, at: NOW, place: 'Банк «Fleeca»', org: 'НПУ', taker: 'сержант ВРПП Іван Зразок', basis: 'Силову фазу завершено', state: 'Скарг немає', papers: ['Відеозапис', 'Вилучені предмети'], seized });
add('npu_vkr', 'npu_uhead', 'kf', { title: 'Угруповання «Північ»', source: 'Заява потерпілого', articles: 'ст. 289 КК', people: [{ person: petro, role: 'Організатор' }, { person: { name: 'Невідомий у масці' }, role: '' }], group: 'Близько 10 осіб.', facts: 'Викрадення авто й продаж запчастин.', evidence: 'Відео з камери\nСвідчення', chrono: '01.12.2026 — заява\n03.12.2026 — допит свідка\nБез дати', result: 'Є склад злочину.', next: 'Отримати ордер' });
add('npu_vkr', 'npu_lt', 'p_motion', { kind: 'ОБШУК', kf: 'КФ-ВКР-001', person: petro, articles: 'ст. 289 КК', object: 'Гараж, вул. Портова, 7', facts: 'Там зберігають викрадені авто.', evidence: 'Відео', scope: 'Огляд гаража', term: '24 години' });
add('dbr_su', 'dbr_spec', 'p_motion', { kind: 'ІМУНІТЕТ', kf: 'КФ-СУ-003', person: petro, articles: 'ст. 368 КК', facts: 'Хабар.', evidence: 'Аудіозапис', scope: 'Затримання', term: '3 доби' });
add('npu_vkr', 'npu_uhead', 'p_ruling', { kind: 'open', kf: 'КФ-ВКР-002', facts: 'Надійшла заява.' }, { kind: 'wanted', kf: 'КФ-ВКР-002', person: petro, articles: 'ст. 187 КК', facts: 'Переховується.' }, { kind: 'other', subject: 'Про об’єднання матеріалів', kf: 'КФ-ВКР-002', facts: 'Ті самі особи.', extra: 'Об’єднати КФ-ВКР-001 та КФ-ВКР-002.' }, { kind: 'close', kf: 'КФ-ВКР-002', facts: 'Немає складу злочину.' });
add('sbu_lead', 'sbu_chief', 'p_ruling', { kind: 'cover', kf: 'КФ-ОРВ-001', facts: 'Потрібне впровадження.', agent: 'позивний «Клен»' });
add('sbu_deb', 'sbu_uhead', 'p_ruling', { kind: 'block', kf: 'КФ-ДЕБ-001', person: petro, facts: 'Загроза виведення коштів.', account: 'картка на ім’я Петра Умовного', prosecutor: 'Ганна Приклад' });
add('dbr_su', 'dbr_uhead', 'p_ruling', { kind: 'term', kf: 'КФ-СУ-003', facts: 'Потрібні додаткові допити.', days: 14 });
add('dbr_lead', 'dbr_chief', 'p_sp', { kf: 'КФ-СУ-003', facts: 'Системні хабарі.', org: 'НПУ', people: 'Петро Умовний', at: NOW + H, place: 'Управління поліції', lead: 'Керівник ОТУ Іван Зразок', points: 'ОТУ забезпечити приховану відеофіксацію.' });
add('dbr_lead', 'dbr_deputy', 'p_charge', { court: 'first', kf: 'КФ-СУ-003', people: [{ person: petro, post: 'сержант НПУ', articles: 'ч. 1 ст. 368 КК' }], facts: 'Отримав $10 000.', evidence: 'Відеозапис', ask: 'Визнати винним.\nПризначити 4 роки позбавлення волі.', rep: 'Агент ДБР Іван Зразок' });
add('npu_kord', 'npu_uhead', 'p_plan', { kind: 'raid', title: '«Світанок»', at: NOW + 2 * H, place: 'Маєток на півночі', kf: 'КФ-ВКР-001', basis: 'ОРД-РЕЙД-001', goal: 'Затримати учасників.', groups: [{ name: 'Штурмова', who: '6 бійців', task: 'вхід через головні ворота' }, { name: 'Прикриття', who: '', task: 'дах сусідньої будівлі' }], steps: 'Оточити територію.\nУвійти за сигналом.', radio: 'хвиля 3', risk: 'Відійти до машин.', after: 'НПУ, ВКР' });
add('ngu_sso', 'ngu_sgt', 'p_result', { to: 'Командир ССО', title: '«Світанок»', plan: 'СП-ССО-001', at: NOW, place: 'Порт', team: '8 бійців', facts: 'Заручників звільнено.', people: [{ person: petro, to: 'НПУ' }], seized, loss: 'Немає' });
add('npu_vrpp', 'npu_corporal', 'p_wanted', { person: petro, articles: 'ст. 187 КК', ground: 'Розбійний напад на магазин.', look: 'Чорна куртка, маска.', car: 'Sultan, чорний', seen: 'Північне шосе', danger: 'armed', contact: 'Черговий ВРПП' });
add('npu_vrpp', 'npu_private', 'p_admin', { at: NOW, place: 'Центр міста', person: petro, articles: 'ст. 122 КУпАП', car: 'Sultan AA1234', facts: 'Перевищив швидкість на 40 км/год.', said: 'Поспішав.', fine: 5000 });

// ───────── ДВК ─────────
add('dvk_sb', 'dvk_sgt', 'd_intake', { person: petro, at: NOW, org: 'НПУ, сержант Іван Зразок', basis: 'ВИР-004 від 05.12.2026', articles: 'ст. 187 КК', term: '4 роки (40 хв)', till: NOW + 40 * 60e3, cell: 'Блок Б, камера 12', search: true, base: true, seized: [{ name: 'Мобільний телефон', n: '1' }], state: 'Скарг немає', note: 'Схильний до втечі' });
add('dvk_vrp', 'dvk_jrlt', 'd_shake', { kind: 'plan', at: NOW, place: 'Блок Б, камера 12', person: petro, team: 'сержант Іван Зразок', facts: 'Під матрацом знайдено відмичку.', seized: [{ name: 'Відмичка', n: '1' }], offer: 'Помістити до ДІЗО' });
add('dvk_sb', 'dvk_uhead', 'd_cell', { person: petro, ground: 'Зберігання контрабанди', facts: 'Вилучено відмичку.', at: NOW, min: 10, left: 25 });
add('dvk_sb', 'dvk_srsgt', 'd_traits', { person: petro, articles: 'ст. 187 КК', term: '4 роки', served: '2 роки', mood: 'Дотримується режиму', work: 'промзона, 3 зміни', bad: 'Немає', text: 'Конфліктів не має.', verdict: 'good' });
add('dvk_sb', 'dvk_uhead', 'd_parole', { person: petro, articles: 'ст. 187 КК', term: '4 роки', served: '3 роки', text: 'Позитивна характеристика.', prosecutor: 'Прокурор Ганна Приклад' });
add('dvk_lead', 'dvk_chief', 'd_parole', { person: petro, articles: 'ст. 187 КК', term: '4 роки', served: '3 роки', text: 'Позитивна характеристика.', alone: true, called: NOW - H });
add('dvk_sb', 'dvk_sgt', 'd_visit', { person: petro, kind: 'lawyer', guest: hanna, paper: 'Адвокатське свідоцтво № 12', at: NOW + H, min: 15, search: true });
add('dvk_sb', 'dvk_sgt', 'd_out', { person: petro, articles: 'ст. 187 КК', term: '4 роки', basis: 'Умовно-дострокове звільнення', doc: 'ПОСТ-021', at: NOW, things: true });
add('dvk_opk', 'dvk_lt', 'd_convoy', { people: [{ person: petro }], from: 'КПЗ НПУ', goal: 'ДВК', at: NOW, basis: 'ВИР-004', lead: 'Лейтенант Іван Зразок', team: '3 конвоїри', car: 'Автозак', note: 'Доповідь кожні 5 хвилин.', result: 'Доставлено без порушень' });

// ───────── ЕМД ─────────
add('emd_al', 'emd_srmed', 'm_card', { person: petro, goal: 'Державна служба', body: 'Без відхилень', eyes: 'Без відхилень', mind: 'Без відхилень', drug: 'clean', allergy: 'Не виявлено', verdict: 'fit', till: NOW + 30 * D, paid: true });
add('emd_al', 'emd_srmed', 'm_sick', { person: petro, work: 'НПУ', cause: 'травма ноги', from: NOW, till: NOW + 2 * D, advice: 'Спокій.' });
add('emd_shmd', 'emd_para', 'm_exam', { person: petro, kind: 'held', by: 'НПУ, ВРПП', at: NOW, facts: 'Синці на руках.', result: 'Стан задовільний.' });
add('emd_shmd', 'emd_para', 'm_rx', { person: petro, cause: 'застуда', rows: [{ name: 'Сироп', n: '1 флакон', how: 'за призначенням лікаря' }], till: NOW + 5 * D });
add('emd_shmd', 'emd_trainee', 'm_call', { at: NOW, place: 'Північне шосе', person: { name: 'Невідомий' }, state: 'Критичний стан', cause: 'ДТП', team: 'фельдшер Іван Зразок', facts: 'Зупинено кровотечу\nЗафіксовано шию', result: 'ward' });
add('emd_al', 'emd_spec', 'm_op', { person: petro, at: NOW, cause: 'вогнепальне поранення', name: 'Видалення кулі', team: 'Ганна Приклад', facts: 'Анестезія\nВидалення кулі\nНакладання швів', result: 'Операція успішна, стан стабільний', next: 'Спостереження добу.' });
add('emd_psid', 'emd_spec', 'm_san', { org: 'Кав’ярня «Ранкова»', place: 'Центр міста, 5', at: NOW, owner: 'Ганна Приклад', basis: 'Планова перевірка', rows: [{ what: 'Чистота приміщень', ok: 'ok' }, { what: 'Медичні карти персоналу', ok: 'bad', note: 'у двох немає' }], demand: 'Оформити медичні карти', fix: NOW + 3 * D });
add('emd_lead', 'emd_chief', 'm_para', { person: petro, card: 'МК-АЛ-001, до 05.01.2027', exam: 'Іспит складено', approved: 'Міністр охорони здоров’я Ганна Приклад', till: NOW + 30 * D });

// ───────── ТСН ─────────
add('tsn_dozh', 'tsn_spec', 't_air', { title: 'Погода у штаті', at: NOW + H, kind: 'Новини', host: '', place: 'Студія ТСН', guests: 'Ганна Приклад', rows: [{ t: '00:00', what: 'Привітання' }, { t: '', what: 'Прогноз' }], ask: 'Чи буде дощ?', source: 'Метеослужба, перевірено.' });
add('tsn_dozh', 'tsn_spec', 't_ad', { title: 'Кав’ярня «Ранкова»', regNo: 'ЮР-001', person: hanna, kind: 'Стрічка оголошень', from: NOW, till: NOW + 6 * D, n: 10, text: 'Свіжа кава щоранку.', sum: 20000, ok: true });
add('tsn_dozh', 'tsn_srspec', 't_ask', { org: 'НПУ', title: 'Затримання в порту', ask: 'Скільки осіб затримано?\nЯке покарання їм загрожує?', hours: 24 });
add('tsn_dozh', 'tsn_utrainee', 't_news', { title: 'У порту затримали озброєну групу', lead: 'Поліція затримала трьох осіб.', text: 'Подія сталася ввечері.\nПостраждалих немає.', quote: 'Операція пройшла за планом.', source: 'Пресслужба НПУ', ok: true });
add('tsn_dozh', 'tsn_uhead', 't_fix', { title: 'Затримання в порту', at: NOW - D, where: 'Ефір ТСН', by: 'Петро Умовний', wrong: 'Затримано десять осіб.', right: 'Затримано трьох осіб.', sorry: true });
add('tsn_dozh', 'tsn_uhead', 't_accr', { org: 'Суд першої інстанції', title: 'Відкрите засідання', at: NOW + D, place: 'Капітолій', people: [{ person: petro, role: 'Оператор' }], gear: 'Камера' });
add('tsn_lead', 'tsn_chief', 't_press', { person: petro, post: 'Спеціаліст', dept: 'ДОЖ', till: NOW + 30 * D });
add('tsn_kef', 'tsn_uvice', 't_review', { title: 'Реклама кав’ярні', author: 'Петро Умовний', at: NOW - D, kind: 'Реклама', facts: 'Текст відповідає договору.', verdict: 'ok', offer: 'Без наслідків' });

// ───────── НГУ ─────────
add('ngu_ncp', 'ngu_uhead', 'g_ticket', { person: petro, rank: 'ngu_sgt', dept: 'ВСП', kind: 'Дійсна служба', kmb: true, oath: true, till: NOW + 90 * D });
add('ngu_lead', 'ngu_coord', 'g_guard', { from: NOW, till: NOW + 4 * H, chief: 'Капітан Іван Зразок', rows: [{ post: 'КПП-1', who: 'Петро Умовний', time: '14:00–15:00' }, { post: 'КПП-2', who: 'Ганна Приклад' }], note: 'Перевіряти всіх пасажирів.' });
add('ngu_zlp', 'ngu_sgt', 'g_cargo', { org: 'НПУ', kind: 'Зброя', n: 50000, at: NOW, lead: 'Капітан Іван Зразок', team: '2 вантажівки, супровід ССО', result: 'part', got: 40000, taker: 'НПУ, лейтенант Ганна Приклад', note: 'Напад на колону.' });
add('ngu_oaz', 'ngu_lt', 'g_flight', { title: 'Супровід колони', pilot: 'Лейтенант Іван Зразок', license: 'S-12', craft: 'Buzzard', team: 'стрілець Петро Умовний', at: NOW, route: 'Форт-Занкудо — Палето — Форт-Занкудо', height: '300 м, хвиля 2', note: 'Доповідати щодесять хвилин.', result: 'Завдання виконано' });

// ───────── чистий бланк ─────────
add('npu_uvb', 'npu_major', 'f_free', { kind: 'СЛ', title: 'Про графік прийому', text: '# Графік\n| Понеділок | 19:00\n- Перший пункт\nЗвичайний абзац.', proofs: link });
add('ngu_lead', 'ngu_chief', 'f_free', { kind: 'НАК', head2: 'по гарнізону', title: 'Про тишу', text: 'Після 23:00 тиша.' });

module.exports = { NOW, samples: S };
