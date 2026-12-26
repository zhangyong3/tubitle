export const ANALYSIS_DAILY_LIMITS = { free: 5, pro: null } as const;
export const MONTHLY_MEMBERSHIP_CREDITS = { free: 100, pro: 1500 } as const;
export const MONTHLY_PODCAST_LIMITS = { free: 1, pro: 15 } as const;
export const ANKI_ITEMS_PER_CREDIT = 5;
export function ankiExportCredits(count: number) {
  return count <= 0 ? 0 : Math.ceil(count / ANKI_ITEMS_PER_CREDIT);
}
export const MEMBERSHIP_CREDIT_COSTS = {
  analysis: 1,
  anki: 1,
  pdf: 1,
  podcast: 40,
  subtitle: 2,
  voice: 1,
} as const;
export const PRO_PRODUCT_IDS = ['tubitle-pro-monthly', 'tubitle-pro-yearly'];
export function analysisDay(now = new Date()) {
  return new Date(now.getTime() + 8 * 3600000).toISOString().slice(0, 10);
}
export function analysisResetAt(now = new Date()) {
  return new Date(
    Date.parse(`${analysisDay(now)}T00:00:00+08:00`) + 86400000
  ).toISOString();
}

export const LEARNING_FREE_LIMITS = { daily: 5, total: 100 } as const;
