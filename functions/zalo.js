export async function onRequestGet({ request, env }) {
  const a = new URL(request.url).searchParams.get('a') || '1';
  if (!/^\d{1,2}$/.test(a)) return new Response('Yêu cầu không hợp lệ.', { status: 400 });
  const num = String(env['ZALO_ADMIN_' + a] || '').replace(/\D/g, '');
  if (!num) return new Response('Admin này chưa cấu hình Zalo.', { status: 404 });
  return Response.redirect('https://zalo.me/' + num, 302);
}
