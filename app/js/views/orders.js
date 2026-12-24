/* views/orders.js · 租约管理（PRD F-6）：状态机列表操作、详情抽屉、新建向导 */
import * as store from '../store.js';
import { h, clear, chip, dataTable, kpi, toast, modal, confirmDlg, drawer, form, fmtMoney, pageHead, note, trackStepper, miniTrack, timeline, progress } from '../ui.js';
import { STATES, ACTIONS, BENEFIT, WO_KINDS, WO_STATUS, INV_STATUS, actionsFor, TRANSITIONS, ROLES } from '../domain.js';
import * as C from '../calc.js';
import { TODAY } from '../calc.js';

const LV = ['基本正常', '轻度', '中度', '重度Ⅰ', '重度Ⅱ', '重度Ⅲ'];
const roleCN = k => (ROLES.find(r => r.key === k) || {}).name || k;
const monthEst = o => { const m = C.periodSplit(o.lines, 30, o.snap); return m; };

export function render(host, params) {
  const s = store.state();
  let q = params.q || '', stF = params.status || 'ALL';
  const box = h('div');
  host.append(box);

  const doAct = (id, key) => act(id, key, refresh);
  const refresh = () => {
    const role = store.role();
    const counts = { ALL: s.orders.length };
    s.orders.forEach(o => counts[o.status] = (counts[o.status] || 0) + 1);
    clear(box);
    box.append(pageHead({
      title: '租约管理', eyebrow: '租约中心 · 状态机',
      sub: '动作受「当前角色 × 租约状态」双重约束，全部留痕',
      actions: role !== 'auditor' ? [h('button', { class: 'btn primary', onclick: () => newOrderWizard(refresh) }, '+ 新建租约')] : [],
    }));
    const filters = h('div', { class: 'filters' });
    ['ALL', ...Object.keys(STATES)].forEach(k => filters.append(h('button', {
      class: 'f-chip' + (stF === k ? ' on' : ''), onclick: () => { stF = k; refresh(); },
    }, k === 'ALL' ? '全部' : STATES[k].label, h('span', { class: 'n' }, String(counts[k] || 0)))));
    const inp = h('input', { class: 'q', placeholder: '租约号 / 老人姓名 / 手机号', value: q });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { q = inp.value.trim(); refresh(); } });
    inp.closest; filters.append(inp);
    const lateN = s.orders.filter(o => o.status === 'ACTIVE' && C.dayDiff(TODAY, o.end) <= 14).length;
    filters.append(h('span', { class: 'sum' }, lateN ? '14 天内到期 ' + h('b', {}, String(lateN)).textContent + ' 单——建议客服安排续租外呼' : '近 14 天无到期租约'));
    box.append(filters);

    let rows = s.orders.slice();
    if (stF !== 'ALL') rows = rows.filter(o => o.status === stF);
    if (q) rows = rows.filter(o => {
      const r = store.resident(o.residentId);
      return o.id.toLowerCase().includes(q.toLowerCase()) || (r && (r.name.includes(q) || r.phone.includes(q)));
    });
    rows.sort((a, b) => (b.events.at(-1)?.ts || b.createdAt).localeCompare(a.events.at(-1)?.ts || a.createdAt));

    const cols = [
      { key: 'id', label: '租约号', sortable: true, render: o => h('span', {}, h('b', { class: 'num pk' }, o.id), h('span', { class: 'sub' }, o.createdAt + ' · ' + o.createdBy)) },
      {
        key: 'res', label: '参保老人', sortVal: o => store.resident(o.residentId)?.name || '', render: o => {
          const r = store.resident(o.residentId) || {};
          return h('span', {}, h('b', {}, r.name || '?'), h('span', { class: 'sub' },
            (r.street || '') + ' · 待遇' + (BENEFIT[r.benefit]?.label || r.benefit) + ' · ' + (r.careLevel != null ? '失能' + LV[r.careLevel] : '未评估')));
        },
      },
      {
        key: 'dev', label: '设备明细', render: o => h('span', {},
          o.lines.map(l => l.spuName + '×' + l.qty).join('、'),
          h('span', { class: 'sub' }, (o.lines.some(l => !l.inCatalog) ? '含目录外自费' : '全目录内') + ' · ' + (o.lines.flatMap(l => l.snIds).length ? '已配 ' + o.lines.flatMap(l => l.snIds).length + ' 台' : '未配机'))),
      },
      {
        key: 'term', label: '租期', render: o => {
          const left = C.dayDiff(TODAY, o.end);
          return h('span', { class: 'num' }, o.start + ' ~ ' + o.end,
            o.status === 'ACTIVE' ? h('span', { class: 'sub', style: { color: left <= 14 ? 'var(--acc)' : '' } }, '剩余 ' + Math.max(0, left) + ' 天' + (o.renewCount ? ' · 已续' + o.renewCount + '期' : '')) : h('span', { class: 'sub' }, o.months + ' 个月'));
        },
      },
      {
        key: 'fee', label: '月租·拆分', align: 'right', sortable: true, sortVal: o => monthEst(o).total, render: o => {
          const m = monthEst(o);
          return h('span', { class: 'num' }, fmtMoney(m.total), h('span', { class: 'sub' }, '基金 ' + fmtMoney(m.fund) + ' / 自付 ' + fmtMoney(m.self)));
        },
      },
      { key: 'status', label: '状态', render: o => h('span', {}, chip(STATES, o.status), h('span', { style: { marginLeft: '6px' } }, miniTrack(STATES[o.status].stage))) },
      {
        key: 'act', label: '快捷动作', align: 'right', render: o => {
          const acts = actionsFor(o.status, store.role()).slice(0, 2);
          if (!acts.length) return h('span', { style: { color: 'var(--muted)', fontSize: '12px' } }, ['COMPLETED', 'CANCELLED'].includes(o.status) ? '—终态' : '等待他岗');
          return h('span', { class: 'acts' }, acts.map(a => h('button', { class: 'btn sm ' + a.style, onclick: e => { e.stopPropagation(); doAct(o.id, a.key); } }, a.label)));
        },
      },
    ];
    box.append(dataTable({
      cols, rows,
      empty: q || stF !== 'ALL' ? '当前筛选无租约。可清空筛选，或点击右上角「新建租约」受理申请。' : '还没有租约，点击右上角「新建租约」开始。',
      onRow: o => openDetail(o.id, refresh),
    }));
    if (params.open) { const t = params.open; delete params.open; setTimeout(() => openDetail(t, refresh), 30); }
  };
  refresh();
}

