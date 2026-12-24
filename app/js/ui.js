/* ui.js · 组件库（ux-spec U-5 实现层；组件纯输入输出，不读 store） */
import { fmtMoney, fmtInt, TODAY } from './calc.js';

export { fmtMoney, fmtInt, TODAY };
export const pct = n => Math.round(n * 100) + '%';

/* ---------- DOM ---------- */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(3)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}
export const txt = s => String(s ?? '—');
export const frag = (...kids) => { const f = document.createDocumentFragment(); kids.flat(4).forEach(k => k != null && f.append(k instanceof Node ? k : document.createTextNode(String(k)))); return f; };
export const clear = host => { host.textContent = ''; return host; };
export function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

/* ---------- 基础件 ---------- */
export const chip = (map, key, extra) => {
  const m = map[key] || { label: key, chip: 'gray' };
  return h('span', { class: 'chip ' + m.chip + (extra ? ' ' + extra : '') }, m.label);
};
export const dot = (cls) => h('span', { class: 'track-mini' }, [0, 1, 2, 3, 4, 5, 6, 7].map(i => h('i', { class: 'd on', style: { background: i <= cls ? 'var(--brand-2)' : 'var(--line-strong)' } })));
export const miniTrack = stage => h('span', { class: 'track-mini', title: '轨道进度 ' + (stage + 1) + '/8' }, (stage >= 0 ? Array.from({ length: 8 }, (_, i) => h('i', { class: 'd' + (i <= stage ? ' on' : '') })) : h('i', { class: 'd', style: { background: 'var(--bad)' } })));

export const kpi = (label, val, foot, tone) => h('div', { class: 'kpi' + (tone ? ' ' + tone : '') },
  h('span', { class: 'lb' }, label), h('b', { class: 'num' }, val), foot ? h('div', { class: 'fn' }, foot) : null);

export function progress(p, cls) {
  return h('div', { class: 'progress' }, h('i', { class: cls || (p >= 0.9 ? 'mega' : p >= 0.75 ? 'hot' : ''), style: { width: Math.min(100, Math.round(p * 100)) + '%' } }));
}
export const note = (kind, ...body) => h('div', { class: 'note-line' + (kind ? ' ' + kind : '') }, ...body);

/* ---------- 签名单元素：租约轨道 ---------- */
export function trackStepper(stage, isBad, stageNames) {
  const names = stageNames || ['受理', '评估', '审核', '签约', '配送', '在租', '回收', '结清'];
  return h('div', { class: 'track' }, names.map((n, i) => {
    const cls = isBad && i > 0 ? 'todo' : stage < 0 ? 'todo' : i < stage ? 'done' : i === stage ? 'cur' + (n === '在租' ? ' pulse' : '') : 'todo';
    return h('div', { class: 'st ' + cls }, h('span', { class: 'nd' }), h('i', {}, n));
  }));
}

