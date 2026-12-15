export const MAX_REPUTATION = 6;
export type ReputationTier = 'failed' | 'poor' | 'good' | 'excellent';
export const reputationLabels: Record<ReputationTier, string> = { failed: '失败', poor: '糟糕', good: '良好', excellent: '优秀' };
export function clampReputation(value: number): number { return Math.max(0, Math.min(MAX_REPUTATION, value)); }
export function reputationTier(value: number): ReputationTier {
  if (value <= 0) return 'failed';
  if (value <= 2) return 'poor';
  return value <= 4 ? 'good' : 'excellent';
}
