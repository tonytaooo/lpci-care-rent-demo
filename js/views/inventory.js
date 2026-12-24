/* views/inventory.js · 库存与仓库（PRD F-5） */
import * as store from '../store.js';
import { h, clear, chip, dataTable, toast, modal, form, fmtMoney, fmtInt, pageHead, note } from '../ui.js';
import { ASSET_STATES } from '../domain.js';

export function render(host, params) {
  const s = store.state();
  let wh = '', spuF = '', stF = '', q = params.q || '', pageTab = params.tab || 'spu';
  const box = h('div'); host.append(box);
  const canIn = ['warehouse', 'director'].includes(store.role());
  const refresh = () => {
    clear(box);
    const total = s.assets.length;
    const cnt = k => s.assets.filter(a => a.state === k).length;
    box.append(pageHead({
      title: '库存与仓库', eyebrow: '资产财务 · 三级台账',
      sub: fmtInt(total) + ' 台在册 · 在库 ' + cnt('IN') + ' · 在租 ' + cnt('RENT') + ' · 维修 ' + cnt('FIX') + ' · 消毒 ' + cnt('CLEAN') + (cnt('SCRAP') ? ' · 报废 ' + cnt('SCRAP') : ''),
      actions: canIn ? [h('button', { class: 'btn primary', onclick: () => stockInForm() }, '+ 设备入库')] : [],
    }));
    box.append(h('div', { class: 'tabs' },
      [['spu', 'SKU 汇总'], ['sn', 'SN 序列台账'], ['move', '出入库流水']].map(([k, n]) => h('button', { class: pageTab === k ? 'on' : '', onclick: () => { pageTab = k; refresh(); } }, n))));
    const filters = h('div', { class: 'filters' });
    ['', 'W1', 'W2', 'W3'].forEach(k => filters.append(h('button', { class: 'f-chip' + (wh === k ? ' on' : ''), onclick: () => { wh = k; refresh(); } }, k === '' ? '全部仓库' : s.warehouses.find(w => w.id === k).name)));
    Object.keys(ASSET_STATES).forEach(k => filters.append(h('button', { class: 'f-chip' + (stF === k ? ' on' : ''), onclick: () => { stF = stF === k ? '' : k; refresh(); } }, ASSET_STATES[k].label)));
    const inp = h('input', { class: 'q', placeholder: 'SN / 品名 检索', value: q });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { q = inp.value.trim(); refresh(); } });
    filters.append(inp);
    const lowN = s.devices.filter(d => d.status === 'ON' && store.stockAgg(d.id).IN <= 2).length;
    if (lowN) filters.append(h('span', { class: 'sum' }, '低库存品类 ', h('b', {}, String(lowN))));
    box.append(filters);
    if (lowN) box.append(note('', '提示：' + lowN + ' 个品类在库 ≤2 台（阈值 F-5.4），建议与厂商排补货或回收转化。'));

    if (pageTab === 'spu') {
      let rows = s.devices.slice();
      if (q) rows = rows.filter(d => (d.name + d.code + d.id).toLowerCase().includes(q.toLowerCase()));
      box.append(dataTable({
        rows,
        cols: [
          { key: 'id', label: 'SKU', render: d => h('span', {}, h('b', { class: 'num pk' }, d.id), h('span', { class: 'sub' }, d.name)) },
          { key: 'cat', label: '品类', render: d => h('span', {}, d.cat, d.inCatalog ? h('span', { class: 'sub' }, '目录内') : h('span', { class: 'sub' }, '自费')) },
          ...['IN', 'RENT', 'FIX', 'CLEAN', 'SCRAP'].map(k => ({ key: k, label: ASSET_STATES[k].label, align: 'right', sortable: true, sortVal: d => store.stockAgg(d.id)[k], render: d => { const v = store.stockAgg(d.id)[k]; return h(k === 'IN' ? 'b' : 'span', { class: 'num' + (k === 'IN' && v <= 2 ? '' : ''), style: k === 'IN' && v <= 2 ? { color: 'var(--bad)' } : {} }, v || '·'); } })),
          { key: 'rate', label: '可租率', align: 'right', sortable: true, sortVal: d => { const qy = store.stockAgg(d.id); return qy.TOTAL ? qy.IN / qy.TOTAL : 0; }, render: d => { const qy = store.stockAgg(d.id); const p = qy.TOTAL ? Math.round(qy.IN / qy.TOTAL * 100) : 0; return h('span', { class: 'num' }, p + '%'); } },
          {
            key: 'wh', label: '分仓', render: d => {
              const per = {};
              for (const a of store.assetsFor(d.id)) { const k = a.whId + a.state; per[a.whId] = (per[a.whId] || []).concat([a.state]); }
              return h('span', { class: 'num', style: { fontSize: '11.5px', color: 'var(--muted)' } },
                s.warehouses.map(w => w.id.slice(1) + ':' + store.assetsFor(d.id, w.id).length).join(' · '));
            },
          },
        ],
        empty: '无 SKU',
        onRow: d => { pageTab = 'sn'; spuF = d.id; q = d.id; refresh(); },
      }));
    }
    if (pageTab === 'sn') {
      let rows = s.assets.slice();
      if (wh) rows = rows.filter(a => a.whId === wh);
      if (stF) rows = rows.filter(a => a.state === stF);
      if (q) rows = rows.filter(a => (a.id + (store.device(a.spuId)?.name || '')).toLowerCase().includes(q.toLowerCase()));
      rows.sort((a, b) => a.id.localeCompare(b.id));
      box.append(dataTable({
        rows, pageSize: 30,
        cols: [
          { key: 'id', label: '序列号 SN', render: a => h('span', {}, h('b', { class: 'num pk' }, a.id), h('span', { class: 'sub' }, store.device(a.spuId)?.name)) },
          { key: 'wh', label: '所在仓库', render: a => s.warehouses.find(w => w.id === (a.state === 'RENT' ? '' : a.whId))?.name || '随租约在外' },
          { key: 'st', label: '状态', render: a => chip(ASSET_STATES, a.state) },
          { key: 'ord', label: '关联租约', render: a => a.orderId ? h('a', { href: '#/orders?open=' + a.orderId, class: 'num pk' }, a.orderId) : h('span', { style: { color: 'var(--muted)' } }, '—') },
          { key: 'up', label: '更新', align: 'right', render: a => h('span', { class: 'num sub-x' }, a.updatedAt) },
        ],
        empty: '无匹配设备',
      }));
    }
    if (pageTab === 'move') {
      let rows = s.stockMoves.slice().sort((a, b) => b.ts.localeCompare(a.ts));
      if (wh) rows = rows.filter(m => m.whId === wh);
      if (q) rows = rows.filter(m => m.sn.toLowerCase().includes(q.toLowerCase()) || (m.orderId || '').toLowerCase().includes(q.toLowerCase()));
      box.append(dataTable({
        rows, pageSize: 30,
        cols: [
          { key: 'ts', label: '时间', sortable: true, render: m => h('span', { class: 'num' }, m.ts) },
          { key: 'kind', label: '方向', render: m => h('span', { class: 'chip ' + (m.kind === 'OUT' ? 'amber' : 'green') }, m.kind === 'OUT' ? '出库 →' : '← 入库') },
          { key: 'sn', label: 'SN', render: m => h('b', { class: 'num pk' }, m.sn) },
          { key: 'spu', label: '设备', render: m => store.device(m.spuId)?.name || m.spuId },
          { key: 'ord', label: '租约', render: m => m.orderId ? h('a', { class: 'num', href: '#/orders?open=' + m.orderId }, m.orderId) : '—' },
          { key: 'wh', label: '仓库', render: m => s.warehouses.find(w => w.id === m.whId)?.name || m.whId },
          { key: 'who', label: '经手', render: m => h('span', {}, m.who, h('span', { class: 'sub' }, m.memo)) },
        ],
        empty: '暂无出入库流水',
      }));
    }
  };
  function stockInForm() {
    const f = form([
      { key: 'spuId', label: '设备 SKU', type: 'select', opts: s.devices.map(d => [d.id, d.id + ' · ' + d.name + '（' + d.cat + '）']), req: true },
      { key: 'whId', label: '入库仓库', type: 'select', opts: s.warehouses.map(w => [w.id, w.name]), value: 'W1', req: true },
      { key: 'count', label: '入库台数', type: 'num', req: true, value: 2, rule: v => (+v >= 1 && +v <= 50) || '1-50 台' },
    ]);
    modal({ title: '办理设备入库', sub: '生成 SN 台账与入库流水（F-5.2）', body: f, actions: [{ label: '取消' }, { label: '确认入库', style: 'primary', fn: () => { const v = f.getValues(); if (!v) return false; const r = store.stockIn(Number.isNaN(+v.spuId) ? v.spuId : v.spuId, v.whId, +v.count); if (!r.ok) { toast(r.why, true); return false; } toast(v.count + ' 台入库完成，SN 已生成'); refresh(); } }] });
  }
  refresh();
}
