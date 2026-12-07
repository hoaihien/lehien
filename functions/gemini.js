export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const apiKey = env.GEMINI_API_KEY;
    if (!apiKey) {
      return new Response(
        JSON.stringify({
          error: {
            code: 'SERVER_MISSING_API_KEY',
            message: 'Thiếu biến môi trường GEMINI_API_KEY trên Cloudflare Pages.'
          }
        }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const body = await request.json();
    const model = body.model || 'gemma-4-31b-it';

    const googlePayload = {
      contents: body.contents || [],
      generationConfig: body.generationConfig || {}
    };

    // Hỗ trợ systemInstruction nếu model hỗ trợ
    if (body.systemInstruction) {
      googlePayload.systemInstruction = body.systemInstruction;
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const googleRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
        // Không chuyển tiếp CF-IPCountry / CF-Connecting-IP để tránh bị gắn nhãn vùng không hỗ trợ
      },
      body: JSON.stringify(googlePayload)
    });

    const data = await googleRes.json();
    return new Response(JSON.stringify(data), {
      status: googleRes.status,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: {
          message: err?.message || 'Lỗi máy chủ Cloudflare Function.'
        }
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
