/* Кадри: історія людей за кадровими документами, аудит і вивантаження таблиць в Excel */
(() => {
  const { esc, $, $$ } = UI;
  const Pages = UI.pages;
  const dt = Paper.dt;
  const ABOUT = 'Хто прийнятий, призначений, має догани, відсторонений чи звільнений — за документами вашого журналу.';

  /** Таблиця в папку з документами; кнопка «Показати» відкриває її в провіднику. */
  UI.exportCsv = (what, btn) => UI.busy(btn, async () => {
    const r = await UI.call('exportCsv', { what });
    if (r) UI.toast(`Вивантажено рядків: ${r.count}. Файл збережено, його можна відкрити в Excel.`, { file: r.file });
  });
  UI.csvButton = () => `<button class="btn" data-csv>${UI.icon('save')}Вивантажити в Excel</button>`;
  UI.wireCsv = (root, what) => { const b = $('[data-csv]', root); if (b) b.onclick = () => UI.exportCsv(what, b); };

  const chips = (r) => [
    r.state === 'dismissed' ? '<span class="chip bad">звільнено</span>' : r.state === 'serving' ? '<span class="chip ok">на службі</span>' : '',
    r.reprimands.length ? `<span class="chip warn">догани: ${r.reprimands.length}</span>` : '',
    r.suspendedUntil ? `<span class="chip warn">відсторонено до ${esc(dt(r.suspendedUntil))}</span>` : '',
    r.blacklisted ? `<span class="chip bad">чорний список${r.blacklisted.until ? ` до ${esc(dt(r.blacklisted.until))}` : ''}</span>` : '',
  ].join('');
  const passport = (p) => (p ? `# ${esc(p)}` : '<span class="muted">без паспорта</span>');
  const issues = (list, withName) => (list.length
    ? `<div class="list">${list.map((a) => `<div class="entry"><span class="t"><b>${esc(withName ? a.name : a.regNo || 'Загалом')}</b><small>${esc(a.text)}</small></span>${a.docId ? `<button class="btn sm ghost" data-doc="${esc(a.docId)}">${esc(a.regNo)}</button>` : ''}</div>`).join('')}</div>`
    : '<p class="small muted">Розбіжностей не знайдено.</p>');
  const toDocs = (root) => { for (const b of $$('[data-doc]', root)) b.onclick = () => UI.go('doc', { id: b.dataset.doc }); };

  Pages.staff = async (root, { key } = {}) => {
    if (key) { await person(root, key); return; }
    const r = await UI.call('registry');
    if (!r) return;
    if (!r.people.length) {
      root.innerHTML = head() + UI.empty('Кадрових документів ще немає', 'Тут з’явиться кожна людина, щодо якої ви підписали прийняття, призначення, догану, відсторонення, звільнення, чорний список чи нагороду.');
      return;
    }
    root.innerHTML = `${head(UI.csvButton())}<div class="tools"><input type="search" placeholder="Ім’я, паспорт або посада" aria-label="Пошук"></div><div class="list" data-people></div>
      <div class="group"><h2>Аудит</h2></div><p class="small muted" style="margin:-4px 0 12px">Місця, де записи журналу не сходяться. Це підказка для перевірки, а не висновок.</p><div data-audit>${issues(r.audit, true)}</div>`;
    UI.wireCsv(root, 'registry');
    const [q, box] = [$('input', root), $('[data-people]', root)];
    const draw = () => {
      box.innerHTML = r.people.filter((p) => UI.hasText(q.value, p.name, p.passport, p.position)).map((p) => `<button class="entry" data-key="${esc(p.key)}"><span class="no">${passport(p.passport)}</span><span class="t"><b>${esc(p.name)}</b><small>${esc([p.position || 'посада невідома', `подій: ${p.events}`, p.issues ? `зауважень: ${p.issues}` : ''].filter(Boolean).join(' · '))}</small></span>${chips(p)}</button>`).join('')
        || UI.empty('Нічого не знайдено', 'Змініть пошук.');
      for (const b of $$('[data-key]', box)) b.onclick = () => UI.go('staff', { key: b.dataset.key });
    };
    q.oninput = draw;
    draw();
    toDocs($('[data-audit]', root));
  };
  const head = (right = '') => UI.head('Кадри', ABOUT, right);

  async function person(root, key) {
    const p = await UI.call('registryPerson', { key });
    if (!p) { UI.go('staff'); return; }
    const info = [p.position ? `Посада: ${p.position}` : p.lastPosition ? `Остання посада: ${p.lastPosition}` : '', p.passport ? `паспорт № ${p.passport}` : 'паспорт не вказано'].filter(Boolean).join(' · ');
    root.innerHTML = `${UI.head(p.name, info, `<button class="btn ghost" data-back>${UI.icon('back')}До списку</button>`)}
      <div class="row" style="gap:8px;margin-bottom:6px;flex-wrap:wrap">${chips(p)}${p.reprimands.map((x) => `<button class="btn sm ghost" data-doc="${esc(x.docId)}">${esc(x.name)} ${esc(x.regNo)}</button>`).join('')}</div>
      <div class="group"><h2>Історія</h2></div><div class="list">${p.history.map((h) => `<button class="entry" data-doc="${esc(h.docId)}"><span class="no">${esc(h.regNo)}</span><span class="t"><b>${esc(h.label)}</b><small>${esc([dt(h.date), h.text].filter(Boolean).join(' · '))}</small></span>${h.annulled ? '<span class="chip bad">анульовано, не враховано</span>' : ''}</button>`).join('')}</div>
      <div class="group"><h2>Аудит</h2></div>${issues(p.audit, false)}`;
    $('[data-back]', root).onclick = () => UI.go('staff');
    toDocs(root);
  }
})();
