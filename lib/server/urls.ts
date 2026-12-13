export function requestOrigin(request: Request) {
  const url = new URL(request.url);
  const protocol = request.headers.get('x-forwarded-proto') === 'https' ? 'https:' : url.protocol;
  return new URL(`${protocol}//${request.headers.get('host') ?? url.host}`).origin;
}

export function afterLogin(path: string | null | undefined) {
  return path && /^\/board\/\d{4}-\d{2}-\d{2}$/.test(path) ? path : '/';
}
