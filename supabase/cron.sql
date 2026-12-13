-- Run once on hosted Supabase after applying the schema migration.
create extension if not exists pg_cron;
select cron.schedule('daily-bingo-settle', '* * * * *', $job$select bingo.settle_due();$job$);
