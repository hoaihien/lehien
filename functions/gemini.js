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

    const base = (env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
    const url = `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const upstream = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        ...(env.CF_AIG_TOKEN ? { 'cf-aig-authorization': `Bearer ${env.CF_AIG_TOKEN}` } : {})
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

export async function onRequestGet({ env }) {
  return new Response(
    JSON.stringify({
      ok: true,
      message: 'Hàm /gemini đang chạy.',
      hasApiKey: Boolean(env.GEMINI_API_KEY),
      hasBaseUrl: Boolean(env.GEMINI_BASE_URL),
      hasAigToken: Boolean(env.CF_AIG_TOKEN)
    }),
    { headers: { 'Content-Type': 'application/json; charset=utf-8' } }
  );
}
