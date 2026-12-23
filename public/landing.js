const industries = {
  Fashion: { description: 'Help shoppers find the right style, size and fit.', points: ['Suggest products for an occasion', 'Check available sizes and stock', 'Answer shipping and return questions'], conversation: [['user','Do you have a black T-shirt?'],['assistant','The Classic Black T-Shirt is available. I can help you find the right size.']] },
  Electronics: { description: 'Explain specifications and compare options in everyday language.', points: ['Find products by features and budget', 'Check availability before checkout', 'Explain product details and warranty policies'], conversation: [['user','Which headphones have Bluetooth?'],['assistant','The Wireless Bluetooth Headphones are $129. I can check their availability for you.']] },
  Beauty: { description: 'Guide shoppers through your catalog and store-approved information.', points: ['Find products by needs and preferences', 'Explain product information', 'Direct sensitive questions to your team'], conversation: [['user','Do you have a gentle cleanser?'],['assistant','I can look through your catalog and show suitable options.']] },
  'Home & Furniture': { description: 'Help customers evaluate products and understand delivery details.', points: ['Compare dimensions and materials', 'Check stock and variations', 'Explain delivery and returns'], conversation: [['user','Can you help me compare these items?'],['assistant','Of course. Tell me which products you are considering.']] },
  'Professional Services': { description: 'Answer business questions and capture requests for follow-up.', points: ['Explain your services and policies', 'Answer common questions', 'Collect contact requests for your team'], conversation: [['user','Can someone contact me about your services?'],['assistant','Yes. Share your name and email, and I can record a follow-up request.']] },
};
const $ = selector => document.querySelector(selector);
const tabs = $('#tabs');
function selectIndustry(name) {
  const data = industries[name];
  for (const button of tabs.children) button.setAttribute('aria-selected', String(button.dataset.industry === name));
  $('#indTitle').textContent = name; $('#indDesc').textContent = data.description;
  $('#indList').replaceChildren(...data.points.map(point => { const item = document.createElement('li'); item.textContent = point; return item; }));
  const example = data.conversation.map(([role, text]) => { const message = document.createElement('div'); message.className = `example-message ${role}`; message.textContent = text; return message; });
  const label = document.createElement('span'); label.className = 'sample-label'; label.textContent = 'Illustrative conversation';
  $('#indChat').replaceChildren(...example, label);
}
for (const name of Object.keys(industries)) { const button = document.createElement('button'); button.type = 'button'; button.role = 'tab'; button.dataset.industry = name; button.textContent = name; button.setAttribute('aria-controls','industryPanel'); button.onclick = () => selectIndustry(name); tabs.append(button); }
selectIndustry('Fashion');
$('#menuToggle').onclick = event => { const open = event.currentTarget.getAttribute('aria-expanded') !== 'true'; event.currentTarget.setAttribute('aria-expanded', String(open)); $('#navLinks').classList.toggle('open', open); };
$('#navLinks').addEventListener('click', event => { if (event.target.closest('a')) { $('#menuToggle').setAttribute('aria-expanded','false'); $('#navLinks').classList.remove('open'); } });
fetch('/api/public/demo').then(response => response.ok ? response.json() : null).then(profile => { if (profile?.videoReady) $('#demoStatus').textContent = 'Live sandbox video and sample-store chat are available.'; }).catch(() => {});
