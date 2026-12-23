const $ = selector => document.querySelector(selector);
let token = sessionStorage.getItem('ccp-token'), workspace, activeAgent = sessionStorage.getItem('ccp-agent'), register = false, portrait = 'ava';
const status = text => { $('#status').textContent = text; };
async function api(path, method = 'GET', body) {
  const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(activeAgent ? {'X-Agent-ID':activeAgent} : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Request failed'); return data;
}
function item(title, detail, action) {
  const row = document.createElement('div'); row.className = 'list-row';
  const content = document.createElement('div'), strong = document.createElement('b'), p = document.createElement('p');
  strong.textContent = title; p.textContent = detail; content.append(strong, p); row.append(content);
  if (action) { const button = document.createElement('button'); button.className = 'secondary'; button.textContent = 'Remove'; button.onclick = action; row.append(button); }
  return row;
}
function tab(name) { document.querySelectorAll('[data-page]').forEach(el => { el.hidden = el.dataset.page !== name; }); document.querySelectorAll('[data-tab]').forEach(el => el.setAttribute('aria-current', String(el.dataset.tab === name))); $('#pageTitle').textContent = document.querySelector(`[data-tab="${name}"]`).textContent; status(''); }
document.querySelectorAll('[data-tab],[data-go]').forEach(el => el.onclick = () => tab(el.dataset.tab || el.dataset.go));
function choose(value) { portrait = value; document.querySelectorAll('[data-portrait]').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.portrait === value))); $('#selectedPortrait').className = `portrait ${value}`; }
document.querySelectorAll('[data-portrait]').forEach(el => el.onclick = () => choose(el.dataset.portrait));
function refresh() {
  const w = workspace; $('#workspaceName').textContent = w.company; $('#overviewName').textContent = w.name; $('#publishStatus').textContent = w.published ? 'Published' : 'Draft agent';
  $('#countKnowledge').textContent = w.knowledge.length; $('#countChats').textContent = w.conversations.length; $('#countLeads').textContent = w.leads.length;
  const form = $('#avatarForm'); for (const key of ['company','name','voice','language','instructions']) form.elements[key].value = key === 'voice' ? ({ nova: 'marin', onyx: 'cedar' }[w[key]] || w[key]) : w[key] || '';
  choose(w.portrait); $('#published').checked = w.published;
  $('#videoReadiness').textContent = w.videoReady ? 'Live video provider is configured.' : 'Text agent is available. Live video requires provider configuration.';
  const url = `${location.origin}/call.html?agent=${encodeURIComponent(w.id)}`; $('#previewLink').href = url; $('#embed').value = `<script src="${location.origin}/embed.js" data-agent="${w.id}"></script>`;
  $('#sources').replaceChildren(...(w.knowledge.length ? w.knowledge.map(k => item(k.title, k.text.slice(0, 160), async () => { try { await api(`/api/workspace/knowledge/${k.id}`, 'DELETE'); await load(); status('Source removed.'); } catch(e) { status(e.message); } })) : [item('No sources yet','Add your first business knowledge source.') ]));
  $('#leads').replaceChildren(...(w.leads.length ? w.leads.map(l => item(`${l.name} · ${l.email}`, `${l.message || 'Requested follow-up'} · ${new Date(l.date).toLocaleString()}`)) : [item('No leads yet','Leads appear here when visitors request contact.') ]));
  $('#conversations').replaceChildren(...(w.conversations.length ? w.conversations.map(c => item(new Date(c.date).toLocaleString(), c.messages.map(m => `${m.role}: ${m.text}`).join('\n'))) : [item('No conversations yet','Test your agent to get started.') ]));
}
async function load() {
  try { workspace=await api('/api/workspace'); }
  catch(error){if(!activeAgent)throw error;activeAgent=null;sessionStorage.removeItem('ccp-agent');workspace=await api('/api/workspace');}
  $('#auth').hidden=true;$('#studio').hidden=false;refresh();
  await Promise.all([loadAgents(),loadStores(),loadBilling(),loadCustom()]);
  const params=new URLSearchParams(location.search);
  if(params.has('billing')||params.has('plan')){tab('billing');history.replaceState(null,'',location.pathname);}
  else if(params.has('store')){tab('store');status(params.get('store')==='failed'?'Store authorization failed.':'Check your connected stores.');history.replaceState(null,'',location.pathname);}
}
$('#authToggle').onclick = () => { register = !register; $('#companyField').hidden = !register; $('#authForm').elements.company.required = register; $('#authTitle').textContent = register ? 'Create your business account' : 'Welcome to ChatCartPro AI Avatar Agent'; $('#authSubmit').textContent = register ? 'Create account' : 'Sign in'; $('#authToggle').textContent = register ? 'Already have an account? Sign in' : 'Create an account'; };
$('#authForm').onsubmit = async event => { event.preventDefault(); const b = Object.fromEntries(new FormData(event.target)); try { const result = await api(`/api/account/${register ? 'register' : 'login'}`, 'POST', b); token = result.token; activeAgent=null; sessionStorage.removeItem('ccp-agent'); sessionStorage.setItem('ccp-token', token); if (register) { location.href = '/start.html'; return; } await load(); } catch (error) { $('#authStatus').textContent = error.message; } };
$('#logout').onclick = async () => { await api('/api/account/logout','POST').catch(() => {}); sessionStorage.removeItem('ccp-token'); sessionStorage.removeItem('ccp-agent'); location.reload(); };
$('#avatarForm').onsubmit = async event => { event.preventDefault(); try { await api('/api/workspace','PUT',{...Object.fromEntries(new FormData(event.target)),portrait,published:workspace.published}); await load(); status('Avatar settings saved.'); } catch(e) { status(e.message); } };
$('#knowledgeForm').onsubmit = async event => { event.preventDefault(); try { await api('/api/workspace/knowledge','POST',Object.fromEntries(new FormData(event.target))); event.target.reset(); await load(); status('Knowledge source added.'); } catch(e) { status(e.message); } };
$('#importForm').onsubmit = async event => { event.preventDefault(); const button = event.target.querySelector('button'); button.disabled = true; status('Importing page…'); try { await api('/api/workspace/import','POST',Object.fromEntries(new FormData(event.target))); event.target.reset(); await load(); status('Website page imported.'); } catch(e) { status(e.message); } finally { button.disabled = false; } };
$('#knowledgeFile').onchange = async event => { const file = event.target.files[0]; if (!file) return; if (file.size > 60_000) return status('Choose a text file smaller than 60 KB.'); $('#knowledgeForm').elements.title.value = file.name; $('#knowledgeForm').elements.text.value = await file.text(); };
function storeFields(){const type=$('#storeForm').elements.type.value;$('#shopify').hidden=type!=='shopify';$('#woocommerce').hidden=type!=='woocommerce';}
$('#storeForm').elements.type.onchange=storeFields;
$('#storeForm').onsubmit=async event=>{event.preventDefault();try{await api('/api/workspace/store','POST',Object.fromEntries(new FormData(event.target)));event.target.reset();storeFields();$('#storeSubmit').textContent='Connect store';await load();status('Store connected.');}catch(e){status(e.message);}};$('#publish').onclick = async () => { try { await api('/api/workspace','PUT',{...workspace,published:$('#published').checked}); await load(); status(workspace.published ? 'Agent published.' : 'Agent is private.'); } catch(e) { status(e.message); } };
$('#copyEmbed').onclick = async () => { await navigator.clipboard.writeText($('#embed').value); status('Embed code copied.'); };
$('#previewButton').onclick = () => { if (!workspace.published) return status('Publish your agent before testing the public preview.'); $('#previewFrame').src = $('#previewLink').href; $('#previewFrame').hidden = false; };
function action(label,handler){const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent=label;button.onclick=handler;return button;}
function selectAgent(id){activeAgent=id;sessionStorage.setItem('ccp-agent',id);load().catch(e=>status(e.message));}
$('#activeAgent').onchange=e=>selectAgent(e.target.value);
async function loadAgents(){
  const {agents,limit}=await api('/api/workspace/agents');
  $('#agentLimit').textContent=agents.length+' of '+limit+' avatars';
  $('#activeAgent').replaceChildren(...agents.map(a=>new Option(a.name,a.id,a.id===workspace.id,a.id===workspace.id)));
  $('#agentList').replaceChildren(...agents.map(a=>{
    const row=item(a.name,a.published?'Published':'Draft');
    row.append(action('Manage',()=>selectAgent(a.id)));
    if(a.id!==workspace.tenant.id)row.append(action('Archive',async()=>{if(!confirm('Archive '+a.name+'? Its public widget will be disabled.'))return;try{await api('/api/workspace/agents/'+a.id,'DELETE');if(activeAgent===a.id)activeAgent=null;await load();}catch(e){status(e.message);}}));
    return row;
  }));
  $('#newAgent button').disabled=agents.length>=limit;
}
$('#newAgent').onsubmit=async e=>{e.preventDefault();try{const a=await api('/api/workspace/agents','POST',Object.fromEntries(new FormData(e.target)));e.target.reset();selectAgent(a.id);tab('avatar');}catch(error){status(error.message);}};
async function loadStores(){
  const {stores,limit,shopifyOAuth}=await api('/api/workspace/stores');
  $('#storeLimit').textContent=stores.length+' of '+limit+' stores';
  $('#agentStore').replaceChildren(new Option('No store (knowledge only)',''),...stores.map(c=>new Option(c.name+' · '+c.type,c.id)));
  $('#agentStore').value=workspace.storeId||'';
  $('#shopifyConnect').disabled=!shopifyOAuth;
  $('#storeList').replaceChildren(...stores.map(c=>{
    const row=item(c.name,c.type);
    row.append(action('Edit',()=>{const f=$('#storeForm');f.elements.connectionId.value=c.id;f.elements.name.value=c.name;f.elements.type.value=c.type;f.elements.domain.value=c.domain||'';f.elements.url.value=c.url||'';storeFields();$('#storeSubmit').textContent='Replace connection';}));
    row.append(action('Disconnect',async()=>{if(!confirm('Disconnect this store from all linked avatars?'))return;try{await api('/api/workspace/stores/'+c.id,'DELETE');await load();}catch(e){status(e.message);}}));
    return row;
  }));
}
$('#storeAssign').onsubmit=async e=>{e.preventDefault();try{await api('/api/workspace/store/select','POST',{storeId:$('#agentStore').value});await load();status('Store assigned to avatar.');}catch(err){status(err.message);}};
$('#shopifyConnect').onclick=async()=>{try{const r=await api('/api/commerce/shopify/connect','POST',{domain:$('#storeForm').elements.domain.value});location.href=r.url;}catch(e){status(e.message);}};
$('#wooConnect').onclick=async()=>{try{const r=await api('/api/commerce/woocommerce/connect','POST',{url:$('#storeForm').elements.url.value});location.href=r.url;}catch(e){status(e.message);}};
async function loadBilling(){
  const b=await api('/api/billing');const u=b.usage;
  $('#billingPlan').textContent=b.plans[u.plan]?.title||u.plan;
  $('#usedMinutes').textContent=u.used;$('#remainingMinutes').textContent=u.remaining;$('#usageBar').max=u.limit;$('#usageBar').value=u.used;
  $('#billingStatus').textContent=b.billingEnabled?(b.subscription?'Subscription '+b.subscription.status:'Choose a subscription to activate your paid allowance.'):'Subscription checkout is awaiting payment configuration.';
  $('#billingPortal').disabled=!b.billingEnabled||!b.subscription;
  const g=b.payAsYouGo, pf=$('#paygForm');pf.hidden=!g?.available;
  if(g?.available){
    const money=(g.ratePerMinute/100).toLocaleString(undefined,{style:'currency',currency:g.currency.toUpperCase()});
    $('#paygText').textContent=g.enabled?'On. Minutes beyond your plan cost '+money+' each, up to '+g.capMinutes+' extra minutes this month ('+u.overage.used+' used).':'Off. When your included minutes run out, video stops and text chat continues. Turn this on to keep going and pay per extra minute.';
    pf.elements.cap.value=g.capMinutes||pf.elements.cap.value;$('#paygCost').textContent='Worst case this month: '+(g.ratePerMinute*pf.elements.cap.value/100).toLocaleString(undefined,{style:'currency',currency:g.currency.toUpperCase()})+' on top of your plan.';
    $('#paygOn').textContent=g.enabled?'Update cap':'Enable pay-as-you-go';$('#paygOff').hidden=!g.enabled;
  }
    document.querySelectorAll('.plan-form').forEach(form=>{
    const currencies=b.availablePrices?.[form.dataset.plan]||[];
    for(const option of form.elements.currency.options)option.disabled=b.billingEnabled&&!currencies.includes(option.value);
    if(b.billingEnabled&&!currencies.includes(form.elements.currency.value)&&currencies.length)form.elements.currency.value=currencies[0];
    form.querySelector('button').disabled=!b.billingEnabled||!currencies.length||Boolean(b.subscription&&['active','trialing','past_due','unpaid'].includes(b.subscription.status));
  });
}
document.querySelectorAll('.plan-form').forEach(form=>form.onsubmit=async e=>{e.preventDefault();try{const r=await api('/api/billing/checkout','POST',{plan:form.dataset.plan,currency:form.elements.currency.value});location.href=r.url;}catch(err){status(err.message);}});
$('#paygForm').onsubmit=async e=>{e.preventDefault();try{await api('/api/billing/overage','POST',{enabled:true,capMinutes:Number($('#paygForm').elements.cap.value)});await loadBilling();status('Pay-as-you-go saved.');}catch(err){status(err.message);}};
$('#paygOff').onclick=async()=>{try{await api('/api/billing/overage','POST',{enabled:false});await loadBilling();status('Pay-as-you-go turned off.');}catch(err){status(err.message);}};
$('#billingPortal').onclick=async()=>{try{const r=await api('/api/billing/portal','POST',{});location.href=r.url;}catch(e){status(e.message);}};
async function loadCustom(){
  const c=await api('/api/workspace/custom-avatar');$('#customStatus').textContent=c.faceReady?'Your custom face is active.':c.limit?'Create a custom face from an authorized portrait.':'Custom face generation is included in the Custom plan.';
  $('#customForm button').disabled=!c.limit||!c.available;
  $('#generations').replaceChildren(...c.generations.map(g=>{const row=item('Custom face',g.status+' · '+new Date(g.date).toLocaleDateString());if(!['failed','completed','submission_unknown'].includes(g.status))row.append(action('Refresh',async()=>{try{await api('/api/workspace/custom-avatar/'+g.id+'/refresh','POST',{});await load();}catch(e){status(e.message);}}));return row;}));
}
$('#customForm').onsubmit=async e=>{e.preventDefault();const file=e.target.elements.image.files[0];if(!file||file.size>1_000_000)return status('Choose an image up to 1 MB.');try{const bytes=new Uint8Array(await file.arrayBuffer());let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));await api('/api/workspace/custom-avatar','POST',{image:btoa(raw),mime:file.type});await load();status('Custom avatar submitted for generation.');}catch(err){status(err.message);}};
if (token) load().catch(() => { sessionStorage.removeItem('ccp-token'); token = null; });
