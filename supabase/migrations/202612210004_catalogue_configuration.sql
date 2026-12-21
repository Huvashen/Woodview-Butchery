alter table public.products add column version integer not null default 0;

create function private.validate_product() returns trigger language plpgsql set search_path = '' as $$
declare option_group jsonb; choice jsonb; seen_groups text[] := '{}'; seen_choices text[];
begin
  if new.slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'Enter a valid product slug.'; end if;
  if exists (select 1 from unnest(new.quantity_presets) quantity where quantity is null or quantity < new.min_quantity or quantity > new.max_quantity) then raise exception 'Quantity presets must be within the configured range.'; end if;
  if cardinality(new.quantity_presets) <> (select count(distinct quantity) from unnest(new.quantity_presets) quantity) then raise exception 'Quantity presets must be unique.'; end if;
  if new.category = 'cooked-meals' and new.cooking_allowed then raise exception 'Cooked meals already include preparation.'; end if;
  for option_group in select value from jsonb_array_elements(new.options) loop
    if coalesce(length(trim(option_group->>'id')),0) = 0 or coalesce(length(trim(option_group->>'label')),0) = 0 or (option_group->>'id') = any(seen_groups) then raise exception 'Each option group needs a unique identifier and label.'; end if;
    seen_groups := array_append(seen_groups, option_group->>'id');
    if coalesce(jsonb_typeof(option_group->'preparations'),'') <> 'array' or coalesce(jsonb_typeof(option_group->'choices'),'') <> 'array' then raise exception 'Invalid option configuration.'; end if;
    if jsonb_array_length(option_group->'preparations') = 0 or exists (select 1 from jsonb_array_elements_text(option_group->'preparations') prep where prep not in ('raw','braaied','meal')) then raise exception 'Select applicable preparation types.'; end if;
    if jsonb_array_length(option_group->'choices') = 0 then raise exception 'Each option needs at least one choice.'; end if;
    seen_choices := '{}';
    for choice in select value from jsonb_array_elements(option_group->'choices') loop
      if coalesce(length(trim(choice->>'id')),0) = 0 or coalesce(length(trim(choice->>'label')),0) = 0 or (choice->>'id') = any(seen_choices) or coalesce((choice->>'price_cents')::integer,-1) < 0 then raise exception 'Each choice needs a unique identifier, label and non-negative price.'; end if;
      seen_choices := array_append(seen_choices,choice->>'id');
    end loop;
  end loop;
  if tg_op = 'UPDATE' then new.version := old.version + 1; end if;
  return new;
end;
$$;
create trigger validate_product_configuration before insert or update on public.products for each row execute function private.validate_product();
