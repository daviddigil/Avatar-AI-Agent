import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createShopifyStore } from '../src/stores/shopify.js';
import { createWooStore } from '../src/stores/woocommerce.js';

test('Shopify GraphQL product variants and draft checkout use merchant currency and IDs',async()=>{
  const old=global.fetch;
  const variant={id:'gid://shopify/ProductVariant/123',title:'Default Title',sku:'H1',price:'49.90',inventoryQuantity:12,product:{title:'Headphones',handle:'headphones',status:'ACTIVE',onlineStoreUrl:'https://store.example/headphones'}};
  global.fetch=async(url,opts)=>{
    const {query,variables}=JSON.parse(opts.body);
    assert.equal(opts.headers['X-Shopify-Access-Token'],'merchant-token');
    if(query.startsWith('query($query')){assert.match(variables.query,/title:"Headphones"/);return Response.json({data:{shop:{currencyCode:'AED'},products:{nodes:[{variants:{nodes:[variant]}}]}}});}
    if(query.includes('productVariant(id:'))return Response.json({data:{shop:{currencyCode:'AED'},productVariant:variant}});
    if(query.includes('draftOrderCreate')){
      assert.deepEqual(variables.input.lineItems,[{variantId:variant.id,quantity:2}]);
      return Response.json({data:{draftOrderCreate:{userErrors:[],draftOrder:{id:'gid://shopify/DraftOrder/12',invoiceUrl:'https://store.example/checkout',totalPriceSet:{shopMoney:{amount:'99.80',currencyCode:'AED'}}}}}});
    }
    throw Error('Unexpected API request');
  };
  try{
    const store=createShopifyStore({domain:'sample.myshopify.com',accessToken:'merchant-token'});
    const products=await store.searchProducts('Headphones');
    assert.equal(products[0].id,'123');assert.equal(products[0].currency,'AED');
    assert.equal((await store.getProduct('123')).stock,12);
    const checkout=await store.createOrder({items:[{productId:'123',quantity:2}],customer:{email:'buyer@example.test'}});
    assert.equal(checkout.checkoutUrl,'https://store.example/checkout');assert.equal(checkout.total,99.8);
  }finally{global.fetch=old;}
});

test('WooCommerce variable product integration creates an unpaid order with the correct variation',async()=>{
  const parent={id:1,name:'T-shirt',type:'variable',status:'publish',purchasable:true,catalog_visibility:'visible',permalink:'https://store.example/tshirt'};
  const variation={id:2,sku:'TS-BLUE',status:'publish',purchasable:true,price:'29',manage_stock:true,stock_quantity:5,attributes:[{option:'Blue'}]};
  const mock=async(url,options)=>{
    assert.ok(options.headers.Authorization.startsWith('Basic '));
    if(url.includes('/settings/'))return {value:'INR'};
    if(url.endsWith('/products/1/variations/2'))return variation;
    if(url.includes('/products/1/variations?'))return [variation];
    if(url.endsWith('/products/1'))return parent;
    if(url.includes('/products?'))return [parent];
    if(url.endsWith('/orders')){const body=JSON.parse(options.body);assert.equal(body.set_paid,false);assert.deepEqual(body.line_items,[{product_id:1,variation_id:2,quantity:2}]);return{id:3,status:'pending',total:'58',currency:'INR',payment_url:'https://store.example/checkout/order-pay/3'};}
    throw Error('Unexpected API call');
  };
  const store=createWooStore({url:'https://store.example',consumerKey:'ck_test',consumerSecret:'cs_test'},mock);
  const products=await store.searchProducts('T-shirt');assert.equal(products[0].id,'1:2');assert.equal(products[0].currency,'INR');
  assert.equal((await store.getProduct('1:2')).stock,5);
  const order=await store.createOrder({items:[{productId:'1:2',quantity:2}],customer:{email:'buyer@example.test'}});
  assert.equal(order.checkoutUrl,'https://store.example/checkout/order-pay/3');
});
