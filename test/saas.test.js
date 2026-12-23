import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Stripe from 'stripe';
import crypto from 'node:crypto';
import { createApp } from '../src/server.js';
import { persistWorkspaces } from '../src/workspace-db.js';

test('multi-agent SaaS isolates accounts, applies plans and reserves shared video usage',async()=>{
  const originalFetch=global.fetch;
  global.fetch=async(input,options)=>{
    if(String(input)==='https://api.simli.ai/compose/token'){
      assert.equal(JSON.parse(options.body).maxSessionLength,300);
      return Response.json({session_token:'test-session'});
    }
    return originalFetch(input,options);
  };
  const env={SUPER_ADMIN_TOKEN:'test-super-admin-token',SUPER_ADMIN_CLAIM_HASH:crypto.createHash('sha256').update('test-claim-token').digest('hex'),SIMLI_API_KEY:'test-simli',SIMLI_USE_PRESETS:'true',OPENAI_API_KEY:'test-openai',STRIPE_SECRET_KEY:'sk_test_dummy',STRIPE_WEBHOOK_SECRET:'whsec_test_dummy'};
  const server=await new Promise(resolve=>{const s=createApp({env,dbFile:null}).listen(0,'127.0.0.1',()=>resolve(s));});
  const base='http://127.0.0.1:'+server.address().port;
  const call=async(route,method='GET',body,token,agent)=>{
    const response=await originalFetch(base+route,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(agent?{'X-Agent-ID':agent}:{})},...(body?{body:JSON.stringify(body)}:{})});
    return {status:response.status,data:await response.json()};
  };
  try{
    const a=(await call('/api/account/register','POST',{company:'Tenant A',email:'a@example.test',password:'example-password'})).data;
    const b=(await call('/api/account/register','POST',{company:'Tenant B',email:'b@example.test',password:'example-password'})).data;
    assert.equal((await call('/api/workspace/agents','POST',{name:'Second',portrait:'maya'},a.token)).status,403);
    assert.equal((await call('/api/super-admin/tenants','GET',null,a.token)).status,401);
    assert.equal((await call('/api/super-admin/claim','POST',{setupToken:'wrong'},a.token)).status,403);
    assert.equal((await call('/api/super-admin/claim','POST',{setupToken:'test-claim-token'},b.token)).status,200);
    assert.equal((await call('/api/super-admin/tenants','GET',null,b.token)).status,200);
    assert.equal((await call('/api/super-admin/claim','POST',{setupToken:'test-claim-token'},a.token)).status,409);
    assert.equal((await call('/api/super-admin/tenants/'+a.workspace,'PATCH',{plan:'standard'},env.SUPER_ADMIN_TOKEN)).status,200);
    const agent=(await call('/api/workspace/agents','POST',{name:'Second',portrait:'maya'},a.token)).data;
    assert.ok(agent.id);
    assert.equal((await call('/api/workspace','GET',null,b.token,agent.id)).status,401);
    const store=(await call('/api/workspace/store','POST',{type:'mock',name:'Store A'},a.token,agent.id)).data;
    assert.ok(store.storeId);
    assert.equal((await call('/api/workspace/store/select','POST',{storeId:store.storeId},b.token)).status,404);
    assert.equal((await call('/api/workspace','GET',null,a.token,agent.id)).data.storeId,store.storeId);
    assert.equal((await call('/api/workspace','GET',null,a.token)).data.storeId,null);
    await call('/api/workspace','PUT',{published:true,name:'Second',portrait:'maya'},a.token,agent.id);
    await call('/api/workspace','PUT',{published:true},a.token);
    assert.equal((await call('/api/public/'+agent.id)).data.videoReady,false,'the platform OpenAI key is never used for a client');
    assert.equal((await call('/api/workspace/ai-key','PUT',{key:'nope'},a.token)).status,400);
    assert.deepEqual((await call('/api/workspace/ai-key','PUT',{key:'sk-test-clientkey-1234567890'},a.token)).data,{set:true,ends:'7890'});
    assert.equal(JSON.stringify((await call('/api/workspace','GET',null,a.token)).data).includes('clientkey'),false);
    assert.equal((await call('/api/public/'+agent.id)).data.videoReady,true);
    assert.equal((await originalFetch(base+'/api/v1/sessions',{method:'POST'})).status,404,'developer API is off by default');
    const visitor=(await call('/api/public/'+agent.id+'/session','POST',{})).data.token;
    const primary=(await call('/api/public/'+a.workspace+'/session','POST',{})).data.token;
    assert.equal((await call('/api/public/'+agent.id+'/video','POST',{},visitor)).status,200);
    assert.equal((await call('/api/public/'+a.workspace+'/video','POST',{},primary)).status,200);
    const billing=(await call('/api/billing','GET',null,a.token)).data;
    assert.equal(billing.usage.used,10);assert.equal(billing.usage.remaining,990);
    assert.equal((await call('/api/billing','GET',null,b.token)).data.usage.used,0);
    await call('/api/public/'+agent.id+'/video','DELETE',null,visitor);
    await call('/api/public/'+a.workspace+'/video','DELETE',null,primary);
    assert.equal((await call('/api/super-admin/tenants/'+a.workspace,'PATCH',{plan:'trial'},env.SUPER_ADMIN_TOKEN)).status,200);
    // exact minutes: both calls were stopped by the visitor right away, so each counts 1 minute, not the 5 reserved
    assert.equal((await call('/api/billing','GET',null,a.token)).data.usage.used,2);
    assert.equal((await call('/api/public/'+a.workspace+'/video','POST',{},primary)).status,200);
    assert.equal((await call('/api/super-admin/tenants/'+a.workspace,'PATCH',{suspended:true},env.SUPER_ADMIN_TOKEN)).status,200);
    assert.equal((await call('/api/public/'+agent.id)).status,404);
    assert.equal((await call('/api/workspace','GET',null,a.token)).status,403);
    const stripe=new Stripe(env.STRIPE_SECRET_KEY);
    const payload=JSON.stringify({id:'evt_test_1',type:'unhandled.test',data:{object:{}}});
    const signature=stripe.webhooks.generateTestHeaderString({payload,secret:env.STRIPE_WEBHOOK_SECRET});
    const send=signature=>originalFetch(base+'/api/billing/webhook',{method:'POST',headers:{'Content-Type':'application/json','stripe-signature':signature},body:payload});
    assert.equal((await send('invalid')).status,400);assert.equal((await send(signature)).status,200);assert.equal((await send(signature)).status,200);
  }finally{global.fetch=originalFetch;server.close();}
});

test('encrypted SQLite migrates legacy workspace data and can reopen it',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ccp-workspace-'));
  const file=path.join(dir,'workspaces.json');
  fs.writeFileSync(file,JSON.stringify({users:[],workspaces:[{id:'a',store:{accessToken:'merchant-secret-fixture'}}]}));
  let db;
  try{
    db=persistWorkspaces(file,{});
    assert.equal(db.data.workspaces[0].store.accessToken,'merchant-secret-fixture');
    db.close();
    assert.equal(fs.existsSync(file),false);
    assert.equal(fs.readFileSync(file+'.sqlite').includes(Buffer.from('merchant-secret-fixture')),false);
    assert.equal(fs.readFileSync(file+'.legacy.enc').includes(Buffer.from('merchant-secret-fixture')),false);
    db=persistWorkspaces(file,{});
    assert.equal(db.data.workspaces[0].store.accessToken,'merchant-secret-fixture');
  }finally{db?.close();fs.rmSync(dir,{recursive:true,force:true});}
});
