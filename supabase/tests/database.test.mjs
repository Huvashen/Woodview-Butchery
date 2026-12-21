import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const database = new PGlite();
const adminId = '10000000-0000-4000-8000-000000000001';
const customerId = '10000000-0000-4000-8000-000000000002';

before(async () => {
  // Supabase provides these roles, identity table and JWT helper in deployment.
  await database.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.role() returns text language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
    grant usage on schema auth to anon, authenticated;
    insert into auth.users (id) values ('${adminId}'), ('${customerId}');
  `);
  const migrations = new URL('../migrations/', import.meta.url);
  for (const filename of (await readdir(migrations)).filter((entry) => entry.endsWith('.sql')).sort()) {
    await database.exec(await readFile(new URL(filename, migrations), 'utf8'));
  }
  await database.exec(await readFile(new URL('../seed.sql', import.meta.url), 'utf8'));
  await database.query('insert into public.admin_users (user_id) values ($1)', [adminId]);
});

after(async () => database.close());

describe('catalogue and permissions', () => {
  it('seeds the representative catalogue and active specials', async () => {
    const result = await database.query('select category, count(*)::int as count from public.products group by category');
    assert.deepEqual(Object.fromEntries(result.rows.map((row) => [row.category, row.count])), {
      'fresh-meat': 5, 'cooked-meals': 5, 'braai-packs': 2,
    });
    const promotions = await database.query('select count(*)::int as count from public.promotions');
    assert.equal(promotions.rows[0].count, 2);
  });

  it('allows guests to read published catalogue data while protecting orders', async () => {
    await database.exec("update public.products set active = false where slug = 'beef-mince'; set role anon;");
    try {
      const products = await database.query('select slug from public.products');
      assert.equal(products.rows.length, 11);
      await assert.rejects(database.query('select * from public.orders'), /permission denied/i);
    } finally {
      await database.exec('reset role; update public.products set active = true;');
    }
  });

  it('requires an allowlisted authenticated administrator for catalogue changes', async () => {
    await database.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${customerId}', false);`);
    try {
      const result = await database.query("update public.products set available = false where slug = 'lamb-chops' returning id");
      assert.equal(result.rows.length, 0);
      await database.query('select set_config($1, $2, false)', ['request.jwt.claim.sub', adminId]);
      const updated = await database.query("update public.products set available = false where slug = 'lamb-chops' returning id");
      assert.equal(updated.rows.length, 1);
    } finally {
      await database.exec("reset role; select set_config('request.jwt.claim.sub', '', false); update public.products set available = true;");
    }
  });
});

describe('guest checkout and tracking', () => {
  it('validates the current price, submits a mixed order once and permits private cancellation', async () => {
    await database.exec("update public.promotions set enabled = false; update public.store_settings set cooking_method = 'order', cooking_fee_cents = 3000;");
    const products = (await database.query("select id, slug from public.products where slug in ('lamb-chops', 'boerewors', 'beef-burger')")).rows;
    const ids = Object.fromEntries(products.map((product) => [product.slug, product.id]));
    const items = [
      { product_id: ids['lamb-chops'], quantity: 1000, preparation: 'braaied', options: [{ option_id: 'marinade', choice_id: 'bbq' }], instructions: '' },
      { product_id: ids.boerewors, quantity: 500, preparation: 'raw', options: [], instructions: '' },
      { product_id: ids['beef-burger'], quantity: 2, preparation: 'meal', options: [], instructions: '' },
    ];
    const request = { submission_id: '20000000-0000-4000-8000-000000000001', customer_name: 'Test Customer', cellphone: '0821234567', collection_asap: true, items, expected_total_cents: 35000 };
    await database.exec('set role anon');
    try {
      const slots = await database.query('select * from public.get_collection_times($1::jsonb)', [JSON.stringify(items)]);
      assert.ok(slots.rows.length > 0);
      await assert.rejects(database.query('select public.place_order($1::jsonb)', [JSON.stringify({ ...request, expected_total_cents: 1 })]), /total has changed/);
      await assert.rejects(database.query("select public.place_order($1::jsonb, 'manual')", [JSON.stringify(request)]), /Administrator access required/);
      const first = (await database.query('select public.place_order($1::jsonb) as receipt', [JSON.stringify(request)])).rows[0].receipt;
      assert.equal(first.status, 'new');
      assert.equal(first.estimated_total_cents, 35000);
      assert.equal(first.order_items.length, 3);
      assert.equal(first.customer_name, undefined);
      assert.equal(first.cellphone, undefined);
      const retry = (await database.query('select public.place_order($1::jsonb) as receipt', [JSON.stringify(request)])).rows[0].receipt;
      assert.equal(retry.reference, first.reference);
      assert.equal(retry.tracking_token, first.tracking_token);
      const missing = (await database.query('select public.track_order($1::uuid) as receipt', ['20000000-0000-4000-8000-000000000099'])).rows[0].receipt;
      assert.equal(missing, null);
      const cancelled = (await database.query('select public.cancel_new_order($1::uuid) as receipt', [first.tracking_token])).rows[0].receipt;
      assert.equal(cancelled.status, 'cancelled');
    } finally {
      await database.exec("reset role; update public.promotions set enabled = true; update public.store_settings set cooking_method = 'free', cooking_fee_cents = 0;");
    }
  });

  it('commits tracked stock only once on automatic acceptance', async () => {
    const product = (await database.query("update public.products set track_stock = true, stock_quantity = 1000 where slug = 'lamb-chops' returning id")).rows[0];
    await database.exec('update public.store_settings set auto_accept = true; set role anon');
    const request = { submission_id: '20000000-0000-4000-8000-000000000002', customer_name: 'Test Customer', cellphone: '0821234567', collection_asap: true, items: [{ product_id: product.id, quantity: 500, preparation: 'raw', options: [], instructions: '' }], expected_total_cents: 7500 };
    try {
      const first = (await database.query('select public.place_order($1::jsonb) as receipt', [JSON.stringify(request)])).rows[0].receipt;
      assert.equal(first.status, 'confirmed');
      await database.query('select public.place_order($1::jsonb)', [JSON.stringify(request)]);
      const stock = (await database.query('select stock_quantity from public.products where id = $1', [product.id])).rows[0];
      assert.equal(stock.stock_quantity, 500);
      await assert.rejects(database.query('select public.cancel_new_order($1::uuid)', [first.tracking_token]), /contact the store/);
    } finally {
      await database.exec("reset role; update public.store_settings set auto_accept = false; update public.products set track_stock = false, stock_quantity = null where slug = 'lamb-chops';");
    }
  });
});

