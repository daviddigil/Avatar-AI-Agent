const $=s=>document.querySelector(s);
let token=sessionStorage.getItem('ccp-super-admin')||sessionStorage.getItem('ccp-token'), customers=[];
async function api(path,method='GET',body){
  const response=await fetch(path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Request failed');return result;
}
const status=message=>$('#status').textContent=message;
const number=n=>Number(n||0).toLocaleString();
const money=(n,currency)=>new Intl.NumberFormat('en',{style:'currency',currency:currency.toUpperCase(),maximumFractionDigits:0}).format(n);
const button=(label,handler)=>{const b=document.createElement('button');b.className='secondary';b.textContent=label;b.onclick=handler;return b;};
const cell=(row,text)=>{const td=document.createElement('td');if(text!==undefined)td.textContent=text;row.append(td);return td;};
async function update(customer,fields){try{await api('/api/super-admin/tenants/'+customer.id,'PATCH',fields);await load();status('Business account updated.');}catch(e){status(e.message);}}
async function details(customer){try{const {agents}=await api('/api/super-admin/tenants/'+customer.id+'/agents');$('#detailTitle').textContent=customer.company+' · avatars';$('#agentDetails').replaceChildren(...agents.map(a=>{const row=document.createElement('div');row.className='list-row';const text=document.createElement('div');text.textContent=a.name+' · '+a.portrait+' · '+a.conversations+' conversations · '+a.leads+' leads';row.append(text);if(a.published){const link=document.createElement('a');link.href='/agent.html?agent='+encodeURIComponent(a.id);link.textContent='Open public agent ↗';link.target='_blank';link.rel='noopener';row.append(link);}return row;}));$('#details').hidden=false;}catch(e){status(e.message);}}
function render(){
  const q=$('#search').value.toLowerCase();
  $('#rows').replaceChildren(...customers.filter(c=>(c.company+' '+c.email).toLowerCase().includes(q)).map(c=>{
    const row=document.createElement('tr');
    const company=cell(row,c.company);const email=document.createElement('small');email.textContent=c.email||'';company.append(email);
    const plan=cell(row);const select=document.createElement('select');select.replaceChildren(...['trial','standard','custom'].map(p=>new Option(p,p,p===c.plan,p===c.plan)));select.disabled=Boolean(c.billing&&['active','trialing','past_due'].includes(c.billing.status));select.onchange=()=>update(c,{plan:select.value});plan.append(select);
    cell(row,c.agents+' / '+c.stores);
    const usage=cell(row,number(c.usage.used)+' / '+number(c.usage.limit));const progress=document.createElement('progress');progress.max=c.usage.limit;progress.value=c.usage.used;usage.append(document.createElement('br'),progress);
    cell(row,c.billing?.status||'No paid subscription');
    const state=cell(row);const badge=document.createElement('span');badge.className='admin-state'+(c.suspended?' suspended':'');badge.textContent=c.suspended?'Suspended':'Active';state.append(badge);
    const actions=cell(row);actions.append(button('View avatars',()=>details(c)),button(c.suspended?'Resume':'Suspend',()=>{if(confirm((c.suspended?'Resume ':'Suspend ')+c.company+'?'))void update(c,{suspended:!c.suspended});}));
    return row;
  }));
}
async function load(){const r=await api('/api/super-admin/tenants');customers=r.customers;$('#customers').textContent=number(customers.length);$('#agents').textContent=number(customers.reduce((n,c)=>n+c.agents,0));$('#minutes').textContent=number(customers.reduce((n,c)=>n+c.usage.used,0));$('#stores').textContent=number(customers.reduce((n,c)=>n+c.stores,0));for(const currency of ['usd','aed','inr'])$('#'+currency).textContent=money(r.revenue[currency],currency);const k=r.capacity;$('#capacity').textContent=k?'Video provider capacity: '+number(k.activeSessions)+(k.maxConcurrent?' / '+number(k.maxConcurrent):'')+' live calls now · '+number(k.monthMinutes)+(k.planMinutes?' / '+number(k.planMinutes):'')+' minutes this month'+(k.planMinutes&&k.monthMinutes>k.planMinutes*0.8?' — upgrade your provider plan soon':''):'';$('#login').hidden=true;$('#accountLogin').hidden=true;$('#logout').hidden=false;$('#overview').hidden=false;render();}
$('#accountLogin').onsubmit=async e=>{e.preventDefault();try{const response=await fetch('/api/account/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});const result=await response.json();if(!response.ok)throw Error(result.error||'Sign-in failed');token=result.token;await load();sessionStorage.setItem('ccp-super-admin',token);e.target.reset();status('');}catch(err){status(err.message);}};
$('#login').onsubmit=async e=>{e.preventDefault();token=e.target.elements.token.value;try{await load();sessionStorage.setItem('ccp-super-admin',token);e.target.reset();status('');}catch(error){status(error.message);}};
$('#logout').onclick=()=>{sessionStorage.removeItem('ccp-super-admin');sessionStorage.removeItem('ccp-token');location.reload();};
$('#search').oninput=render;$('#refresh').onclick=()=>load().catch(e=>status(e.message));if(token)load().catch(e=>{sessionStorage.removeItem('ccp-super-admin');status(e.message);});
