/* app.js · 应用编排：导航、角色态、全局搜索、路由挂载 */
import * as store from './store.js';
import * as R from './router.js';
import { h, clear, icon, chip, toast, confirmDlg, fmtMoney, pageHead } from './ui.js';
import { ROLES, STATES } from './domain.js';

import * as vDashboard from './views/dashboard.js';
import * as vResidents from './views/residents.js';
import * as vAssess from './views/assessments.js';
import * as vOrders from './views/orders.js';
import * as vServices from './views/services.js';
import * as vDevices from './views/devices.js';
import * as vInventory from './views/inventory.js';
import * as vBilling from './views/billing.js';
import * as vSettings from './views/settings.js';

const VIEWS = {
  dashboard: { mod: vDashboard, title: '运营驾驶舱', sec: '全景' },
  residents: { mod: vResidents, title: '参保老人档案', sec: '业务办理' },
  assessments: { mod: vAssess, title: '失能评估', sec: '业务办理' },
  orders: { mod: vOrders, title: '租约管理', sec: '租约中心' },
  services: { mod: vServices, title: '服务工单', sec: '租约中心' },
  devices: { mod: vDevices, title: '设备目录', sec: '资产财务' },
  inventory: { mod: vInventory, title: '库存仓库', sec: '资产财务' },
  billing: { mod: vBilling, title: '计费结算', sec: '资产财务' },
  settings: { mod: vSettings, title: '系统设置', sec: '治理' },
};
const NAV = [
  { solo: [['dashboard', '驾驶舱', '', '']] },
  { sec: '业务办理', items: [['residents', '老人档案', 'residents'], ['assessments', '失能评估', 'assess']] },
  { sec: '租约中心', items: [['orders', '租约管理', 'orders', 'orders'], ['services', '服务工单', 'services', 'wo']] },
  { sec: '资产财务', items: [['devices', '设备目录', 'devices'], ['inventory', '库存仓库', 'inventory', 'deliver'], ['billing', '计费结算', 'billing', 'fin']] },
  { sec: '治 理', items: [['settings', '系统设置', 'settings']] },
];

const $view = document.getElementById('view');
let cur = { view: 'dashboard', params: {} };

function badgeFor(kind) {
  const t = store.todoCounts();
  const k = store.role();
  if (kind === 'orders') return k === 'service' ? t.orders + (k === 'service' ? t.assess : 0) : t.orders;
  if (kind === 'wo') return t.wo + t.deliver;
  if (kind === 'deliver') return t.deliver;
  if (kind === 'fin') return t.unpaid + t.settle;
  return 0;
}
export function renderNav() {
  const nav = clear(document.getElementById('nav'));
  const r = R.parse().view;
  for (const block of NAV) {
    if (block.solo) {
      nav.append(h('div', { class: 'nav-sec' }, block.solo.map(([key, label, , bd]) => navLink(key, label, bd, r, true))));
    } else {
      nav.append(h('div', { class: 'nav-sec' }, h('span', {}, block.sec), block.items.map(([key, label, , bd]) => navLink(key, label, bd, r))));
    }
  }
}
function navLink(key, label, bd, curKey) {
  const cnt = bd ? badgeFor(bd) : 0;
  return h('a', { href: '#/' + key, class: curKey === key ? 'on' : '' },
    icon(keyToIcon(key)), h('span', {}, label),
    cnt > 0 ? h('span', { class: 'cnt' }, String(cnt)) : null);
}
function keyToIcon(k) { return { dashboard: 'dashboard', residents: 'residents', assessments: 'assess', orders: 'orders', services: 'services', devices: 'devices', inventory: 'inventory', billing: 'billing', settings: 'settings' }[k] || 'dashboard'; }

function renderCrumb() {
  const meta = VIEWS[cur.view];
  clear(document.getElementById('crumb')).append(
    h('span', {}, meta ? meta.sec : '康护租联'), h('span', { class: 'sep' }, '／'), h('b', {}, meta ? meta.title : ''));
  document.title = (meta ? meta.title + ' · ' : '') + '康护租联 · 长护险辅具租赁管理平台';
}

/* ---------- 角色切换 ---------- */
function renderRolePick() {
  const box = clear(document.getElementById('rolePick'));
  const curR = ROLES.find(x => x.key === store.role());
  const btn = h('button', { class: 'role-btn' },
    h('span', { class: 'role-avatar', style: { background: curR.dot } }, curR.user[0]),
    h('span', {}, curR.name),
    h('span', { style: { fontSize: '10px', color: 'var(--muted)' } }, '▾'));
  btn.addEventListener('click', e => {
    e.stopPropagation();
    const old = box.querySelector('.role-menu'); if (old) { old.remove(); return; }
    const menu = h('div', { class: 'role-menu' }, ROLES.map(r => h('div', {
      class: 'rm-item' + (r.key === curR.key ? ' on' : ''), onclick: () => { store.setRole(r.key); document.getElementById('readonlyTag').hidden = r.key !== 'auditor'; renderRolePick(); render(); toast('已切换视角：' + r.name + ' · ' + r.user); }
    },
      h('span', { class: 'rm-dot', style: { background: r.dot } }),
      h('div', {}, h('b', {}, r.name), h('span', {}, r.desc + '（' + r.user + '）')))));
    box.append(menu);
    const off = ev => { menu.remove(); document.removeEventListener('click', off); };
    setTimeout(() => document.addEventListener('click', off), 10);
  });
  box.append(btn);
  document.getElementById('readonlyTag').hidden = curR.key !== 'auditor';
}

