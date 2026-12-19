import { NextResponse } from 'next/server';
import { z } from 'zod';
import { validZone } from '@/lib/calendar';
import { backgroundIds, inkIds, layoutIds } from '@/lib/catalog';
import { stamps } from '@/lib/model';
import { identity, isLocalAuth, requestCode, signOut, supabaseAuth, verifyCode } from '@/lib/server/auth';
import { RequestError } from '@/lib/server/errors';
import { afterLogin, requestOrigin } from '@/lib/server/urls';
import {
  addCandidate, addCategory, candidateGroups, check, claimRecap, completeOnboarding, currentSnapshot, deleteCandidate, deleteCategory,
  draw, game, history, ownedBoard, renameCategory, resetToday, reviseCandidate, saveClock, saveStyle, saveTheme, setPremium, start,
} from '@/lib/server/game';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ segments?: string[] }> };
const date = z.iso.date();
const title = z.string().trim().min(1).max(40);
const categoryName = z.string().trim().min(1).max(20);
const style = z.strictObject({ layout: z.enum(layoutIds).optional(), background: z.enum(backgroundIds).optional(), ink: z.enum(inkIds).optional() })
  .refine((change) => Object.keys(change).length > 0);
const email = z.email().max(254).transform((value) => value.toLowerCase());
const clock = z.object({ zone: z.string().max(80).refine(validZone), cutoff: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), confirmed: z.boolean().default(false) });
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const success = () => json({ ok: true });
// Development helpers only exist for the local embedded database, never in a production build.
const devTools = () => isLocalAuth() && process.env.NODE_ENV !== 'production';

async function parse<T extends z.ZodType>(request: Request, schema: T): Promise<z.output<T>> {
  const data: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new RequestError('입력한 내용을 다시 확인해 주세요.');
  return parsed.data;
}

function errorResponse(error: unknown) {
  if (error instanceof RequestError) return json({ error: error.message }, error.status);
  console.error('Bingo API request failed', error);
  return json({ error: '잠시 문제가 생겼어요. 다시 시도해 주세요.' }, 500);
}

export async function GET(request: Request, { params }: Context) {
  try {
    const segments = (await params).segments ?? [];
    const user = await identity(request);
    if (segments.join('/') === 'session') {
      return json({ local: isLocalAuth(), dev: devTools(), user: user && { email: user.email }, kakaoKey: process.env.NEXT_PUBLIC_KAKAO_JS_KEY || null });
    }
    if (!user) throw new RequestError('로그인해 주세요.', 401);
    return await game(user, async (context) => {
      const [resource, suffix] = segments;
      if (segments.length === 1 && resource === 'today') return json(await currentSnapshot(context));
      if (segments.length === 1 && resource === 'candidates') return json(await candidateGroups(context));
      if (segments.length === 1 && resource === 'history') return json(await history(context));
      if (segments.length === 2 && resource === 'boards' && date.safeParse(suffix).success) return json(await ownedBoard(context, suffix));
      throw new RequestError('요청한 페이지를 찾을 수 없어요.', 404);
    });
  } catch (error) { return errorResponse(error); }
}

