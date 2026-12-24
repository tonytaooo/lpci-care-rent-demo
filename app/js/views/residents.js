/* views/residents.js · 参保老人档案（PRD F-2） */
import * as store from '../store.js';
import { h, clear, chip, dataTable, toast, modal, drawer, form, fmtMoney, fmtInt, pageHead, note, miniTrack, timeline, progress, csvDownload, maskId, maskPhone } from '../ui.js';
import { STATES, BENEFIT, ACTIONS } from '../domain.js';
import * as C from '../calc.js';
const LVN = ['基本正常', '轻度', '中度', '重度Ⅰ', '重度Ⅱ', '重度Ⅲ'];

export function render(host, params) {
  const s = store.state();
  const role = store.role();
  let q = params.q || '', street = '', lvl = '';
  const box = h('div'); host.append(box);
  const canAdd = ACTIONS.RESIDENT_ADD.roles.includes(role);
  const refresh = () => {
    clear(box);
    box.append(pageHead({
      title: '参保老人档案', eyebrow: '业务办理 · 服务池',
      sub: fmtInt(s.residents.length) + ' 位老人 · 待遇生效 ' + s.residents.filter(x => x.benefit === 'ACTIVE').length + ' · 在租 ' + new Set(s.orders.filter(o => o.status === 'ACTIVE').map(o => o.residentId)).size,
      actions: [
        h('button', { class: 'btn ghost', onclick: () => csvDownload('参保老人档案快照', ['档案号', '姓名', '身份证', '待遇号', '失能等级', '基金已用', '街道'], s.residents.map(r => [r.id, r.name, role === 'auditor' ? r.idcard : maskId(r.idcard), r.ltciNo, r.careLevel != null ? LVN[r.careLevel] : '未评估', r.fundUsedYear, r.street])) }, '导出 CSV'),
        canAdd ? h('button', { class: 'btn primary', onclick: addForm }, '+ 建档受理') : null,
      ],
    }));
    const filters = h('div', { class: 'filters' });
    const inp = h('input', { class: 'q', placeholder: '姓名 / 手机号 / 身份证 / 待遇号', value: q });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { q = inp.value.trim(); refresh(); } });
    const st = h('select', {}, h('option', { value: '' }, '全部街道'), ...[...new Set(s.residents.map(x => x.street))].map(x => h('option', { value: x, selected: x === street }, x)));
    st.addEventListener('change', () => { street = st.value; refresh(); });
    const lv = h('select', {}, h('option', { value: '' }, '全部失能等级'), ...[0, 1, 2, 3, 4, 5].map(n => h('option', { value: n, selected: String(n) === lvl }, LVN[n])), h('option', { value: 'none', selected: lvl === 'none' }, '未评估'));
    lv.addEventListener('change', () => { lvl = lv.value; refresh(); });
    filters.append(inp, st, lv);
    let rows = s.residents.slice();
    if (q) rows = rows.filter(x => (x.name + x.phone + x.idcard + x.ltciNo).toLowerCase().includes(q.toLowerCase()));
    if (street) rows = rows.filter(x => x.street === street);
    if (lvl) rows = rows.filter(x => lvl === 'none' ? x.careLevel == null : x.careLevel === +lvl);
    filters.append(h('span', { class: 'sum' }, '筛选出 ', h('b', {}, String(rows.length)), ' 人'));
    box.append(filters);
    box.append(dataTable({
      rows, page: true, onRow: r => openProfile(r.id, refresh),
      empty: '未匹配到老人档案' + (canAdd ? '——点击右上角建档' : ''),
      cols: [
        { key: 'id', label: '档案号', sortable: true, render: r => h('span', {}, h('b', { class: 'num pk' }, r.id), h('span', { class: 'sub num' }, r.ltciNo)) },
        {
          key: 'name', label: '姓名 · 年龄', sortable: true, render: r => h('span', {},
            h('b', {}, r.name), ' ', h('span', { style: { color: 'var(--muted)' } }, C.ageOf(r.birth) + ' 岁 ' + (r.gender === 'F' ? '♀' : '♂')),
            r.tags.length ? h('span', { class: 'sub' }, r.tags.join(' / ')) : null),
        },
        { key: 'idc', label: '身份证', render: r => h('span', { class: 'num' }, role === 'auditor' ? r.idcard : maskId(r.idcard)) },
        { key: 'ph', label: '联系电话', render: r => h('span', { class: 'num' }, role === 'auditor' ? r.phone : maskPhone(r.phone)) },
        { key: 'st', label: '街道', sortable: true, render: r => r.street },
        {
          key: 'benefit', label: '长护险待遇', render: r => {
            const a = store.validAssessment(r.id);
            return h('span', {}, chip(BENEFIT, r.benefit), !a && r.benefit === 'ACTIVE' ? h('span', { class: 'chip amber', style: { marginLeft: '4px' } }, '评估过期') : null);
          },
        },
        { key: 'lv', label: '失能等级', sortable: true, sortVal: r => r.careLevel ?? -1, render: r => r.careLevel != null ? h('b', { style: { color: r.careLevel >= 3 ? 'var(--bad)' : 'var(--text)' } }, LVN[r.careLevel]) : h('span', { style: { color: 'var(--muted)' } }, '未评估') },
        {
          key: 'fund', label: '年度基金额度', align: 'right', sortable: true, sortVal: r => r.fundUsedYear, render: r => {
            const p = r.fundUsedYear / s.settings.fundYearCap;
            return h('span', {}, h('span', { class: 'num' }, fmtMoney(r.fundUsedYear)), h('span', { class: 'sub' }, (p * 100).toFixed(0) + '% · ' + (p >= 0.8 ? '预警' : '正常')), h('div', { style: { width: '84px', marginTop: '3px' } }, progress(p)));
          },
        },
        {
          key: 'cur', label: '在途租约', render: r => {
            const os = store.ordersOf(r.id).filter(o => !['COMPLETED', 'CANCELLED'].includes(o.status));
            return os.length ? h('span', {}, os.map(o => h('span', { style: { marginRight: '4px' } }, chip(STATES, o.status), h('span', { class: 'sub num' }, ' ' + o.id)))) : h('span', { style: { color: 'var(--muted)', fontSize: '12px' } }, '—');
          },
        },
      ],
    }));
    if (params.open) { const t = params.open; delete params.open; setTimeout(() => openProfile(t, refresh), 30); }
  };
  function addForm() {
    const f = form([
      { key: 'name', label: '姓名', req: true },
      { key: 'gender', label: '性别', type: 'select', opts: [['F', '女'], ['M', '男']], req: true },
      { key: 'birth', label: '出生日期', type: 'date', req: true, rule: v => (v < C.addDays(C.TODAY, -60 * 365) ? true : '需满 60 周岁') },
      { key: 'idcard', label: '身份证号', req: true, rule: v => /^\d{17}[\dXx]$/.test(v) || '需 18 位身份证号', placeholder: '18 位' },
      { key: 'phone', label: '本人手机号', req: true, rule: v => /^1[3-9]\d{9}$/.test(v) || '11 位手机号' },
      { key: 'ltciNo', label: '长护险待遇号', req: true, placeholder: '如 ZH26123456', rule: v => v.length >= 6 || '至少 6 位' },
      { key: 'benefit', label: '待遇状态', type: 'select', opts: Object.keys(BENEFIT).map(k => [k, BENEFIT[k].label]), value: 'PENDING', req: true },
      { key: 'street', label: '街道', type: 'select', opts: [...new Set(s.residents.map(x => x.street))].map(x => [x, x]), req: true },
      { key: 'address', label: '详细地址', req: true, span2: true },
      { key: 'guardianName', label: '监护人姓名', req: true },
      { key: 'guardianRel', label: '关系', type: 'select', opts: [['子女', '子女'], ['配偶', '配偶'], ['其他', '其他']] },
      { key: 'guardianPhone', label: '监护人电话', req: true, rule: v => /^1[3-9]\d{9}$/.test(v) || '11 位手机号' },
    ]);
    modal({
      title: '参保老人建档', sub: '纳入长护险辅具租赁服务池', width: 'wide', body: f,
      actions: [
        { label: '取消', style: 'ghost' },
        { label: '提交建档', style: 'primary', fn: () => { const v = f.getValues(); if (!v) return false; const r = store.addResident(v); if (!r.ok) { toast(r.why, true); return false; } toast('建档成功 · ' + r.id + '，可发起失能评估'); refresh(); } },
      ],
    });
  }
  refresh();
}

