import { byId, name, groups, type Role } from './roles';
import type { Game, Person } from './engine';

// Engine revelation can happen behind a closed door (notably Wannabe's target).
// Only investigation, arrest or an explicit public event grants player knowledge.
export function hasPlayerKnowledge(p: Person): boolean {
  return p.investigated || p.arrested || (p.realRole !== 'Plant' && !!p.identityKnown);
}
export function canReadStatements(g: Game, p: Person): boolean {
  return g.status !== 'playing' || hasPlayerKnowledge(p);
}
export function visibleRole(g: Game, p: Person): string | null {
  if (g.status !== 'playing') return p.realRole;
  if (!hasPlayerKnowledge(p) || p.obscured) return null;
  if (p.revealed) return p.realRole;
  if (p.publicRevealed) return p.publicRole ?? p.appearance;
  return p.investigated ? p.appearance : null;
}
export function visibleTitle(g: Game, p: Person) {
  const role = visibleRole(g, p);
  return role ? name(role) : p.obscured && hasPlayerKnowledge(p) ? '被遮蔽的身份' : p.dead ? '身份未知' : '未调查的住户';
}
export function visibleClass(g: Game, p: Person) {
  const role = visibleRole(g, p);
  return role ? `role-${byId[role].group.toLowerCase()}` : '';
}

// Preserve save history while hiding legacy initialization and closed-door Plant leaks.
export function visibleLog(g: Game) {
  return g.log.filter(entry => {
    if (g.status !== 'playing') return true;
    const match = /^#(\d+) 开局揭露为 /.exec(entry.text);
    if (match) {
      const p = g.people.find(p => p.address === Number(match[1]));
      return !!p && hasPlayerKnowledge(p) && !p.obscured;
    }
    const reveal = /^#(\d+) (?:揭露为|身份揭露：)/.exec(entry.text);
    const p = reveal && g.people.find(p => p.address === Number(reveal[1]));
    return !p || p.realRole !== 'Plant' || hasPlayerKnowledge(p);
  });
}

export function judgeNotice(g: Game): string {
  return g.status === 'playing' && g.judgeLock ? '审判中：必须先逮捕，暂不能调查' : '';
}

// Sort a UI copy only. Stable source order within each group works across locales.
export function sortRolesForDisplay(items: readonly Role[]): Role[] {
  return [...items].sort((a, b) => groups.indexOf(a.group) - groups.indexOf(b.group));
}
