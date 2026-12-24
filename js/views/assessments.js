/* views/assessments.js · 失能评估（PRD F-3，医保办发〔2021〕37号简化组合） */
import * as store from '../store.js';
import { h, clear, chip, dataTable, toast, modal, form, pageHead, note, fmtInt, timeline } from '../ui.js';
import { ACTIONS, DIM_NAME, DIM_LEVEL } from '../domain.js';
import * as C from '../calc.js';

const LVN = ['基本能力完好', '轻度失能', '中度失能', '重度失能Ⅰ级', '重度失能Ⅱ级', '重度失能Ⅲ级'];
const RS = { QUALIFIED: { label: '符合基金准入', chip: 'green' }, SELF_ONLY: { label: '仅可自费', chip: 'indigo' }, REJECTED: { label: '不符准入', chip: 'red' } };

export function render(host, params) {
  const s = store.state();
  let res = '', rsF = '';
  const box = h('div'); host.append(box);
  const refresh = () => {
    const role = store.role();
    let rows = s.assessments.slice().sort((a, b) => b.date.localeCompare(a.date));
    if (rsF) rows = rows.filter(x => x.result === rsF);
    if (res) rows = rows.filter(x => { const r = store.resident(x.residentId); return (x.id + (r?.name || '')).includes(res); });
    clear(box);
    box.append(pageHead({
      title: '失能评估', eyebrow: '业务办理 · 合规入口',
      sub: '按国家统一六级标准：' + fmtInt(s.assessments.length) + ' 单 · 符合准入 ' + s.assessments.filter(a => a.result === 'QUALIFIED').length,
      actions: ACTIONS.ASSESS_NEW.roles.includes(role) ? [h('button', { class: 'btn primary', onclick: () => newForm(params.new || '') }, '+ 出具评估单')] : [],
    }));
    const filters = h('div', { class: 'filters' });
    const inp = h('input', { class: 'q', placeholder: '评估单号 / 老人姓名', value: res });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { res = inp.value.trim(); refresh(); } });
    filters.append(inp);
    ['' , 'QUALIFIED', 'SELF_ONLY', 'REJECTED'].forEach(k => filters.append(h('button', { class: 'f-chip' + (rsF === k ? ' on' : ''), onclick: () => { rsF = k; refresh(); } }, k === '' ? '全部结论' : RS[k].label)));
    filters.append(h('span', { class: 'sum' }, '有效期 ', h('b', {}, s.settings.assessValidDays + ' 天'), ' · 过期即拦截签约'));
    box.append(filters);
    box.append(dataTable({
      rows, page: true,
      empty: '暂无评估单' + (role === 'assessor' ? '——点击右上角出具第一份评估' : '（可切换「评估师」视角办理）'),
      cols: [
        { key: 'id', label: '单号', render: a => h('b', { class: 'num pk' }, a.id) },
        { key: 'r', label: '老人', render: a => { const r = store.resident(a.residentId); return h('span', {}, h('b', {}, r?.name || a.residentId), h('span', { class: 'sub' }, r?.street + ' · ' + C.ageOf(r?.birth || '1950-01-01') + ' 岁')); } },
        { key: 'dims', label: '三维度（日活/认知/感知）', render: a => h('span', {}, [a.adl, a.cog, a.per].map((v, i) => h('span', { class: 'num', style: { marginRight: '10px' } }, ['ADL', 'COG', 'PER'][i] + ':', h('b', {}, v))) , h('span', { class: 'sub' }, DIM_LEVEL.adl[a.adl] + '·' + DIM_LEVEL.cog[a.cog] + '·' + DIM_LEVEL.per[a.per])) },
        { key: 'lv', label: '等级判定', sortable: true, render: a => h('b', { style: { color: a.level >= 3 ? 'var(--bad)' : 'var(--text)' } }, 'Ⅹ级'.replace('Ⅹ', ['0', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'][a.level] || a.level) + ' ' + LVN[a.level]) },
        { key: 'res', label: '准入结论', render: a => chip(RS, a.result) },
        { key: 'd', label: '评估日期', sortable: true, render: a => h('span', { class: 'num' }, a.date, h('span', { class: 'sub' }, a.assessorName)) },
        {
          key: 'valid', label: '有效期', render: a => a.validUntil >= C.TODAY
            ? h('span', { class: 'num' }, '至 ' + a.validUntil, h('span', { class: 'sub' }, '剩 ' + C.dayDiff(C.TODAY, a.validUntil) + ' 天'))
            : h('span', { class: 'chip red' }, '已过期 ' + a.validUntil),
        },
        {
          key: 'act', label: '', align: 'right', render: a => a.result === 'QUALIFIED' ? (() => {
            const pendings = store.ordersOf(a.residentId).filter(o => o.status === 'PENDING_ASSESS');
            return pendings.length && ['assessor', 'director', 'service'].includes(store.role())
              ? h('button', { class: 'btn sm primary', onclick: e => { e.stopPropagation(); const r = store.runAction(pendings[0].id, 'PASS_ASSESS', { memo: a.id + ' · ' + a.conclusion }); toast(r.ok ? '已推进租约 ' + pendings[0].id : r.why, !r.ok); refresh(); } }, '推进租约 ' + pendings[0].id)
              : h('span', { style: { color: 'var(--muted)', fontSize: '12px' } }, '无待评估租约');
          })() : null,
        },
      ],
    }));
    if (params.new) { setTimeout(() => newForm(params.new), 50); delete params.new; }
  };

  function newForm(preRid) {
    const fld = (key, label) => form([{ key, label, type: 'select', opts: [0, 1, 2, 3].map(v => [v, v + ' · ' + DIM_LEVEL[key][v]]), value: key === 'adl' ? '3' : '1' }]);
    let rid = preRid || '';
    const sel = h('select', { style: { width: '100%', padding: '8px 10px' } }, h('option', { value: '' }, '请选择老人（可按姓名电话先检索系统档案…）'),
      ...store.state().residents.filter(x => ['ACTIVE', 'PENDING'].includes(x.benefit)).slice(0, 40).map(x => h('option', { value: x.id, selected: x.id === rid }, x.name + ' · ' + x.id + ' · ' + x.ltciNo)));
    sel.value = rid;
    const dimWrap = h('div');
    const preview = h('div');
    let F = {};
    const mk = () => {
      const f1 = fld('adl', DIM_NAME.adl); const f2 = fld('cog', DIM_NAME.cog); const f3 = fld('per', DIM_NAME.per);
      const noteFrm = form([{ key: 'memo', label: '现场备注', placeholder: '评估场景/既往病历/量表补充' }]);
      dimWrap.replaceChildren(f1, f2, f3, noteFrm);
      F = { adl: f1.refs.adl, cog: f2.refs.cog, per: f3.refs.per, memo: noteFrm };
      [f1, f2, f3].forEach(x => x.querySelector('select').addEventListener('change', upd));
      upd();
      function upd() {
        if (!rid || !F.adl) return clear(preview);
        const lv = C.levelOf(+F.adl.value, +F.cog.value, +F.per.value), rs = C.assessResult(lv);
        clear(preview).append(note(rs === 'QUALIFIED' ? 'info' : rs === 'SELF_ONLY' ? '' : 'bad',
          '预计结论：', LVN[lv], '（' + lv + ' 级） → ', RS[rs].label,
          ' · 有效期至 ' + C.addDays(C.TODAY, store.state().settings.assessValidDays),
          rs === 'QUALIFIED' ? '；对应失能租约可走基金支付' : rs === 'SELF_ONLY' ? '；仅可自费租赁' : '；转介政策告知'));
      }
    };
    sel.addEventListener('change', () => { rid = sel.value; mk(); });
    if (rid) mk();
    const host2 = h('div', {}, h('div', { class: 'frm' }, h('div', { class: 'fld', style: { gridColumn: 'span 2' } }, h('label', {}, '被评估老人 *'), sel)), dimWrap, preview);
    modal({
      title: '出具失能评估单', sub: '三维度现场评定 · 系统按国标组合定级', width: 'wide', body: host2,
      actions: [
        { label: '取消', style: 'ghost' },
        {
          label: '保存评估结论', style: 'primary', fn: () => {
            if (!rid) { toast('请先选择被评估老人', true); return false; }
            if (!F.adl || !F.cog || !F.per) { toast('请先完成三维度录入', true); return false; }
            const r = store.addAssessment({ residentId: rid, adl: +F.adl.value, cog: +F.cog.value, per: +F.per.value, memo: F.memo.getValues(false).memo || '上门评估' });
            if (!r.ok) { toast(r.why, true); return false; }
            const pending = store.ordersOf(rid).find(o => o.status === 'PENDING_ASSESS');
            toast('评估单 ' + r.id + ' 已出具（' + LVN[r.level] + '）' + (pending ? '——关联租约 ' + pending.id + ' 待评估岗确认推进' : ''));
            refresh();
          },
        },
      ],
    });
  }
  refresh();
}