async function mutate(request: Request, { params }: Context) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const siteOrigin = requestOrigin(request);
  if (origin && origin !== siteOrigin && origin !== url.origin) throw new RequestError('이 요청을 처리할 수 없어요.', 403);
  const segments = (await params).segments ?? [];
  const [resource, action] = segments;
  if (resource === 'auth' && segments.length === 2 && request.method === 'POST') {
    switch (action) {
      case 'code': return json(await requestCode((await parse(request, z.object({ email }))).email));
      case 'verify': {
        const data = await parse(request, z.object({ email, code: z.string().regex(/^\d{6}$/) }));
        await verifyCode(data.email, data.code, siteOrigin.startsWith('https:'));
        return success();
      }
      case 'logout': await signOut(); return success();
      case 'google': {
        const { next } = await parse(request, z.object({ next: z.string().max(80).optional() }));
        const callback = new URL('/auth/callback', siteOrigin);
        if (afterLogin(next) !== '/') callback.searchParams.set('next', afterLogin(next));
        const { data, error } = await (await supabaseAuth()).auth.signInWithOAuth({ provider: 'google', options: { redirectTo: callback.href, skipBrowserRedirect: true } });
        if (error || !data.url) throw new RequestError('구글 로그인을 시작하지 못했어요.', 502);
        return json({ url: data.url });
      }
    }
  }
  const user = await identity(request);
  if (!user) throw new RequestError('로그인해 주세요.', 401);
  const path = `${request.method} ${segments.join('/')}`;
  // Parse outside the transaction so a slow request body cannot hold an account lock.
  switch (path) {
    case 'POST settings/clock': {
      const { confirmed, ...settings } = await parse(request, clock);
      return json(await game(user, (context) => saveClock(context, settings, confirmed)));
    }
    case 'PATCH settings/theme': {
      const { theme } = await parse(request, z.object({ theme: z.enum(['light','dark']) }));
      await game(user, (context) => saveTheme(context, theme));
      return success();
    }
    case 'PATCH settings/style': {
      const change = await parse(request, style);
      await game(user, (context) => saveStyle(context, change));
      return success();
    }
    case 'POST onboarding/complete': await game(user, completeOnboarding); return success();
    case 'POST candidates': {
      const input = await parse(request, z.object({ title, categoryId: z.uuid() }));
      await game(user, (context) => addCandidate(context, input.title, input.categoryId));
      return success();
    }
    case 'POST categories': {
      const input = await parse(request, z.object({ name: categoryName }));
      await game(user, (context) => addCategory(context, input.name));
      return success();
    }
    case 'POST today/draw': {
      const input = await parse(request, z.object({ date, size: z.union([z.literal(3),z.literal(4),z.literal(5)]), expectedDraws: z.union([z.literal(0),z.literal(1)]), requestId: z.uuid() }));
      await game(user, (context) => draw(context, input));
      return success();
    }
    case 'POST today/start': {
      const input = await parse(request, z.object({ date }));
      await game(user, (context) => start(context, input.date));
      return success();
    }
    case 'PATCH today/check': {
      const input = await parse(request, z.object({ date, cell: z.number().int().min(0).max(24), checked: z.boolean(), stamp: z.enum(stamps).optional() }));
      await game(user, (context) => check(context, input.date, input.cell, input.checked, input.stamp));
      return success();
    }
    case 'POST recap/claim': return json(await game(user, claimRecap));
    case 'POST dev/reset-today': {
      if (!devTools()) throw new RequestError('요청한 작업을 찾을 수 없어요.', 404);
      await game(user, resetToday);
      return success();
    }
    case 'POST dev/premium': {
      if (!devTools()) throw new RequestError('요청한 작업을 찾을 수 없어요.', 404);
      const { premium } = await parse(request, z.object({ premium: z.boolean() }));
      await game(user, (context) => setPremium(context, premium));
      return success();
    }
  }
  if (resource === 'candidates' && segments.length === 2 && z.uuid().safeParse(action).success) {
    if (request.method === 'PATCH') {
      const input = await parse(request, z.object({ title, categoryId: z.uuid().optional() }));
      await game(user, (context) => reviseCandidate(context, action, input.title, input.categoryId));
      return success();
    }
    if (request.method === 'DELETE') {
      await game(user, (context) => deleteCandidate(context, action));
      return success();
    }
  }
  if (resource === 'categories' && segments.length === 2 && z.uuid().safeParse(action).success) {
    if (request.method === 'PATCH') {
      const input = await parse(request, z.object({ name: categoryName }));
      await game(user, (context) => renameCategory(context, action, input.name));
      return success();
    }
    if (request.method === 'DELETE') {
      await game(user, (context) => deleteCategory(context, action));
      return success();
    }
  }
  throw new RequestError('요청한 작업을 찾을 수 없어요.', 404);
}

export async function POST(request: Request, context: Context) {
  try { return await mutate(request, context); }
  catch (error) { return errorResponse(error); }
}
export const PATCH = POST;
export const DELETE = POST;
