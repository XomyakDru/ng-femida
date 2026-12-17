// Шляхи Windows (\\), як path.win32 у Node — лише потрібне ядру.
const norm = (p) => String(p).replace(/\//g, '\\');
export const sep = '\\';
export function join(...parts) {
  const s = parts.filter((p) => p !== '' && p != null).map(norm).join('\\');
  return normalize(s);
}
export function normalize(p) {
  const s = norm(p);
  const lead = s.match(/^(\\\\[^\\]+\\[^\\]+|[A-Za-z]:)?(\\)?/)[0];
  const out = [];
  for (const part of s.slice(lead.length).split('\\')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (out.length && out.at(-1) !== '..') out.pop(); else if (!lead) out.push('..'); } else out.push(part);
  }
  return lead + out.join('\\') || '.';
}
export function dirname(p) {
  const s = normalize(p);
  const i = s.lastIndexOf('\\');
  if (i < 0) return '.';
  const d = s.slice(0, i);
  return /^[A-Za-z]:$/.test(d) ? `${d}\\` : d || '\\';
}
export function basename(p, ext = '') {
  const b = normalize(p).split('\\').pop();
  return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b;
}
export function extname(p) {
  const b = basename(p);
  const i = b.lastIndexOf('.');
  return i > 0 ? b.slice(i) : '';
}
export const win32 = { sep, join, normalize, dirname, basename, extname };
export default win32;