/* ---------- 数据表 ---------- */
export function dataTable(cfg) {
  const { cols, rows, empty = '暂无数据', page = true, pageSize = 24, onRow, rowKey = r => r.id } = cfg;
  let sortKey = null, sortDir = 1, cur = 0;
  const host = h('div');
  function renderRows(list) {
    clear(host);
    if (!list.length) { host.append(h('div', { class: 'tbl-wrap' }, h('div', { class: 'empty' }, h('div', { class: 'geo' }), empty))); return; }
    const size = pageSize;
    const pages = Math.max(1, Math.ceil(list.length / size));
    if (cur >= pages) cur = pages - 1;
    const view = page ? list.slice(cur * size, cur * size + size) : list;
    const tb = h('tbody', {}, view.map(r => h('tr',
      { class: onRow ? 'clickable' : '', onclick: onRow ? (e) => { if (!e.target.closest('.acts')) onRow(r); } : null },
      cols.map(c => h('td', { class: (c.align === 'right' ? 'r' : '') + (c.align === 'center' ? ' c' : '') + (c.cls ? ' ' + c.cls : '') },
        c.render ? c.render(r) : txt(r[c.key]))))));
    const thead = h('thead', {}, h('tr', {}, cols.map(c => h('th',
      { class: (c.align === 'right' ? 'r' : '') + (c.sortable ? ' sortable' : ''), onclick: c.sortable ? () => { if (sortKey === c.key) sortDir = -sortDir; else { sortKey = c.key; sortDir = 1; } doSort(); renderRows(list); } : null },
      c.label, c.sortable && sortKey === c.key ? (sortDir > 0 ? ' ▲' : ' ▼') : ''))));
    const tbl = h('table', { class: 'tbl' }, thead, tb);
    host.append(h('div', { class: 'tbl-wrap' }, tbl));
    if (page && list.length > size) {
      const pg = h('div', { class: 'pager' }, h('span', {}, `共 ${list.length} 条 · 第 ${cur + 1}/${pages} 页`));
      pg.append(h('button', { disabled: cur === 0, onclick: () => { cur--; renderRows(list); } }, '‹ 上一页'));
      const from = Math.max(0, cur - 2), nums = [];
      for (let p = from; p < Math.min(pages, from + 5); p++) nums.push(p);
      nums.forEach(p => pg.append(h('button', { class: p === cur ? 'on' : '', onclick: () => { cur = p; renderRows(list); } }, String(p + 1))));
      pg.append(h('button', { disabled: cur >= pages - 1, onclick: () => { cur++; renderRows(list); } }, '下一页 ›'));
      host.append(pg);
    }
    function doSort() {
      const col = cols.find(c => c.key === sortKey || (c.sortVal && c.key === sortKey));
      const get = r => col && col.sortVal ? col.sortVal(r) : r[sortKey];
      list.sort((a, b) => { const x = get(a), y = get(b); return (x > y ? 1 : x < y ? -1 : 0) * sortDir; });
    }
  }
  renderRows(rows.slice());
  return host;
}
/* 简单即时表（不分页，用于抽屉内） */
export const simpleTable = (heads, rowsArr, cls = '') =>
  h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl ' + cls },
    h('thead', {}, h('tr', {}, heads.map(x => h('th', { class: typeof x === 'object' ? (x.align === 'right' ? 'r' : '') : '' }, typeof x === 'object' ? x.label : x))),),
    h('tbody', {}, rowsArr.map(r => h('tr', {}, r.map(c => c instanceof Node ? c : h('td', { class: typeof c === 'number' ? 'r num' : '' }, c == null ? '—' : String(c))))))));

/* ---------- 页头（单据体双规线） ---------- */
export function pageHead({ eyebrow = '康护租联 · 工作台', title, sub, actions = [], titleNode }) {
  const a = h('div', { class: 'head-actions' }, actions);
  return h('div', { class: 'page-head' },
    h('div', { class: 'eyebrow' }, eyebrow),
    h('h1', {}, titleNode || title, sub ? h('small', {}, sub) : null),
    actions.length ? a : null,
    h('div', { class: 'rule2' }));
}

/* ---------- 弹层 ---------- */
export function modal({ title, sub, body, actions = [], width = '', onClose }) {
  const mask = h('div', { class: 'modal-mask' });
  const close = (res) => { mask.remove(); onClose && onClose(res); };
  const m = h('div', { class: 'modal ' + width },
    h('div', { class: 'md-h' }, h('h3', {}, title), sub ? h('div', { class: 'sub', style: { fontSize: '12px', color: 'var(--muted)', marginTop: '2px' } }, sub) : null, h('div', { class: 'rule2' })),
    h('div', { class: 'md-b' }, body),
    h('div', { class: 'md-f' }, actions.map(a => h('button', { class: 'btn ' + (a.style || 'ghost'), onclick: () => { if (!a.fn || a.fn() !== false) close(a.ret ?? true); } }, a.label)))
  );
  mask.append(m); mask.addEventListener('click', e => { if (e.target === mask) close(false); });
  document.getElementById('modalRoot').append(mask);
  requestAnimationFrame(() => { mask.classList.add('open'); m.classList.add('open'); const fi = m.querySelector('input,select,button.primary'); fi && fi.focus(); });
  const onEsc = e => { if (e.key === 'Escape') { close(false); document.removeEventListener('keydown', onEsc); } };
  document.addEventListener('keydown', onEsc);
  return { close, el: m };
}
export const confirmDlg = (title, text, danger) => new Promise(res => modal({
  title, body: h('p', { style: { fontSize: '13.5px', color: 'var(--text-2)' } }, text),
  actions: [ { label: '再想想', style: 'ghost', fn: () => res(false) }, { label: danger ? '确认删除/终止' : '确认执行', style: danger ? 'danger' : 'primary', fn: () => res(true) } ],
  onClose: () => res(false),
}));

