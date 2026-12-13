import { createHash, randomBytes, randomInt } from 'node:crypto';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { database } from './db';
import { RequestError } from './errors';

const localCookie = 'bingo_local_session';
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export type Identity = { id: string; email: string };

export function isLocalAuth() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (Boolean(url) !== Boolean(key) || (!url && process.env.VERCEL === '1')) {
    throw new Error('Configure both Supabase Auth environment variables.');
  }
  return !url;
}

export async function supabaseAuth() {
  if (isLocalAuth()) throw new RequestError('Supabase 로그인 설정이 필요해요.', 503);
  const jar = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (values) => { for (const { name, value, options } of values) jar.set(name, value, options); },
    },
  });
}

export async function identity(request: Request): Promise<Identity | null> {
  if (isLocalAuth()) {
    const token = (await cookies()).get(localCookie)?.value;
    if (!token) return null;
    const db = await database();
    const { rows } = await db.query<Identity>(
      `select a.id, a.email from bingo.local_sessions s join bingo.accounts a on a.id = s.user_id
       where s.hash = $1 and s.expires_at > clock_timestamp()`, [digest(token)],
    );
    return rows[0] ?? null;
  }
  const client = await supabaseAuth();
  const authorization = request.headers.get('authorization');
  const token = authorization?.match(/^Bearer (\S+)$/i)?.[1];
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user?.email) return null;
  return { id: data.user.id, email: data.user.email };
}

export async function requestCode(email: string) {
  if (!isLocalAuth()) {
    const { error } = await (await supabaseAuth()).auth.signInWithOtp({ email });
    if (error) throw new RequestError('코드를 보내지 못했어요. 잠시 후 다시 시도해 주세요.', 429);
    return {};
  }
  const db = await database();
  const code = randomInt(100_000, 1_000_000).toString();
  const { rows } = await db.query(
    `insert into bingo.local_codes (email, hash, expires_at, sent_at) values ($1, $2, clock_timestamp() + interval '10 minutes', clock_timestamp())
     on conflict (email) do update set hash = excluded.hash, expires_at = excluded.expires_at, sent_at = excluded.sent_at, attempts = 0
     where bingo.local_codes.sent_at < clock_timestamp() - interval '5 seconds' returning email`,
    [email, digest(`${email}:${code}`)],
  );
  if (!rows.length) throw new RequestError('잠시 후 코드를 다시 요청해 주세요.', 429);
  return { code };
}

export async function verifyCode(email: string, code: string, secure: boolean) {
  if (!isLocalAuth()) {
    const { error } = await (await supabaseAuth()).auth.verifyOtp({ email, token: code, type: 'email' });
    if (error) throw new RequestError('코드가 올바르지 않거나 만료됐어요.');
    return;
  }
  const db = await database();
  const token = randomBytes(32).toString('base64url');
  const success = await db.transaction(async (tx) => {
    const { rows } = await tx.query<{ hash: string }>(
      `select hash from bingo.local_codes where email = $1 and expires_at > clock_timestamp() and attempts < 5 for update`, [email],
    );
    if (!rows[0]) return false;
    if (rows[0].hash !== digest(`${email}:${code}`)) {
      await tx.query('update bingo.local_codes set attempts = attempts + 1 where email = $1', [email]);
      return false;
    }
    const userId = `local:${digest(email)}`;
    await tx.query('delete from bingo.local_codes where email = $1', [email]);
    await tx.query('insert into bingo.accounts (id,email) values ($1,$2) on conflict (id) do nothing', [userId, email]);
    await tx.query(`insert into bingo.local_sessions (hash,user_id,expires_at) values ($1,$2,clock_timestamp() + interval '30 days')`, [digest(token), userId]);
    return true;
  });
  if (!success) throw new RequestError('코드가 올바르지 않거나 만료됐어요.');
  (await cookies()).set(localCookie, token, { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 30 * 86_400 });
}

export async function signOut() {
  if (!isLocalAuth()) {
    const { error } = await (await supabaseAuth()).auth.signOut({ scope: 'local' });
    if (error) throw new RequestError('로그아웃을 완료하지 못했어요. 다시 시도해 주세요.', 502);
    return;
  }
  const jar = await cookies();
  const token = jar.get(localCookie)?.value;
  if (token) await (await database()).query('delete from bingo.local_sessions where hash = $1', [digest(token)]);
  jar.delete(localCookie);
}
