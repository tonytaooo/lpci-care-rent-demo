/* domain.js · 领域常量单一来源：角色/租约状态机/枚举文案（ux-spec U-4、PRD F-6.2、权限矩阵 F-9.1 同源） */

export const ROLES = [
  { key: 'director',  name: '中心主任', user: '沈毅',  dot: 'var(--brand-2)',  desc: '复核签约、政策参数、全局运营' },
  { key: 'assessor',  name: '评估师',  user: '朱惠兰', dot: '#6D3BB0',        desc: '失能等级评估与结论出具' },
  { key: 'service',   name: '客服受理', user: '骆新蕾', dot: 'var(--info)',    desc: '建档、受理租约、跟单协调' },
  { key: 'warehouse', name: '仓管配送', user: '任金贵', dot: 'var(--warn)',    desc: '备货出入库、上门安装回收' },
  { key: 'finance',   name: '财务',    user: '严丽君', dot: 'var(--acc)',     desc: '账单核销、结算申报、押金' },
  { key: 'auditor',   name: '监管查看', user: '陶永国', dot: '#5B6963',       desc: '只读审计与留痕导出' },
];
export const roleOf = k => ROLES.find(r => r.key === k) || ROLES[0];

/* —— 租约状态：order 即轨道站点序（签名单元素复用） —— */
export const STATES = {
  PENDING_ASSESS:   { label: '待评估', chip: 'purple', stage: 0 },
  PENDING_REVIEW:   { label: '待初审', chip: 'blue',   stage: 1 },
  PENDING_APPROVE:  { label: '待复核', chip: 'indigo', stage: 1.5 },
  PENDING_SIGN:     { label: '待签约', chip: 'teal',   stage: 2 },
  PENDING_DELIVER:  { label: '待配送', chip: 'amber',  stage: 3 },
  ACTIVE:           { label: '租用中', chip: 'green',  stage: 5 },
  RETURNING:        { label: '退租中', chip: 'orange', stage: 6 },
  COMPLETED:        { label: '已完成', chip: 'slategreen', stage: 7 },
  CANCELLED:        { label: '已取消', chip: 'red',    stage: -1 },
};
export const TRACK_STAGES = ['申请受理', '失能评估', '审核复核', '签约收款', '配送安装', '在租计收', '回收消毒', '结清归档'];
export const STATE_ORDER = ['PENDING_ASSESS', 'PENDING_REVIEW', 'PENDING_APPROVE', 'PENDING_SIGN', 'PENDING_DELIVER', 'ACTIVE', 'RETURNING', 'COMPLETED', 'CANCELLED'];

/* —— 动作（转移表：state → action → {to, roles}） —— */
export const TRANSITIONS = {
  PENDING_ASSESS:  { PASS_ASSESS: { to: 'PENDING_REVIEW', roles: ['assessor', 'director'] }, CANCEL: { to: 'CANCELLED', roles: ['service', 'director'] } },
  PENDING_REVIEW:  { REVIEW_OK: { to: 'PENDING_APPROVE', roles: ['service', 'director'] }, CANCEL: { to: 'CANCELLED', roles: ['service', 'director'] } },
  PENDING_APPROVE: { APPROVE: { to: 'PENDING_SIGN', roles: ['director'] }, REVIEW_BACK: { to: 'PENDING_REVIEW', roles: ['director'] }, CANCEL: { to: 'CANCELLED', roles: ['director', 'service'] } },
  PENDING_SIGN:    { SIGN: { to: 'PENDING_DELIVER', roles: ['service', 'director'] } },
  PENDING_DELIVER: { DELIVER_DONE: { to: 'ACTIVE', roles: ['warehouse', 'service', 'director'] } },
  ACTIVE:          { REQUEST_RETURN: { to: 'RETURNING', roles: ['service', 'director', 'assessor'] }, RENEW: { to: 'ACTIVE', roles: ['service', 'director'] }, CANCEL: { to: 'CANCELLED', roles: ['director'] } },
  RETURNING:       { RECOVER_DONE: { to: 'RETURNING', roles: ['warehouse'] }, CLEAN_DONE: { to: 'RETURNING', roles: ['warehouse'] }, FINAL_SETTLE: { to: 'COMPLETED', roles: ['finance', 'director'] }, UNDO_RETURN: { to: 'ACTIVE', roles: ['service', 'director'] } },
  COMPLETED: {}, CANCELLED: {},
};
export const ACTIONS = {
  PASS_ASSESS:   { label: '评估通过·推进', style: 'primary' },
  REVIEW_OK:     { label: '初审通过', style: 'primary' },
  REVIEW_BACK:   { label: '退回初审', style: 'ghost' },
  APPROVE:       { label: '复核通过', style: 'primary' },
  SIGN:          { label: '签约·锁定费率', style: 'primary' },
  DELIVER_DONE:  { label: '确认送达起租', style: 'primary' },
  RENEW:         { label: '续租', style: 'amber' },
  REQUEST_RETURN:{ label: '受理退租', style: 'amber' },
  UNDO_RETURN:   { label: '撤回退租申请', style: 'ghost' },
  RECOVER_DONE:  { label: '完成上门回收', style: 'primary' },
  CLEAN_DONE:    { label: '验收消毒完成', style: 'primary' },
  FINAL_SETTLE:  { label: '末账核销·结单', style: 'primary' },
  CANCEL:        { label: '取消租约', style: 'danger' },
  // 独立于状态机的写动作（同源于权限矩阵渲染）
  ORDER_CREATE:  { label: '新建租约', roles: ['service', 'director'], style: 'primary' },
  RESIDENT_ADD:  { label: '老人建档', roles: ['service', 'director'], style: 'primary' },
  ASSESS_NEW:    { label: '发起评估单', roles: ['assessor', 'director', 'service'], style: 'primary' },
  DEVICE_ADD:    { label: '新增设备 SKU', roles: ['director'], style: 'primary' },
  STOCK_ADD:     { label: '设备入库', roles: ['warehouse', 'director'], style: 'primary' },
  WO_ACCEPT:     { label: '工单接单', roles: ['warehouse', 'director'], style: 'ghost' },
  WO_DONE:       { label: '工单办结', roles: ['warehouse', 'director'], style: 'primary' },
  WO_NEW:        { label: '发起服务工单', roles: ['service', 'warehouse', 'director'], style: 'primary' },
  INV_PAY:       { label: '账单核销', roles: ['finance', 'director'], style: 'primary' },
  INV_GEN:       { label: '生成当期账单', roles: ['finance', 'director'], style: 'primary' },
  SETTLE_SUBMIT: { label: '报送结算批次', roles: ['finance', 'director'], style: 'primary' },
  SETTLE_DONE:   { label: '登记回款', roles: ['finance', 'director'], style: 'primary' },
  SETTINGS_EDIT: { label: '修改政策参数', roles: ['director'], style: 'primary' },
  DATA_RESET:    { label: '重置演示数据', roles: ['director', 'auditor'], style: 'danger' },
};