export function drawer({ title, sub, badges = [], body, footer, onClose }) {
  const mask = h('div', { class: 'drawer-mask open' });
  const root = document.getElementById('drawerRoot');
  let closed = false;
  const close = () => { if (closed) return; closed = true; dw.classList.remove('open'); mask.classList.remove('open'); setTimeout(() => { mask.remove(); dw.remove(); }, 210); onClose && onClose(); };
  const dw = h('aside', { class: 'drawer', role: 'dialog' },
    h('div', { class: 'dw-head', style: { position: 'relative' } }, h('button', { class: 'dw-close-x', onclick: close, 'aria-label': '关闭' }, '×'),
      h('div', { class: 'eyebrow' }, sub || ''),
      h('h2', { class: 'dw-title' }, title, ...badges)),
    h('div', { class: 'dw-body' }, body),
    footer ? h('div', { class: 'dw-foot' }, footer) : null);
  root.append(mask, dw);
  requestAnimationFrame(() => dw.classList.add('open'));
  mask.addEventListener('click', close);
  const onEsc = e => { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onEsc); } };
  document.addEventListener('keydown', onEsc);
  return { close, el: dw };
}
let toastTimer = null;
export function toast(msg, bad) {
  const root = clear(document.getElementById('toastRoot'));
  const t = h('div', { class: 'toast' + (bad ? ' bad' : '') }, msg);
  root.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 260); }, bad ? 3600 : 2200);
}

/* ---------- 表单 ---------- */
export function form(fields, values = {}) {
  const host = h('div', { class: 'frm' });
  const refs = {};
  const grid = h('div', {});
  fields.forEach(f => {
    const val = values[f.key] !== undefined ? values[f.key] : (f.value ?? '');
    let input;
    if (f.type === 'select') input = h('select', {}, (f.opts || []).map(o => h('option', { value: o[0], selected: String(o[0]) === String(val) }, o[1])));
    else if (f.type === 'textarea') input = h('textarea', { rows: f.rows || 3, placeholder: f.placeholder || '' }, val);
    else if (f.type === 'checkbox') {
      const wrap = h('div', { class: 'cbx' }, h('input', { type: 'checkbox', checked: val ? true : null }), h('label', {}, f.label));
      input = wrap.querySelector('input');
      grid.append(h('div', { class: 'fld' + (f.span2 ? ' ' : ''), style: f.span2 ? { gridColumn: 'span 2' } : {} }, wrap)); refs[f.key] = input; return;
    }
    else input = h('input', { type: f.type || 'text', value: val, placeholder: f.placeholder || '', inputmode: f.inputmode || '' });
    refs[f.key] = input;
    grid.append(h('div', { class: 'fld', 'data-k': f.key, style: f.span2 ? { gridColumn: 'span 2' } : {} },
      h('label', {}, f.label, f.req ? h('span', { class: 'req' }, '*') : null),
      input,
      f.hint ? h('div', { class: 'hint' }, f.hint) : null,
      h('div', { class: 'err-msg' }, '')));
  });
  grid.style.display = 'grid'; grid.style.gridTemplateColumns = '1fr 1fr'; grid.style.columnGap = '14px';
  host.append(grid);
  host.getValues = (validate = true) => {
    const out = {}, errs = {};
    for (const f of fields) {
      let v = refs[f.key].type === 'checkbox' ? refs[f.key].checked : refs[f.key].value.trim();
      if (f.type === 'num' && v !== '') v = +v;
      if (f.req && (v === '' || v == null)) errs[f.key] = '必填';
      if (v !== '' && f.rule) { const r = f.rule(v, out); if (r !== true) errs[f.key] = r || '格式不正确'; }
      out[f.key] = v === '' ? (f.type === 'checkbox' ? false : f.type === 'num' ? null : v) : v;
    }
    if (validate) {
      host.querySelectorAll('.fld[data-k]').forEach(el => {
        const bad = !!errs[el.dataset.k];
        el.classList.toggle('bad', bad);
        el.querySelector('.err-msg').textContent = errs[el.dataset.k] || '';
      });
      if (Object.keys(errs).length) return null;
    }
    return out;
  };
  host.refs = refs;
  return host;
}

