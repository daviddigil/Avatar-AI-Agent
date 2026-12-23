export const plans = {
  trial: { title:'Trial', minutes:10, agents:1, stores:1, customAvatars:0, prices:{} },
  standard: { title:'AI Avatar Agent', minutes:1000, agents:3, stores:3, customAvatars:0, prices:{usd:2000,aed:7400,inr:185000} },
  custom: { title:'Custom Avatar Agent', minutes:5500, agents:10, stores:10, customAvatars:5, prices:{usd:6900,aed:25400,inr:640000} },
};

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
  return { plan:tenant.plan || 'trial', period, periodEnd:tenant.billing?.periodEnd || Date.UTC(new Date(now).getUTCFullYear(),new Date(now).getUTCMonth()+1,1), limit:plan.minutes, used, remaining:active?Math.max(0,plan.minutes-used):0, active, agents:plan.agents, stores:plan.stores, customAvatars:plan.customAvatars };
}
