const $ = selector => document.querySelector(selector);
let token = sessionStorage.getItem('ccp-token'), workspace, register = false, portrait = 'ava';
const status = text => { $('#status').textContent = text; };
async function api(path, method = 'GET', body) {
  const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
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
  choose(w.portrait); $('#published').checked = w.published; $('#storeForm').elements.type.value = w.storeType; $('#shopify').hidden = w.storeType !== 'shopify';
  $('#videoReadiness').textContent = w.videoReady ? 'Live video provider is configured.' : 'Text agent is available. Live video requires provider configuration.';
  const url = `${location.origin}/call.html?agent=${encodeURIComponent(w.id)}`; $('#previewLink').href = url; $('#embed').value = `<script src="${location.origin}/embed.js" data-agent="${w.id}"></script>`;
  $('#sources').replaceChildren(...(w.knowledge.length ? w.knowledge.map(k => item(k.title, k.text.slice(0, 160), async () => { try { await api(`/api/workspace/knowledge/${k.id}`, 'DELETE'); await load(); status('Source removed.'); } catch(e) { status(e.message); } })) : [item('No sources yet','Add your first business knowledge source.') ]));
  $('#leads').replaceChildren(...(w.leads.length ? w.leads.map(l => item(`${l.name} · ${l.email}`, `${l.message || 'Requested follow-up'} · ${new Date(l.date).toLocaleString()}`)) : [item('No leads yet','Leads appear here when visitors request contact.') ]));
  $('#conversations').replaceChildren(...(w.conversations.length ? w.conversations.map(c => item(new Date(c.date).toLocaleString(), c.messages.map(m => `${m.role}: ${m.text}`).join('\n'))) : [item('No conversations yet','Test your agent to get started.') ]));
}
async function load() { workspace = await api('/api/workspace'); $('#auth').hidden = true; $('#studio').hidden = false; refresh(); }
$('#authToggle').onclick = () => { register = !register; $('#companyField').hidden = !register; $('#authForm').elements.company.required = register; $('#authTitle').textContent = register ? 'Create your business account' : 'Welcome to Avatar Studio'; $('#authSubmit').textContent = register ? 'Create account' : 'Sign in'; $('#authToggle').textContent = register ? 'Already have an account? Sign in' : 'Create an account'; };
$('#authForm').onsubmit = async event => { event.preventDefault(); const b = Object.fromEntries(new FormData(event.target)); try { const result = await api(`/api/account/${register ? 'register' : 'login'}`, 'POST', b); token = result.token; sessionStorage.setItem('ccp-token', token); await load(); } catch (error) { $('#authStatus').textContent = error.message; } };
$('#logout').onclick = async () => { await api('/api/account/logout','POST').catch(() => {}); sessionStorage.removeItem('ccp-token'); location.reload(); };
$('#avatarForm').onsubmit = async event => { event.preventDefault(); try { await api('/api/workspace','PUT',{...Object.fromEntries(new FormData(event.target)),portrait,published:workspace.published}); await load(); status('Avatar settings saved.'); } catch(e) { status(e.message); } };
$('#knowledgeForm').onsubmit = async event => { event.preventDefault(); try { await api('/api/workspace/knowledge','POST',Object.fromEntries(new FormData(event.target))); event.target.reset(); await load(); status('Knowledge source added.'); } catch(e) { status(e.message); } };
$('#importForm').onsubmit = async event => { event.preventDefault(); const button = event.target.querySelector('button'); button.disabled = true; status('Importing page…'); try { await api('/api/workspace/import','POST',Object.fromEntries(new FormData(event.target))); event.target.reset(); await load(); status('Website page imported.'); } catch(e) { status(e.message); } finally { button.disabled = false; } };
$('#knowledgeFile').onchange = async event => { const file = event.target.files[0]; if (!file) return; if (file.size > 60_000) return status('Choose a text file smaller than 60 KB.'); $('#knowledgeForm').elements.title.value = file.name; $('#knowledgeForm').elements.text.value = await file.text(); };
$('#storeForm').elements.type.onchange = event => { $('#shopify').hidden = event.target.value !== 'shopify'; };
$('#storeForm').onsubmit = async event => { event.preventDefault(); try { await api('/api/workspace/store','POST',Object.fromEntries(new FormData(event.target))); event.target.elements.accessToken.value = ''; await load(); status('Store configuration saved.'); } catch(e) { status(e.message); } };
$('#publish').onclick = async () => { try { await api('/api/workspace','PUT',{...workspace,published:$('#published').checked}); await load(); status(workspace.published ? 'Agent published.' : 'Agent is private.'); } catch(e) { status(e.message); } };
$('#copyEmbed').onclick = async () => { await navigator.clipboard.writeText($('#embed').value); status('Embed code copied.'); };
$('#previewButton').onclick = () => { if (!workspace.published) return status('Publish your agent before testing the public preview.'); $('#previewFrame').src = $('#previewLink').href; $('#previewFrame').hidden = false; };
if (token) load().catch(() => { sessionStorage.removeItem('ccp-token'); token = null; });
