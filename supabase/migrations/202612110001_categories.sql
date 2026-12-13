-- Per-user candidate categories (건강, 생활, 공부, 취미 by default). Safe to re-run.
create table if not exists bingo.categories (
  user_id text not null references bingo.accounts(id) on delete cascade,
  id text not null,
  name text not null,
  position integer not null default 0,
  created_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  unique (user_id, name)
);

alter table bingo.candidates add column if not exists category_id text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'candidates_category_fk') then
    -- Deleting a category removes its candidates; boards keep their own copy of the titles.
    alter table bingo.candidates add constraint candidates_category_fk
      foreign key (user_id, category_id) references bingo.categories (user_id, id) on delete cascade;
  end if;
end $$;

revoke all on bingo.categories from public;
