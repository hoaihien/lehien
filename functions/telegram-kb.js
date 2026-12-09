export async function onRequestPost(context) {
  const { request, env } = context;
  const body = await request.json().catch(() => ({}));

  const BOT_TOKEN = env.TELEGRAM_BOT_TOKEN;
  const ADMIN_CHAT_ID = env.TELEGRAM_ADMIN_CHAT_ID;
  const SUPABASE_URL = env.SUPABASE_URL;
  const SUPABASE_SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY; // Dùng Service Role Key để cập nhật status

  if (!BOT_TOKEN || !ADMIN_CHAT_ID || !SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
    return new Response(JSON.stringify({ error: 'Thiếu biến môi trường Telegram/Supabase' }), { status: 500 });
  }

  // TRƯỜNG HỢP 1: Admin bấm nút [Duyệt] hoặc [Từ chối] trên Telegram (Webhook)
  if (body.callback_query) {
    const cb = body.callback_query;
    const [action, recordId] = (cb.data || '').split(':');

    if ((action === 'approve_kb' || action === 'reject_kb') && recordId) {
      const newStatus = action === 'approve_kb' ? 'approved' : 'rejected';

      // Cập nhật trạng thái trong Supabase
      await fetch(`${SUPABASE_URL}/rest/v1/ai_knowledge?id=eq.${recordId}`, {
        method: 'PATCH',
        headers: {
          'apikey': SUPABASE_SERVICE_KEY,
          'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ status: newStatus })
      });

      const statusLabel = newStatus === 'approved'
        ? '✅ ĐÃ DUYỆT — Đã thêm vào não bộ AI cho toàn bộ người dùng!'
        : '❌ ĐÃ TỪ CHỐI — Không áp dụng kiến thức này.';

      // Sửa tin nhắn Telegram để xóa nút bấm & báo kết quả
      await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: cb.message.chat.id,
          message_id: cb.message.message_id,
          text: `${cb.message.text}\n\n━━━━━━━━━━━━━━\n${statusLabel}`
        })
      });

      await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_query_id: cb.id, text: statusLabel })
      });
    }
    return new Response('OK', { status: 200 });
  }

  // TRƯỜNG HỢP 2: Người dùng từ web gửi kiến thức mới cần Admin duyệt
  if (body.action === 'submit_kb') {
    const content = String(body.content || '').trim().slice(0, 600);
    const author = String(body.author || 'Thành viên HN Maths').trim().slice(0, 50);

    if (content.length < 5) {
      return new Response(JSON.stringify({ error: 'Nội dung quá ngắn' }), { status: 400 });
    }

    // 1. Lưu bản ghi pending vào Supabase để lấy ID
    const insRes = await fetch(`${SUPABASE_URL}/rest/v1/ai_knowledge`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_SERVICE_KEY,
        'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=representation'
      },
      body: JSON.stringify([{ content, author, status: 'pending' }])
    });

    const inserted = await insRes.json();
    const record = Array.isArray(inserted) ? inserted[0] : null;
    if (!record?.id) {
      return new Response(JSON.stringify({ error: 'Không lưu được vào Supabase' }), { status: 500 });
    }

    // 2. Gửi tin nhắn kèm nút Inline Keyboard về Telegram của Admin
    const textMsg =
      `🧠 ĐỀ XUẤT DẠY KIẾN THỨC MỚI CHO AI\n` +
      `👤 Người gửi: ${author}\n` +
      `📝 Nội dung:\n"${content}"`;

    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: ADMIN_CHAT_ID,
        text: textMsg,
        reply_markup: {
          inline_keyboard: [[
            { text: '✅ Duyệt cho toàn bộ AI', callback_data: `approve_kb:${record.id}` },
            { text: '❌ Từ chối', callback_data: `reject_kb:${record.id}` }
          ]]
        }
      })
    });

    return new Response(JSON.stringify({ ok: true, id: record.id }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  return new Response('Bad Request', { status: 400 });
}
