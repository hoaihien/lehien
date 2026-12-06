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

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const upstream = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
