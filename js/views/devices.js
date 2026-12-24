/* views/devices.js · 设备目录与价格政策（PRD F-4） */
import * as store from '../store.js';
import { h, clear, chip, dataTable, toast, modal, form, fmtMoney, fmtInt, pageHead, note } from '../ui.js';
import { ACTIONS } from '../domain.js';
import * as C from '../calc.js';

export function render(host) {
  const s = store.state();
  let cat = '', q = '', only = '';
  const canEdit = store.role() === 'director';
  const box = h('div'); host.append(box);
  const refresh = () => {
    clear(box);
    box.append(pageHead({
      title: '设备目录与价格', eyebrow: '资产财务 · 目录管理',
      sub: '目录内 ' + s.devices.filter(d => d.inCatalog).length + ' 款可按长护险基金结算',
      actions: canEdit ? [h('button', { class: 'btn primary', onclick: () => editForm(null) }, '+ 新增 SKU')] : [],
    }));
    const policyCard = h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, '当前支付政策快照')),
      h('div', { class: 'dl' },
        h('dt', {}, '统筹区'), h('dd', {}, s.settings.city),
        h('dt', {}, '基金支付比例'), h('dd', { class: 'num' }, Math.round(s.settings.payRatio * 100) + '%（签约时快照锁定）'),
        h('dt', {}, '基金日限额'), h('dd', { class: 'num' }, '¥' + s.settings.fundDailyCap + ' / 人·日'),
        h('dt', {}, '个人年度限额'), h('dd', { class: 'num' }, fmtMoney(s.settings.fundYearCap) + ' / 年'),
        h('dt', {}, '目录内日租金上限'), h('dd', { class: 'num' }, '¥' + s.settings.catalogRentCap)));
    const bandCard = h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, '品类在租结构')), catBars(s));
    const topList = topRent(s).map(([d, cnt]) => h('li', {},
      h('span', { class: 'who' }, d.name),
      h('span', { style: { color: 'var(--muted)', fontSize: '12px' } }, fmtMoney(d.dailyRent) + '/日'),
      h('span', { class: 'tag num' }, cnt + ' 单在租')));
    const topCard = h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, '租出 TOP5')), h('ul', { class: 'nlist' }, topList));
    box.append(h('div', { class: 'grid3', style: { marginBottom: '14px' } }, policyCard, bandCard, topCard));
    const filters = h('div', { class: 'filters' });
    ['' , 'in', 'out'].forEach(k => filters.append(h('button', { class: 'f-chip' + (only === k ? ' on' : ''), onclick: () => { only = k; refresh(); } }, k === '' ? '全部' : k === 'in' ? '医保目录内' : '目录外自费')));
    [...new Set(s.devices.map(d => d.cat))].forEach(c => filters.append(h('button', { class: 'f-chip' + (cat === c ? ' on' : ''), onclick: () => { cat = cat === c ? '' : c; refresh(); } }, c)));
    const inp = h('input', { class: 'q', placeholder: '名称 / 品牌 / 编码', value: q });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { q = inp.value.trim(); refresh(); } });
    filters.append(inp);
    box.append(filters);
    let rows = s.devices.slice();
    if (only === 'in') rows = rows.filter(d => d.inCatalog);
    if (only === 'out') rows = rows.filter(d => !d.inCatalog);
    if (cat) rows = rows.filter(d => d.cat === cat);
    if (q) rows = rows.filter(d => (d.name + d.brand + d.spec + d.code).toLowerCase().includes(q.toLowerCase()));
    box.append(dataTable({
      rows,
      cols: [
        { key: 'code', label: '编码 / 品名', render: d => h('span', {}, h('b', { class: 'num pk' }, d.code), h('span', { class: 'sub' }, d.name + ' · ' + d.cat)) },
        { key: 'spec', label: '品牌规格', render: d => h('span', {}, d.brand, h('span', { class: 'sub' }, d.spec)) },
        { key: 'cat2', label: '目录归属', render: d => d.inCatalog ? h('span', { class: 'chip teal' }, '目录内') : h('span', { class: 'chip orange' }, '目录外·全自费') },
        {
          key: 'rent', label: '日租金', align: 'right', sortable: true, render: d => {
            const sp = C.splitDay(d.dailyRent, d.inCatalog, s.settings);
            return h('span', { class: 'num' }, fmtMoney(d.dailyRent), h('span', { class: 'sub' }, d.inCatalog ? '基金 ' + fmtMoney(sp.fund) + ' / 自付 ' + fmtMoney(sp.self) : '自付全额'));
          },
        },
        { key: 'dep', label: '押金', align: 'right', render: d => h('span', { class: 'num' }, fmtMoney(d.dep)) },
        {
          key: 'stock', label: '库存台次', align: 'right', render: d => {
            const qy = store.stockAgg(d.id);
            return h('span', {}, h('b', { class: 'num', style: { color: qy.IN <= 2 ? 'var(--bad)' : '' } }, qy.IN), h('span', { class: 'sub' }, '在库 / 共 ' + qy.TOTAL + '（租' + qy.RENT + '·修' + qy.FIX + '·消' + qy.CLEAN + '）'));
          },
        },
        { key: 'policy', label: '合规校验', render: d => d.inCatalog && d.dailyRent > s.settings.catalogRentCap ? h('span', { class: 'chip red' }, '超协议上限') : d.inCatalog ? h('span', { class: 'chip green' }, '定价合规') : h('span', { style: { color: 'var(--muted)', fontSize: '12px' } }, '不受限') },
        {
          key: 'op', label: '', align: 'right', render: d => h('span', { class: 'acts' },
            canEdit ? h('button', { class: 'btn sm ghost', onclick: e => { e.stopPropagation(); editForm(d); } }, '调价/编辑') : null),
        },
      ],
      empty: '无匹配 SKU——目录内设备建议按当地经办最新目录维护',
      onRow: d => { canEdit && editForm(d); },
    }));
  };
  function editForm(d) {
    if (!canEdit) return toast('仅中心主任可维护目录（当前角色只读）', true);
    const f = form([
      { key: 'name', label: '品名', req: true, value: d?.name || '' },
      { key: 'cat', label: '品类', type: 'select', opts: ['护理床', '轮椅', '移位搬运', '防褥垫', '呼吸氧疗', '康复训练', '生活辅具', '洗浴护理', '智能监测'].map(x => [x, x]), value: d?.cat || '护理床' },
      { key: 'brand', label: '品牌', value: d?.brand || '' },
      { key: 'spec', label: '规格型号', value: d?.spec || '' },
      { key: 'inCatalog', label: '医保目录标识', type: 'checkbox', value: d ? d.inCatalog : true, hint: '勾选=纳入结算目录，可按政策比例基金支付' },
      { key: 'dailyRent', label: '目录日租金（元/日）', type: 'num', req: true, value: d?.dailyRent ?? 8, rule: v => (v > 0 ? true : '需大于 0') },
      { key: 'dep', label: '押金（元）', type: 'num', req: true, value: d?.dep ?? s.settings.depositPerUnit },
      { key: 'status', label: '状态', type: 'select', opts: [['ON', '在架出租'], ['OFF', '停租']], value: d?.status || 'ON' },
      { key: 'note', label: '备注', span2: true, value: d?.note || '' },
    ]);
    modal({
      title: d ? '编辑 SKU · ' + d.id : '新增设备 SKU', width: 'wide', body: f,
      actions: [{ label: '取消' }, {
        label: '保存', style: 'primary', fn: () => {
          const v = f.getValues(); if (!v) return false;
          v.inCatalog = !!v.inCatalog;
          if (v.inCatalog && +v.dailyRent > +s.settings.catalogRentCap) {
            toast('提示：目录内日租金超协议上限 ¥' + s.settings.catalogRentCap + '，仍可保存但列表将标红', true);
          }
          store.upsertDevice({ ...v, id: d?.id });
          toast(d ? '已更新 ' + v.name : '已新增 SKU：' + v.name); refresh();
        },
      }],
    });
  }
  refresh();
}
function catBars(s) {
  const cats = {};
  for (const o of s.orders.filter(o => o.status === 'ACTIVE')) for (const l of o.lines) cats[l.spuName] = (cats[l.spuName] || 0) + l.qty;
  const tops = Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const mx = Math.max(...tops.map(x => x[1]), 1);
  return h('div', {}, tops.map(([n, v]) => h('div', { class: 'prow' },
    h('span', { class: 'pn' }, n),
    h('div', { class: 'progress' }, h('i', { style: { width: Math.round(v / mx * 100) + '%' } })),
    h('span', { class: 'pv num' }, v + ' 台'))));
}
function topRent(s) {
  const agg = {};
  for (const o of s.orders.filter(o => o.status === 'ACTIVE')) for (const l of o.lines) agg[l.spuId] = (agg[l.spuId] || 0) + l.qty;
  return s.devices.map(d => [d, agg[d.id] || 0]).sort((a, b) => b[1] - a[1]).slice(0, 5);
}
