/* views/services.js · 服务工单（PRD F-7） */
import * as store from '../store.js';
import { h, clear, chip, dataTable, toast, modal, form, fmtInt, pageHead, note } from '../ui.js';
import { WO_KINDS, WO_STATUS } from '../domain.js';
import * as C from '../calc.js';

export function render(host, params) {
  const s = store.state();
  let kind = params.kind || '', st = params.status || 'OPEN';
  const canDo = ['warehouse', 'director', 'service'].includes(store.role());
  const box = h('div'); host.append(box);
  const refresh = () => {
    clear(box);
    const openWo = s.workOrders.filter(w => w.status !== 'DONE');
    const todayDue = openWo.filter(w => (w.slot || '').startsWith(C.TODAY));
    box.append(pageHead({
      title: '服务工单', eyebrow: '租约中心 · 现场作业',
      sub: '在办 ' + fmtInt(openWo.length) + ' · 今日应上门 ' + fmtInt(todayDue.length) + ' · 配送/回收/消毒办结将联动租约状态机',
    }));
    box.append(h('div', { class: 'grid4', style: { marginBottom: '14px' } },
      ...Object.entries(WO_KINDS).map(([k, v]) => {
        const n = s.workOrders.filter(w => w.kind === k && w.status !== 'DONE').length;
        const t = s.workOrders.filter(w => w.kind === k).length;
        return h('div', { class: 'card', style: { padding: '10px 14px', cursor: 'pointer', borderColor: kind === k ? 'var(--brand)' : '' }, onclick: () => { kind = kind === k ? '' : k; refresh(); } },
          h('div', { style: { fontSize: '12.5px', color: 'var(--text-2)' } }, v.label), h('b', { class: 'num', style: { fontSize: '22px', color: n ? 'var(--acc)' : 'var(--brand)' } }, n),
          h('span', { style: { fontSize: '11.5px', color: 'var(--muted)', marginLeft: '6px' } }, '/ 累计 ' + t));
      })));
    const filters = h('div', { class: 'filters' });
    [['OPEN', '未办结'], ['DONE', '已办结'], ['', '全部']].forEach(([k, n]) => filters.append(h('button', { class: 'f-chip' + (st === k ? ' on' : ''), onclick: () => { st = k; refresh(); } }, n)));
    if (kind) filters.append(h('button', { class: 'f-chip on', onclick: () => { kind = ''; refresh(); } }, WO_KINDS[kind].label + ' ×'));
    box.append(filters);
    let rows = s.workOrders.slice();
    if (kind) rows = rows.filter(w => w.kind === kind);
    if (st === 'OPEN') rows = rows.filter(w => w.status !== 'DONE');
    if (st === 'DONE') rows = rows.filter(w => w.status === 'DONE');
    rows.sort((a, b) => (a.status === b.status ? (a.slot > b.slot ? 1 : -1) : a.status === 'DONE' ? 1 : -1));
    box.append(dataTable({
      rows, onRow: w => detail(w),
      cols: [
        { key: 'id', label: '工单号 / 类型', render: w => h('span', {}, h('b', { class: 'num pk' }, w.id), h('span', { class: 'sub' }, (WO_KINDS[w.kind] || {}).label || w.kind)) },
        { key: 'ord', label: '租约 / 老人', render: w => { const r = store.resident(w.residentId); return h('span', {}, h('a', { class: 'num pk', href: '#/orders?open=' + w.orderId, onclick: e => e.stopPropagation() }, w.orderId), h('span', { class: 'sub' }, (r?.name || '') + ' · ' + w.addr.slice(0, 14) + '…')); } },
        { key: 'slot', label: '预约窗口', render: w => { const late = w.status !== 'DONE' && (w.slot || '') < C.TODAY; const today = (w.slot || '').startsWith(C.TODAY); return h('span', {}, h('span', { class: 'num' }, w.slot), late ? h('span', { class: 'chip red', style: { marginLeft: '6px' } }, '超时') : today ? h('span', { class: 'chip amber', style: { marginLeft: '6px' } }, '今日') : null); } },
        { key: 'asn', label: '指派', render: w => h('span', {}, w.assignee, h('span', { class: 'sub' }, w.createdAt)) },
        { key: 'st', label: '状态', render: w => chip(WO_STATUS, w.status) },
        { key: 'ops', label: '现场动作', align: 'right', render: w => h('span', { class: 'acts' },
          w.status === 'PENDING' && canDo ? h('button', { class: 'btn sm ghost', onclick: e => { e.stopPropagation(); store.woAccept(w.id); toast('已接单 · ' + w.id); refresh(); } }, '接单') : null,
          w.status !== 'DONE' && canDo ? h('button', { class: 'btn sm primary', onclick: e => { e.stopPropagation(); finishForm(w); } }, '办结') : null,
          (w.kind === 'DELIVER' || w.kind === 'RECOVER' || w.kind === 'CLEAN') && w.status !== 'DONE' ? h('span', { class: 'chip teal', title: '办结后租约自动流转' }, '联动租约') : null) },
      ],
      empty: st === 'OPEN' ? '没有未办结工单——现场侧暂无欠账' : '暂无工单',
    }));
  };
  function finishForm(w) {
    const def = { DELIVER: '安装调试完成，家属现场签字确认', REPAIR: '故障排除：更换备件', RECOVER: '设备回收验收合格', CLEAN: '清洗消毒 + 检测合格', CHECK: '巡检正常，无隐患' }[w.kind] || '';
    const f = form([
      { key: 'report', label: '回执记录', type: 'textarea', req: true, value: w.report || def },
      w.kind === 'REPAIR' ? { key: 'fee', label: '保内/保外', type: 'select', opts: [['保内免费', '保内免费（厂家承担）'], ['保外自费', '保外自费（另行计费）']] } : null,
    ].filter(Boolean));
    modal({
      title: '办结工单 · ' + w.id, sub: WO_KINDS[w.kind].label + ' → ' + w.orderId,
      body: h('div', {},
        (w.kind === 'DELIVER' || w.kind === 'RECOVER' || w.kind === 'CLEAN') ? note('info', '办结将自动推进关联租约状态（' + { DELIVER: '待配送 → 租用中', RECOVER: '生成回收验收与消毒工单', CLEAN: '设备回库' }[w.kind] + '）。') : null, f),
      actions: [{ label: '取消' }, { label: '确认办结', style: 'primary', fn: () => { const v = f.getValues(); if (!v) return false; const r = store.woDone(w.id, v.report); if (!r.ok) { toast(r.why, true); return false; } toast('工单办结，租约「' + w.orderId + '」已联动'); refresh(); } }],
    });
  }
  function detail(w) {
    modal({
      title: '工单 ' + w.id, sub: WO_KINDS[w.kind].label,
      body: h('div', {},
        h('div', { class: 'dl' },
          h('dt', {}, '关联租约'), h('dd', {}, h('a', { href: '#/orders?open=' + w.orderId }, w.orderId)),
          h('dt', {}, '上门地址'), h('dd', {}, w.addr),
          h('dt', {}, '联系人'), h('dd', {}, w.contactName + ' · ' + w.contactPhone),
          h('dt', {}, '设备'), h('dd', { class: 'num' }, (w.sns || []).join(' / ') || '按租约行项'),
          h('dt', {}, '时间窗'), h('dd', { class: 'num' }, w.slot),
          h('dt', {}, '状态'), h('dd', {}, chip(WO_STATUS, w.status)),
          w.report ? h('dt', {}, '回执') : null, w.report ? h('dd', {}, w.report) : null)),
      actions: [{ label: '关闭' }],
    });
  }
  refresh();
}
