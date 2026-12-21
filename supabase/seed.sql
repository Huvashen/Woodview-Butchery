-- Representative POC prices and menu; replace with the approved store menu.
insert into public.products (slug, name, description, category, unit, price_cents, quantity_presets, min_quantity, max_quantity, quantity_increment, custom_quantity, cooking_allowed, cooking_fee_cents, cooking_minutes, options)
values
('lamb-chops', 'Lamb Chops', 'Tender lamb chops, cut fresh to order.', 'fresh-meat', 'kg', 15000, array[250,500,1000,2000], 250, 5000, 250, true, true, 2000, 25, '[{"id":"cut","label":"Cut","preparations":["raw","braaied"],"choices":[{"id":"standard","label":"Standard cut","price_cents":0},{"id":"thick","label":"Thick cut","price_cents":0}]},{"id":"marinade","label":"Marinade","preparations":["braaied"],"choices":[{"id":"bbq","label":"BBQ","price_cents":0},{"id":"peri","label":"Peri-peri","price_cents":0}]}]'),
('boerewors', 'Boerewors', 'Traditional seasoned boerewors.', 'fresh-meat', 'kg', 10000, array[250,500,1000,2000], 250, 5000, 250, true, true, 1500, 20, '[]'),
('chicken-pieces', 'Chicken Pieces', 'Fresh, versatile chicken portions.', 'fresh-meat', 'kg', 7200, array[500,1000,2000], 500, 5000, 250, true, true, 1500, 30, '[]'),
('beef-steak', 'Beef Steak', 'Juicy steak, perfect for the grill.', 'fresh-meat', 'kg', 14500, array[250,500,1000], 250, 5000, 250, true, true, 2000, 20, '[]'),
('beef-mince', 'Beef Mince', 'Freshly prepared quality beef mince.', 'fresh-meat', 'kg', 9500, array[250,500,1000], 250, 3000, 250, true, false, 0, 0, '[]'),
('beef-burger', 'Beef Burger', 'Grilled beef patty on a soft bun.', 'cooked-meals', 'item', 6000, array[1,2,3,4], 1, 20, 1, true, false, 0, 15, '[{"id":"extras","label":"Extra","preparations":["meal"],"choices":[{"id":"cheese","label":"Cheese","price_cents":800},{"id":"chips","label":"Chips","price_cents":2000}]}]'),
('chicken-burger', 'Chicken Burger', 'Grilled chicken burger with fresh salad.', 'cooked-meals', 'item', 5500, array[1,2,3,4], 1, 20, 1, true, false, 0, 15, '[]'),
('wors-roll', 'Wors Roll', 'Grilled boerewors on a fresh roll.', 'cooked-meals', 'item', 3500, array[1,2,3,4], 1, 20, 1, true, false, 0, 15, '[]'),
('chicken-chips', 'Chicken & Chips', 'Grilled chicken served with golden chips.', 'cooked-meals', 'item', 7500, array[1,2,3,4], 1, 20, 1, true, false, 0, 25, '[]'),
('steak-roll', 'Steak Roll', 'Grilled steak in a soft roll.', 'cooked-meals', 'item', 6800, array[1,2,3,4], 1, 20, 1, true, false, 0, 15, '[]'),
('family-braai-pack', 'Family Braai Pack', 'A selection of chops, chicken and wors for the family.', 'braai-packs', 'pack', 28000, array[1,2,3], 1, 10, 1, true, true, 3000, 40, '[]'),
('weekend-braai-pack', 'Weekend Braai Pack', 'A mixed meat pack for sharing.', 'braai-packs', 'pack', 18500, array[1,2,3], 1, 10, 1, true, true, 2500, 35, '[]');

insert into public.promotions (name, kind, value, starts_at, ends_at)
values ('Burger Special', 'fixed', 5200, now() - interval '1 day', now() + interval '14 days'),
       ('Braai Pack Special', 'percentage', 10, now() - interval '1 day', now() + interval '14 days');

insert into public.promotion_products (promotion_id, product_id, quantity)
select promotion.id, product.id, 1
from public.promotions promotion
cross join public.products product
where (promotion.name = 'Burger Special' and product.slug = 'beef-burger')
   or (promotion.name = 'Braai Pack Special' and product.slug = 'family-braai-pack');
