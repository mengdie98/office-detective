import { byId, type Role } from './roles';

// Small within-class corrections; category quotas and traitor timing remain authoritative.
export const underlingThreat: Readonly<Record<string, number>> = Object.freeze({
  Mobster: 0, Poisoner: .45, Accountant: .2, Conman: .1, 'Serial Killer': .25,
  Scoundrel: .15, 'Bad Cop': .2, Spectre: .2, Casanova: .05, Barkeep: .35,
  Fugitive: .1, Landlord: .15, 'Travel Agent': .1, Preacher: .1, Mole: .25,
  'Cleanup Crew': .1, Strangler: .25, Maid: .45, Sniper: .25, Detractor: .45,
  Charmer: .45, Watchmaker: 0,
});
export function roleThreat(id: string) {
  const group = byId[id].group;
  return group === 'Underling' ? 3 + underlingThreat[id] : group === 'Traitor' ? 8 : group === 'Meddler' ? 1 : 0;
}
export function threatCorrection(ids: string[]) {
  return ids.reduce((n, id) => n + (byId[id].group === 'Underling' ? underlingThreat[id] : 0), 0);
}
export function underlingSelectionWeight(id: string, level: number, progress: number) {
  const target = .04 + .36 * level / 10 * (.25 + .75 * progress);
  return Math.exp(-8 * Math.abs(underlingThreat[id] - target));
}
export function weightedUnderlings(pool: Role[], count: number, level: number, progress: number, random: () => number) {
  const available = [...pool], result: Role[] = [];
  while (result.length < count && available.length) {
    const weights = available.map(r => underlingSelectionWeight(r.id, level, progress));
    let cursor = random() * weights.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < weights.length - 1 && (cursor -= weights[i]) >= 0) i++;
    result.push(...available.splice(i, 1));
  }
  return result;
}
