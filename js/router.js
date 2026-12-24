/* router.js · hash 路由（无服务器 rewrite 依赖） */
let map = {}, fallback = 'dashboard', notify = () => {};

export function define(routes, fb, onChange) { map = routes; fallback = fb; notify = onChange || (() => {}); }
export function parse() {
  const hash = location.hash.replace(/^#\/?/, '') || fallback;
  const [path, qs] = hash.split('?');
  const params = Object.fromEntries(new URLSearchParams(qs || ''));
  return { view: map[path] ? path : fallback, params, raw: path, known: !!map[path] };
}
export function render() {
  const r = parse();
  notify(r);
  return r;
}
export function go(view, params) {
  const q = params && Object.keys(params).length ? '?' + new URLSearchParams(params) : '';
  const target = '#/' + view + q;
  if (location.hash === target) render(); else location.hash = target;
}
window.addEventListener('hashchange', render);
