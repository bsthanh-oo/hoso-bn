// =====================================================================
//  ai.js – đọc "Kết luận" + ngày chụp/KQ bằng AI Gemini (Google).
//  CHỈ chạy khi bác sĩ bấm nút "Đọc bằng AI" cho từng ảnh.
//  Khoá Gemini của mỗi người lưu trên chính máy đó (localStorage),
//  không lưu lên máy chủ, không nằm trong mã nguồn.
//  Lưu ý: gói miễn phí của Google được giữ lại và cho người xem nội dung
//  gửi lên để cải thiện AI → ảnh có tên BN sẽ rời khỏi máy.
// =====================================================================

const KEY_LS = 'hoso-gemini-key';
const OK_LS = 'hoso-gemini-ok';                  // đã đồng ý gửi ảnh lên Google
const MODELS = ['gemini-flash-latest', 'gemini-2.5-flash'];   // tên "latest" tự theo bản Flash mới nhất
const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
const AI_MAX_SIDE = 2000;

export const getGeminiKey = () => { try { return localStorage.getItem(KEY_LS) || ''; } catch { return ''; } };
export function setGeminiKey(k) {
  try { k ? localStorage.setItem(KEY_LS, k.trim()) : localStorage.removeItem(KEY_LS); } catch { /* bỏ qua */ }
}
export const aiConsented = () => { try { return localStorage.getItem(OK_LS) === '1'; } catch { return false; } };
export function setAiConsent(v) { try { v ? localStorage.setItem(OK_LS, '1') : localStorage.removeItem(OK_LS); } catch { /* bỏ qua */ } }

const PROMPT = `Đây là ảnh chụp một phiếu kết quả y khoa tiếng Việt (chẩn đoán hình ảnh, giải phẫu bệnh, xét nghiệm hoặc biên bản hội chẩn).
Nhiệm vụ:
1. "conclusion": chép NGUYÊN VĂN phần "Kết luận" (hoặc "Kết luận hội chẩn", "Chẩn đoán giải phẫu bệnh", "Impression", "Conclusion") trên phiếu, đúng chính tả tiếng Việt có dấu.
   Không tóm tắt, không thêm, không suy đoán. Nhiều ý thì mỗi ý 1 dòng, giữ gạch đầu dòng/đánh số như trên phiếu.
   Không chép phần "Đề nghị", chữ ký, tên bác sĩ. Không có phần kết luận hoặc không đọc được → chuỗi rỗng.
2. "exam_date": ngày chụp / ngày làm / ngày trả kết quả của phiếu, dạng YYYY-MM-DD. KHÔNG lấy ngày sinh, ngày thẻ BHYT.
   Không chắc → chuỗi rỗng.`;

const SCHEMA = {
  type: 'OBJECT',
  properties: { conclusion: { type: 'STRING' }, exam_date: { type: 'STRING' } },
  required: ['conclusion', 'exam_date'],
};

async function toJpegBase64(src) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  const s = Math.min(1, AI_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.88).split(',')[1];
}

function validIso(s, minYear) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (y < minYear || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  if (dt.getTime() > Date.now() + 36 * 3600 * 1000) return null;
  return m[0];
}

async function call(model, key, b64) {
  const res = await fetch(`${API}${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ parts: [{ inline_data: { mime_type: 'image/jpeg', data: b64 } }, { text: PROMPT }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: SCHEMA },
    }),
  });
  let body = null;
  try { body = await res.json(); } catch { /* bỏ qua */ }
  return { status: res.status, body };
}

function errMsg(status, body) {
  const m = body?.error?.message || '';
  if (status === 400 && /api key|API_KEY/i.test(m)) return 'Khoá Gemini không đúng – kiểm tra lại trong Cài đặt.';
  if (status === 403) return 'Khoá Gemini bị từ chối (chưa bật Gemini API hoặc khoá bị khoá) – tạo khoá mới trong Cài đặt.';
  if (status === 429) return 'Đã hết lượt miễn phí của Gemini (theo phút hoặc theo ngày) – thử lại sau ít phút, hoặc dùng “Đọc từ ảnh”.';
  if (status >= 500) return 'Máy chủ Gemini đang bận – thử lại sau.';
  return `Gemini báo lỗi ${status}${m ? ': ' + m : ''}`;
}

/**
 * Đọc kết luận + ngày chụp bằng Gemini.
 * @returns {Promise<{conclusion: string|null, examDate: string|null, text: string}>}
 */
export async function readWithGemini(src, minYear = 2018) {
  const key = getGeminiKey();
  if (!key) throw new Error('Chưa có khoá Gemini – vào Cài đặt → “Đọc kết luận bằng AI” để thêm.');
  if (!navigator.onLine) throw new Error('Không có mạng.');
  const b64 = await toJpegBase64(src);
  let r = null;
  for (const model of MODELS) {
    r = await call(model, key, b64);
    if (r.status !== 404) break;                 // tên model không còn → thử tên dự phòng
  }
  if (r.status !== 200) throw new Error(errMsg(r.status, r.body));
  const cand = r.body?.candidates?.[0];
  const raw = (cand?.content?.parts || []).map((p) => p.text || '').join('');
  if (!raw) {
    if (r.body?.promptFeedback?.blockReason || cand?.finishReason === 'SAFETY') throw new Error('Gemini từ chối đọc ảnh này.');
    return { conclusion: null, examDate: null, text: '' };
  }
  let j = {};
  try { j = JSON.parse(raw); } catch { j = { conclusion: raw }; }
  const conclusion = String(j.conclusion || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim() || null;
  return { conclusion, examDate: validIso(j.exam_date, minYear), text: raw };
}
