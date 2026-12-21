import { readFile, writeFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const database = new PGlite();
try {
  await database.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    create function auth.role() returns text language sql stable as $$ select null::text $$;`);
  const migrations = new URL('../migrations/', import.meta.url);
  for (const filename of (await readdir(migrations)).filter((entry) => entry.endsWith('.sql')).sort()) {
    await database.exec(await readFile(new URL(filename, migrations), 'utf8'));
  }
  await database.exec(await readFile(new URL('../seed.sql', import.meta.url), 'utf8'));
  const products = await database.query('select * from public.products order by name');
  const promotions = await database.query(`select p.*, coalesce((select jsonb_agg(jsonb_build_object('product_id', product_id, 'quantity', quantity)) from public.promotion_products where promotion_id = p.id), '[]') as promotion_products from public.promotions p order by name`);
  const settings = await database.query('select * from public.store_settings where id = 1');
  const preview = { products: products.rows, promotions: promotions.rows, settings: settings.rows[0] };
  await writeFile(new URL('../../frontend/public/demo-catalogue.json', import.meta.url), JSON.stringify(preview, null, 2) + '\n');
} finally {
  await database.close();
}
