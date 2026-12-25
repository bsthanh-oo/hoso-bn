// =====================================================================
//  Hồ sơ BN – Hội chẩn U xương  ·  app.js  (bản 2 – phân loại thủ công, không AI)
//  Web app (PWA) cho iPhone: nhận ảnh hồ sơ chuyển viện, bác sĩ chọn BN và
//  tích loại ảnh (XQ / MRI / CLVT phổi / Xạ hình / GPB…), cộng tác nhiều bác sĩ,
//  trình chiếu và xuất PowerPoint.
// =====================================================================
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { CONFIG as RAW_CONFIG } from './config.js';
import { scanImage, MIN_EXAM_YEAR } from './ocr.js';
import { openTextPicker } from './textpick.js';
import { readWithGemini, getGeminiKey, setGeminiKey, aiConsented, setAiConsent } from './ai.js';
import { fillDocx, scanDocx, flatten, FIELDS as BB_FIELDS, DOCX_MIME } from './bbhc.js';
import { isVideoFile, isVideoPath, prepareVideo, probeVideo, fmtMB, fmtDur, videoExt, videoMime } from './video.js';

// Chấp nhận cả khi dán nhầm đuôi /rest/v1/ hoặc dấu / cuối
const CONFIG = {
  ...RAW_CONFIG,
  SUPABASE_URL: String(RAW_CONFIG.SUPABASE_URL || '').trim().replace(/\/(rest|auth|storage)\/v1\/?.*$/i, '').replace(/\/+$/, ''),
  SUPABASE_KEY: String(RAW_CONFIG.SUPABASE_KEY || '').trim(),
};

const APP_VERSION = '2.16.0';
const PPTX_CDN = 'https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js';
const JSPDF_CDN = 'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js';
const JSZIP_CDN = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';

// ---------- Loại ảnh (thứ tự = thứ tự mục trong hồ sơ & slide) ----------
const TYPES = [
  { k: 'lam_sang', label: 'Ảnh lâm sàng',      short: 'Lâm sàng', c: '#DB2777' },
  { k: 'xquang',   label: 'X-quang',           short: 'XQ',       c: '#2563EB' },
  { k: 'sieu_am',  label: 'Siêu âm',           short: 'Siêu âm',  c: '#92400E' },
  { k: 'mri',      label: 'MRI',               short: 'MRI',      c: '#7C3AED' },
  { k: 'clvt',     label: 'CLVT',              short: 'CLVT',     c: '#0F766E' },
  { k: 'ct_phoi',  label: 'CLVT phổi',         short: 'CLVT phổi', c: '#0891B2' },
  { k: 'xa_hinh',  label: 'Xạ hình xương',     short: 'Xạ hình',  c: '#D97706' },
  { k: 'gpb',      label: 'Giải phẫu bệnh',    short: 'GPB',      c: '#DC2626' },
  { k: 'hoi_chan', label: 'Biên bản hội chẩn', short: 'Hội chẩn', c: '#4D7C0F' },
  { k: 'khac',     label: 'Khác',              short: 'Khác',     c: '#64748B' },
  { k: 'chua_ro',  label: 'Chưa phân loại',    short: 'Chưa phân loại', c: '#94A3B8' },
];
const PICK = TYPES.filter((t) => t.k !== 'chua_ro');          // các nút để tích
const TYPE = Object.fromEntries(TYPES.map((t) => [t.k, t]));
/** loại của 1 ảnh (giá trị lạ/cũ → Khác) */
const kindOf = (d) => (TYPE[d.doc_type] ? d.doc_type : d.doc_type === 'ct_khac' ? 'clvt' : (d.doc_type ? 'khac' : 'chua_ro'));
const typeOf = (k) => TYPE[k] || TYPE.khac;

// ---------- Tiện ích ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
  const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
}));

/** Bỏ dấu, viết hoa, gộp khoảng trắng – để tìm kiếm & phát hiện trùng tên */
function norm(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}
function fmtDate(d) {
  if (!d) return '';
  const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const x = new Date(d);
  return isNaN(x) ? '' : x.toLocaleDateString('vi-VN');
}
function fmtTime(d) {
  const x = new Date(d);
  if (isNaN(x)) return '';
  return x.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
}
function initials(name) {
  return String(name || '').trim().split(/\s+/).filter(Boolean).map((p) => p[0]).join('.').toUpperCase();
}
function avatarText(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts.length > 1 ? parts[parts.length - 2][0] + parts[parts.length - 1][0] : parts[0].slice(0, 2)).toUpperCase();
}
const MMM = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 'YYYY-MM-DD' → 'dd/MMM/yyyy' (vd 12/Nov/2026) */
function fmtDMY(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${MMM[+m[2] - 1]}/${m[1]}` : '';
}
/** Đọc ngày gõ tay: 12/11/2026 · 12-11-26 · 12/Nov/2026 · 12 thg 11 2026 · 12112026 · 2026-11-12 → 'YYYY-MM-DD' ('' = trống, null = sai) */
function parseDMY(str) {
  const s = String(str || '').trim();
  if (!s) return '';
  const mk = (d, mo, y) => {
    if (y < 100) y += 2000;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return y >= 1900 && y <= 2100 && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d
      ? `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
  };
  let m;
  if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/))) return mk(+m[3], +m[2], +m[1]);
  if ((m = s.match(/^(\d{1,2})[\/\-. ]*(?:thg|th|t)\.?\s*(\d{1,2})[\/\-. ,]+(\d{2,4})$/i))) return mk(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[\/\-. ]+([A-Za-z]{3,9})[\/\-. ,]+(\d{2,4})$/))) {
    const mo = MMM.findIndex((x) => x.toLowerCase() === m[2].slice(0, 3).toLowerCase()) + 1;
    return mo ? mk(+m[1], mo, +m[3]) : null;
  }
  if ((m = s.match(/^(\d{1,2})[\/\-. ]+(\d{1,2})[\/\-. ]+(\d{2,4})$/))) return mk(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{2})(\d{2})(\d{4})$/))) return mk(+m[1], +m[2], +m[3]);
  return null;
}
/** Ô ngày: máy tính hiện chữ dd/MMM/yyyy (gõ được + nút lịch); iPhone dùng ô ngày gốc của máy */
function dateFieldHtml({ name = '', id = '', value = '' } = {}) {
  return `<div class="datefield">
    <input type="text" class="input df-text" data-change="df-text" placeholder="dd/MMM/yyyy" value="${esc(fmtDMY(value))}" autocomplete="off" spellcheck="false">
    <button type="button" class="df-btn" data-act="df-pick" aria-label="Chọn ngày" tabindex="-1">${I.cal}</button>
    <input type="date" class="input df-native" ${name ? `name="${name}"` : ''} ${id ? `id="${id}"` : ''} value="${esc(value || '')}" data-change="df-native">
  </div>`;
}
function refreshDateTexts(root) {
  $$('.datefield', root).forEach((w) => { const t = w.querySelector('.df-text'); const n = w.querySelector('.df-native'); if (t && n) t.value = fmtDMY(n.value); });
}
/** Chốt các ô ngày đang gõ dở trước khi lưu. false = có ô sai */
function syncDateTexts(root) {
  for (const w of $$('.datefield', root)) {
    const t = w.querySelector('.df-text'); const n = w.querySelector('.df-native');
    if (!t || !n || getComputedStyle(t).display === 'none') continue;
    const iso = parseDMY(t.value);
    if (iso === null) { t.focus(); toast('Ngày không hợp lệ – nhập dạng 12/11/2026 hoặc 12/Nov/2026'); return false; }
    if (n.value !== iso) { n.value = iso; n.dispatchEvent(new Event('change', { bubbles: true })); }
    t.value = fmtDMY(iso);
  }
  return true;
}
const isImage = (f) => f.type.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name);
const isVid = (f) => !isImage(f) && isVideoFile(f);
const isMedia = (f) => isImage(f) || isVideoFile(f);
const isVideoDoc = (d) => isVideoPath(d?.storage_path);

// ---------- Icon ----------
const I = {
  inbox: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 13l2.5-7.5A2 2 0 0 1 7.4 4h9.2a2 2 0 0 1 1.9 1.5L21 13"/><path d="M3 13v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5h-5l-1.5 2.5h-5L8 13z"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.8.7 3 2.5 3.5 5.2"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  photo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
  ppt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v3M8 20h8M8 13V9h2.5a1.5 1.5 0 0 1 0 3H8"/></svg>',
  scalpel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M12 12.5v5M9.5 15h5"/></svg>',
  cal: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M8 9h8M8 12h8M8 15h5"/></svg>',
  paste: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1"/><path d="M9 11h6M9 15h4"/></svg>',
  word: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M8.5 12.5l1.2 5 1.6-4 1.6 4 1.2-5"/></svg>',
  rotl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4v6h6"/><path d="M3.5 14a8.5 8.5 0 1 0 2.3-8.4L3 10"/></svg>',
  rotr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 4v6h-6"/><path d="M20.5 14a8.5 8.5 0 1 1-2.3-8.4L21 10"/></svg>',
  pick: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4h1.5A2.5 2.5 0 0 1 12 6.5v11A2.5 2.5 0 0 0 14.5 20H16M16 4h-1.5A2.5 2.5 0 0 0 12 6.5M8 20h1.5a2.5 2.5 0 0 0 2.5-2.5M10 12h4"/></svg>',
  crop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  playf: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
  video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="M15.5 10.5l6-3.5v10l-6-3.5z"/></svg>',
  pdf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 11v6M9.5 14.5L12 17l2.5-2.5"/></svg>',
  folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
};

// ---------- Trạng thái ----------
const S = {
  user: null, profile: null, teams: [], team: null,
  members: [], profiles: {}, patients: [], docs: [],
  channel: null, recovering: false, started: false,
  urls: new Map(),          // storage path -> { url, exp }
};
let sb = null;
let R = null;               // màn đánh dấu ảnh đang mở

// ---------- Tự đọc "Kết luận" trên ảnh (đọc chữ ngay trên máy) ----------
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* bỏ qua */ } },
};
const ocrTried = new Set(LS.get('hoso-ocr-tried-v2', []));
function markTried(id) { ocrTried.add(id); LS.set('hoso-ocr-tried-v2', [...ocrTried].slice(-3000)); }
function unmarkTried(id) { if (ocrTried.delete(id)) LS.set('hoso-ocr-tried-v2', [...ocrTried].slice(-3000)); }
/** Ảnh cần tự đọc: thiếu kết luận hoặc ngày chụp, không phải ảnh lâm sàng, chưa từng thử đọc trên máy này */
const needsAutoRead = (d) => (!d.summary || !d.exam_date) && kindOf(d) !== 'lam_sang' && !isVideoDoc(d) && !ocrTried.has(d.id);
/** Đọc 1 ảnh; điền "Kết luận" và "Ngày chụp/KQ" nếu ảnh còn trống. Trả về { conclusion, examDate } đã điền */
async function autoRead(doc, src) {
  const own = !src;
  try {
    if (own) src = await blobUrlFromPath(doc.storage_path);
    const { conclusion, examDate } = await scanImage(src);
    markTried(doc.id);
    const cur = docById(doc.id);
    const patch = {};
    if (cur && conclusion && !cur.summary) patch.summary = conclusion;
    if (cur && examDate && !cur.exam_date) patch.exam_date = examDate;
    if (Object.keys(patch).length && !(await updateDocs([doc.id], patch))) return {};
    return { conclusion: patch.summary || null, examDate: patch.exam_date || null };
  } finally {
    if (own && src) URL.revokeObjectURL(src);
  }
}

const configured = CONFIG.SUPABASE_URL && !/YOUR-PROJECT/.test(CONFIG.SUPABASE_URL) &&
  CONFIG.SUPABASE_KEY && !/YOUR-/.test(CONFIG.SUPABASE_KEY);

