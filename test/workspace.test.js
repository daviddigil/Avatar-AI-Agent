import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';

test('workspace onboarding, published knowledge, lead and verified checkout are isolated', async () => {
  const server = await new Promise(resolve => { const s = createApp({ env: {}, dbFile: null }).listen(0, () => resolve(s)); });
  const base = `http://localhost:${server.address().port}`;
  const call = async (path, method = 'GET', body, token) => {
    const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: await response.json() };
  };
  try {
    const a = (await call('/api/account/register','POST',{ company:'One',email:'one@example.com',password:'sample-password' })).data;
    const b = (await call('/api/account/register','POST',{ company:'Two',email:'two@example.com',password:'sample-password' })).data;
    assert.equal((await call('/api/workspace')).status,401);
    assert.equal((await call(`/api/public/${a.workspace}`)).status,404);
    await call('/api/workspace/knowledge','POST',{ title:'Delivery policy',text:'Delivery is free on orders above $150.' }, a.token);
    assert.equal((await call('/api/workspace','GET',null,b.token)).data.knowledge.length,0);
    await call('/api/workspace','PUT',{ company:'One',name:'Ava',portrait:'ava',voice:'coral',language:'auto',published:true },a.token);
    const visitor = (await call(`/api/public/${a.workspace}/session`,'POST',{})).data.token;
    assert.equal((await call(`/api/public/${b.workspace}/chat`,'POST',{ message:'hello' },visitor)).status,401);
    const answer = await call(`/api/public/${a.workspace}/chat`,'POST',{ message:'What is your delivery policy?' },visitor);
    assert.match(answer.data.reply,/free on orders above/);
    const lead = { name:'Test Visitor', email:'visitor@example.com', message:'Please contact me', consent:true };
    assert.equal((await call(`/api/public/${a.workspace}/lead`,'POST',{...lead,consent:false},visitor)).status,400);
    assert.equal((await call(`/api/public/${a.workspace}/lead`,'POST',lead,visitor)).status,200);
    assert.equal((await call('/api/workspace','GET',null,a.token)).data.leads.length,1);
    assert.equal((await call('/api/workspace','GET',null,b.token)).data.leads.length,0);
    assert.equal((await call(`/api/public/${a.workspace}/video`,'POST',{},visitor)).status,503);
    const sample = (await call('/api/public/demo/session','POST',{})).data.token;
    const quote = (await call('/api/public/demo/chat','POST',{message:'order 2 of p2'},sample)).data.pending;
    assert.equal(quote.items[0].quantity,2);
    assert.equal((await call('/api/public/demo/checkout','POST',{id:quote.id,name:'Sample',email:'x@example.com',confirm:false},sample)).status,400);
    assert.equal((await call('/api/public/demo/checkout','POST',{id:quote.id,name:'Sample',email:'x@example.com',confirm:true},sample)).data.demo,true);
    assert.equal((await call('/api/public/demo/checkout','POST',{id:quote.id,name:'Sample',email:'x@example.com',confirm:true},sample)).status,400);
  } finally { server.close(); }
});
