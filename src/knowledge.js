import dns from 'node:dns/promises';
import https from 'node:https';

const publicIPv4 = address => {
  const [a, b] = address.split('.').map(Number);
  return a > 0 && a < 224 && a !== 10 && a !== 127 && a !== 169 && !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && (b === 168 || b === 0)) && !(a === 100 && b >= 64 && b <= 127) && !(a === 198 && (b === 18 || b === 19));
};

export async function importWebsite(input) {
  const url = new URL(input);
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443') || !url.hostname.includes('.')) throw new Error('Enter a public HTTPS web page.');
  const addresses = await dns.resolve4(url.hostname);
  if (!addresses.length || addresses.some(address => !publicIPv4(address))) throw new Error('Enter a public HTTPS web page.');
  const html = await new Promise((resolve, reject) => {
    const request = https.get(url, { family: 4, lookup: (_host, options, callback) => options.all ? callback(null, [{ address: addresses[0], family: 4 }]) : callback(null, addresses[0], 4), headers: { 'User-Agent': 'ChatCartPro Knowledge Import', Accept: 'text/html,text/plain' } }, response => {
      if (response.statusCode !== 200 || !/^text\/(html|plain)/i.test(response.headers['content-type'] || '')) { response.resume(); return reject(new Error('The page must return public HTML or text without redirects.')); }
      let size = 0; const chunks = [];
      response.on('data', chunk => { size += chunk.length; if (size > 1_000_000) request.destroy(new Error('Page is too large.')); else chunks.push(chunk); });
      response.on('end', () => resolve(Buffer.concat(chunks).toString('utf8'))); response.on('error', reject);
    });
    request.on('error', reject); request.setTimeout(10_000, () => request.destroy(new Error('Page import timed out.')));
  });
  const text = html.replace(/<!--[^]*?-->/g, '').replace(/<(script|style|noscript|svg|nav|footer|header)\b[^>]*>[^]*?<\/\1\s*>/gi, '').replace(/<\/(p|div|section|article|h[1-6]|li)>/gi, '\n\n').replace(/<[^>]*>/g, ' ').replace(/&(?:nbsp|amp|lt|gt|quot|#39);/g, match => ({ '&nbsp;':' ', '&amp;':'&', '&lt;':'<', '&gt;':'>', '&quot;':'"', '&#39;':"'" }[match])).replace(/[\t ]+/g, ' ').replace(/\n\s*\n/g, '\n\n').trim().slice(0, 60_000);
  if (!text) throw new Error('No readable page content found.');
  return { title: url.hostname + url.pathname, text };
}