describe('admin order lifecycle', () => {
  it('requires admin access, reserves stock, edits atomically and restores stock on cancellation', async () => {
    const product = (await database.query("update public.products set track_stock = true, stock_quantity = 2000 where slug = 'lamb-chops' returning id")).rows[0];
    const item = { product_id: product.id, quantity: 500, preparation: 'raw', options: [], instructions: '' };
    await database.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${adminId}', false);`);
    try {
      const request = { submission_id: '30000000-0000-4000-8000-000000000001', customer_name: 'Test Customer', cellphone: '0821234567', collection_asap: true, expected_total_cents: 7500, items: [item] };
      const receipt = (await database.query("select public.place_order($1::jsonb,'manual') as receipt", [JSON.stringify(request)])).rows[0].receipt;
      const order = (await database.query('select * from public.orders where reference = $1',[receipt.reference])).rows[0];
      await database.query('select set_config($1,$2,false)', ['request.jwt.claim.sub', customerId]);
      await assert.rejects(database.query("select public.transition_order($1,'confirmed')", [order.id]), /Administrator access required/);
      await database.query('select set_config($1,$2,false)', ['request.jwt.claim.sub', adminId]);
      await database.query("select public.transition_order($1,'confirmed')",[order.id]);
      await database.query("select public.transition_order($1,'confirmed')",[order.id]);
      assert.equal((await database.query('select stock_quantity from public.products where id=$1',[product.id])).rows[0].stock_quantity,1500);
      const confirmed = (await database.query('select updated_at::text as updated_at from public.orders where id=$1',[order.id])).rows[0];
      await database.query("select public.edit_order($1,$2::jsonb,'updated',$3,15000)",[order.id,JSON.stringify([{...item,quantity:1000}]),confirmed.updated_at]);
      assert.equal((await database.query('select stock_quantity from public.products where id=$1',[product.id])).rows[0].stock_quantity,1000);
      await assert.rejects(database.query("select public.transition_order($1,'completed',15000)",[order.id]),/transition is not permitted/);
      await database.query("select public.transition_order($1,'cancelled')",[order.id]);
      assert.equal((await database.query('select stock_quantity from public.products where id=$1',[product.id])).rows[0].stock_quantity,2000);
    } finally { await database.exec("reset role; select set_config('request.jwt.claim.sub','',false); update public.products set track_stock=false,stock_quantity=null where slug='lamb-chops';"); }
  });

  it('records the actual payment and collection while preserving the original price snapshot', async () => {
    const product=(await database.query("select id from public.products where slug='boerewors'")).rows[0];
    await database.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${adminId}',false);`);
    try {
      const request={submission_id:'30000000-0000-4000-8000-000000000002',customer_name:'Test Customer',cellphone:'0821234567',collection_asap:true,items:[{product_id:product.id,quantity:500,preparation:'raw',options:[],instructions:''}],expected_total_cents:5000};
      const receipt=(await database.query("select public.place_order($1::jsonb,'manual') as receipt",[JSON.stringify(request)])).rows[0].receipt;
      const order=(await database.query('select id from public.orders where reference=$1',[receipt.reference])).rows[0];
      await database.query('update public.products set price_cents=11000 where id=$1',[product.id]);
      for(const status of ['confirmed','preparing','ready'])await database.query('select public.transition_order($1,$2::public.order_status)',[order.id,status]);
      await assert.rejects(database.query("select public.transition_order($1,'completed')",[order.id]),/actual amount paid/);
      await database.query("select public.transition_order($1,'completed',5300)",[order.id]);
      const completed=(await database.query('select status,actual_paid_cents,estimated_total_cents,paid_at,collected_at from public.orders where id=$1',[order.id])).rows[0];
      assert.equal(completed.status,'completed');assert.equal(completed.actual_paid_cents,5300);assert.equal(completed.estimated_total_cents,5000);assert.ok(completed.paid_at);assert.ok(completed.collected_at);
    }finally{await database.exec("reset role; select set_config('request.jwt.claim.sub','',false); update public.products set price_cents=10000 where slug='boerewors';");}
  });
});