/* —— 其他枚举展示 —— */
export const WO_KINDS = {
  DELIVER: { label: '配送安装', chip: 'amber' }, REPAIR: { label: '上门维修', chip: 'blue' },
  CHECK: { label: '安全巡检', chip: 'teal' }, RECOVER: { label: '退租回收', chip: 'orange' },
  CLEAN: { label: '清洗消毒', chip: 'purple' },
};
export const WO_STATUS = { PENDING: { label: '待接单', chip: 'amber' }, DOING: { label: '处理中', chip: 'blue' }, DONE: { label: '已完成', chip: 'green' } };
export const ASSET_STATES = { IN: { label: '在库', chip: 'green' }, RENT: { label: '在租', chip: 'blue' }, FIX: { label: '维修中', chip: 'amber' }, CLEAN: { label: '消毒中', chip: 'purple' }, SCRAP: { label: '报废', chip: 'gray' } };
export const INV_STATUS = { UNPAID: { label: '待收款', chip: 'red' }, PART: { label: '部分收款', chip: 'amber' }, PAID: { label: '已结清', chip: 'green' } };
export const BENEFIT = { ACTIVE: { label: '待遇已生效', chip: 'green' }, PENDING: { label: '待生效/申请中', chip: 'amber' }, SUSPENDED: { label: '待遇暂停', chip: 'red' }, NONE: { label: '未申请', chip: 'gray' } };
export const SETTLE_STATUS = { PENDING: { label: '待申报', chip: 'amber' }, SUBMITTED: { label: '已申报', chip: 'blue' }, SETTLED: { label: '已回款', chip: 'green' } };
export const DIM_NAME = { adl: '日常生活活动能力', cog: '认知能力', per: '感知觉与沟通能力' };
export const DIM_LEVEL = {
  adl: ['可自理', '轻度受限', '部分需协助', '完全依赖'],
  cog: ['正常', '轻度受损', '中度受损', '重度受损'],
  per: ['正常', '轻度受损', '中度受损', '重度受损'],
};

export const hasPerm = (actionKey, role) => {
  if (role === 'auditor') return false;
  const a = ACTIONS[actionKey];
  return !!(a && (!a.roles || (TRANSITIONS_ROLES[actionKey] || a.roles || []).includes(role)));
};
/* 转移表里的角色汇总（避免权限双份定义） */
export const TRANSITIONS_ROLES = {};
for (const st in TRANSITIONS) for (const ac in TRANSITIONS[st]) TRANSITIONS_ROLES[ac] = (TRANSITIONS_ROLES[ac] || []).concat(TRANSITIONS[st][ac].roles);
/** 某状态下当前角色可执行的动作 */
export const actionsFor = (stateKey, role) => {
  if (role === 'auditor') return [];
  const t = TRANSITIONS[stateKey] || {};
  return Object.keys(t).filter(a => t[a].roles.includes(role)).map(a => ({ key: a, ...t[a], ...ACTIONS[a] }));
};
