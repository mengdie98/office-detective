import { byId, name } from './roles';
import type { Game, Person } from './engine';
import { record, obscure, changeAlignment } from './provenance';
import { clampReputation, reputationTier, reputationLabels } from './reputation';

interface Context {
  random(): number; pick<T>(items: T[]): T | undefined; shuffle<T>(items: T[]): T[];
  say(p: Person, text: string, kind?: string): void; log(text: string): void; kill(p: Person, source?: Person): void;
  near(a: Person, b: Person, diagonal?: boolean): boolean; distance(a: Person, b: Person): number;
  bad(p: Person): boolean; refresh(): void; announce(p: Person): void; copy(p: Person, t: Person): void;
}
const alive = (p: Person) => !p.dead && !p.arrested;
const native = (p: Person, id: string) => p.realRole === id;
const good = (p: Person) => p.detectedAlignment === 'good';
const innocent = (p: Person) => byId[p.realRole].group === 'Innocent';
const tainted = (p: Person) => p.taintSources.length > 0 || p.realRole === 'Wannabe';
export const active = (g: Game, id: string) => g.people.some(p => native(p, id) && alive(p) && !tainted(p));
export const reputationStatus = (g: Game) => reputationTier(g.reputation) === 'failed' ? 'failed' : active(g, 'Critic') ? 'poor' : reputationTier(g.reputation);
export const obscureText = (text: string) => text.replace(/[\p{L}'’]/gu, '▪');
const locationPerson = (g: Game, tile: number): Person => ({ tile, boardSize: g.boardSize } as Person);
const schedule = (g: Game, hour: number) => { if (g.clockTile !== null && !g.clockSchedule.includes(hour) && !g.clockRings.includes(hour)) g.clockSchedule.push(hour); };
function setTarget(p: Person, id: string, options: Person[], c: Context) { const t = c.pick(options); if (t) p.targets[id] = t.address; }

export function officeInitialize(g: Game, c: Context) {
  if (g.clockTile !== null) {
    if (g.people.some(p => native(p, 'Fearmonger'))) g.clockSchedule = [6, 12, 18, 24, 30];
    else { let hour = 1 + Math.floor(c.random() * 23); if (hour < 4 && g.people.some(p => p.appearance === 'Gentleman')) hour = 4 + Math.floor(c.random() * 3); schedule(g, hour); }
  }
  for (const p of g.people) {
    if (native(p, 'Landlord')) setTarget(p, 'Landlord', g.people.filter(t => c.near(p, t, true)), c);
    if (native(p, 'Detractor')) {
      const tier = reputationStatus(g);
      if (tier === 'excellent') setTarget(p, 'Detractor', g.people.filter(t => innocent(t) && !c.near(p, t)), c);
      if (tier === 'good') for (const t of g.people.filter(t => innocent(t) && c.near(p, t))) p.targets[`detractor:${t.address}`] = t.address;
    }
    if (native(p, 'Kingpin')) {
      const options = g.people.filter(t => innocent(t) && c.near(p, t, true));
      const target = c.pick(options); if (target) changeAlignment(g, target, 'evil', p);
      setTarget(p, 'Kingpin', options, c);
    }
    if (native(p, 'Recruiter')) for (const t of g.people) if (byId[t.realRole].group === 'Meddler' && t.realRole !== 'Fall Guy') changeAlignment(g, t, 'evil', p);
    if (native(p, 'Spectre')) { const t = c.pick(g.people.filter(t => byId[t.realRole].group !== 'Meddler')); if (t && !tainted(p)) obscure(g, t, p); }
    if (native(p, 'Preacher')) { const options = g.candidates.filter(id => byId[id].group === 'Traitor' && !g.people.some(t => t.realRole === id)); p.publicRole = c.pick(options); }
  }
  c.refresh();
  for (const p of g.people) if (native(p, 'Wannabe') && !p.taintSources.length) {
    const t = g.people.find(t => t.address === p.targets.Wannabe); if (t) t.revealed = true;
  }
}
export function officeRefresh(g: Game, c: Context) {
  for (const p of g.people) {
    if (!alive(p) || tainted(p)) continue;
    for (const id of ['Detractor', 'Kingpin']) if (native(p, id)) { const t = g.people.find(t => t.address === p.targets[id]); if (t && innocent(t)) t.taintSources.push(p.address); }
    if (native(p, 'Interceptor')) for (const t of g.people) if (innocent(t) && byId[t.realRole].targets && (Math.floor(t.tile / g.boardSize) === Math.floor(p.tile / g.boardSize) || t.tile % g.boardSize === p.tile % g.boardSize)) t.taintSources.push(p.address);
    for (const [key, address] of Object.entries(p.targets)) if (key.startsWith('charmed:') || key.startsWith('maid:') || key.startsWith('detractor:')) { const t = g.people.find(t => t.address === address); if (t) t.taintSources.push(p.address); }
  }
}
export function officeBlocked(g: Game, p: Person) {
  if (['Wanderer', 'Fugitive'].includes(p.appearance) && !p.lying && !tainted(p)) return true;
  if (active(g, 'Travel Agent') && g.people.filter(t => !t.investigated).length === 1) return true;
  return g.people.some(t => native(t, 'Landlord') && alive(t) && !tainted(t) && t.targets.Landlord === p.address);
}
export function officeAnnounce(g: Game, p: Person, c: Context): boolean {
  const bad = c.bad(p), crime = locationPerson(g, g.crimeTile);
  const wrong = (n: number, lo: number, hi: number) => c.pick(Array.from({ length: hi - lo + 1 }, (_, i) => i + lo).filter(x => x !== n))!;
  let text: string;
  switch (p.appearance) {
    case 'Clock Maker': {
      const real = [...g.clockRings, ...g.clockSchedule];
      const possible = Array.from({ length: 22 }, (_, i) => i + 2).filter(h => real.every(r => Math.abs(h - r) > 1));
      const h = c.pick(bad ? possible : real);
      text = g.clockTile === null ? '镇上没有钟楼。' : h === undefined ? '没有可报告的响铃时段。' : `钟楼会在第 ${h}–${h + 1} 小时响铃。`; break;
    }
    case 'Broker': { const n = g.people.filter(t => c.near(crime, t, true) && !good(t)).length; text = `案发现场周围有 ${bad ? wrong(n, 0, 4) : n} 位邪恶者。`; break; }
    case 'Witness': { const n = c.distance(p, crime); text = `案发现场距我 ${bad ? wrong(n, 1, 4) : n} 步。`; break; }
    case 'Iconographer': { let n = g.people.filter(t => t.detectedGroup !== 'Innocent' && c.distance(t, crime) < c.distance(p, crime)).reduce((a, t) => a + t.address, 0); if (bad) n += c.pick([-5, -4, -3, -2, -1, 1, 2, 3, 4, 5].filter(d => n + d >= 0))!; text = `我绘制了 ${n} 幅圣像。`; break; }
    case 'Journalist': { const status = reputationStatus(g); text = `大家认为你是一位${reputationLabels[bad ? c.pick((['excellent', 'good', 'poor'] as const).filter(s => s !== status))! : status]}的侦探。`; break; }
    case 'Publisher': {
      const t = c.pick(g.people.filter(t => t !== p && !t.investigated && (bad ? !good(t) : good(t))));
      if (t) { p.targets.Publisher = t.address; p.targets.publisherBonus = Number(!bad); }
      text = t ? `请不要打扰 #${t.address}！` : '我没有客户。'; break;
    }
    case 'Gargoyle': schedule(g, g.hour + 4); return true;
    case 'Belfry': text = '叮咚，叮咚！'; break;
    default: return false;
  }
  c.say(p, text, '调查声明'); return true;
}
export function officeInvestigate(g: Game, p: Person, c: Context) {
  for (const source of g.people) {
    if (source.targets.jinxPending && alive(source) && !c.bad(source) && source !== p) { obscure(g, p, source); delete source.targets.jinxPending; }
    if (native(source, 'Maid') && source.targets.maidPending && alive(source) && !tainted(source) && innocent(p)) { source.targets[`maid:${p.address}`] = p.address; delete source.targets.maidPending; }
  }
  c.refresh();
  if (native(p, 'Jinx') && !c.bad(p)) p.targets.jinxPending = 1;
  if (native(p, 'Sawbones') && !c.bad(p) && reputationStatus(g) !== 'good') { const t = c.pick(g.people.filter(t => !t.dead && t.detectedGroup !== 'Meddler')); if (t) c.kill(t, p); }
  for (const source of g.people) if (native(source, 'Mole') && alive(source) && !source.investigated && good(p) && c.random() < .5) c.kill(p, source);
  if (!p.dead && p.appearance === 'Belfry' && !c.bad(p)) ring(g, c);
  revealPlant(g, p, c);
}
function ring(g: Game, c: Context, abilityActor?: number) {
  if (g.clockTile === null || g.clockRings.includes(g.hour)) return;
  g.clockRings.push(g.hour); c.log(`钟声敲响（第 ${g.hour} 小时）。`);
  for (const p of g.people) {
    if (p.dead) continue;
    if (p.appearance === 'Gentleman' && p.investigated && (!p.revealed || p.realRole === p.appearance)) {
      const t = !c.bad(p) ? c.pick(g.people.filter(t => t.address !== abilityActor && innocent(t) && c.near(p, t) && t.spent.includes(t.appearance))) : undefined;
      if (t) t.spent = t.spent.filter(id => id !== t.appearance);
      c.say(p, t ? `#${t.address} 的技能已经恢复。` : '此刻没有人需要我的服务。', '钟声回应');
    }
    if (p.appearance === 'Gargoyle' && p.investigated && (!p.revealed || p.realRole === p.appearance)) {
      const real = g.people.filter(t => !good(t)).map(t => t.realRole);
      const options = c.bad(p) ? g.candidates.filter(id => ['Underling', 'Traitor'].includes(byId[id].group) && !g.people.some(t => t.realRole === id)) : real;
      const id = c.pick(options); c.say(p, id ? `我……看到了……${name(id)}。` : '我……什么也没看见。', '钟声回应');
    }
    if (!alive(p) || tainted(p)) continue;
    if (native(p, 'Maid')) p.targets.maidPending = 1;
    if (native(p, 'Sniper')) { const options = g.people.filter(t => t !== p && alive(t)); const far = Math.max(...options.map(t => c.distance(p, t))); const t = c.pick(options.filter(t => c.distance(p, t) === far)); if (t) c.kill(t, p); }
    if (native(p, 'Fearmonger') && g.clockRings.length >= 5) { g.reputation = 0; c.log('第五次钟声摧毁了你的名声。'); }
  }
}
function revealPlant(g: Game, p: Person, c: Context) {
  // The saved hour is the maturity state; a closed door never grants public knowledge.
  if (!native(p, 'Plant') || p.dead || !p.investigated || g.hour < 18 || p.appearance === 'Plant') return;
  const old = p.appearance;
  record(g, p, 'appearance', p, old, 'Plant');
  p.revealed = true; p.identityKnown = true; p.appearance = 'Plant';
  c.log(`#${p.address} 揭露为${p.obscured ? '被遮蔽的身份' : `卧底，曾伪装为 ${name(old)}`}。`);
  c.say(p, `我曾伪装为 ${name(old)}。`, '身份揭露');
}
export function officeTick(g: Game, c: Context) {
  if (g.hour === 18) for (const p of g.people) revealPlant(g, p, c);
  if (g.clockSchedule.includes(g.hour)) ring(g, c);
}
export function officeAbility(g: Game, p: Person, targets: Person[], c: Context) {
  for (const t of targets) if (native(t, 'Charmer') && alive(t) && !tainted(t) && ['Innocent', 'Meddler'].includes(byId[p.realRole].group)) t.targets[`charmed:${p.address}`] = p.address;
  c.refresh();
  if (p.appearance === 'Politician') { let evil = targets.filter(t => !good(t)).length >= 2; if (c.bad(p)) evil = !evil; c.say(p, `${targets.map(t => `#${t.address}`).join('、')} 的多数是${evil ? '邪恶' : '善良'}者。`, '技能'); }
  if (native(p, 'Strangler') && !tainted(p)) for (const t of targets) if (c.random() < .5) c.kill(t, p);
}
export function officeArrest(g: Game, p: Person, c: Context): boolean {
  const assassin = g.people.find(t => t !== p && native(t, 'Assassin') && alive(t) && !tainted(t));
  if (!assassin) return false;
  c.kill(p, assassin); c.log(`无法逮捕 #${p.address}`); return true;
}
export function officeClose(g: Game, c: Context) {
  if (reputationStatus(g) === 'failed') return;
  for (const p of g.people) if (p.targets.publisherBonus) {
    const t = g.people.find(t => t.address === p.targets.Publisher);
    p.targets.publisherBonus = 0; // Consume eligibility even at the cap; loading cannot award it again.
    if (t && alive(t) && !t.investigated) {
      const before = g.reputation; g.reputation = clampReputation(before + 1);
      c.log(`出版商的客户未受打扰，恢复${g.reputation - before}名声（上限6）。`);
    }
  }
}
