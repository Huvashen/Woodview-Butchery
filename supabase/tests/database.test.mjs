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
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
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
      await database.exec('reset role; update public.products set available = true;');
    }
  });
});
