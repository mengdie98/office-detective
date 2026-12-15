import { officeRoles } from './office-roles';
export type Group = 'Innocent' | 'Meddler' | 'Underling' | 'Traitor';
export type Alignment = 'good' | 'evil';
export interface Role {
  id: string; name: string; group: Group; lies: boolean;
  disguise?: 'present' | 'absent' | 'suspected' | 'cop' | 'underling' | 'evil-guise' | 'ability';
  targets?: number; rule: string; source: string;
}
const make = (id: string, name: string, group: Group, rule: string, targets = 0,
  lies = false, disguise?: Role['disguise']): Role => ({
  id, name, group, rule: rule.replaceAll('Innocent', '老实人').replaceAll('Meddler', '搅局者').replaceAll('Underling', '爪牙').replaceAll('Traitor', '叛徒'), targets, lies, disguise,
  source: `https://dupery.miraheze.org/wiki/${id.replaceAll(' ', '_')}`,
});
export const roles: Role[] = [
  ...officeRoles,
  make('Therapist', '治疗师', 'Innocent', '调查：报告上下左右相邻邪恶数。说谎/玷污：0–4 中的错误数。'),
  make('Tailor', '裁缝', 'Innocent', '技能：选两个不同地址，判断阵营是否相同，可包含自己、死者、未调查者和已捕者。说谎/玷污：反转结果。', 2),
  make('Priest', '牧师', 'Innocent', '调查：固定说“我是牧师。”。说谎/玷污：只会说其他原版句子。诚实的伪装者也说固定句，不因此被视为说谎。'),
  make('Mathematician', '数学家', 'Innocent', '调查：所有信息检测为邪恶者的地址之和。说谎/玷污：随机偏移−4、−3、−2、−1、1、2、3或4，只取结果非负的偏移。'),
  make('Reporter', '记者', 'Innocent', '调查：到最近其他邪恶者的曼哈顿距离。说谎/玷污：随机取1–3，碰巧正确则加1。'),
  make('Blood Hound', '猎犬', 'Innocent', '调查：同一行或列最近邪恶的方向；最近距离并列则吠叫，无则嗅闻。说谎/玷污：六种结果中随机错误项。'),
  make('Mailman', '邮差', 'Innocent', '调查：指明一个在场和一个不在场身份，不选邮差。说谎/玷污：两部分都错误。'),
  make('Empath', '读心者', 'Innocent', '技能：目标为说谎/玷污的邪恶者或诚实的善良者时称其坚定，否则迷惑。说谎/玷污：反转。', 1),
  make('Vigilante', '法外义警', 'Innocent', '技能：目标检测为邪恶则击杀，否则无事；可以选自己和已捕者。说谎/玷污：总是落空。', 1),
  make('Doppelganger', '替身', 'Innocent', '技能：选择已调查、有技能的其他人。目标说谎/玷污则失败，否则复制其外观和技能。自己说谎/玷污也总失败。本局候选不与会计师共存。', 1),
  make('Romantic', '浪漫主义者', 'Innocent', '调查：报告一个相邻老实人恋人的地址。诚实且风流人士在场、未被玷污时，改称“我的爱人跟别人私奔了？！”。说谎/玷污：选爪牙，优先相邻，否则可不相邻。没有合适对象则爱自己。'),
  make('Weatherman', '天气预报员', 'Innocent', '调查：给出三个打乱的地址，分别为 Innocent、Meddler、Underling 或 Traitor（检查分类而非转换后的阵营）。说谎/玷污：三个地址均为 Innocent 或 Meddler。'),
  make('Partner', '搭档', 'Innocent', '开局已调查：报告一个未调查者的真实身份。说谎/玷污：报告未在场身份。无人可报则“你好，搭档！”。'),
  make('Skeptic', '怀疑论者', 'Innocent', '调查：报告另一个地址的阵营。检测名声为糟糕（1–2，或评论家生效）时拒绝信任你；说谎/玷污无视名声并报告反阵营。'),
  make('Private Eye', '私家侦探', 'Innocent', '第10小时：报告未调查 Underling 地址，没有则一无所获。说谎/玷污：报告非 Underling，优先未调查者。'),
  make('Researcher', '研究员', 'Innocent', '调查时随机确定研究分类。技能：判定目标是否属于该分类。说谎/玷污：反转判定。', 1),
  make('Gossip', '流言者', 'Innocent', '调查：报告某邪恶者的八方向邻居数。说谎/玷污：报告所有邪恶者都不具有的邻居数，优先选择棋盘上存在的数。'),
  make('Hermit', '隐士', 'Innocent', '若八邻域中有已调查、活着且未被捕的邪恶者，则不能调查。说谎/玷污：条件反转。'),
  make('Artist', '艺术家', 'Innocent', '调查：画出某邪恶者正在伪装的身份。说谎/玷污：画出在场且没有邪恶者伪装的 Innocent。无合法对象则白纸。'),
  make('Teacher', '教师', 'Innocent', '调查：报告左右相邻两列（不是自己所在列）的邪恶总数。说谎/玷污：错误数字。'),
  make('Librarian', '图书管理员', 'Innocent', '调查及之后每5小时：从邪恶最多的一列依次报地址，先报善良者。说谎/玷污：改选善良最多列并先报邪恶者。选列后不变。'),
  make('Good Cop', '好警察', 'Innocent', '技能：把目标的当前阵营变为自己的当前阵营；说谎/玷污不转换。真实好警察与坏警察同时在场。', 1),
  make('Drunkard', '酒鬼', 'Meddler', '说谎并伪装成未在场的善良身份。玷污不会使其变诚实。', 0, true, 'absent'),
  make('Copycat', '模仿者', 'Meddler', '诚实地伪装成在场的善良身份，但不能模仿送奶工。', 0, false, 'present'),
  make('Stalker', '跟踪狂', 'Meddler', '技能：复制八邻域目标的外观，目标玷污时必杀，否则51%击杀。自己说谎/玷污时从不杀人；复制后保持自己的真假状态。', 1),
  make('Bounty Hunter', '赏金猎人', 'Meddler', '开局玷污一个 Innocent；调查：给出包括其目标在内的两个地址。说谎/玷污不施加玷污，改报两个非 Innocent。中途复制此身份没有目标。'),
  make('Surgeon', '外科医生', 'Meddler', '第12小时：50%概率杀死一个 Innocent。说谎/玷污不杀人。'),
  make('Chatter Box', '话痨', 'Meddler', '调查额外耗2小时；同行有其他邪恶者再多耗1小时。说谎/玷污不额外耗时。'),
  make('Milkman', '送奶工', 'Meddler', '时间到达24小时后转为邪恶。说谎/玷污不变阵营。'),
  make('Fall Guy', '替罪羊', 'Meddler', '真实善良，信息检测时视为邪恶 Underling；名字和地址不变。玷污时检测为善良 Meddler。其他角色不能伪装成他。'),
  make('Mobster', '黑帮', 'Underling', '说谎并伪装成在场身份。', 0, true, 'present'),
  make('Poisoner', '下毒者', 'Underling', '玷污一个随机八方向 Innocent 邻居。说谎并伪装成候选身份。', 0, true, 'suspected'),
  make('Accountant', '会计师', 'Underling', '存活且自由时，选择地址的技能实际命中下一个角色地址，末地址循环到首地址。说谎并伪装候选身份。', 0, true, 'suspected'),
  make('Conman', '诈骗犯', 'Underling', '诚实地伪装成在场身份；逮捕后仍不揭露真实身份。', 0, false, 'present'),
  make('Serial Killer', '连环杀手', 'Underling', '每9小时杀死一个上下左右相邻的善良者；死亡/被捕后停止。说谎并伪装候选身份。', 0, true, 'suspected'),
  make('Scoundrel', '恶棍', 'Underling', '除非只剩自己一个活着且自由的真实邪恶者，否则不能逮捕或击杀；失败的逮捕仍耗时。'),
  make('Bad Cop', '坏警察', 'Underling', '伪装成好警察且不说谎，其技能把目标变为自己的当前阵营。真实好警察必同时在场。', 0, false, 'cop'),
  make('Judge', '法官', 'Traitor', '10小时起，每次调查后概率封锁继续调查，须尝试逮捕解锁。初始30%，每次未触发+20%，触发重置并冷却4小时。说谎并伪装未在场身份。', 0, true, 'absent'),
  make('Idol', '偶像', 'Traitor', '玷污上下左右的 Innocent 邻居。说谎并伪装未在场身份。', 0, true, 'absent'),
  make('Hitman', '职业杀手', 'Traitor', '每4小时杀死一个未调查者，死亡/被捕后停止。目标权重 Innocent/Meddler/Underling/Traitor 为20/20/5/1，可误杀自己。说谎并伪装未在场身份。', 0, true, 'absent'),
];
export const byId = Object.fromEntries(roles.map(r => [r.id, r])) as Record<string, Role>;
export const groups: Group[] = ['Innocent', 'Meddler', 'Underling', 'Traitor'];
export const groupNames: Record<Group, string> = { Innocent: '老实人', Meddler: '搅局者', Underling: '爪牙', Traitor: '叛徒' };
export const name = (id: string) => `${byId[id]?.name ?? id}`;
export const initialAlignment = (r: Role): Alignment => ['Underling', 'Traitor'].includes(r.group) ? 'evil' : 'good';
export const canDisguiseAs = (r: Role) => initialAlignment(r) === 'good' && !r.disguise && r.id !== 'Fall Guy' && r.id !== 'Plant';
