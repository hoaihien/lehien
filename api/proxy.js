export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: { message: 'Method not allowed' } });
  }

  try {
    const rawPath = req.query.path;
    const subPath = Array.isArray(rawPath) ? rawPath.join('/') : (rawPath || '');

    if (!subPath) {
      return res.status(400).json({ error: { message: 'Missing Gemini API path' } });
    }

    const targetUrl = new URL(`https://generativelanguage.googleapis.com/${subPath}`);

    for (const [k, v] of Object.entries(req.query || {})) {
      if (k === 'path' || v === undefined) continue;
      if (Array.isArray(v)) {
        v.forEach(item => targetUrl.searchParams.append(k, String(item)));
      } else {
        targetUrl.searchParams.set(k, String(v));
      }
    }

    const bodyData = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});

    const upstreamRes = await fetch(targetUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: bodyData
    });

    const contentType = upstreamRes.headers.get('content-type') || 'application/json; charset=utf-8';
    res.status(upstreamRes.status);
    res.setHeader('Content-Type', contentType);

    if (contentType.includes('text/event-stream') && upstreamRes.body) {
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      const reader = upstreamRes.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(decoder.decode(value, { stream: true }));
      }
      return res.end();
    }

    const text = await upstreamRes.text();
    return res.send(text);
  } catch (err) {
    return res.status(500).json({
      error: { message: err?.message || 'Vercel proxy error' }
    });
  }
}
