export const plans = {
  trial: { title:'Trial', minutes:10, agents:1, stores:1, customAvatars:0, prices:{} },
  standard: { title:'AI Avatar Agent', minutes:1000, agents:3, stores:3, customAvatars:0, prices:{usd:2000,aed:7400,inr:185000} },
  custom: { title:'Custom Avatar Agent', minutes:5500, agents:10, stores:10, customAvatars:5, prices:{usd:6900,aed:25400,inr:640000} },
};

// Pay-as-you-go rate per extra video minute, in the currency's minor unit (cents / fils / paise).
// These must equal the unit_amount of the metered Stripe prices (STRIPE_PRICE_OVERAGE_<CUR>); opt-in is refused on mismatch.
// Override with OVERAGE_RATE_USD / _AED / _INR. Set them from your Simli + OpenAI cost plus margin.
export const overageRates = (env = {}) => Object.fromEntries(Object.entries({ usd: 4, aed: 15, inr: 350 }).map(([c, d]) => [c, Number.isInteger(+env['OVERAGE_RATE_' + c.toUpperCase()]) && +env['OVERAGE_RATE_' + c.toUpperCase()] > 0 ? +env['OVERAGE_RATE_' + c.toUpperCase()] : d]));
export const MAX_OVERAGE_CAP = 10000;

export function calendarPeriod(now=Date.now()) {
  const d=new Date(now);
  return Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1);
}
export function planFor(tenant,now=Date.now()){
  const active=!tenant.suspended&&(!tenant.billing||['active','trialing'].includes(tenant.billing.status))&&(!tenant.billing?.periodEnd||tenant.billing.periodEnd>now);
  return active?(plans[tenant.plan]||plans.trial):plans.trial;
}
export function allowance(tenant, usage, now=Date.now()) {
  const plan = planFor(tenant,now);
  const period = tenant.billing?.periodStart || calendarPeriod(now);
  const used = usage.filter(x=>x.tenant===tenant.id && x.period===period).reduce((sum,x)=>sum+x.minutes,0);
  const active = !tenant.suspended && (!tenant.billing || ['active','trialing'].includes(tenant.billing.status)) && (!tenant.billing?.periodEnd || tenant.billing.periodEnd > now);
  // Pay-as-you-go only applies to an active paid subscription whose owner opted in with a minute cap.
  const paid = active && Boolean(tenant.billing?.subscriptionId) && tenant.overage?.enabled === true;
  const cap = paid ? Math.min(MAX_OVERAGE_CAP, Math.max(0, Math.floor(tenant.overage.capMinutes) || 0)) : 0;
  return { plan:tenant.plan || 'trial', period, periodEnd:tenant.billing?.periodEnd || Date.UTC(new Date(now).getUTCFullYear(),new Date(now).getUTCMonth()+1,1), limit:plan.minutes, used, overage:{ enabled:paid, cap, used:Math.min(cap, Math.max(0, used-plan.minutes)) }, remaining:active?Math.max(0,plan.minutes+cap-used):0, active, agents:plan.agents, stores:plan.stores, customAvatars:plan.customAvatars };
}