// ---------- Toast / Sheet ----------
let toastTimer = null;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}
function openSheet(title, html, { onClose, wide } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet-backdrop" data-act="close-sheet"></div>
    <div class="sheet" role="dialog" aria-modal="true" ${wide ? 'style="max-width:820px"' : ''}>
      <div class="sheet-grip"></div>
      <div class="sheet-head"><h3>${esc(title)}</h3>
        <button class="icon-btn" data-act="close-sheet" aria-label="Đóng">${I.close}</button></div>
      <div class="sheet-body">${html}</div>
    </div>`;
  wrap._onClose = onClose;
  $('#sheets').appendChild(wrap);
  document.body.style.overflow = 'hidden';
  hydrateImages(wrap);
  return wrap;
}
function closeSheet(wrap) {
  const w = wrap || $('#sheets').lastElementChild;
  if (!w || !w.isConnected) return;
  w.remove();
  w._onClose?.();
  if (!$('#sheets').children.length) document.body.style.overflow = '';
}
function closeAllSheets() { while ($('#sheets').lastElementChild) closeSheet(); }
function setSheetTitle(wrap, t) { const h = wrap.querySelector('.sheet-head h3'); if (h) h.textContent = t; }

// ---------- Xem ảnh lớn: vừa màn hình, phóng to / thu nhỏ, cuộn, kéo ----------
const LB_MODE_KEY = 'hoso-lb-mode';      // chế độ mở ảnh lần sau: 'fit' (toàn ảnh) | 'width' (vừa ngang)
/**
 * nav (tuỳ chọn) – xem nhiều ảnh, vuốt trái/phải hoặc phím ←/→ để chuyển ảnh:
 *   pos(): chữ "3 / 12" · step(dir, rot): sang ảnh kế (dir = ±1), rot = góc đã xoay ở ảnh đang xem;
 *   trả về { src, note? } hoặc null nếu hết ảnh. onClose(rot) nhận góc xoay của ảnh đang xem lúc đóng.
 */
function openLightbox(src, { note = '', onClose, nav = null } = {}) {
  const fine = matchMedia('(pointer: fine)').matches;
  const mod = IS_MAC ? '⌘' : 'Ctrl';
  const el = document.createElement('div');
  el.className = 'lightbox';
  el.innerHTML = `
    <div class="lb-top">
      <span class="lb-hint">${fine
        ? `Lăn chuột để cuộn · <b>${mod} + lăn chuột</b> để phóng to/thu nhỏ · bấm đúp để phóng to tại chỗ · giữ chuột kéo để di chuyển`
        : 'Chụm 2 ngón để phóng to · chạm đúp để phóng to tại chỗ · kéo để di chuyển'}${nav ? (fine ? ' · phím <b>← →</b> để chuyển ảnh' : ' · <b>vuốt ngang</b> để chuyển ảnh') : ''}<span class="lb-note">${esc(note)}</span></span>
      ${nav ? '<span class="lb-pos"></span>' : ''}
      <button type="button" class="icon-btn" data-lb="rotl" aria-label="Xoay trái" title="Xoay trái 90° (Shift+R)">${I.rotl}</button>
      <button type="button" class="icon-btn" data-lb="rotr" aria-label="Xoay phải" title="Xoay phải 90° (R)">${I.rotr}</button>
      <button type="button" class="icon-btn" data-lb="close" aria-label="Đóng" title="Đóng (Esc)">${I.close}</button>
    </div>
    <div class="lb-stage" tabindex="-1"><div class="lb-canvas"><div class="lb-box"><img class="lb-img" alt="" draggable="false"></div></div>
      <div class="lb-msg">Đang tải ảnh…</div></div>
    ${nav ? `<button type="button" class="lb-arrow prev" data-lb="prev" aria-label="Ảnh trước" title="Ảnh trước (←)">${I.prev}</button>
      <button type="button" class="lb-arrow next" data-lb="next" aria-label="Ảnh sau" title="Ảnh sau (→)">${I.next}</button>` : ''}
    <div class="lb-bar">
      <button type="button" data-lb="out" aria-label="Thu nhỏ" title="Thu nhỏ (−)">−</button>
      <button type="button" data-lb="one" class="lb-pct" title="Xem cỡ gốc 100% (1)">100%</button>
      <button type="button" data-lb="in" aria-label="Phóng to" title="Phóng to (+)">+</button>
      <span class="lb-sep"></span>
      <button type="button" data-lb="fit" title="Xem toàn bộ ảnh (0)">Toàn ảnh</button>
      <button type="button" data-lb="width" title="Vừa chiều ngang (tối đa 125%), lăn chuột xuống để đọc tiếp (W)">Vừa ngang</button>
    </div>`;
  const stage = el.querySelector('.lb-stage'), img = el.querySelector('.lb-img'), box = el.querySelector('.lb-box');
  const pct = el.querySelector('.lb-pct'), msg = el.querySelector('.lb-msg'), canvas = el.querySelector('.lb-canvas');
  const PAD = 12, MAX = 6;
  let nw = 0, nh = 0, scale = 1, rot = 0;
  const vw = () => (rot % 180 ? nh : nw), vh = () => (rot % 180 ? nw : nh);   // kích thước theo hướng đang xem
  let mode = LS.get(LB_MODE_KEY, 'fit') === 'width' ? 'width' : 'fit';   // 'fit' | 'width' | 'free'

  const fitScale = () => Math.min((stage.clientWidth - 2 * PAD) / vw(), (stage.clientHeight - 2 * PAD) / vh(), 2);
  const widthScale = () => Math.min((stage.clientWidth - 2 * PAD) / vw(), 1.25);   // màn hình rộng: không phóng quá 125% cho dễ đọc
  const baseScale = () => (LS.get(LB_MODE_KEY, 'fit') === 'width' ? widthScale() : fitScale());
  const minScale = () => Math.min(fitScale(), 1) * 0.5;

  function layout(s) {
    scale = s;
    img.style.width = Math.max(1, Math.round(nw * s)) + 'px';
    img.style.height = Math.max(1, Math.round(nh * s)) + 'px';
    box.style.width = Math.max(1, Math.round(vw() * s)) + 'px';
    box.style.height = Math.max(1, Math.round(vh() * s)) + 'px';
    img.style.transform = `translate(-50%, -50%) rotate(${rot}deg)`;
    pct.textContent = Math.round(s * 100) + '%';
    el.querySelector('[data-lb="fit"]').classList.toggle('on', mode === 'fit');
    el.querySelector('[data-lb="width"]').classList.toggle('on', mode === 'width');
  }
  function applyMode() {
    if (!nw) return;
    if (mode === 'width') {
      layout(widthScale());
      const s2 = widthScale();                       // thanh cuộn dọc vừa xuất hiện làm hẹp khung → tính lại
      if (Math.abs(s2 - scale) > 1e-4) layout(s2);
    } else if (mode === 'fit') layout(fitScale());
  }
  function setMode(m) {
    mode = m; LS.set(LB_MODE_KEY, m);
    applyMode();
    stage.scrollTop = 0;
    stage.scrollLeft = Math.max(0, (stage.scrollWidth - stage.clientWidth) / 2);
  }
  /** Đổi tỉ lệ, giữ nguyên điểm ảnh dưới (cx, cy) – mặc định là giữa khung */
  function zoomAt(s, cx, cy) {
    if (!nw) return;
    s = Math.min(MAX, Math.max(minScale(), s));
    if (Math.abs(s - scale) < 1e-4) return;
    const sr = stage.getBoundingClientRect();
    if (cx == null) { cx = sr.left + stage.clientWidth / 2; cy = sr.top + stage.clientHeight / 2; }
    const r = box.getBoundingClientRect();
    const fx = Math.min(1, Math.max(0, (cx - r.left) / r.width));
    const fy = Math.min(1, Math.max(0, (cy - r.top) / r.height));
    mode = 'free';
    layout(s);
    const r2 = box.getBoundingClientRect();
    stage.scrollLeft += r2.left + fx * r2.width - cx;
    stage.scrollTop += r2.top + fy * r2.height - cy;
  }
  const zoomBy = (k, cx, cy) => zoomAt(scale * k, cx, cy);
  function toggleZoom(cx, cy) {
    const b = baseScale();
    if (mode === 'free' && scale > b * 1.2) setMode(LS.get(LB_MODE_KEY, 'fit') === 'width' ? 'width' : 'fit');
    else zoomAt(Math.max(1, scale * 2.5), cx, cy);
  }

  function rotate(delta) {
    if (!nw) return;
    rot = (rot + delta + 360) % 360;
    if (mode === 'free') layout(Math.min(scale, MAX)); else applyMode();
    stage.scrollLeft = Math.max(0, (stage.scrollWidth - stage.clientWidth) / 2);
    stage.scrollTop = mode === 'width' ? 0 : Math.max(0, (stage.scrollHeight - stage.clientHeight) / 2);
  }

  // Nút
  el.querySelector('[data-lb="close"]').addEventListener('click', () => close());
  el.querySelector('[data-lb="rotl"]').addEventListener('click', () => rotate(-90));
  el.querySelector('[data-lb="rotr"]').addEventListener('click', () => rotate(90));
  el.querySelector('[data-lb="prev"]')?.addEventListener('click', () => go(-1));
  el.querySelector('[data-lb="next"]')?.addEventListener('click', () => go(1));

  // Chuyển sang ảnh trước / sau (khi có nav)
  const noteEl = el.querySelector('.lb-note'), posEl = el.querySelector('.lb-pos');
  const showPos = () => { if (posEl) posEl.textContent = nav.pos?.() || ''; };
  const hOverflow = () => stage.scrollWidth > stage.clientWidth + 2;
  let busy = false;
  async function go(dir) {
    if (!nav || busy || closed) return;
    busy = true;
    try {
      const res = await nav.step(dir, rot);
      if (closed) return;
      if (!res) return toast(dir > 0 ? 'Đây là ảnh cuối' : 'Đây là ảnh đầu', 1400);
      rot = 0; nw = 0; nh = 0;
      mode = LS.get(LB_MODE_KEY, 'fit') === 'width' ? 'width' : 'fit';
      if (res.note != null) noteEl.textContent = res.note;
      showPos();
      el.classList.remove('ready');
      msg.textContent = 'Đang tải ảnh…'; msg.style.display = '';
      canvas.style.transform = '';
      el.dataset.dir = dir > 0 ? 'next' : 'prev';
      img.src = res.src;
    } catch (e) {
      toast('Lỗi chuyển ảnh: ' + (e.message || e));
    } finally { busy = false; }
  }
  if (nav) showPos();
  el.querySelector('.lb-bar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-lb]');
    if (!b) return;
    ({ out: () => zoomBy(1 / 1.25), in: () => zoomBy(1.25), one: () => zoomAt(1),
       fit: () => setMode('fit'), width: () => setMode('width') })[b.dataset.lb]?.();
    stage.focus({ preventScroll: true });
  });

  // Lăn chuột: cuộn như thường; Ctrl/⌘ + lăn (hoặc chụm 2 ngón trên touchpad) = phóng to/thu nhỏ
  stage.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    zoomBy(Math.exp(-Math.max(-300, Math.min(300, dy)) * 0.0022), e.clientX, e.clientY);
  }, { passive: false });

  // Kéo để di chuyển, chụm 2 ngón để zoom, bấm/chạm đúp để phóng to tại chỗ
  const ptrs = new Map();
  let drag = null, pinch = null, swipe = null, moved = 0, downOnImg = false, lastTap = { t: 0, x: 0, y: 0 };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  stage.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target === stage && (e.offsetX >= stage.clientWidth || e.offsetY >= stage.clientHeight)) return; // bấm vào thanh cuộn
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { stage.setPointerCapture(e.pointerId); } catch { /* bỏ qua */ }
    if (ptrs.size === 1) {
      drag = { x: e.clientX, y: e.clientY, sl: stage.scrollLeft, st: stage.scrollTop };
      swipe = { x: e.clientX, y: e.clientY, sl: stage.scrollLeft, max: stage.scrollWidth - stage.clientWidth, free: !hOverflow() };
      moved = 0; downOnImg = e.target === img || e.target === box;
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch = { d: dist(a, b) || 1, s: scale }; drag = null; moved = 99; swipe = null; canvas.style.transform = '';
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      zoomAt(pinch.s * dist(a, b) / pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      moved = Math.max(moved, Math.hypot(dx, dy));
      stage.scrollLeft = drag.sl - dx; stage.scrollTop = drag.st - dy;
      if (moved > 4) stage.classList.add('dragging');
      if (nav && swipe?.free && Math.abs(dx) > Math.abs(dy)) canvas.style.transform = `translateX(${dx * 0.6}px)`;   // ảnh nhích theo tay khi vuốt
    }
  });
  const onUp = (e) => {
    if (!ptrs.delete(e.pointerId)) return;
    if (ptrs.size < 2) pinch = null;
    if (ptrs.size === 1) {
      const [a] = [...ptrs.values()];
      drag = { x: a.x, y: a.y, sl: stage.scrollLeft, st: stage.scrollTop };
    }
    if (ptrs.size) return;
    drag = null; stage.classList.remove('dragging');
    const sw = swipe; swipe = null;
    if (nav && sw && e.type === 'pointerup') {
      // Vuốt ngang đủ dài khi ảnh không bị phóng quá khung ngang (hoặc đã kéo tới mép) → chuyển ảnh
      const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
      const atEdge = sw.free || (dx < 0 ? sw.sl >= sw.max - 2 : sw.sl <= 2);
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4 && atEdge) {
        go(dx < 0 ? 1 : -1).finally(() => { canvas.style.transform = ''; });
        return;
      }
    }
    canvas.style.transform = '';
    if (e.type !== 'pointerup' || moved > 6) return;
    const now = Date.now();
    if (downOnImg) {
      if (now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
        lastTap.t = 0; toggleZoom(e.clientX, e.clientY);
      } else lastTap = { t: now, x: e.clientX, y: e.clientY };
    } else close();                                   // bấm vào nền tối ngoài ảnh = đóng
  };
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);

  // Safari trên Mac: chụm 2 ngón trên touchpad (trên iPhone đã xử lý bằng pointer ở trên)
  let g0 = 1;
  el.addEventListener('gesturestart', (e) => { e.preventDefault(); g0 = scale; });
  el.addEventListener('gesturechange', (e) => { e.preventDefault(); if (!ptrs.size) zoomAt(g0 * e.scale, e.clientX, e.clientY); });
  el.addEventListener('gestureend', (e) => e.preventDefault());

  // Phím: Esc đóng · + − phóng to/thu nhỏ · 0 toàn ảnh · W vừa ngang · 1 cỡ gốc · mũi tên / PageDown cuộn
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
    if (nav && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.altKey && !e.metaKey && !e.ctrlKey && !hOverflow()) {
      e.preventDefault(); e.stopPropagation(); return go(e.key === 'ArrowRight' ? 1 : -1);
    }
    const k = e.key.toLowerCase();
    const fn = { '+': () => zoomBy(1.25), '=': () => zoomBy(1.25), '-': () => zoomBy(1 / 1.25), '_': () => zoomBy(1 / 1.25),
      '0': () => setMode('fit'), '1': () => zoomAt(1), 'w': () => setMode('width'), 'r': () => rotate(e.shiftKey ? -90 : 90) }[k];
    if (fn && !e.altKey && !(k === 'r' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); e.stopPropagation(); fn(); }
  };
  const onResize = () => { if (mode !== 'free') applyMode(); };
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    el.remove();
    document.removeEventListener('keydown', onKey, true);
    removeEventListener('resize', onResize);
    onClose?.(rot);
  }
  document.addEventListener('keydown', onKey, true);
  addEventListener('resize', onResize);

  img.onload = () => {
    nw = img.naturalWidth; nh = img.naturalHeight;
    msg.style.display = 'none'; el.classList.add('ready');
    setMode(mode);
  };
  img.onerror = () => { msg.textContent = 'Không tải được ảnh'; };
  document.body.appendChild(el);
  stage.focus({ preventScroll: true });
  img.src = src;
}

// ---------- Cắt ảnh (crop) ----------
/**
 * Màn cắt ảnh: kéo góc / cạnh khung để chọn vùng giữ lại, kéo trong khung để di chuyển.
 * src phải là URL cùng nguồn (blob:) để vẽ được ra canvas. Trả về Blob JPEG đã cắt, hoặc null nếu huỷ.
 */
function openCropper(src, { max = 2000, q = 0.92 } = {}) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'lightbox cropper';
    el.innerHTML = `
      <div class="lb-top"><span class="lb-hint">Kéo <b>góc</b> hoặc <b>cạnh</b> khung để chọn vùng giữ lại · kéo bên trong khung để di chuyển</span>
        <button type="button" class="icon-btn" data-cr="cancel" aria-label="Huỷ" title="Huỷ (Esc)">${I.close}</button></div>
      <div class="cr-stage"><div class="cr-wrap"><img class="cr-img" alt="" draggable="false">
          <div class="cr-box"><i class="cr-grid"></i>${['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((h) => `<span class="cr-h cr-${h}" data-h="${h}"></span>`).join('')}</div></div>
        <div class="lb-msg">Đang tải ảnh…</div></div>
      <div class="lb-bar">
        <button type="button" data-cr="reset" title="Chọn lại toàn bộ ảnh">Toàn ảnh</button>
        <span class="cr-size"></span>
        <button type="button" data-cr="cancel">Huỷ</button>
        <button type="button" data-cr="ok" class="on" title="Cắt (Enter)">${I.crop} Cắt ảnh</button>
      </div>`;
    const stage = el.querySelector('.cr-stage'), wrap = el.querySelector('.cr-wrap'), img = el.querySelector('.cr-img');
    const boxEl = el.querySelector('.cr-box'), sizeEl = el.querySelector('.cr-size'), msg = el.querySelector('.lb-msg');
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const MIN = 28;                                   // cạnh khung nhỏ nhất (px trên màn hình)
    let nw = 0, nh = 0, dw = 0, dh = 0, act = null;
    let r = { x: 0, y: 0, w: 1, h: 1 };               // vùng cắt theo tỉ lệ 0..1 của ảnh
    function layout() {
      if (!nw) return;
      const PAD = 24;
      const s = Math.min((stage.clientWidth - 2 * PAD) / nw, (stage.clientHeight - 2 * PAD) / nh, 3);
      dw = nw * s; dh = nh * s;
      wrap.style.width = dw + 'px'; wrap.style.height = dh + 'px';
      draw();
    }
    function draw() {
      Object.assign(boxEl.style, { left: r.x * dw + 'px', top: r.y * dh + 'px', width: r.w * dw + 'px', height: r.h * dh + 'px' });
      sizeEl.textContent = `${Math.round(r.w * nw)} × ${Math.round(r.h * nh)}`;
    }
    wrap.addEventListener('pointerdown', (e) => {
      if (!nw || act || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const h = e.target.closest('[data-h]')?.dataset.h || (e.target.closest('.cr-box') ? 'move' : null);
      if (!h) return;
      e.preventDefault();
      act = { h, id: e.pointerId, x: e.clientX, y: e.clientY, o: { ...r } };
      try { wrap.setPointerCapture(e.pointerId); } catch { /* bỏ qua */ }
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!act || e.pointerId !== act.id) return;
      const dx = (e.clientX - act.x) / dw, dy = (e.clientY - act.y) / dh, o = act.o;
      if (act.h === 'move') {
        r = { ...o, x: clamp(o.x + dx, 0, 1 - o.w), y: clamp(o.y + dy, 0, 1 - o.h) };
      } else {
        const mw = Math.min(1, MIN / dw), mh = Math.min(1, MIN / dh);
        let x1 = o.x, y1 = o.y, x2 = o.x + o.w, y2 = o.y + o.h;
        if (act.h.includes('w')) x1 = clamp(x1 + dx, 0, x2 - mw);
        if (act.h.includes('e')) x2 = clamp(x2 + dx, x1 + mw, 1);
        if (act.h.includes('n')) y1 = clamp(y1 + dy, 0, y2 - mh);
        if (act.h.includes('s')) y2 = clamp(y2 + dy, y1 + mh, 1);
        r = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
      }
      draw();
    });
    const end = (e) => { if (act && e.pointerId === act.id) act = null; };
    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', end);
    // chặn chụm / cuộn trang phía sau trên Safari
    el.addEventListener('gesturestart', (e) => e.preventDefault());
    el.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

    function done(ok) {
      el.remove();
      document.removeEventListener('keydown', onKey, true);
      removeEventListener('resize', layout);
      if (!ok || !nw) return resolve(null);
      const sx = Math.round(r.x * nw), sy = Math.round(r.y * nh);
      const sw = Math.max(1, Math.min(nw - sx, Math.round(r.w * nw))), sh = Math.max(1, Math.min(nh - sy, Math.round(r.h * nh)));
      if (sw >= nw - 2 && sh >= nh - 2) { toast('Chưa chọn vùng cắt – ảnh giữ nguyên'); return resolve(null); }
      const k = Math.min(1, max / Math.max(sw, sh));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
      c.toBlob((b) => { if (!b) toast('Không cắt được ảnh'); resolve(b || null); }, 'image/jpeg', q);
    }
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cr]');
      if (!b) return;
      if (b.dataset.cr === 'reset') { r = { x: 0, y: 0, w: 1, h: 1 }; draw(); } else done(b.dataset.cr === 'ok');
    });
    const onKey = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(e.key === 'Enter'); }
    };
    document.addEventListener('keydown', onKey, true);
    addEventListener('resize', layout);
    img.onload = () => {
      nw = img.naturalWidth; nh = img.naturalHeight;
      msg.style.display = 'none'; el.classList.add('ready');
      layout();
    };
    img.onerror = () => { msg.textContent = 'Không tải được ảnh'; };
    document.body.appendChild(el);
    img.src = src;
  });
}

/** Vuốt ngang trên 1 phần tử (vẫn cuộn dọc được) → cb(+1 = ảnh sau, -1 = ảnh trước). Chặn cú bấm ngay sau khi vuốt */
function onSwipe(target, cb) {
  let s = null, last = 0;
  target.addEventListener('pointerdown', (e) => { s = e.isPrimary ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null; });
  target.addEventListener('pointerup', (e) => {
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    s = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) { last = Date.now(); cb(dx < 0 ? 1 : -1); }
  });
  target.addEventListener('pointercancel', () => { s = null; });
  target.addEventListener('click', (e) => { if (Date.now() - last < 500) { e.preventDefault(); e.stopPropagation(); } }, true);
}

// ---------- Ảnh: URL ký tạm từ kho riêng tư ----------
async function ensureUrls(paths) {
  const now = Date.now();
  const need = [...new Set(paths.filter(Boolean))].filter((p) => {
    const c = S.urls.get(p);
    return !c || c.exp - now < 5 * 60 * 1000;
  });
  for (let i = 0; i < need.length; i += 100) {
    const { data, error } = await sb.storage.from('docs').createSignedUrls(need.slice(i, i + 100), 3600);
    if (error) { console.warn(error); continue; }
    for (const r of data || []) if (r.signedUrl) S.urls.set(r.path, { url: r.signedUrl, exp: now + 3600 * 1000 });
  }
  return paths.map((p) => S.urls.get(p)?.url);
}
async function hydrateImages(root = document) {
  const imgs = $$('img[data-path]', root).filter((im) => !im.getAttribute('src'));
  if (!imgs.length) return;
  await ensureUrls(imgs.map((im) => im.dataset.path));
  for (const im of imgs) {
    const u = S.urls.get(im.dataset.path)?.url;
    if (u) im.src = u;
  }
}
const thumbOf = (d) => d.thumb_path || (isVideoDoc(d) ? '' : d.storage_path);
/** Ảnh thu nhỏ của 1 tệp (video: ảnh bìa + nút ▶) */
const thumbHtml = (d, cls = '') => (thumbOf(d) ? `<img${cls ? ` class="${cls}"` : ''} data-path="${esc(thumbOf(d))}" alt="" loading="lazy">`
  : `<span class="vid-ph ${cls}">${I.video}</span>`) + (isVideoDoc(d) ? `<span class="vbadge">${I.playf}</span>` : '');

// ---------- Dữ liệu ----------
async function fetchAll(make) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make().range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}
function replaceDoc(row) {
  if (!row) return;
  const i = S.docs.findIndex((d) => d.id === row.id);
  if (i >= 0) S.docs[i] = { ...S.docs[i], ...row }; else S.docs.unshift(row);
}
function replacePatient(row) {
  if (!row) return;
  const i = S.patients.findIndex((p) => p.id === row.id);
  if (i >= 0) S.patients[i] = { ...S.patients[i], ...row }; else S.patients.push(row);
  S.patients.sort((a, b) => a.full_name.localeCompare(b.full_name, 'vi'));
}
const patientById = (id) => S.patients.find((p) => p.id === id);
const docById = (id) => S.docs.find((d) => d.id === id);
const docsOf = (pid) => S.docs.filter((d) => d.patient_id === pid);
const inboxDocs = () => S.docs.filter((d) => !d.patient_id);
const who = (userId) => {
  const p = S.profiles[userId];
  return p ? (p.title ? p.title + ' ' : '') + (p.full_name || p.email || '') : 'Thành viên';
};
const ptLabel = (p) => p ? `${p.full_name}${p.birth_year ? ' (' + p.birth_year + ')' : ''}` : '';
const normCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const birthText = (p) => (p?.birth_date ? fmtDate(p.birth_date) : (p?.birth_year ? String(p.birth_year) : ''));
/** Tuổi hiện tại: tính đúng theo ngày sinh nếu có, không thì theo năm sinh */
function ageText(p, at = new Date()) {
  if (p?.birth_date) {
    const [y, m, d] = p.birth_date.split('-').map(Number);
    let months = (at.getFullYear() - y) * 12 + (at.getMonth() + 1 - m) - (at.getDate() < d ? 1 : 0);
    if (months < 0) return '';
    return months < 12 ? `${months} tháng tuổi` : `${Math.floor(months / 12)} tuổi`;
  }
  if (p?.birth_year) { const a = at.getFullYear() - p.birth_year; return a >= 0 ? `${a} tuổi` : ''; }
  return '';
}
/** Hồ sơ có sẵn khớp với thông tin quét được: trùng PID, hoặc trùng tên + năm sinh */
function findExisting(f) {
  const code = normCode(f.patient_code);
  const nk = norm(f.full_name);
  return S.patients.filter((p) =>
    (code.length >= 4 && normCode(p.patient_code) === code) ||
    (nk && norm(p.full_name) === nk && (!f.birth_year || !p.birth_year || p.birth_year === f.birth_year)));
}
/** Thứ tự ảnh trong slide: theo ngày chụp (cũ → mới; ảnh chưa có ngày để cuối), cùng ngày thì theo loại:
 *  Lâm sàng, XQ, Siêu âm, MRI, CLVT, CLVT phổi, Xạ hình, GPB, Hội chẩn, Khác */
function sortForSlides(docs) {
  const order = Object.fromEntries(TYPES.map((t, i) => [t.k, i]));
  return [...docs].sort((a, b) =>
    (a.exam_date ? 0 : 1) - (b.exam_date ? 0 : 1) ||
    String(a.exam_date || '').localeCompare(String(b.exam_date || '')) ||
    order[kindOf(a)] - order[kindOf(b)] ||
    String(a.created_at).localeCompare(String(b.created_at)));
}
async function updateDocs(ids, patch) {
  const { data, error } = await sb.from('documents').update(patch).in('id', ids).select();
  if (error) { toast(error.message); return false; }
  (data || []).forEach(replaceDoc);
  return true;
}

// =====================================================================
//  KHỞI ĐỘNG & ĐĂNG NHẬP
// =====================================================================
async function boot() {
  const qs = new URLSearchParams(location.search);
  if (qs.get('join')) sessionStorage.setItem('pendingJoin', qs.get('join').toUpperCase());
  if (/type=recovery/.test(location.hash)) S.recovering = true;
  if (!configured) return renderNotConfigured();
  sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  sb.auth.onAuthStateChange((event, session) => {
    // Không gọi Supabase trực tiếp trong callback (tránh treo) → đẩy sang lượt sau
    setTimeout(() => {
      if (event === 'PASSWORD_RECOVERY') { S.recovering = true; return renderAuth('recover'); }
      if (S.recovering) return;
      if (event === 'SIGNED_OUT') return onSignedOut();
      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session && !S.started) onSignedIn(session);
      if (event === 'INITIAL_SESSION' && !session) renderAuth();
    }, 0);
  });
}

function brand() {
  return `<div class="brand"><img src="icons/icon-180.png" alt="">
    <div><h1>Hồ sơ BN</h1><div class="small muted">Hội chẩn U xương · Sarcoma</div></div></div>`;
}
function renderNotConfigured() {
  $('#app').innerHTML = `<div class="auth">${brand()}
    <div class="msg err">Chưa cấu hình kết nối máy chủ.</div>
    <p class="small muted" style="line-height:1.6">Mở file <b>config.js</b>, điền <b>SUPABASE_URL</b> và
    <b>SUPABASE_KEY</b> (Publishable key) của dự án Supabase, rồi tải lại trang. Xem hướng dẫn trong README.</p></div>`;
}
function renderAuth(mode = 'login', note = '') {
  S.started = false;
  const signup = mode === 'signup', recover = mode === 'recover', forgot = mode === 'forgot';
  $('#app').innerHTML = `<div class="auth">
    ${brand()}
    ${!recover && !forgot ? `<div class="seg">
      <button data-act="auth-mode" data-mode="login" class="${!signup ? 'on' : ''}">Đăng nhập</button>
      <button data-act="auth-mode" data-mode="signup" class="${signup ? 'on' : ''}">Đăng ký</button></div>` : ''}
    ${note ? `<div class="msg info">${esc(note)}</div>` : ''}
    <div class="msg err hidden" id="auth-err"></div>
    <form data-form="${recover ? 'recover' : forgot ? 'forgot' : signup ? 'signup' : 'login'}" autocomplete="on">
      ${recover ? `<p class="small muted" style="margin-bottom:12px">Đặt mật khẩu mới cho tài khoản.</p>` : ''}
      ${signup ? `<label class="field"><span>Họ và tên</span><input class="input" name="full_name" required autocomplete="name" placeholder="Trần Đức Thanh"></label>
        <label class="field"><span>Chức danh</span><input class="input" name="title" placeholder="TS. BS."></label>` : ''}
      ${!recover ? `<label class="field"><span>Email</span><input class="input" name="email" type="email" required autocomplete="email" inputmode="email"></label>` : ''}
      ${!forgot ? `<label class="field"><span>${recover ? 'Mật khẩu mới' : 'Mật khẩu'}</span><input class="input" name="password" type="password" required minlength="6" autocomplete="${signup || recover ? 'new-password' : 'current-password'}"></label>` : ''}
      <button class="btn primary block" type="submit">${recover ? 'Lưu mật khẩu' : forgot ? 'Gửi email đặt lại' : signup ? 'Tạo tài khoản' : 'Đăng nhập'}</button>
    </form>
    ${mode === 'login' ? `<p style="text-align:center;margin-top:16px"><button class="btn ghost" data-act="auth-mode" data-mode="forgot">Quên mật khẩu?</button></p>` : ''}
    ${forgot ? `<p style="text-align:center;margin-top:16px"><button class="btn ghost" data-act="auth-mode" data-mode="login">Quay lại đăng nhập</button></p>` : ''}
    <p class="xs muted" style="text-align:center;margin-top:28px">Phiên bản ${APP_VERSION}</p>
  </div>`;
}
function authError(msg) {
  const e = $('#auth-err');
  if (e) { e.textContent = msg; e.classList.remove('hidden'); }
}
const AUTH_ERR = {
  'Invalid login credentials': 'Email hoặc mật khẩu không đúng.',
  'Email not confirmed': 'Email chưa được xác nhận. Kiểm tra hộp thư.',
  'User already registered': 'Email này đã có tài khoản.',
};
const viErr = (m) => AUTH_ERR[m] || m;

async function onSignedIn(session) {
  S.started = true;
  S.user = session.user;
  $('#app').innerHTML = '<div class="boot"><div class="spinner"></div></div>';
  try {
    await loadProfileAndTeams();
    if (S.recovering) return;
    const pj = sessionStorage.getItem('pendingJoin');
    if (pj) {
      sessionStorage.removeItem('pendingJoin');
      if (!S.teams.some((t) => t.join_code === pj) && confirm(`Tham gia nhóm có mã ${pj}?`)) {
        const { error } = await sb.rpc('join_team', { p_code: pj });
        if (error) toast(error.message); else await loadProfileAndTeams();
      }
    }
    if (!S.team) return renderOnboarding();
    await enterTeam(S.team);
  } catch (e) {
    console.error(e);
    $('#app').innerHTML = `<div class="auth">${brand()}<div class="msg err">Không tải được dữ liệu: ${esc(e.message || e)}</div>
      <button class="btn block" data-act="reload">Thử lại</button>
      <p style="margin-top:12px"><button class="btn ghost block" data-act="sign-out">Đăng xuất</button></p></div>`;
  }
}
function onSignedOut() {
  if (S.channel) sb.removeChannel(S.channel);
  Object.assign(S, { user: null, profile: null, teams: [], team: null, members: [], profiles: {}, patients: [], docs: [], channel: null, started: false });
  S.urls.clear();
  closeAllSheets();
  history.replaceState(null, '', location.pathname);
  renderAuth();
}
async function loadProfileAndTeams() {
  let { data: prof } = await sb.from('profiles').select('*').eq('id', S.user.id).maybeSingle();
  if (!prof) {
    const meta = S.user.user_metadata || {};
    const ins = await sb.from('profiles').insert({ id: S.user.id, email: S.user.email, full_name: meta.full_name || '', title: meta.title || '' }).select().maybeSingle();
    prof = ins.data || { id: S.user.id, full_name: meta.full_name || '', title: meta.title || '', email: S.user.email };
  }
  S.profile = prof;
  const { data: mem, error } = await sb.from('team_members').select('role, joined_at, team:teams(*)').eq('user_id', S.user.id);
  if (error) throw error;
  S.teams = (mem || []).filter((m) => m.team).map((m) => ({ ...m.team, role: m.role, joined_at: m.joined_at }));
  S.teams.sort((a, b) => String(a.joined_at).localeCompare(String(b.joined_at)));
  S.team = S.teams.find((t) => t.id === S.profile.default_team_id) || S.teams[0] || null;
}
function renderOnboarding() {
  const pj = sessionStorage.getItem('pendingJoin') || '';
  $('#app').innerHTML = `<div class="auth">
    ${brand()}
    <p style="margin-bottom:18px;line-height:1.5">Xin chào <b>${esc(S.profile.full_name || S.user.email)}</b>. Mỗi nhóm
      (khoa / trung tâm) dùng chung danh sách bệnh nhân. Hãy tạo nhóm mới hoặc nhập mã nhóm đồng nghiệp gửi.</p>
    <div class="card pad" style="margin-bottom:14px">
      <h3 style="font-size:16px;margin-bottom:10px">Tham gia nhóm có sẵn</h3>
      <form data-form="join">
        <label class="field"><span>Mã nhóm (8 ký tự)</span>
          <input class="input" name="code" required value="${esc(pj)}" autocapitalize="characters" style="letter-spacing:.1em;font-weight:700"></label>
        <button class="btn primary block">Tham gia</button>
      </form>
    </div>
    <div class="card pad">
      <h3 style="font-size:16px;margin-bottom:10px">Tạo nhóm mới</h3>
      <form data-form="create-team">
        <label class="field"><span>Tên nhóm</span><input class="input" name="name" required placeholder="VD: Trung tâm Sarcoma"></label>
        <button class="btn block">Tạo nhóm</button>
      </form>
    </div>
    <p style="text-align:center;margin-top:20px"><button class="btn ghost" data-act="sign-out">Đăng xuất</button></p>
  </div>`;
}
async function enterTeam(team) {
  S.team = team;
  if (S.profile.default_team_id !== team.id) {
    S.profile.default_team_id = team.id;
    sb.from('profiles').update({ default_team_id: team.id }).eq('id', S.user.id).then(() => {});
  }
  await loadTeamData();
  subscribeRealtime();
  if (!location.hash) location.hash = '#/patients';
  route();
}
async function loadTeamData() {
  const tid = S.team.id;
  const [patients, docs, mem] = await Promise.all([
    fetchAll(() => sb.from('patients').select('*').eq('team_id', tid).order('full_name')),
    fetchAll(() => sb.from('documents').select('*').eq('team_id', tid).order('created_at', { ascending: false })),
    sb.from('team_members').select('user_id, role, joined_at').eq('team_id', tid),
  ]);
  S.patients = patients.sort((a, b) => a.full_name.localeCompare(b.full_name, 'vi'));
  S.docs = docs;
  S.members = mem.data || [];
  const ids = [...new Set([...S.members.map((m) => m.user_id), ...docs.map((d) => d.uploaded_by), ...patients.map((p) => p.created_by)].filter(Boolean))];
  if (ids.length) {
    const { data } = await sb.from('profiles').select('id, full_name, title, email').in('id', ids);
    S.profiles = Object.fromEntries((data || []).map((p) => [p.id, p]));
  }
}
let rtTimer = null;
function subscribeRealtime() {
  if (S.channel) sb.removeChannel(S.channel);
  const tid = S.team.id;
  S.channel = sb.channel('team-' + tid)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'documents', filter: `team_id=eq.${tid}` }, (pl) => {
      if (pl.eventType === 'DELETE') S.docs = S.docs.filter((d) => d.id !== pl.old?.id);
      else replaceDoc(pl.new);
      scheduleRefresh();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'patients', filter: `team_id=eq.${tid}` }, (pl) => {
      if (pl.eventType === 'DELETE') S.patients = S.patients.filter((p) => p.id !== pl.old?.id);
      else replacePatient(pl.new);
      scheduleRefresh();
    })
    .subscribe();
}
function scheduleRefresh() {
  clearTimeout(rtTimer);
  rtTimer = setTimeout(renderView, 350);
}

// =====================================================================
//  ĐIỀU HƯỚNG & KHUNG
// =====================================================================
window.addEventListener('hashchange', () => { if (S.team) route(); });
function parseRoute() {
  const h = location.hash.replace(/^#\/?/, '') || 'patients';
  const [name, id] = h.split('/');
  return { name, id };
}
function route() {
  if (!$('#view')) {
    $('#app').innerHTML = `<div id="topbar"></div><main class="view" id="view"></main><nav class="tabbar" id="tabbar"></nav>`;
  }
  window.scrollTo(0, 0);
  renderView();
}
function renderTabbar() {
  const r = parseRoute().name;
  const n = inboxDocs().length;
  const today = todayISO();
  const ns = S.patients.filter((p) => p.surgery_date === today).length; // số ca mổ hôm nay
  $('#tabbar').innerHTML = `
    <a href="#/patients" class="${r === 'patients' || r === 'p' ? 'active' : ''}">${I.users}<span>Bệnh nhân</span></a>
    <a href="#/surgery" class="${r === 'surgery' ? 'active' : ''}">${I.scalpel}<span>Lịch mổ</span>${ns ? `<span class="badge">${ns > 99 ? '99+' : ns}</span>` : ''}</a>
    <a href="javascript:void 0" data-act="open-upload" aria-label="Thêm ảnh"><span class="add-btn">${I.plus}</span></a>
    <a href="#/inbox" class="${r === 'inbox' ? 'active' : ''}">${I.inbox}<span>Hộp thư</span>${n ? `<span class="badge">${n > 99 ? '99+' : n}</span>` : ''}</a>
    <a href="#/settings" class="${r === 'settings' ? 'active' : ''}">${I.gear}<span>Cài đặt</span></a>`;
}
function setTop(title, sub = '', back = '') {
  $('#topbar').innerHTML = `<header class="topbar">
    ${back ? `<button class="back" data-act="go" data-href="${esc(back)}">${I.back}</button>` : ''}
    <h1>${esc(title)}${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</h1></header>`;
}
function renderView() {
  if (!$('#view') || !S.team) return;
  const ae = document.activeElement;
  const keep = ae && ae.id && $('#view').contains(ae) ? { id: ae.id, s: ae.selectionStart, e: ae.selectionEnd } : null;
  const { name, id } = parseRoute();
  renderTabbar();
  if (name === 'inbox') renderInbox();
  else if (name === 'p') renderPatient(id);
  else if (name === 'settings') renderSettings();
  else if (name === 'surgery') renderSurgery();
  else renderPatients();
  if (keep) {
    const el = document.getElementById(keep.id);
    if (el) { el.focus(); try { el.setSelectionRange(keep.s, keep.e); } catch { /* */ } }
  }
  hydrateImages($('#view'));
}

/** Hàng nút tích loại ảnh */
function typeChips(act, target, selected) {
  return `<div class="tchips">${PICK.map((t) => `<button type="button" class="tchip ${t.k === selected ? 'on' : ''}" style="--c:${t.c}"
    data-act="${act}" data-target="${esc(target)}" data-type="${t.k}">${esc(t.short)}</button>`).join('')}</div>`;
}

// =====================================================================
//  DANH SÁCH BỆNH NHÂN
// =====================================================================
let ptQuery = '';
function renderPatients() {
  setTop('Bệnh nhân', `${S.patients.length} hồ sơ · ${S.team.name}`);
  $('#view').innerHTML = `
    <div class="row" style="margin-top:6px">
      <label class="search grow">${I.search}<input id="pt-search" data-input="pt-search" placeholder="Tìm tên, năm sinh, mã BN, chẩn đoán" value="${esc(ptQuery)}" autocomplete="off"></label>
      <button class="btn primary" data-act="new-patient" aria-label="Thêm bệnh nhân">${I.plus}</button>
    </div>
    <div id="pt-list" style="margin-top:12px"></div>`;
  renderPatientList();
}
function renderPatientList() {
  const box = $('#pt-list');
  if (!box) return;
  const q = norm(ptQuery);
  const list = S.patients.filter((p) => !q || norm([p.full_name, p.birth_year, birthText(p), p.patient_code, p.diagnosis].join(' ')).includes(q));
  if (!list.length) {
    box.innerHTML = `<div class="empty">${I.users}<h3>${S.patients.length ? 'Không tìm thấy' : 'Chưa có bệnh nhân'}</h3>
      <p>${S.patients.length ? 'Thử từ khoá khác.' : 'Bấm <b>+</b> để thêm ảnh hồ sơ và tạo bệnh nhân.'}</p></div>`;
    return;
  }
  box.innerHTML = `<div class="card">${list.map((p) => {
    const docs = docsOf(p.id);
    const counts = {};
    for (const d of docs) counts[kindOf(d)] = (counts[kindOf(d)] || 0) + 1;
    const meta = [birthText(p), p.gender, p.patient_code && 'PID ' + p.patient_code].filter(Boolean).join(' · ');
    return `<a class="pt-row" href="#/p/${p.id}">
      <div class="avatar">${esc(avatarText(p.full_name))}</div>
      <div class="grow">
        <div class="pt-name ellipsis">${esc(p.full_name)}</div>
        <div class="pt-meta ellipsis">${esc([meta, p.diagnosis].filter(Boolean).join(' — ') || 'Chưa có thông tin')}</div>
        <div class="pt-chips">${PICK.filter((t) => counts[t.k]).map((t) => `<span class="chip" style="--c:${t.c}">${esc(t.short)} ${counts[t.k]}</span>`).join('')}
          ${counts.chua_ro ? `<span class="chip tag-warn">${counts.chua_ro} chưa phân loại</span>` : ''}</div>
      </div>${I.chev}</a>`;
  }).join('')}</div>`;
}

// =====================================================================
//  HỒ SƠ 1 BỆNH NHÂN
// =====================================================================
function renderPatient(id) {
  const p = patientById(id);
  if (!p) {
    setTop('Không tìm thấy', '', '#/patients');
    $('#view').innerHTML = `<div class="empty"><h3>Hồ sơ không tồn tại hoặc đã bị xoá.</h3></div>`;
    return;
  }
  setTop(p.full_name, [ageText(p) || p.birth_year, p.gender].filter(Boolean).join(' · '), '#/patients');
  const docs = sortForSlides(docsOf(p.id));
  const canShow = docs.length || p.history || p.diagnosis || p.treatment_plan;
  const age = ageText(p);
  const kv = [[p.birth_date ? 'Ngày sinh' : 'Năm sinh', birthText(p) && (birthText(p) + (age ? ` (${age})` : ''))], ['Giới', p.gender],
    ['Mã BN / PID', p.patient_code], ['Chẩn đoán', p.diagnosis], ['Ngày giờ PT', surgeryText(p)], ['Ghi chú', p.notes]].filter(([, v]) => v);
  let html = `<div class="card pt-head">
    <div class="row"><div class="avatar">${esc(avatarText(p.full_name))}</div>
      <div class="grow"><h2>${esc(p.full_name)}</h2>
        <div class="small muted">Tạo bởi ${esc(who(p.created_by))} · ${esc(fmtDate(p.created_at))}</div></div>
      <button class="btn sm" data-act="edit-patient" data-id="${p.id}">Sửa</button></div>
    ${kv.length ? `<dl class="kv">${kv.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
    ${p.history ? `<div class="pt-block"><h4>Bệnh sử</h4><p>${esc(p.history)}</p></div>` : ''}
    ${p.treatment_plan ? `<div class="pt-block"><h4>Hướng điều trị</h4><p>${esc(p.treatment_plan)}</p></div>` : ''}
    <div class="btn-row" style="margin-top:14px">
      <button class="btn" data-act="open-upload" data-pid="${p.id}">${I.plus} Thêm ảnh / video</button>
      <button class="btn" data-act="slideshow" data-id="${p.id}" ${canShow ? '' : 'disabled'}>${I.play} Trình chiếu</button>
      <button class="btn primary" data-act="export" data-id="${p.id}" ${canShow ? '' : 'disabled'}>${I.ppt} PowerPoint</button>
      <button class="btn" data-act="bbhc" data-id="${p.id}">${I.word} Biên bản HC</button>
      <button class="btn" data-act="pdf" data-id="${p.id}">${I.pdf} Gửi PDF</button>
    </div>
  </div>`;
  const pend = docs.filter(needsAutoRead);
  if (pend.length) html += `<div class="banner info" id="concl-banner"><span class="grow">${pend.length} ảnh chưa có kết luận / ngày chụp</span>
    <button class="btn sm" data-act="read-concl-all" data-id="${p.id}">${I.scan} Tự đọc từ ảnh</button></div>`;
  if (!docs.length) html += `<div class="empty">${I.folder}<h3>Chưa có ảnh</h3><p>Bấm “Thêm ảnh”, hoặc xếp ảnh từ Hộp thư.</p></div>`;
  for (const t of TYPES) {
    const list = docs.filter((d) => kindOf(d) === t.k);
    if (!list.length) continue;
    html += `<div class="sec-head"><span class="chip lg ${t.k === 'chua_ro' ? 'tag-warn' : ''}" style="--c:${t.c}">${esc(t.short)}</span>
      <h3 class="grow">${t.k === 'chua_ro' ? 'Chạm ảnh để đánh dấu loại' : esc(t.label)}</h3><span class="count">${list.length}</span></div>
      <div class="gallery">${list.map((d) => `<button class="tile" data-act="view-doc" data-id="${d.id}">
          ${thumbHtml(d)}
          <span class="cap">${esc([fmtDate(d.exam_date), d.body_part].filter(Boolean).join(' · ') || fmtDate(d.created_at))}</span>
        </button>`).join('')}</div>`;
  }
  $('#view').innerHTML = html;
}

// =====================================================================
//  LỊCH MỔ – các ca có ngày phẫu thuật từ hôm nay trở đi
// =====================================================================
const hhmm = (t) => (t ? String(t).slice(0, 5) : '');
function surgeryText(p) {
  if (!p.surgery_date) return '';
  return [hhmm(p.surgery_time), fmtDate(p.surgery_date)].filter(Boolean).join(' · ');
}
/** Ca mổ từ hôm nay trở đi, gần nhất lên trước (cùng ngày: theo giờ, chưa có giờ xếp cuối ngày) */
function upcomingSurgeries() {
  const today = todayISO();
  return S.patients.filter((p) => p.surgery_date && p.surgery_date >= today)
    .sort((a, b) => a.surgery_date.localeCompare(b.surgery_date)
      || (hhmm(a.surgery_time) || '99').localeCompare(hhmm(b.surgery_time) || '99')
      || a.full_name.localeCompare(b.full_name, 'vi'));
}
const WEEKDAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
function dayLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.round((dt - t) / 86400000);
  const rel = diff === 0 ? 'Hôm nay' : diff === 1 ? 'Ngày mai' : '';
  return [rel, WEEKDAYS[dt.getDay()], fmtDate(iso)].filter(Boolean).join(' · ');
}
function renderSurgery() {
  const list = upcomingSurgeries();
  setTop('Lịch mổ', `${list.length} ca sắp mổ · ${S.team.name}`);
  if (!list.length) {
    $('#view').innerHTML = `<div class="empty">${I.scalpel}<h3>Chưa có ca nào sắp mổ</h3>
      <p>Mở hồ sơ bệnh nhân → <b>Sửa</b> → điền <b>Ngày / Giờ phẫu thuật</b>.</p></div>`;
    return;
  }
  let html = '';
  let day = '';
  for (const p of list) {
    if (p.surgery_date !== day) {
      if (day) html += '</div>';
      day = p.surgery_date;
      const n = list.filter((x) => x.surgery_date === day).length;
      html += `<div class="sec-head"><h3 class="grow">${esc(dayLabel(day))}</h3><span class="count">${n} ca</span></div><div class="card">`;
    }
    html += `<a class="sx-row" href="#/p/${p.id}">
      <div class="sx-time">${esc(hhmm(p.surgery_time) || '--:--')}</div>
      <div class="grow" style="min-width:0">
        <div class="pt-name">${esc(p.full_name)}${birthText(p) ? ` <span class="muted small">· ${esc(birthText(p))}</span>` : ''}</div>
        <div class="sx-line"><b>Chẩn đoán:</b> ${p.diagnosis ? esc(p.diagnosis) : '<span class="muted">chưa có</span>'}</div>
        <div class="sx-line"><b>Hướng điều trị:</b> ${p.treatment_plan ? esc(p.treatment_plan) : '<span class="muted">chưa có</span>'}</div>
      </div>${I.chev}</a>`;
  }
  html += '</div>';
  $('#view').innerHTML = html;
}

// =====================================================================
//  HỘP THƯ – ảnh chưa xếp vào hồ sơ (tải lên chưa chọn BN, bỏ gán, hoặc xoá hồ sơ)
// =====================================================================
function renderInbox() {
  setTop('Hộp thư', S.team.name);
  const docs = inboxDocs();
  if (!docs.length) {
    $('#view').innerHTML = `<div class="empty">${I.inbox}
      <h3>Hộp thư trống</h3>
      <p>Ảnh/video chưa xếp vào hồ sơ bệnh nhân sẽ nằm ở đây<br>(ví dụ khi tải lên mà chưa chọn BN, hoặc bỏ gán khỏi hồ sơ).</p>
      <p style="margin-top:16px"><button class="btn primary" data-act="open-upload">${I.plus} Thêm ảnh</button></p></div>`;
    return;
  }
  const groups = new Map();
  for (const d of docs) {
    const k = d.batch_id || d.id;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(d);
  }
  let html = `<p class="small muted" style="margin:6px 4px 0;line-height:1.5">Tích loại cho từng ảnh, rồi xếp vào hồ sơ bệnh nhân.
    Các ảnh gửi cùng lúc được gom thành 1 lô – có thể xếp cả lô một lần.</p>`;
  for (const [k, list] of groups) {
    const first = list[list.length - 1];
    html += `<div class="batch">
      <div class="batch-head"><span class="grow"><b>${countLabel(list.map((d) => isVideoDoc(d)))}</b> · ${esc(fmtTime(first.created_at))} · ${esc(who(first.uploaded_by))}</span>
        ${list.length > 1 ? `<button class="btn sm primary" data-act="assign-batch" data-batch="${esc(k)}">Xếp cả lô…</button>` : ''}</div>
      <div class="card">${list.map((d) => `<div class="doc-card">
        <button class="thumb-btn" data-act="view-doc" data-id="${d.id}">${thumbHtml(d, 'thumb')}</button>
        <div class="doc-info">
          ${typeChips('tick-doc', d.id, kindOf(d))}
          <div class="doc-actions"><button class="btn sm" data-act="assign-one" data-id="${d.id}">Xếp vào BN…</button></div>
        </div></div>`).join('')}</div></div>`;
  }
  $('#view').innerHTML = html;
}

// =====================================================================
//  CÀI ĐẶT
// =====================================================================
function renderSettings() {
  setTop('Cài đặt', S.team.name);
  const isOwner = S.team.role === 'owner';
  const joinUrl = `${location.origin}${location.pathname}?join=${S.team.join_code}`;
  const members = [...S.members].sort((a, b) => (a.role === 'owner' ? -1 : 1) - (b.role === 'owner' ? -1 : 1));
  $('#view').innerHTML = `
    <div class="section-title">Tài khoản</div>
    <div class="card pad">
      <form data-form="profile">
        <div class="grid2">
          <label class="field"><span>Chức danh</span><input class="input" name="title" value="${esc(S.profile.title)}" placeholder="TS. BS."></label>
          <label class="field"><span>Họ tên</span><input class="input" name="full_name" value="${esc(S.profile.full_name)}" required></label>
        </div>
        <div class="row"><span class="small muted grow ellipsis">${esc(S.user.email)}</span><button class="btn sm">Lưu</button></div>
      </form>
    </div>

    <div class="section-title">Nhóm hiện tại</div>
    <div class="card pad stack">
      ${isOwner ? `<form data-form="team-name" class="row"><input class="input grow" name="name" value="${esc(S.team.name)}" required><button class="btn sm">Đổi tên</button></form>`
        : `<div class="bold" style="font-size:17px">${esc(S.team.name)}</div>`}
      <div class="small muted">Gửi mã này cho đồng nghiệp để họ tham gia nhóm (sau khi đăng ký tài khoản):</div>
      <div class="code-box">${esc(S.team.join_code)}</div>
      <div class="btn-row">
        <button class="btn sm" data-act="share-join" data-url="${esc(joinUrl)}">Chia sẻ lời mời</button>
        <button class="btn sm" data-act="copy" data-text="${esc(S.team.join_code)}">Sao chép mã</button>
        ${isOwner ? '<button class="btn sm warn" data-act="regen-join">Đổi mã</button>' : ''}
      </div>
    </div>

    <div class="section-title">Thành viên (${members.length})</div>
    <div class="card">${members.map((m) => {
      const pr = S.profiles[m.user_id] || {};
      return `<div class="pt-row"><div class="avatar">${esc(avatarText(pr.full_name || pr.email))}</div>
        <div class="grow"><div class="bold ellipsis">${esc(who(m.user_id))}</div><div class="xs muted ellipsis">${esc(pr.email || '')}</div></div>
        ${m.role === 'owner' ? '<span class="chip tag-ok">Trưởng nhóm</span>' : ''}
        ${isOwner && m.user_id !== S.user.id ? `<button class="btn sm danger" data-act="remove-member" data-uid="${m.user_id}">Xoá</button>` : ''}
      </div>`;
    }).join('')}</div>

    <div class="section-title">Mẫu biên bản hội chẩn (Word)</div>
    <div class="card pad stack">
      <p class="small" style="line-height:1.5">Nút <b>Biên bản HC</b> trong hồ sơ BN điền mẫu này rồi xuất file Word để sửa và in.
        Mẫu lưu riêng cho nhóm <b>${esc(S.team.name)}</b>, chỉ thành viên nhóm tải về được.</p>
      <div class="bbhc-status" data-ctx="settings"><span class="small muted">Đang kiểm tra mẫu…</span></div>
      <details class="howto"><summary>Các ô tự điền – gõ vào mẫu Word đúng dạng <b>{{TÊN_Ô}}</b></summary>
        <ul class="bb-fields">${BB_FIELDS.map(([k, v]) => `<li><code>{{${k}}}</code> ${esc(v)}</li>`).join('')}</ul>
        <p class="xs muted" style="line-height:1.5">Ô đứng riêng 1 dòng (vd <code>{{BENH_SU}}</code>) được tách thành nhiều đoạn theo từng dòng của hồ sơ, giữ định dạng của dòng đó.
          Ô ở cuối dòng sau nhãn (vd <code>Kế hoạch điều trị: {{KE_HOACH}}</code>): dữ liệu 1 dòng nằm ngay sau nhãn, nhiều dòng thì xuống dòng dưới nhãn.
          Ô giữa câu được gộp thành 1 dòng. Ô không có dữ liệu in “…………………” để viết tay (riêng <code>{{CAN_LAM_SANG}}</code>, <code>{{GHI_CHU}}</code> thì bỏ cả dòng).</p>
      </details>
    </div>

    <div class="section-title">Đọc kết luận bằng AI (Gemini)</div>
    <div class="card pad stack">
      <p class="small" style="line-height:1.55">Nút <b>✨ AI</b> trong từng ảnh dùng AI Gemini của Google đọc <b>“Kết luận”</b> và ngày chụp/KQ – chính xác hơn nhiều so với
        nút <b>Đọc từ ảnh</b> (đọc trên máy), nhất là ảnh chụp nghiêng, mờ. Chỉ chạy khi anh/chị bấm, mỗi lần 1 ảnh.</p>
      <p class="small" style="line-height:1.55;color:var(--warn)">Ảnh (có thể có tên, mã BN) sẽ <b>gửi lên Google</b>. Với khoá miễn phí, Google có thể lưu và cho người xem nội dung để cải thiện AI.
        Ảnh nào không muốn gửi thì dùng <b>Đọc từ ảnh</b>.</p>
      ${getGeminiKey() ? `<div class="row"><span class="small grow">Đã có khoá trên máy này: <code>${esc(getGeminiKey().slice(0, 6))}…${esc(getGeminiKey().slice(-4))}</code></span>
          <button class="btn sm danger" data-act="gemini-clear">Xoá khoá</button></div>`
        : `<form data-form="gemini-key" class="row"><input class="input grow" name="key" placeholder="Dán khoá Gemini API" autocomplete="off" autocapitalize="off" spellcheck="false" required><button class="btn sm">Lưu</button></form>`}
      <details class="howto"><summary>Cách lấy khoá miễn phí (2 phút)</summary>
        <ol class="small" style="line-height:1.6;padding-left:20px;margin:6px 0">
          <li>Mở <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>, đăng nhập Gmail.</li>
          <li>Bấm <b>Create API key</b> (không cần thẻ thanh toán), sao chép khoá.</li>
          <li>Dán vào ô trên rồi bấm <b>Lưu</b>. Khoá chỉ lưu trên máy này; mỗi máy/điện thoại dán 1 lần.</li>
        </ol>
        <p class="xs muted" style="line-height:1.5">Không bật thanh toán (billing) cho khoá này thì không bao giờ mất tiền; hết lượt miễn phí trong ngày app sẽ báo, dùng tiếp vào hôm sau.</p>
      </details>
    </div>

    <div class="section-title">Nhóm khác</div>
    <div class="card pad stack">
      ${S.teams.length > 1 ? `<label class="field"><span>Chuyển nhóm</span><select class="input" data-change="switch-team">
        ${S.teams.map((t) => `<option value="${t.id}" ${t.id === S.team.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : ''}
      <form data-form="join" class="row"><input class="input grow" name="code" placeholder="Mã nhóm khác" autocapitalize="characters" required><button class="btn sm">Tham gia</button></form>
      <form data-form="create-team" class="row"><input class="input grow" name="name" placeholder="Tên nhóm mới" required><button class="btn sm">Tạo</button></form>
      ${!isOwner ? '<button class="btn sm danger" data-act="leave-team">Rời nhóm này</button>' : ''}
    </div>

    <div class="section-title">Cài lên iPhone</div>
    <div class="card pad"><p class="small" style="line-height:1.55">Mở trang này bằng <b>Safari</b> → nút <b>Chia sẻ</b> → <b>Thêm vào MH chính</b>. App sẽ có biểu tượng riêng và mở toàn màn hình như app thường.</p></div>

    <p style="margin-top:22px"><button class="btn danger block" data-act="sign-out">Đăng xuất</button></p>
    <p class="xs muted" style="text-align:center;margin-top:14px">Hồ sơ BN · phiên bản ${APP_VERSION}</p>`;
  refreshBbhcStatus();
}

// =====================================================================
//  THÊM ẢNH: chọn ảnh → chọn BN + tích loại → lưu
// =====================================================================
function openUpload(pid = '') {
  const w = openSheet('Thêm ảnh / video hồ sơ', `
    <label class="big-btn">${I.photo}<span>Chọn ảnh / video từ thư viện</span>
      <input type="file" accept="image/*,video/*" multiple class="vh" data-change="pick-files"></label>
    <label class="big-btn">${I.camera}<span>Chụp ảnh giấy tờ / phim</span>
      <input type="file" accept="image/*" capture="environment" class="vh" data-change="pick-files"></label>
    <label class="big-btn">${I.video}<span>Quay video bệnh nhân</span>
      <input type="file" accept="video/*" capture="environment" class="vh" data-change="pick-files"></label>
    <button type="button" class="big-btn" data-act="paste-clip" style="width:100%;border:0;text-align:left">${I.paste}
      <span>Dán ảnh từ clipboard <span class="kbd">${IS_MAC ? '⌘V' : 'Ctrl+V'}</span></span></button>
    <p class="small muted" style="line-height:1.5">Mẹo: trong Zalo bấm giữ ảnh / video → <b>Lưu</b>, rồi chọn nhiều tệp cùng lúc ở đây.
      Bước sau anh chọn bệnh nhân và tích loại cho từng tệp. Video được tự nén (tối đa 720p) trước khi tải lên; mỗi video tối đa 50 MB sau khi nén.</p>
    <p class="small muted" style="line-height:1.5;margin-top:8px"><b>Trên máy tính:</b> chụp vùng màn hình vào clipboard
      (Mac <span class="kbd">⌘⌃⇧4</span> · Windows <span class="kbd">Win+Shift+S</span>), rồi bấm <span class="kbd">${IS_MAC ? '⌘V' : 'Ctrl+V'}</span>
      ở bất kỳ đâu trong app. Cũng có thể kéo – thả file ảnh / video vào cửa sổ app.</p>`);
  w._pid = pid;
  w._isUpload = true;
}

// ---------- Dán ảnh (clipboard) / kéo – thả ảnh ----------
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
let pasteSeq = 0;
/** Đặt tên dễ hiểu cho ảnh dán (clipboard thường chỉ ghi "image.png") */
function namePasted(f) {
  const ext = ((f.type || 'image/png').split('/')[1] || 'png').replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '');
  const t = new Date();
  const stamp = `${t.getHours()}h${String(t.getMinutes()).padStart(2, '0')}`;
  return new File([f], `anh-dan-${stamp}-${++pasteSeq}.${ext}`, { type: f.type || 'image/png', lastModified: Date.now() });
}
function imagesFromTransfer(dt) {
  const out = [];
  for (const it of dt?.items || []) {
    if (it.kind === 'file' && /^(image|video)\//.test(it.type)) { const f = it.getAsFile(); if (f) out.push(f); }
  }
  if (!out.length) for (const f of dt?.files || []) if (isMedia(f)) out.push(f);
  return out;
}
/** Đưa ảnh vào màn Đánh dấu: thêm vào màn đang mở, hoặc mở màn mới */
function addImages(files, { pasted = false, pid } = {}) {
  if (!S.team || !S.started) return toast('Đăng nhập và vào nhóm trước khi thêm ảnh');
  let imgs = files.filter(isMedia);
  if (!imgs.length) return toast('Không có ảnh / video để thêm');
  if (pasted) imgs = imgs.map((f) => (isVid(f) ? f : namePasted(f)));
  if (R && !R.saving && R.wrap?.isConnected) {
    const room = 40 - R.items.length;
    if (room <= 0) return toast('Mỗi lần tối đa 40 ảnh');
    R.date = $('#rv-date', R.wrap)?.value || R.date;
    R.items.push(...imgs.slice(0, room).map(makeItem));
    setSheetTitle(R.wrap, `Đánh dấu ${countLabel(R.items.map((it) => it.video))}`);
    renderReview();
    R.wrap.querySelector('.rv-list')?.lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return toast(`Đã thêm ${countLabel(imgs.slice(0, room).map(isVid))}`);
  }
  const up = [...$('#sheets').children].find((w) => w._isUpload);
  if (up) { pid = pid ?? up._pid; closeSheet(up); }
  if (pid === undefined) pid = parseRoute().name === 'p' ? parseRoute().id : '';
  openReview(imgs, pid);
}
/** Nút "Dán ảnh": đọc clipboard bằng Clipboard API (phải bấm trực tiếp) */
async function pasteFromClipboard(pid) {
  if (!navigator.clipboard?.read) return toast(`Trình duyệt chưa hỗ trợ nút này – bấm ${IS_MAC ? '⌘V' : 'Ctrl+V'} để dán`, 4000);
  try {
    const items = await navigator.clipboard.read();
    const files = [];
    for (const item of items) {
      const type = item.types.find((t) => t.startsWith('image/'));
      if (type) files.push(new File([await item.getType(type)], 'image.png', { type }));
    }
    if (!files.length) {
      return toast(`Clipboard chưa có ảnh. Chụp vùng màn hình vào clipboard: ${IS_MAC ? '⌘⌃⇧4' : 'Win+Shift+S'}`, 4500);
    }
    addImages(files, { pasted: true, pid });
  } catch (e) {
    toast(e.name === 'NotAllowedError' ? `Trình duyệt chưa cho đọc clipboard – bấm ${IS_MAC ? '⌘V' : 'Ctrl+V'} để dán` : 'Không đọc được clipboard: ' + (e.message || e), 4500);
  }
}

/** "3 ảnh, 1 video" */
function countLabel(flags) {
  const v = flags.filter(Boolean).length, a = flags.length - v;
  return [a && `${a} ảnh`, v && `${v} video`].filter(Boolean).join(', ') || '0 ảnh';
}
/** 1 tệp trong màn đánh dấu. Video: đọc thời lượng + chụp ảnh bìa (chạy nền), mặc định loại "Lâm sàng" */
function makeItem(f) {
  const it = { id: uid(), f, url: URL.createObjectURL(f), type: '' };
  if (isVid(f)) {
    it.video = true; it.type = 'lam_sang';
    it.probe = probeVideo(f).then((v) => {
      it.dur = v.duration; it.poster = v.poster;
      if (v.poster) it.posterUrl = URL.createObjectURL(v.poster);
      const box = R?.wrap?.querySelector(`.rv-item[data-rid="${it.id}"]`);
      if (box) {
        if (it.posterUrl) box.querySelector('.rv-img img')?.setAttribute('src', it.posterUrl);
        const meta = box.querySelector('.rv-vmeta');
        if (meta) meta.textContent = [fmtDur(it.dur), fmtMB(f.size)].filter(Boolean).join(' · ');
      }
    });
  }
  return it;
}
const freeItem = (it) => { URL.revokeObjectURL(it.url); if (it.posterUrl) URL.revokeObjectURL(it.posterUrl); };
function openReview(files, pid = '') {
  const list = [...files].filter(isMedia).slice(0, 40);
  if (!list.length) return toast('Chỉ hỗ trợ tệp ảnh hoặc video');
  R = { pid, items: list.map(makeItem), saving: false };
  R.wrap = openSheet(`Đánh dấu ${countLabel(R.items.map((it) => it.video))}`, '<div id="rv"></div>', {
    wide: true,
    onClose: () => { if (R && !R.saving) { R.items.forEach(freeItem); R = null; } },
  });
  renderReview();
}
function renderReview() {
  if (!R) return;
  const box = R.wrap.querySelector('#rv');
  const p = R.pid ? patientById(R.pid) : null;
  const allType = R.items.length && R.items.every((it) => it.type && it.type === R.items[0].type) ? R.items[0].type : '';
  const unmarked = R.items.filter((it) => !it.type).length;
  box.innerHTML = `
    <div class="field"><span class="lbl">Bệnh nhân</span>
      <div class="row"><button type="button" class="pick-btn grow" data-act="review-pick">
        ${p ? `<div class="avatar sm">${esc(avatarText(p.full_name))}</div><span class="grow bold">${esc(ptLabel(p))}</span>`
            : `<span class="grow muted">Chọn bệnh nhân… <span class="xs">(bỏ trống → ảnh vào Hộp thư)</span></span>`}${I.chev}</button>
        ${p ? `<button type="button" class="icon-btn" data-act="review-clear" aria-label="Bỏ chọn bệnh nhân">${I.close}</button>` : ''}</div>
      ${!p && R.items.some((it) => !it.video) ? `<button type="button" class="btn sm scan-btn" style="margin-top:8px" data-act="review-scan">${I.scan} Quét họ tên / PID từ ảnh để tạo BN</button>` : ''}</div>
    <div class="field"><span class="lbl">Đánh dấu tất cả là</span>${typeChips('tick-all', 'all', allType)}</div>
    <div class="rv-add">
      <label class="btn sm">${I.plus} Thêm ảnh / video<input type="file" accept="image/*,video/*" multiple class="vh" data-change="rv-more"></label>
      <button type="button" class="btn sm" data-act="paste-clip">${I.paste} Dán ảnh <span class="kbd">${IS_MAC ? '⌘V' : 'Ctrl+V'}</span></button>
    </div>
    <div class="rv-list">${R.items.map((it, i) => `<div class="rv-item" data-rid="${it.id}">
        <div class="rv-img${it.video ? ' is-video' : ''}"><button type="button" class="rv-zoom" data-act="rv-zoom" data-rid="${it.id}" aria-label="${it.video ? 'Xem video' : 'Xem lớn'}">
            ${it.video ? `<img src="${it.posterUrl || ''}" alt=""><span class="vbadge">${I.playf}</span>` : `<img src="${it.url}" alt="">`}</button>
          <span class="rv-no">${i + 1}</span>
          ${it.video ? `<span class="rv-vmeta">${esc([fmtDur(it.dur), fmtMB(it.f.size)].filter(Boolean).join(' · '))}</span>`
            : `<button type="button" class="rv-rot" data-act="rv-rotate" data-rid="${it.id}" aria-label="Xoay ảnh 90°" title="Xoay phải 90°">${I.rotr}</button>
              <button type="button" class="rv-rot rv-crop" data-act="rv-crop" data-rid="${it.id}" aria-label="Cắt ảnh" title="Cắt ảnh">${I.crop}</button>`}
          <button type="button" class="rv-x" data-act="rv-remove" data-rid="${it.id}" aria-label="Bỏ ảnh này">${I.close}</button></div>
        <div class="grow">${typeChips('tick', it.id, it.type)}</div>
      </div>`).join('')}</div>
    <label class="check" style="margin-top:10px"><input type="checkbox" id="rv-auto" data-change="auto-concl" ${LS.get('hoso-auto-concl', true) ? 'checked' : ''}>
      <span class="small">Tự đọc <b>“Kết luận”</b> và <b>ngày chụp / KQ</b> trên ảnh để điền sẵn <span class="muted">(chỉ nhận ngày từ ${MIN_EXAM_YEAR}, bỏ qua ngày sinh; đọc trên máy, miễn phí)</span></span></label>
    <label class="field" style="margin-top:6px"><span>Ngày chụp / kết quả <span class="muted">(tuỳ chọn, áp cho tất cả)</span></span>
      ${dateFieldHtml({ id: 'rv-date', value: R.date || '' })}</label>
    ${R.items.some((it) => it.type === 'lam_sang') ? `<p class="xs muted" style="margin:-4px 2px 10px">Ảnh / video <b>Lâm sàng</b>: để trống ngày thì tự lấy ngày hôm nay (${esc(fmtDMY(todayISO()))}).</p>` : ''}
    ${unmarked ? `<p class="small" style="color:var(--warn);margin-bottom:10px">${unmarked} ảnh chưa tích loại – sẽ nằm ở mục “Chưa phân loại”.</p>` : ''}
    <button class="btn primary block" data-act="review-save" ${R.items.length ? '' : 'disabled'}>Lưu ${countLabel(R.items.map((it) => it.video))}${p ? ' vào ' + esc(p.full_name) : ' vào Hộp thư'}</button>`;
}

async function loadImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}
function drawScaled(img, max, q) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * s));
  const h = Math.max(1, Math.round(img.naturalHeight * s));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Không nén được ảnh'))), 'image/jpeg', q));
}
async function compressImage(file) {
  const img = await loadImage(file);
  return { full: await drawScaled(img, 2000, 0.85), thumb: await drawScaled(img, 480, 0.72) };
}
/** Xoay ảnh theo bội số 90° (dương = theo chiều kim đồng hồ), thu về tối đa max px → JPEG */
async function rotateBlob(blob, deg, max = 2000, q = 0.92) {
  const img = await loadImage(blob);
  const r = ((deg % 360) + 360) % 360;
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
  const c = document.createElement('canvas');
  c.width = r % 180 ? h : w; c.height = r % 180 ? w : h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((r * Math.PI) / 180);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Không xoay được ảnh'))), 'image/jpeg', q));
}
/** Màn đánh dấu: xoay 1 ảnh chưa lưu (luôn xoay từ ảnh gốc để không giảm chất lượng) */
function rotateItem(it, delta) {
  it.rot = ((it.rot || 0) + delta + 360) % 360;
  it.orig ||= it.f;
  const want = it.rot;
  it.job = (it.job || Promise.resolve()).then(async () => {
    if (want !== it.rot || !R?.items.includes(it)) return;            // đã bấm xoay tiếp → bỏ bước giữa
    const f = want ? new File([await rotateBlob(it.orig, want)], (it.orig.name || 'anh').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : it.orig;
    if (want !== it.rot) return;
    const old = it.url;
    it.f = f; it.url = URL.createObjectURL(f);
    setTimeout(() => URL.revokeObjectURL(old), 3000);
    if (R) { R.date = $('#rv-date', R.wrap)?.value || R.date; renderReview(); }
  }).catch((e) => toast('Lỗi xoay ảnh: ' + (e.message || e)));
  return it.job;
}
/** Ảnh đã lưu: xoay rồi lưu thành file mới, cập nhật hồ sơ, xoá file cũ */
async function saveDocRotation(id, src, deg) {
  if (!docById(id)) throw new Error('Ảnh không còn trong hồ sơ');
  return saveDocImage(id, await rotateBlob(src, deg, 2000, 0.9));
}
/** Thay ảnh của 1 hồ sơ ảnh bằng ảnh mới (đã xoay / đã cắt): lưu file mới (ảnh lớn + ảnh thu nhỏ), cập nhật, xoá file cũ */
async function saveDocImage(id, full) {
  const d = docById(id);
  if (!d) throw new Error('Ảnh không còn trong hồ sơ');
  const thumb = await drawScaled(await loadImage(full), 480, 0.72);
  const base = `${d.team_id || S.team.id}/${uid()}`;
  const u1 = await sb.storage.from('docs').upload(base + '.jpg', full, { contentType: 'image/jpeg' });
  if (u1.error) throw u1.error;
  const u2 = await sb.storage.from('docs').upload(base + '_t.jpg', thumb, { contentType: 'image/jpeg' });
  const { data, error } = await sb.from('documents')
    .update({ storage_path: base + '.jpg', thumb_path: u2.error ? null : base + '_t.jpg' }).eq('id', id).select().single();
  if (error) {
    await sb.storage.from('docs').remove([base + '.jpg', base + '_t.jpg']);
    throw error;
  }
  replaceDoc(data);
  await sb.storage.from('docs').remove([d.storage_path, d.thumb_path].filter(Boolean));
  unmarkTried(id);                                    // ảnh đã đúng chiều → cho phép tự đọc chữ lại
  renderView();
  return full;
}
/** Bảng chi tiết 1 ảnh đã lưu: xoay xem ngay, tự lưu sau ~1 giây (bấm xoay nhiều lần chỉ lưu 1 lần) */
function docRotator(id, wrap) {
  let src = null, pending = 0, inflight = 0, timer = null, saving = null, previewUrl = null, seq = 0;
  const st = (t) => { const e = wrap.querySelector('#rot-st'); if (e) e.textContent = t; };
  async function source() {
    if (!src) {
      const [u] = await ensureUrls([docById(id).storage_path]);
      src = await (await fetch(u)).blob();
    }
    return src;
  }
  async function save() {
    timer = null;
    if (saving) await saving;
    const r = pending;
    if (!r) return;
    pending = 0; inflight = r;
    st('Đang lưu ảnh đã xoay…');
    saving = (async () => {
      try {
        src = await saveDocRotation(id, await source(), r);
        inflight = 0;
        st('✓ Đã lưu ảnh đã xoay');
        if (!wrap.isConnected) toast('Đã lưu ảnh đã xoay');
      } catch (e) {
        inflight = 0; pending = (pending + r) % 360;
        st('Lỗi lưu ảnh xoay: ' + (e.message || e));
        toast('Lỗi lưu ảnh xoay: ' + (e.message || e), 4000);
      }
    })();
    await saving;
    saving = null;
  }
  return {
    get previewUrl() { return previewUrl; },
    async turn(delta) {
      pending = (pending + delta + 360) % 360;
      const my = ++seq;
      st('Đang xoay…');
      const total = (inflight + pending) % 360;
      const b = total ? await rotateBlob(await source(), total, 1400, 0.85) : await source();
      if (my !== seq) return;
      const img = wrap.querySelector('.viewer-img');
      if (img) {
        img.removeAttribute('data-path');               // không để ảnh cũ ghi đè lên ảnh xem trước
        if (previewUrl) setTimeout(((u) => () => URL.revokeObjectURL(u))(previewUrl), 3000);
        previewUrl = URL.createObjectURL(b);
        img.src = previewUrl;
      }
      clearTimeout(timer);
      if (!pending) { st(inflight ? 'Đang lưu ảnh đã xoay…' : ''); return; }
      st('Sẽ tự lưu sau giây lát…');
      timer = setTimeout(save, 900);
    },
    /** Bỏ lượt xoay chưa lưu (vd khi xoá ảnh) */
    cancel() { clearTimeout(timer); timer = null; pending = 0; },
    /** Lưu ngay nếu còn chờ (khi đóng bảng / trước khi đọc chữ) */
    async flush() {
      if (timer) { clearTimeout(timer); await save(); } else if (saving) await saving;
    },
  };
}
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; await fn(items[k], k); }
  }));
}

