/* views/settings.js · 系统设置（PRD F-9）：政策参数 / 权限矩阵 / 审计日志 / 重置 */
import * as store from '../store.js';
import { h, clear, chip, dataTable, toast, form, fmtInt, pageHead, note, csvDownload } from '../ui.js';
import { ROLES, ACTIONS, TRANSITIONS, TRANSITIONS_ROLES, STATES } from '../domain.js';
import * as C from '../calc.js';

export function render(host) {
  const s = store.state();
  const role = store.role();
  const canEdit = role === 'director';
  let tab = 'policy';
  const box = h('div'); host.append(box);

  const refresh = () => {
    clear(box);
    box.append(pageHead({ title: '系统设置', eyebrow: '治理 · 参数与审计', sub: '参数改动仅影响新单（快照机制 F-6.3）；审计日志不可删除' }));
    box.append(h('div', { class: 'tabs' }, [['policy', '政策参数'], ['perm', '角色权限矩阵'], ['log', '操作审计日志']].map(([k, n]) => h('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; refresh(); } }, n, k === 'log' ? h('span', { class: 'n' }, fmtInt(s.oplog.length)) : null))));
    if (tab === 'policy') policyTab();
    if (tab === 'perm') permTab();
    if (tab === 'log') logTab();
  };

  function policyTab() {
    const f = form([
      { key: 'city', label: '统筹区标注', span2: true, value: s.settings.city },
      { key: 'payRatio', label: '基金支付比例（0-1）', type: 'num', step: '0.05', value: s.settings.payRatio, req: true, rule: v => (+v >= 0 && +v <= 1) || '取 0-1' },
      { key: 'fundDailyCap', label: '基金日支付限额（元/人·日）', type: 'num', value: s.settings.fundDailyCap, req: true },
      { key: 'fundYearCap', label: '个人年度基金限额（元）', type: 'num', value: s.settings.fundYearCap, req: true },
      { key: 'assessValidDays', label: '评估结论有效期（天）', type: 'num', value: s.settings.assessValidDays, req: true },
      { key: 'catalogRentCap', label: '目录内日租金协议上限（元）', type: 'num', value: s.settings.catalogRentCap, req: true },
      { key: 'depositPerUnit', label: '默认押金（元/台）', type: 'num', value: s.settings.depositPerUnit },
      { key: 'dueDay', label: '账单还款日（每月 n 日）', type: 'num', value: s.settings.dueDay, rule: v => (+v >= 1 && +v <= 28) || '1-28' },
      { key: 'disinfectRequired', label: '退租强制清洗消毒（D-009）', type: 'checkbox', value: s.settings.disinfectRequired },
    ]);
    if (!canEdit) f.querySelectorAll('input,select').forEach(i => i.disabled = true);
    box.append(
      !canEdit ? note('warn', role === 'auditor' ? '监管只读视角：参数与日志可查阅导出，不可修改。' : '仅「中心主任」可修改政策参数（当前角色只读）。') : null,
      h('div', { class: 'grid2' },
        h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, '长护险支付政策参数')), f,
          canEdit ? h('button', { class: 'btn primary', style: { marginTop: '8px' }, onclick: () => { const v = f.getValues(); if (!v) return; const patch = { city: v.city, payRatio: +v.payRatio, fundDailyCap: +v.fundDailyCap, fundYearCap: +v.fundYearCap, assessValidDays: +v.assessValidDays, catalogRentCap: +v.catalogRentCap, depositPerUnit: +v.depositPerUnit, dueDay: +v.dueDay, disinfectRequired: !!v.disinfectRequired }; const r = store.updateSettings(patch); toast(r.ok ? '参数已更新——存量租约按签约快照继续执行' : '未检测到变化'); refresh(); } }, '保存并生效') : null),
        h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', {}, '参数生效说明')),
          h('ul', { style: { fontSize: '13px', color: 'var(--text-2)', paddingLeft: '18px', lineHeight: 2 } },
            h('li', {}, '比例/限额变更只对 ', h('b', {}, '新签约'), ' 租约生效（快照机制，见签约确认窗）；'),
            h('li', {}, '评估有效期用于「待评估推进」与「签约」双重拦截；'),
            h('li', {}, '消毒开关关闭后，退租结单不再校验消毒工单（政策放松场景）；'),
            h('li', {}, '年度限额超出的部分自动转为个人自付并打「限额」标；'),
            h('li', {}, '本演示所有参数为公开试点口径的合成值（依据 D-002）。')),
          h('div', { class: 'foot-rule', style: 'margin:14px 0;border-top:1.5px solid var(--line-strong);border-bottom:none;height:0' }),
          h('button', { class: 'btn danger', onclick: () => resetBtn() }, '重置演示数据'))));
  }
  function resetBtn() { window.dispatchEvent(new CustomEvent('lpci:reset')); }
  function permTab() {
    const listAct = Object.keys(ACTIONS);
    const actRole = k => {
      if (k === 'DATA_RESET') return ['director'];
      if (TRANSITIONS_ROLES[k]) return TRANSITIONS_ROLES[k];
      return ACTIONS[k].roles || [];
    };
    box.append(h('div', { class: 'card', style: { overflowX: 'auto' } },
      h('div', { class: 'card-h' }, h('h3', {}, '角色 × 动作 权限矩阵'), h('span', { class: 'sub' }, '与状态机转移表同源渲染（domain.js）· ✓=可执行 只读角色除外')),
      h('table', { class: 'tbl matrix', style: { minWidth: '760px' } },
        h('thead', {}, h('tr', {}, h('th', {}, '动作'), h('th', {}, '类别'), ROLES.map(r => h('th', { class: 'c' }, r.name)))),
        h('tbody', {}, listAct.map(k => {
          const roles = actRole(k);
          return h('tr', {}, h('td', {}, h('b', {}, ACTIONS[k].label), h('span', { class: 'sub num' }, k)),
            h('td', { style: { fontSize: '12px', color: 'var(--muted)' } }, TRANSITIONS_ROLES[k] ? '租约状态机 · ' + STATES[findStateOf(k)]?.label : '页面/功能权限'),
            ROLES.map(r => h('td', { class: 'c' }, roles.includes(r.key) ? h('span', { class: 'm-y' }, '✓') : h('span', { style: { color: 'var(--line-strong)' } }, '·'))));
        })) ) ));
  }
  function findStateOf(actionKey) {
    for (const st in TRANSITIONS) if (TRANSITIONS[st][actionKey]) return st;
    return '';
  }
  function logTab() {
    let who = '', res = '', q = '';
    const wrap = h('div');
    const draw = () => {
      clear(wrap);
      const filters = h('div', { class: 'filters' });
      filters.append(
        h('button', { class: 'f-chip' + (res === '' ? ' on' : ''), onclick: () => { res = ''; draw(); } }, '全部'),
        h('button', { class: 'f-chip' + (res === 'DENIED' ? ' on' : ''), onclick: () => { res = 'DENIED'; draw(); } }, '拦截记录 ' + s.oplog.filter(l => l.result === 'DENIED').length),
        ...ROLES.map(r => h('button', { class: 'f-chip' + (who === r.key ? ' on' : ''), onclick: () => { who = who === r.key ? '' : r.key; draw(); } }, r.name)),
        (() => { const i = h('input', { class: 'q', placeholder: '按对象/动作关键词' }); i.addEventListener('keydown', e => { if (e.key === 'Enter') { q = i.value.trim(); draw(); } }); return i; })(),
        h('button', { class: 'btn ghost sm', style: { marginLeft: 'auto' }, onclick: () => csvDownload('操作审计日志', ['时间', '角色', '操作人', '动作', '对象', '备注', '结果'], s.oplog.map(l => [l.ts, l.role, l.user, l.action, l.target, l.memo, l.result])) }, '导出日志'));
      let rows = s.oplog.slice();
      if (who) rows = rows.filter(l => l.role === who);
      if (res === 'DENIED') rows = rows.filter(l => l.result === 'DENIED');
      if (q) rows = rows.filter(l => (l.action + l.target + l.memo + l.user).toLowerCase().includes(q.toLowerCase()));
      wrap.append(filters, dataTable({
        rows, pageSize: 34,
        cols: [
          { key: 'ts', label: '时间', sortable: true, render: l => h('span', { class: 'num' }, l.ts) },
          { key: 'user', label: '操作人', render: l => h('span', {}, l.user, h('span', { class: 'sub' }, (ROLES.find(r => r.key === l.role) || {}).name || l.role)) },
          { key: 'action', label: '动作', render: l => h('b', { style: { fontWeight: 600 } }, l.action) },
          { key: 'target', label: '对象', render: l => h('span', { class: 'num', style: { fontSize: '12px' } }, l.target) },
          { key: 'memo', label: '内容', render: l => h('span', { style: { color: 'var(--text-2)', fontSize: '12.5px' } }, l.memo) },
          { key: 'result', label: '', align: 'right', render: l => l.result === 'DENIED' ? h('span', { class: 'chip red' }, '已拦截') : h('span', { style: { color: 'var(--ok)' } }, '✓') },
        ],
        empty: '无匹配日志',
      }));
    };
    draw();
    box.append(note('info', '审计口径：租约状态机每一次成功流转、每一次越权尝试（DENIED）、参数修改、导出行为均自动记录（PRD F-9.3 / NF-4）。'), wrap);
  }
  refresh();
}
