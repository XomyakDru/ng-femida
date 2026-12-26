/* Головна сторінка: вибір фракції, потім відділу. У кожного відділу свій профіль, канали, справи й нумерація */
(() => {
  const { esc, $, $$ } = UI;
  UI.facOf = (side) => UI.state.meta.sides[side]?.faction ?? 'dvv';
  UI.arms = (side) => (side === 'ogp' ? 'img/ogp-arms.png' : 'img/arms.png');
  /** Емблема фракції кольором тексту (paper.css: .fmark). */
  UI.emblem = (fac) => `<i class="fmark f-${esc(fac)}" aria-hidden="true"></i>`;
  /** Знак органу чи підрозділу: у ДВВ — герб, у фракцій — емблема. */
  UI.sign = (side) => (UI.facOf(side) === 'dvv' ? `<img src="${UI.arms(side)}" alt="">` : UI.emblem(UI.facOf(side)));
  /** Кольори сторінки: орган ДВВ або фракція. */
  UI.tint = (side = '', fac = side ? UI.facOf(side) : '') => { document.body.dataset.side = side; document.body.dataset.fac = fac; };

  const sidesOf = (fac) => Object.entries(UI.state.meta.sides).filter(([, s]) => s.faction === fac);
  const named = (side) => UI.state.settings.profiles[side]?.name;
  const who = (side) => { const p = UI.state.settings.profiles[side]; return `${p.name}, ${UI.posTitle(p, side)}`; };
  const parts = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'підрозділ' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'підрозділи' : 'підрозділів'}`;
  const by = '<div class="by">By Richi</div>';

  const enter = async (root, side) => {
    if (!named(side)) { UI.profile(root, side); return; }
    if ((await UI.call('setSide', { side })) !== undefined) UI.go('create');
  };

  /** Перший запуск або зміна фракції. fac — одразу показати її відділи. */
  UI.welcome = (root, fac = '') => {
    const { meta, ready } = UI.state;
    if (fac) { unitsPage(root, fac); return; }
    UI.tint();
    const mine = Object.keys(meta.sides).filter(named);
    root.innerHTML = `<div class="hello"><div class="home"><h1>${ready ? 'Оберіть фракцію' : 'Феміда NG'}</h1><p>${ready ? 'Далі — відділ. У кожного свій профіль, журнал і нумерація.' : 'Документи всіх державних фракцій штату NG в одному застосунку. Без входу й паролів: усе зберігається на цьому комп’ютері.'}</p>
      ${mine.length ? `<div class="recent" aria-label="Мої відділи">${mine.map((k) => `<button class="mychip" data-fac="${esc(UI.facOf(k))}" data-side="${esc(k)}" data-go-side="${esc(k)}">${UI.emblem(UI.facOf(k))}<span><b>${esc(UI.state.settings.profiles[k].name)}</b><small>${esc(UI.unitTitle(k))} · ${esc(UI.posTitle(UI.state.settings.profiles[k], k))}</small></span></button>`).join('')}</div>` : ''}
      <div class="facs">${Object.entries(meta.factions).map(([k, f]) => `<button class="card pickfac" data-fac="${esc(k)}" data-f="${esc(k)}">${UI.emblem(k)}<b>${esc(f.name)}</b><span>${esc(f.full)}</span><small>${esc(f.about)}</small><em>${parts(sidesOf(k).length)}</em></button>`).join('')}</div>
      ${ready ? `<button class="btn ghost" data-back style="margin-top:22px">${UI.icon('back')}Назад</button>` : ''}${by}</div></div>`;
    for (const b of $$('[data-go-side]', root)) b.onclick = () => enter(root, b.dataset.goSide);
    for (const b of $$('[data-f]', root)) b.onclick = () => UI.welcome(root, b.dataset.f);
    if (ready) $('[data-back]', root).onclick = () => UI.go('create');
  };

  /** Відділи однієї фракції. */
  function unitsPage(root, fac) {
    const f = UI.state.meta.factions[fac];
    UI.tint('', fac);
    const dvv = fac === 'dvv';
    root.innerHTML = `<div class="hello"><div class="home"><header class="fachead">${UI.emblem(fac)}<div><h1>${esc(f.full)}</h1><p>${dvv ? 'Від якого органу працюєте?' : 'Оберіть відділ: у ньому вже є свої документи, справи й канали.'}</p></div></header>
      <div class="${dvv ? 'sides' : 'units'}">${sidesOf(fac).map(([k, s]) => (dvv
    ? `<button class="card pickside" data-s="${k}"><img src="${UI.arms(k)}" alt=""><b>${esc(s.name)}</b><small>${esc(named(k) ? who(k) : s.about)}</small></button>`
    : `<button class="card pickside unit${s.lead ? ' lead' : ''}" data-s="${k}"><b>${esc(s.name)}</b><span>${esc(s.full)}</span><small>${esc(s.about)}</small>${named(k) ? `<em>${esc(who(k))}</em>` : ''}</button>`)).join('')}</div>
      <button class="btn ghost" data-back style="margin-top:22px">${UI.icon('back')}Усі фракції</button>${by}</div></div>`;
    for (const b of $$('[data-s]', root)) b.onclick = () => enter(root, b.dataset.s);
    $('[data-back]', root).onclick = () => UI.welcome(root);
  }

  // ───────── профіль ─────────
  const profileFields = (side, p = UI.state.settings.profiles[side]) => {
    const { sides, ministries } = UI.state.meta;
    return `<label class="f"><span class="l">Ім’я та прізвище <span class="req">*</span></span><input name="name" maxlength="60" value="${esc(p.name)}"></label>
      <label class="f"><span class="l">Номер паспорта</span><input name="passport" maxlength="10" inputmode="numeric" value="${esc(p.passport)}"></label>
      <label class="f"><span class="l">Посада</span><select name="position">${UI.opts(sides[side].positions.map((k) => [k, UI.posTitle({ position: k }, side)]), p.position)}</select></label>
      <label class="f" data-m><span class="l">Міністерство <span class="req">*</span></span><select name="ministry">${UI.opts(ministries.map((m) => [m.k, m.name]), p.ministry, '— оберіть —')}</select></label>`;
  };
  // Міністерство питаємо лише в заступника міністра
  const wireProfile = (form) => {
    const pos = $('[name=position]', form);
    const sync = () => $('[data-m]', form).classList.toggle('hidden', pos.value !== 'dep_min');
    pos.onchange = sync;
    sync();
  };
  Object.assign(UI, { profileFields, wireProfile });

  UI.profile = (root, side) => {
    const { profiles } = UI.state.settings;
    const fac = UI.facOf(side);
    UI.tint(side);
    // Новий відділ тієї ж фракції — ім’я й паспорт уже відомі
    const known = sidesOf(fac).map(([k]) => profiles[k]).find((p) => p.name);
    const own = profiles[side];
    // Посада за замовчуванням — не керівник: більшість працює на звичайних посадах
    const { positions } = UI.state.meta.sides[side];
    const usual = positions.find((k) => UI.state.meta.positions.find((x) => x.k === k)?.kind === 'staff') ?? own.position;
    root.innerHTML = `<div class="hello"><form class="card start"><div class="row" style="margin-bottom:20px">${UI.sign(side)}<div class="grow"><h2>${esc(UI.state.meta.sides[side].full)}</h2>${fac === 'dvv' ? '' : `<small class="muted">${esc(UI.state.meta.factions[fac].full)}</small>`}</div></div>
      ${profileFields(side, own.name ? own : { ...own, name: known?.name ?? '', passport: known?.passport ?? '', position: usual })}<p class="small muted" style="margin:-4px 0 18px">Так вас буде підписано в документах. Підпис і печатку можна додати потім.</p>
      <div class="row"><button type="button" class="btn ghost" data-back>${UI.icon('back')}Назад</button><span class="grow"></span><button class="btn pri">Почати роботу</button></div></form></div>`;
    $('[data-back]', root).onclick = () => UI.welcome(root, fac);
    wireProfile($('form', root));
    $('form', root).onsubmit = (e) => {
      e.preventDefault();
      UI.busy($('.pri', root), async () => {
        if ((await UI.call('saveProfile', { side, ...UI.read(root) })) === undefined) return;
        await UI.refresh();
        UI.go('create');
      });
    };
    $('[name=name]', root).focus();
  };
})();
