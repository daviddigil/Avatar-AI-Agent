import dns from 'node:dns/promises';
import https from 'node:https';

const publicIP = address => {
  const [a,b] = address.split('.').map(Number);
  return a>0 && a<224 && a!==10 && a!==127 && a!==169 && !(a===172&&b>=16&&b<=31) && !(a===192&&(b===168||b===0)) && !(a===100&&b>=64&&b<=127) && !(a===198&&(b===18||b===19));
};
export function publicStoreUrl(input) {
  const url = new URL(input);
  if(url.protocol!=='https:' || url.username || url.password || (url.port && url.port!=='443') || !url.hostname.includes('.') || url.search || url.hash) throw Error('Enter a public HTTPS store URL');
  return url.href.replace(/\/$/,'');
}
export async function publicStoreRequest(input, options={}) {
  const url=new URL(input);
  publicStoreUrl(url.origin);
  const addresses=await dns.resolve4(url.hostname);
  if(!addresses.length || !addresses.every(publicIP)) throw Error('Store must use a public address');
  return new Promise((resolve,reject)=>{
    const request=https.request(url,{method:options.method||'GET',headers:options.headers,family:4,lookup:(_host,opts,cb)=>opts.all?cb(null,[{address:addresses[0],family:4}]):cb(null,addresses[0],4)},response=>{
      const chunks=[];let bytes=0;
      response.on('data',chunk=>{bytes+=chunk.length;if(bytes>4_000_000) request.destroy(Error('Store response too large'));else chunks.push(chunk);});
      response.on('end',()=>{if(response.statusCode<200||response.statusCode>=300)return reject(Error('Store request failed ('+response.statusCode+')'));try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));}catch{reject(Error('Invalid store response'));}});
      response.on('error',reject);
    });
    request.on('error',reject);request.setTimeout(15000,()=>request.destroy(Error('Store request timed out')));request.end(options.body);
  });
}