/* ---------- 档案 360 抽屉 ---------- */
function openProfile(rid, back) {
  let tab = '在途租约';
  const body = h('div');
  const off = store.subscribe(() => paint());
  const dw = drawer({ title: '', body, onClose: () => { off(); back && back(); } });
  function paint() {
    const r = store.resident(rid); if (!r) return;
    const role = store.role();
    dw.el.querySelector('.dw-title').replaceChildren(r.name + ' · ' + r.id, ' ', chip(BENEFIT, r.benefit));
    dw.el.querySelector('.eyebrow').textContent = r.ltciNo + ' · ' + r.street + ' · ' + C.ageOf(r.birth) + ' 岁';
    const tabbar = h('div', { class: 'tabs' }, ['档案', '评估', '在途租约', '历史与费用', '日志'].map(t => h('button', {
      class: t === tab ? 'on' : '', onclick: () => { tab = t; paint(); },
    }, t)));
    clear(body).append(tabbar, tabContent());
  }
  function tabContent() {
    const r = store.resident(rid);
    const role = store.role();
    if (tab === '档案') return h('div', {},
      h('div', { class: 'dl' },
        h('dt', {}, '身份证号'), h('dd', { class: 'num' }, role === 'auditor' ? r.idcard : maskId(r.idcard)),
        h('dt', {}, '本人电话'), h('dd', { class: 'num' }, role === 'auditor' ? r.phone : maskPhone(r.phone)),
        h('dt', {}, '监护联系人'), h('dd', {}, r.guardianName + '（' + r.guardianRel + '）· ' + r.guardianPhone),
        h('dt', {}, '居住地址'), h('dd', {}, r.address),
        h('dt', {}, '失能等级'), h('dd', {}, r.careLevel != null ? LVN[r.careLevel] + '（最近评估派生）' : '未评估'),
        h('dt', {}, '建档时间'), h('dd', { class: 'num' }, r.createdAt),
        h('dt', {}, '服务标签'), h('dd', {}, r.tags.length ? r.tags.map(t => h('span', { class: 'pill', style: { marginRight: '5px' } }, t)) : '—')),
      h('div', { class: 'card', style: { marginTop: '12px' } }, h('div', { class: 'card-h' }, h('h3', {}, '年度基金额度')),
        (() => {
          const p = r.fundUsedYear / store.state().settings.fundYearCap;
          return h('div', { class: 'prow' }, h('span', { class: 'pn' }, '已用 / 上限'), progress(p), h('span', { class: 'pv num' }, fmtMoney(r.fundUsedYear) + ' / ' + fmtMoney(store.state().settings.fundYearCap)));
        })()));
    if (tab === '评估') {
      const as = store.assessmentsOf(rid);
      return h('div', {},
        (ACTIONS.ASSESS_NEW.roles.includes(role) && !store.validAssessment(rid)) ? note('info', '无有效评估——', h('button', { class: 'btn-link', onclick: () => { location.hash = '#/assessments?new=' + rid; dw.close(); } }, '立即发起评估单')) : null,
        as.length ? as.map(a => h('div', { class: 'card', style: { padding: '10px 14px', marginBottom: '8px' } },
          h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
            h('b', { class: 'num' }, a.id), h('span', {}, a.conclusion),
            a.validUntil >= C.TODAY ? h('span', { class: 'chip green' }, '有效至 ' + a.validUntil) : h('span', { class: 'chip red' }, '已于 ' + a.validUntil + ' 过期'),
            chip({ QUALIFIED: { label: '符合基金准入', chip: 'green' }, SELF_ONLY: { label: '仅自费', chip: 'indigo' }, REJECTED: { label: '不符准入', chip: 'red' } }, a.result),
            h('span', { style: { marginLeft: 'auto', color: 'var(--muted)', fontSize: '12px' } }, a.date + ' · ' + a.assessorName)),
          h('div', { class: 'num', style: { fontSize: '12px', color: 'var(--text-2)', marginTop: '4px' } }, '维度：日常生活活动 ' + a.adl + ' / 认知 ' + a.cog + ' / 感知觉沟通 ' + a.per + ' → 组合法 ' + a.level + ' 级'))) : h('div', { class: 'empty' }, '尚无评估记录'));
    }
    if (tab === '在途租约' || tab === '历史与费用') {
      const os = store.ordersOf(rid).filter(o => tab === '在途租约' ? !['COMPLETED', 'CANCELLED'].includes(o.status) : ['COMPLETED', 'CANCELLED'].includes(o.status));
      const histStats = () => {
        if (tab !== '历史与费用' || !os.length) return null;
        const fees = os.reduce((a, o) => { const f = store.orderFees(o); a.t += f.total; a.f += f.fund; a.s += f.self; return a; }, { t: 0, f: 0, s: 0 });
        return h('div', { class: 'kpis', style: { gridTemplateColumns: 'repeat(3,1fr)', marginBottom: '12px' } },
          h('div', { class: 'kpi' }, h('span', { class: 'lb' }, '历史租约总额'), h('b', { class: 'num' }, fmtMoney(fees.t)), h('div', { class: 'fn' }, os.length + ' 单')),
          h('div', { class: 'kpi info' }, h('span', { class: 'lb' }, '基金支付累计'), h('b', { class: 'num' }, fmtMoney(fees.f))),
          h('div', { class: 'kpi warn' }, h('span', { class: 'lb' }, '个人自付累计'), h('b', { class: 'num' }, fmtMoney(fees.s))));
      };
      return h('div', {},
        histStats(),
        os.length ? (function () {
          const bodyRows = os.map(o => {
            const f = store.orderFees(o);
            return h('tr', { style: { cursor: 'pointer' }, onclick: () => { dw.close(); location.hash = '#/orders?open=' + o.id; } },
              h('td', { class: 'num pk' }, o.id),
              h('td', {}, o.lines.map(l => l.spuName + '×' + l.qty).join('、')),
              h('td', { class: 'num' }, o.start + ' ~ ' + o.end),
              h('td', {}, chip(STATES, o.status), miniTrack(STATES[o.status].stage)),
              h('td', { style: { textAlign: 'right' } },
                h('span', { class: 'num' }, fmtMoney(f.total), h('span', { class: 'sub' }, '基金 ' + fmtMoney(f.fund))),
                f.unpaid.length ? h('span', { class: 'chip red', style: { marginLeft: '5px' } }, f.unpaid.length + ' 待收') : h('span', { class: 'chip green', style: { marginLeft: '5px' } }, '已结清')));
          });
          return h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
            h('thead', {}, h('tr', {}, ['租约', '设备', '租期', '状态', '费用'].map(x => h('th', {}, x)))),
            h('tbody', {}, bodyRows)));
        })() : h('div', { class: 'empty' }, h('div', { class: 'geo' }), tab === '在途租约' ? '该老人当前无在途租约' : '暂无已完结的历史租约'));
    }
    const logs = store.state().oplog.filter(l => (l.target || '').includes(rid) || (l.memo || '').includes(r.name));
    return logs.length ? timeline(logs.map(l => ({ ts: l.ts, title: l.action, memo: l.target + ' — ' + l.memo, user: l.user, deny: l.result === 'DENIED' }))) : h('div', { class: 'empty' }, '无审计记录');
  }
  paint();
}
