/* views/dashboard.js · 运营驾驶舱（PRD F-1） */
import * as store from '../store.js';
import { h, clear, chip, dataTable, lineChart, donut, hbars, kpi, progress, fmtMoney, fmtInt, miniTrack, toast } from '../ui.js';
import { STATES } from '../domain.js';
import * as C from '../calc.js';

export function render(host) {
  const s = store.state();
  const role = store.role();
  const K = store.kpis();
  const T = store.todoCounts(role);

  /* —— 签名件：今日流转心跳条 —— */
  const todayLogs = s.oplog.filter(l => (l.ts || '').startsWith(C.TODAY));
  const hb = heartbeatStrip(s.oplog.slice(0, 40), todayLogs.length);
  host.append(hb);

  /* —— KPI —— */
  host.append(h('div', { class: 'kpis' },
    kpi('在租租约', fmtInt(K.active), s.orders.filter(o => o.status === 'ACTIVE' && C.dayDiff(C.TODAY, o.end) <= 14).length + ' 单 14 天内到期'),
    kpi('本月新受理', fmtInt(K.mNew), '环比上月 ' + trendOrdersPct(s) + '%', 'info'),
    kpi('本月租金（应计）', fmtMoney(K.monthAccrual), '基金 ' + fmtMoney(K.monthFund) + ' · 自付 ' + fmtMoney(K.monthSelf)),
    kpi('逾期未收账单', fmtInt(K.unpaidOver), '合计 ' + fmtMoney(store.lateInvTotal()), K.unpaidOver ? 'bad' : ''),
    kpi('设备可租率', K.availRate + '%', '在库 ' + K.stock.IN + ' / 全量 ' + fmtInt(K.stock.IN + K.stock.RENT + K.stock.FIX + K.stock.CLEAN + K.stock.SCRAP), K.availRate < 70 ? 'warn' : ''),
    kpi('服务池老人', fmtInt(K.residents), '待遇生效口径', 'info')));

  /* —— 待办（按角色） —— */
  const todos = [];
  if (role === 'assessor') todos.push(['待评估租约', T.assess, '#/orders?status=PENDING_ASSESS']);
  if (role === 'service') todos.push(['待初审/退租跟进', T.orders, '#/orders?status=PENDING_REVIEW'], ['待回访工单', T.wo, '#/services']);
  if (role === 'director') todos.push(['待复核租约', T.orders, '#/orders?status=PENDING_APPROVE']);
  if (['warehouse', 'director', 'service'].includes(role)) todos.push(['待配送/作业工单', T.deliver + T.wo, '#/services']);
  if (role === 'finance') todos.push(['逾期账单核销', T.unpaid, '#/billing?tab=inv&st=UNPAID'], ['待申报结算批次', T.settle, '#/billing?tab=settle']);
  if (!todos.length) todos.push(['本角色暂无待办', 0, '#/orders']);
  host.append(h('div', { class: 'grid3', style: { marginBottom: '14px' } },
    ...todos.map(([label, n, href]) => h('a', { href, class: 'card', style: { display: 'flex', alignItems: 'center', gap: '12px', textDecoration: 'none' } },
      h('div', {}, h('div', { style: { fontSize: '13px', color: 'var(--text-2)' } }, '我的待办 · ' + label), h('b', { class: 'num', style: { fontSize: '26px', color: n ? 'var(--acc)' : 'var(--brand)' } }, fmtInt(n))),
      h('span', { style: { marginLeft: 'auto', color: 'var(--muted)' } }, '办理 →'))),
    h('div', { class: 'card' },
      h('div', { class: 'card-h' }, h('h3', {}, '额度预警榜'), h('span', { class: 'sub' }, '年度基金限额使用率 ≥60%')),
      store.fundUseTop().length ? hbars(store.fundUseTop().map(x => ({ label: x.res.name, value: Math.round(x.pct * 100), cls: x.pct >= .9 ? 'mega' : x.pct >= .75 ? 'hot' : '', unit: '%' }))) : h('div', { class: 'empty', style: { padding: '14px' } }, '无预警对象，额度健康')))

  );

  /* —— 图表区 —— */
  const t6 = store.trend6();
  host.append(h('div', { class: 'grid2', style: { marginBottom: '14px' } },
    h('div', { class: 'card' },
      h('div', { class: 'card-h' }, h('h3', {}, '近 6 个月经营曲线'), h('span', { class: 'sub' }, '新增租约（左）· 已出账租金 千元（右）')),
      lineChart([t6.map(x => x.orders), t6.map(x => Math.round(x.total / 10) / 100)], t6.map(x => x.period.slice(2)))),
    h('div', { class: 'card' },
      h('div', { class: 'card-h' }, h('h3', {}, '在租设备品类结构'), h('span', { class: 'sub' }, '合计 ' + fmtInt(K.active) + ' 单在租')),
      donut(store.catShare().map((x, i) => ({ label: x.cat + '·' + x.label, value: x.value })), '在租台次', store.catShare().reduce((a, x) => a + x.value, 0)))));
  host.append(h('div', { class: 'grid2', style: { marginBottom: '14px' } },
    h('div', { class: 'card' },
      h('div', { class: 'card-h' }, h('h3', {}, '租约漏斗与存量'), h('span', { class: 'sub' }, '点击进站内列表')),
      h('div', {}, Object.entries(STATES).map(([k, v]) => {
        const n = s.orders.filter(o => o.status === k).length;
        return h('a', { href: '#/orders?status=' + k, style: { display: 'flex', gap: '10px', alignItems: 'center', padding: '5.5px 2px', textDecoration: 'none', borderBottom: '1px dashed var(--line)' } },
          chip(STATES, k), h('div', { style: { width: '80px', color: 'var(--muted)', fontSize: '12px' } }, v.label),
          h('div', { style: { flex: 1 } }, progress(n, '')), h('b', { class: 'num', style: { width: '34px', textAlign: 'right' } }, n));
      }))),
    h('div', { class: 'card' },
      h('div', { class: 'card-h' }, h('h3', {}, '库存状态分布'),
        h('a', { class: 'more', href: '#/inventory' }, '库存详情 →')),
      hbars([
        { label: '在库可租', value: K.stock.IN, cls: '' }, { label: '租出在途', value: K.stock.RENT, cls: '' },
        { label: '维修占用', value: K.stock.FIX, cls: 'hot' }, { label: '消毒周转', value: K.stock.CLEAN, cls: 'hot' },
        { label: '报废封存', value: K.stock.SCRAP, cls: '' },
      ], Math.max(K.stock.RENT, K.stock.IN, 1)))));

  /* —— 近期动态 —— */
  const lis = s.oplog.slice(0, 9).map(l => {
    const tail = l.result === 'DENIED' ? h('span', { class: 'chip red' }, '拦截') : h('span', { class: 'tag' }, h('span', { class: 'chip gray' }, l.role));
    return h('li', {},
      h('span', { class: 'num', style: { color: 'var(--muted)', minWidth: '96px' } }, l.ts),
      h('span', { class: 'who' }, l.user),
      h('span', {}, l.action),
      h('span', { style: { color: 'var(--text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, '→ ' + l.target + (l.memo ? ' · ' + l.memo : '')),
      tail);
  });
  host.append(h('div', { class: 'card' },
    h('div', { class: 'card-h' }, h('h3', {}, '全域动态（审计流）'), h('span', { class: 'sub' }, '视角：' + role + ' · 全量留痕')),
    h('ul', { class: 'nlist' }, lis)));
}

function trendOrdersPct(s) {
  const m = C.periodOf(C.TODAY);
  const pm = C.periodOf(C.addDays(C.periodOf(s ? m : m) + '-01', -1));
  const a = s.orders.filter(o => C.periodOf(o.createdAt) === m && o.status !== 'CANCELLED').length;
  const b = s.orders.filter(o => C.periodOf(o.createdAt) === pm && o.status !== 'CANCELLED').length || 1;
  return ((a - b) / b * 100).toFixed(0);
}
/* 心跳条：近 40 条操作按小时聚合成折线 + 今日计数 */
function heartbeatStrip(recent, todayN) {
  const buckets = Array(12).fill(0);
  recent.forEach(l => { const hour = +(l.ts.slice(11, 13)); if (hour >= 8 && hour <= 19) buckets[hour - 8]++; });
  const max = Math.max(...buckets, 1);
  const pts = buckets.map((v, i) => `${(i / 11 * 100).toFixed(1)},${(38 - v / max * 30).toFixed(1)}`).join(' ');
  const svg = `<svg viewBox="0 0 100 42" preserveAspectRatio="none">
    <polyline points="${pts}" fill="none" stroke="#66E0C2" stroke-width="1.4" vector-effect="non-scaling-stroke"/>
    <polyline points="${pts} 100,42 0,42" fill="rgba(102,224,194,.14)" stroke="none"/></svg>`;
  return h('div', { class: 'heartbeat' },
    h('div', {}, h('div', { class: 'u' }, '今日流转'), h('b', { class: 'stat' }, fmtInt(todayN)), h('div', { class: 'u' }, '起租/流转动作')),
    h('div', { class: 'hb-line', html: svg }),
    h('div', { style: { textAlign: 'right' } },
      h('div', { class: 'u' }, '进行中的呼吸位'), h('div', { style: { display: 'flex', alignItems: 'center', gap: '7px', justifyContent: 'flex-end' } },
        h('span', { style: { width: '9px', height: '9px', borderRadius: '50%', background: '#66E0C2', display: 'inline-block', animation: 'pulse 2s ease-out infinite' } }),
        h('b', { class: 'stat', style: { fontSize: '17px' } }, fmtInt(store.state().orders.filter(o => o.status === 'ACTIVE').length) + ' 台在租'))));
}
