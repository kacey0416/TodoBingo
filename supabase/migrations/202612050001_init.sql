create schema if not exists bingo;

create table if not exists bingo.accounts (
  id text primary key,
  email text not null,
  stage text not null default 'setup' check (stage in ('setup','candidates','ready')),
  theme text not null default 'light',
  clock jsonb,
  pending jsonb,
  day_window jsonb
);

create table if not exists bingo.candidates (
  user_id text not null references bingo.accounts(id) on delete cascade,
  id text not null,
  title text not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  unique (user_id, title)
);

create table if not exists bingo.days (
  user_id text not null references bingo.accounts(id) on delete cascade,
  date date not null,
  size integer not null check (size in (3,4,5)),
  draws integer not null check (draws in (1,2)),
  status text not null check (status in ('preview','active','closed','abandoned')),
  cells jsonb not null check (jsonb_typeof(cells) = 'array'),
  closes_at timestamptz not null,
  points integer,
  recap_seen_at timestamptz,
  primary key (user_id, date)
);

create index if not exists bingo_due on bingo.days (closes_at) where status in ('preview','active');

create table if not exists bingo.draw_requests (
  user_id text not null references bingo.accounts(id) on delete cascade,
  id text not null,
  date date not null,
  primary key (user_id, id)
);

create table if not exists bingo.local_codes (
  email text primary key,
  hash text not null,
  expires_at timestamptz not null,
  sent_at timestamptz not null,
  attempts integer not null default 0
);

create table if not exists bingo.local_sessions (
  hash text primary key,
  user_id text not null references bingo.accounts(id) on delete cascade,
  expires_at timestamptz not null
);

create or replace function bingo.line_count(board_size integer, board_cells jsonb)
returns integer language plpgsql immutable strict as $$
declare
  total integer := 0;
  row_index integer;
  col_index integer;
  row_complete boolean;
  col_complete boolean;
  left_complete boolean := true;
  right_complete boolean := true;
begin
  for row_index in 0..board_size - 1 loop
    row_complete := true;
    col_complete := true;
    for col_index in 0..board_size - 1 loop
      row_complete := row_complete and coalesce((board_cells -> (row_index * board_size + col_index) ->> 'checked')::boolean, false);
      col_complete := col_complete and coalesce((board_cells -> (col_index * board_size + row_index) ->> 'checked')::boolean, false);
    end loop;
    total := total + row_complete::integer + col_complete::integer;
    left_complete := left_complete and coalesce((board_cells -> (row_index * (board_size + 1)) ->> 'checked')::boolean, false);
    right_complete := right_complete and coalesce((board_cells -> ((row_index + 1) * (board_size - 1)) ->> 'checked')::boolean, false);
  end loop;
  return total + left_complete::integer + right_complete::integer;
end;
$$;

create or replace function bingo.settle_due(account_id text default null)
returns void language sql as $$
  update bingo.days
  set status = case when status = 'active' then 'closed' else 'abandoned' end,
      points = case when status = 'active' then bingo.line_count(size, cells) else null end
  where status in ('preview', 'active') and closes_at <= clock_timestamp()
    and (account_id is null or user_id = account_id);
$$;

revoke all on schema bingo from public;
revoke all on all tables in schema bingo from public;
revoke all on all functions in schema bingo from public;
