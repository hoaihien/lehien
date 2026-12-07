exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: corsHeaders, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: corsHeaders,
      body: JSON.stringify({ error: { message: 'Method Not Allowed' } })
    };
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return {
        statusCode: 500,
        headers: corsHeaders,
        body: JSON.stringify({
          error: {
            code: 'SERVER_MISSING_API_KEY',
            message: 'Chưa cấu hình biến GEMINI_API_KEY trên Netlify.'
          }
        })
      };
    }

    const body = JSON.parse(event.body || '{}');
    const model = body.model || 'gemma-4-31b-it';
    const contents = JSON.parse(JSON.stringify(body.contents || []));
    const sysText = body.systemInstruction?.parts?.[0]?.text;

    const payload = {
      contents,
      generationConfig: body.generationConfig || {}
    };

    if (sysText) {
      if (model.toLowerCase().includes('gemma')) {
        if (payload.contents.length > 0 && Array.isArray(payload.contents[0].parts)) {
          payload.contents[0].parts.unshift({
            text: `[HƯỚNG DẪN HỆ THỐNG]\n${sysText}\n\n[CÂU HỎI CỦA NGƯỜI DÙNG]\n`
          });
        }
      } else {
        payload.systemInstruction = body.systemInstruction;
      }
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const upstream = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await upstream.text();
    return {
      statusCode: upstream.status,
      headers: corsHeaders,
      body: data
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({
        error: { message: err?.message || 'Lỗi máy chủ Netlify Function.' }
      })
    };
  }
};
