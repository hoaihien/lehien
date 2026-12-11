export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const body = await request.json();

    // Hỗ trợ nhiều key cách nhau bởi dấu phẩy, khoảng trắng hoặc xuống dòng
    const rawKeys = [
      env.GEMINI_API_KEYS,
      env.GEMINI_API_KEY,
      env.GEMINI_API_KEY_1,
      env.GEMINI_API_KEY_2,
      env.GEMINI_API_KEY_3
    ].filter(Boolean).join(',');

    const keys = [...new Set(
      rawKeys.split(/[\s,]+/).map(k => k.trim()).filter(Boolean)
    )];

    // Nếu trên Cloudflare chưa gắn key nào thì mới fallback về Netlify cũ
    if (!keys.length) {
      const netlifyRes = await fetch('https://hoccunghnmaths.netlify.app/.netlify/functions/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      return new Response(netlifyRes.body, {
        status: netlifyRes.status,
        headers: {
          'Content-Type': netlifyRes.headers.get('content-type') || 'application/json'
        }
      });
    }

    // Xáo trộn ngẫu nhiên danh sách key để chia tải đều (Load Balancing)
    for (let i = keys.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [keys[i], keys[j]] = [keys[j], keys[i]];
    }

    const model = body.model || 'gemini-3.5-flash-lite';
    const isStream = Boolean(body.stream);
    const method = isStream ? 'streamGenerateContent' : 'generateContent';

    const payload = JSON.stringify({
      contents: body.contents,
      ...(body.systemInstruction ? { systemInstruction: body.systemInstruction } : {}),
      ...(body.generationConfig ? { generationConfig: body.generationConfig } : {})
    });

    let lastStatus = 503;
    let lastErrorBody = '';

    // Xoay vòng lần lượt từng key nếu gặp lỗi quá tải (429, 500, 502, 503, 504)
    for (const apiKey of keys) {
      const url = new URL(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:${method}`
      );
      if (isStream) {
        url.searchParams.set('alt', 'sse');
      }
      url.searchParams.set('key', apiKey);

      const googleRes = await fetch(url.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload
      });

      if (googleRes.ok) {
        return new Response(googleRes.body, {
          status: 200,
          headers: {
            'Content-Type': isStream
              ? 'text/event-stream; charset=utf-8'
              : 'application/json; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform'
          }
        });
      }

      lastStatus = googleRes.status;
      lastErrorBody = await googleRes.text();

      // Chỉ xoay sang key tiếp theo khi gặp lỗi giới hạn/quá tải
      if (![429, 500, 502, 503, 504].includes(lastStatus)) {
        break;
      }
    }

    return new Response(
      lastErrorBody || JSON.stringify({ error: { message: 'Tất cả API Key đều đang bận.' } }),
      {
        status: lastStatus,
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: {
          message: err?.message || 'Lỗi xử lý tại Cloudflare Pages Function.'
        }
      }),
      { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
}
