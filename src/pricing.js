// Client price = avatar provider cost + markup. Money is in minor units (US cents / UAE fils).
// Used by the Mamo Pay billing step; the current checkout still reads plans.js.
const COST = { hobby: { title: 'Hobby', minutes: 1000, usd: 1000, customFaces: 1 }, pro: { title: 'Pro', minutes: 5500, usd: 4900, customFaces: 5 }, scale: { title: 'Scale', minutes: 27500, usd: 24900, customFaces: 25 } };
export const AED_PER_USD = 3.6725;
const toAed = cents => Math.round(cents * 36725 / 10000);

export function pricing(env = {}) {
  const raw = Number(env.MARKUP_PERCENT ?? 25);
  const markup = Number.isFinite(raw) && raw >= 0 ? raw : 25;
  return Object.fromEntries(Object.entries(COST).map(([key, plan]) => {
    const month = Math.round(plan.usd * (100 + markup) / 100), year = month * 12;
    return [key, { title: plan.title, minutes: plan.minutes, customFaces: plan.customFaces,
      month: { usd: month, aed: toAed(month) }, year: { usd: year, aed: toAed(year) },
      // may be a fraction of a cent: bill the month's total, never a single minute
      extraMinute: { usd: month / plan.minutes, aed: month / plan.minutes * AED_PER_USD } }];
  }));
}
