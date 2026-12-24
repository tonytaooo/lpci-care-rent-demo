/* store.js · 领域核心（唯一可变入口）：持久化、状态机执行、跨实体联动、审计流水 */
import * as C from './calc.js';
import { buildSeed, SEED_VERSION } from './data.js';
import { TRANSITIONS, STATES, ACTIONS } from './domain.js';

const { TODAY, addDays, addMonths, periodOf, periodEnd, periodSplit, overlapDays, round2 } = C;
const KEY = 'lpci.careRent.state.v1';
const USERS = { director: '沈毅', assessor: '朱惠兰', service: '骆新蕾', finance: '严丽君', warehouse: '任金贵', auditor: '陶永国' };
const listeners = new Set();
let S = null;

export function init() {
  try {
    const raw = localStorage.getItem(KEY);
    S = raw ? JSON.parse(raw) : null;
    if (!S || S.version !== SEED_VERSION) S = buildSeed();
  } catch (e) { console.warn('状态损坏，重建种子', e); S = buildSeed(); }
  if (!S.role) S.role = 'director';
  save();
  return S;
}
export const state = () => S;
export const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export function emit(what = 'all') { listeners.forEach(f => f(what)); }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { console.warn('persist failed', e); } }
function mutate(fn, what) { fn(S); save(); emit(what || 'data'); }
function runAs(roleKey, fn) { const bak = S.role; S.role = roleKey; try { return fn(); } finally { S.role = bak; } }

export const role = () => S.role;
export function setRole(k) { S.role = k; log('视图切换到「' + USERS[k] + '」角色', 'ROLE:' + k, '', 'OK', k); save(); emit('role'); }
export function resetData(keepRole) { const r = keepRole ?? S.role; S = buildSeed(); S.role = r || 'director'; save(); emit('reset'); }

