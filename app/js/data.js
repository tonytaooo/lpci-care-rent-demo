/* data.js · 确定性种子生成器（决策 D-006）：固定种子模拟完整租约旅程，内置一致性断言 */
import * as C from './calc.js';
import { ACTIONS } from './domain.js';

export const SEED_VERSION = 'lpci-seed-1.1.2';
const { TODAY, addDays, addMonths, periodOf, periodStart, periodEnd, overlapDays,
  periodsCovered, periodSplit, levelOf, assessResult, round2 } = C;

function mulberry32(a) { return function () {
  a |= 0; a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}; }

export function buildSeed() {
  const r = mulberry32(20251223);
  const ri = n => Math.floor(r() * n);
  const pick = a => a[ri(a.length)];
  const chance = p => r() < p;
  const seq = { resident: 0, assess: 0, order: 0, invoice: 0, wo: 0, move: 0 };
  const hhmm = () => String(8 + ri(9)).padStart(2, '0') + ':' + String(ri(60)).padStart(2, '0');

  /* ============ 静态目录 ============ */
  const settings = {
    city: '演示市 · 样本区（职工长护险）', payRatio: 0.8, fundDailyCap: 12, fundYearCap: 5000,
    assessValidDays: 90, catalogRentCap: 20, depositPerUnit: 200, freeDepositThreshold: 3000,
    dueDay: 10, disinfectRequired: true,
  };
  const devices = [
    ['D01', '电动护理床', '护理床', '英维康', '900×600mm 全曲五功能', 1, 10, 600],
    ['D02', '手动护理床', '护理床', '鱼跃', 'YTD-301 三功能', 1, 5, 200],
    ['D03', '多功能电动轮椅', '轮椅', '邦邦', 'BB-301 全幅智能', 1, 12, 800],
    ['D04', '手动轮椅', '轮椅', '互邦', 'H02 折叠铝合金', 1, 4, 150],
    ['D05', '移位吊椅', '移位搬运', '康扬', 'KY-2 液压升降', 1, 9, 400],
    ['D06', '静态防褥疮垫', '防褥垫', '好思康', '高密度交替型', 1, 5, 150],
    ['D07', '交替式防褥疮气垫', '防褥垫', '鱼跃', 'TY-202 波动交替', 1, 6, 200],
    ['D08', '医用制氧机', '呼吸氧疗', '欧姆龙', '5L 分子筛', 1, 8, 500],
    ['D09', '智能康复脚踏车', '康复训练', '康倍星', 'KD-E8200 卧式', 0, 15, 400],
    ['D10', '带座助行器', '生活辅具', '可孚', '四轮刹车款', 0, 3, 100],
    ['D11', '电动洗浴床', '洗浴护理', '瑞泰', 'RT-B4 升降恒温', 0, 12, 600],
    ['D12', '居家监护主机', '智能监测', '梧桐', '离床/心率联动', 0, 10, 300],
    ['D13', 'CPM 关节康复器', '康复训练', '康复得', '肘肩一体', 0, 9, 300],
    ['D14', '电动吸痰器', '呼吸氧疗', '鱼跃', '701 型', 0, 6, 200],
  ].map(([id, name, cat, brand, spec, inCat, dailyRent, dep]) =>
    ({ id, code: id + '-STD', name, cat, brand, spec, inCatalog: !!inCat, dailyRent, dep, status: 'ON', note: '' }));
  const spu = id => devices.find(d => d.id === id);
  const warehouses = [
    { id: 'W1', name: '城东中央仓', addr: '同福路 128 号 B 座一层', keeper: '任金贵' },
    { id: 'W2', name: '城南前置仓', addr: '望江南街 45 号', keeper: '秦志远' },
    { id: 'W3', name: '维修中转站', addr: '同福路 128 号附 3', keeper: '穆永强' },
  ];
  const qtyBySpu = { D01: 22, D02: 18, D03: 24, D04: 20, D05: 14, D06: 16, D07: 12, D08: 12, D09: 8, D10: 10, D11: 6, D12: 8, D13: 6, D14: 6 };
  const assets = [];
  for (const [id, q] of Object.entries(qtyBySpu))
    for (let i = 1; i <= q; i++)
      assets.push({ id: `${id}-${String(i).padStart(3, '0')}`, spuId: id, whId: i % 3 === 0 ? 'W2' : 'W1', state: 'IN', orderId: null, updatedAt: addDays(TODAY, -ri(200)) });

  /* ============ 老人档案与评估 ============ */
  const SN2 = '王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭'.split('');
  const GN = ['淑珍', '国栋', '秀英', '建华', '桂兰', '德友', '凤英', '长生', '玉梅', '振华', '桂英', '金龙', '慧敏', '世昌', '兰英', '永福', '彩霞', '志远', '学勤', '海棠', '有德', '明珠', '敬华', '淑芳', '万祥', '锦绣', '春生', '雅芝', '大勇', '桂珍'];
  const STREETS = ['梧桐街道', '临江街道', '望江街道', '城南花园街道', '永安街道', '云溪街道', '凤凰街道', '政和街道'];
  const ROADS = ['同福路', '庆余里', '滨江路', '华盖巷', '杏坛街', '永宁路', '云栖路', '凤鸣街'];
  const USERS = { director: '沈毅', assessor: '朱惠兰', service: '骆新蕾', finance: '严丽君', warehouse: '任金贵', auditor: '陶永国' };
  const residents = [], assessments = [];

  const mkAssess = (rid, date, ad, cg, pe, bias) => {
    const lv = levelOf(ad, cg, pe);
    seq.assess++;
    return {
      id: 'A' + String(seq.assess).padStart(3, '0'), residentId: rid, date,
      assessorName: ['朱惠兰', '顾天成', '方慧'][seq.assess % 3],
      adl: ad, cog: cg, per: pe, level: lv, result: assessResult(lv),
      validUntil: addDays(date, settings.assessValidDays),
      conclusion: ['基本能力完好', '轻度失能', '中度失能', '重度失能Ⅰ级', '重度失能Ⅱ级', '重度失能Ⅲ级'][lv],
      memo: bias ? '失能状态持续>6个月，符合辅具适配指征' : '窗口复录数据',
    };
  };

  for (let i = 0; i < 80; i++) {
    seq.resident++;
    const age = 66 + ri(33), birthY = +TODAY.slice(0, 4) - age;
    const birth = `${birthY}-${String(1 + ri(12)).padStart(2, '0')}-${String(1 + ri(28)).padStart(2, '0')}`;
    const benefit = i < 62 ? 'ACTIVE' : i < 71 ? 'PENDING' : i < 76 ? 'NONE' : 'SUSPENDED';
    const res = {
      id: 'R' + String(seq.resident).padStart(3, '0'), name: pick(SN2) + pick(GN),
      gender: chance(0.52) ? 'F' : 'M', birth,
      idcard: '3201' + String(2 + ri(7)).padStart(2, '0') + birth.replaceAll('-', '') + String(100 + ri(900)) + (chance(0.1) ? 'X' : ri(10)),
      street: STREETS[i % 8],
      address: `${pick(ROADS)}${10 + ri(200)}号${1 + ri(18)}幢${1 + ri(6)}单元${(1 + ri(6)) * 101 + ri(4)}室`,
      phone: '1' + pick(['3', '5', '7', '8']) + String(100000000 + ri(899999999)),
      guardianName: pick(SN2) + pick(['建军', '晓芸', '国强', '卫东', '淑华', '志平']), guardianRel: chance(0.62) ? '子女' : '配偶',
      guardianPhone: '138' + String(10000000 + ri(89999999)),
      ltciNo: 'ZH26' + String(100000 + ri(899999)),
      benefit, careLevel: null, fundUsedYear: 0, tags: [],
      createdAt: addDays(TODAY, -300 + ri(280)),
    };
    if (age >= 85) res.tags.push('高龄');
    if (chance(0.22)) res.tags.push('独居');
    if (chance(0.15)) res.tags.push('低保');
    if (chance(0.13)) res.tags.push('持证残疾');
    residents.push(res);

    if (benefit === 'ACTIVE') {
      const expired = chance(0.08); // 少量评估已过期 → 演示签约拦截
      const ad = 3, cg = 1 + ri(3), pe = 1 + ri(3);
      const a = mkAssess(res.id, addDays(TODAY, expired ? -(settings.assessValidDays + 10 + ri(40)) : -12 - ri(55)), ad, cg, pe, true);
      res.careLevel = a.level; assessments.push(a);
    } else if (benefit === 'PENDING') {
      const a = mkAssess(res.id, addDays(TODAY, -3 - ri(25)), 2 + ri(2), ri(3), ri(3), false);
      if (a.level >= 3) a.level = 2, a.conclusion = '中度失能', a.result = 'SELF_ONLY'; // 待遇未落，压等级保自洽
      res.careLevel = a.level; assessments.push(a);
    } else if (benefit === 'SUSPENDED') {
      const a = mkAssess(res.id, addDays(TODAY, -110 - ri(60)), 3, 2 + ri(2), 2 + ri(2), false);
      res.careLevel = a.level; assessments.push(a);
    }
  }

  /* ============ 租约旅程模拟 ============ */
  const orders = [], invoices = [], workOrders = [], stockMoves = [], auditLogs = [];
  const busy = new Set();
  const lineWeights = ['D01', 'D03', 'D04', 'D06', 'D05', 'D01', 'D08', 'D02', 'D07', 'D09', 'D11', 'D01', 'D03', 'D10', 'D14', 'D06', 'D12', 'D04', 'D02', 'D13'];
  const ev = (o, ts, action, role, memo) => o.events.push({ ts, action, actionLabel: ACTIONS[action]?.label || action, role: action === 'ORDER_CREATE' ? 'service' : role, user: USERS[role] || '系统', memo: memo || '' });

  const pickResident = st => {
    const fresh = x => !busy.has(x.id);
    let pool = st === 'PENDING_ASSESS' || st === 'CANCELLED'
      ? residents.filter(x => x.benefit !== 'NONE' && fresh(x))
      : residents.filter(x => x.benefit === 'ACTIVE' && x.careLevel >= 3 && fresh(x) && assessments.some(a => a.residentId === x.id && a.validUntil >= TODAY));
    if (!pool.length) pool = residents.filter(fresh);
    return pick(pool);
  };
  const assignSn = o => {
    for (const l of o.lines) {
      let need = l.qty;
      for (const a of assets) {
        if (need <= 0) break;
        if (a.spuId === l.spuId && a.state === 'IN') { a.state = 'RENT'; a.orderId = o.id; l.snIds.push(a.id); need--; }
      }
    }
  };
  const releaseSn = (o, snList, whPref) => snList.forEach(id => {
    const a = assets.find(x => x.id === id); if (!a) return;
    a.state = 'CLEAN'; a.orderId = null; a.updatedAt = TODAY; if (whPref) a.whId = whPref;
  });
  const move = (kind, sn, o, ts, memo) => {
    const a = assets.find(x => x.id === sn); if (!a) return;
    stockMoves.push({ id: 'K' + String(++seq.move).padStart(4, '0'), ts: `${ts} ${hhmm()}`, kind, sn, spuId: a.spuId, orderId: o.id, whId: a.whId, memo, who: USERS.warehouse });
  };
  const mkWo = (kind, o, createTs, status, doneTs) => {
    seq.wo++;
    const res = residents.find(x => x.id === o.residentId);
    const wo = {
      id: 'G' + String(400 + seq.wo), kind, orderId: o.id, residentId: res.id,
      spuIds: o.lines.map(l => l.spuId), sns: o.lines.flatMap(l => l.snIds),
      addr: res.address, contactName: res.guardianName, contactPhone: res.guardianPhone,
      slot: `${chance(0.6) ? createTs : addDays(createTs, 1 + ri(2))} ${pick(['09:00-11:00', '13:30-15:30', '15:30-17:30'])}`,
      status, assignee: pick(['任金贵', '秦志远', '穆永强']),
      createdAt: `${createTs} ${hhmm()}`,
      startedAt: status === 'PENDING' ? null : `${addDays(createTs, 1)} ${hhmm()}`,
      doneAt: status === 'DONE' ? (doneTs || addDays(createTs, 1)) : null,
      report: status === 'DONE' ? '' : '',
    };
    workOrders.push(wo); return wo;
  };

  let overdueGuard = 0; // 控制逾期账单数量不至于过多
  const makeInv = o => {
    const res = residents.find(x => x.id === o.residentId);
    const until = o.end < TODAY ? o.end : TODAY;
    for (const p of periodsCovered(o.start, until)) {
      const days = overlapDays(o.start, until, periodStart(p), periodEnd(p));
      if (days <= 0) continue;
      seq.invoice++;
      const s = periodSplit(o.lines, days, o.snap);
      let fund = s.fund, capped = s.capped;
      const rem = round2(Math.max(0, o.snap.fundYearCap - res.fundUsedYear));
      if (fund > rem) { fund = rem; capped = true; }
      const cur = p === periodOf(TODAY);
      const inv = {
        id: 'V' + p.replace('-', '') + '-' + String(seq.invoice).padStart(3, '0'), orderId: o.id, period: p,
        days, total: round2(s.total), fund: round2(fund), self: round2(s.total - fund), capApplied: capped,
        due: cur ? `${periodOf(addMonths(TODAY, 1))}-${String(settings.dueDay).padStart(2, '0')}` : `${p}-${String(settings.dueDay).padStart(2, '0')}`,
        status: 'UNPAID', paidAt: null, channel: pick(['长护基金扣款', '微信', '银行代扣', '现金']),
      };
      const terminal = ['COMPLETED'].includes(o.status);
      if (cur) inv.status = 'UNPAID';
      else if (terminal) { inv.status = 'PAID'; inv.paidAt = addDays(inv.due, ri(4)); }
      else if (chance(0.86)) { inv.status = 'PAID'; inv.paidAt = addDays(inv.due, ri(4)); }
      else if (chance(0.5) && overdueGuard++ < 4) inv.status = 'PART';
      res.fundUsedYear = round2(res.fundUsedYear + fund);
      invoices.push(inv);
    }
  };

  const BACK = { PENDING_ASSESS: [2, 8], PENDING_REVIEW: [4, 12], PENDING_APPROVE: [6, 14], PENDING_SIGN: [8, 16], PENDING_DELIVER: [10, 18], ACTIVE: [22, 150], RETURNING: [80, 210], COMPLETED: [150, 260], CANCELLED: [3, 14] };
  const quota = [['PENDING_ASSESS', 4], ['PENDING_REVIEW', 5], ['PENDING_APPROVE', 3], ['PENDING_SIGN', 3], ['PENDING_DELIVER', 4], ['ACTIVE', 26], ['RETURNING', 4], ['COMPLETED', 6], ['CANCELLED', 3]];

  for (const [st, n] of quota) {
    for (let k = 0; k < n; k++) {
      const res = pickResident(st);
      busy.add(res.id);
      const createdAt = addDays(TODAY, -ri(BACK[st][1]) - BACK[st][0]);
      seq.order++;
      const nLines = chance(0.55) ? 1 : 2;
      const lines = []; const usedS = new Set();
      for (let j = 0; j < nLines; j++) {
        let s = spu(pick(lineWeights)), g = 0;
        while (usedS.has(s.id) && g++ < 9) s = spu(pick(lineWeights));
        usedS.add(s.id);
        lines.push({ spuId: s.id, spuName: s.name, qty: s.id === 'D01' && chance(0.15) ? 2 : 1, dailyRent: s.dailyRent, inCatalog: s.inCatalog, dep: s.dep, snIds: [] });
      }
      let months = st === 'COMPLETED' ? 1 + ri(5) : pick([3, 6, 12, 6, 12]);
      let start, end;
      if (st === 'COMPLETED') { end = addDays(TODAY, -6 - ri(50)); start = addDays(end, -(months * 30 + ri(9))); }
      else if (st === 'RETURNING') { end = addDays(TODAY, -ri(12) - 2); start = addDays(end, -(40 + ri(150))); months = Math.max(1, Math.round(C.dayDiff(start, end) / 30)); }
      else { start = addDays(createdAt, 2 + ri(4)); end = addMonths(start, months);
        if (st === 'ACTIVE' && C.dayDiff(TODAY, end) < 5) { start = addDays(TODAY, -ri(70) - 5); end = addMonths(start, months); } }

      const o = {
        id: `Z${createdAt.slice(2, 4)}${periodOf(createdAt).slice(5)}-${String(seq.order).padStart(3, '0')}`,
        residentId: res.id, status: st, createdBy: USERS.service, createdAt,
        start, end, months, lines,
        deposit: round2(lines.reduce((a, l) => a + l.dep * l.qty, 0)), depositPaid: false,
        snap: { payRatio: settings.payRatio, fundDailyCap: settings.fundDailyCap, fundYearCap: settings.fundYearCap },
        events: [], returnReason: null, renewCount: 0,
      };
      orders.push(o);
      let ts = createdAt;
      ev(o, ts, 'ORDER_CREATE', 'service', '窗口电话受理，初步符合租赁条件');

      const passedReview = ['PENDING_APPROVE', 'PENDING_SIGN', 'PENDING_DELIVER', 'RETURNING', 'ACTIVE', 'COMPLETED'].includes(st);
      const passedApprove = ['PENDING_SIGN', 'PENDING_DELIVER', 'RETURNING', 'ACTIVE', 'COMPLETED'].includes(st);
      const signed = ['PENDING_DELIVER', 'RETURNING', 'ACTIVE', 'COMPLETED'].includes(st);

      if (st !== 'PENDING_ASSESS' && st !== 'CANCELLED') { ts = addDays(ts, 1 + ri(4)); ev(o, ts, 'PASS_ASSESS', 'assessor', '结论：' + (res.careLevel >= 3 ? '重度失能，符合目录准入' : '失能等级未达准入，转自费沟通')); }
      if (passedReview) { ts = addDays(ts, 1 + ri(2)); ev(o, ts, 'REVIEW_OK', 'service', '初审通过：目录内品种、租期、联系人核对无误'); }
      if (passedApprove) {
        ts = addDays(ts, 1 + ri(3)); ev(o, ts, 'APPROVE', 'director', '资格/额度/价格复核通过');
      }
      if (signed) {
        ts = addDays(ts, 1 + ri(2));
        assignSn(o); o.depositPaid = true;
        ev(o, ts, 'SIGN', 'service', `押金 ¥${o.deposit} 已收，费率快照已锁定`);
        const woD = mkWo('DELIVER', o, ts, st === 'PENDING_DELIVER' ? pick(['PENDING', 'DOING']) : 'DONE', o.start);
        if (st !== 'PENDING_DELIVER') {
          woD.report = '安装调试完成，家属现场签字确认';
          ev(o, o.start, 'DELIVER_DONE', 'warehouse', '设备交付启用，开始计租');
          o.lines.forEach(l => l.snIds.forEach(sn => move('OUT', sn, o, o.start, '租约配送出库')));
        }
      }
      if (st === 'ACTIVE' && chance(0.3)) {
        ev(o, addDays(TODAY, -ri(20) - 2), 'RENEW', 'service', '电话申请续租一期，租期顺延'); o.renewCount++;
      }
      if (st === 'RETURNING') {
        const rd = addDays(TODAY, -1 - ri(5));
        const reason = pick(['康复出院不再需要', '迁往子女住址', '设备不适配换品类', '照护方式转机构']);
        ev(o, rd, 'REQUEST_RETURN', 'service', '退租原因：' + reason); o.returnReason = reason;
        const woR = mkWo('RECOVER', o, rd, k < 2 ? 'DONE' : 'DOING', addDays(rd, 1));
        woR.report = k < 2 ? '外观完好、功能正常，验收合格' : '';
        if (k < 2) {
          releaseSn(o, o.lines.flatMap(l => l.snIds), chance(0.5) ? 'W1' : 'W2');
          o.lines.forEach(l => l.snIds.forEach(sn => move('IN', sn, o, woR.doneAt, '退租回收入库（待消毒）')));
          ev(o, woR.doneAt + ' ', 'RECOVER_DONE', 'warehouse', '回收验收通过，转清洗消毒');
          mkWo('CLEAN', o, woR.doneAt, 'PENDING');
        }
      }
      if (st === 'COMPLETED') {
        const rd = addDays(o.end, ri(3));
        ev(o, rd, 'REQUEST_RETURN', 'service', '租期届满自然退租'); o.returnReason = '租期届满';
        const woR = mkWo('RECOVER', o, rd, 'DONE', addDays(rd, 1)); woR.report = '回收验收：外观完好';
        ev(o, woR.doneAt + ' ', 'RECOVER_DONE', 'warehouse', '回收验收通过');
        releaseSn(o, o.lines.flatMap(l => l.snIds), chance(0.5) ? 'W1' : 'W2');
        o.lines.forEach(l => l.snIds.forEach(sn => move('IN', sn, o, woR.doneAt, '退租回收入库')));
        const woC = mkWo('CLEAN', o, woR.doneAt, 'DONE', addDays(woR.doneAt, 1)); woC.report = '清洗消毒+菌落检测合格';
        ev(o, woC.doneAt + ' ', 'CLEAN_DONE', 'warehouse', '消毒检验合格，设备回库');
        for (const sn of o.lines.flatMap(l => l.snIds)) { const a = assets.find(x => x.id === sn); if (a && a.state === 'CLEAN') a.state = 'IN'; }
      }
      if (st === 'CANCELLED') {
        if (k >= 1) { ts = addDays(ts, 1 + ri(3)); ev(o, ts, 'PASS_ASSESS', 'assessor', '结论：中度失能，不符合基金准入'); }
        if (k === 2) { ts = addDays(ts, 1); ev(o, ts, 'REVIEW_OK', 'service', ''); }
        const reason = pick(['入住护理院转机构照护', '家属放弃申请', '评估未通过，转介政策告知']);
        ev(o, addDays(ts, 1), 'CANCEL', k === 2 ? 'director' : 'service', '取消原因：' + reason);
      }
      if (o.events.some(e => e.action === 'DELIVER_DONE')) makeInv(o);
      if (st === 'ACTIVE' && chance(0.33)) {
        const wo = mkWo('REPAIR', o, addDays(TODAY, -ri(28) - 1), chance(0.55) ? 'DONE' : pick(['PENDING', 'DOING']));
        wo.report = wo.status === 'DONE' ? pick(['更换电源适配器', '护栏铰链紧固', '气垫软管老化更换（保内免费）', '遥控器触点清洁']) : '客户报修：' + pick(['升降异响', '遥控失灵', '轮组偏摆', '充气声异常']);
        if (wo.status !== 'DONE') { const sn = o.lines.flatMap(l => l.snIds)[0]; const a = assets.find(x => x.id === sn); if (a) a.state = 'FIX'; }
      }
    }
  }
  for (let i = 0; i < 4; i++) {
    const cands = orders.filter(o => o.status === 'ACTIVE');
    if (!cands.length) break;
    const wo = mkWo('CHECK', pick(cands), addDays(TODAY, -3 - ri(24)), chance(0.6) ? 'DONE' : 'PENDING');
    wo.report = wo.status === 'DONE' ? '巡检正常，已更换床单防滑垫' : '季度安全巡检';
  }
  const deniedSample = orders.find(o => o.status === 'ACTIVE');
  auditLogs.push({ ts: addDays(TODAY, -4) + ' 15:22', role: 'warehouse', user: '任金贵', action: '越权操作被拦截', target: 'ORDER:' + (deniedSample ? deniedSample.id : '-'), memo: '仓管角色尝试执行「复核通过」——已拒绝并留痕', result: 'DENIED' });

  /* ============ 结算批次 ============ */
  const settlements = [];
  for (const p of periodsCovered('2026-07-01', TODAY)) {
    const iv = invoices.filter(x => x.period === p);
    if (!iv.length) continue;
    const status = p <= '2026-08' ? 'SETTLED' : p <= '2026-10' ? 'SUBMITTED' : 'PENDING';
    settlements.push({
      id: 'B' + p.replace('-', ''), period: p, batchNo: 'LTC2026-' + periodOf(p).slice(5),
      count: iv.length, fundAmount: round2(iv.reduce((a, x) => a + x.fund, 0)),
      selfAmount: round2(iv.reduce((a, x) => a + x.self, 0)), totalAmount: round2(iv.reduce((a, x) => a + x.total, 0)),
      status, agency: '市医保中心长护险经办科',
      submittedAt: status === 'PENDING' ? null : p.slice(0, 7) + '-' + (26 + ri(2)).toString().slice(-2),
      settledAt: status === 'SETTLED' ? addDays(periodEnd(addMonths(p, 1)), -10 - ri(8)) : null,
    });
  }

  /* ============ 审计流水 ============ */
  const evLogs = [];
  for (const o of orders) for (const e of o.events) evLogs.push({
    ts: `${e.ts} ${hhmm()}`, role: e.role, user: e.user, action: e.actionLabel,
    target: `ORDER:${o.id} · ${residents.find(x => x.id === o.residentId)?.name || o.residentId}`,
    memo: e.memo || '', result: 'OK',
  });
  const oplog = auditLogs.concat(evLogs.sort((a, b) => (a.ts < b.ts ? 1 : -1))).slice(0, 230);

  const state = { version: SEED_VERSION, seq, settings, devices, warehouses, assets, residents, assessments, orders, invoices, workOrders, stockMoves, settlements, oplog, role: 'director' };
  runAsserts(state);
  return state;
}

