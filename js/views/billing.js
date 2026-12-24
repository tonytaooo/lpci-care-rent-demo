/* views/billing.js · 计费与结算（PRD F-8） */
import * as store from '../store.js';
import { h, clear, chip, dataTable, toast, modal, kpi, fmtMoney, fmtInt, pageHead, note, progress, csvDownload } from '../ui.js';
import { INV_STATUS, STATES } from '../domain.js';
import * as C from '../calc.js';

export function render(host, params) {
  const s = store.state();
  const FIN = ['finance', 'director'].includes(store.role());
  let tab = params.tab || 'inv', stF = params.st || '', q = params.q || '';
  if (q && /^Z\d/.test(q)) { /* 从租约跳入的过滤 */ }
  const box = h('div'); host.append(box);

  const refresh = () => {
    clear(box);
    const m = C.periodOf(C.TODAY);
    const mInv = s.invoices.filter(v => v.period === m);
    const late = s.invoices.filter(v => v.status !== 'PAID' && v.due < C.TODAY);
    const pendSettle = s.settlements.filter(b => b.status === 'PENDING');
    const depHold = s.orders.filter(o => o.depositPaid && !o.depositReturned);
    box.append(pageHead({
      title: '计费结算', eyebrow: '资产财务 · 钱账一体',
      sub: '按日计费、按月对账、限额拆分全自动（口径见 D-002/D-007）',
      actions: FIN ? [
        h('button', { class: 'btn ghost', onclick: () => csvDownload('账单台账_' + m, ['账单号', '租约', '账期', '天数', '总额', '基金', '自付', '还款日', '状态'], s.invoices.map(v => [v.id, v.orderId, v.period, v.days, v.total, v.fund, v.self, v.due, INV_STATUS[v.status].label])) }, '导出账单'),
        h('button', { class: 'btn amber', onclick: genAll }, '一键生成当期账单'),
      ] : [],
    }));
    box.append(h('div', { class: 'kpis', style: { gridTemplateColumns: 'repeat(4,1fr)' } },
      kpi('本月已出账', fmtMoney(mInv.reduce((a, v) => a + v.total, 0)), '基金 ' + fmtMoney(mInv.reduce((a, v) => a + v.fund, 0)) + ' · 自付 ' + fmtMoney(mInv.reduce((a, v) => a + v.self, 0))),
      kpi('逾期未收', fmtMoney(late.reduce((a, v) => a + v.total, 0)), fmtInt(late.length) + ' 笔待催收', 'bad'),
      kpi('待申报基金', fmtMoney(pendSettle.reduce((a, b) => a + b.fundAmount, 0)), pendSettle.map(b => b.period).join('、') || '—', 'warn'),
      kpi('押金在押', fmtMoney(depHold.reduce((a, o) => a + o.deposit, 0)), depHold.length + ' 单未退')));
    box.append(h('div', { class: 'tabs' },
      [['inv', '账单台账'], ['settle', '基金结算'], ['dep', '押金与额度']].map(([k, n]) => h('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; refresh(); } }, n))));
    if (tab === 'inv') renderInv();
    if (tab === 'settle') renderSettle();
    if (tab === 'dep') renderDep();
  };

  function renderInv() {
    const filters = h('div', { class: 'filters' });
    [['', '全部'], ['OVER', '逾期未收'], ['UNPAID', '待收款'], ['PART', '部分收款'], ['PAID', '已结清']].forEach(([k, n]) =>
      filters.append(h('button', { class: 'f-chip' + (stF === k ? ' on' : ''), onclick: () => { stF = k; refresh(); } }, n)));
    const inp = h('input', { class: 'q', placeholder: '账单号 / 租约号 / 老人姓名', value: q });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { q = inp.value.trim(); refresh(); } });
    filters.append(inp);
    let rows = s.invoices.slice().sort((a, b) => b.period.localeCompare(a.period) || (a.due < b.due ? -1 : 1));
    if (stF === 'OVER') rows = rows.filter(v => v.status !== 'PAID' && v.due < C.TODAY);
    if (stF) rows = rows.filter(v => v.status === stF);
    if (q) rows = rows.filter(v => {
      const o = store.order(v.orderId); const r = o && store.resident(o.residentId);
      return v.id.toLowerCase().includes(q.toLowerCase()) || v.orderId.toLowerCase().includes(q.toLowerCase()) || (r && r.name.includes(q));
    });
    box.append(filters, dataTable({
      rows, pageSize: 40,
      cols: [
        { key: 'due', label: '状态账龄', render: v => v.status === 'PAID' ? h('span', {}, chip(INV_STATUS, v.status), h('span', { class: 'sub num' }, '核销于 ' + v.paidAt)) : v.due < C.TODAY ? h('span', {}, chip(INV_STATUS, v.status), h('span', { class: 'chip red', style: { marginLeft: '5px' } }, '逾期 ' + C.dayDiff(v.due, C.TODAY) + ' 天')) : h('span', {}, chip(INV_STATUS, v.status)) },
        { key: 'period', label: '账期 / 租约', sortable: true, render: v => { const o = store.order(v.orderId); const r = o && store.resident(o.residentId); return h('span', {}, h('b', { class: 'num' }, v.period), h('span', { class: 'sub num' }, v.orderId + ' · ' + (r?.name || ''))); } },
        { key: 'days', label: '计费天数', align: 'right', sortable: true, render: v => h('span', { class: 'num' }, v.days) },
        { key: 'total', label: '期总额', align: 'right', sortable: true, render: v => h('b', { class: 'num' }, fmtMoney(v.total)) },
        { key: 'fund', label: '基金支付', align: 'right', render: v => h('span', { class: 'num' }, fmtMoney(v.fund), v.capApplied ? h('span', { class: 'chip amber', title: '触发日限额/年限拆分', style: { marginLeft: '4px' } }, '限额') : null) },
        { key: 'self', label: '个人自付', align: 'right', render: v => h('span', { class: 'num' }, fmtMoney(v.self)) },
        { key: 'due2', label: '还款日', sortable: true, render: v => h('span', { class: 'num' }, v.due, h('span', { class: 'sub' }, v.channel)) },
        {
          key: 'op', label: '', align: 'right', render: v => v.status !== 'PAID' && FIN
            ? h('button', { class: 'btn sm primary', onclick: ev => { ev.stopPropagation(); pay(v); } }, '核销收款')
            : h('span', { style: { color: 'var(--muted)' } }, v.status === 'PAID' ? '✓' : '—'),
        },
      ],
      onRow: v => { location.hash = '#/orders?open=' + v.orderId; },
      empty: q || stF ? '无匹配账单' : '还没有账单——等待租约起租后自动生成，或点右上「一键生成当期账单」',
    }));
  }
  function pay(v) {
    const ch = h('select', { style: { width: '100%', padding: '8px 10px' } }, [['长护基金扣款'], ['微信'], ['银行代扣'], ['现金']].map(x => h('option', { value: x[0] }, x[0])));
    modal({
      title: '核销账单 · ' + v.id,
      body: h('div', {},
        note('info', v.orderId + ' · ' + v.period + '：应结 ' + fmtMoney(v.total) + '，其中基金 ' + fmtMoney(v.fund) + '、个人自付 ' + fmtMoney(v.self) + (v.status === 'PART' ? '（此前已部分收款）' : '')),
        h('div', { class: 'frm', style: { marginTop: '10px' } }, h('div', { class: 'fld' }, h('label', {}, '收款渠道'), ch))),
      actions: [{ label: '取消' }, { label: '确认已收款', style: 'primary', fn: () => { const r = store.payInvoice(v.id, ch.value); if (!r.ok) { toast(r.why, true); return false; } toast('已核销 · 审计记入'); refresh(); } }],
    });
  }
  function genAll() {
    const r = store.genMonthlyInvoices();
    toast(r.made ? '已生成 ' + C.periodOf(C.TODAY) + ' 期账单 ' + r.made + ' 笔' : '当期账单已齐（所有在租租约均已出账）');
    refresh();
  }
  function renderSettle() {
    const rows = s.settlements.slice().sort((a, b) => b.period.localeCompare(a.period));
    box.append(note('info', '口径：按月归集已出账单的「基金支付」形成结算批次 → 报送医保经办机构 → 登记回款；个人自付部分由渠道直接收款，不进申报。'),
      dataTable({
        rows,
        cols: [
          { key: 'batchNo', label: '批次 / 账期', render: b => h('span', {}, h('b', { class: 'num pk' }, b.batchNo), h('span', { class: 'sub' }, b.period)) },
          { key: 'count', label: '明细单数', align: 'right', render: b => h('span', { class: 'num' }, b.count) },
          { key: 'fund', label: '申报基金额', align: 'right', sortable: true, render: b => h('b', { class: 'num' }, fmtMoney(b.fundAmount)) },
          { key: 'self', label: '同期自收（参考）', align: 'right', render: b => h('span', { class: 'num', style: { color: 'var(--muted)' } }, fmtMoney(b.selfAmount)) },
          { key: 'agency', label: '经办机构', render: b => b.agency },
          { key: 'st', label: '状态', render: b => {
            const SM = { PENDING: { label: '待申报', chip: 'amber' }, SUBMITTED: { label: '已申报', chip: 'blue' }, SETTLED: { label: '已回款', chip: 'green' } };
            return h('span', {}, chip(SM, b.status), h('span', { class: 'sub num' }, b.submittedAt || '') + (b.settledAt ? ' → ' + b.settledAt : '')); } },
          {
            key: 'op', label: '', align: 'right', render: b => h('span', { class: 'acts' },
              h('button', { class: 'btn sm ghost', onclick: ev => { ev.stopPropagation(); batchDetail(b); } }, '明细'),
              b.status === 'PENDING' && FIN ? h('button', { class: 'btn sm primary', onclick: ev => { ev.stopPropagation(); const r = store.submitSettlement(b.id); toast(r.ok ? '批次已报送经办' : r.why, !r.ok); refresh(); } }, '报送申报') : null,
              b.status === 'SUBMITTED' && FIN ? h('button', { class: 'btn sm amber', onclick: ev => { ev.stopPropagation(); const r = store.settleBatch(b.id); toast(r.ok ? '回款已登记核销' : r.why, !r.ok); refresh(); } }, '登记回款') : null),
          },
        ],
        empty: '暂无结算批次',
      }));
  }
  function batchDetail(b) {
    const inv = s.invoices.filter(v => v.period === b.period);
    modal({
      title: '结算批次明细 · ' + b.batchNo, width: 'wide',
      body: h('div', {},
        h('div', { class: 'dl', style: { marginBottom: '10px' } },
          h('dt', {}, '账期'), h('dd', {}, b.period + ' · ' + b.agency),
          h('dt', {}, '基金申报额'), h('dd', { class: 'num' }, fmtMoney(b.fundAmount) + '（' + inv.length + ' 笔）')),
        h('div', { class: 'tbl-wrap', style: { maxHeight: '360px', overflow: 'auto' } }, h('table', { class: 'tbl money-tbl' },
          h('thead', {}, h('tr', {}, ['账单', '租约', '天数', '基金', '自付', '状态'].map(x => h('th', {}, x)))),
          h('tbody', {}, inv.map(v => { const o = store.order(v.orderId); return h('tr', {}, h('td', { class: 'num' }, v.id), h('td', { class: 'num pk' }, o?.id), h('td', { class: 'num' }, v.days), h('td', { class: 'r num' }, fmtMoney(v.fund)), h('td', { class: 'r num' }, fmtMoney(v.self)), h('td', {}, chip(INV_STATUS, v.status))); })))),
        h('button', { class: 'btn ghost sm', style: { marginTop: '10px' }, onclick: () => csvDownload('结算明细_' + b.batchNo, ['账单号', '租约', '天数', '基金', '自付', '状态', '经办'], inv.map(v => [v.id, v.orderId, v.days, v.fund, v.self, INV_STATUS[v.status].label, b.agency])) }, '导出明细 CSV')),
      actions: [{ label: '关闭' }],
    });
  }
  function renderDep() {
    const withDep = s.orders.filter(o => o.depositPaid);
    box.append(note('info', '押金台账：合同押金独立于租金，退租设备验收/消毒完成且末账结清后原路退回（演示为标记动作，流水进操作日志）。'));
    box.append(dataTable({
      rows: withDep.sort((a, b) => (a.depositReturned ? 1 : -1) - (b.depositReturned ? 1 : -1) || a.id.localeCompare(b.id)),
      cols: [
        { key: 'ord', label: '租约 / 老人', render: o => h('a', { class: 'num pk', href: '#/orders?open=' + o.id }, o.id + ' · ' + store.resident(o.residentId)?.name) },
        { key: 'amt', label: '押金', align: 'right', render: o => h('b', { class: 'num' }, fmtMoney(o.deposit)) },
        { key: 'st', label: '租约状态', render: o => chip(STATES, o.status) },
        {
          key: 'dep', label: '押金状态', render: o => o.depositReturned ? h('span', { class: 'chip green' }, '已退回')
            : o.status === 'RETURNING' ? h('span', { class: 'chip amber' }, '应退：待结单') : h('span', { class: 'chip blue' }, '在押'),
        },
        { key: 'sign', label: '收取时点', render: o => h('span', { class: 'num sub' }, (o.events.find(e => e.action === 'SIGN')?.ts) || '—') },
      ],
      empty: '暂无收取押金的租约',
    }));
  }
  refresh();
}
