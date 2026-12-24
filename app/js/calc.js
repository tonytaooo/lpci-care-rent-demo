/* calc.js · 纯函数领域引擎（计费/定级/日期）——store 与 seed 共用，见 architecture §3.2 */

export const pad2 = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const D = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return ymd(d); };
export const addMonths = (s, n) => {
  const d = D(s); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, daysIn(d.getFullYear(), d.getMonth() + 1))); return ymd(d);
};
export const daysIn = (y, m) => new Date(y, m, 0).getDate();
export const periodOf = dateStr => dateStr.slice(0, 7);
export const periodStart = p => p + '-01';
export const periodEnd = p => `${p}-${pad2(daysIn(+p.slice(0, 4), +p.slice(5, 7)))}`;
export const dayDiff = (a, b) => Math.round((D(b) - D(a)) / 864e5) + 1; // 含首尾
export const now = () => NOW_ISO;

/** 区间交集 [s,e]∩[a,b] 的天数（含端点），无交集为 0 */
export function overlapDays(s, e, a, b) {
  const lo = s > a ? s : a, hi = e < b ? e : b;
  return hi >= lo ? dayDiff(lo, hi) : 0;
}
/** 从起租日至上界日期涉及的自然月序列 */
export function periodsCovered(start, until) {
  const out = []; let p = periodOf(start); const end = periodOf(until);
  while (p <= end) { out.push(p); p = periodOf(addMonths(periodStart(p) + '', 1)); if (out.length > 40) break; }
  return out;
}
/** 三维度 → 长期护理失能等级（简化自医保办发〔2021〕37号组合表，见 data-model 2.3） */
export function levelOf(adl, cog, per) {
  if (adl === 0) return 0;
  if (adl === 1) return 1;
  if (adl === 2) return 2;
  if (cog === 3 && per === 3) return 5;
  if (cog === 3 || per === 3) return 4;
  return 3;
}
export const LEVEL_NAME = ['基本能力完好', '轻度失能', '中度失能', '重度失能Ⅰ级', '重度失能Ⅱ级', '重度失能Ⅲ级'];
export const assessResult = level => (level >= 3 ? 'QUALIFIED' : level >= 1 ? 'SELF_ONLY' : 'REJECTED');
export const RESULT_NAME = { QUALIFIED: '符合基金准入', SELF_ONLY: '仅可自费', REJECTED: '不符合准入' };

/** 单日费用拆分：fund = min(rent×ratio, 日限额)；目录外为 0 */
export function splitDay(rent, inCatalog, snap) {
  if (!inCatalog) return { fund: 0, self: rent };
  const fund = Math.min(round2(rent * snap.payRatio), snap.fundDailyCap, rent);
  return { fund: round2(fund), self: round2(rent - fund) };
}
/**
 * 一个账单期的金额拆分。语义：基金日限额按「人·日」封顶（跨行项合并后夹逼），
 * 即 fundPerDay = min(Σ 目录内行项日租×比例, 日限额, 目录内日租合计)，再 × 天数。
 * 不含个人年度限额控制（由调用方按时序累计处理）。
 */
export function periodSplit(lines, days, snap) {
  let total = 0, rawCov = 0, covRent = 0;
  for (const l of lines) {
    const rent = l.dailyRent * l.qty;
    total += rent * days;
    if (l.inCatalog) {
      rawCov += Math.round((rent * snap.payRatio + Number.EPSILON) * 100) / 100;
      covRent += rent;
    }
  }
  const fundDay = Math.min(rawCov, snap.fundDailyCap, covRent);
  const fund = round2(fundDay * days);
  return { total: round2(total), fund, self: round2(total - fund), capped: rawCov > fundDay + 0.004 };
}

export const round2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
export const fmtMoney = n => (n == null || Number.isNaN(+n)) ? '—' :
  '¥' + (+n).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtInt = n => (n == null || Number.isNaN(+n)) ? '—' : (+n).toLocaleString('zh-CN');
export const ageOf = (birth, at = NOW_ISO) => {
  const b = D(birth), t = D(at); let a = t.getFullYear() - b.getFullYear();
  if (t < new Date(b.getFullYear() + a, b.getMonth(), b.getDate())) a--;
  return a;
};

/* 演示时钟锚点（数据一致性关键：全站统一口径） */
export const TODAY = '2026-12-23';
const NOW_ISO = TODAY;
