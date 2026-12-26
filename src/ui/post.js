/* Картинка для Discord: картка документа поруч з аркушем або справа з етапами й документами. 1200×750, у файлі вдвічі більша:
   у стрічці Discord головне читається одразу, а розгорнута показує весь бланк. Кожні два наступні аркуші — ще одна картинка */
(() => {
  const { esc } = Paper;
  const DOCS = 7;
  // Те, що в справі й так видно праворуч
  const SHOWN = ['Стан', 'Документів'];
  const mark = (brand) => `<i class="fmark f-${esc(brand)}"></i>`;
  const when = (r) => (r.day ? Paper.dt(r.at).split(' ')[0] : Paper.dt(r.at));
  const value = (r) => (r.at ? esc(when(r)) : esc(r.value).replace(/\n/g, '<br>'));

  const left = (c) => `<div class="pl"><header>${mark(c.brand)}<div><b>${esc(c.author)}</b><small>${esc(Paper.dt(c.at))}</small></div></header>
      <div class="pk">${esc(c.kind)} <span>№ ${esc(c.no)}</span></div>${c.title ? `<h1>${esc(c.title)}</h1>` : ''}${c.gone ? `<p class="why">${esc(c.gone)}</p>` : ''}
      <div class="pg">${c.rows.map((r) => `<div${r.short ? '' : ' class="long"'}><small>${esc(r.name)}</small><span>${value(r)}</span></div>`).join('')}</div>
      <footer><span>${esc(c.sign)}</span><span>${esc([c.code && `код ${c.code}`, 'Феміда NG'].filter(Boolean).join(' · '))}</span></footer></div>`;
  const right = ({ stages = [], stage = '', docs = [] }) => {
    const now = stages.findIndex(([k]) => k === stage);
    return `<div class="pcase${docs.length < 5 ? ' roomy' : ''}"><ol>${stages.map(([, name], i) => `<li class="${i < now ? 'was' : i === now ? 'now' : ''}">${esc(name)}</li>`).join('')}</ol>
      <h2>${docs.length ? `Документи справи: ${docs.length}` : 'Документів ще немає'}</h2>${docs.slice(-DOCS).map((d) => `<div class="pd${d.gone ? ' gone' : ''}"><b>${esc(d.no)}</b><span>${esc(d.title)}</span><time>${esc(Paper.dt(d.at).slice(0, 5))}</time></div>`).join('')}${docs.length > DOCS ? `<p>…і ще ${docs.length - DOCS} раніше</p>` : ''}</div>`;
  };
  /** Ліва половина завжди вміщується: спершу трохи менший шрифт, потім менше рядків. */
  const fit = (post) => {
    const [pl, g] = [post.querySelector('.pl'), post.querySelector('.pg')];
    const over = () => g.scrollHeight > g.clientHeight + 1 || pl.scrollHeight > pl.clientHeight + 1;
    for (let k = 0.96; over() && k > 0.7; k -= 0.04) pl.style.setProperty('--k', k.toFixed(2));
    while (over() && g.children.length > 1) g.lastElementChild.remove();
  };

  /** card — картка (engine/card.js); sheet — документ для бланка або stages, stage, docs — справа. Повертає, скільки вийшло картинок. */
  Paper.post = (root, { card, sheet = null, ...folder }) => {
    const post = (cls, html) => { root.insertAdjacentHTML('beforeend', `<section class="post${cls}" style="--c:${esc(card.color)}">${mark(card.brand)}${html}</section>`); return root.lastElementChild; };
    root.replaceChildren();
    const first = post(card.gone ? ' annulled' : '', `${left(sheet ? card : { ...card, rows: card.rows.filter((r) => !SHOWN.includes(r.name)) })}<div class="pr">${sheet ? '' : right(folder)}</div>`);
    if (sheet) {
      const hold = Object.assign(document.createElement('div'), { className: 'phold' });
      root.append(hold);
      Paper.show(hold, sheet);
      const sheets = [...hold.querySelectorAll('article.sheet')];
      const frame = (x) => { const f = Object.assign(document.createElement('div'), { className: 'pages pframe' }); f.append(x); return f; };
      first.querySelector('.pr').append(frame(sheets[0]));
      if (sheets.length > 1) first.querySelector('.pr').insertAdjacentHTML('beforeend', `<em>Аркуш 1 з ${sheets.length}</em>`);
      for (let i = 1; i < sheets.length; i += 2) post(sheets[i + 1] ? ' duo' : ' duo solo', '').append(...sheets.slice(i, i + 2).map(frame));
      hold.remove();
    }
    fit(first);
    return root.querySelectorAll('.post').length;
  };
})();
