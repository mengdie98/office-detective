import { byId, groups, groupNames, name, type Group, type Alignment } from './roles';
import { visibleTitle, hasPlayerKnowledge } from './presentation';
import { MAX_REPUTATION, clampReputation, reputationTier } from './reputation';
import { difficultyFor, countGroups, type Counts, type Difficulty } from './difficulty';
import { generate } from './generation';
import { officeInitialize, officeRefresh, officeAnnounce, officeInvestigate, officeTick, officeAbility, officeArrest, officeClose, officeBlocked, reputationStatus, active, obscureText } from './office-engine';

import { record, syncTaint, beginTracking, changeAlignment, type EffectRecord } from './provenance';

export interface Snapshot { hour: number; kind: string; text: string; appearance: string; originalText?: string; originalAppearance?: string; obscuredBy?: number[] }
export interface Person {
  effects?: EffectRecord[];
  address: number; tile: number; boardSize: 3 | 4; obscured?: boolean; identityKnown?: boolean; publicRole?: string; publicRevealed?: boolean; realRole: string; appearance: string; alignment: Alignment;
  detectedRole: string; detectedGroup: Group; detectedAlignment: Alignment;
  lying: boolean; taintSources: number[]; dead: boolean; arrested: boolean;
  investigated: boolean; revealed: boolean; investigatedAt?: number;
  spent: string[]; snapshots: Snapshot[]; targets: Record<string, number>;
  study?: Group; libraryColumn?: number; libraryRead: number[];
}
export interface Campaign { stage: number; totalStages: number; level: number }
export interface Game {
  reputationRules?: 1; stageEntryReputation?: number;
  version: 3; boardSize: 3 | 4; difficulty: Difficulty | null; initialStats: Counts | null; campaign: Campaign | null;
  legacyDifficulty?: { level: number; stageRoll: number; score: number };
  clockTile: number | null; bloodTile: number | null; clockSchedule: number[]; clockRings: number[];
  seed: string; rng: number; hour: number; reputation: number;
  people: Person[]; crimeTile: number; candidates: string[];
  log: { hour: number; text: string }[]; notes: Record<string, string>;
  status: 'playing' | 'won' | 'lost'; verdict: string;
  judgeLock: boolean; judgeChance: number; judgeLast: number;
}
export type Action =
  | { type: 'investigate' | 'arrest'; address: number }
  | { type: 'ability'; address: number; targets: number[]; roleId?: string; location?: number }
  | { type: 'close' }
  | { type: 'note'; key: string; text: string };
