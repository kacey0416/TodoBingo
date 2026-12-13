import { NextResponse } from 'next/server';
import { isLocalAuth, supabaseAuth } from '@/lib/server/auth';
import { afterLogin, requestOrigin } from '@/lib/server/urls';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const origin = requestOrigin(request);
  if (code && !isLocalAuth()) {
    const { error } = await (await supabaseAuth()).auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(afterLogin(url.searchParams.get('next')), origin));
  }
  return NextResponse.redirect(new URL('/?login=failed', origin));
}