/* ---------- 动作 ---------- */
async function act(orderId, key, after) {
  const o = store.order(orderId); if (!o) return;
  const label = ACTIONS[key]?.label || key;
  if (key === 'REQUEST_RETURN') return returnForm(o, after);
  if (key === 'RENEW') return renewForm(o, after);
  if (key === 'PASS_ASSESS') return passAssessFlow(o, after);
  if (key === 'SIGN') return signFlow(o, after);
  if (key === 'FINAL_SETTLE') return settleFlow(o, after);
  const tips = {
    REVIEW_OK: '确认目录内外拆分、数量、租期无误后，推进至主任复核。',
    REVIEW_BACK: '退回客服补件，租约回到「待初审」。请填写退回原因。',
    APPROVE: '复核通过后，签约时即锁定费率快照。',
    DELIVER_DONE: '确认设备已送达安装：生成出库流水、当月开始计租。',
    CANCEL: '取消后不可恢复；已分配序列号回库、押金标记退回。',
    RECOVER_DONE: '确认已完成上门回收与设备验收。',
    CLEAN_DONE: '确认清洗消毒与检验合格，设备转回在库。',
    UNDO_RETURN: '撤回退租申请，租约恢复「租用中」，未完成的回收/消毒工单终止。',
  };
  if (key === 'REVIEW_BACK') return backForm(o, after);
  if (!(await confirmDlg(label + ' · ' + o.id, tips[key] || '该操作将写入租约流转与审计日志。'))) return;
  const r = store.runAction(orderId, key, {});
  if (!r.ok) { toast(r.why, true); return; }
  toast(label + ' 完成 · ' + o.id + ' → 「' + STATES[o.status].label + '」');
  after && after();
}
function backForm(o, after) {
  const f = form([{ key: 'memo', label: '退回原因', req: true, placeholder: '例：押金凭证缺失 / 地址不详' }]);
  modal({ title: '退回初审 · ' + o.id, body: f, actions: [{ label: '取消' }, { label: '确认退回', style: 'primary', fn: () => { const v = f.getValues(); if (!v) return false; const r = store.runAction(o.id, 'REVIEW_BACK', { memo: v.memo }); if (!r.ok) { toast(r.why, true); return false; } toast('已退回客服补件'); after && after(); } }] });
}
function returnForm(o, after) {
  const f = form([
    { key: 'reason', label: '退租原因', type: 'select', req: true, opts: [['康复出院不再需要', '康复出院不再需要'], ['迁往子女住址', '迁往子女住址'], ['设备不适配，更换品类', '设备不适配（换品类）'], ['照护方式转机构', '照护方式转机构']], span2: true },
    { key: 'recoverAt', label: '预约上门回收日', type: 'date', value: C.addDays(TODAY, 1), req: true, rule: v => (v >= TODAY ? true : '不得早于今天') },
    { key: 'memo', label: '备注', placeholder: '例：需先撤护理床再换轮椅' },
  ]);
  modal({
    title: '受理退租 · ' + o.id, body: f,
    actions: [{ label: '取消', style: 'ghost' }, {
      label: '确认受理并派回收工单', style: 'primary', fn: () => {
        const v = f.getValues(); if (!v) return false;
        const r = store.runAction(o.id, 'REQUEST_RETURN', { reason: v.reason, memo: '预约回收 ' + v.recoverAt + (v.memo ? ' · ' + v.memo : '') });
        if (!r.ok) { toast(r.why, true); return false; }
        store.newWo('RECOVER', o.id, v.recoverAt + ' 13:30-15:30');
        toast('退租已受理，回收工单已派发'); after && after();
      },
    }],
  });
}
function renewForm(o, after) {
  const f = form([
    { key: 'months', label: '续租期数', type: 'select', value: String(o.months), opts: [[o.months, '延续原租期 ' + o.months + ' 个月'], [3, '续 3 个月'], [6, '续 6 个月'], [12, '续 12 个月']] },
    { key: 'memo', label: '申请来源', placeholder: '家属电话 / 社工跟进' },
  ]);
  modal({
    title: '续租 · ' + o.id, sub: '当前租期至 ' + o.end, body: f,
    actions: [{ label: '取消', style: 'ghost' }, { label: '确认续租', style: 'amber', fn: () => { const v = f.getValues(); if (!v) return false; const r = store.runAction(o.id, 'RENEW', { months: +v.months, memo: v.memo }); if (!r.ok) { toast(r.why, true); return false; } toast('租期顺延，累计续租 ' + store.order(o.id).renewCount + ' 期'); after && after(); } }],
  });
}
function passAssessFlow(o, after) {
  const a = store.validAssessment(o.residentId);
  if (!a) {
    const r = store.resident(o.residentId);
    modal({
      title: '合规拦截 · 缺少有效评估',
      body: h('div', {},
        note('bad', '老人「' + r.name + '」没有 ' + store.state().settings.assessValidDays + ' 天内合格失能评估结论。无评估不签约（合规红线，PRD §2）。'),
        h('p', { style: { fontSize: '12.5px', color: 'var(--text-2)' } }, '处理：请评估师在「失能评估」页出具结论；本租约将继续停留在「待评估」。')),
      actions: [{ label: '去出具评估单', style: 'primary', fn: () => { location.hash = '#/assessments?new=' + o.residentId; } }, { label: '知道了', style: 'ghost' }],
    });
    return;
  }
  confirmDlg('采纳评估结论 · ' + o.id, '依据 ' + a.id + '（' + a.date + '）：' + a.conclusion + '，有效期至 ' + a.validUntil + '。推进至「待初审」。').then(ok => {
    if (!ok) return;
    const r = store.runAction(o.id, 'PASS_ASSESS', { memo: a.id + ' · ' + a.conclusion });
    if (!r.ok) return toast(r.why, true);
    toast('评估结论已采纳，进入「待初审」'); after && after();
  });
}
function signFlow(o, after) {
  const s = store.state();
  const r = store.resident(o.residentId);
  const a = store.validAssessment(o.residentId);
  const rem = Math.max(0, s.settings.fundYearCap - r.fundUsedYear);
  modal({
    title: '签约确认 · ' + o.id, width: 'wide',
    body: h('div', {},
      note('info', '签约将原子完成三件事：分配设备序列号（快照库存）、登记押金 ' + fmtMoney(o.deposit) + ' 已收、生成配送工单，并锁定参数快照（基金 ' + Math.round(s.settings.payRatio * 100) + '% · 日限 ¥' + s.settings.fundDailyCap + '）。此后参数调整不影响本单（F-6.3）。'),
      !a ? note('bad', '合规拦截：评估缺失或已过期，不可签约。') : null,
      rem < monthEst(o).fund ? note('warn', '老人年度基金额度仅剩 ' + fmtMoney(rem) + '，约 ' + Math.max(1, Math.floor(rem / monthEst(o).fund)) + ' 个月后超额部分将自动转自费。') : null,
      h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl money-tbl' },
        h('thead', {}, h('tr', {}, ['设备', '数量', '可分配合约 SN', '月租（30d）'].map(x => h('th', {}, x)))),
        h('tbody', {}, o.lines.map(l => {
          const q = store.stockAgg(l.spuId);
          const sp = C.periodSplit([l], 30, s.settings);
          return h('tr', {}, h('td', {}, l.spuName + (l.inCatalog ? '' : '（自费）')), h('td', { class: 'num' }, '×' + l.qty),
            h('td', { class: 'num' }, q.IN + ' 台在库' + (q.IN < l.qty ? ' ✕不足' : ' ✓')), h('td', { class: 'r num' }, fmtMoney(sp.total)));
        })))))
    ,
    actions: [{ label: '取消', style: 'ghost' }, { label: '确认签约', style: 'primary', fn: () => { const r2 = store.runAction(o.id, 'SIGN', {}); if (!r2.ok) { toast(r2.why, true); return false; } toast('签约完成 · 设备已分配 · 配送工单已排'); after && after(); } }],
  });
}
async function settleFlow(o, after) {
  const fees = store.orderFees(o);
  if (fees.unpaid.length) { toast('仍有 ' + fees.unpaid.length + ' 笔账单未核销——请先在「计费结算」收清', true); return; }
  if (!(await confirmDlg('末账核销·结单 · ' + o.id, '确认设备回收与消毒闭环后结单：押金 ¥' + o.deposit + ' 标记原路退回，租约进入终态「已完成」，设备 SN 转回在库。'))) return;
  const r = store.runAction(o.id, 'FINAL_SETTLE', {});
  if (!r.ok) return toast(r.why, true);
  toast('租约已结单'); after && after();
}