/* ---------- 全局搜索 ---------- */
function bindSearch() {
  const input = document.getElementById('gsearch');
  const pop = document.getElementById('searchPop');
  const doPop = () => {
    const q = input.value.trim().toLowerCase();
    if (q.length < 1) { pop.hidden = true; return; }
    const s = store.state();
    const hits = [];
    const o = s.orders.filter(x => x.id.toLowerCase().includes(q)).slice(0, 4);
    const rs = s.residents.filter(x => (x.name + x.phone + x.idcard + x.ltciNo).toLowerCase().includes(q)).slice(0, 5);
    const as = s.assets.filter(x => x.id.toLowerCase().includes(q)).slice(0, 4);
    o.forEach(x => hits.push(h('div', { class: 'sp-item', onclick: () => { pop.hidden = true; R.go('orders', { open: x.id }); } },
      h('span', { class: 'num' }, x.id),
      h('span', {}, s.residents.find(rr => rr.id === x.residentId)?.name || ''),
      chip(STATES, x.status),
      h('small', {}, '租约 · 打开详情'))));
    rs.forEach(x => hits.push(h('div', { class: 'sp-item', onclick: () => { pop.hidden = true; R.go('residents', { open: x.id }); } }, h('span', {}, x.name), h('span', { class: 'num', style: { color: 'var(--muted)' } }, x.idcard.slice(0, 10) + '…'), h('small', {}, '档案 ' + x.id))));
    as.forEach(x => hits.push(h('div', { class: 'sp-item', onclick: () => { pop.hidden = true; R.go('inventory', { q: x.id }); } }, h('span', { class: 'num' }, x.id), h('span', {}, store.state().devices.find(d => d.id === x.spuId)?.name || ''), h('small', {}, '设备 SN'))));
    if (!hits.length) hits.push(h('div', { class: 'sp-item', style: { color: 'var(--muted)' } }, '未匹配到租约 / 档案 / 设备')); 
    clear(pop).append(h('div', { class: 'sp-head' }, '检索结果'), ...hits);
    pop.hidden = false;
  };
  input.addEventListener('input', doPop);
  input.addEventListener('focus', doPop);
  document.addEventListener('click', e => { if (!e.target.closest('.global-search')) pop.hidden = true; });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { const f = pop.querySelector('.sp-item'); f && f.click(); } });
}

/* ---------- 重置 ---------- */
function bindReset() {
  document.getElementById('btnReset').addEventListener('click', async () => {
    if (store.role() === 'auditor') return toast('监管只读视角不允许重置数据', true);
    if (await confirmDlg('重置演示数据？', '将丢弃本机全部操作痕迹，恢复初始种子数据集。', true)) {
      store.resetData(); render(); renderNav(); toast('演示数据已重置');
    }
  });
}

/* ---------- 主渲染 ---------- */
export function render() {
  cur = R.parse();
  renderCrumb();
  renderNav();
  const host = clear($view);
  const V = VIEWS[cur.view];
  if (!V) { renderNotFound(host); return; }
  try { V.mod.render(host, cur.params, R); }
  catch (e) { console.error(e); host.append(h('div', { class: 'card' }, h('h3', {}, '页面渲染出错'), h('pre', { class: 'num', style: { whiteSpace: 'pre-wrap', fontSize: '12px' } }, String(e.stack || e)))); }
}
function renderNotFound(host) {
  host.append(h('div', { class: 'card', style: { padding: '60px', textAlign: 'center' } },
    h('h2', { style: { fontFamily: 'var(--f-display)' } }, '页面不存在'),
    h('p', { style: { color: 'var(--muted)', margin: '10px 0 18px' } }, '地址 #/' + (cur.raw || '') + ' 未注册'),
    h('button', { class: 'btn primary', onclick: () => R.go('dashboard') }, '返回驾驶舱')));
}

/* ---------- 启动 ---------- */
export function boot() {
  const s = store.init();
  if (!location.hash) location.hash = '#/dashboard';
  R.define(VIEWS, 'dashboard', () => render());
  bindSearch(); bindReset(); renderRolePick();
  store.subscribe(kind => {
    renderNav();
    if (kind === 'reset') render();
  });
  render();
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); document.getElementById('gsearch').focus(); }
  });
  console.info('%c康护租联 v1.0 · LPCI-CareRent', 'color:#0F5F52;font-weight:700;font-size:14px', '\n租约 ' + s.orders.length + ' · 档案 ' + s.residents.length + ' · 设备 ' + s.assets.length);
}
boot();
