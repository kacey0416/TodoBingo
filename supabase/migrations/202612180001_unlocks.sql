-- Board style picks (catalog ids) and the premium flag. Safe to re-run.
alter table bingo.accounts add column if not exists style jsonb;
alter table bingo.accounts add column if not exists premium_until timestamptz;