/* ============ 不变式断言（data-model §3） ============ */
function runAsserts(s) {
  const warns = [];
  for (const a of s.assets.filter(x => x.state === 'RENT')) {
    const o = s.orders.find(x => x.id === a.orderId);
    if (!o || !o.lines.some(l => l.snIds.includes(a.id))) warns.push('在租设备无归属 ' + a.id);
  }
  for (const v of s.invoices) if (round2(v.fund + v.self) !== v.total) warns.push('拆分不平 ' + v.id);
  for (const o of s.orders) {
    const has = s.invoices.filter(v => v.orderId === o.id);
    for (const v of has) if (v.fund < 0 || v.self < 0) warns.push('负额 ' + v.id);
  }
  for (const o of s.orders.filter(x => x.status === 'ACTIVE'))
    if (!s.invoices.some(v => v.orderId === o.id && v.period === periodOf(TODAY))) warns.push('在租缺当期账单 ' + o.id);
  for (const o of s.orders.filter(x => ['PENDING_ASSESS', 'PENDING_REVIEW', 'PENDING_APPROVE', 'PENDING_SIGN', 'CANCELLED'].includes(x.status)))
    if (o.lines.some(l => l.snIds.length)) warns.push('未签约占用SN ' + o.id);
  if (warns.length) console.warn('[seed-assert] ⚠', warns.length, '处不一致：', warns.slice(0, 8));
  else console.info('[seed-assert] ✓ 种子数据自洽（' + s.orders.length + ' 租约 / ' + s.invoices.length + ' 账单 / ' + s.assets.length + ' 台设备）');
  return warns;
}