describe('store configuration', () => {
  it('saves an atomic promotion and validates collection hours', async () => {
    const product=(await database.query("select id from public.products where slug='beef-burger'")).rows[0];
    const draft={name:'Test promotion',kind:'fixed',value:5000,starts_at:'2020-01-01T00:00:00Z',ends_at:'2099-01-01T00:00:00Z',enabled:true,promotion_products:[{product_id:product.id,quantity:1}]};
    await database.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${adminId}',false);`);
    try {
      const id=(await database.query('select public.save_promotion($1::jsonb) as id',[JSON.stringify(draft)])).rows[0].id;
      await database.query('select public.save_promotion($1::jsonb,$2,0)',[JSON.stringify({...draft,kind:'percentage',value:15}),id]);
      const result=(await database.query('select kind,value,version from public.promotions where id=$1',[id])).rows[0];
      assert.deepEqual(result,{kind:'percentage',value:15,version:1});
      await assert.rejects(database.query('select public.save_promotion($1::jsonb,$2,0)',[JSON.stringify(draft),id]),/promotion has changed/);
      await assert.rejects(database.query("update public.store_settings set collection_hours='[{\"day\":0,\"opens\":\"00:00\",\"closes\":\"23:00\",\"enabled\":true}]'"),/Collection hours must fall within trading hours/);
    } finally { await database.exec("reset role; select set_config('request.jwt.claim.sub','',false); delete from public.promotions where name='Test promotion';"); }
  });
});

describe('WhatsApp notification outbox', () => {
  it('queues only opted-in customer notifications and deduplicates retried submissions', async () => {
    const burger=(await database.query("select id from public.products where slug='beef-burger'")).rows[0];
    const request={submission_id:'40000000-0000-4000-8000-000000000001',customer_name:'Test Customer',cellphone:'0821234567',collection_asap:true,items:[{product_id:burger.id,quantity:1,preparation:'meal',options:[],instructions:''}],expected_total_cents:5200,whatsapp_opt_in:true};
    await database.exec('set role anon');
    try{
      await database.query('select public.place_order($1::jsonb)',[JSON.stringify(request)]);
      await database.query('select public.place_order($1::jsonb)',[JSON.stringify(request)]);
      await database.query('select public.place_order($1::jsonb)',[JSON.stringify({...request,submission_id:'40000000-0000-4000-8000-000000000002',whatsapp_opt_in:false})]);
      await assert.rejects(database.query('select * from public.notification_outbox'),/permission denied/);
      await assert.rejects(database.query('select public.claim_order_notifications(10)'),/permission denied/);
    }finally{await database.exec('reset role');}
    const count=(await database.query("select count(*)::integer as count from public.notification_outbox where audience='customer'")).rows[0].count;
    assert.equal(count,1);
    await database.exec("set role service_role; select set_config('request.jwt.claim.role','service_role',false);");
    try{
      const jobs=await database.query('select * from public.claim_order_notifications(10)');
      assert.equal(jobs.rows.length,1);assert.equal(jobs.rows[0].status,'sending');
      assert.equal((await database.query('select * from public.claim_order_notifications(10)')).rows.length,0);
      const native=(await database.query("select public.place_order($1::jsonb,'whatsapp') as receipt",[JSON.stringify({...request,submission_id:'40000000-0000-4000-8000-000000000003',whatsapp_opt_in:false})])).rows[0].receipt;
      assert.equal(native.status,'new');
      await database.query('select public.opt_out_whatsapp($1)',['27821234567']);
    }finally{await database.exec("reset role; select set_config('request.jwt.claim.role','',false);");}
    assert.equal((await database.query('select count(*)::int as count from public.orders where whatsapp_opt_in')).rows[0].count,0);
  });
});