/* ---------- 详情抽屉 ---------- */
export function openDetail(orderId, backRefresh) {
  const s = store.state();
  const body = h('div'), foot = h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', width: '100%' } });
  let tab = '概要', closed = false;
  const off = store.subscribe(() => { if (!closed) paint(); });
  const dw = drawer({ title: '', sub: '', body, footer: foot, onClose: () => { closed = true; off(); } });
  function paintTitle(o) {
    const r = store.resident(o.residentId);
    dw.el.querySelector('.dw-title').replaceChildren(r.name + ' · ' + o.id, ' ', chip(STATES, o.status));
    dw.el.querySelector('.eyebrow').textContent = '租期 ' + o.start + ' ~ ' + o.end + ' · 受理 ' + o.createdBy + ' · ' + r.street;
  }
  function paint() {
    const o = store.order(orderId); if (!o) return;
    paintTitle(o);
    const tabbar = h('div', { class: 'tabs' }, ['概要', '费用', '工单', '流转', '日志'].map(t => h('button', {
      class: t === tab ? 'on' : '', onclick: () => { tab = t; paint(); },
    }, t, t === '工单' ? h('span', { class: 'n' }, String(store.wosOf(o.id).length)) : null, t === '日志' ? h('span', { class: 'n' }, String(o.events.length)) : null)));
    clear(body).append(
      trackStepper(Math.max(0, Math.floor(STATES[o.status].stage)), o.status === 'CANCELLED'),
      h('div', { style: { height: '10px' } }), tabbar, tabBody(o));
    paintFoot(o);
  }
  function tabBody(o, t) {
    const cur = store.state();
    const r = store.resident(o.residentId);
    if (t === '概要') {
      const a = store.validAssessment(o.residentId);
      const lastA = store.latestAssessment(o.residentId);
      return h('div', {},
        a ? note('info', '有效评估 ' + a.id + '（' + a.date + '，' + a.assessorName + '）：' + a.conclusion + ' · 至 ' + a.validUntil) :
          lastA ? note('bad', '评估状态异常：' + (lastA.result === 'QUALIFIED' ? '已于 ' + lastA.validUntil + ' 过期' : '结论「' + lastA.conclusion + '」' + (lastA.result === 'SELF_ONLY' ? '仅可自费租赁' : '不符合准入')) + '——签约将被拦截，需复评。') :
            note('bad', '尚无评估记录：租约停留在「待评估」。'),
        h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, '设备行项与拆分')),
          h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl money-tbl' },
            h('thead', {}, h('tr', {}, ['设备', '计价', '数量 / 序列号', '台日租', '基金日付', '自付日付'].map(x => h('th', {}, x)))),
            h('tbody', {}, o.lines.map(l => {
              const sp = store.device(l.spuId);
              const split = C.splitDay(l.dailyRent, l.inCatalog, o.snap);
              return h('tr', {},
                h('td', {}, h('b', {}, l.spuName), h('span', { class: 'sub' }, (sp?.brand || '') + ' ' + (sp?.spec || ''))),
                h('td', {}, l.inCatalog ? h('span', { class: 'chip teal' }, '目录内') : h('span', { class: 'chip orange' }, '目录外')),
                h('td', { class: 'num' }, '×' + l.qty, h('span', { class: 'sub' }, l.snIds.length ? l.snIds.join(' / ') : '待签约分配')),
                h('td', { class: 'r num' }, fmtMoney(l.dailyRent)),
                h('td', { class: 'r num' }, fmtMoney(split.fund)),
                h('td', { class: 'r num' }, fmtMoney(split.self)));
            }))))),
        h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, '参保人与额度')),
          (() => {
            const p = r.fundUsedYear / cur.settings.fundYearCap;
            return h('div', {},
              h('div', { class: 'prow' }, h('span', { class: 'pn' }, '年度基金额度'), progress(p), h('span', { class: 'pv num' }, fmtMoney(r.fundUsedYear) + ' / ' + fmtMoney(cur.settings.fundYearCap))),
              h('div', { class: 'dl', style: { marginTop: '10px' } },
                h('dt', {}, '待遇号'), h('dd', { class: 'num' }, r.ltciNo + ' · ' + (BENEFIT[r.benefit]?.label || r.benefit)),
                h('dt', {}, '失能等级'), h('dd', {}, r.careLevel != null ? LV[r.careLevel] : '未评估'),
                h('dt', {}, '监护人'), h('dd', {}, r.guardianName + '（' + r.guardianRel + '）· ' + r.guardianPhone),
                h('dt', {}, '地址'), h('dd', {}, r.address)));
          })()),
        o.returnReason ? note('', '退租原因：' + o.returnReason) : null);
    }
    if (t === '费用') {
      const f = store.orderFees(o);
      const bodyRows = f.inv.length
        ? f.inv.map(v => h('tr', {},
          h('td', { class: 'num' }, v.period),
          h('td', { class: 'num' }, v.days),
          h('td', { class: 'r num' }, fmtMoney(v.total)),
          h('td', { class: 'r num' }, fmtMoney(v.fund)),
          h('td', { class: 'r num' }, fmtMoney(v.self)),
          h('td', { class: 'num' }, v.due + (v.paidAt ? ' ✓' + v.paidAt.slice(5) : ''), v.capApplied ? h('span', { class: 'chip amber', title: '触发日/年限限额拆分', style: { marginLeft: '4px' } }, '限额') : null),
          h('td', {}, chip(INV_STATUS, v.status))))
        : [h('tr', {}, h('td', { colspan: 7 }, h('div', { class: 'empty' }, '尚未产生账单（未起租或已取消）')))];
      const invTbl = h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, ['账期', '天数', '总额', '基金', '自付', '还款日', '状态'].map(x => h('th', {}, x)))),
        h('tbody', {}, bodyRows)));
      return h('div', {},
        h('div', { class: 'kpis', style: { gridTemplateColumns: 'repeat(3,1fr)' } },
          kpi('累计应结', fmtMoney(f.total), '基金 ' + fmtMoney(f.fund) + ' · 自付 ' + fmtMoney(f.self)),
          kpi('本期应计未出', fmtMoney(f.acc.total), f.acc.days + ' 天累计', 'warn'),
          kpi('押金', fmtMoney(o.deposit), o.depositReturned ? '已退回' : o.depositPaid ? '在押' : '待签约收取', 'info')),
        invTbl);
    }
    if (t === '工单') {
      const wos = store.wosOf(o.id);
      if (!wos.length) return h('div', { class: 'card' }, h('div', { class: 'empty' }, h('div', { class: 'geo' }), '暂无服务工单' + (store.role() !== 'auditor' ? '——可从上方动作按钮（配送/回收）按需派发' : '')));
      return h('div', {}, wos.map(w => h('div', { class: 'card', style: { padding: '10px 14px', marginBottom: '8px' } },
        h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' } },
          chip(WO_KINDS, w.kind), chip(WO_STATUS, w.status), h('b', { class: 'num' }, w.id),
          h('span', { style: { color: 'var(--muted)', fontSize: '12px' } }, w.slot + ' · ' + w.assignee),
          h('span', { style: { marginLeft: 'auto', display: 'flex', gap: '6px' } },
            w.status === 'PENDING' && ['warehouse', 'director'].includes(store.role()) ? h('button', { class: 'btn sm ghost', onclick: () => { store.woAccept(w.id); toast('已接单'); } }, '接单') : null,
            w.status !== 'DONE' && ['warehouse', 'director', 'service'].includes(store.role()) ? h('button', { class: 'btn sm primary', onclick: () => woFinish(w) }, '办结') : null)),
        w.report ? h('div', { style: { fontSize: '12px', color: 'var(--text-2)', marginTop: '4px' } }, '回执：' + w.report) : null,
        w.sns.length ? h('div', { class: 'num', style: { fontSize: '11px', color: 'var(--muted)' } }, 'SN: ' + w.sns.join(' / ')) : null)));
    }
    if (t === '流转') return timeline(o.events.map(e => ({ ts: e.ts + (String(e.ts).length === 10 ? ' 09:00' : ''), title: e.actionLabel, user: e.user + '（' + roleCN(e.role) + '）', memo: e.memo })));
    const logs = cur.oplog.filter(l => (l.target || '').includes(o.id) || (l.memo || '').includes(o.id));
    return logs.length ? timeline(logs.map(l => ({ ts: l.ts, title: l.action, user: l.user + '（' + roleCN(l.role) + '）', memo: l.target + ' — ' + l.memo, deny: l.result === 'DENIED' }))) : h('div', { class: 'empty' }, '无关联审计记录');
  }
  function woFinish(w) {
    const f = form([{ key: 'report', label: '回执记录', type: 'textarea', req: true, value: w.report, placeholder: '处理内容 / 更换备件 / 客户确认' }]);
    modal({ title: '工单办结 · ' + w.id, body: f, actions: [{ label: '取消' }, { label: '确认办结并联动租约', style: 'primary', fn: () => { const v = f.getValues(); if (!v) return false; const r = store.woDone(w.id, v.report); if (!r.ok) { toast(r.why, true); return false; } toast('工单办结 · 关联租约已自动推进'); } }] });
  }
  function paintFoot(o) {
    clear(foot);
    foot.append(h('button', { class: 'btn ghost sm', style: { marginRight: 'auto' }, onclick: () => { dw.close(); location.hash = '#/residents?open=' + o.residentId; } }, '查看老人档案'));
    const acts = actionsFor(o.status, store.role());
    acts.forEach(a => foot.append(h('button', { class: 'btn sm ' + a.style, onclick: () => act(o.id, a.key, paint) }, a.label)));
    if (!acts.length && !['COMPLETED', 'CANCELLED'].includes(o.status))
      foot.append(h('span', { style: { fontSize: '12px', color: 'var(--muted)' } }, '当前角色在此状态无可执行动作（等待其他岗位流转）'));
  }
  paint();
}