async function saveReview() {
  const rv = R;
  rv.saving = true;
  rv.autoConcl = $('#rv-auto', rv.wrap)?.checked ?? false;
  if (!syncDateTexts(rv.wrap)) { rv.saving = false; rv.wrap.querySelector('[data-act="review-save"]')?.removeAttribute('disabled'); return; }
  rv.date = $('#rv-date', rv.wrap)?.value || '';
  const p = rv.pid ? patientById(rv.pid) : null;
  const batch = 'b-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  setSheetTitle(rv.wrap, `Đang lưu ${countLabel(rv.items.map((it) => it.video))}`);
  rv.wrap.querySelector('#rv').innerHTML = `
    ${p ? `<p class="small" style="margin-bottom:8px">Vào hồ sơ <b>${esc(p.full_name)}</b></p>` : ''}
    ${rv.items.map((it) => `<div class="prog-item"><img src="${it.video ? it.posterUrl || '' : it.url}" alt=""><span class="chip" style="--c:${typeOf(it.type || 'chua_ro').c}">${esc(typeOf(it.type || 'chua_ro').short)}</span>
      <span class="grow small" data-st="${it.id}">Đang chờ</span></div>`).join('')}
    <p class="small muted" id="prog-note" style="margin-top:10px">Có thể đóng bảng này – app vẫn tiếp tục lưu.</p>`;
  const setSt = (it, s) => { const el = rv.wrap.querySelector(`[data-st="${it.id}"]`); if (el) el.textContent = s; };
  let ok = 0;
  let vq = Promise.resolve();                                   // nén video lần lượt từng cái (nặng máy)
  const inVideoQueue = (fn) => { const r = vq.then(fn); vq = r.catch(() => {}); return r; };
  await pool(rv.items, 3, async (it) => {
    try {
      const base = `${S.team.id}/${it.id}`;
      let path, thumbOk, note = '';
      if (it.video) {
        setSt(it, 'Chờ nén video…');
        await it.probe;
        const r = await inVideoQueue(() => prepareVideo(it.f, (pc) => setSt(it, `Đang nén video ${pc}%…`)));
        note = r.note;
        const ext = videoExt(r.file);
        path = `${base}.${ext}`;
        setSt(it, `Đang tải lên video ${fmtMB(r.file.size)}…`);
        const u1 = await sb.storage.from('docs').upload(path, r.file, { contentType: r.file.type || videoMime(ext) });
        if (u1.error) throw u1.error;
        thumbOk = !!it.poster && !(await sb.storage.from('docs').upload(base + '_t.jpg', it.poster, { contentType: 'image/jpeg' })).error;
      } else {
        setSt(it, 'Đang nén…');
        const { full, thumb } = await compressImage(it.f);
        setSt(it, 'Đang tải lên…');
        path = base + '.jpg';
        const u1 = await sb.storage.from('docs').upload(path, full, { contentType: 'image/jpeg' });
        if (u1.error) throw u1.error;
        thumbOk = !(await sb.storage.from('docs').upload(base + '_t.jpg', thumb, { contentType: 'image/jpeg' })).error;
      }
      const ins = await sb.from('documents').insert({
        id: it.id, team_id: S.team.id, storage_path: path, thumb_path: thumbOk ? base + '_t.jpg' : null,
        batch_id: batch, source: 'app', uploaded_by: S.user.id,
        patient_id: rv.pid || null, doc_type: it.type || 'chua_ro',
        exam_date: rv.date || (it.type === 'lam_sang' ? todayISO() : null),   // ảnh lâm sàng chưa có ngày → hôm nay
      }).select().single();
      if (ins.error) throw ins.error;
      replaceDoc(ins.data);
      ok++;
      setSt(it, '✓ Đã lưu' + (note ? ` · ${note}` : ''));
    } catch (e) {
      console.error(e);
      setSt(it, 'Lỗi: ' + (e.message || e));
    }
  });
  if (R === rv) R = null;
  renderView();
  setSheetTitle(rv.wrap, ok === rv.items.length ? 'Đã lưu xong' : 'Có tệp bị lỗi');
  const note = rv.wrap.querySelector('#prog-note');
  if (note) {
    note.innerHTML = `Đã lưu <b>${ok}/${rv.items.length}</b> tệp ${p ? 'vào hồ sơ <b>' + esc(p.full_name) + '</b>' : 'vào <b>Hộp thư</b>'}.`;
    note.insertAdjacentHTML('afterend', `<div class="btn-row" style="margin-top:12px">
      <button class="btn primary" data-act="go" data-href="${p ? '#/p/' + p.id : '#/inbox'}" data-close="1">${p ? 'Mở hồ sơ' : 'Xem Hộp thư'}</button></div>`);
  }
  // Đọc "Kết luận" + ngày chụp lần lượt (chạy nền, có thể đóng bảng này)
  const toRead = rv.autoConcl ? rv.items.filter((it) => docById(it.id) && needsAutoRead(docById(it.id))) : [];
  let nC = 0, nD = 0;
  for (const it of toRead) {
    setSt(it, '✓ Đã lưu · đang đọc chữ trên ảnh…');
    try {
      const { conclusion: c, examDate: dt } = await autoRead(docById(it.id), it.url);
      if (c) nC++;
      if (dt) nD++;
      const bits = [dt && `ngày ${fmtDMY(dt)}`, c && `KL: ${c.replace(/\s+/g, ' ').slice(0, 50)}${c.length > 50 ? '…' : ''}`].filter(Boolean);
      setSt(it, bits.length ? `✓ Đã lưu · ${bits.join(' · ')}` : '✓ Đã lưu · không thấy kết luận / ngày chụp');
    } catch (e) {
      console.warn(e);
      setSt(it, '✓ Đã lưu · không đọc được chữ');
    }
  }
  rv.items.forEach((it) => setTimeout(() => freeItem(it), 3000));
  if (toRead.length) {
    renderView();
    const msg = nC || nD ? `Đã tự điền: kết luận ${nC}/${toRead.length} ảnh, ngày chụp ${nD}/${toRead.length} ảnh – chạm từng ảnh để kiểm tra lại.`
      : 'Không thấy kết luận / ngày chụp trên các ảnh vừa thêm.';
    const n2 = rv.wrap.querySelector('#prog-note');
    if (n2 && rv.wrap.isConnected) n2.insertAdjacentHTML('beforeend', `<br>${esc(msg)}`); else toast(msg, 4000);
  }
}

