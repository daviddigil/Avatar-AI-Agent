import Stripe from 'stripe';
import crypto from 'node:crypto';
import { plans, allowance } from './plans.js';

const priceKey=(plan,currency)=>'STRIPE_PRICE_'+plan.toUpperCase()+'_'+currency.toUpperCase();
const priceMap=env=>Object.fromEntries(['standard','custom'].flatMap(plan=>Object.keys(plans[plan].prices).map(currency=>[env[priceKey(plan,currency)],{plan,currency}])).filter(([price])=>price));
const subscriptionId = value => typeof value==='string'?value:value?.id;

export function mountBilling(app,env,data,save,requireUser) {
  const stripe=env.STRIPE_SECRET_KEY?new Stripe(env.STRIPE_SECRET_KEY,{apiVersion:'2026-11-18.endive'}):null;
  const url=(env.PUBLIC_APP_URL||'https://avatar.chatcartpro.com').replace(/\/$/,'');
  const prices=priceMap(env);
  const enabled=Boolean(stripe&&env.STRIPE_WEBHOOK_SECRET);
  const checkoutsInFlight=new Set();
  const tenantByCustomer=customer=>data.tenants.find(t=>t.stripeCustomerId===subscriptionId(customer));
  app.get('/api/billing',requireUser,(req,res)=>res.json({plans,billingEnabled:enabled,availablePrices:Object.fromEntries(['standard','custom'].map(p=>[p,Object.keys(plans[p].prices).filter(c=>Boolean(env[priceKey(p,c)]))])),usage:allowance(req.tenant,data.usage),subscription:req.tenant.billing||null}));
  app.post('/api/billing/checkout',requireUser,async(req,res)=>{
    if(!enabled)return res.status(503).json({error:'Subscription checkout is awaiting Stripe configuration.'});
    const {plan,currency}=req.body, tenant=req.tenant;
    if(!['standard','custom'].includes(plan)||!plans[plan].prices[currency]||!env[priceKey(plan,currency)])return res.status(400).json({error:'Choose an enabled plan and currency.'});
    if(tenant.billing?.subscriptionId&&['active','trialing','past_due','unpaid'].includes(tenant.billing.status))return res.status(409).json({error:'Manage your existing subscription in the billing portal.'});
    if(checkoutsInFlight.has(tenant.id))return res.status(409).json({error:'Checkout is already starting.'});
    checkoutsInFlight.add(tenant.id);
    try {
      if(!tenant.stripeCustomerId){const customer=await stripe.customers.create({email:req.user.email,name:tenant.company,metadata:{tenant_id:tenant.id}},{idempotencyKey:'tenant-'+tenant.id});tenant.stripeCustomerId=customer.id;save();}
      const price=await stripe.prices.retrieve(env[priceKey(plan,currency)]);
      if(!price.active||price.currency!==currency||price.unit_amount!==plans[plan].prices[currency]||price.recurring?.interval!=='month'||price.recurring.interval_count!==1)throw Error('Price configuration mismatch');
      if(tenant.checkout?.id){
        const prior=await stripe.checkout.sessions.retrieve(tenant.checkout.id);
        if(prior.status==='open'&&prior.url){
          if(tenant.checkout.plan===plan&&tenant.checkout.currency===currency)return res.json({url:prior.url});
          await stripe.checkout.sessions.expire(prior.id);
        }
      }
      const session=await stripe.checkout.sessions.create({mode:'subscription',customer:tenant.stripeCustomerId,line_items:[{price:price.id,quantity:1}],success_url:url+'/dashboard.html?billing=success',cancel_url:url+'/dashboard.html?billing=cancelled',client_reference_id:tenant.id,integration_identifier:'chatcartpro_'+Array.from(crypto.randomBytes(8),n=>String.fromCharCode(97+n%26)).join('')});
      tenant.checkout={id:session.id,plan,currency};save();res.json({url:session.url});
    }catch{res.status(502).json({error:'Could not create subscription checkout.'});}finally{checkoutsInFlight.delete(tenant.id);}
  });
  app.post('/api/billing/portal',requireUser,async(req,res)=>{
    if(!enabled||!req.tenant.stripeCustomerId)return res.status(400).json({error:'No billing account is available yet.'});
    try{const session=await stripe.billingPortal.sessions.create({customer:req.tenant.stripeCustomerId,return_url:url+'/dashboard.html'});res.json({url:session.url});}catch{res.status(502).json({error:'Billing portal is unavailable.'});}
  });
  async function sync(subscription,deleted=false){
    const tenant=tenantByCustomer(subscription.customer);
    if(!tenant)return;
    const item=subscription.items?.data?.[0], mapping=prices[item?.price?.id];
    if(!mapping){tenant.billing={...tenant.billing,status:'unrecognized_price',subscriptionId:subscription.id};return;}
    const old=tenant.billing;
    if(old?.subscriptionId&&old.subscriptionId!==subscription.id&&['active','trialing'].includes(old.status))return;
    tenant.plan=mapping.plan;
    tenant.billing={subscriptionId:subscription.id,status:deleted?'canceled':subscription.status,currency:mapping.currency,periodStart:(item.current_period_start||subscription.current_period_start)*1000,periodEnd:(item.current_period_end||subscription.current_period_end)*1000,cancelAtPeriodEnd:Boolean(subscription.cancel_at_period_end)};
    delete tenant.checkout;
  }
  const inFlight=new Set();
  app.post('/api/billing/webhook',async(req,res)=>{
    if(!enabled)return res.sendStatus(503);
    let event;
    try{event=stripe.webhooks.constructEvent(req.body,req.get('stripe-signature'),env.STRIPE_WEBHOOK_SECRET);}catch{return res.status(400).json({error:'Invalid webhook signature'});}
    if(data.billingEvents.includes(event.id))return res.json({ok:true});
    if(inFlight.has(event.id))return res.sendStatus(409);
    inFlight.add(event.id);
    try{
      const obj=event.data.object;
      if(event.type.startsWith('customer.subscription.')){
        if(event.type==='customer.subscription.deleted')await sync(obj,true);
        else await sync(await stripe.subscriptions.retrieve(obj.id));
      }else if(['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)&&obj.mode==='subscription'&&obj.subscription){
        await sync(await stripe.subscriptions.retrieve(subscriptionId(obj.subscription)));
      }else if(['invoice.paid','invoice.payment_failed'].includes(event.type)){
        const id=subscriptionId(obj.parent?.subscription_details?.subscription||obj.subscription);
        if(id)await sync(await stripe.subscriptions.retrieve(id));
      }else if(['charge.dispute.created','charge.refunded','radar.early_fraud_warning.created'].includes(event.type)){
        const charge=event.type==='charge.refunded'?obj:await stripe.charges.retrieve(subscriptionId(obj.charge));
        const tenant=tenantByCustomer(charge.customer);
        if(tenant){tenant.suspended=true;tenant.riskReview={event:event.type,date:new Date().toISOString()};}
      }
      data.billingEvents.push(event.id);save();res.json({ok:true});
    }catch{res.sendStatus(500);}finally{inFlight.delete(event.id);}
  });
}
