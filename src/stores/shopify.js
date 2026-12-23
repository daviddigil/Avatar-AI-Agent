const PRODUCT_FIELDS = 'id title sku price inventoryQuantity product { title handle onlineStoreUrl status }';
const variantId=id=>String(id).startsWith('gid://shopify/ProductVariant/')?String(id):'gid://shopify/ProductVariant/'+id;
const orderId=id=>String(id).startsWith('gid://shopify/Order/')?String(id):'gid://shopify/Order/'+id;

export function createShopifyStore(cfg) {
  const { domain, apiVersion='2026-10' } = cfg;
  let refreshing;
  async function accessToken() {
    if (!cfg.expiresAt || cfg.expiresAt>Date.now()+60_000) return cfg.accessToken;
    if (!cfg.refreshToken || !cfg.clientId || !cfg.clientSecret) throw Error('Shopify access token expired; reconnect the store');
    refreshing ||= (async()=>{
      const response=await fetch('https://'+domain+'/admin/oauth/access_token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({client_id:cfg.clientId,client_secret:cfg.clientSecret,grant_type:'refresh_token',refresh_token:cfg.refreshToken}),signal:AbortSignal.timeout(15000)});
      if (!response.ok) throw Error('Shopify token refresh failed');
      const result=await response.json();
      cfg.accessToken=result.access_token;cfg.refreshToken=result.refresh_token||cfg.refreshToken;cfg.expiresAt=Date.now()+result.expires_in*1000;
      cfg.onRefresh?.(cfg);
      return cfg.accessToken;
    })().finally(()=>refreshing=null);
    return refreshing;
  }
  async function call(query,variables={}) {
    const response=await fetch('https://'+domain+'/admin/api/'+apiVersion+'/graphql.json',{method:'POST',headers:{'X-Shopify-Access-Token':await accessToken(),'Content-Type':'application/json'},body:JSON.stringify({query,variables}),signal:AbortSignal.timeout(15000),redirect:'error'});
    if(!response.ok)throw Error('Shopify request failed ('+response.status+')');
    const result=await response.json();
    if(result.errors?.length)throw Error('Shopify API returned an error');
    return result.data;
  }
  const available=v=>v?.product?.status==='ACTIVE'&&Boolean(v.product.onlineStoreUrl);
  const map=(v,currency)=>({id:v.id.split('/').at(-1),sku:v.sku,title:v.title==='Default Title'?v.product.title:v.product.title+' - '+v.title,price:Number(v.price),currency,stock:v.inventoryQuantity,url:v.product.onlineStoreUrl||'https://'+domain+'/products/'+v.product.handle});
  return {
    type:'shopify',
    async searchProducts(q='') {
      const search=String(q).replace(/["\\]/g,'').trim().slice(0,120);
      const query='status:active'+(search?' AND title:"'+search+'"':'');
      const data=await call('query($query:String){shop{currencyCode} products(first:20,query:$query){nodes{variants(first:20){nodes{'+PRODUCT_FIELDS+'}}}}}',{query});
      const variants=data.products.nodes.flatMap(product=>product.variants.nodes).filter(available);
      return variants.slice(0,30).map(v=>map(v,data.shop.currencyCode));
    },
    async getProduct(id) {
      const data=await call('query($id:ID!){shop{currencyCode} productVariant(id:$id){'+PRODUCT_FIELDS+'}}',{id:variantId(id)});
      return available(data.productVariant)?map(data.productVariant,data.shop.currencyCode):null;
    },
    async createOrder({items,customer}) {
      const data=await call('mutation($input:DraftOrderInput!){draftOrderCreate(input:$input){draftOrder{id invoiceUrl totalPriceSet{shopMoney{amount currencyCode}}} userErrors{message}}}',{input:{email:customer?.email,lineItems:items.map(i=>({variantId:variantId(i.productId),quantity:Number(i.quantity)})),note:'Created by ChatCartPro Avatar Agent'}});
      if(data.draftOrderCreate.userErrors.length||!data.draftOrderCreate.draftOrder)throw Error('Could not create Shopify draft order');
      const draft=data.draftOrderCreate.draftOrder,money=draft.totalPriceSet.shopMoney;
      return {id:draft.id,status:'awaiting_payment',total:Number(money.amount),currency:money.currencyCode,checkoutUrl:draft.invoiceUrl};
    },
    async getOrder(id) {
      const isDraft=String(id).startsWith('gid://shopify/DraftOrder/');
      if(isDraft){
        const data=await call('query($id:ID!){draftOrder(id:$id){id status totalPriceSet{shopMoney{amount currencyCode}} order{id displayFinancialStatus displayFulfillmentStatus}}}',{id});
        if(!data.draftOrder)return null;
        const d=data.draftOrder,m=d.totalPriceSet.shopMoney;
        return {id:d.id,status:d.order?.displayFinancialStatus||d.status,total:Number(m.amount),currency:m.currencyCode};
      }
      const data=await call('query($id:ID!){order(id:$id){id displayFinancialStatus displayFulfillmentStatus totalPriceSet{shopMoney{amount currencyCode}}}}',{id:orderId(id)});
      if(!data.order)return null;
      const o=data.order,m=o.totalPriceSet.shopMoney;
      return {id:o.id,status:o.displayFulfillmentStatus||o.displayFinancialStatus,total:Number(m.amount),currency:m.currencyCode};
    }
  };
}