/* ---------- 新建租约向导（F-6.1） ---------- */
function newOrderWizard(after) {
  const s = store.state();
  let step = 1, rid = null, lines = [], start = C.addDays(TODAY, 2), months = 6;
  const host = h('div');
  const m = modal({ title: '新建租约', width: 'wide', body: host, actions: [] });
  const foot = m.el.querySelector('.md-f');
  function paint() {
    clear(host).append(
      h('div', { class: 'wiz-steps' }, h('b', { class: step === 1 ? 'on' : 'ok' }, '① 参保老人'), h('b', { class: step === 2 ? (step === 2 ? 'on' : 'ok') : step > 2 ? 'ok' : '' }, '② 设备与租期'), h('b', { class: step === 3 ? 'on' : '' }, '③ 试算确认')));
    if (step === 1) step1();
    if (step === 2) step2();
    if (step === 3) step3();
    clear(foot);
    if (step > 1) foot.append(h('button', { class: 'btn ghost', onclick: () => { step--; paint(); } }, '上一步'));
    if (step < 3) foot.append(h('button', { class: 'btn primary', onclick: () => { if (step === 1 && !rid) return toast('请先点选一位参保老人', true); if (step === 2 && !lines.length) return toast('请先点选设备', true); step++; paint(); } }, '下一步'));
    else foot.append(h('button', { class: 'btn primary', onclick: submit }, '提交租约申请'));
  }
  function step1() {
    const search = h('input', { style: { width: '100%', padding: '8px 12px', border: '1px solid var(--line-strong)', borderRadius: '8px', margin: '4px 0 10px' }, placeholder: '按 姓名 / 手机号 / 待遇号 检索（默认列出待遇申请中与生效的老人）' });
    const list = h('div', { style: { maxHeight: '320px', overflow: 'auto', display: 'grid', gap: '8px' } });
    const draw = () => {
      const q = search.value.trim();
      clear(list);
      s.residents.filter(x => ['ACTIVE', 'PENDING'].includes(x.benefit))
        .filter(x => !q || (x.name + x.phone + x.ltciNo).includes(q)).slice(0, 10)
        .forEach(x => {
          const busy = store.ordersOf(x.id).find(o => !['COMPLETED', 'CANCELLED'].includes(o.status));
          const a = store.validAssessment(x.id);
          const item = h('div', {
            style: { border: rid === x.id ? '1.5px solid var(--brand)' : '1px solid var(--line)', borderRadius: '10px', padding: '9px 12px', cursor: busy ? 'not-allowed' : 'pointer', background: rid === x.id ? 'var(--brand-mist)' : 'var(--surface)' },
            onclick: () => { if (busy) return toast('该老人存在在途租约 ' + busy.id + '，不可重复申请', true); rid = x.id; paint(); },
          },
            h('div', {}, h('b', {}, x.name), ' ', chip(BENEFIT, x.benefit),
              x.careLevel != null ? h('span', { class: 'num', style: { marginLeft: '8px', fontSize: '12px' } }, '失能' + LV[x.careLevel]) : h('span', { style: { marginLeft: '8px', fontSize: '12px', color: 'var(--bad)' } }, '未评估'),
              !a && x.benefit === 'ACTIVE' ? h('span', { class: 'chip amber', style: { marginLeft: '6px' } }, '无有效评估→停留待评估') : null,
              h('span', { class: 'num', style: { marginLeft: '10px', fontSize: '12px', color: 'var(--muted)' } }, x.ltciNo),
              h('span', { style: { marginLeft: 'auto', fontSize: '11.5px', color: busy ? 'var(--bad)' : 'var(--muted)' } }, busy ? '在途 ' + busy.id : x.street)),
          );
          item.style.display = 'flex'; item.style.alignItems = 'center'; item.style.gap = '6px'; item.style.flexWrap = 'wrap';
          list.append(item);
        });
    };
    search.addEventListener('input', draw); draw();
    const r = rid ? store.resident(rid) : null;
    host.append(search, list, r ? h('div', { style: { marginTop: '10px' } },
      r.benefit !== 'ACTIVE' ? note('warn', '待遇未生效：可先受理并停留在审批链，「复核通过」前需待遇生效。') : null,
      !store.validAssessment(r.id) ? note('info', '该老人暂无有效评估 —— 租约将创建为「待评估」，评估师出具结论后即可推进。') : null) : null);
  }
  function step2() {
    const cats = [...new Set(s.devices.filter(d => d.status === 'ON').map(d => d.cat))];
    let cat = '全部';
    const catBar = h('div', { class: 'filters', style: { margin: '6px 0 10px' } });
    const devList = h('div', { style: { maxHeight: '280px', overflow: 'auto', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' } });
    const chosen = h('div');
    const paintCats = () => {
      clear(catBar).append(h('button', { class: 'f-chip' + (cat === '全部' ? ' on' : ''), onclick: () => { cat = '全部'; paintCats(); repaint(); } }, '全部品类'),
        ...cats.map(c => h('button', { class: 'f-chip' + (c === cat ? ' on' : ''), onclick: () => { cat = c; paintCats(); repaint(); } }, c)));
    };
    function repaint() {
      clear(devList);
      s.devices.filter(d => d.status === 'ON' && (cat === '全部' || d.cat === cat)).forEach(d => {
        const st = store.stockAgg(d.id);
        const ex = lines.find(l => l.spuId === d.id);
        const item = h('div', {
          style: { border: ex ? '1.5px solid var(--brand)' : '1px solid var(--line)', borderRadius: '10px', padding: '8px 12px', cursor: st.IN ? 'pointer' : 'not-allowed', opacity: st.IN ? 1 : .5, display: 'flex', alignItems: 'center', gap: '8px', background: ex ? 'var(--brand-mist)' : 'var(--surface)' },
          onclick: () => {
            if (!st.IN) return toast('「' + d.name + '」暂无在库设备', true);
            if (ex) { if (ex.qty >= st.IN) return toast('已达可用库存上限', true); ex.qty++; }
            else lines.push({ spuId: d.id, spuName: d.name, qty: 1, dailyRent: d.dailyRent, inCatalog: d.inCatalog, dep: d.dep });
            paint();
          },
        },
          h('div', {}, h('b', { style: { fontSize: '13px' } }, d.name), h('div', { class: 'num', style: { fontSize: '11.5px', color: 'var(--muted)' } }, fmtMoney(d.dailyRent) + '/日 · 押金' + fmtMoney(d.dep))),
          h('span', { style: { marginLeft: 'auto', textAlign: 'right', fontSize: '11.5px' } },
            d.inCatalog ? h('span', { class: 'chip teal' }, '目录内') : h('span', { class: 'chip orange' }, '自费'),
            h('div', { class: 'num', style: { color: st.IN <= 2 ? 'var(--bad)' : 'var(--muted)', marginTop: '3px' } }, '在库 ' + st.IN + (st.IN > 0 && st.IN <= 2 ? ' · 紧张' : ''))),
          ex ? h('span', { class: 'pill' }, '已选 ' + ex.qty) : null);
        devList.append(item);
      });
      clear(chosen);
      if (lines.length) chosen.append(h('div', { class: 'tbl-wrap', style: { marginTop: '10px' } }, h('table', { class: 'tbl money-tbl' },
        h('thead', {}, h('tr', {}, ['已选设备', '数量调节', '小计（30日）', ''].map(x => h('th', {}, x)))),
        h('tbody', {}, lines.map(l => h('tr', {},
          h('td', {}, l.spuName + (l.inCatalog ? '' : ' · 自费')),
          h('td', {}, h('span', { class: 'qty' },
            h('button', { onclick: () => { if (l.qty <= 1) { lines = lines.filter(x => x !== l); } else l.qty--; paint(); } }, '−'),
            h('input', { class: 'num', readOnly: true, value: l.qty }),
            h('button', { onclick: () => { const st = store.stockAgg(l.spuId); if (l.qty >= st.IN) return toast('库存不足', true); l.qty++; paint(); } }, '+'))),
          h('td', { class: 'r num' }, fmtMoney(l.dailyRent * l.qty * 30)),
          h('td', { class: 'r' }, h('button', { class: 'btn-link', onclick: () => { lines = lines.filter(x => x !== l); paint(); } }, '移除'))))))));
    }
    paintCats(); repaint();
    host.append(catBar, devList, chosen);
  }
  function step3() {
    const r = store.resident(rid);
    const snap = { payRatio: s.settings.payRatio, fundDailyCap: s.settings.fundDailyCap, fundYearCap: s.settings.fundYearCap };
    const a = store.validAssessment(rid);
    const rem = Math.max(0, snap.fundYearCap - r.fundUsedYear);
    const termNote = h('div');
    const calc30 = () => { const per30 = C.periodSplit(lines, 30, snap); const dep = C.round2(lines.reduce((x, l) => x + l.dep * l.qty, 0)); return { per30, dep }; };
    const { per30, dep } = calc30();
    host.append(
      !a ? note('warn', '无有效评估：提交后停留在「待评估」，不影响受理。') : null,
      per30.fund > rem ? note('bad', '年度基金额度仅剩 ' + fmtMoney(rem) + ' —— 提交后超额月份将自动转自费出账（风控 F-6.4）。') : null,
      h('div', { class: 'frm-2', style: { margin: '4px 0 12px' } },
        h('div', { class: 'fld' }, h('label', {}, '起租日期'), h('input', { type: 'date', id: 'wstart', value: start, min: C.addDays(TODAY, 1) })),
        h('div', { class: 'fld' }, h('label', {}, '租期'), h('select', { id: 'wmonths' }, [1, 3, 6, 12].map(x => h('option', { value: x, selected: x === months }, x + ' 个月'))))),
      termNote,
      h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl money-tbl' },
        h('thead', {}, h('tr', {}, ['设备', '数量', '台日租', '基金日付', '自付日付'].map(x => h('th', {}, x)))),
        h('tbody', {}, lines.map(l => {
          const sp = C.splitDay(l.dailyRent, l.inCatalog, snap);
          return h('tr', {}, h('td', {}, l.spuName), h('td', { class: 'num' }, '×' + l.qty), h('td', { class: 'r num' }, fmtMoney(l.dailyRent)), h('td', { class: 'r num' }, fmtMoney(sp.fund * l.qty)), h('td', { class: 'r num' }, fmtMoney(sp.self * l.qty)));
        })),
        h('tfoot', {}, h('tr', {}, h('td', {}, '月租合计（按 30 日）'), h('td', { class: 'num' }, '×' + lines.reduce((x, l) => x + l.qty, 0) + ' 台'), h('td', { class: 'r num' }, fmtMoney(per30.total)), h('td', { class: 'r num' }, '基金 ' + fmtMoney(per30.fund)), h('td', { class: 'r num' }, '自付 ' + fmtMoney(per30.self)))))
      ));
    const upTerm = () => {
      const ds = host.querySelector('#wstart'), mo = host.querySelector('#wmonths');
      start = ds.value; months = +mo.value;
      clear(termNote).append(note('info', '租金按月出账、每期 ' + months + ' 个月' + (mo.value !== '12' ? '（到期前客服外呼续租）' : '（建议 11 个月时提醒年度额度复核）') + '；押金合计 ' + fmtMoney(dep) + '，签约时收取。'));
    };
    host.querySelectorAll('#wstart,#wmonths').forEach(el => el.addEventListener('change', upTerm));
    upTerm();
  }
  function submit() {
    const r2 = store.createOrder(rid, lines, start, months);
    if (!r2.ok) return toast(r2.why, true);
    m.close(); toast('租约 ' + r2.id + ' 已受理（待评估）');
    after && after();
    setTimeout(() => openDetail(r2.id, after), 120);
  }
  paint();
}