// =====================================================================
//  CHỌN / TẠO BỆNH NHÂN
// =====================================================================
function openPatientPicker({ title = 'Chọn bệnh nhân', current = '', onPick }) {
  const wrap = openSheet(title, `
    <label class="search">${I.search}<input id="pick-q" data-input="pick-search" placeholder="Tìm tên, năm sinh, mã BN" autocomplete="off"></label>
    <div class="pick-list" id="pick-list"></div>
    <button class="btn primary block" style="margin-top:12px" data-act="pick-new">${I.plus} Tạo bệnh nhân mới</button>`);
  wrap._onPick = onPick;
  wrap._current = current;
  renderPickList(wrap, '');
  return wrap;
}
function renderPickList(wrap, q) {
  const box = wrap.querySelector('#pick-list');
  const nq = norm(q);
  const list = S.patients.filter((p) => !nq || norm([p.full_name, p.birth_year, p.patient_code, p.diagnosis].join(' ')).includes(nq));
  box.innerHTML = list.length ? list.slice(0, 300).map((p) => `<button class="pick-item" data-act="pick" data-pid="${p.id}">
      <div class="avatar sm">${esc(avatarText(p.full_name))}</div>
      <div class="grow"><div class="bold">${esc(p.full_name)}${p.id === wrap._current ? ' <span class="chip tag-ok">Đang chọn</span>' : ''}</div>
      <div class="xs muted">${esc([birthText(p), p.patient_code && 'PID ' + p.patient_code, p.diagnosis].filter(Boolean).join(' · '))}</div></div></button>`).join('')
    : `<p class="small muted" style="padding:12px">${S.patients.length ? 'Không có bệnh nhân phù hợp.' : 'Chưa có bệnh nhân – bấm “Tạo bệnh nhân mới”.'}</p>`;
}
function scanBoxHtml(fields, text, src) {
  const f = fields || {};
  const hints = [];
  if (!f.full_name && !f.patient_code && !f.birth_year) hints.push('Không tìm thấy họ tên / ngày sinh / PID trên ảnh – anh nhập tay, hoặc chép từ phần “Chữ đọc được” bên dưới.');
  else hints.push('Đã điền từ ảnh – <b>kiểm tra lại trước khi lưu</b>.');
  if (f.name_guessed) hints.push('Họ tên được đoán từ dòng chữ in hoa trên phim (không có nhãn “Họ tên”).');
  if (f.age != null && !f.birth_year) hints.push(`Ảnh ghi tuổi <b>${f.age}</b> → năm sinh khoảng ${new Date().getFullYear() - f.age}.`);
  return `<div class="scan-box">
    ${src ? `<img src="${esc(src)}" alt="" data-act="zoom-src" data-src="${esc(src)}">` : ''}
    <div class="grow small">${hints.map((h) => `<p>${h}</p>`).join('')}
      ${text ? `<details><summary>Chữ đọc được từ ảnh</summary><pre>${esc(text.trim())}</pre></details>` : ''}</div></div>`;
}
function openPatientForm(p = null, { onCreated, prefillName = '', prefill = null, scan = null } = {}) {
  const v = p || prefill || { full_name: prefillName };
  const w = openSheet(p ? 'Sửa hồ sơ' : 'Bệnh nhân mới', `
    <form data-form="patient" data-id="${p ? p.id : ''}">
      ${!p ? `<label class="btn block scan-btn">${I.scan} Quét họ tên / ngày sinh / PID từ ảnh
        <input type="file" accept="image/*" class="vh" data-change="form-scan"></label>
        <div id="fs-st" class="small muted" style="margin:-4px 2px 10px"></div>` : ''}
      <div id="scan-box">${scan ? scanBoxHtml(scan.fields, scan.text, scan.src) : ''}</div>
      <label class="field"><span>Họ và tên *</span><input class="input" name="full_name" required value="${esc(v.full_name || '')}" autocapitalize="characters"></label>
      <div class="grid2">
        <label class="field"><span>Ngày sinh</span>${dateFieldHtml({ name: 'birth_date', value: v.birth_date || '' })}</label>
        <label class="field"><span>Năm sinh</span><input class="input" name="birth_year" inputmode="numeric" pattern="\\d{4}" value="${esc(v.birth_year || '')}"></label>
      </div>
      <div class="grid2">
        <label class="field"><span>Giới</span><select class="input" name="gender">
          <option value=""></option><option ${v.gender === 'Nam' ? 'selected' : ''}>Nam</option><option ${v.gender === 'Nữ' ? 'selected' : ''}>Nữ</option></select></label>
        <label class="field"><span>Mã BN / PID</span><input class="input" name="patient_code" value="${esc(v.patient_code || '')}"></label>
      </div>
      <label class="field"><span>Chẩn đoán</span><input class="input" name="diagnosis" value="${esc(v.diagnosis || '')}"></label>
      <div class="grid2">
        <label class="field"><span>Ngày phẫu thuật</span>${dateFieldHtml({ name: 'surgery_date', value: v.surgery_date || '' })}</label>
        <label class="field"><span>Giờ phẫu thuật</span><input type="time" class="input" name="surgery_time" value="${esc((v.surgery_time || '').slice(0, 5))}"></label>
      </div>
      <label class="field"><span>Bệnh sử <span class="muted">(hiện ở slide đầu)</span></span><textarea class="input" name="history" style="min-height:130px">${esc(v.history || '')}</textarea></label>
      <label class="field"><span>Hướng điều trị <span class="muted">(hiện ở slide cuối)</span></span><textarea class="input" name="treatment_plan" style="min-height:96px">${esc(v.treatment_plan || '')}</textarea></label>
      <label class="field"><span>Ghi chú</span><textarea class="input" name="notes" style="min-height:60px">${esc(v.notes || '')}</textarea></label>
      <button class="btn primary block">${p ? 'Lưu' : 'Tạo hồ sơ'}</button>
    </form>
    ${p ? `<button class="btn danger block" style="margin-top:12px" data-act="delete-patient" data-id="${p.id}">Xoá hồ sơ (ảnh trả về Hộp thư)</button>` : ''}`);
  w._onCreated = onCreated;
  return w;
}
function fillPatientForm(form, f) {
  const set = (name, val) => { if (val != null && val !== '' && form[name]) form[name].value = val; };
  set('full_name', f.full_name);
  set('birth_date', f.birth_date);
  set('birth_year', f.birth_year);
  set('gender', f.gender);
  set('patient_code', f.patient_code);
  refreshDateTexts(form);
}

