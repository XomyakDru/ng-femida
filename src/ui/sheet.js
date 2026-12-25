/* Викликає render.rs (через події нижче): draw(doc) — скільки вийшло аркушів, rect(i) — де на сторінці починається аркуш.
   doc.post — картинка для Discord (post.js) замість бланка */
(() => {
  const root = document.getElementById('r');
  const frame = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 400); });
  const units = () => document.querySelectorAll(document.querySelector('.post') ? '.post' : 'article.sheet');
  window.draw = async (doc) => {
    document.documentElement.classList.toggle('wide', Boolean(doc.post));
    // Перша верстка підтягує шрифти й зображення, друга вже міряє з ними
    if (doc.post) Paper.post(root, doc.post); else root.innerHTML = Paper.paper(doc);
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
    if (doc.post) Paper.post(root, doc.post); else Paper.show(root, doc);
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
    await frame();
    return units().length;
  };
  window.rect = (i) => {
    const r = units()[i].getBoundingClientRect();
    return { y: r.top + window.scrollY };
  };
})();

/* Tauri: вікно аркуша отримує документ від Rust (render.rs) і повертає, де починається кожен аркуш */
(() => {
  const { invoke } = window.__TAURI__.core;
  // Подія лише для цього вікна: кілька аркушів можуть малюватися одночасно
  window.__TAURI__.webviewWindow.getCurrentWebviewWindow().listen('draw', async (e) => {
    let ys = [];
    try {
      const n = await window.draw(e.payload);
      ys = Array.from({ length: n }, (_, i) => window.rect(i).y);
    } finally {
      invoke('sheet_drawn', { ys });
    }
  }).then(() => invoke('sheet_ready'));
})();
