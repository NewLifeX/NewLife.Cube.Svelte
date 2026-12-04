/**
 * 菜单图标解析。
 *
 * 后端菜单可能来自 MVC（FontAwesome 名如 `fa-table`）、Element Plus（`Menu`、`UserFilled`）
 * 或历史皮肤（中文关键字）。这里统一收敛为一组语义图标，未知图标回退圆点。
 */

/** 语义图标名 */
export type MenuIconName =
  | 'home'
  | 'user'
  | 'users'
  | 'setting'
  | 'table'
  | 'file'
  | 'chart'
  | 'bell'
  | 'shield'
  | 'book'
  | 'cart'
  | 'database'
  | 'star'
  | 'clock'
  | 'globe'
  | 'monitor'
  | 'tree'
  | 'link'
  | 'circle'
  | 'gauge'
  | 'map'
  | 'list'
  | 'apps'
  | 'attachment'
  | 'widget'
  | 'building';

/**
 * 精确别名：后端菜单 Icon 字段（Element Plus 组件名或实体语义名）→ 语义图标。
 *
 * 键为小写、去前缀、去分隔符后的紧凑写法。
 */
const ALIASES: Record<string, MenuIconName> = {
  // Element Plus 组件名（数据库当前主流）
  monitor: 'monitor',
  user: 'user',
  // 部门与用户必须区分：用户单人、部门多人
  userfilled: 'users',
  circleplus: 'shield',
  operation: 'list',
  menu: 'tree',
  timer: 'book',
  tools: 'setting',
  databoard: 'database',
  odometer: 'gauge',
  dataline: 'map',
  star: 'star',
  document: 'file',
  clock: 'clock',
  homefilled: 'home',
  files: 'file',
  // 实体语义名（后端可直接下发实体名作图标名）
  role: 'shield',
  log: 'book',
  db: 'database',
  lov: 'list',
  area: 'map',
  app: 'apps',
  attachment: 'attachment',
  cron: 'clock',
  cronjob: 'clock',
  widget: 'widget',
  tenant: 'building',
};

const RULES: Array<[MenuIconName, RegExp]> = [
  ['home', /home|dashboard|index|house|首页/],
  ['users', /users|team|role|group|member|department|tenant|用户组|角色|团队|部门|租户/],
  ['user', /user|person|account|profile|avatar|member|用户|账号|个人/],
  ['setting', /setting|gear|config|tool|option|preference|设置|配置|工具/],
  ['table', /table|list|grid|column|form|数据表|列表|表格/],
  ['file', /file|folder|document|attachment|archive|文件|目录|附件/],
  ['chart', /chart|graph|line|bar|pie|trend|data|analytics|图表|统计/],
  ['bell', /bell|notify|notification|message|消息|通知/],
  ['shield', /lock|shield|security|key|auth|permission|安全|权限|授权/],
  ['book', /book|read|school|knowledge|doc|手册|文档|学校|知识/],
  ['cart', /shop|cart|order|product|goods|商城|订单|商品/],
  ['database', /database|db|sql|server|存储|数据库/],
  ['star', /star|favorite|like|收藏|星/],
  ['clock', /clock|time|job|task|schedule|cron|作业|任务|定时|计划/],
  ['globe', /globe|world|language|locale|语言|国际化/],
  ['monitor', /monitor|cpu|performance|system|监控|性能|系统/],
  ['tree', /tree|sitemap|menu|hierarchy|菜单|树/],
  ['link', /link|external|url|链接|外链/],
];

/**
 * 解析菜单图标名。
 *
 * @param icon 后端下发的图标名（可为空）
 * @param alias 备用名称（通常是菜单实体名），`icon` 未命中时继续用它解析
 * @returns 语义图标名；未知返回 circle
 */
export function resolveMenuIcon(icon?: string | null, alias?: string | null): MenuIconName {
  return lookupIcon(icon) ?? lookupIcon(alias) ?? 'circle';
}

/** 单次图标查找；未命中返回 null */
function lookupIcon(icon?: string | null): MenuIconName | null {
  const text = (icon ?? '').trim().toLowerCase();
  if (!text) return null;
  const normalized = text.replace(/^(fa[bsr]?|fa-solid|fa-regular|el-icon-|icon-)/, '').replace(/[\s_-]+/g, '');
  const exact = ALIASES[normalized];
  if (exact) return exact;
  for (const [name, pattern] of RULES) {
    if (pattern.test(normalized)) return name;
  }
  return null;
}