/* ---------- 时间线 ---------- */
export function timeline(items) {
  if (!items.length) return h('p', { class: 'empty', style: { padding: '18px' } }, '暂无事件');
  return h('div', { class: 'tl' }, items.map(it => h('div', { class: 'ev' + (it.deny ? ' deny' : '') },
    h('div', { class: 't' }, it.ts || ''), h('div', {}, h('b', {}, it.title), it.user ? h('span', { style: { color: 'var(--muted)', marginLeft: '8px', fontSize: '12px' } }, it.user) : null),
    it.memo ? h('div', { class: 'm' }, it.memo) : null)));
}

/* ---------- 图表（SVG，零依赖） ---------- */
export const CHART_COLORS = ['#0F5F52', '#C08A2E', '#245FA1', '#6D3BB0', '#B42318', '#47611C', '#A3450F', '#12786A'];
export function lineChart(series, labels, opts = {}) {
  const W = 640, H = 190, P = 26, PB = 30;
  const s0 = series[0], max = Math.max(...series.flat(), 1) * 1.12;
  const x = i => P + i * (W - P - 10) / Math.max(1, labels.length - 1);
  const y = v => H - PB - (v / max) * (H - P - PB);
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('role', 'img');
  const grid = h('g', { html: '' });
  for (let g = 1; g <= 3; g++) {
    const yy = (H - PB) - (g / 3) * (H - P - PB);
    const ln = document.createElementNS(svgNS, 'line');
    Object.entries({ x1: P, x2: W - 10, y1: yy, y2: yy, stroke: '#E3E8E1', 'stroke-width': 1, 'stroke-dasharray': g === 0 ? '' : '3 4' }).forEach(([k, v]) => ln.setAttribute(k, v));
    svg.append(ln);
    const tx = document.createElementNS(svgNS, 'text');
    tx.setAttribute('x', P - 4); tx.setAttribute('y', yy - 3); tx.setAttribute('text-anchor', 'end');
    tx.setAttribute('font-size', '9'); tx.setAttribute('fill', '#97A59C');
    tx.textContent = Math.round(max * g / 3);
    svg.append(tx);
  }
  series.forEach((s, si) => {
    const pts = s.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const pl = document.createElementNS(svgNS, 'polyline');
    Object.entries({ points: pts, fill: 'none', stroke: CHART_COLORS[si], 'stroke-width': si === 0 ? 2.4 : 2, 'stroke-linejoin': 'round', opacity: si === 0 ? 1 : .85 }).forEach(([k, v]) => pl.setAttribute(k, v));
    svg.append(pl);
    if (si === 0) {
      const ar = document.createElementNS(svgNS, 'polygon');
      ar.setAttribute('points', pts + ` ${x(s.length - 1).toFixed(1)},${H - PB} ${x(0).toFixed(1)},${H - PB}`);
      ar.setAttribute('fill', CHART_COLORS[0]); ar.setAttribute('opacity', '.08');
      svg.append(ar);
    }
    const li = document.createElementNS(svgNS, 'circle');
    Object.entries({ cx: x(s.length - 1), cy: y(s[s.length - 1]), r: 3.4, fill: CHART_COLORS[si], stroke: '#fff', 'stroke-width': 1.4 }).forEach(([k, v]) => li.setAttribute(k, v));
    svg.append(li);
  });
  labels.forEach((lb, i) => {
    const tx = document.createElementNS(svgNS, 'text');
    tx.setAttribute('x', x(i)); tx.setAttribute('y', H - 10); tx.setAttribute('text-anchor', 'middle');
    tx.setAttribute('font-size', '10'); tx.setAttribute('fill', '#77857E');
    tx.textContent = lb;
    svg.append(tx);
  });
  return h('div', { class: 'chart-box' }, svg);
}
export function donut(items, centerLabel, centerVal) {
  const total = items.reduce((a, x) => a + x.value, 0) || 1;
  const R = 54, Cx = 70, Cy = 70, SW = 22;
  let acc = 0;
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 140 140'); svg.style.width = '140px';
  items.forEach((it, i) => {
    const frac = it.value / total;
    const c = document.createElementNS(svgNS, 'circle');
    const circ = 2 * Math.PI * R;
    Object.entries({ cx: Cx, cy: Cy, r: R, fill: 'none', stroke: it.color || CHART_COLORS[i % 8], 'stroke-width': SW, 'stroke-dasharray': `${(frac * circ - 1.2).toFixed(2)} ${circ}`, 'stroke-dashoffset': (-acc * circ + circ / 4).toFixed(2) }).forEach(([k, v]) => c.setAttribute(k, v));
    svg.append(c); acc += frac;
  });
  const t1 = document.createElementNS(svgNS, 'text');
  Object.entries({ x: Cx, y: Cy - 2, 'text-anchor': 'middle', 'font-size': 21, 'font-weight': 600, fill: '#22302C' }).forEach(([k, v]) => t1.setAttribute(k, v));
  t1.textContent = centerVal ?? total;
  const t2 = document.createElementNS(svgNS, 'text');
  Object.entries({ x: Cx, y: Cy + 15, 'text-anchor': 'middle', 'font-size': 9.5, fill: '#77857E' }).forEach(([k, v]) => t2.setAttribute(k, v));
  t2.textContent = centerLabel || '';
  svg.append(t1, t2);
  const legendItems = items.map((it, i) => h('div', { class: 'it' },
    h('i', { style: { background: it.color || CHART_COLORS[i % 8] } }),
    it.label,
    h('b', {}, it.value + (it.unit || ' 台次'))));
  return h('div', { class: 'donut-wrap' },
    h('div', { class: 'chart-box' }, svg),
    h('div', { class: 'donut-lg' }, legendItems));
}
export const hbars = (items, max) => {
  const mx = max || Math.max(...items.map(i => i.value), 1);
  return h('div', {}, items.map(it => h('div', { class: 'prow' },
    h('span', { class: 'pn' }, it.label), progress(it.value / mx, it.cls || ''),
    h('span', { class: 'pv' }, fmtInt(it.value) + (it.unit || '')))));
};

