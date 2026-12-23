import { publicStoreRequest } from './public-request.js';

export function createWooStore({url,consumerKey,consumerSecret}, request=publicStoreRequest) {
  const auth='Basic '+Buffer.from(consumerKey+':'+consumerSecret).toString('base64');
  const base=url.replace(/\/$/,'')+'/wp-json/wc/v3';
  const call=(path,opts={})=>request(base+path,{...opts,headers:{Authorization:auth,'Content-Type':'application/json'}});
  let currency;
  async function currencyCode(){
    if(currency)return currency;
    try{currency=(await call('/settings/general/woocommerce_currency')).value;}catch{}
    return currency||'store';
  }
  const stock=p=>p.manage_stock?p.stock_quantity:p.stock_status==='instock'?null:0;
  const published=p=>p.status==='publish'&&p.purchasable!==false&&p.catalog_visibility!=='hidden';
  const variationId=(parent,v)=>String(parent)+':'+String(v);
  const map=(p,currency,parent)=>({
    id:parent?variationId(parent.id,p.id):String(p.id),sku:p.sku,
    title:parent?parent.name+(p.attributes?.length?' - '+p.attributes.map(a=>a.option).join(', '):''):p.name,
    price:Number(p.price),currency,stock:stock(p),url:p.permalink||parent?.permalink
  });
  return {
    type:'woocommerce',
    async searchProducts(q=''){
      const [products,currency]=await Promise.all([call('/products?per_page=20&status=publish&search='+encodeURIComponent(q)),currencyCode()]);
      const result=[];
      for(const product of products.filter(published)){
        if(product.type==='variable'){
          const variants=await call('/products/'+product.id+'/variations?per_page=20&status=publish');
          result.push(...variants.filter(v=>v.purchasable!==false&&v.status==='publish'&&v.price!=='').map(v=>map(v,currency,product)));
        }else if(product.type==='simple'&&product.price!=='')result.push(map(product,currency));
        if(result.length>=30)break;
      }
      return result.slice(0,30);
    },
    async getProduct(id){
      const [parentId,variant]=String(id).split(':');
      if(!/^\d+$/.test(parentId)||variant&&!/^\d+$/.test(variant))return null;
      const [parent,currency]=await Promise.all([call('/products/'+parentId),currencyCode()]);
      if(!published(parent))return null;
      if(variant){const v=await call('/products/'+parentId+'/variations/'+variant);return v.purchasable!==false&&v.status==='publish'&&v.price!==''?map(v,currency,parent):null;}
      return parent.type==='simple'&&parent.price!==''?map(parent,currency):null;
    },
    async createOrder({items,customer}){
      const line_items=items.map(i=>{const [product_id,variation_id]=String(i.productId).split(':').map(Number);return {product_id, ...(variation_id?{variation_id}:{}),quantity:Number(i.quantity)};});
      const order=await call('/orders',{method:'POST',body:JSON.stringify({status:'pending',set_paid:false,billing:{first_name:customer?.name||'',email:customer?.email||'',phone:customer?.phone||''},line_items})});
      return {id:String(order.id),status:order.status,total:Number(order.total),currency:order.currency,checkoutUrl:order.payment_url};
    },
    async getOrder(id){try{const o=await call('/orders/'+encodeURIComponent(id));return{id:String(o.id),status:o.status,total:Number(o.total),currency:o.currency};}catch{return null;}}
  };
}