// =====================================================================
//  QUÉT HỌ TÊN / NGÀY SINH / PID TỪ ẢNH (đọc chữ ngay trên máy, miễn phí)
// =====================================================================
async function blobUrlFromPath(path) {
  const [u] = await ensureUrls([path]);
  const blob = await (await fetch(u)).blob();
  return URL.createObjectURL(blob);
}
/** Đọc ảnh → nếu trùng hồ sơ có sẵn thì hỏi dùng lại, không thì mở form BN mới điền sẵn. onDone(pid) */
async function scanToPatient(src, onDone) {
  const w = openSheet('Đang đọc chữ trên ảnh', `
    <div class="scan-box"><img src="${esc(src)}" alt=""><div class="grow">
      <div class="row small"><span class="spinner sm"></span><span id="scan-st">Đang chuẩn bị…</span></div>
      <div class="pbar"><i id="scan-bar"></i></div>
      <p class="xs muted" style="margin-top:8px">Đọc ngay trên máy, ảnh không gửi đi đâu, không mất phí.</p></div></div>`);
  let res;
  try {
    res = await scanImage(src, (pct, msg) => {
      const st = w.querySelector('#scan-st'); if (st) st.textContent = msg;
      const bar = w.querySelector('#scan-bar'); if (bar && pct != null) bar.style.width = pct + '%';
    });
  } catch (e) {
    console.error(e);
    const st = w.querySelector('#scan-st'); if (st) st.textContent = 'Lỗi: ' + (e.message || e);
    w.querySelector('.spinner')?.remove();
    return;
  }
  closeSheet(w);
  const { text, fields } = res;
  const matches = findExisting(fields);
  if (matches.length) {
    const m = openSheet('Đã có hồ sơ phù hợp', `
      <p class="small" style="margin-bottom:10px">Đọc được: <b>${esc([fields.full_name, fields.birth_date ? fmtDate(fields.birth_date) : fields.birth_year, fields.patient_code && 'PID ' + fields.patient_code].filter(Boolean).join(' · '))}</b></p>
      <div class="pick-list">${matches.map((p) => `<button class="pick-item" data-act="scan-use" data-pid="${p.id}">
        <div class="avatar sm">${esc(avatarText(p.full_name))}</div>
        <div class="grow"><div class="bold">${esc(p.full_name)}</div>
        <div class="xs muted">${esc([birthText(p), p.patient_code && 'PID ' + p.patient_code, p.diagnosis].filter(Boolean).join(' · '))}</div></div>
        <span class="chip tag-ok">Dùng hồ sơ này</span></button>`).join('')}</div>
      <button class="btn block" style="margin-top:12px" data-act="scan-new">Không phải – tạo hồ sơ mới</button>`);
    Object.assign(m, { _onDone: onDone, _scan: { fields, text, src } });
    return;
  }
  openPatientForm(null, { prefill: fields, scan: { fields, text, src }, onCreated: (p) => onDone?.(p.id) });
}
/** Chọn 1 trong nhiều ảnh để quét */
function openScanChooser(items, onPick) {
  const w = openSheet('Chọn ảnh có họ tên / PID', `
    <p class="small muted" style="margin-bottom:10px">Thường là phiếu kết quả, giấy chuyển viện hoặc biên bản hội chẩn.</p>
    <div class="gallery">${items.map((it, i) => `<button class="tile" data-act="scan-choose" data-i="${i}">
      <img src="${esc(it.url)}" alt=""><span class="cap">Ảnh ${i + 1}</span></button>`).join('')}</div>`);
  w._items = items; w._onPick = onPick;
}

// =====================================================================
//  XEM / SỬA 1 ẢNH
// =====================================================================
/** Thứ tự ảnh/video đang hiện trên màn hình (trang BN theo mục, hoặc Hộp thư) – để chuyển ảnh trước/sau */
function viewDocIds() {
  return [...new Set($$('#view [data-act="view-doc"]').map((b) => b.dataset.id))].filter((x) => docById(x));
}
/** Ảnh kế bên ảnh id (dir = ±1) theo thứ tự trên màn hình; imagesOnly = bỏ qua video */
function docNeighbor(id, dir, { imagesOnly = false } = {}) {
  const ids = viewDocIds().filter((x) => x === id || !imagesOnly || !isVideoDoc(docById(x)));
  const i = ids.indexOf(id);
  return i < 0 ? null : ids[i + dir] || null;
}
function docPos(id, { imagesOnly = false } = {}) {
  const ids = viewDocIds().filter((x) => x === id || !imagesOnly || !isVideoDoc(docById(x)));
  const i = ids.indexOf(id);
  return i < 0 || ids.length < 2 ? '' : `${i + 1} / ${ids.length}`;
}
/** Thay bảng chi tiết đang mở bằng bảng của ảnh khác (khi vuốt / bấm ‹ ›) */
function swapDoc(w, id, dir) {
  closeSheet(w);                                     // còn lượt xoay chưa lưu thì tự lưu khi đóng
  return openDoc(id, { swap: dir });
}
function openDoc(id, { swap = 0 } = {}) {
  const d = docById(id);
  if (!d) return;
  const p = d.patient_id ? patientById(d.patient_id) : null;
  const vid = isVideoDoc(d);
  const by = `Thêm bởi ${esc(who(d.uploaded_by))}, ${esc(fmtTime(d.created_at))}`;
  const w = openSheet(typeOf(kindOf(d)).label + (vid ? ' · video' : ''), `
    ${vid ? `<div class="viewer-vid"><video class="viewer-video" controls playsinline preload="metadata"></video></div>
      <div class="vid-err small" hidden></div>
      <p class="xs muted" style="margin:6px 2px 12px">Video · ${by}</p>`
    : `<button type="button" class="viewer-btn" data-act="open-full" data-id="${d.id}"><img class="viewer-img" data-path="${esc(d.storage_path)}" alt=""></button>
    <div class="rot-row">
      <p class="xs muted grow">Bấm vào ảnh để xem lớn, phóng to và cuộn · vuốt ngang để sang ảnh khác · ${by}
        <span id="rot-st" class="rot-st"></span></p>
      <button type="button" class="btn sm" data-act="doc-rot" data-d="-90" title="Xoay trái 90°" aria-label="Xoay trái 90°">${I.rotl}</button>
      <button type="button" class="btn sm" data-act="doc-rot" data-d="90" title="Xoay phải 90°" aria-label="Xoay phải 90°">${I.rotr}</button>
      <button type="button" class="btn sm" data-act="doc-crop" title="Cắt ảnh" aria-label="Cắt ảnh">${I.crop}</button>
    </div>`}
    <div class="field"><span class="lbl">Loại ${vid ? 'video' : 'ảnh'}</span><div id="doc-chips">${typeChips('tick-doc', d.id, kindOf(d))}</div></div>
    <div class="row" style="margin-bottom:12px"><span class="small grow">Hồ sơ: ${p ? `<b>${esc(ptLabel(p))}</b>` : '<i>chưa xếp (Hộp thư)</i>'}</span>
      <button class="btn sm" data-act="assign-one" data-id="${d.id}">${p ? 'Chuyển BN' : 'Xếp vào BN…'}</button></div>
    <form data-form="doc" data-id="${d.id}">
      <div class="grid2">
        <label class="field"><span>Ngày chụp / KQ</span>${dateFieldHtml({ name: 'exam_date', value: d.exam_date || '' })}</label>
        <label class="field"><span>Vị trí</span><input class="input" name="body_part" value="${esc(d.body_part || '')}" placeholder="VD: Đùi trái"></label>
      </div>
      <div class="field"><div class="row" style="margin-bottom:5px"><span class="lbl grow" style="margin:0">${vid ? 'Mô tả / kết luận' : 'Kết luận'} <span class="muted">(hiện trên slide)</span></span>
        ${vid ? '' : `<button type="button" class="btn sm" data-act="doc-pick-text" data-id="${d.id}" title="Chọn chữ ngay trên ảnh rồi sao chép hoặc đưa vào Kết luận">${I.pick} Chọn chữ</button></div>
        <div class="row concl-btns"><button type="button" class="btn sm" data-act="doc-read-concl" data-id="${d.id}" title="Đọc kết luận và ngày chụp/KQ trên ảnh (trên máy)">${I.scan} Đọc từ ảnh</button>
          <button type="button" class="btn sm" data-act="doc-read-ai" data-id="${d.id}" title="Đọc bằng AI Gemini (gửi ảnh lên Google)">✨ AI</button>`}</div>
        <textarea class="input" name="summary" style="min-height:96px">${esc(d.summary || '')}</textarea>
        <div id="concl-st" class="small muted" style="margin-top:4px"></div></div>
      <label class="field"><span>Ghi chú</span><textarea class="input" name="note" style="min-height:60px">${esc(d.note || '')}</textarea></label>
      <button class="btn primary block">Lưu</button>
    </form>
    <div class="btn-row" style="margin-top:12px">
      ${vid ? '' : `<button class="btn" data-act="doc-scan" data-id="${d.id}">${I.scan} Quét tạo / tìm BN</button>`}
      ${p ? `<button class="btn" data-act="unassign" data-id="${d.id}">Trả về Hộp thư</button>` : ''}
      <button class="btn danger" data-act="delete-doc" data-id="${d.id}">Xoá ${vid ? 'video' : 'ảnh'}</button>
    </div>`, { onClose: () => w._rot?.flush() });
  w._docId = d.id;
  if (vid) loadDocVideo(d, w); else w._rot = docRotator(d.id, w);
  // Chuyển ảnh trước / sau: nút ‹ › trên đầu bảng, hoặc vuốt ngang trên ảnh
  const ids = viewDocIds(), i = ids.indexOf(d.id);
  if (ids.length > 1 && i >= 0) {
    w.querySelector('.sheet-head [data-act="close-sheet"]').insertAdjacentHTML('beforebegin', `<div class="doc-nav">
      <button type="button" class="icon-btn" data-act="doc-nav" data-d="-1" aria-label="Ảnh trước" title="Ảnh trước" ${i ? '' : 'disabled'}>${I.prev}</button>
      <span class="xs muted">${i + 1}/${ids.length}</span>
      <button type="button" class="icon-btn" data-act="doc-nav" data-d="1" aria-label="Ảnh sau" title="Ảnh sau" ${i < ids.length - 1 ? '' : 'disabled'}>${I.next}</button></div>`);
  }
  const vb = w.querySelector('.viewer-btn');
  if (vb) {
    vb.querySelector('img').draggable = false;
    onSwipe(vb, (dir) => {
      const n = docNeighbor(d.id, dir);
      if (n) swapDoc(w, n, dir); else toast(dir > 0 ? 'Đây là ảnh cuối' : 'Đây là ảnh đầu', 1400);
    });
  }
  if (swap) w.classList.add('swap', swap > 0 ? 'swap-next' : 'swap-prev');
  return w;
}
/** Gắn video (link ký tạm 1 giờ) + ảnh bìa vào bảng chi tiết; báo rõ nếu trình duyệt không phát được */
async function loadDocVideo(d, w) {
  const v = w.querySelector('.viewer-video');
  const err = w.querySelector('.vid-err');
  const paths = [d.storage_path, d.thumb_path].filter(Boolean);
  await ensureUrls(paths);
  const src = S.urls.get(d.storage_path)?.url;
  if (d.thumb_path) v.poster = S.urls.get(d.thumb_path)?.url || '';
  const showErr = () => {
    err.hidden = false;
    err.innerHTML = `Trình duyệt này không phát được hình của video (thường là video HEVC của iPhone trên máy tính cũ).
      <a href="${esc(src || '')}" download>Tải video về</a> để mở bằng ứng dụng khác, hoặc xem trên iPhone.`;
  };
  v.addEventListener('error', showErr);
  v.addEventListener('loadedmetadata', () => { if (!v.videoWidth) showErr(); });   // có tiếng mà không giải mã được hình
  if (src) v.src = src;
}
/** Xem video lớn (màn đánh dấu) */
function openVideoBox(src, poster = '') {
  const el = document.createElement('div');
  el.className = 'lightbox videobox';
  el.innerHTML = `<div class="lb-top"><span class="lb-hint">Video · bấm ⛶ trên thanh điều khiển để xem toàn màn hình</span>
      <button type="button" class="icon-btn" data-lb="close" aria-label="Đóng" title="Đóng (Esc)">${I.close}</button></div>
    <div class="vb-stage"><video controls playsinline autoplay ${poster ? `poster="${esc(poster)}"` : ''} src="${esc(src)}"></video></div>`;
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  const close = () => { el.querySelector('video')?.pause(); el.remove(); document.removeEventListener('keydown', onKey, true); };
  el.querySelector('[data-lb="close"]').addEventListener('click', close);
  el.querySelector('.vb-stage').addEventListener('click', (e) => { if (e.target.classList.contains('vb-stage')) close(); });
  const v = el.querySelector('video');
  v.addEventListener('loadedmetadata', () => {
    if (!v.videoWidth) el.querySelector('.lb-hint').textContent = 'Trình duyệt này không phát được hình của video – sau khi lưu, app sẽ thử chuyển sang MP4; hoặc xem trên iPhone.';
  });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(el);
}

// =====================================================================
//  TRÌNH CHIẾU
// =====================================================================
function patientTitleLines(p, anon = false) {
  return {
    name: anon ? initials(p.full_name) : p.full_name,
    meta: [ageText(p), p.gender, !anon && p.patient_code && `PID ${p.patient_code}`].filter(Boolean).join('  •  '),
    history: (p.history || '').trim(),
    dx: (p.diagnosis || '').trim(),
    plan: (p.treatment_plan || '').trim(),
  };
}
const slideCaption = (d) => [typeOf(kindOf(d)).label + (isVideoDoc(d) ? ' (video)' : ''), fmtDate(d.exam_date), d.body_part].filter(Boolean).join(' · ');

async function startSlideshow(pid) {
  const p = patientById(pid);
  const docs = sortForSlides(docsOf(pid));
  await ensureUrls(docs.flatMap((d) => [d.storage_path, isVideoDoc(d) && d.thumb_path].filter(Boolean)));
  let i = 0;
  const el = document.createElement('div');
  el.className = 'show';
  document.body.appendChild(el);
  document.body.style.overflow = 'hidden';
  const tl = patientTitleLines(p);
  const hasEnd = !!(tl.dx || tl.plan);
  const last = docs.length + (hasEnd ? 1 : 0);          // chỉ số slide cuối
  const total = last + 1;
  const draw = () => {
    if (i === 0) {
      el.innerHTML = `<div class="show-top"><h3>${esc(p.full_name)}</h3><button class="icon-btn" data-show="close">${I.close}</button></div>
        <div class="show-text"><h2>${esc(tl.name)}</h2><p class="meta">${esc(tl.meta)}</p>
          ${tl.history ? `<h4>Bệnh sử</h4><div class="para">${esc(tl.history)}</div>` : ''}</div>
        <div class="show-foot"><span>${esc(S.team.name)}</span><span>1 / ${total}</span><button class="btn sm" data-show="next" ${last ? '' : 'disabled'}>Tiếp ›</button></div>`;
      return;
    }
    if (hasEnd && i === last) {
      el.innerHTML = `<div class="show-top"><h3>Chẩn đoán & hướng điều trị</h3><button class="icon-btn" data-show="close">${I.close}</button></div>
        <div class="show-text">${tl.dx ? `<h4>Chẩn đoán</h4><div class="para big">${esc(tl.dx)}</div>` : ''}
          ${tl.plan ? `<h4>Hướng điều trị</h4><div class="para">${esc(tl.plan)}</div>` : ''}</div>
        <div class="show-foot"><button class="btn sm" data-show="prev">‹ Trước</button><span>${total} / ${total}</span><button class="btn sm" data-show="next" disabled>Tiếp ›</button></div>`;
      return;
    }
    const d = docs[i - 1];
    const u = S.urls.get(d.storage_path)?.url || '';
    el.innerHTML = `<div class="show-top"><h3 class="ellipsis">${esc(slideCaption(d))}</h3><button class="icon-btn" data-show="close">${I.close}</button></div>
      <div class="show-body"><div class="show-img">${isVideoDoc(d)
        ? `<video src="${esc(u)}" controls playsinline preload="metadata" ${d.thumb_path ? `poster="${esc(S.urls.get(d.thumb_path)?.url || '')}"` : ''}></video>`
        : `<img src="${esc(u)}" alt="">`}</div>
        ${d.summary || d.note ? `<div class="show-side">${d.summary ? `<h4>Kết luận</h4><div class="concl">${esc(d.summary)}</div>` : ''}
          ${d.note ? `<h4>Ghi chú</h4><div class="note">${esc(d.note)}</div>` : ''}</div>` : ''}</div>
      <div class="show-foot"><button class="btn sm" data-show="prev">‹ Trước</button><span>${i + 1} / ${total}</span>
        <button class="btn sm" data-show="next" ${i >= last ? 'disabled' : ''}>Tiếp ›</button></div>`;
  };
  const go = (k) => { i = Math.max(0, Math.min(last, i + k)); draw(); };
  const close = () => { el.remove(); document.body.style.overflow = ''; document.removeEventListener('keydown', onKey); };
  const onKey = (e) => {
    if (e.target?.tagName === 'VIDEO' && (e.key === ' ' || e.key.startsWith('Arrow'))) return;   // phím điều khiển video
    if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') go(1);
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1);
    else if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-show]');
    if (b) { if (b.dataset.show === 'close') close(); else go(b.dataset.show === 'next' ? 1 : -1); }
  });
  let x0 = null;
  el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
    x0 = null;
  });
  draw();
}

