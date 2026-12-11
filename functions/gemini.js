export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const body = await request.json();

    // Gom danh sách API key (cách nhau bởi dấu phẩy, khoảng trắng hoặc xuống dòng)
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

    // Nếu chưa gắn key trên Cloudflare thì fallback về Netlify cũ
    if (!keys.length) {
      const netlifyRes = await fetch('https://hoccunghnmaths.netlify.app/.netlify/functions/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      return new Response(netlifyRes.body, {
        status: netlifyRes.status,
        headers: {
          'Content-Type': netlifyRes.headers.get('Content-Type') || 'application/json; charset=utf-8'
        }
      });
    }

    // Xáo trộn key để chia tải đều giữa các project
    for (let i = keys.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [keys[i], keys[j]] = [keys[j], keys[i]];
    }

    const primaryModel = body.model || 'gemini-3.5-flash-lite';
    const fallbackModels = ['gemma-4-31b-it', 'gemma-4-26b-a4b-it'];
    const modelChain = [primaryModel, ...fallbackModels.filter(m => m !== primaryModel)];

    const isStream = Boolean(body.stream);
    const method = isStream ? 'streamGenerateContent' : 'generateContent';

    const relayBase = (env.GEMINI_RELAY_URL || 'https://generativelanguage.googleapis.com').replace(/\/$/, '');

    function buildPayloadForModel(modelName) {
      const isGemma = modelName.toLowerCase().startsWith('gemma-');
      let contents = Array.isArray(body.contents) ? structuredClone(body.contents) : [];

      let systemText = '';
      if (typeof body.systemInstruction === 'string') {
        systemText = body.systemInstruction;
      } else if (body.systemInstruction?.parts?.length) {
        systemText = body.systemInstruction.parts.map(p => p.text || '').filter(Boolean).join('\n');
      }

      if (isGemma && systemText) {
        const prefix = `[Hướng dẫn hệ thống]\n${systemText}\n\n`;
        if (contents.length > 0 && Array.isArray(contents[0].parts)) {
          const firstTextPart = contents[0].parts.find(p => typeof p.text === 'string');
          if (firstTextPart) {
            firstTextPart.text = prefix + firstTextPart.text;
          } else {
            contents[0].parts.unshift({ text: prefix.trim() });
          }
        } else {
          contents = [{ role: 'user', parts: [{ text: prefix.trim() }] }, ...contents];
        }
      }

      return JSON.stringify({
        contents,
        ...(!isGemma && body.systemInstruction ? { systemInstruction: body.systemInstruction } : {}),
        ...(body.generationConfig ? { generationConfig: body.generationConfig } : {})
      });
    }

    let lastStatus = 503;
    let lastErrorBody = '';

    for (const modelName of modelChain) {
      const payload = buildPayloadForModel(modelName);
      let modelBlockedByQuota = false;

      for (const apiKey of keys) {
        const url = new URL(
          `${relayBase}/v1beta/models/${encodeURIComponent(modelName)}:${method}`
        );
        if (isStream) {
          url.searchParams.set('alt', 'sse');
        }
        url.searchParams.set('key', apiKey);

        const googleRes = await fetch(url.toString(), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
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

        // Nếu hết lượt (429) hoặc lỗi server tạm thời (5xx) thì thử key khác
        if ([429, 500, 502, 503, 504].includes(lastStatus)) {
          modelBlockedByQuota = true;
          continue;
        }

        // Lỗi cấu hình/request (400/403/404...) thì dừng vòng key của model này
        modelBlockedByQuota = false;
        break;
      }

      // Chỉ chuyển sang model kế tiếp (Gemma 4) nếu model hiện tại chạm quota / quá tải
      if (!modelBlockedByQuota && ![429, 500, 502, 503, 504].includes(lastStatus)) {
        break;
      }
    }

    return new Response(
      lastErrorBody || JSON.stringify({ error: { message: 'Tất cả API Key và model đều đang bận.' } }),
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
