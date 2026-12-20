export const AI_ALLOWANCE_DEFAULTS = {
  ai_guest_analysis_budget: '1',
  ai_free_voice_budget: '2',
  ai_trial_budget: '8',
  ai_trial_daily_claims: '10',
} as const;

export type AiAllowanceKey = keyof typeof AI_ALLOWANCE_DEFAULTS;
export type AiBudgetKey = Exclude<AiAllowanceKey, 'ai_trial_daily_claims'>;

export function allowanceValue(key: AiAllowanceKey, value?: string): number {
  const raw = value ?? AI_ALLOWANCE_DEFAULTS[key];
  const claims = key === 'ai_trial_daily_claims';
  const pattern = claims ? /^\d{1,6}$/ : /^\d{1,3}(\.\d{1,6})?$/;
  if (!pattern.test(raw)) throw new Error('Invalid AI allowance: ' + key);
  return Math.round(Number(raw) * (claims ? 1 : 1_000_000));
}
