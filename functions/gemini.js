export async function onRequestPost(context) {
  const { request, env } = context;

  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json'
  };

  try {
    const apiKey = env.GEMINI_API_KEY;
    if (!apiKey) {
      return new Response(
        JSON.stringify({
          error: {
            code: 'SERVER_MISSING_API_KEY',
            message: 'Chưa cấu hình biến GEMINI_API_KEY trên Cloudflare Pages.'
          }
        }),
        { status: 500, headers: corsHeaders }
      );
    }

    const body = await request.json();
    const model = body.model || 'gemma-4-31b-it';
    const payload = {
      contents: body.contents || [],
      systemInstruction: body.systemInstruction,
      generationConfig: body.generationConfig || {}
    };

    // Nếu có GEMINI_BASE_URL (Cloudflare AI Gateway) thì đi qua gateway để tránh lỗi
    // "User location is not supported"; nếu không có thì gọi thẳng Google như cũ.
    const base = (env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
    const url = `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const upstream = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(payload)
    });

    const data = await upstream.text();
    return new Response(data, {
      status: upstream.status,
      headers: corsHeaders
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: { message: err?.message || 'Lỗi máy chủ Cloudflare Function.' }
      }),
      { status: 500, headers: corsHeaders }
    );
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}