const hash = (text: string) => { let n = 2166136261; for (const c of text) n = Math.imul(n ^ c.charCodeAt(0), 16777619); return n >>> 0 || 1; };
function random(g: Game) { g.rng = (g.rng + 0x6D2B79F5) >>> 0; let t = g.rng; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
function pick<T>(g: Game, items: T[]): T | undefined { return items[Math.floor(random(g) * items.length)]; }
function shuffle<T>(g: Game, items: T[]): T[] { const out = [...items]; for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random(g) * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; }
const row = (p: Person) => Math.floor(p.tile / p.boardSize);
const col = (p: Person) => p.tile % p.boardSize;
export const distance = (a: Person, b: Person) => Math.abs(row(a) - row(b)) + Math.abs(col(a) - col(b));
const near = (a: Person, b: Person, diagonal = false) => a !== b && (diagonal ? Math.max(Math.abs(row(a) - row(b)), Math.abs(col(a) - col(b))) === 1 : distance(a, b) === 1);
export const alive = (p: Person) => !p.dead && !p.arrested;
const falsehood = (p: Person) => p.lying || p.taintSources.length > 0 || p.realRole === 'Wannabe';
const has = (p: Person, id: string) => p.realRole === id || p.appearance === id;
const evil = (p: Person) => p.detectedAlignment === 'evil';
const innocent = (p: Person) => p.detectedGroup === 'Innocent';
const log = (g: Game, text: string) => g.log.push({ hour: g.hour, text });
function say(g: Game, p: Person, text: string, kind = '证词') {
  const originalText = text;
  if (p.obscured) text = obscureText(text);
  p.snapshots.push({ hour: g.hour, kind, text, appearance: p.obscured ? '' : p.appearance, originalText, originalAppearance: p.appearance,
    obscuredBy: p.effects?.filter(e => e.kind === 'obscure' && e.endedAt === undefined && e.source !== null).map(e => e.source!) });
  // The log is the player's permanent notebook; no hidden identity is included.
  if (hasPlayerKnowledge(p)) log(g, `#${p.address} ${kind}：${text}`);
}
function present(g: Game) { return g.people.map(p => p.realRole); }
function absent(g: Game) { return g.candidates.filter(id => !present(g).includes(id)); }
function wrongNumber(g: Game, actual: number, max: number) { return pick(g, Array.from({ length: max + 1 }, (_, i) => i).filter(n => n !== actual))!; }

// Continuous effects recompute detection/status, never regenerate statements.
function refresh(g: Game) {
  for (const p of g.people) p.taintSources = [];
  for (const source of g.people) {
    if (!alive(source)) continue;
    const add = (target: Person) => { if (byId[target.realRole].group === 'Innocent') target.taintSources.push(source.address); };
    if (has(source, 'Poisoner')) { const t = g.people.find(p => p.address === source.targets.Poisoner); if (t) add(t); }
    if (has(source, 'Idol')) for (const p of g.people.filter(p => near(source, p))) add(p);
  }
  // Resolve native poison/idol before bounty effects. A tainted bounty appearance cannot taint.
  for (const source of g.people) {
    if (alive(source) && has(source, 'Bounty Hunter') && !falsehood(source)) {
      const t = g.people.find(p => p.address === source.targets['Bounty Hunter']);
      if (t && byId[t.realRole].group === 'Innocent') t.taintSources.push(source.address);
    }
  }
  officeRefresh(g, context(g));
  syncTaint(g);
  for (const p of g.people) {
    p.detectedRole = p.realRole;
    p.detectedGroup = byId[p.realRole].group;
    p.detectedAlignment = p.alignment;
    if (p.realRole === 'Fall Guy' && !p.taintSources.length) { p.detectedGroup = 'Underling'; p.detectedAlignment = 'evil'; }
  }
}
function initializeTargets(g: Game) {
  for (const p of g.people) {
    if (has(p, 'Poisoner')) { const t = pick(g, g.people.filter(t => near(p, t, true) && byId[t.realRole].group === 'Innocent')); if (t) p.targets.Poisoner = t.address; }
    if (has(p, 'Bounty Hunter') && !p.lying) { const t = pick(g, g.people.filter(t => byId[t.realRole].group === 'Innocent')); if (t) p.targets['Bounty Hunter'] = t.address; }
  }
}

export function newGame(seed: string, level = 0, campaign?: Campaign, entryReputation = MAX_REPUTATION): Game {
  const reputation = clampReputation(entryReputation);
  const g: Game = { version: 3, reputationRules: 1, stageEntryReputation: reputation, seed, rng: hash(seed), hour: 0, reputation, people: [], crimeTile: 0,
    boardSize: 3, difficulty: null, initialStats: null, campaign: null, clockTile: null, bloodTile: null, clockSchedule: [], clockRings: [],
    candidates: [], log: [], notes: {}, status: 'playing', verdict: '', judgeLock: false, judgeChance: .3, judgeLast: -100 };
  g.campaign = campaign ? { ...campaign } : { stage: 1, totalStages: 7 + Math.floor(random(g) * 3), level };
  g.rng = hash(`${seed}:stage:${g.campaign.stage}`);
  g.difficulty = difficultyFor(g.campaign.level, g.campaign.stage, g.campaign.totalStages, () => random(g));
  g.boardSize = g.difficulty.boardSize;
  Object.assign(g, generate(g.difficulty, () => random(g)));
  g.initialStats = countGroups(g.people.map(p => p.realRole), id => byId[id].group);
  initializeTargets(g); refresh(g);
  officeInitialize(g, context(g)); refresh(g);
  log(g, `新案「${seed}」：${g.people.length} 位住户。开局分类：${groups.map(group => `${groupNames[group]}${g.initialStats![group]}`).join(" / ")}。`);
  const starters = g.people.filter(p => ['Partner', 'Gentleman', 'Publisher'].includes(p.appearance) && !officeBlocked(g, p));
  for (const p of starters) { p.investigated = true; p.investigatedAt = 0; }
  for (const p of starters) { officeInvestigate(g, p, context(g)); if (!p.dead) announce(g, p); }
  return g;
}
export function nextStage(g: Game): Game {
  if (g.status !== 'won' || reputationTier(g.reputation) === 'failed' || !g.campaign || g.campaign.stage >= g.campaign.totalStages) throw new Error('当前不能进入下一关。');
  // Pure transition: repeated calls from the same completed save never stack recovery.
  return newGame(g.seed, g.campaign.level, { ...g.campaign, stage: g.campaign.stage + 1 }, clampReputation(g.reputation + 1));
}
export function retryStage(g: Game): Game {
  if (g.status === 'playing' || !g.campaign) throw new Error('请先结束当前案件。');
  return newGame(g.seed, g.campaign.level, g.campaign, g.stageEntryReputation ?? Math.max(1, clampReputation(g.reputation)));
}
function context(g: Game) {
  return { random: () => random(g), pick: <T>(items: T[]) => pick(g, items), shuffle: <T>(items: T[]) => shuffle(g, items),
    say: (p: Person, text: string, kind?: string) => say(g, p, text, kind), log: (text: string) => log(g, text),
    kill: (p: Person, source?: Person) => kill(g, p, source), near, distance, bad: falsehood, refresh: () => refresh(g),
    announce: (p: Person) => announce(g, p), copy: (p: Person, t: Person) => copyAppearance(g, p, t) };
}

function announce(g: Game, p: Person) {
  if (p.revealed && p.appearance !== p.realRole) return;
  const bad = falsehood(p), others = g.people.filter(t => t !== p), evils = g.people.filter(evil);
  const select = (items: Person[]) => pick(g, items);
  let text: string | undefined;
  if (officeAnnounce(g, p, context(g))) return;
  switch (p.appearance) {
    case 'Therapist': {
      const n = others.filter(t => near(p, t) && evil(t)).length;
      text = `我的上下左右邻居中有 ${bad ? wrongNumber(g, n, 4) : n} 位邪恶者。`; break;
    }
    case 'Priest': text = bad ? pick(g, ['我是木师。', '我是修士。', '我感觉不太好……', '我是好牧师吗？', '我是神圣的牧师吗？', '你来祈祷了吗？', '我曾是牧师。', '我将成为牧师。'])! : '我是牧师。'; break;
    case 'Mathematician': {
      let n = evils.reduce((sum, t) => sum + t.address, 0);
      if (bad) n += pick(g, [-4, -3, -2, -1, 1, 2, 3, 4].filter(offset => n + offset >= 0))!;
      text = `我算出的邪恶地址之和是 ${n}。`; break;
    }
    case 'Reporter': {
      let d = Math.min(...others.filter(evil).map(t => distance(p, t)));
      if (bad) { const n = 1 + Math.floor(random(g) * 3); d = n === d ? n + 1 : n; }
      text = Number.isFinite(d) ? `距最近的其他邪恶者 ${d} 步。` : '没有找到其他邪恶者。'; break;
    }
    case 'Blood Hound': {
      const line = others.filter(t => evil(t) && (row(p) === row(t) || col(p) === col(t)));
      const min = Math.min(...line.map(t => distance(p, t)));
      const closest = line.filter(t => distance(p, t) === min);
      let result = '嗅闻';
      if (closest.length > 1) result = '汪汪汪';
      else if (closest.length === 1) { const t = closest[0]; result = row(t) < row(p) ? '指北' : row(t) > row(p) ? '指南' : col(t) < col(p) ? '指西' : '指东'; }
      if (bad) result = pick(g, ['指北', '指东', '指南', '指西', '汪汪汪', '嗅闻'].filter(x => x !== result))!;
      text = result; break;
    }
    case 'Mailman': {
      const a = pick(g, present(g).filter(id => id !== 'Mailman'));
      const b = pick(g, absent(g).filter(id => id !== 'Mailman'));
      text = a && b ? `${name(bad ? b : a)} 在镇上；${name(bad ? a : b)} 不在镇上。` : '没有可投递的身份配对。'; break;
    }
    case 'Romantic': {
      if (!bad && g.people.some(t => t.realRole === 'Casanova' && !t.taintSources.length)) {
        text = '我的爱人跟别人私奔了？！'; break;
      }
      const options = bad ? others.filter(t => t.detectedGroup === 'Underling') : others.filter(t => near(p, t) && innocent(t));
      const local = options.filter(t => near(p, t));
      const t = !bad && p.targets.Romantic ? g.people.find(t => t.address === p.targets.Romantic) : select(local.length ? local : options);
      text = t ? `我爱 #${t.address}！` : '我爱我自己！'; break;
    }
    case 'Weatherman': {
      let addresses: number[];
      if (bad) addresses = shuffle(g, g.people.filter(t => ['Innocent', 'Meddler'].includes(t.detectedGroup))).slice(0, 3).map(t => t.address);
      else addresses = [select(others.filter(innocent)), select(g.people.filter(t => t.detectedGroup === 'Meddler')), select(g.people.filter(t => ['Underling', 'Traitor'].includes(t.detectedGroup)))].filter((t): t is Person => !!t).map(t => t.address);
      text = `今日预报：${shuffle(g, addresses).map(a => `#${a}`).join('、')}。${addresses.length < 3 ? '缺少一种分类。' : ''}`; break;
    }
    case 'Partner': {
      const t = select(others.filter(t => !t.investigated));
      text = t ? `#${t.address} 是 ${name(bad ? pick(g, absent(g))! : t.detectedRole)}。` : '你好，搭档！'; break;
    }
    case 'Skeptic': {
      const t = select(others);
      text = !bad && reputationStatus(g) === 'poor' ? '抱歉，你不值得信任。' : t ? `#${t.address} 是${(bad ? !evil(t) : evil(t)) ? '邪恶' : '善良'}的。` : '没有其他人。'; break;
    }
    case 'Researcher': p.study ??= pick(g, groups)!; text = `我研究的是${groupNames[p.study]}。`; break;
    case 'Gossip': {
      const count = (t: Person) => g.people.filter(x => near(t, x, true)).length;
      const counts = evils.map(count);
      let n = pick(g, counts);
      if (bad) {
        const possible = [...new Set(g.people.map(count))].filter(n => !counts.includes(n));
        n = pick(g, possible.length ? possible : Array.from({ length: 10 }, (_, i) => i).filter(n => !counts.includes(n)));
      }
      text = n === undefined ? '我没有听到邪恶者的消息。' : `某位邪恶者有 ${n} 位八方向邻居。`; break;
    }
    case 'Artist': {
      const guises = evils.filter(t => t.appearance !== t.realRole).map(t => t.appearance);
      const options = bad ? g.people.filter(t => byId[t.realRole].group === 'Innocent' && t.appearance === t.realRole && !guises.includes(t.realRole)).map(t => t.realRole) : guises;
      const id = pick(g, options); text = id ? `我画了 ${name(id)}。` : '我画了一张白纸。'; break;
    }
    case 'Teacher': {
      const n = evils.filter(t => Math.abs(col(p) - col(t)) === 1).length;
      text = `相邻两列共有 ${bad ? wrongNumber(g, n, 8) : n} 位邪恶学生。`; break;
    }
    case 'Librarian': library(g, p); return;
    case 'Bounty Hunter': {
      if (p.targets.copiedBounty) { text = '我来晚了，没有目标。'; break; }
      if (bad) { const ts = shuffle(g, g.people.filter(t => !innocent(t))).slice(0, 2); text = ts.length === 2 ? `我的目标是 #${ts[0].address} 或 #${ts[1].address}。` : '我来晚了，没有目标。'; }
      else { const a = p.targets['Bounty Hunter']; const t = select(g.people.filter(t => t.address !== a)); text = a && t ? `我的目标是 ${shuffle(g, [a, t.address]).map(a => `#${a}`).join(' 或 ')}。` : '我来晚了，没有目标。'; } break;
    }
  }
  if (text !== undefined) say(g, p, text, '调查声明');
}

function library(g: Game, p: Person) {
  const bad = falsehood(p);
  if (p.libraryColumn === undefined) {
    const columns = Array.from({ length: g.boardSize }, (_, i) => i);
    const scores = columns.map(c => g.people.filter(t => col(t) === c && (bad ? !evil(t) : evil(t))).length);
    p.libraryColumn = pick(g, columns.filter(c => scores[c] === Math.max(...scores)))!;
  }
  const candidates = g.people.filter(t => col(t) === p.libraryColumn && !p.libraryRead.includes(t.address));
  const priority = candidates.filter(t => bad ? evil(t) : !evil(t));
  const t = pick(g, priority.length ? priority : candidates);
  if (t) { p.libraryRead.push(t.address); say(g, p, `我读到了 #${t.address}。`, '定时阅读'); }
  else if (!p.libraryRead.length) say(g, p, '这一列没有住户。', '定时阅读');
}
function protectedScoundrel(g: Game, p: Person) {
  return p.realRole === 'Scoundrel' && !p.taintSources.length && g.people.some(t => t !== p && alive(t) && t.alignment === 'evil');
}
function kill(g: Game, p: Person, source?: Person) {
  if (p.dead || protectedScoundrel(g, p)) return;
  record(g, p, 'death', source);
  p.dead = true;
  log(g, `#${p.address} 死亡。现场未揭露其真实身份，技能不可再用。`);
  refresh(g);
}
function tick(g: Game) {
  g.hour++;
  // Explicit stable order: alignment -> detection -> timed information -> killings -> refresh.
  for (const p of g.people) if (!p.dead && has(p, 'Milkman') && g.hour === 24 && !falsehood(p)) changeAlignment(g, p, 'evil', p);
  refresh(g);
  for (const p of g.people) {
    if (p.dead || (p.revealed && p.appearance !== p.realRole)) continue;
    if (p.appearance === 'Private Eye' && g.hour === 10) {
      const bad = falsehood(p);
      const options = g.people.filter(t => bad ? t.detectedGroup !== 'Underling' : t.detectedGroup === 'Underling' && !t.investigated);
      const unseen = options.filter(t => !t.investigated);
      const t = pick(g, unseen.length ? unseen : options);
      say(g, p, t ? `#${t.address} 是爪牙。` : '我一无所获。', '第10小时报告');
    }
    if (p.appearance === 'Librarian' && p.investigatedAt !== undefined && g.hour > p.investigatedAt && (g.hour - p.investigatedAt) % 5 === 0) library(g, p);
  }
  for (const p of g.people) {
    if (!alive(p)) continue;
    if (has(p, 'Surgeon') && g.hour === 12 && !falsehood(p) && random(g) < .5) {
      const t = pick(g, g.people.filter(t => !t.dead && innocent(t))); if (t) kill(g, t, p);
    }
    if (has(p, 'Serial Killer') && g.hour % 9 === 0) {
      const t = pick(g, g.people.filter(t => !t.dead && near(p, t) && !evil(t))); if (t) kill(g, t, p);
    }
    if (has(p, 'Hitman') && g.hour % 4 === 0) {
      const weighted = g.people.filter(t => !t.dead && !t.arrested && !t.investigated).flatMap(t => Array<Person>(byId[t.realRole].group === 'Traitor' ? 1 : byId[t.realRole].group === 'Underling' ? 5 : 20).fill(t));
      const t = pick(g, weighted); if (t) kill(g, t, p);
    }
  }
  officeTick(g, context(g));
  refresh(g);
}
function pass(g: Game, hours: number) { for (let i = 0; i < hours; i++) tick(g); }
export function skillRole(p: Person) {
  // True reveals stop offering disguised skills; public claims are not true reveals.
  return byId[p.revealed ? p.realRole : p.appearance];
}
export function abilityAvailable(p: Person) { return !p.dead && hasPlayerKnowledge(p) && !!skillRole(p).targets && !p.spent.includes(p.appearance); }
function copyAppearance(g: Game, p: Person, t: Person) {
  record(g, p, 'appearance', t, p.appearance, t.appearance);
  p.appearance = t.appearance;
  p.study = undefined; p.libraryColumn = undefined; p.libraryRead = [];
  p.investigatedAt = g.hour;
  // Initialization-only Bounty Hunter taint is deliberately not installed on copying.
  delete p.targets['Bounty Hunter'];
  if (p.appearance === 'Bounty Hunter') p.targets.copiedBounty = 1;
  say(g, p, `现在呈现为 ${name(p.appearance)}。`, '复制');
  announce(g, p);
}
function useAbility(g: Game, p: Person, requested: Person[]) {
  const r = skillRole(p);
  const shifted = g.people.some(t => alive(t) && has(t, 'Accountant'));
  const ts = active(g, 'Scrambler') ? shuffle(g, g.people).slice(0, requested.length) : requested.map(t => shifted ? g.people[t.address % g.people.length] : t);
  officeAbility(g, p, ts, context(g));
  const bad = falsehood(p);
  const t = ts[0];
  p.spent.push(p.appearance);
  log(g, `#${p.address} 使用技能，选择 ${requested.map(t => `#${t.address}`).join('、')}。`);
  // Only announced results expose redirected addresses, never the hidden accountant.
  switch (r.id) {
    case 'Tailor': {
      const same = ts[0].detectedAlignment === ts[1].detectedAlignment;
      say(g, p, `#${ts[0].address} 与 #${ts[1].address} 阵营${(bad ? !same : same) ? '相同' : '不同'}。`, '技能'); break;
    }
    case 'Empath': {
      const committed = evil(t) === (t.lying || t.taintSources.length > 0);
      say(g, p, `#${t.address} 很${(bad ? !committed : committed) ? '坚定' : '迷惑'}。`, '技能'); break;
    }
    case 'Researcher': {
      p.study ??= pick(g, groups)!;
      const match = t.detectedGroup === p.study;
      say(g, p, `#${t.address} ${(bad ? !match : match) ? '属于' : '不属于'}${groupNames[p.study]}。`, '技能'); break;
    }
    case 'Vigilante':
      if (!bad && evil(t)) { say(g, p, `正义降临于 #${t.address}。`, '技能'); kill(g, t, p); }
      else say(g, p, `我没击中 #${t.address}。`, '技能');
      break;
    case 'Good Cop':
      if (!bad) changeAlignment(g, t, p.alignment, p);
      say(g, p, `我与 #${t.address} 交了朋友。`, '技能'); break;
    case 'Doppelganger':
      if (bad || falsehood(t)) say(g, p, '有些地方不对劲。', '技能');
      else copyAppearance(g, p, t);
      break;
    case 'Stalker': {
      const shouldKill = !bad && (t.taintSources.length > 0 || random(g) < .51);
      copyAppearance(g, p, t); if (shouldKill) kill(g, t, p); break;
    }
  }
  refresh(g);
}

function investigationCost(g: Game, p: Person) {
  return 2 + (p.appearance === 'Chatter Box' && !falsehood(p)
    ? 2 + Number(g.people.some(t => t !== p && row(t) === row(p) && evil(t))) : 0);
}

export function dispatch(original: Game, action: Action): { game: Game; error?: string } {
  const fail = (error: string) => ({ game: original, error });
  if (action.type === 'note') {
    const g = structuredClone(original); g.notes[action.key] = action.text.slice(0, 4000); if (g.initialStats) Object.freeze(g.initialStats); return { game: g };
  }
  if (original.status !== 'playing') return fail('案件已结束，请开新局。');
  const g = structuredClone(original);
  beginTracking(g);
  const p = 'address' in action ? g.people.find(p => p.address === action.address) : undefined;
  switch (action.type) {
    case 'investigate': {
      if (!p || p.dead || p.arrested || p.investigated) return fail('该地址不能调查；查看已记录的信息不消耗时间。');
      const cost = investigationCost(g, p);
      const threat = g.people.some(t => near(p, t, true) && t.investigated && alive(t) && evil(t));
      const hermitBlocked = p.appearance === 'Hermit' && (falsehood(p) ? !threat : threat);
      if (officeBlocked(g, p) || g.judgeLock || hermitBlocked) {
        log(g, `无法调查 #${p.address}`);
        pass(g, cost);
        break;
      }
      p.investigated = true; p.investigatedAt = g.hour;
      officeInvestigate(g, p, context(g));
      log(g, `调查 #${p.address}，公开身份为 ${visibleTitle(g, p)}。`);
      if (!p.dead) announce(g, p);
      pass(g, cost);
      if (g.people.some(t => alive(t) && has(t, 'Judge')) && g.hour >= 10 && g.hour - g.judgeLast >= 4) {
        if (random(g) < g.judgeChance) { g.judgeLock = true; g.judgeChance = .3; g.judgeLast = g.hour; log(g, '法槌响起：调查被封锁，直到下一次逮捕尝试。'); }
        else g.judgeChance = Math.min(1, g.judgeChance + .2);
      }
      break;
    }
    case 'arrest': {
      if (!p || p.dead || p.arrested) return fail('只能逮捕活着且未被捕的住户。');
      g.judgeLock = false;
      if (protectedScoundrel(g, p)) { log(g, `无法逮捕 #${p.address}`); pass(g, 1); break; }
      if (officeArrest(g, p, context(g))) { pass(g, 1); break; }
      {
        const wasInvestigated = p.investigated;
        record(g, p, 'arrest');
        p.arrested = true;
        // A true reveal is permanent; arrest disguises never undo Wannabe's reveal.
        if (!p.revealed) {
          const hidden = p.realRole === 'Conman' || (active(g, 'Smoker') && byId[p.realRole].group === 'Underling' && p.realRole !== 'Preacher');
          if (!hidden && p.realRole === 'Preacher' && !p.taintSources.length && p.publicRole) p.publicRevealed = true;
          else if (!hidden) p.revealed = true;
        }
        if (p.alignment === 'good') { const loss = 2 * (active(g, 'Critic') ? 2 : 1) * (has(p, 'Youngster') && !falsehood(p) ? 2 : 1); g.reputation -= loss; log(g, active(g, 'Smoker') ? `已处理 #${p.address} 的逮捕，名声被隐藏。` : `误捕 #${p.address}：名声 -${loss}。`); }
        else log(g, active(g, 'Smoker') ? `已处理 #${p.address} 的逮捕，名声被隐藏。` : `逮捕 #${p.address}：名声未降低。`);
        if (p.revealed || p.publicRevealed) log(g, `#${p.address} 揭露为 ${p.obscured ? '被遮蔽的身份' : name(p.revealed ? p.realRole : p.publicRole ?? p.appearance)}。`);
        else if (!wasInvestigated) { p.investigated = true; p.investigatedAt = g.hour; announce(g, p); }
        refresh(g);
      }
      pass(g, 1); break;
    }
    case 'ability': {
      if (!p || !abilityAvailable(p)) return fail('此技能尚未开放、已经使用或角色已死亡。');
      const r = skillRole(p);
      if (['Mythomaniac', 'Alerter'].includes(r.id)) {
        if (r.id === 'Mythomaniac' && (!action.roleId || !g.candidates.includes(action.roleId) || byId[action.roleId].group !== 'Innocent')) return fail('请选择候选列表中的老实人身份。');
        if (r.id === 'Alerter' && ![g.crimeTile, g.clockTile, g.bloodTile].filter(t => t !== null).includes(action.location ?? -1)) return fail('请选择地点。');
        p.spent.push(p.appearance);
        if (r.id === 'Mythomaniac') copyAppearance(g, p, { ...p, appearance: action.roleId! });
        else { const loc = { ...p, tile: action.location! }; const n = g.people.filter(t => near(loc, t) && evil(t)).length; say(g, p, `${action.location === g.crimeTile ? '案发现场' : action.location === g.clockTile ? '钟楼' : '血迹'}相邻邪恶人数：${falsehood(p) ? wrongNumber(g, n, 4) : n}。`, '技能'); }
        break;
      }
      const ts = action.targets.map(a => g.people.find(t => t.address === a));
      if (ts.length !== r.targets || ts.some(t => !t) || new Set(action.targets).size !== ts.length) return fail(`请选择 ${r.targets} 个不同的住户地址。`);
      const targets = ts as Person[];
      if (r.id === 'Doppelganger' && targets.some(t => t === p || !t.investigated || !skillRole(t).targets)) return fail('二重身只能选择已调查、有技能的其他人。');
      if (r.id === 'Stalker' && targets.some(t => !near(p, t, true) || t.appearance === 'Plant')) return fail('跟踪狂只能选择非卧底的八方向邻居。');
      useAbility(g, p, targets);
      break;
    }
    case 'close': break;
    default: return fail('不支持的行动。');
  }
  // Settle once, after every chained effect and every hour of this action.
  // Failure takes precedence; publisher rewards cannot rescue exhausted reputation.
  const remaining = g.people.filter(t => alive(t) && t.alignment === 'evil').length;
  g.reputation = clampReputation(g.reputation);
  if (reputationTier(g.reputation) === 'failed') { g.status = 'lost'; g.verdict = '名声耗尽，你被撤离了案件。'; }
  else if (!remaining) {
    g.status = 'won'; g.verdict = '结案成功：所有当前邪恶者都已被捕或死亡。';
    officeClose(g, context(g));
  } else if (action.type === 'close') {
    g.status = 'lost'; g.verdict = `结案失败：仍有 ${remaining} 位当前邪恶者自由活动。`;
  }
  if (g.status !== 'playing') log(g, g.verdict);
  if (g.initialStats) Object.freeze(g.initialStats);
  return { game: g };
}

export function validateSave(value: unknown): value is Game {
  if (!value || typeof value !== 'object') return false;
  const g = value as Game;
  if (!Array.isArray(g.people) || g.people.some(p => !p || typeof p !== 'object')) return false;
  if (![3, 4].includes(g.boardSize) || !Array.isArray(g.clockSchedule) || !Array.isArray(g.clockRings)) return false;
  if (g.initialStats !== null && (!g.initialStats || groups.some(group => !Number.isInteger(g.initialStats![group]) || g.initialStats![group] < 0) || Object.values(g.initialStats).reduce((a, b) => a + b, 0) !== g.people?.length)) return false;
  if (g.campaign !== null) {
    const c = g.campaign;
    if (!c || !Number.isInteger(c.level) || c.level < 0 || c.level > 10 || ![7, 8, 9].includes(c.totalStages) || !Number.isInteger(c.stage) || c.stage < 1 || c.stage > c.totalStages) return false;
    if (!g.difficulty || g.difficulty.level !== c.level || g.difficulty.stage !== c.stage || g.difficulty.totalStages !== c.totalStages || g.difficulty.boardSize !== g.boardSize) return false;
  }
  const locations = [g.crimeTile, g.clockTile, g.bloodTile].filter((t): t is number => t !== null);
  if (locations.some(t => !Number.isInteger(t) || t < 0 || t >= g.boardSize ** 2) || new Set(locations).size !== locations.length) return false;
  if (g.people?.some(p => locations.includes(p.tile))) return false;
  if (g.version !== 3 || typeof g.seed !== 'string' || !Number.isInteger(g.rng) || !Number.isInteger(g.hour) || g.hour < 0 || !Number.isInteger(g.reputation)) return false;
  if (g.reputationRules !== undefined && g.reputationRules !== 1) return false;
  if (g.stageEntryReputation !== undefined && (!Number.isInteger(g.stageEntryReputation) || g.stageEntryReputation < 1 || g.stageEntryReputation > MAX_REPUTATION)) return false;
  if (g.reputationRules === 1 && g.stageEntryReputation === undefined) return false;
  if (!['playing', 'won', 'lost'].includes(g.status) || typeof g.verdict !== 'string' || !Array.isArray(g.people) || g.people.length < 1 || g.people.length > 14) return false;
  if (g.people.some(p => p.boardSize !== g.boardSize)) return false;
  if (!Array.isArray(g.candidates) || g.candidates.some(id => !byId[id]) || !g.notes || typeof g.notes !== 'object' || Object.values(g.notes).some(n => typeof n !== 'string')) return false;
  if (!Array.isArray(g.log) || g.log.some(e => !e || typeof e.text !== 'string' || !Number.isInteger(e.hour))) return false;
  if (typeof g.judgeLock !== 'boolean' || typeof g.judgeChance !== 'number' || typeof g.judgeLast !== 'number') return false;
  if (!Number.isInteger(g.crimeTile) || g.crimeTile < 0 || g.crimeTile >= g.boardSize ** 2) return false;
  if (g.people.some(p => !p || typeof p !== 'object')) return false;
  if (new Set(g.people.map(p => p.tile)).size !== g.people.length) return false;
  return g.people.every((p, i) => p && p.address === i + 1 && Number.isInteger(p.tile) && p.tile >= 0 && p.tile < g.boardSize ** 2 && p.tile !== g.crimeTile
    && byId[p.realRole] && byId[p.appearance] && g.candidates.includes(p.realRole) && g.candidates.includes(p.appearance)
    && ['good', 'evil'].includes(p.alignment) && ['good', 'evil'].includes(p.detectedAlignment) && byId[p.detectedRole] && groups.includes(p.detectedGroup)
    && (p.identityKnown === undefined || typeof p.identityKnown === 'boolean')
    && (p.publicRole === undefined || !!byId[p.publicRole]) && (p.publicRevealed === undefined || typeof p.publicRevealed === 'boolean')
    && ['lying', 'dead', 'arrested', 'investigated', 'revealed'].every(k => typeof p[k as keyof Person] === 'boolean')
    && (p.effects === undefined || Array.isArray(p.effects) && p.effects.every(e => e && ['taint', 'obscure', 'alignment', 'appearance', 'identity', 'death', 'arrest'].includes(e.kind)
      && Number.isInteger(e.hour) && (e.source === null || Number.isInteger(e.source))
      && (e.sourceRole === undefined || !!byId[e.sourceRole]) && (e.sourceAppearance === undefined || !!byId[e.sourceAppearance])
      && (e.from === undefined || typeof e.from === 'string') && (e.to === undefined || typeof e.to === 'string')
      && (e.endedAt === undefined || Number.isInteger(e.endedAt)) && (e.legacy === undefined || typeof e.legacy === 'boolean')))
    && Array.isArray(p.taintSources) && p.taintSources.every(Number.isInteger)
    && Array.isArray(p.spent) && p.spent.every(id => !!byId[id]) && Array.isArray(p.libraryRead) && p.libraryRead.every(Number.isInteger)
    && (p.study === undefined || groups.includes(p.study)) && (p.investigatedAt === undefined || Number.isInteger(p.investigatedAt))
    && (p.libraryColumn === undefined || [0, 1, 2, 3].includes(p.libraryColumn)) && p.targets && typeof p.targets === 'object' && Object.values(p.targets).every(Number.isInteger)
    && Array.isArray(p.snapshots) && p.snapshots.every(s => s && Number.isInteger(s.hour) && typeof s.text === 'string' && typeof s.kind === 'string' && (s.appearance === '' || byId[s.appearance])
      && (s.originalText === undefined || typeof s.originalText === 'string') && (s.originalAppearance === undefined || !!byId[s.originalAppearance])
      && (s.obscuredBy === undefined || Array.isArray(s.obscuredBy) && s.obscuredBy.every(Number.isInteger))));
}

export function restoreSave(value: unknown): Game | null {
  if (!value || typeof value !== 'object') return null;
  const copy = structuredClone(value) as Game;
  const version = (value as { version?: number }).version;
  if (version === 1 || version === 2) {
    copy.version = 3; copy.campaign = null;
    if (version === 2 && copy.difficulty) copy.legacyDifficulty = structuredClone(copy.difficulty) as unknown as Game['legacyDifficulty'];
    copy.difficulty = null;
  }
  if (version === 1) {
    copy.boardSize = 4; copy.initialStats = null;
    copy.clockTile = null; copy.bloodTile = null; copy.clockSchedule = []; copy.clockRings = [];
    if (!Array.isArray(copy.people)) return null;
    for (const p of copy.people) p.boardSize = 4;
  }
  if (!validateSave(copy)) return null;
  copy.reputation = clampReputation(copy.reputation);
  // Preserve old numeric balances, verdicts, RNG and rewards; never replay settlement on load.
  if (copy.reputationRules !== 1) {
    copy.reputationRules = 1;
    copy.stageEntryReputation = Math.max(1, copy.reputation);
  }
  if (reputationTier(copy.reputation) === 'failed' && copy.status !== 'lost') {
    copy.status = 'lost'; copy.verdict = '名声耗尽，你被撤离了案件。';
  }
  for (const p of copy.people) {
    if (p.publicRevealed !== undefined) continue;
    // Old saves used revealed for both Preacher's claim and true reveals.
    const exposedByWannabe = copy.people.some(t => t.realRole === 'Wannabe' && t.targets.Wannabe === p.address && !t.taintSources.length);
    p.publicRevealed = p.realRole === 'Wannabe' || (p.realRole === 'Preacher' && p.revealed && !!p.publicRole && !exposedByWannabe);
    if (p.realRole === 'Preacher' && p.publicRevealed) p.revealed = false;
    if (p.realRole === 'Wannabe') p.publicRole = p.appearance;
  }
  if (copy.initialStats) Object.freeze(copy.initialStats);
  return copy;
}
