import { byId } from './roles';
import { clockRoles } from './office-roles';
import type { Person } from './engine';

export const specialRules: Record<string, string> = {
  'Good Cop': '真实好警察与真实坏警察必须同时在场或同时不在场；本版候选也成对。伪装成好警察不等于真实在场。',
  'Bad Cop': '必须与真实好警察配对在场；本版候选也成对。伪装或仅在候选中不算真实配对。',
  Gentleman: '上下左右至少有一名真实、具有主动技能的老实人（包括选身份或地点的技能，不包括纯被动能力）。本版也对绅士的伪装者施加该生成约束。初始技能未消耗；仍可能受到玷污等规则影响。',
  Romantic: '真实身份或诚实伪装在场时，上下左右至少有一名真实老实人作为初始爱人。',
  Casanova: '必须有真实浪漫主义者在场，并位于其初始爱人的八方向周围。',
  Barkeep: '预留一个搅局者名额转为唯一酒鬼，不增加总人数；转化前身份保留为其伪装及候选。仅有酒保候选但酒保不在场时，不能有真实酒鬼。',
  Drunkard: '每种真实身份至多一人；酒保只在候选而不在场时，酒鬼不能真实在场。',
  Fugitive: '另有不能调查的角色在场。本版以真实漂泊旅人满足，不用伪装或候选充数。',
  Sawbones: '至少两名真实爪牙在场。',
  Preacher: '候选须包含至少一名真实不在场的叛徒，供被捕时呈现；低难无叛徒候选时不生成。',
  Landlord: '至少有一名八方向邻居作为开局阻挡目标。',
  Poisoner: '至少有一名八方向真实老实人邻居作为开局玷污目标。',
  Idol: '上下左右至少有一名真实老实人。',
  Detractor: '上下左右至少有一名真实老实人；本版同时保留一名不相邻老实人，使优秀名声开局有合法目标。',
  'Serial Killer': '上下左右至少有一名真实老实人；只有善良搅局者不满足此生成条件。',
  Kingpin: '八方向周围至少有一名真实老实人。',
  Interceptor: '同行或同列至少有一名真实、具有主动技能的老实人。',
  Mole: '位于案发现场的八方向周围。',
  Sniper: '位于钟楼上下左右相邻格。',
  'Cleanup Crew': '真实在场时，现场显示为血迹并额外保留一格血迹；不得覆盖人物或超过地图容量。',
  Doppelganger: '候选不与会计师或扰频者共存。',
  Accountant: '候选不与替身共存；真实在场不与扰频者共存。',
  Scrambler: '候选不与替身共存；真实在场不与会计师共存。',
  Weatherman: '候选中必须有搅局者；本版类别下限已保证。',
  Copycat: '伪装为真实在场的合法善良身份，不可模仿送奶工。',
  Jinx: '伪装为真实在场的老实人。',
  Plant: '伪装为真实邪恶者正在使用的伪装；不能仅从候选推定。',
  Wannabe: '开局选择真实在场爪牙为揭露目标，自己扮演的爪牙也须真实在场，两者可以不同。',
};
export function specialRule(id: string) {
  const location = clockRoles.includes(id) ? '本版地点规则：仅真实在场才配置共享钟楼；只有候选或伪装不额外生成钟楼。' : '';
  return [specialRules[id] ?? '每种真实身份至多一人。无额外配对或位置生成条件；伪装仍须符合身份规则。', location].filter(Boolean).join(' ');
}
export function validOfficeLayout(people: Person[], candidates: string[], crimeTile: number, clockTile: number | null) {
  const has = (id: string) => people.some(p => p.realRole === id);
  const suspected = (id: string) => candidates.includes(id);
  if (has('Good Cop') !== has('Bad Cop') || suspected('Good Cop') !== suspected('Bad Cop')) return false;
  if (has('Casanova') && !has('Romantic') || has('Barkeep') && !has('Drunkard') || has('Fugitive') && !has('Wanderer')) return false;
  if (suspected('Barkeep') && !has('Barkeep') && has('Drunkard')) return false;
  if (has('Sawbones') && people.filter(p => byId[p.realRole].group === 'Underling').length < 2) return false;
  if (has('Preacher') && !candidates.some(id => byId[id].group === 'Traitor' && !has(id))) return false;
  if (suspected('Doppelganger') && (suspected('Accountant') || suspected('Scrambler')) || has('Accountant') && has('Scrambler')) return false;
  const size = people[0].boardSize;
  const dist = (a: number, b: number) => Math.abs(Math.floor(a / size) - Math.floor(b / size)) + Math.abs(a % size - b % size);
  const around = (a: number, b: number) => a !== b && Math.max(Math.abs(Math.floor(a / size) - Math.floor(b / size)), Math.abs(a % size - b % size)) === 1;
  const innocent = (p: Person) => byId[p.realRole].group === 'Innocent';
  for (const p of people) {
    const adjacent = people.filter(t => t !== p && dist(p.tile, t.tile) === 1);
    if ((p.realRole === 'Gentleman' || p.appearance === 'Gentleman') && !adjacent.some(t => innocent(t) && !!byId[t.realRole].targets)) return false;
    if (['Romantic', 'Idol', 'Detractor', 'Serial Killer'].includes(p.realRole) && !adjacent.some(innocent)) return false;
    if (p.realRole === 'Detractor' && !people.some(t => innocent(t) && dist(p.tile, t.tile) !== 1)) return false;
    if (['Kingpin', 'Poisoner'].includes(p.realRole) && !people.some(t => innocent(t) && around(p.tile, t.tile))) return false;
    if (p.realRole === 'Landlord' && !people.some(t => around(p.tile, t.tile))) return false;
    if (p.realRole === 'Mole' && !around(p.tile, crimeTile)) return false;
    if (p.realRole === 'Sniper' && (clockTile === null || dist(p.tile, clockTile) !== 1)) return false;
    if (p.realRole === 'Interceptor' && !people.some(t => innocent(t) && byId[t.realRole].targets && (Math.floor(t.tile / size) === Math.floor(p.tile / size) || t.tile % size === p.tile % size))) return false;
    if (p.realRole === 'Romantic' || p.appearance === 'Romantic' && !p.lying) {
      const lover = people.find(t => t.address === p.targets.Romantic);
      const casanova = people.find(t => t.realRole === 'Casanova');
      if (!lover || !innocent(lover) || dist(p.tile, lover.tile) !== 1 || casanova && !around(casanova.tile, lover.tile)) return false;
    }
  }
  return true;
}
