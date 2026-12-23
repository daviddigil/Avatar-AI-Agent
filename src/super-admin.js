import crypto from 'node:crypto';
import { plans, allowance } from './plans.js';
import { bootstrapHash } from './admin-bootstrap.js';

export function mountSuperAdmin(app,env,data,save,requireUser,findUserByToken,capacity) {
  const allowed=env.SUPER_ADMIN_TOKEN||env.ADMIN_TOKEN;
  const auth=(req,res,next)=>{
    const supplied=String(req.get('Authorization')||'').replace(/^Bearer /,'');
    const expected=Buffer.from(allowed||'');const actual=Buffer.from(supplied);
    const user=findUserByToken(supplied);
    if(user?.superAdmin===true || (allowed&&actual.length===expected.length&&crypto.timingSafeEqual(actual,expected)))return next();
    res.status(401).json({error:'Super administrator credentials required.'});
  };
  app.post('/api/super-admin/claim',requireUser,(req,res)=>{
    const hash=env.SUPER_ADMIN_CLAIM_HASH||bootstrapHash;
    if(!hash||data.adminClaimed||data.users.some(u=>u.superAdmin))return res.status(409).json({error:'Administrator setup has already been claimed.'});
    const proof=String(req.body.setupToken||'');
    const expected=Buffer.from(hash,'hex'),actual=crypto.createHash('sha256').update(proof).digest();
    if(expected.length!==actual.length||!crypto.timingSafeEqual(actual,expected))return res.status(403).json({error:'Invalid administrator setup token.'});
    req.user.superAdmin=true;data.adminClaimed=true;save();res.json({ok:true});
  });
  app.get('/api/super-admin/tenants',auth,(_req,res)=>{
    const customers=data.tenants.map(t=>{
      const agents=data.workspaces.filter(w=>w.tenant===t.id&&!w.archived);
      return {id:t.id,company:t.company,email:data.users.find(u=>u.workspace===t.id)?.email,plan:t.plan,suspended:Boolean(t.suspended),createdAt:t.createdAt,agents:agents.length,published:agents.filter(w=>w.published).length,stores:data.connections.filter(c=>c.tenant===t.id).length,conversations:agents.reduce((n,w)=>n+w.conversations.length,0),leads:agents.reduce((n,w)=>n+w.leads.length,0),usage:allowance(t,data.usage),billing:t.billing?{status:t.billing.status,currency:t.billing.currency,periodEnd:t.billing.periodEnd}:null,riskReview:t.riskReview};
    });
    const revenue={usd:0,aed:0,inr:0};
    for(const customer of customers)if(!customer.suspended&&customer.billing?.status==='active'){
      const currency=customer.billing.currency;
      if(Object.hasOwn(revenue,currency))revenue[currency]+=(plans[customer.plan]?.prices[currency]||0)/100;
    }
    res.json({customers,revenue,capacity:capacity?.()});
  });
  app.get('/api/super-admin/tenants/:id/agents',auth,(req,res)=>{
    const agents=data.workspaces.filter(w=>w.tenant===req.params.id&&!w.archived).map(w=>({id:w.id,name:w.name,portrait:w.portrait,published:w.published,storeId:w.storeId||null,conversations:w.conversations.length,leads:w.leads.length}));
    res.json({agents});
  });
  app.patch('/api/super-admin/tenants/:id',auth,(req,res)=>{
    const tenant=data.tenants.find(t=>t.id===req.params.id);
    if(!tenant)return res.status(404).json({error:'Business unavailable.'});
    if(req.body.plan!==undefined){
      if(!Object.hasOwn(plans,req.body.plan))return res.status(400).json({error:'Unknown plan.'});
      if(tenant.billing?.subscriptionId&&['active','trialing','past_due'].includes(tenant.billing.status))return res.status(409).json({error:'Manage paid subscriptions in Stripe.'});
      tenant.plan=req.body.plan;
    }
    if(typeof req.body.suspended==='boolean')tenant.suspended=req.body.suspended;
    save();res.json({ok:true});
  });
}