/* ---------- 审计 ---------- */
export function log(action, target, memo, result = 'OK', roleKey = S.role) {
  const n = new Date();
  S.oplog.unshift({
    ts: `${TODAY} ${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`,
    role: roleKey, user: USERS[roleKey] || roleKey, action, target: target || '-', memo: memo || '', result,
  });
  if (S.oplog.length > 500) S.oplog.length = 500;
}
const nowTime = () => { const n = new Date(); return String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0'); };
const logUser = () => USERS[S.role];

/* ---------- 选择器 ---------- */
export const resident = id => S.residents.find(r => r.id === id);
export const device = id => S.devices.find(d => d.id === id);
export const order = id => S.orders.find(o => o.id === id);
export const ordersOf = rid => S.orders.filter(o => o.residentId === rid).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
export const invoicesOf = oid => S.invoices.filter(v => v.orderId === oid).sort((a, b) => a.period < b.period ? -1 : 1);
export const wosOf = oid => S.workOrders.filter(w => w.orderId === oid);
export const movesOf = oid => S.stockMoves.filter(m => m.orderId === oid).reverse();
export const assessmentsOf = rid => S.assessments.filter(a => a.residentId === rid).sort((a, b) => b.date.localeCompare(a.date));
export const validAssessment = rid => assessmentsOf(rid).find(a => a.result === 'QUALIFIED' && a.validUntil >= TODAY) || null;
export const latestAssessment = rid => assessmentsOf(rid)[0] || null;
export const assetsFor = (spuId, whId) => S.assets.filter(a => a.spuId === spuId && (!whId || a.whId === whId));
export function stockAgg(spuId) {
  const m = { IN: 0, RENT: 0, FIX: 0, CLEAN: 0, SCRAP: 0 };
  for (const a of assetsFor(spuId)) m[a.state]++;
  return { ...m, TOTAL: m.IN + m.RENT + m.FIX + m.CLEAN + m.SCRAP };
}

/* ---------- 派生财务 ---------- */
const NO_BILL = ['PENDING_ASSESS', 'PENDING_REVIEW', 'PENDING_APPROVE', 'PENDING_SIGN', 'CANCELLED'];
export function orderFees(o) {
  const inv = invoicesOf(o.id);
  let total = 0, fund = 0, self = 0;
  for (const v of inv) { total += v.total; fund += v.fund; self += v.self; }
  let acc = { days: 0, total: 0, fund: 0, self: 0 };
  if (!NO_BILL.includes(o.status)) {
    const until = o.end < TODAY ? o.end : TODAY;                       // 计费上界：租约止期与今天孰早
    const from = inv.length ? addDays(inv.map(v => periodEnd(v.period)).sort().slice(-1)[0], 1) : o.start;
    const days = overlapDays(from, until, from, until);                // from>until 时为 0
    if (days > 0) {
      const s = periodSplit(o.lines, days, o.snap);
      const r = resident(o.residentId);
      const rem = round2(Math.max(0, o.snap.fundYearCap - (r ? r.fundUsedYear : 0)));
      const f = round2(Math.min(s.fund, rem));
      acc = { days, total: round2(s.total), fund: f, self: round2(s.total - f) };
    }
  }
  return { total: round2(total + acc.total), fund: round2(fund + acc.fund), self: round2(self + acc.self), inv, acc, unpaid: inv.filter(v => v.status !== 'PAID') };
}
export function todoCounts(roleKey) {
  const R = roleKey || S.role;
  const t = { orders: 0, assess: 0, deliver: 0, wo: 0, unpaid: 0, settle: 0 };
  if (R === 'assessor') t.assess = S.orders.filter(o => o.status === 'PENDING_ASSESS').length;
  if (R === 'service') t.orders = S.orders.filter(o => o.status === 'PENDING_REVIEW' || o.status === 'RETURNING').length;
  if (R === 'director') t.orders = S.orders.filter(o => ['PENDING_APPROVE'].includes(o.status)).length;
  if (['warehouse', 'service', 'director'].includes(R)) {
    t.deliver = S.workOrders.filter(w => w.kind === 'DELIVER' && w.status !== 'DONE').length;
    t.wo = S.workOrders.filter(w => ['REPAIR', 'CHECK', 'RECOVER', 'CLEAN'].includes(w.kind) && w.status !== 'DONE').length;
  }
  if (R === 'finance') {
    t.unpaid = S.invoices.filter(v => v.status !== 'PAID' && v.due < TODAY).length;
    t.settle = S.settlements.filter(b => b.status === 'PENDING').length;
  }
  return t;
}
export function kpis() {
  const active = S.orders.filter(o => o.status === 'ACTIVE');
  const m = periodOf(TODAY);
  const mNew = S.orders.filter(o => periodOf(o.createdAt) === m && o.status !== 'CANCELLED').length;
  let tf = 0, ts = 0, tt = 0;
  for (const o of active) { const f = orderFees(o); tf += f.acc.fund; ts += f.acc.self; tt += f.acc.total;
    for (const v of f.inv) if (v.period === m) { tf += v.fund; ts += v.self; tt += v.total; } }
  const st = { IN: 0, RENT: 0, FIX: 0, CLEAN: 0, SCRAP: 0 };
  S.assets.forEach(a => st[a.state]++);
  const usable = st.IN + st.RENT + st.FIX + st.CLEAN;
  return {
    active: active.length, mNew,
    monthAccrual: round2(tt), monthFund: round2(tf), monthSelf: round2(ts),
    unpaidOver: S.invoices.filter(v => v.status !== 'PAID' && v.due < TODAY).length,
    availRate: usable ? Math.round((st.IN + st.CLEAN) / usable * 100) : 0,
    stock: st,
    residents: S.residents.filter(r => r.benefit === 'ACTIVE').length,
  };
}
export function trend6() {
  const months = []; let p = periodOf(TODAY);
  for (let i = 0; i < 6; i++) { months.unshift(p); p = periodOf(addDays(C.periodStart(p), -1)); }
  return months.map(mm => {
    const ns = S.orders.filter(o => periodOf(o.createdAt) === mm && o.status !== 'CANCELLED').length;
    const rev = S.invoices.filter(v => v.period === mm).reduce((a, v) => a + v.total, 0);
    return { period: mm, orders: ns, total: round2(rev) };
  });
}
export function catShare() {
  const agg = {};
  for (const o of S.orders.filter(o => o.status === 'ACTIVE')) for (const l of o.lines) agg[l.spuId] = (agg[l.spuId] || 0) + l.qty;
  return S.devices.map(d => ({ key: d.id, label: d.name, cat: d.cat, value: agg[d.id] || 0 })).filter(x => x.value > 0).sort((a, b) => b.value - a.value);
}
export function fundUseTop(minPct = 0.6) {
  return S.residents.filter(x => x.benefit === 'ACTIVE')
    .map(x => ({ res: x, used: x.fundUsedYear, cap: S.settings.fundYearCap, pct: x.fundUsedYear / S.settings.fundYearCap }))
    .filter(x => x.pct >= minPct).sort((a, b) => b.pct - a.pct).slice(0, 8);
}
export const lateInvTotal = () => round2(S.invoices.filter(v => v.status !== 'PAID' && v.due < TODAY).reduce((a, v) => a + v.total, 0));

/* ---------- 租约动作（状态机） ---------- */
const ROLE_NAME = k => USERS[k] || k;

export function runAction(orderId, key, payload = {}) {
  const o = order(orderId); if (!o) return { ok: false, why: '租约不存在' };
  const t = (TRANSITIONS[o.status] || {})[key];
  if (!t) return { ok: false, why: `「${o.id}」当前为 ${STATES[o.status].label}，不允许执行该操作` };
  if (!t.roles.includes(S.role)) {
    log('越权操作被拦截：' + (ACTIONS[key]?.label || key), 'ORDER:' + o.id, '角色「' + ROLE_NAME(S.role) + '」尝试执行无权限动作', 'DENIED');
    save(); emit('guard');
    return { ok: false, why: '权限不足：该动作仅限 ' + t.roles.map(ROLE_NAME).join(' / ') };
  }
  const findSn = x => x.lines.flatMap(l => l.snIds);
  const guards = {
    PASS_ASSESS: () => validAssessment(o.residentId) ? null : `缺少 ${S.settings.assessValidDays} 天内合格评估结论，请评估师先录入评估单`,
    SIGN: () => {
      if (!validAssessment(o.residentId)) return '评估已过期或不存在，签约被合规拦截（需复评后再签）';
      for (const l of o.lines) {
        const free = assetsFor(l.spuId).filter(x => x.state === 'IN').length;
        if (free < l.qty) return `「${l.spuName}」可用库存不足（需 ${l.qty}，余 ${free}）`;
      }
      return null;
    },
    DELIVER_DONE: () => findSn(o).length ? null : '尚未分配设备序列号，无法送达起租',
    FINAL_SETTLE: () => {
      const un = invoicesOf(o.id).filter(v => v.status !== 'PAID');
      if (un.length) return `仍有 ${un.length} 笔账单未核销（${un.map(v => v.period).join('、')}），请先在「计费结算」核销`;
      if (!o.events.some(e => e.action === 'RECOVER_DONE')) return '设备尚未完成上门回收验收';
      if (S.settings.disinfectRequired && wosOf(o.id).some(w => w.kind === 'CLEAN' && w.status !== 'DONE')) return '退租设备清洗消毒未完成（政策强制环节）';
      return null;
    },
    UNDO_RETURN: () => wosOf(o.id).some(w => w.kind === 'RECOVER' && w.status === 'DONE') ? '设备已回收，无法撤回退租，请按新租约受理' : null,
    CANCEL: () => o.status === 'ACTIVE' ? '租用中租约请走「受理退租」而非取消' : null,
  };
  const why = guards[key] && guards[key]();
  if (why) return { ok: false, why };

  mutate(() => {
    const from = o.status, ts = TODAY;
    if (key === 'SIGN') {
      for (const l of o.lines) {
        let need = l.qty;
        for (const a of S.assets) { if (need <= 0) break; if (a.spuId === l.spuId && a.state === 'IN') { a.state = 'RENT'; a.orderId = o.id; a.updatedAt = ts; l.snIds.push(a.id); need--; } }
      }
      o.snap = { payRatio: S.settings.payRatio, fundDailyCap: S.settings.fundDailyCap, fundYearCap: S.settings.fundYearCap };
      o.depositPaid = true;
      const wo = mkWo('DELIVER', o); S.workOrders.unshift(wo);
    } else if (key === 'DELIVER_DONE') {
      findSn(o).forEach(sn => {
        const a = S.assets.find(x => x.id === sn); if (a) { a.state = 'RENT'; a.updatedAt = ts; }
        S.stockMoves.unshift({ id: 'K' + String(++S.seq.move).padStart(4, '0'), ts: `${ts} ${nowTime()}`, kind: 'OUT', sn, spuId: sn.slice(0, 3), orderId: o.id, whId: a ? a.whId : 'W1', memo: '租约配送出库', who: logUser() });
      });
      const wd = S.workOrders.find(w => w.orderId === o.id && w.kind === 'DELIVER' && w.status !== 'DONE');
      if (wd) { wd.status = 'DONE'; wd.doneAt = ts; wd.report = wd.report || '安装调试完成，家属现场签字确认'; }
    } else if (key === 'RECOVER_DONE') {
      for (const sn of findSn(o)) {
        const a = S.assets.find(x => x.id === sn); if (a) { a.state = 'CLEAN'; a.orderId = null; a.updatedAt = ts; }
        S.stockMoves.unshift({ id: 'K' + String(++S.seq.move).padStart(4, '0'), ts: `${ts} ${nowTime()}`, kind: 'IN', sn, spuId: sn.slice(0, 3), orderId: o.id, whId: 'W1', memo: '退租回收入库（待消毒）', who: logUser() });
      }
      if (!wosOf(o.id).some(w => w.kind === 'CLEAN')) S.workOrders.unshift(mkWo('CLEAN', o));
    } else if (key === 'CLEAN_DONE') {
      for (const sn of findSn(o)) { const a = S.assets.find(x => x.id === sn); if (a && a.state === 'CLEAN') { a.state = 'IN'; a.updatedAt = ts; } }
    } else if (key === 'REQUEST_RETURN') o.returnReason = payload.reason || '客户申请';
    else if (key === 'UNDO_RETURN')
      S.workOrders.filter(w => w.orderId === o.id && ['RECOVER', 'CLEAN'].includes(w.kind) && w.status !== 'DONE').forEach(w => { w.status = 'DONE'; w.doneAt = ts; w.report = '租约撤回退租申请，工单终止'; });
    else if (key === 'RENEW') { o.end = addMonths(o.end, payload.months || o.months); o.renewCount++; }
    else if (key === 'CANCEL') {
      for (const sn of findSn(o)) { const a = S.assets.find(x => x.id === sn); if (a && a.orderId === o.id && a.state === 'RENT') { a.state = 'IN'; a.orderId = null; a.updatedAt = ts; } }
      o.lines.forEach(l => l.snIds = []);
      S.workOrders.filter(w => w.orderId === o.id && w.status !== 'DONE').forEach(w => { w.status = 'DONE'; w.doneAt = ts; w.report = '租约取消，工单终止'; });
      if (o.depositPaid) { o.depositReturned = true; log('押金退还', 'ORDER:' + o.id, '未起租取消，押金 ¥' + o.deposit + ' 全额退回', 'OK', 'finance'); }
    } else if (key === 'FINAL_SETTLE') {
      o.depositReturned = true; o.closedAt = TODAY;
      log('押金退还', 'ORDER:' + o.id, '退租验收合格，押金 ¥' + o.deposit + ' 原路退回', 'OK', 'finance');
    }
    o.status = t.to;
    o.events.push({ ts, action: key, actionLabel: ACTIONS[key]?.label || key, role: S.role, user: payload.user || logUser(), memo: payload.memo || '' });
    log((ACTIONS[key]?.label || key), 'ORDER:' + o.id, `${STATES[from].label} → ${STATES[t.to].label}${payload.memo ? ' · ' + payload.memo : ''}`);
  }, 'orders');
  return { ok: true, to: t.to };
}
/** 工单联动触发的内部转移（以 warehouse 身份执行状态记录，日志双记） */
function autoTransition(orderId, key, memo) {
  return runAs('warehouse', () => runAction(orderId, key, { memo, user: '工单联动' }));
}

/* ---------- 创建/编辑 ---------- */
export function createOrder(residentId, lines, start, months) {
  const r = resident(residentId);
  if (!r) return { ok: false, why: '老人档案不存在' };
  const dup = ordersOf(residentId).find(o => !['COMPLETED', 'CANCELLED'].includes(o.status));
  if (dup) return { ok: false, why: '该老人存在进行中租约 ' + dup.id + '，请先处理' };
  let id;
  mutate(() => {
    id = `Z${TODAY.slice(2, 4)}${periodOf(TODAY).slice(5)}-${String(++S.seq.order).padStart(3, '0')}`;
    const ls = lines.map(l => { const d = device(l.spuId); return { spuId: d.id, spuName: d.name, qty: l.qty, dailyRent: d.dailyRent, inCatalog: d.inCatalog, dep: d.dep, snIds: [] }; });
    S.orders.unshift({
      id, residentId, status: 'PENDING_ASSESS', createdBy: logUser(), createdAt: TODAY,
      start, end: addMonths(start, months), months, lines: ls,
      deposit: round2(ls.reduce((a, l) => a + (l.dep || S.settings.depositPerUnit) * l.qty, 0)), depositPaid: false,
      snap: { payRatio: S.settings.payRatio, fundDailyCap: S.settings.fundDailyCap, fundYearCap: S.settings.fundYearCap },
      events: [{ ts: `${TODAY} ${nowTime()}`, action: 'ORDER_CREATE', actionLabel: '新建租约受理', role: S.role, user: logUser(), memo: r.name + ' 的租约申请（' + ls.length + ' 个行项）' }],
      returnReason: null, renewCount: 0,
    });
    log('新建租约', 'ORDER:' + id, '受理 ' + r.name + '：' + ls.map(l => l.spuName + '×' + l.qty).join('、'));
  }, 'orders');
  return { ok: true, id };
}

export function addResident(f) {
  if (S.residents.some(x => x.idcard === f.idcard)) return { ok: false, why: '该身份证号已建档，请直接检索使用' };
  let id;
  mutate(() => {
    do { id = 'R' + String(++S.seq.resident).padStart(3, '0'); } while (resident(id));
    S.residents.unshift({ ...f, id, careLevel: null, fundUsedYear: 0, benefit: f.benefit || 'PENDING', tags: f.tags || [], createdAt: TODAY });
    log('老人建档', 'RESIDENT:' + id, `${f.name}（${f.street}）纳入长护险辅具租赁服务池`);
  }, 'residents');
  return { ok: true, id };
}

export function addAssessment(f) {
  let out;
  mutate(() => {
    const lv = C.levelOf(+f.adl, +f.cog, +f.per);
    const id = 'A' + String(++S.seq.assess).padStart(3, '0');
    const a = {
      id, residentId: f.residentId, date: TODAY, assessorName: logUser(),
      adl: +f.adl, cog: +f.cog, per: +f.per, level: lv, result: C.assessResult(lv),
      validUntil: addDays(TODAY, S.settings.assessValidDays), conclusion: C.LEVEL_NAME[lv], memo: f.memo || '上门评估',
    };
    S.assessments.unshift(a);
    const r = resident(f.residentId); if (r) r.careLevel = lv;
    log('出具评估单', 'ASSESS:' + id, `${r ? r.name : a.residentId}：${a.conclusion}（${a.result === 'QUALIFIED' ? '符合基金准入' : a.result === 'SELF_ONLY' ? '仅自费' : '不符准入'}）`);
    out = a;
  }, 'assessments');
  return { ok: true, id: out.id, level: out.level, result: out.result };
}

export function upsertDevice(f) {
  mutate(() => {
    const cur = f.id && device(f.id);
    if (cur) { Object.assign(cur, f); log('编辑设备', 'DEVICE:' + f.id, f.name); }
    else {
      const id = 'D' + String(S.devices.length + 1).padStart(2, '0');
      S.devices.push({ ...f, id, code: f.code || id + '-STD', status: f.status || 'ON', note: f.note || '' });
      log('新增设备 SKU', 'DEVICE:' + id, f.name + (f.inCatalog ? '（目录内）' : '（目录外·自费）'));
    }
  }, 'devices');
  return { ok: true };
}

export function stockIn(spuId, whId, count) {
  const d = device(spuId);
  if (!d) return { ok: false, why: 'SKU 不存在' };
  mutate(() => {
    let maxN = S.assets.filter(a => a.spuId === spuId).reduce((m, a) => Math.max(m, +a.id.slice(4) || 0), 0);
    for (let i = 0; i < count; i++) {
      maxN++;
      let id = `${spuId}-${String(maxN).padStart(3, '0')}`;
      while (S.assets.find(a => a.id === id)) id = `${spuId}-X${String(maxN).padStart(3, '0')}${Math.floor(Math.random() * 9)}`;
      S.assets.push({ id, spuId, whId, state: 'IN', orderId: null, updatedAt: TODAY });
    }
    log('设备入库', 'SPU:' + spuId, `${d.name} ×${count} 入「${S.warehouses.find(w => w.id === whId)?.name || whId}」`);
  }, 'assets');
  return { ok: true };
}

/* ---------- 工单 ---------- */
function mkWo(kind, o) {
  const r = resident(o.residentId);
  S.seq.wo++;
  const snList = o.lines.flatMap(l => l.snIds);
  return {
    id: 'G' + String(400 + S.seq.wo), kind, orderId: o.id, residentId: o.residentId,
    spuIds: o.lines.map(l => l.spuId), sns: snList,
    addr: r.address, contactName: r.guardianName, contactPhone: r.guardianPhone,
    slot: `${TODAY} ${kind === 'RECOVER' ? '13:30-15:30' : '09:00-11:00'}`,
    status: 'PENDING', assignee: '待指派', createdAt: `${TODAY} ${nowTime()}`, startedAt: null, doneAt: null,
    report: kind === 'RECOVER' ? '客户退租：' + (o.returnReason || '—') : '',
  };
}
export function newWo(kind, orderId, slot) {
  const o = order(orderId); if (!o) return { ok: false, why: '租约不存在' };
  if (['warehouse'].includes(kind)) return { ok: false, why: '' };
  let id;
  mutate(() => {
    const wo = mkWo(kind, o); if (slot) wo.slot = slot; id = wo.id;
    S.workOrders.unshift(wo);
    log('发起服务工单', 'WO:' + id, `${({ DELIVER: '配送安装', REPAIR: '上门维修', CHECK: '安全巡检', RECOVER: '退租回收', CLEAN: '清洗消毒' })[kind]} → ${o.id}`);
  }, 'wos');
  return { ok: true, id };
}
export function woAccept(id) {
  mutate(() => {
    const w = S.workOrders.find(x => x.id === id); if (!w) return;
    w.status = 'DOING'; w.startedAt = `${TODAY} ${nowTime()}`; w.assignee = logUser();
    log('接单', 'WO:' + id, w.kind + ' 工单处理中');
  }, 'wos');
  return { ok: true };
}
export function woDone(id, report) {
  const w = S.workOrders.find(x => x.id === id);
  if (!w) return { ok: false, why: '工单不存在' };
  if (!['warehouse', 'director', 'service'].includes(S.role)) return { ok: false, why: '仅仓管/主任可办结工单（当前角色无权）' };
  mutate(() => {
    const wo = S.workOrders.find(x => x.id === id);
    wo.status = 'DONE'; wo.doneAt = TODAY; wo.startedAt = wo.startedAt || `${TODAY} ${nowTime()}`;
    wo.report = report || wo.report || '完成';
    if (wo.assignee === '待指派') wo.assignee = logUser();
    const o = order(wo.orderId);
    if (o) {
      if (wo.kind === 'DELIVER' && o.status === 'PENDING_DELIVER') autoTransition(o.id, 'DELIVER_DONE', '由 ' + wo.id + ' 办结联动');
      if (wo.kind === 'RECOVER' && o.status === 'RETURNING' && !o.events.some(e => e.action === 'RECOVER_DONE')) autoTransition(o.id, 'RECOVER_DONE', wo.report);
      if (wo.kind === 'CLEAN' && o.status === 'RETURNING') autoTransition(o.id, 'CLEAN_DONE', wo.report);
      if (wo.kind === 'REPAIR') wo.sns.forEach(sn => { const a = S.assets.find(x => x.id === sn); if (a && a.state === 'FIX') { a.state = 'RENT'; a.updatedAt = TODAY; } });
    }
    log('工单办结', 'WO:' + id, wo.report.length > 30 ? wo.report.slice(0, 30) + '…' : wo.report);
  }, 'wos');
  return { ok: true };
}

/* ---------- 计费与结算 ---------- */
function ensureInvoice(o, p) {
  if (S.invoices.some(v => v.orderId === o.id && v.period === p)) return null;
  const until = Math.min(o.end < TODAY ? o.end : TODAY, TODAY);
  const days = overlapDays(o.start, until, C.periodStart(p), p === periodOf(TODAY) ? TODAY : periodEnd(p));
  if (days <= 0) return null;
  const s = periodSplit(o.lines, days, o.snap);
  const r = resident(o.residentId);
  const rem = round2(Math.max(0, o.snap.fundYearCap - r.fundUsedYear));
  const fund = round2(Math.min(s.fund, rem));
  const inv = {
    id: 'V' + p.replace('-', '') + '-' + String(++S.seq.invoice).padStart(3, '0'), orderId: o.id, period: p, days,
    total: round2(s.total), fund, self: round2(s.total - fund), capApplied: fund < s.fund || !!s.capped,
    due: p === periodOf(TODAY) ? `${periodOf(addMonths(TODAY, 1))}-${String(S.settings.dueDay).padStart(2, '0')}` : `${p}-${String(S.settings.dueDay).padStart(2, '0')}`,
    status: 'UNPAID', paidAt: null, channel: '待确认',
  };
  S.invoices.push(inv);
  r.fundUsedYear = round2(r.fundUsedYear + fund);
  return inv;
}
export function genMonthlyInvoices() {
  let made = 0;
  mutate(() => {
    const p = periodOf(TODAY);
    for (const o of S.orders.filter(x => x.status === 'ACTIVE')) if (ensureInvoice(o, p)) made++;
    if (made) log('一键出账', 'INVOICE:' + p, `生成当月在租账单 ${made} 笔`);
  }, 'invoices');
  return { ok: true, made };
}
export function payInvoice(invId, channel) {
  const v = S.invoices.find(x => x.id === invId);
  if (!v) return { ok: false, why: '账单不存在' };
  if (v.status === 'PAID') return { ok: false, why: '账单已结清' };
  mutate(() => {
    const inv = S.invoices.find(x => x.id === invId);
    inv.status = 'PAID'; inv.paidAt = TODAY; inv.channel = channel || inv.channel;
    const o = order(inv.orderId);
    log('账单核销', 'INV:' + inv.id, `${o.id} ${inv.period}：基金 ¥${inv.fund} + 自付 ¥${inv.self}`);
    if (o && o.status === 'RETURNING' && invoicesOf(o.id).every(x => x.status === 'PAID'))
      log('结单条件达成', 'ORDER:' + o.id, '账单全部结清——若回收/消毒完成即可「末账核销·结单」', 'OK', 'director');
  }, 'invoices');
  return { ok: true };
}
export function submitSettlement(batchId) {
  const b = S.settlements.find(x => x.id === batchId);
  if (!b || b.status !== 'PENDING') return { ok: false, why: '仅待申报批次可报送' };
  mutate(() => {
    const bb = S.settlements.find(x => x.id === batchId);
    bb.status = 'SUBMITTED'; bb.submittedAt = TODAY;
    log('报送结算批次', 'SETTLE:' + bb.id, `${bb.period} 基金申报 ¥${bb.fundAmount}（${bb.count} 单）→ ${bb.agency}`);
    for (const v of S.invoices.filter(x => x.period === bb.period)) ensureSettledTag(v);
  }, 'settle');
  return { ok: true };
}
function ensureSettledTag(v) { v.declared = TODAY; }
export function settleBatch(batchId) {
  const b = S.settlements.find(x => x.id === batchId);
  if (!b || b.status !== 'SUBMITTED') return { ok: false, why: '需先完成申报' };
  mutate(() => {
    const bb = S.settlements.find(x => x.id === batchId);
    bb.status = 'SETTLED'; bb.settledAt = TODAY;
    log('登记基金回款', 'SETTLE:' + bb.id, `${bb.period} 回款 ¥${bb.fundAmount} 已到账`);
  }, 'settle');
  return { ok: true };
}
export function updateSettings(patch) {
  const old = {};
  for (const k in patch) if (String(S.settings[k]) !== String(patch[k])) old[k] = S.settings[k];
  if (!Object.keys(old).length) return { ok: true };
  mutate(() => {
    Object.assign(S.settings, patch);
    log('修改政策参数', 'SETTINGS', Object.entries(old).map(([k, v]) => `${k}: ${v} → ${patch[k]}`).join('；'), 'OK', 'director');
  }, 'settings');
  return { ok: true };
}

export const calc = C;
export { TRANSITIONS, ACTIONS, USERS };