// =====================================================================
//  XUẤT POWERPOINT
// =====================================================================
function loadScript(src) {
  return new Promise((res, rej) => {
    if ([...document.scripts].some((s) => s.src === src)) return res();
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('Không tải được thư viện – kiểm tra kết nối mạng rồi thử lại'));
    document.head.appendChild(s);
  });
}
/** Ảnh bìa mặc định cho video chưa có ảnh bìa (PNG 16×9 màu xám đậm) */
const VIDEO_COVER = (() => {
  try { const c = document.createElement('canvas'); c.width = 160; c.height = 90; const x = c.getContext('2d'); x.fillStyle = '#1F2D33'; x.fillRect(0, 0, 160, 90);
    x.fillStyle = '#fff'; x.beginPath(); x.moveTo(68, 30); x.lineTo(98, 45); x.lineTo(68, 60); x.fill(); return c.toDataURL('image/png'); } catch { return ''; }
})();
async function videoForPptx(path) {
  const [u] = await ensureUrls([path]);
  const blob = await (await fetch(u)).blob();
  const extn = (path.match(/\.([a-z0-9]+)$/i)?.[1] || 'mp4').toLowerCase().replace('m4v', 'mp4');
  const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
  return { dataUrl: `data:video/${extn};base64,${b64}`, extn };
}
async function imageForPptx(path, png = false) {
  const [u] = await ensureUrls([path]);
  const blob = await (await fetch(u)).blob();
  if (png) {                                          // ảnh bìa video: PowerPoint cần PNG
    const im = await loadImage(blob);
    const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
    c.getContext('2d').drawImage(im, 0, 0);
    return { dataUrl: c.toDataURL('image/png'), w: c.width, h: c.height };
  }
  const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
  const dim = await new Promise((res) => { const im = new Image(); im.onload = () => res({ w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => res({ w: 4, h: 3 }); im.src = dataUrl; });
  return { dataUrl, ...dim };
}
/** Chia văn bản dài thành các phần ~max ký tự, ưu tiên ngắt ở xuống dòng / hết câu */
function splitText(text, max) {
  const weight = (t) => t.length + 60 * (t.match(/\n/g) || []).length;
  const pieces = [];
  for (const para of text.split(/\n/)) {
    if (weight(para) <= max) { pieces.push(para); continue; }
    let cur = '';
    for (const sent of para.match(/[^.!?;]+[.!?;]*\s*/g) || [para]) {
      if (cur && weight(cur + sent) > max) { pieces.push(cur.trim()); cur = ''; }
      if (weight(sent) > max) {                       // câu quá dài: ngắt theo từ
        for (const w of sent.split(' ')) { if (weight(cur + w) > max) { pieces.push(cur.trim()); cur = ''; } cur += w + ' '; }
      } else cur += sent;
    }
    if (cur.trim()) pieces.push(cur.trim());
  }
  const chunks = [];
  let cur = '';
  for (const pc of pieces) {
    const next = cur ? cur + '\n' + pc : pc;
    if (cur && weight(next) > max) { chunks.push(cur); cur = pc; } else cur = next;
  }
  if (cur) chunks.push(cur);
  return chunks.length ? chunks : [''];
}
/** Ước tính chiều cao (inch) của đoạn chữ Arial cỡ sz trong khung rộng w */
function textHeight(text, sz, w) {
  const cpl = Math.max(10, Math.floor((w * 72) / (sz * 0.47)));
  const paras = text.split('\n');
  const lines = paras.reduce((n, p) => n + Math.max(1, Math.ceil(p.length / cpl)), 0);
  return (lines * sz * 1.22) / 72 + ((paras.length - 1) * 5) / 72;
}
/** Cỡ chữ lớn nhất trong danh sách mà vẫn vừa khung w×h (không vừa → cỡ nhỏ nhất) */
const bestFont = (text, w, h, sizes) => sizes.find((sz) => textHeight(text, sz, w) <= h) ?? sizes[sizes.length - 1];
/** Số ký tự ước tính chứa được trong khung ở cỡ sz */
const capacity = (w, h, sz) => Math.floor(((h * 72) / (sz * 1.22)) * Math.floor((w * 72) / (sz * 0.47)) * 0.85);

function fitBox(w, h, box) {
  const r = w / h;
  let bw = box.w, bh = box.w / r;
  if (bh > box.h) { bh = box.h; bw = bh * r; }
  return { x: box.x + (box.w - bw) / 2, y: box.y + (box.h - bh) / 2, w: bw, h: bh };
}
function openExport(pid) {
  const p = patientById(pid);
  openSheet('Xuất PowerPoint', `
    <p class="small" style="margin-bottom:10px">Tạo file .pptx cho <b>${esc(p.full_name)}</b>: slide đầu (tuổi, giới, PID, bệnh sử) → bảng tóm tắt kết luận (nếu có) → mỗi ảnh/video 1 slide, xếp theo ngày chụp (cũ → mới; cùng ngày thì theo loại; ảnh chưa có ngày để cuối) → slide cuối chẩn đoán & hướng điều trị.</p>
    <label class="check"><input type="checkbox" id="ex-sum" checked> Kèm slide tóm tắt kết luận</label>
    <label class="check"><input type="checkbox" id="ex-anon"> Ẩn họ tên BN (viết tắt) trên slide</label>
    ${docsOf(p.id).some(isVideoDoc) ? `<label class="check"><input type="checkbox" id="ex-vid" checked> Nhúng ${docsOf(p.id).filter(isVideoDoc).length} video vào file
      <span class="muted">(bấm ▶ trên slide để phát; file nặng hơn – bỏ chọn thì chỉ chèn ảnh bìa)</span></label>` : ''}
    <p class="xs muted" style="margin:4px 0 12px">Lưu ý: ảnh phim/phiếu kết quả có thể vẫn in tên BN.</p>
    <div id="ex-status" class="small muted"></div>
    <div class="btn-row" id="ex-actions" style="margin-top:12px"><button class="btn primary" data-act="do-export" data-id="${p.id}">${I.ppt} Tạo file</button></div>`);
}
async function buildPptx(p, { summary = true, anon = false, videos = true } = {}, onProgress = () => {}) {
  await loadScript(PPTX_CDN);
  const docs = sortForSlides(docsOf(p.id));
  const pptx = new window.PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5 in
  pptx.author = who(S.user.id);
  pptx.company = S.team.name;
  pptx.title = `Hội chẩn – ${anon ? initials(p.full_name) : p.full_name}`;
  const F = 'Arial', DARK = '0E3B47', TEAL = '13707F', INK = '1F2D33', GREY = '7D8B93';
  const tl = patientTitleLines(p, anon);
  const bar = (sl, c = DARK) => sl.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.14, h: 7.5, fill: { color: c }, line: { color: c } });
  const label = (sl, t, y) => sl.addText(t, { x: 0.6, y, w: 12.2, h: 0.35, fontSize: 13, bold: true, color: TEAL, fontFace: F, charSpacing: 1 });
  const footer = (sl) => sl.addText(`${S.team.name}  ·  ${new Date().toLocaleDateString('vi-VN')}`, { x: 0.6, y: 7.0, w: 12.2, h: 0.3, fontSize: 10, color: GREY, fontFace: F });

  // 1. Slide đầu: nền trắng – họ tên, tuổi, giới, PID, bệnh sử
  const HIST = [20, 18, 16, 15, 14];                      // tối thiểu 14pt cho dễ đọc khi chiếu
  const histChunks = !tl.history ? []
    : textHeight(tl.history, 14, 12.2) <= 4.45 ? [tl.history] : splitText(tl.history, capacity(12.2, 4.45, 14));
  let s = pptx.addSlide();
  s.background = { color: 'FFFFFF' };
  bar(s);
  s.addText(tl.name, { x: 0.6, y: 0.45, w: 12.2, h: 0.85, fontSize: 34, bold: true, color: DARK, fontFace: F });
  if (tl.meta) s.addText(tl.meta, { x: 0.6, y: 1.28, w: 12.2, h: 0.45, fontSize: 17, color: '4A5A63', fontFace: F });
  s.addShape(pptx.ShapeType.line, { x: 0.6, y: 1.9, w: 12.2, h: 0, line: { color: 'C9D3D8', width: 1 } });
  if (histChunks.length) {
    label(s, histChunks.length > 1 ? `BỆNH SỬ (1/${histChunks.length})` : 'BỆNH SỬ', 2.05);
    s.addText(histChunks[0], { x: 0.6, y: 2.45, w: 12.2, h: 4.45, fontSize: bestFont(histChunks[0], 12.2, 4.45, HIST),
      color: INK, fontFace: F, valign: 'top', paraSpaceAfter: 4, margin: 0 });
  }
  footer(s);
  for (let k = 1; k < histChunks.length; k++) {               // bệnh sử dài → slide tiếp
    s = pptx.addSlide();
    s.background = { color: 'FFFFFF' };
    bar(s);
    s.addText(`Bệnh sử (tiếp ${k + 1}/${histChunks.length})`, { x: 0.6, y: 0.3, w: 12.2, h: 0.6, fontSize: 22, bold: true, color: DARK, fontFace: F });
    s.addText(histChunks[k], { x: 0.6, y: 1.05, w: 12.2, h: 5.85, fontSize: bestFont(histChunks[k], 12.2, 5.85, HIST),
      color: INK, fontFace: F, valign: 'top', paraSpaceAfter: 4, margin: 0 });
    footer(s);
  }

  const rows = docs.filter((d) => d.summary || d.note);
  if (summary && rows.length) {
    s = pptx.addSlide();
    s.addText('Tóm tắt cận lâm sàng', { x: 0.4, y: 0.25, w: 12.5, h: 0.6, fontSize: 24, bold: true, color: DARK, fontFace: F });
    const H = (t) => ({ text: t, options: { bold: true, fill: { color: 'E3F0F2' }, color: DARK } });
    s.addTable([[H('Loại'), H('Ngày'), H('Vị trí'), H('Kết luận / ghi chú')],
      ...rows.map((d) => [typeOf(kindOf(d)).label + (isVideoDoc(d) ? ' (video)' : ''), fmtDate(d.exam_date), d.body_part || '', [d.summary, d.note].filter(Boolean).join('\n')])], {
      x: 0.4, y: 1.0, w: 12.5, colW: [2.0, 1.3, 2.2, 7.0], fontSize: 12, fontFace: F, color: '1F2D33', valign: 'top',
      border: { type: 'solid', pt: 0.5, color: 'C9D3D8' }, autoPage: true, autoPageRepeatHeader: true, autoPageHeaderRows: 1, newSlideStartY: 0.5,
    });
  }

  let k = 0;
  for (const d of docs) {
    onProgress(++k, docs.length);
    const vid = isVideoDoc(d);
    let img, media = null;
    try {
      if (vid) {
        img = d.thumb_path ? await imageForPptx(d.thumb_path, true) : { dataUrl: VIDEO_COVER, w: 16, h: 9 };
        if (videos) media = await videoForPptx(d.storage_path).catch((e) => { console.warn(e); return null; });
      } else img = await imageForPptx(d.storage_path);
    } catch { continue; }
    s = pptx.addSlide();
    const t = typeOf(kindOf(d));
    s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.14, h: 7.5, fill: { color: t.c.slice(1) }, line: { color: t.c.slice(1) } });
    s.addText(slideCaption(d), { x: 0.4, y: 0.2, w: 12.5, h: 0.6, fontSize: 22, bold: true, color: DARK, fontFace: F });
    const concl = (d.summary || '').trim();
    const note = (d.note || '').trim();
    const hasSide = !!(concl || note);
    // Có kết luận: ảnh bên trái, khung KẾT LUẬN rộng bên phải, chữ to nhất vừa khung (28 → 12pt)
    const box = hasSide ? { x: 0.4, y: 0.95, w: 7.3, h: 6.25 } : { x: 0.4, y: 0.95, w: 12.5, h: 6.25 };
    const pos = fitBox(img.w, img.h, box);
    if (media) s.addMedia({ type: 'video', data: media.dataUrl, extn: media.extn, cover: img.dataUrl, ...pos });
    else {
      s.addImage({ data: img.dataUrl, ...pos });
      if (vid) s.addText('▶ Video – xem trong app Hồ sơ BN', { x: pos.x, y: pos.y + pos.h - 0.5, w: pos.w, h: 0.5, fontSize: 13, bold: true,
        color: 'FFFFFF', fill: { color: '000000', transparency: 35 }, align: 'center', fontFace: F });
    }
    if (hasSide) {
      const PX = 7.95, PW = 4.95, IX = PX + 0.25, IW = PW - 0.5;
      s.addShape(pptx.ShapeType.roundRect, { x: PX, y: 0.95, w: PW, h: 6.25, rectRadius: 0.12, fill: { color: 'F1F5F7' }, line: { color: 'DCE4E8', width: 0.75 } });
      let y = 1.15;
      const bottom = 7.0;
      let noteH = 0, noteSz = 0;
      if (note) {
        noteSz = bestFont(note, IW, 1.6, [18, 16, 14, 13, 12]);
        noteH = Math.min(1.8, textHeight(note, noteSz, IW) + 0.1);
      }
      if (concl) {
        s.addText('KẾT LUẬN', { x: IX, y, w: IW, h: 0.35, fontSize: 13, bold: true, color: TEAL, fontFace: F, charSpacing: 1, margin: 0 });
        y += 0.42;
        const avail = bottom - y - (note ? noteH + 0.55 : 0);
        const sz = bestFont(concl, IW, avail, [28, 26, 24, 22, 20, 18, 16, 14, 12]);
        s.addText(concl, { x: IX, y, w: IW, h: avail, fontSize: sz, color: DARK, bold: sz >= 20, fontFace: F, valign: 'top', margin: 0, paraSpaceAfter: 4 });
        y += Math.min(avail, textHeight(concl, sz, IW) * (sz >= 20 ? 1.08 : 1)) + 0.25;
      }
      if (note) {
        s.addText('GHI CHÚ', { x: IX, y, w: IW, h: 0.3, fontSize: 11, bold: true, color: GREY, fontFace: F, charSpacing: 1, margin: 0 });
        s.addText(note, { x: IX, y: y + 0.32, w: IW, h: Math.max(noteH, bottom - y - 0.32), fontSize: noteSz, italic: true, color: '4A5A63', fontFace: F, valign: 'top', margin: 0 });
      }
      s.addNotes([concl && `Kết luận: ${concl}`, note && `Ghi chú: ${note}`].filter(Boolean).join('\n\n'));
    }
    s.addText(anon ? initials(p.full_name) : p.full_name, { x: 0.4, y: 7.1, w: 12.5, h: 0.3, fontSize: 10, color: '7D8B93', fontFace: F });
  }
  // Slide cuối: chẩn đoán + hướng điều trị
  if (tl.dx || tl.plan) {
    s = pptx.addSlide();
    s.background = { color: 'FFFFFF' };
    bar(s);
    s.addText('Chẩn đoán & hướng điều trị', { x: 0.6, y: 0.35, w: 12.2, h: 0.7, fontSize: 28, bold: true, color: DARK, fontFace: F });
    s.addShape(pptx.ShapeType.line, { x: 0.6, y: 1.15, w: 12.2, h: 0, line: { color: 'C9D3D8', width: 1 } });
    let y = 1.35;
    if (tl.dx) {
      const sz = bestFont(tl.dx, 12.2, 1.6, [24, 22, 20, 18, 16]);
      const h = Math.min(2.2, Math.max(0.5, textHeight(tl.dx, sz, 12.2) + 0.1));
      label(s, 'CHẨN ĐOÁN', y);
      s.addText(tl.dx, { x: 0.6, y: y + 0.4, w: 12.2, h, fontSize: sz, bold: true, color: INK, fontFace: F, valign: 'top', margin: 0 });
      y += 0.4 + h + 0.35;
    }
    if (tl.plan) {
      label(s, 'HƯỚNG ĐIỀU TRỊ', y);
      s.addText(tl.plan, { x: 0.6, y: y + 0.4, w: 12.2, h: 6.9 - (y + 0.4), fontSize: bestFont(tl.plan, 12.2, 6.9 - (y + 0.4), [22, 20, 18, 16, 15, 14, 13, 12]),
        color: INK, fontFace: F, valign: 'top', paraSpaceAfter: 6, margin: 0 });
    }
    footer(s);
  }

  const blob = await pptx.write({ outputType: 'blob' });
  const safe = norm(anon ? initials(p.full_name) : p.full_name).replace(/\s+/g, '_') || 'BN';
  return new File([blob], `HoiChan_${safe}_${new Date().toISOString().slice(0, 10)}.pptx`,
    { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
}

// =====================================================================
//  XỬ LÝ SỰ KIỆN
// =====================================================================
async function setDocType(id, type) {
  const d = docById(id);
  if (!d) return;
  const next = kindOf(d) === type ? 'chua_ro' : type;   // bấm lại nút đang chọn = bỏ tích
  const w = $('#sheets').lastElementChild;
  const form = w && w._docId === id ? w.querySelector('form[data-form="doc"]') : null;
  // Tích "Lâm sàng" cho ảnh/video chưa có ngày → tự đặt ngày chụp là hôm nay (không ghi đè ngày đã có)
  const patch = { doc_type: next };
  if (next === 'lam_sang' && !d.exam_date && !form?.exam_date.value) patch.exam_date = todayISO();
  if (!(await updateDocs([id], patch))) return;
  // cập nhật các hàng nút đang hiển thị cho ảnh này
  $$(`[data-act="tick-doc"][data-target="${CSS.escape(id)}"]`).forEach((b) => b.classList.toggle('on', b.dataset.type === next));
  if (w && w._docId === id) setSheetTitle(w, typeOf(next).label + (isVideoDoc(d) ? ' · video' : ''));
  if (patch.exam_date) {
    if (form?.isConnected && !form.exam_date.value) { form.exam_date.value = patch.exam_date; refreshDateTexts(form); }
    toast(`Đã đặt ngày chụp: hôm nay ${fmtDMY(patch.exam_date)}`);
  }
  scheduleRefresh();
}
function assignPicker(ids, current = '') {
  openPatientPicker({
    title: ids.length > 1 ? `Xếp ${ids.length} ảnh vào…` : 'Xếp ảnh vào bệnh nhân',
    current,
    onPick: async (pid) => {
      if (await updateDocs(ids, { patient_id: pid })) {
        closeAllSheets();
        renderView();
        toast(`Đã xếp ${ids.length} ảnh vào ${patientById(pid)?.full_name || ''}`);
      }
    },
  });
}


// =====================================================================
//  BIÊN BẢN HỘI CHẨN (WORD): điền mẫu của nhóm bằng dữ liệu hồ sơ
// =====================================================================
const BB_DIR = () => `${S.team.id}/mau`;
const BB_PREFIX = 'bien-ban-hoi-chan-';
const BB_LABEL = { lam_sang: 'Lâm sàng', xquang: 'X-quang', sieu_am: 'Siêu âm', mri: 'MRI', clvt: 'CLVT', ct_phoi: 'CLVT phổi', xa_hinh: 'Xạ hình xương',
  gpb: 'Giải phẫu bệnh', hoi_chan: 'Hội chẩn', khac: 'Khác', chua_ro: 'Ảnh' };
const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

/** Mẫu hiện tại của nhóm (bản mới nhất), hoặc null */
async function bbhcTemplateInfo() {
  const { data, error } = await sb.storage.from('docs').list(BB_DIR(), { limit: 100, search: BB_PREFIX });
  if (error) throw error;
  const files = (data || []).filter((f) => f.name.startsWith(BB_PREFIX) && f.name.endsWith('.docx'))
    .sort((a, b) => b.name.localeCompare(a.name));
  if (!files.length) return null;
  return { path: `${BB_DIR()}/${files[0].name}`, at: files[0].updated_at || files[0].created_at, all: files.map((f) => `${BB_DIR()}/${f.name}`) };
}
async function bbhcTemplateBlob(info) {
  const { data, error } = await sb.storage.from('docs').download(info.path);
  if (error) throw new Error('Không tải được mẫu: ' + error.message);
  return data;
}
/** Kiểm tra file mẫu, lưu bản mới (tên có mốc thời gian để không bị bộ nhớ đệm giữ bản cũ), xoá bản cũ */
async function uploadBbhcTemplate(file) {
  await loadScript(JSZIP_CDN);
  const sc = await scanDocx(file);
  if (!sc.known.length) throw new Error('Mẫu chưa có ô nào dạng {{HO_TEN}}, {{BENH_SU}}… – xem danh sách ô trong Cài đặt');
  const old = (await bbhcTemplateInfo())?.all || [];
  const path = `${BB_DIR()}/${BB_PREFIX}${Date.now()}.docx`;
  const { error } = await sb.storage.from('docs').upload(path, file, { contentType: DOCX_MIME, upsert: false });
  if (error) throw new Error('Không lưu được mẫu: ' + error.message);
  if (old.length) await sb.storage.from('docs').remove(old);
  return sc;
}
/** Dữ liệu điền vào mẫu */
function bbhcValues(p, dateISO) {
  const [y, m, d] = dateISO.split('-');
  const docs = sortForSlides(docsOf(p.id));
  const textOf = (x) => flatten(x.summary || x.note || '');
  const head = (x) => [BB_LABEL[kindOf(x)] + (isVideoDoc(x) ? ' (video)' : ''), x.body_part].filter(Boolean).join(' ') + (x.exam_date ? ` (${fmtDate(x.exam_date)})` : '');
  const cls = docs.filter(textOf).map((x) => `- ${head(x)}: ${textOf(x)}`);
  const gpb = docs.filter((x) => kindOf(x) === 'gpb' && textOf(x));
  return {
    BS_DE_XUAT: [S.profile.title, S.profile.full_name].filter(Boolean).join(' ').trim(),
    NGAY: d, THANG: m, NAM: y, NGAY_HOI_CHAN: `${d}/${m}/${y}`,
    HO_TEN: p.full_name || '', PID: p.patient_code || '', NGAY_SINH: birthText(p),
    TUOI: ageText(p, new Date(+y, +m - 1, +d)), GIOI_TINH: p.gender || '',
    BENH_SU: p.history || '',
    CAN_LAM_SANG: cls.length ? [{ t: 'Cận lâm sàng:', b: true }, ...cls] : [],
    CHAN_DOAN: p.diagnosis || '',
    GIAI_PHAU_BENH: gpb.length === 1 ? textOf(gpb[0])
      : gpb.map((x) => '- ' + (x.exam_date ? fmtDate(x.exam_date) + ': ' : '') + textOf(x)),
    KE_HOACH: p.treatment_plan || '',
    GHI_CHU: p.notes || '',
  };
}
function bbhcFileName(p, dateISO) {
  const id = normCode(p.patient_code) || norm(p.full_name).replace(/\s+/g, '_') || 'BN';
  return `${id}-${dateISO.slice(0, 4)}.BBHC.BN.docx`;
}
/** Hiện nút Lưu / Gửi / Tải xuống cho 1 file vừa tạo */
function offerFile(box, file) {
  const url = URL.createObjectURL(file);
  const canShare = navigator.canShare && navigator.canShare({ files: [file] });
  box.innerHTML = `${canShare ? `<button class="btn primary" data-act="share-file">Lưu / Gửi file…</button>` : ''}
    <a class="btn ${canShare ? '' : 'primary'}" href="${url}" download="${esc(file.name)}">Tải xuống</a>`;
  box._file = file;
}
const tplPicker = (label, cls = 'btn sm') => `<label class="${cls}">${label}<input type="file" class="vh" data-change="bbhc-tpl"
  accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"></label>`;
/** Cập nhật mọi chỗ hiện trạng thái mẫu (khung xuất biên bản, trang Cài đặt) */
async function refreshBbhcStatus() {
  const els = $$('.bbhc-status');
  if (!els.length) return;
  let info = null, err = '';
  try { info = await bbhcTemplateInfo(); } catch (e) { err = e.message || String(e); }
  const when = info?.at ? new Date(info.at).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  for (const el of $$('.bbhc-status')) {
    if (err) { el.innerHTML = `<span class="small" style="color:var(--danger,#b42318)">Không kiểm tra được mẫu: ${esc(err)}</span>`; continue; }
    if (el.dataset.ctx === 'settings') {
      el.innerHTML = info
        ? `<div class="small">Đã có mẫu · cập nhật ${esc(when)}</div>
           <div class="btn-row" style="margin-top:8px"><button class="btn sm" data-act="bbhc-get-tpl">Tải mẫu về để sửa</button>${tplPicker('Thay mẫu khác')}</div>
           <div class="btn-row" id="bbhc-get-box" style="margin-top:8px"></div>`
        : `<div class="small">Nhóm <b>chưa có mẫu</b>.</div><div class="btn-row" style="margin-top:8px">${tplPicker('Tải mẫu lên (.docx)', 'btn sm primary')}</div>`;
    } else {
      el.innerHTML = info
        ? `<div class="small muted">Mẫu của nhóm · cập nhật ${esc(when)} · ${tplPicker('Thay mẫu', 'linkish')}</div>`
        : `<div class="banner bb-need"><span class="small">Nhóm chưa có mẫu biên bản. Chọn file mẫu Word (.docx) có các ô
             <code>{{HO_TEN}}</code>, <code>{{BENH_SU}}</code>… Chỉ cần làm 1 lần cho cả nhóm.</span>${tplPicker('Chọn file mẫu (.docx)', 'btn sm primary')}</div>`;
      const go = el.closest('.sheet-body')?.querySelector('[data-act="do-bbhc"]');
      if (go) go.disabled = !info;
    }
  }
}
function openBbhc(pid) {
  const p = patientById(pid);
  const docs = docsOf(p.id).filter((x) => x.summary || x.note);
  openSheet('Biên bản hội chẩn (Word)', `
    <p class="small" style="margin-bottom:10px;line-height:1.5">Điền mẫu biên bản của nhóm bằng hồ sơ <b>${esc(p.full_name)}</b>:
      họ tên, PID, ngày sinh, giới · <b>bệnh sử</b> + ${docs.length ? `kết luận ${docs.length} ảnh cận lâm sàng (theo ngày chụp)` : 'kết luận các ảnh (hiện chưa ảnh nào có kết luận)'} · <b>chẩn đoán</b> · giải phẫu bệnh ·
      <b>kế hoạch điều trị</b> (lấy từ Hướng điều trị). Mở file bằng Word để sửa rồi in.</p>
    <label class="field"><span>Ngày hội chẩn</span>${dateFieldHtml({ name: 'bb_date', id: 'bb-date', value: todayISO() })}</label>
    <div class="bbhc-status" data-ctx="sheet" style="margin:4px 0 12px"><span class="small muted">Đang kiểm tra mẫu…</span></div>
    <div id="ex-status" class="small muted"></div>
    <div class="btn-row" id="ex-actions" style="margin-top:12px"><button class="btn primary" data-act="do-bbhc" data-id="${p.id}" disabled>${I.word} Tạo file Word</button></div>`);
  refreshBbhcStatus();
}

// =====================================================================
//  XUẤT PDF ĐỂ GỬI NGƯỜI NHÀ / BÁC SĨ NGOÀI NHÓM (bản 2.11)
//  Chữ vẽ bằng font của máy lên trang A4 (giữ đủ dấu tiếng Việt), ảnh chèn nguyên độ nét.
//  Không gửi ghi chú nội bộ (ghi chú hồ sơ, ghi chú từng ảnh).
// =====================================================================
function openPdf(pid) {
  const p = patientById(pid);
  const docs = docsOf(p.id);
  const nVid = docs.filter(isVideoDoc).length;
  openSheet('Gửi hồ sơ dạng PDF', `
    <p class="small" style="margin-bottom:10px;line-height:1.5">Tạo file PDF hồ sơ <b>${esc(p.full_name)}</b> để gửi qua Zalo cho người nhà hoặc bác sĩ ngoài nhóm:
      thông tin BN, chẩn đoán, bệnh sử, hướng điều trị${docs.length ? `, rồi ${docs.length} ảnh kèm loại, ngày và kết luận (theo ngày chụp, cũ → mới)` : ''}.
      <b>Ghi chú nội bộ không đưa vào file.</b></p>
    <label class="check"><input type="checkbox" id="pdf-anon"> Ẩn họ tên (viết tắt), PID và ngày sinh</label>
    ${docs.length ? `<label class="check"><input type="checkbox" id="pdf-media" checked> Kèm ảnh${nVid ? ` <span class="muted">(${nVid} video chỉ chèn ảnh bìa)</span>` : ''}</label>` : ''}
    <p class="xs muted" style="margin:4px 0 12px">Lưu ý: file đã gửi đi thì không thu hồi được; ảnh phim / phiếu kết quả có thể vẫn in tên BN.</p>
    <div id="ex-status" class="small muted"></div>
    <div class="btn-row" id="ex-actions" style="margin-top:12px"><button class="btn primary" data-act="do-pdf" data-id="${p.id}">${I.pdf} Tạo file PDF</button></div>`);
}

/** Tách chữ thành các dòng vừa chiều rộng maxW (theo font đang đặt của ctx) */
function wrapLines(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).replace(/\r/g, '').split('\n')) {
    let cur = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const t = cur ? cur + ' ' + word : word;
      if (ctx.measureText(t).width <= maxW) { cur = t; continue; }
      if (cur) out.push(cur);
      cur = word;
      while (ctx.measureText(cur).width > maxW) {        // từ quá dài: cắt theo ký tự
        let i = cur.length - 1;
        while (i > 1 && ctx.measureText(cur.slice(0, i)).width > maxW) i--;
        out.push(cur.slice(0, i)); cur = cur.slice(i);
      }
    }
    out.push(cur);
  }
  return out;
}
async function pdfImage(path) {
  const [u] = await ensureUrls([path]);
  if (!u) throw new Error('Không lấy được ảnh');
  const blob = await (await fetch(u)).blob();
  const img = await loadImage(blob);
  const w = img.naturalWidth, h = img.naturalHeight;
  if (/jpe?g/i.test(blob.type) || /\.jpe?g$/i.test(path)) {
    const data = new Uint8Array(await blob.arrayBuffer());
    return { data, fmt: 'JPEG', w, h };
  }
  const jpg = await drawScaled(img, 2000, 0.9);
  return { data: new Uint8Array(await jpg.arrayBuffer()), fmt: 'JPEG', w, h };
}
async function buildPdf(p, { anon = false, media = true } = {}, onProgress = () => {}) {
  await loadScript(JSPDF_CDN);
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const W = 1240, H = 1754, M = 100, CW = W - 2 * M, TOP = 120, BOTTOM = H - 110, MM = 210 / W;
  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const C = { ink: '#14232B', ink2: '#4A5A63', ink3: '#7D8B93', line: '#E1E7EA', pri: '#13707F' };
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  x.textBaseline = 'top';
  const name = anon ? initials(p.full_name) : p.full_name;
  let pages = 0, y = TOP, pending = [];

  const startPage = () => {
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    x.font = `500 19px ${FONT}`; x.fillStyle = C.ink3;
    if (pages) x.fillText(`Hồ sơ ${name}`, M, 52);
    x.fillText('Thông tin y tế bảo mật của bệnh nhân – vui lòng không chuyển tiếp.', M, H - 70);
    y = pages ? TOP : 90;
    pending = [];
  };
  const flush = () => {
    if (pages) pdf.addPage();
    pdf.addImage(cv.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    for (const im of pending) pdf.addImage(im.data, im.fmt, im.x * MM, im.y * MM, im.w * MM, im.h * MM, undefined, 'FAST');
    pages++;
  };
  const newPage = () => { flush(); startPage(); };
  const write = (text, { size = 26, weight = 400, color = C.ink, lh = 1.45, after = 10, indent = 0 } = {}) => {
    if (!text) return;
    x.font = `${weight} ${size}px ${FONT}`; x.fillStyle = color;
    for (const ln of wrapLines(x, text, CW - indent)) {
      if (y + size * lh > BOTTOM) { newPage(); x.font = `${weight} ${size}px ${FONT}`; x.fillStyle = color; }
      x.fillText(ln, M + indent, y);
      y += size * lh;
    }
    y += after;
  };
  const heading = (t) => {
    if (y + 34 + 3 * 26 * 1.45 > BOTTOM) newPage();
    y += 14;
    x.fillStyle = C.line; x.fillRect(M, y, CW, 2); y += 18;
    write(t.toUpperCase(), { size: 22, weight: 700, color: C.pri, after: 6 });
  };

  startPage();
  // --- Trang đầu: thông tin bệnh nhân ---
  write('HỒ SƠ BỆNH ÁN', { size: 22, weight: 700, color: C.pri, after: 4 });
  write(name, { size: 48, weight: 700, lh: 1.25, after: 8 });
  const age = ageText(p);
  write([age, p.gender, !anon && birthText(p) && (p.birth_date ? 'Ngày sinh ' : 'Năm sinh ') + birthText(p),
    !anon && p.patient_code && 'PID ' + p.patient_code].filter(Boolean).join('  ·  '), { size: 27, color: C.ink2, after: 6 });
  write(`Xuất ngày ${fmtDate(todayISO())}${S.profile ? ' · ' + who(S.user.id) : ''}`, { size: 20, color: C.ink3, after: 6 });
  if (p.diagnosis) { heading('Chẩn đoán'); write(p.diagnosis, { weight: 600 }); }
  if (p.history) { heading('Bệnh sử'); write(p.history); }
  if (p.treatment_plan) { heading('Hướng điều trị'); write(p.treatment_plan); }

  // --- Ảnh: theo ngày chụp như trình chiếu / PowerPoint ---
  const docs = media ? sortForSlides(docsOf(p.id)) : [];
  if (docs.length) {
    if (BOTTOM - y < (BOTTOM - TOP) * 0.45) newPage();     // không để tiêu đề mục ảnh nằm trơ cuối trang
    heading(`Hình ảnh và kết quả (${docs.length})`);
  }
  let i = 0;
  for (const d of docs) {
    onProgress(++i, docs.length);
    const t = typeOf(kindOf(d));
    const cap = [t.label + (isVideoDoc(d) ? ' (video – xem trong app)' : ''), fmtDate(d.exam_date), d.body_part].filter(Boolean).join('  ·  ');
    const path = isVideoDoc(d) ? d.thumb_path : d.storage_path;
    let im = null;
    if (path) { try { im = await pdfImage(path); } catch (e) { console.warn(e); } }
    // Chiều cao ảnh: vừa khổ, tối đa ~58% trang; nếu không đủ chỗ còn lại thì sang trang mới
    const fit = (maxH) => { const s = Math.min(CW / im.w, maxH / im.h); return { w: im.w * s, h: im.h * s }; };
    const capH = 26 * 1.45 + 12;
    const maxH = (BOTTOM - TOP) * 0.58;
    x.font = `400 25px ${FONT}`;
    const sumH = d.summary ? Math.min(6, wrapLines(x, 'Kết luận: ' + d.summary, CW).length) * 25 * 1.45 + 8 : 0;
    if (im) {
      let sz = fit(maxH);
      const room = BOTTOM - y - capH - sumH - 20;
      if (sz.h > room) {
        if (room >= 380 && room >= sz.h * 0.6) sz = fit(room);   // thu nhỏ một chút để vừa trang hiện tại
        else newPage();
      }
    } else if (y + capH + 60 > BOTTOM) newPage();
    x.fillStyle = t.c; x.fillRect(M, y + 4, 8, 28);
    write(cap, { size: 25, weight: 700, color: C.ink, indent: 20, after: 8 });
    if (im) {
      const sz = fit(Math.max(200, Math.min(maxH, BOTTOM - y - sumH - 20)));
      const ix = M + (CW - sz.w) / 2;
      x.strokeStyle = C.line; x.lineWidth = 2; x.strokeRect(ix - 1, y - 1, sz.w + 2, sz.h + 2);
      pending.push({ data: im.data, fmt: im.fmt, x: ix, y, w: sz.w, h: sz.h });
      y += sz.h + 16;
    } else if (path) write('(Không tải được ảnh)', { size: 22, color: C.ink3 });
    if (d.summary) write('Kết luận: ' + d.summary, { size: 25, after: 8 });
    y += 26;
  }
  flush();
  // Số trang (chữ số, dùng font sẵn của PDF)
  for (let n = 1; n <= pages; n++) {
    pdf.setPage(n); pdf.setFontSize(9); pdf.setTextColor(125, 139, 147);
    pdf.text(`${n} / ${pages}`, 210 - M * MM, 297 - 70 * MM + 3, { align: 'right' });
  }
  pdf.setProperties({ title: `Hồ sơ ${name}` });
  const safe = norm(name).replace(/\s+/g, '_') || 'BN';
  return new File([pdf.output('blob')], `HoSo_${safe}_${todayISO()}.pdf`, { type: 'application/pdf' });
}

const actions = {
  'reload': () => location.reload(),
  'go': (el) => { if (el.dataset.close) closeAllSheets(); location.hash = el.dataset.href; },
  'close-sheet': (el) => closeSheet(el.closest('.sheet-wrap')),
  'auth-mode': (el) => renderAuth(el.dataset.mode),
  'sign-out': async () => { if (confirm('Đăng xuất?')) await sb.auth.signOut(); },
  'open-upload': (el) => openUpload(el.dataset.pid || (parseRoute().name === 'p' ? parseRoute().id : '')),
  'view-doc': (el) => openDoc(el.dataset.id),
  'open-full': async (el) => {
    let w = el.closest('.sheet-wrap');
    const d = docById(el.dataset.id);
    const u = w?._rot?.previewUrl || (await ensureUrls([d.storage_path]))[0];
    if (!u) return;
    const hasNav = !!(w && docPos(d.id, { imagesOnly: true }));
    openLightbox(u, {
      note: w?._rot ? 'Ảnh xoay ở đây được lưu luôn vào hồ sơ' : '',
      onClose: (r) => { if (r && w?._rot && w.isConnected) w._rot.turn(r); },
      // vuốt sang ảnh khác: bảng chi tiết phía sau cũng đổi theo, đóng ảnh lớn là về đúng ảnh đang xem
      nav: hasNav ? {
        pos: () => docPos(w._docId, { imagesOnly: true }),
        async step(dir, r) {
          const n = docNeighbor(w._docId, dir, { imagesOnly: true });
          if (!n) return null;
          if (r && w._rot) await w._rot.turn(r);
          w = swapDoc(w, n, 0);
          const [src] = await ensureUrls([docById(n).storage_path]);
          return src ? { src } : null;
        },
      } : null,
    });
  },
  'doc-rot': (el) => el.closest('.sheet-wrap')?._rot?.turn(+el.dataset.d),
  'doc-nav': (el) => {
    const w = el.closest('.sheet-wrap'), dir = +el.dataset.d;
    const n = w && docNeighbor(w._docId, dir);
    if (n) swapDoc(w, n, dir);
  },
  'doc-crop': async (el) => {
    const w = el.closest('.sheet-wrap');
    const id = w?._docId;
    if (!id) return;
    const st = (t) => { const e = w.querySelector('#rot-st'); if (e) e.textContent = t; };
    el.disabled = true;
    let src;
    try {
      await w._rot?.flush();                          // lưu lượt xoay đang chờ trước
      st('Đang tải ảnh gốc…');
      src = await blobUrlFromPath(docById(id).storage_path);
      st('');
      const blob = await openCropper(src);
      if (!blob) return;
      st('Đang lưu ảnh đã cắt…');
      await saveDocImage(id, blob);
      if (w.isConnected) {
        w._rot = docRotator(id, w);                   // xoay tiếp sẽ dựa trên ảnh đã cắt
        const img = w.querySelector('.viewer-img');
        if (img) { img.removeAttribute('data-path'); img.src = URL.createObjectURL(blob); }
        st('✓ Đã lưu ảnh đã cắt');
      } else toast('Đã lưu ảnh đã cắt');
    } catch (e) {
      st('');
      toast('Lỗi cắt ảnh: ' + (e.message || e), 4000);
    } finally {
      el.disabled = false;
      if (src) setTimeout(() => URL.revokeObjectURL(src), 3000);
    }
  },

  // --- màn đánh dấu ---
  'tick': (el) => {
    const it = R?.items.find((x) => x.id === el.dataset.target);
    if (!it) return;
    it.type = it.type === el.dataset.type ? '' : el.dataset.type;
    R.date = $('#rv-date', R.wrap)?.value || R.date;
    renderReview();
  },
  'tick-all': (el) => {
    if (!R) return;
    const t = el.dataset.type;
    const all = R.items.every((it) => it.type === t);
    R.items.forEach((it) => { it.type = all ? '' : t; });
    R.date = $('#rv-date', R.wrap)?.value || R.date;
    renderReview();
  },
  'rv-remove': (el) => {
    if (!R) return;
    const it = R.items.find((x) => x.id === el.dataset.rid);
    if (it) freeItem(it);
    R.items = R.items.filter((x) => x.id !== el.dataset.rid);
    R.date = $('#rv-date', R.wrap)?.value || R.date;
    if (!R.items.length) return closeSheet(R.wrap);
    setSheetTitle(R.wrap, `Đánh dấu ${countLabel(R.items.map((it) => it.video))}`);
    renderReview();
  },
  'rv-zoom': (el) => {
    const it = R?.items.find((x) => x.id === el.dataset.rid);
    if (it?.video) return openVideoBox(it.url, it.posterUrl);
    if (!it) return;
    let cur = it;
    const imgs = () => (R?.items || []).filter((x) => !x.video);
    openLightbox(it.url, {
      note: 'Hướng xoay ở đây được áp dụng khi lưu ảnh',
      onClose: (r) => { if (r && R?.items.includes(cur)) rotateItem(cur, r); },
      nav: imgs().length > 1 ? {
        pos: () => { const l = imgs(), i = l.indexOf(cur); return i < 0 ? '' : `${i + 1} / ${l.length}`; },
        async step(dir, r) {
          const l = imgs(), n = l[l.indexOf(cur) + dir];
          if (!n) return null;
          if (r) rotateItem(cur, r);
          cur = n;
          return { src: n.url };
        },
      } : null,
    });
  },
  'rv-rotate': (el) => { const it = R?.items.find((x) => x.id === el.dataset.rid); if (it) rotateItem(it, 90); },
  'rv-crop': async (el) => {
    const it = R?.items.find((x) => x.id === el.dataset.rid);
    if (!it || it.video) return;
    await it.job?.catch(() => {});                    // chờ lượt xoay đang làm dở
    const blob = await openCropper(it.url, { q: 0.95 });
    if (!blob || !R?.items.includes(it)) return;
    const f = new File([blob], (it.f.name || 'anh').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
    const old = it.url;
    it.f = f; it.orig = f; it.rot = 0;                 // xoay sau đó tính từ ảnh đã cắt
    it.url = URL.createObjectURL(f);
    setTimeout(() => URL.revokeObjectURL(old), 3000);
    R.date = $('#rv-date', R.wrap)?.value || R.date;
    renderReview();
  },
  'review-pick': () => {
    if (!R) return;
    R.date = $('#rv-date', R.wrap)?.value || R.date;
    openPatientPicker({ current: R.pid, onPick: (pid) => { if (R) { R.pid = pid; renderReview(); } } });
  },
  'review-scan': () => {
    if (!R) return;
    R.date = $('#rv-date', R.wrap)?.value || R.date;
    const done = (pid) => { if (R) { R.pid = pid; renderReview(); } };
    const imgs = R.items.filter((it) => !it.video);
    if (!imgs.length) return toast('Cần ít nhất 1 ảnh giấy tờ để quét');
    if (imgs.length === 1) return scanToPatient(imgs[0].url, done);
    openScanChooser(imgs, (it) => scanToPatient(it.url, done));
  },
  'scan-choose': (el) => {
    const w = el.closest('.sheet-wrap');
    const it = w._items[+el.dataset.i];
    const cb = w._onPick;
    closeSheet(w);
    cb?.(it);
  },
  'scan-use': (el) => {
    const w = el.closest('.sheet-wrap');
    const cb = w._onDone;
    closeSheet(w);
    cb?.(el.dataset.pid);
  },
  'scan-new': (el) => {
    const w = el.closest('.sheet-wrap');
    const { _onDone: cb, _scan: sc } = w;
    closeSheet(w);
    openPatientForm(null, { prefill: sc.fields, scan: sc, onCreated: (p) => cb?.(p.id) });
  },
  'doc-scan': async (el) => {
    await el.closest('.sheet-wrap')?._rot?.flush();
    const d = docById(el.dataset.id);
    if (!d) return;
    el.disabled = true;
    let src;
    try { src = await blobUrlFromPath(d.storage_path); } catch (e) { el.disabled = false; return toast('Không tải được ảnh: ' + (e.message || e)); }
    el.disabled = false;
    scanToPatient(src, async (pid) => {
      const ids = [d.id];
      if (d.patient_id === pid) { closeAllSheets(); return toast('Ảnh đã ở đúng hồ sơ này'); }
      if (d.patient_id && !confirm(`Chuyển ảnh này sang hồ sơ ${patientById(pid)?.full_name}?`)) return;
      const sib = !d.patient_id && d.batch_id ? inboxDocs().filter((x) => x.batch_id === d.batch_id && x.id !== d.id) : [];
      if (sib.length && confirm(`Lô này còn ${sib.length} ảnh khác trong Hộp thư.\nCác ảnh đó có cùng là của ${patientById(pid)?.full_name || 'BN này'} không?\n\nOK = xếp luôn cả lô · Huỷ = chỉ xếp ảnh này`)) ids.push(...sib.map((x) => x.id));
      if (await updateDocs(ids, { patient_id: pid })) {
        closeAllSheets(); renderView(); toast(`Đã xếp ${ids.length} ảnh vào ${patientById(pid)?.full_name || ''}`);
      }
    });
  },
  'zoom-src': (el) => openLightbox(el.dataset.src),
  'doc-read-concl': (el) => readConclInto(el, 'ocr'),
  'doc-pick-text': pickTextInto,
  'doc-read-ai': (el) => readConclInto(el, 'ai'),
  'gemini-clear': () => { setGeminiKey(''); setAiConsent(false); renderSettings(); toast('Đã xoá khoá Gemini trên máy này'); },
  'read-concl-all': async (el) => {
    const list = docsOf(el.dataset.id).filter(needsAutoRead);
    const banner = el.closest('#concl-banner');
    const label = banner?.querySelector('.grow');
    el.disabled = true;
    let nC = 0, nD = 0, k = 0;
    for (const d of list) {
      k++;
      const lb = $('#concl-banner .grow');
      if (lb) lb.textContent = `Đang đọc ảnh ${k}/${list.length}…`; else if (label) label.textContent = `Đang đọc ảnh ${k}/${list.length}…`;
      try { const r = await autoRead(d); if (r.conclusion) nC++; if (r.examDate) nD++; } catch (e) { console.warn(e); markTried(d.id); }
    }
    renderView();
    toast(nC || nD ? `Đã điền kết luận ${nC}/${list.length}, ngày chụp ${nD}/${list.length} ảnh – chạm ảnh để kiểm tra lại` : 'Không thấy kết luận / ngày chụp trên các ảnh', 4500);
  },
  'df-pick': (el) => {
    const n = el.parentElement.querySelector('.df-native');
    try { n.showPicker(); } catch { n.focus(); n.click(); }
  },
  'paste-clip': (el) => pasteFromClipboard(el.closest('.sheet-wrap')?._pid),
  'review-clear': () => { if (R) { R.date = $('#rv-date', R.wrap)?.value || R.date; R.pid = ''; renderReview(); } },
  'review-save': (el) => { el.disabled = true; return saveReview(); },

  // --- chọn bệnh nhân ---
  'pick': (el) => {
    const wrap = el.closest('.sheet-wrap');
    const cb = wrap._onPick;
    closeSheet(wrap);
    cb?.(el.dataset.pid);
  },
  'pick-new': (el) => {
    const picker = el.closest('.sheet-wrap');
    const q = picker.querySelector('#pick-q')?.value || '';
    openPatientForm(null, {
      prefillName: q.toUpperCase(),
      onCreated: (p) => { const cb = picker._onPick; closeSheet(picker); cb?.(p.id); },
    });
  },

  // --- ảnh đã lưu ---
  'tick-doc': (el) => setDocType(el.dataset.target, el.dataset.type),
  'assign-one': (el) => assignPicker([el.dataset.id], docById(el.dataset.id)?.patient_id || ''),
  'assign-batch': (el) => assignPicker(inboxDocs().filter((d) => (d.batch_id || d.id) === el.dataset.batch).map((d) => d.id)),
  'unassign': async (el) => {
    if (await updateDocs([el.dataset.id], { patient_id: null })) { closeAllSheets(); renderView(); toast('Đã trả về Hộp thư'); }
  },
  'delete-doc': async (el) => {
    if (!confirm('Xoá vĩnh viễn ảnh này?')) return;
    el.closest('.sheet-wrap')?._rot?.cancel();
    const d = docById(el.dataset.id);
    const { error } = await sb.from('documents').delete().eq('id', d.id);
    if (error) return toast(error.message);
    const { data: still } = await sb.from('documents').select('id').eq('id', d.id).maybeSingle();
    if (still) return toast('Chỉ người tải lên hoặc trưởng nhóm được xoá ảnh này');
    await sb.storage.from('docs').remove([d.storage_path, d.thumb_path].filter(Boolean));
    S.docs = S.docs.filter((x) => x.id !== d.id);
    closeAllSheets(); renderView(); toast('Đã xoá ảnh');
  },

  // --- bệnh nhân ---
  'new-patient': () => openPatientForm(),
  'edit-patient': (el) => openPatientForm(patientById(el.dataset.id)),
  'delete-patient': async (el) => {
    const p = patientById(el.dataset.id);
    if (!confirm(`Xoá hồ sơ ${p.full_name}? Các ảnh sẽ trả về Hộp thư.`)) return;
    const { error } = await sb.from('patients').delete().eq('id', p.id);
    if (error) return toast(error.message);
    const { data: still } = await sb.from('patients').select('id').eq('id', p.id).maybeSingle();
    if (still) return toast('Chỉ người tạo hồ sơ hoặc trưởng nhóm được xoá');
    S.patients = S.patients.filter((x) => x.id !== p.id);
    S.docs.forEach((d) => { if (d.patient_id === p.id) d.patient_id = null; });
    closeAllSheets();
    location.hash = '#/patients';
    toast('Đã xoá hồ sơ');
  },
  'slideshow': (el) => startSlideshow(el.dataset.id),
  'export': (el) => openExport(el.dataset.id),
  'do-export': async (el) => {
    const p = patientById(el.dataset.id);
    const st = $('#ex-status');
    const box = $('#ex-actions');
    el.disabled = true;
    try {
      const file = await buildPptx(p, { summary: $('#ex-sum').checked, anon: $('#ex-anon').checked, videos: $('#ex-vid')?.checked ?? true },
        (i, n) => { st.textContent = `Đang chèn ảnh / video ${i}/${n}…`; });
      st.innerHTML = `Đã tạo <b>${esc(file.name)}</b> (${(file.size / 1048576).toFixed(1)} MB).`;
      offerFile(box, file);
    } catch (e) {
      console.error(e);
      st.textContent = 'Lỗi: ' + (e.message || e);
      el.disabled = false;
    }
  },
  'bbhc': (el) => openBbhc(el.dataset.id),
  'pdf': (el) => openPdf(el.dataset.id),
  'do-pdf': async (el) => {
    const p = patientById(el.dataset.id);
    const st = $('#ex-status');
    const box = $('#ex-actions');
    el.disabled = true;
    st.textContent = 'Đang tạo file…';
    try {
      const file = await buildPdf(p, { anon: $('#pdf-anon').checked, media: $('#pdf-media')?.checked ?? true },
        (i, n) => { st.textContent = `Đang chèn ảnh ${i}/${n}…`; });
      st.innerHTML = `Đã tạo <b>${esc(file.name)}</b> (${(file.size / 1048576).toFixed(1)} MB). Bấm <b>Lưu / Gửi file…</b> rồi chọn Zalo.`;
      offerFile(box, file);
    } catch (e) {
      console.error(e);
      st.textContent = 'Lỗi: ' + (e.message || e);
      el.disabled = false;
    }
  },
  'do-bbhc': async (el) => {
    const p = patientById(el.dataset.id);
    const st = $('#ex-status');
    const box = $('#ex-actions');
    if (!syncDateTexts(el.closest('.sheet'))) return;
    const date = $('#bb-date').value || todayISO();
    el.disabled = true;
    st.textContent = 'Đang tạo file…';
    try {
      await loadScript(JSZIP_CDN);
      const info = await bbhcTemplateInfo();
      if (!info) throw new Error('Nhóm chưa có mẫu biên bản');
      const { out, count } = await fillDocx(await bbhcTemplateBlob(info), bbhcValues(p, date));
      const file = new File([out], bbhcFileName(p, date), { type: DOCX_MIME });
      st.innerHTML = `Đã tạo <b>${esc(file.name)}</b> (điền ${count} ô). Mở bằng Word để sửa rồi in.`;
      offerFile(box, file);
    } catch (e) {
      console.error(e);
      st.textContent = 'Lỗi: ' + (e.message || e);
      el.disabled = false;
    }
  },
  'bbhc-get-tpl': async (el) => {
    el.disabled = true;
    try {
      const info = await bbhcTemplateInfo();
      if (!info) { toast('Nhóm chưa có mẫu'); return; }
      const blob = await bbhcTemplateBlob(info);
      offerFile($('#bbhc-get-box'), new File([blob], 'Mau_bien_ban_hoi_chan.docx', { type: DOCX_MIME }));
    } catch (e) { toast('Lỗi: ' + (e.message || e)); } finally { el.disabled = false; }
  },
  'share-file': async (el) => {
    const file = el.closest('#ex-actions, #bbhc-get-box')._file;
    try { await navigator.share({ files: [file], title: file.name }); } catch (e) { if (e.name !== 'AbortError') toast(e.message); }
  },

  // --- cài đặt ---
  'copy': async (el) => {
    try { await navigator.clipboard.writeText(el.dataset.text); toast('Đã sao chép'); } catch { prompt('Sao chép:', el.dataset.text); }
  },
  'share-join': async (el) => {
    const text = `Mời tham gia nhóm "${S.team.name}" trên app Hồ sơ BN.\n1) Mở link, đăng ký tài khoản\n2) Nhập mã nhóm: ${S.team.join_code}\n${el.dataset.url}`;
    if (navigator.share) { try { await navigator.share({ text }); } catch { /* huỷ */ } }
    else { try { await navigator.clipboard.writeText(text); toast('Đã sao chép lời mời'); } catch { prompt('Sao chép:', text); } }
  },
  'regen-join': async () => {
    if (!confirm('Đổi mã nhóm? Mã cũ sẽ không dùng được nữa (thành viên hiện tại không bị ảnh hưởng).')) return;
    const { data, error } = await sb.rpc('regenerate_join_code', { t: S.team.id });
    if (error) return toast(error.message);
    S.team.join_code = data; renderView(); toast('Đã đổi mã nhóm');
  },
  'remove-member': async (el) => {
    if (!confirm(`Xoá ${who(el.dataset.uid)} khỏi nhóm?`)) return;
    const { error } = await sb.from('team_members').delete().eq('team_id', S.team.id).eq('user_id', el.dataset.uid);
    if (error) return toast(error.message);
    S.members = S.members.filter((m) => m.user_id !== el.dataset.uid); renderView();
  },
  'leave-team': async () => {
    if (!confirm(`Rời nhóm ${S.team.name}?`)) return;
    const { error } = await sb.from('team_members').delete().eq('team_id', S.team.id).eq('user_id', S.user.id);
    if (error) return toast(error.message);
    await loadProfileAndTeams();
    if (!S.team) return renderOnboarding();
    await enterTeam(S.team);
  },
};

/** Đọc kết luận + ngày chụp cho ảnh đang mở, điền vào form (chưa lưu). via: 'ocr' (trên máy) | 'ai' (Gemini) */
/** Mở màn "Chọn chữ" cho ảnh đang xem; đoạn chọn được thêm vào ô Kết luận (chưa lưu, chờ bấm Lưu) */
async function pickTextInto(el) {
  const wrap = el.closest('.sheet-wrap');
  const form = wrap.querySelector('form[data-form="doc"]');
  el.disabled = true;
  try {
    await wrap._rot?.flush();
    const src = await blobUrlFromPath(docById(el.dataset.id).storage_path);
    openTextPicker(src, {
      closeIcon: I.close, toast,
      onUse: (text) => {
        const old = form.summary.value.trim();
        form.summary.value = old ? old + '\n' + text : text;
        form.querySelector('#concl-st').innerHTML = '<span style="color:var(--ok)">Đã đưa chữ vào Kết luận – kiểm tra lại rồi bấm <b>Lưu</b>.</span>';
      },
      onClose: () => URL.revokeObjectURL(src),
    });
  } catch (e) {
    toast('Không tải được ảnh: ' + (e.message || e));
  } finally { el.disabled = false; }
}
async function readConclInto(el, via) {
  const wrap = el.closest('.sheet-wrap');
  const form = wrap.querySelector('form[data-form="doc"]');
  const st = form.querySelector('#concl-st');
  if (via === 'ai') {
    if (!getGeminiKey()) {
      st.innerHTML = 'Chưa có khoá Gemini. Vào <a href="javascript:void 0" data-act="go" data-close="1" data-href="#/settings">Cài đặt → Đọc kết luận bằng AI</a> để thêm khoá miễn phí.';
      return;
    }
    if (!aiConsented()) {
      if (!confirm('Ảnh này (có thể có tên, mã BN) sẽ được gửi lên Google Gemini để đọc.\nGói miễn phí: Google có thể lưu và cho người xem nội dung để cải thiện AI.\n\nTiếp tục? (chỉ hỏi 1 lần trên máy này)')) return;
      setAiConsent(true);
    }
  }
  await wrap?._rot?.flush();
  const d = docById(el.dataset.id);
  el.disabled = true;
  let src;
  try {
    src = await blobUrlFromPath(d.storage_path);
    let r;
    if (via === 'ai') { st.textContent = 'AI Gemini đang đọc ảnh…'; r = await readWithGemini(src, MIN_EXAM_YEAR); }
    else r = await scanImage(src, (pct, msg) => { st.textContent = msg; });
    const { conclusion, examDate, text } = r;
    markTried(d.id);
    const done = [];
    if (examDate && form.exam_date.value !== examDate &&
        (!form.exam_date.value || confirm(`Đổi ngày chụp/KQ thành ${fmtDMY(examDate)} (đọc từ ảnh)?`))) {
      form.exam_date.value = examDate; refreshDateTexts(form); done.push(`ngày ${fmtDMY(examDate)}`);
    }
    if (conclusion && form.summary.value.trim() !== conclusion &&
        (!form.summary.value.trim() || confirm('Thay kết luận đang có bằng đoạn vừa đọc được?'))) {
      form.summary.value = conclusion; done.push('kết luận');
    }
    if (!conclusion && !examDate) {
      st.innerHTML = `Không tìm thấy “Kết luận” hay ngày chụp (từ ${MIN_EXAM_YEAR}) trên ảnh.${via === 'ocr' ? ' Thử nút <b>✨ AI</b>.' : ''}${via === 'ocr' && text.trim() ? `<details><summary>Chữ đọc được</summary><pre class="ocr-pre">${esc(text.trim())}</pre></details>` : ''}`;
      return;
    }
    const who = via === 'ai' ? ' (AI Gemini)' : '';
    st.innerHTML = done.length ? `<span style="color:var(--ok)">Đã điền ${esc(done.join(' và '))}${who} – kiểm tra lại rồi bấm <b>Lưu</b>.</span>`
      : 'Thông tin trên ảnh giống thông tin đang có.';
  } catch (e) {
    st.textContent = (via === 'ai' ? '' : 'Lỗi đọc chữ: ') + (e.message || e);
  } finally {
    el.disabled = false;
    if (src) URL.revokeObjectURL(src);
  }
}

const forms = {
  'gemini-key'(f) {
    // Google có nhiều dạng khoá (AIza…, AQ.…) → chỉ bỏ khoảng trắng / dấu ngoặc dán thừa, không bắt định dạng
    const k = f.key.value.replace(/\s+/g, '').replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, '');
    if (k.length < 10) { toast('Khoá quá ngắn – kiểm tra lại đã sao chép đủ khoá chưa'); return; }
    setGeminiKey(k); renderSettings(); toast('Đã lưu khoá Gemini trên máy này');
  },
  async login(f) {
    const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
    if (error) authError(viErr(error.message));
  },
  async signup(f) {
    const { data, error } = await sb.auth.signUp({
      email: f.email.value.trim(), password: f.password.value,
      options: { data: { full_name: f.full_name.value.trim(), title: f.title.value.trim() }, emailRedirectTo: location.origin + location.pathname },
    });
    if (error) return authError(viErr(error.message));
    if (!data.session) renderAuth('login', 'Đã tạo tài khoản. Mở email để xác nhận, rồi đăng nhập.');
  },
  async forgot(f) {
    const { error } = await sb.auth.resetPasswordForEmail(f.email.value.trim(), { redirectTo: location.origin + location.pathname });
    if (error) return authError(viErr(error.message));
    renderAuth('login', 'Đã gửi email đặt lại mật khẩu.');
  },
  async recover(f) {
    const { error } = await sb.auth.updateUser({ password: f.password.value });
    if (error) return authError(viErr(error.message));
    toast('Đã đổi mật khẩu');
    S.recovering = false;
    S.started = false;
    history.replaceState(null, '', location.pathname);
    const { data } = await sb.auth.getSession();
    if (data.session) onSignedIn(data.session); else renderAuth();
  },
  async join(f) {
    const { data, error } = await sb.rpc('join_team', { p_code: f.code.value.trim() });
    if (error) return toast(error.message);
    await loadProfileAndTeams();
    S.team = S.teams.find((t) => t.id === data) || S.team;
    closeAllSheets();
    location.hash = '#/patients';
    await enterTeam(S.team);
    toast(`Đã vào nhóm ${S.team.name}`);
  },
  async 'create-team'(f) {
    const { data, error } = await sb.rpc('create_team', { p_name: f.name.value.trim() });
    if (error) return toast(error.message);
    await loadProfileAndTeams();
    S.team = S.teams.find((t) => t.id === data) || S.team;
    location.hash = '#/patients';
    await enterTeam(S.team);
    toast(`Đã tạo nhóm ${S.team.name}`);
  },
  async profile(f) {
    const patch = { full_name: f.full_name.value.trim(), title: f.title.value.trim() };
    const { error } = await sb.from('profiles').update(patch).eq('id', S.user.id);
    if (error) return toast(error.message);
    Object.assign(S.profile, patch);
    S.profiles[S.user.id] = { ...(S.profiles[S.user.id] || {}), ...patch, email: S.user.email };
    toast('Đã lưu');
  },
  async 'team-name'(f) {
    const name = f.name.value.trim();
    const { error } = await sb.from('teams').update({ name }).eq('id', S.team.id);
    if (error) return toast(error.message);
    S.team.name = name; renderView(); toast('Đã đổi tên nhóm');
  },
  async doc(f) {
    const ok = await updateDocs([f.dataset.id], {
      exam_date: f.exam_date.value || null, body_part: f.body_part.value.trim() || null,
      summary: f.summary.value.trim() || null, note: f.note.value.trim() || null,
    });
    if (ok) { closeSheet(f.closest('.sheet-wrap')); renderView(); toast('Đã lưu'); }
  },
  async patient(f) {
    const bd = f.birth_date?.value || '';
    const by = f.birth_year.value.trim();
    const row = {
      full_name: f.full_name.value.trim().toLocaleUpperCase('vi'),
      birth_year: bd ? parseInt(bd.slice(0, 4), 10) : by ? parseInt(by, 10) : null,
      gender: f.gender.value || null,
      patient_code: f.patient_code.value.trim() || null,
      diagnosis: f.diagnosis.value.trim() || null,
      history: f.history.value.trim() || null,
      treatment_plan: f.treatment_plan.value.trim() || null,
      notes: f.notes.value.trim() || null,
    };
    const sd = f.surgery_date?.value || '';
    const st = sd ? (f.surgery_time?.value || '') : '';
    if (sd || f.dataset.id) { row.surgery_date = sd || null; row.surgery_time = st || null; }
    if (bd || f.dataset.id) row.birth_date = bd || null;
    const wrap = f.closest('.sheet-wrap');
    // Nếu database chưa có cột ngày sinh (chưa chạy SQL bổ sung) → lưu không kèm ngày sinh
    // Database cũ chưa có cột mới → lưu phần còn lại và báo cần chạy SQL bổ sung
    const OPTIONAL = { birth_date: 'ngày sinh', history: 'bệnh sử', treatment_plan: 'hướng điều trị', surgery_date: 'ngày phẫu thuật', surgery_time: 'giờ phẫu thuật' };
    let noDob = '';
    const save = async (q) => {
      const data = { ...row };
      const dropped = [];
      for (;;) {
        const r = await q(data);
        const col = r.error && Object.keys(OPTIONAL).find((c) => c in data && (r.error.message || '').includes(c));
        if (!col) {
          if (!r.error && dropped.some((c) => row[c])) noDob = ` – CHƯA lưu được ${dropped.map((c) => OPTIONAL[c]).join(', ')}: cần chạy file SQL bổ sung (xem README)`;
          return r;
        }
        delete data[col];
        dropped.push(col);
      }
    };
    if (f.dataset.id) {
      const { data, error } = await save((r) => sb.from('patients').update(r).eq('id', f.dataset.id).select().maybeSingle());
      if (error) return toast(error.message);
      replacePatient(data); closeSheet(wrap); renderView(); toast('Đã lưu hồ sơ' + noDob, noDob ? 6000 : 2600);
      return;
    }
    const dup = findExisting(row)[0];
    if (dup && !confirm(`Đã có hồ sơ ${ptLabel(dup)}${dup.patient_code ? ' – PID ' + dup.patient_code : ''}. Vẫn tạo hồ sơ mới?`)) return;
    const { data, error } = await save((r) => sb.from('patients').insert({ ...r, team_id: S.team.id, created_by: S.user.id }).select().single());
    if (error) return toast(error.message);
    replacePatient(data);
    S.profiles[S.user.id] = S.profiles[S.user.id] || { id: S.user.id, full_name: S.profile.full_name, title: S.profile.title, email: S.user.email };
    const cb = wrap._onCreated;
    closeSheet(wrap);
    toast(`Đã tạo hồ sơ ${data.full_name}${noDob}`, noDob ? 6000 : 2600);
    if (cb) cb(data); else location.hash = '#/p/' + data.id;
    renderView();
  },
};

const changes = {
  'bbhc-tpl': async (el) => {
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    if (!/\.docx$/i.test(file.name)) { toast('Chọn file Word dạng .docx (file .doc cũ: mở bằng Word → Lưu thành .docx)', 4500); return; }
    toast('Đang kiểm tra và lưu mẫu…', 8000);
    const sc = await uploadBbhcTemplate(file);
    toast(`Đã lưu mẫu cho cả nhóm · ${sc.known.length} ô tự điền` +
      (sc.unknown.length ? ` · không nhận ra: ${sc.unknown.map((k) => '{{' + k + '}}').join(', ')}` : ''), 5000);
    await refreshBbhcStatus();
  },
  'rv-more': (el) => { const files = [...(el.files || [])]; el.value = ''; if (files.length) addImages(files); },
  'auto-concl': (el) => LS.set('hoso-auto-concl', el.checked),
  'form-scan': async (el) => {
    const file = el.files?.[0];
    if (!file) return;
    const form = el.closest('.sheet-wrap').querySelector('form[data-form="patient"]');
    const st = form.querySelector('#fs-st');
    const src = URL.createObjectURL(file);
    el.value = '';
    try {
      const { text, fields } = await scanImage(src, (pct, msg) => { st.textContent = msg; });
      st.textContent = '';
      fillPatientForm(form, fields);
      form.querySelector('#scan-box').innerHTML = scanBoxHtml(fields, text, src);
      const dup = findExisting(fields)[0];
      if (dup) st.innerHTML = `<span style="color:var(--warn)">Có thể trùng hồ sơ đã có: <b>${esc(ptLabel(dup))}</b>${dup.patient_code ? ' – PID ' + esc(dup.patient_code) : ''}</span>`;
    } catch (e) {
      st.textContent = 'Lỗi đọc chữ: ' + (e.message || e);
    }
  },
  'df-native': (el) => {
    const t = el.parentElement.querySelector('.df-text');
    if (t) t.value = fmtDMY(el.value);
    if (el.name === 'birth_date' && el.value && el.form?.birth_year) el.form.birth_year.value = el.value.slice(0, 4);
  },
  'df-text': (el) => {
    const n = el.parentElement.querySelector('.df-native');
    const iso = parseDMY(el.value);
    if (iso === null) { toast('Ngày không hợp lệ – nhập dạng 12/11/2026 hoặc 12/Nov/2026'); el.value = fmtDMY(n.value); return; }
    el.value = fmtDMY(iso);
    if (n.value !== iso) { n.value = iso; n.dispatchEvent(new Event('change', { bubbles: true })); }
  },
  'pick-files': (el) => {
    const files = [...(el.files || [])];
    if (!files.length) return;
    const wrap = el.closest('.sheet-wrap');
    const pid = wrap?._pid || '';
    closeSheet(wrap);
    openReview(files, pid);
  },
  'switch-team': async (el) => {
    const t = S.teams.find((x) => x.id === el.value);
    if (!t) return;
    $('#view').innerHTML = '<div class="boot" style="min-height:40vh"><div class="spinner"></div></div>';
    location.hash = '#/patients';
    await enterTeam(t);
    toast(`Đã chuyển sang ${t.name}`);
  },
};
const inputs = {
  'pt-search': (el) => { ptQuery = el.value; renderPatientList(); },
  'pick-search': (el) => renderPickList(el.closest('.sheet-wrap'), el.value),
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  if (el.tagName === 'A' && !el.getAttribute('href')?.startsWith('#/')) e.preventDefault();
  Promise.resolve(fn(el, e)).catch((err) => { console.error(err); toast('Lỗi: ' + (err.message || err)); });
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  if (!syncDateTexts(f)) return;
  const btn = f.querySelector('button:not([type="button"])');
  if (btn) btn.disabled = true;
  Promise.resolve(forms[f.dataset.form]?.(f))
    .catch((err) => { console.error(err); toast('Lỗi: ' + (err.message || err)); })
    .finally(() => { if (btn && btn.isConnected) btn.disabled = false; });
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (el) Promise.resolve(changes[el.dataset.change]?.(el)).catch((err) => toast('Lỗi: ' + (err.message || err)));
});
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-input]');
  if (el) inputs[el.dataset.input]?.(el);
});
document.addEventListener('paste', (e) => {
  const files = imagesFromTransfer(e.clipboardData);
  if (!files.length) return;                       // dán chữ → để trình duyệt xử lý bình thường
  e.preventDefault();
  addImages(files, { pasted: true });
});
let dragDepth = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
document.addEventListener('dragenter', (e) => { if (!hasFiles(e) || !S.team) return; dragDepth++; document.body.classList.add('dropping'); });
document.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) document.body.classList.remove('dropping'); });
document.addEventListener('dragover', (e) => { if (hasFiles(e) && S.team) e.preventDefault(); });
document.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0; document.body.classList.remove('dropping');
  const files = imagesFromTransfer(e.dataTransfer);
  if (files.length) addImages(files); else toast('Chỉ nhận tệp ảnh hoặc video');
});

document.addEventListener('visibilitychange', () => {
  // quay lại app (vd sau khi chia sẻ từ Zalo) → tải lại dữ liệu mới
  if (document.visibilityState === 'visible' && S.team && S.started && !R) {
    loadTeamData().then(renderView).catch(() => {});
  }
});

boot();
