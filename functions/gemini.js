export async function onRequestPost(context) {
  const { request } = context;

  try {
    const body = await request.text();

    const netlifyRes = await fetch('https://hoccunghnmaths.netlify.app/.netlify/functions/gemini', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body
    });

    const data = await netlifyRes.text();
    return new Response(data, {
      status: netlifyRes.status,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: {
          message: err?.message || 'Lỗi chuyển tiếp sang Netlify Function.'
        }
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
