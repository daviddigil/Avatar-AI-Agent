import crypto from 'node:crypto';
import { createStore } from './stores/index.js';
import { publicStoreUrl } from './stores/public-request.js';
import { planFor } from './plans.js';

const safe=(x,n=500)=>String(x??'').trim().slice(0,n);
const domainValid=domain=>/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(domain);
const uuid=()=>crypto.randomUUID();
const state=()=>crypto.randomBytes(32).toString('hex');

export function mountCommerce(app,env,data,save,requireUser,stores) {
  const oauth=new Map();
  const appUrl=(env.PUBLIC_APP_URL||'https://avatar.chatcartpro.com').replace(/\/$/,'');
  const maxStores=t=>planFor(t).stores;
  const count=t=>data.connections.filter(c=>c.tenant===t.id).length;
  const summary=c=>({id:c.id,name:c.name,type:c.config.type,domain:c.config.domain,url:c.config.url});
  const find=(tenant,id)=>data.connections.find(c=>c.tenant===tenant.id&&c.id===id);
  async function add(tenant,agent,config,name){
    if(!tenant||tenant.suspended||count(tenant)>=maxStores(tenant))throw Error('Store limit reached for this plan');
    const store=createStore(config);await store.searchProducts('');
    if(count(tenant)>=maxStores(tenant))throw Error('Store limit reached for this plan');
    const connection={id:uuid(),tenant:tenant.id,name:name||config.domain||config.url||'Sample store',config};
    data.connections.push(connection);
    if(agent&&!agent.archived)agent.storeId=connection.id;
    stores.set(connection.id,store);save();return connection;
  }
  const refreshable=config=>{
    Object.defineProperty(config,'onRefresh',{value:()=>save(),enumerable:false,configurable:true});
    return config;
  };
  for(const connection of data.connections)if(connection.config.type==='shopify')refreshable(connection.config);
  app.get('/api/workspace/stores',requireUser,(req,res)=>res.json({stores:data.connections.filter(c=>c.tenant===req.tenant.id).map(summary),shopifyOAuth:Boolean(env.SHOPIFY_CLIENT_ID&&env.SHOPIFY_CLIENT_SECRET),limit:maxStores(req.tenant)}));
  app.post('/api/workspace/store',requireUser,async(req,res)=>{
    const b=req.body,type=b.type;
    if(type==='none'){req.workspace.storeId=null;save();return res.json({ok:true,type});}
    if(!['mock','shopify','woocommerce'].includes(type))return res.status(400).json({error:'Select a supported store connection.'});
    try{
      let config={type};
      if(type==='shopify'){
        config.domain=safe(b.domain).toLowerCase();config.accessToken=safe(b.accessToken);
        if(!domainValid(config.domain)||!config.accessToken)throw Error('Enter a myshopify.com domain and Admin API token.');
        refreshable(config);
      }
      if(type==='woocommerce'){
        config.url=publicStoreUrl(safe(b.url,1500));config.consumerKey=safe(b.consumerKey);config.consumerSecret=safe(b.consumerSecret);
        if(!config.consumerKey||!config.consumerSecret)throw Error('Enter both WooCommerce API keys.');
      }
      const existing=find(req.tenant,b.connectionId);
      if(existing){
        const store=createStore(config);await store.searchProducts('');
        if(!find(req.tenant,existing.id))return res.status(409).json({error:'Store was removed.'});
        // Give updated credentials a new connection identifier so open quotes cannot target a changed store.
        const replacement={id:uuid(),tenant:req.tenant.id,name:safe(b.name,80)||existing.name,config};
        data.connections=data.connections.map(c=>c.id===existing.id?replacement:c);
        for(const agent of data.workspaces)if(agent.tenant===req.tenant.id&&agent.storeId===existing.id)agent.storeId=replacement.id;
        stores.delete(existing.id);stores.set(replacement.id,store);save();return res.json({ok:true,type,storeId:replacement.id});
      }
      const connection=await add(req.tenant,req.workspace,config,safe(b.name,80));
      res.json({ok:true,type,storeId:connection.id});
    }catch(error){res.status(400).json({error:['Store limit reached for this plan','Enter a myshopify.com domain and Admin API token.','Enter both WooCommerce API keys.','Enter a public HTTPS store URL'].includes(error.message)?error.message:'Could not connect to the store. Check your credentials.'});}
  });
  app.post('/api/workspace/store/select',requireUser,(req,res)=>{
    const {storeId}=req.body;
    if(storeId&&!find(req.tenant,storeId))return res.status(404).json({error:'Store unavailable.'});
    req.workspace.storeId=storeId||null;save();res.json({ok:true});
  });
  app.delete('/api/workspace/stores/:id',requireUser,(req,res)=>{
    const connection=find(req.tenant,req.params.id);
    if(!connection)return res.status(404).json({error:'Store unavailable.'});
    data.connections=data.connections.filter(c=>c.id!==connection.id);stores.delete(connection.id);
    for(const w of data.workspaces)if(w.tenant===req.tenant.id&&w.storeId===connection.id)w.storeId=null;
    save();res.json({ok:true});
  });
  const pending=(req,type,address)=>{
    const nonce=state();
    for(const [key,item] of oauth)if(item.expires<Date.now())oauth.delete(key);
    oauth.set(nonce,{type,address,tenant:req.tenant.id,agent:req.workspace.id,expires:Date.now()+10*60_000});
    return nonce;
  };
  const resolve=(nonce,type)=>{
    const item=oauth.get(nonce);
    if(!item||item.type!==type||item.expires<Date.now())return null;
    oauth.delete(nonce);
    const tenant=data.tenants.find(t=>t.id===item.tenant),agent=data.workspaces.find(w=>w.id===item.agent&&w.tenant===item.tenant);
    return {item,tenant,agent};
  };
  app.post('/api/commerce/shopify/connect',requireUser,(req,res)=>{
    if(!env.SHOPIFY_CLIENT_ID||!env.SHOPIFY_CLIENT_SECRET)return res.status(503).json({error:'Shopify authorization is awaiting app credentials.'});
    const domain=safe(req.body.domain).toLowerCase();
    if(!domainValid(domain))return res.status(400).json({error:'Enter your myshopify.com domain.'});
    if(count(req.tenant)>=maxStores(req.tenant))return res.status(403).json({error:'Store limit reached.'});
    const query=new URLSearchParams({client_id:env.SHOPIFY_CLIENT_ID,scope:'read_products,read_inventory,read_draft_orders,write_draft_orders,read_orders',redirect_uri:appUrl+'/api/commerce/shopify/callback',state:pending(req,'shopify',domain)});
    res.json({url:'https://'+domain+'/admin/oauth/authorize?'+query});
  });
  app.get('/api/commerce/shopify/callback',async(req,res)=>{
    try{
      if(!env.SHOPIFY_CLIENT_SECRET||!domainValid(req.query.shop||'')||typeof req.query.hmac!=='string'||typeof req.query.code!=='string')return res.sendStatus(400);
      const params=new URLSearchParams(req.originalUrl.split('?')[1]);params.delete('hmac');params.delete('signature');params.sort();
      // The Shopify HMAC uses decoded query values in alphabetical key order.
      const message=[...params.entries()].map(([k,v])=>k+'='+v).join('&');
      const actual=Buffer.from(crypto.createHmac('sha256',env.SHOPIFY_CLIENT_SECRET).update(message).digest('hex'),'hex'),given=Buffer.from(req.query.hmac,'hex');
      if(given.length!==actual.length||!crypto.timingSafeEqual(actual,given))return res.sendStatus(403);
      const context=resolve(req.query.state,'shopify');
      if(!context||context.item.address!==req.query.shop||!context.tenant||context.tenant.suspended)return res.sendStatus(403);
      const response=await fetch('https://'+req.query.shop+'/admin/oauth/access_token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({client_id:env.SHOPIFY_CLIENT_ID,client_secret:env.SHOPIFY_CLIENT_SECRET,code:req.query.code,expiring:1}),signal:AbortSignal.timeout(15000),redirect:'error'});
      if(!response.ok)throw Error('Token exchange failed');
      const result=await response.json();
      if(!result.access_token||!result.refresh_token||!result.expires_in)throw Error('Expiring token required');
      const cfg=refreshable({type:'shopify',domain:req.query.shop,accessToken:result.access_token,refreshToken:result.refresh_token,expiresAt:Date.now()+result.expires_in*1000,clientId:env.SHOPIFY_CLIENT_ID,clientSecret:env.SHOPIFY_CLIENT_SECRET});
      await add(context.tenant,context.agent,cfg,cfg.domain);res.redirect(appUrl+'/dashboard.html?store=connected');
    }catch{res.redirect(appUrl+'/dashboard.html?store=failed');}
  });
  app.post('/api/commerce/woocommerce/connect',requireUser,(req,res)=>{
    try{
      const url=publicStoreUrl(safe(req.body.url,1500));
      if(count(req.tenant)>=maxStores(req.tenant))return res.status(403).json({error:'Store limit reached.'});
      const nonce=pending(req,'woo',url);
      const query=new URLSearchParams({app_name:'ChatCartPro',scope:'read_write',user_id:nonce,return_url:appUrl+'/dashboard.html?store=return',callback_url:appUrl+'/api/commerce/woocommerce/callback'});
      res.json({url:url+'/wc-auth/v1/authorize?'+query});
    }catch{res.status(400).json({error:'Enter a public HTTPS WooCommerce store URL.'});}
  });
  app.post('/api/commerce/woocommerce/callback',async(req,res)=>{
    try{
      const b=req.body, context=resolve(b.user_id,'woo');
      if(!context||!context.tenant||b.key_permissions!=='read_write'||!b.consumer_key||!b.consumer_secret)return res.sendStatus(403);
      await add(context.tenant,context.agent,{type:'woocommerce',url:context.item.address,consumerKey:safe(b.consumer_key),consumerSecret:safe(b.consumer_secret)},context.item.address);
      res.sendStatus(200);
    }catch{res.sendStatus(400);}
  });
}