/* ---------- 工具 ---------- */
export function csvDownload(name, headers, rows) {
  const q = s => '"' + String(s ?? '').replaceAll('"', '""') + '"';
  const body = [headers.map(q).join(',')].concat(rows.map(r => r.map(q).join(','))).join('\r\n');
  const blob = new Blob(['\uFEFF' + `# ${name} · 导出于 ${TODAY} · 经手人：演示环境\r\n` + body], { type: 'text/csv;charset=utf-8' });
  const a = h('a', { href: URL.createObjectURL(blob), download: name + '.csv' });
  document.body.append(a); a.click(); a.remove();
  toast('已导出 ' + name + '.csv');
}
export const maskId = s => s ? s.slice(0, 6) + '********' + s.slice(-4) : '—';
export const maskPhone = s => s && s.length >= 7 ? s.slice(0, 3) + '****' + s.slice(-4) : s || '—';

/* ---------- 图标（单色线条） ---------- */
const ICONS = {
  dashboard: 'M3 10.5 12 4l9 6.5M5.5 9v10h13V9',
  residents: 'M12 12a3.6 3.6 0 1 0 0-7.2A3.6 3.6 0 0 0 12 12m-7 8.4c1-3.6 3.6-5.9 7-5.9s6 2.3 7 5.9',
  assess: 'M9 3h6v3H9zM7 6h10v15H7zm2 4h6M9 14h6m-6 4h4',
  orders: 'M5 4h11l3 3v13H5zm3 6h8M8 14h8M8 17h5',
  services: 'M14.5 3.5l6 6-3 3-6-6zM3 21l6.5-6.5M12 6l6 6',
  devices: 'M4 8h16v9H4zM8 8V5h8v3M6 21v-4m12 4v-4',
  inventory: 'M4 7l8-4 8 4v10l-8 4-8-4zm8-4v14m8-10L12 17 4 11',
  billing: 'M6 3h12v18l-2.5-2-2.5 2-2-2-2 2L4 21V3H6zm2 5h8M8 12h5',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6m8-3-1.6-.4a6.6 6.6 0 0 0-.3-1.4l1-1.3-2-2-1.3 1a6.6 6.6 0 0 0-1.4-.3L13 4h-2l-.4 1.6a6.6 6.6 0 0 0-1.4.3l-1.3-1-2 2 1 1.3c-.1.5-.2.9-.3 1.4L4 11v2l1.6.4c.1.5.2.9.3 1.4l-1 1.3 2 2 1.3-1c.5.1.9.2 1.4.3L11 20h2',
};
export const icon = name => h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
  h('path', { d: ICONS[name] || ICONS.dashboard }));
