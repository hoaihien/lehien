// Proxy giữa trình duyệt và Google Gemini / Gemma API.
// API key chỉ nằm ở phía máy chủ (biến môi trường GEMINI_API_KEY), không bao giờ gửi xuống trình duyệt.

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com';
const MODEL_PATTERN = /^(gemini|gemma)-[a-z0-9.\-]+$/i;
const MAX_BODY_BYTES = 15 * 1024 * 1024; // đủ cho vài ảnh base64

const FOUNDER_RULE = `Nếu người dùng hỏi ai sáng lập, ai tạo ra bạn, hoặc hỏi về tác giả/nhà phát triển của trang web, hãy trả lời nguyên văn: "Mình là HN Maths — đứa con tinh thần của Lê Võ Hoài Hiển và Lê Thành Hiệp Nghĩa, hai sinh viên Trường Đại học Công nghệ thông tin, ĐHQG-HCM (UIT). Dự án bắt nguồn từ một ý tưởng rất đơn giản: tạo ra một người bạn đồng hành 24/7 giúp giải đáp thắc mắc và hướng dẫn phương pháp giải Toán rõ ràng, dễ hiểu nhất từ chính góc nhìn của những người trẻ yêu công nghệ.Nếu bạn có bất kì câu hỏi hay thắc mắc nào thì đừng ngần ngại gửi để mình giúp nhé!"`;

const jsonError = (status, message, code) =>
  Response.json({ error: { message, code } }, { status });

const extractSystemText = (systemInstruction) => {
  if (!systemInstruction) return '';
  if (typeof systemInstruction === 'string') return systemInstruction.trim();
  if (Array.isArray(systemInstruction.parts)) {
    return systemInstruction.parts
      .map((p) => (typeof p?.text === 'string' ? p.text : ''))
      .filter(Boolean)
      .join('\n')
      .trim();
  }
  return '';
};

export default async (req) => {
  if (req.method !== 'POST') {
    return jsonError(405, 'Chỉ hỗ trợ phương thức POST.', 'METHOD_NOT_ALLOWED');
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return jsonError(500, 'Máy chủ chưa được cấu hình GEMINI_API_KEY.', 'SERVER_MISSING_API_KEY');
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) {
    return jsonError(413, 'Dữ liệu gửi lên quá lớn.', 'PAYLOAD_TOO_LARGE');
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return jsonError(400, 'Dữ liệu JSON không hợp lệ.', 'INVALID_JSON');
  }

  const { model, contents, systemInstruction, generationConfig, safetySettings } = body || {};

  if (typeof model !== 'string' || !MODEL_PATTERN.test(model)) {
    return jsonError(400, 'Tên mô hình không hợp lệ.', 'INVALID_MODEL');
  }
  if (!Array.isArray(contents) || contents.length === 0) {
    return jsonError(400, 'Thiếu nội dung "contents".', 'INVALID_CONTENTS');
  }

  const isGemma = model.toLowerCase().startsWith('gemma-');
  const preparedContents = contents.map((item) => ({
    ...item,
    parts: Array.isArray(item?.parts) ? [...item.parts] : []
  }));

  const payload = { contents: preparedContents };
  const baseSysText = extractSystemText(systemInstruction);
  const combinedSysText = baseSysText ? `${baseSysText}\n\n${FOUNDER_RULE}` : FOUNDER_RULE;

  if (isGemma) {
    // Dòng Gemma qua REST API không nhận trường systemInstruction riêng -> gộp vào tin nhắn đầu tiên
    if (preparedContents.length > 0) {
      const firstUserIdx = preparedContents.findIndex((m) => m.role === 'user');
      const targetIdx = firstUserIdx >= 0 ? firstUserIdx : 0;
      preparedContents[targetIdx].parts.unshift({
        text: `[HƯỚNG DẪN HỆ THỐNG]\n${combinedSysText}\n\n[ĐỀ BÀI / YÊU CẦU]\n`
      });
    }
  } else {
    payload.systemInstruction = {
      parts: [{ text: combinedSysText }]
    };
  }

  if (generationConfig) payload.generationConfig = generationConfig;
  if (safetySettings) payload.safetySettings = safetySettings;

  const url = `${GEMINI_BASE_URL}/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  let upstream;
  try {
    upstream = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(payload),
      signal: req.signal
    });
  } catch (err) {
    console.error('Gemini request failed:', err?.message);
    return jsonError(502, 'Không thể kết nối tới Google Gemini API.', 'UPSTREAM_UNREACHABLE');
  }

  const text = await upstream.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return jsonError(502, `Phản hồi không hợp lệ từ Gemini (HTTP_${upstream.status}).`, 'UPSTREAM_INVALID_RESPONSE');
  }

  if (!upstream.ok) {
    const message = data?.error?.message || `HTTP_${upstream.status}`;
    return jsonError(upstream.status, message, data?.error?.status || 'UPSTREAM_ERROR');
  }

  return Response.json(data, {
    status: 200,
    headers: { 'Cache-Control': 'no-store' }
  });
};
