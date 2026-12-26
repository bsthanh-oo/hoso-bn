// =====================================================================
//  ocr.js – đọc chữ trên ảnh NGAY TRÊN MÁY (Tesseract.js, miễn phí,
//  ảnh không gửi đi đâu) và tách Họ tên / Ngày sinh / Giới / PID.
// =====================================================================

const TESS_VER = '7.0.0';
const TESS_JS = `https://cdn.jsdelivr.net/npm/tesseract.js@${TESS_VER}/dist/tesseract.min.js`;
const OCR_MAX_SIDE = 1800;   // thu nhỏ ảnh quá lớn cho nhanh

// ---------------------------------------------------------------------
//  Chuẩn hoá: bỏ dấu + viết hoa, GIỮ được vị trí ký tự gốc
// ---------------------------------------------------------------------
function normMap(s) {
  let out = '';
  const map = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    let n = c === 'đ' ? 'd' : c === 'Đ' ? 'D' : c.normalize('NFD').replace(/[̀-ͯ]/g, '');
    n = n.toUpperCase();
    for (const ch of n) { out += ch; map.push(i); }
  }
  map.push(s.length);
  return { out, map };
}
const norm = (s) => normMap(String(s ?? '')).out.replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/** Tìm nhãn (regex trên chuỗi đã chuẩn hoá) trong dòng; trả về phần chữ GỐC phía sau nhãn */
function afterLabel(line, labelRe) {
  const { out, map } = normMap(line);
  const m = labelRe.exec(out);
  if (!m) return null;
  const endN = m.index + m[0].length;
  return { rest: line.slice(map[endN] ?? line.length), restN: out.slice(endN), labelIdx: m.index };
}

// Nhãn (đã bỏ dấu). OCR hay đọc nhầm O↔0, I↔1↔L nên cho phép vài biến thể.
const H = 'H[O0Q]';
const NAME_STRONG = new RegExp(
  `(?:^|[^A-Z])(?:${H}\\s*(?:VA\\s*)?T[E3]N(?:\\s*(?:NGUOI\\s*BENH|BENH\\s*NHAN|NGUOI\\s*DUOC\\s*KHAM|BN|NB))?` +
  `|T[E3]N\\s*(?:NGUOI\\s*BENH|BENH\\s*NHAN|BN|NB)|PATIENT'?S?\\s*NAME|FULL\\s*NAME)\\s*[:;.\\-]?\\s*`);
const NAME_WEAK = /(?:^|[^A-Z])(?:NGUOI\s*BENH|BENH\s*NHAN|PATIENT|NAME|BN)\s*[:;]\s*/;   // bắt buộc có dấu ":"
const NAME_STOP = /\s(?:NAM\s*SINH|NGAY\s*(?:THANG\s*NAM\s*)?SINH|SINH\s*NGAY|SINH\s*NAM|TUOI|GIOI(?:\s*TINH)?|PHAI|SEX|AGE|DOB|D\s*O\s*B|P[I1L]D|ID\b|MA\s|SO\s|DIA\s*CHI|DOI\s*TUONG|KHOA|BUONG|GIUONG|SDT|DIEN\s*THOAI|CCCD|CMND|BHYT|DAN\s*TOC|NGHE\s*NGHIEP|QUOC\s*TICH|CHAN\s*DOAN)\b|[0-9:|;(\[]/;
const NOT_NAME = /\b(?:PHIEU|KET\s*QUA|BENH\s*VIEN|KHOA|CHAN\s*DOAN|HOI\s*CHAN|GIAY|SO\s*Y\s*TE|TRUNG\s*TAM|BAC\s*SI|DIEU\s*DUONG|CHUP|CONG\s*HUONG|CAT\s*LOP|SIEU\s*AM|X\s*QUANG|THONG\s*TIN)\b/;

const DOB_FULL = /(?:NGAY\s*(?:THANG\s*NAM\s*)?SINH|SINH\s*NGAY|D\s*\.?\s*O\s*\.?\s*B|DATE\s*OF\s*BIRTH|BIRTH\s*DATE|N\s*\.?\s*SINH|\bNS)\s*[:.]?\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4})/;
const DOB_WORDS = /SINH\s*(?:NGAY)?\s*:?\s*(\d{1,2})\s*THANG\s*(\d{1,2})\s*NAM\s*(\d{4})/;
const DOB_YEAR = /(?:NAM\s*SINH|NAM\s*S\b|YEAR\s*OF\s*BIRTH|\bNS|SINH\s*NAM)\s*[:.]?\s*(\d{4})\b/;
const DOB_YEAR_ONLY = /(?:NGAY\s*SINH|DOB|D\s*O\s*B)\s*[:.]?\s*(\d{4})\b/;
const AGE = /\bTUOI\s*[:.]?\s*(\d{1,3})\b|\b(\d{1,3})\s*TUOI\b|\bAGE\s*[:.]?\s*(\d{1,3})\b/;
const GENDER = /(?:GIOI\s*(?:TINH)?|PHAI|SEX)\s*[:.]?\s*(NAM|NU|MALE|FEMALE|M|F)\b/;
const PID = /(?:P[I1L]D|MA\s*(?:SO\s*)?(?:BN|NB|BENH\s*NHAN|NGUOI\s*BENH|Y\s*TE|HO\s*SO|HS|BA|BENH\s*AN|LUU\s*TRU|KCB)|SO\s*(?:HO\s*SO|BA|BENH\s*AN|LUU\s*TRU)|PATIENT\s*ID|MRN|\bID\s*(?:BN|NB)?)\s*[:.#]?\s*([A-Z0-9][A-Z0-9.\-\/]{3,24})/;

function validDate(d, m, y) {
  const now = new Date();
  if (y < 1900 || y > now.getFullYear() || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Làm sạch phần chữ sau nhãn Họ tên → tên viết HOA, hoặc null */
function cleanName(raw) {
  if (!raw) return null;
  const { out, map } = normMap(raw);
  const stop = NAME_STOP.exec(' ' + out);
  let s = stop ? raw.slice(0, map[Math.max(0, stop.index - 1)] ?? raw.length) : raw;
  s = s.replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  let words = s.split(' ').filter((w) => w.length <= 9);
  // bỏ chữ cái lẻ ở cuối (vd "AN l") và nhãn giới tính dính sau tên khi không có chữ "Giới"
  while (words.length > 2 && words[words.length - 1].length === 1) words.pop();
  if (words.length > 6) words = words.slice(0, 5);
  if (words.length < 2) return null;
  const name = words.join(' ').toLocaleUpperCase('vi');
  const n = norm(name);
  if (NOT_NAME.test(n)) return null;
  if (!/[AEIOUY]/.test(n.replace(/\s/g, ''))) return null;
  return name;
}

/**
 * Tách thông tin bệnh nhân từ chữ OCR.
 * @returns {{full_name, birth_date, birth_year, age, gender, patient_code}}
 */
export function parsePatientText(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const r = { full_name: null, birth_date: null, birth_year: null, age: null, gender: null, patient_code: null };

  // Họ tên: ưu tiên nhãn "Họ (và) tên…", sau đó nhãn yếu có dấu ":"
  for (const re of [NAME_STRONG, NAME_WEAK]) {
    for (let i = 0; i < lines.length && !r.full_name; i++) {
      const a = afterLabel(lines[i], re);
      if (!a) continue;
      let name = cleanName(a.rest);
      if (!name && !a.rest.replace(/[^\p{L}]/gu, '') && lines[i + 1]) name = cleanName(lines[i + 1]); // tên ở dòng dưới
      if (name) r.full_name = name;
    }
    if (r.full_name) break;
  }

  for (const line of lines) {
    const n = normMap(line).out;
    if (!r.birth_date) {
      const m = DOB_FULL.exec(n) || DOB_WORDS.exec(n);
      if (m) {
        const d = validDate(+m[1], +m[2], +m[3]);
        if (d) { r.birth_date = d; r.birth_year = +m[3]; }
      }
    }
    if (!r.birth_year) {
      const m = DOB_YEAR.exec(n) || DOB_YEAR_ONLY.exec(n);
      if (m && +m[1] >= 1900 && +m[1] <= new Date().getFullYear()) r.birth_year = +m[1];
    }
    if (r.age == null) {
      const m = AGE.exec(n);
      if (m) { const a = +(m[1] || m[2] || m[3]); if (a >= 0 && a <= 120) r.age = a; }
    }
    if (!r.gender) {
      const m = GENDER.exec(n);
      if (m) r.gender = /^(NAM|MALE|M)$/.test(m[1]) ? 'Nam' : 'Nữ';
    }
    if (!r.patient_code) {
      const m = PID.exec(n);
      if (m) {
        const code = m[1].replace(/[.\-\/]+$/, '');
        if (/\d/.test(code) && code.replace(/\D/g, '').length >= 3) r.patient_code = code;
      }
    }
  }
  // Ảnh phim: tên in góc, không có nhãn → dòng toàn chữ (2–5 từ) đứng sát dòng ID / ngày sinh
  if (!r.full_name) {
    const near = new Set();
    lines.forEach((line, i) => {
      const n = normMap(line).out;
      if (PID.test(n) || DOB_FULL.test(n) || DOB_YEAR.test(n) || /\bDOB\b/.test(n)) for (let k = i - 2; k <= i + 2; k++) near.add(k);
    });
    for (const i of [...near].sort((a, b) => a - b)) {
      const line = lines[i];
      if (!line || /[0-9:]/.test(line)) continue;
      const words = line.replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/);
      if (words.length < 2 || words.length > 5 || line !== line.toLocaleUpperCase('vi')) continue;
      const name = cleanName(line);
      if (name && !/\b(?:T1|T2|STIR|COR|SAG|AX|FS|MRI|CT)\b/.test(norm(line))) { r.full_name = name; r.name_guessed = true; break; }
    }
  }
  // "Họ tên: ... Nam" không có chữ "Giới": lấy giới tính đứng riêng cuối dòng tên
  if (!r.gender) {
    for (const line of lines) {
      const n = normMap(line).out;
      if (NAME_STRONG.test(n) || DOB_YEAR.test(n) || AGE.test(n)) {
        const m = /\s(NAM|NU)\s*$/.exec(n);
        if (m && (!r.full_name || !norm(r.full_name).endsWith(m[1]))) { r.gender = m[1] === 'NAM' ? 'Nam' : 'Nữ'; break; }
      }
    }
  }
  return r;
}

// ---------------------------------------------------------------------
//  Tách đoạn "KẾT LUẬN" trên phiếu kết quả / GPB / biên bản hội chẩn
// ---------------------------------------------------------------------
// Nhãn ở đầu dòng (có thể đánh số "4." / "IV."), hoặc ở giữa dòng nhưng có dấu ":"
const CONCL_HEAD = /^(?:[IVX0-9]{1,4}\s*[.)\-:]\s*)?(?:\*\s*)?(?:KET\s*LUAN|CONCLUSIONS?|IMPRESSIONS?)\b/;
const CONCL_ANY = /(?:KET\s*LUAN|CONCLUSIONS?|IMPRESSIONS?)\b[^:：]{0,45}[:：]/g;
const CONCL_TAIL = /^(?:\s*(?:HOI\s*CHAN|CHUNG|CUOI\s*CUNG|CUA\s*HOI\s*DONG|CHAN\s*DOAN|GIAI\s*PHAU\s*BENH|GPB|MO\s*BENH\s*HOC))*\s*(?:\([^)]{0,60}\))?\s*[:：.\-–]*\s*/;
const CONCL_STOP = new RegExp([
  '^(?:DE\\s*NGHI|KIEN\\s*NGHI|Y\\s*KIEN|LOI\\s*DAN|HUONG\\s*(?:DIEU\\s*TRI|XU\\s*TRI|XU\\s*LY)|XU\\s*TRI|CHI\\s*DINH|RECOMMEND)',
  '^(?:BAC\\s*S[IY]|BS\\b|THS\\b|TS\\b|PGS\\b|GS\\b|KTV|KY\\s*THUAT\\s*VIEN|NGUOI\\s*(?:DOC|THUC\\s*HIEN|KY|LAP|VIET|BAO\\s*CAO)|TRUONG\\s*(?:KHOA|PHONG)|THU\\s*KY|CHU\\s*(?:TRI|TOA|TICH)|KY\\s*(?:TEN|DUYET)|XAC\\s*NHAN|DUYET)',
  '^NGAY\\s*(?:\\d|\\.|…|THANG)', '^[A-Z ]{2,30},\\s*NGAY\\b', '^(?:GIO|THOI\\s*GIAN)\\s*(?:KY|IN|TRA)', '^TRANG\\s*\\d',
].join('|'));
const DOTS_ONLY = /^[\s.…_\-–—=*|:]+$/;

/** Trả về đoạn kết luận (đã làm sạch, ≤ 700 ký tự) hoặc null */
export function extractConclusion(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/[|]/g, ' ').replace(/\s+/g, ' ').trim());
  let best = null;
  for (let i = 0; i < lines.length; i++) {
    const { out, map } = normMap(lines[i]);
    let start = -1;
    const head = CONCL_HEAD.exec(out);
    if (head) start = head.index + head[0].length;
    else {
      let m, last = null;
      CONCL_ANY.lastIndex = 0;
      while ((m = CONCL_ANY.exec(out))) last = m;
      if (last) start = last.index + last[0].length - 1;   // ngay trước dấu ":"
    }
    if (start < 0) continue;
    // phần còn lại của dòng nhãn, bỏ đuôi "hội chẩn / (chẩn đoán GPB)" và dấu ":"
    const restN = out.slice(start);
    const tail = CONCL_TAIL.exec(restN);
    const cut = start + (tail ? tail[0].length : 0);
    const parts = [lines[i].slice(map[cut] ?? lines[i].length).trim()];
    for (let k = i + 1; k < lines.length && parts.join(' ').length < 700; k++) {
      const ln = lines[k];
      if (!ln) { if (parts.join('').trim()) break; else continue; }
      const n = normMap(ln).out.trim();
      if (DOTS_ONLY.test(ln)) { if (parts.join('').trim()) break; else continue; }
      if (CONCL_STOP.test(n) || CONCL_HEAD.test(n)) break;
      parts.push(ln);
    }
    // nối các dòng bị ngắt; giữ xuống dòng trước gạch đầu dòng / đánh số
    let val = '';
    for (const p of parts) {
      if (!p) continue;
      if (!val) val = p;
      else if (/^(?:[-+•*–]|\d{1,2}[.)])\s*/.test(p)) val += '\n' + p;
      else val += ' ' + p;
    }
    val = val.replace(/\.{3,}|…+|_{3,}/g, ' ').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim()
      .replace(/^[:：.\s]+/, '').trim();
    if (!/\n[-+•*–]/.test(val)) val = val.replace(/^[-–]\s*/, '');   // 1 ý: bỏ gạch đầu; nhiều ý: giữ dạng danh sách
    if (val.length > 700) val = val.slice(0, 700).replace(/\s+\S*$/, '') + '…';
    if (val.replace(/[^\p{L}]/gu, '').length >= 4) best = val;     // nhiều chỗ "Kết luận" → lấy chỗ sau cùng
  }
  return best;
}

// ---------------------------------------------------------------------
//  Ngày chụp / ngày kết quả trên ảnh
//  Chỉ nhận ngày từ năm 2018 đến hôm nay; bỏ ngày đứng sau nhãn "ngày sinh",
//  ngày của thẻ BHYT. Ưu tiên: ngày có nhãn chụp/thực hiện/KQ  >  "ngày .. tháng .. năm .." (ngày ký)  >  ngày khác.
// ---------------------------------------------------------------------
export const MIN_EXAM_YEAR = 2018;
const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, SEPT: 9, OCT: 10, NOV: 11, DEC: 12 };
const BIRTH_LBL = /(?:NGAY\s*(?:THANG\s*NAM\s*)?SINH|SINH\s*NGAY|SINH\s*NAM|NAM\s*SINH|\bDOB\b|D\s*\.\s*O\s*\.\s*B|BIRTH|\bN\s*\.?\s*SINH|\bNS\s*:)[^0-9]{0,6}$/;
const EXAM_LBL = /(?:CHUP|THUC\s*HIEN|NGAY\s*LAM|KHAM|DOC\s*(?:KET\s*QUA|PHIM)|TRA\s*(?:KET\s*QUA|KQ)|KET\s*QUA|\bKQ\b|HOI\s*CHAN|LAY\s*MAU|NHAN\s*(?:MAU|BENH\s*PHAM|MAU)|SINH\s*THIET|PHAU\s*THUAT|XET\s*NGHIEM|STUDY|EXAM|ACQ|SCAN|REPORT|DATE)[^0-9]{0,22}$/;
const BAD_LINE = /BHYT|BAO\s*HIEM|GIA\s*TRI\s*(?:SU\s*DUNG|TU)|HAN\s*(?:THE|SU\s*DUNG)|HIEU\s*LUC|CAP\s*NGAY|NGAY\s*CAP|CCCD|CMND|HO\s*CHIEU/;

function isoIfValid(d, m, y, today) {
  if (y < 100) y += 2000;
  if (y < MIN_EXAM_YEAR || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  if (dt.getTime() > today.getTime() + 36 * 3600 * 1000) return null;     // không nhận ngày tương lai
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Tìm ngày chụp / ngày kết quả. @returns 'YYYY-MM-DD' hoặc null */
export function extractExamDate(text, today = new Date()) {
  const cands = [];
  const lines = String(text || '').split(/\r?\n/);
  lines.forEach((raw, li) => {
    const n = normMap(raw).out;
    if (BAD_LINE.test(n)) return;
    const add = (idx, iso, base) => {
      if (!iso) return;
      const before = n.slice(Math.max(0, idx - 40), idx);
      if (BIRTH_LBL.test(before)) return;                                  // ngày sinh → bỏ
      let score = base;
      if (EXAM_LBL.test(before)) score = 3;
      cands.push({ iso, score, li });
    };
    let m;
    // "ngày 12 tháng 11 năm 2026"
    const reWords = /NGAY\s*(\d{1,2})\s*THANG\s*(\d{1,2})\s*NAM\s*(\d{4})/g;
    while ((m = reWords.exec(n))) add(m.index, isoIfValid(+m[1], +m[2], +m[3], today), 2);
    // 12/11/2026 · 12-11-2026 · 12.11.2026 · 12/11/26
    const reDMY = /(?<![\d/.\-])(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4}|\d{2})(?![\d/.\-])/g;
    while ((m = reDMY.exec(n))) add(m.index, isoIfValid(+m[1], +m[2], +m[3], today), 1);
    // 2026-11-12 · 2026/11/12
    const reYMD = /(?<![\d/.\-])(20\d{2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?![\d/.\-])/g;
    while ((m = reYMD.exec(n))) add(m.index, isoIfValid(+m[3], +m[2], +m[1], today), 1);
    // 12-Nov-2026 · 12 NOV 2026 · Nov 12, 2026
    const reMon = /(?<!\d)(\d{1,2})[\s\-\/.]*(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEPT?|OCT|NOV|DEC)[A-Z]*[\s\-\/.,]*(\d{4})/g;
    while ((m = reMon.exec(n))) add(m.index, isoIfValid(+m[1], MON[m[2]], +m[3], today), 1);
    const reMon2 = /(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEPT?|OCT|NOV|DEC)[A-Z]*\s+(\d{1,2}),?\s+(\d{4})/g;
    while ((m = reMon2.exec(n))) add(m.index, isoIfValid(+m[2], MON[m[1]], +m[3], today), 1);
    // dạng DICOM 20261112 (đúng 8 số, bắt đầu bằng 20)
    const reCompact = /(?<!\d)(20\d{2})(\d{2})(\d{2})(?!\d)/g;
    while ((m = reCompact.exec(n))) add(m.index, isoIfValid(+m[3], +m[2], +m[1], today), 1);
  });
  if (!cands.length) return null;
  cands.sort((a, b) => b.score - a.score || b.iso.localeCompare(a.iso));   // điểm cao nhất; bằng điểm → ngày muộn nhất
  return cands[0].iso;
}

// ---------------------------------------------------------------------
//  Đọc chữ bằng Tesseract.js (tải thư viện + dữ liệu tiếng Việt lần đầu,
//  sau đó trình duyệt tự lưu lại)
// ---------------------------------------------------------------------
let workerP = null;
let idleTimer = null;
let onProg = null;

function loadScript(src) {
  return new Promise((res, rej) => {
    if (window.Tesseract) return res();
    const s = document.createElement('script');
    s.src = src; s.onload = res;
    s.onerror = () => rej(new Error('Không tải được công cụ đọc chữ (kiểm tra mạng)'));
    document.head.appendChild(s);
  });
}
async function getWorker() {
  if (!workerP) {
    workerP = (async () => {
      await loadScript(TESS_JS);
      return window.Tesseract.createWorker('vie', 1, {
        logger: (m) => onProg?.(m),
        errorHandler: (e) => console.warn('OCR', e),
      });
    })().catch((e) => { workerP = null; throw e; });
  }
  return workerP;
}
function scheduleIdle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => {
    const p = workerP; workerP = null;
    try { (await p)?.terminate(); } catch { /* bỏ qua */ }
  }, 3 * 60 * 1000);
}

async function loadImg(src) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  return img;
}

/** Vẽ ảnh lên canvas theo tỉ lệ `s`, chuyển xám + kéo giãn độ tương phản (ảnh chụp phiếu thường xám, nhạt) */
function toCanvas(img, s) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  try {
    const id = ctx.getImageData(0, 0, c.width, c.height), px = id.data, n = px.length / 4;
    const gray = new Uint8Array(n), hist = new Uint32Array(256);
    for (let i = 0, j = 0; j < n; i += 4, j++) { const g = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8; gray[j] = g; hist[g]++; }
    // mức 1% tối nhất → đen, 1% sáng nhất → trắng
    let lo = 0, hi = 255, acc = 0;
    while (lo < 255 && (acc += hist[lo]) < n * 0.01) lo++;
    acc = 0;
    while (hi > 0 && (acc += hist[hi]) < n * 0.01) hi--;
    if (hi - lo < 40) { lo = 0; hi = 255; }                 // ảnh gần như một màu: để nguyên
    const k = 255 / (hi - lo);
    for (let i = 0, j = 0; j < n; i += 4, j++) {
      const v = Math.max(0, Math.min(255, (gray[j] - lo) * k));
      px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
  } catch { /* trình duyệt chặn đọc điểm ảnh: dùng ảnh màu */ }
  return c;
}

/** Dòng chữ (kèm khung) có nhãn "Kết luận" – lấy dòng sau cùng, như extractConclusion */
function conclLine(blocks) {
  let hit = null;
  for (const b of blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
    const n = normMap(String(l.text || '').trim()).out;
    CONCL_ANY.lastIndex = 0;
    if (CONCL_HEAD.test(n) || CONCL_ANY.test(n)) hit = l;
  }
  CONCL_ANY.lastIndex = 0;
  return hit;
}

const ZOOM_LINE_PX = 42;        // chiều cao dòng chữ mong muốn khi đọc lại vùng kết luận
const ZOOM_MAX_SIDE = 4200;     // giới hạn bộ nhớ trên điện thoại

/**
 * Lần đọc thứ 2: phóng to riêng vùng từ dòng "Kết luận" xuống hết ảnh rồi đọc lại.
 * Chữ nhỏ trên ảnh chụp phiếu kết quả đọc đúng hơn nhiều khi được phóng to.
 */
async function rereadConclusion(worker, img, s1, line, rotateRadians) {
  const lh = Math.max(1, line.bbox.y1 - line.bbox.y0);
  const natMax = Math.max(img.naturalWidth, img.naturalHeight);
  const s2 = Math.min(s1 * Math.min(3, ZOOM_LINE_PX / lh), ZOOM_MAX_SIDE / natMax);
  if (s2 < s1 * 1.25) return null;                         // chữ đã đủ to: không cần đọc lại
  const c = toCanvas(img, s2), f = s2 / s1;
  const top = Math.max(0, Math.floor((line.bbox.y0 - lh * 0.6) * f));
  const rect = { left: 0, top, width: c.width, height: c.height - top };
  if (rect.height < 20) return null;
  const { data } = await worker.recognize(c, { rectangle: rect, rotateRadians: rotateRadians || 0 });
  return extractConclusion(data.text || '');
}

/**
 * Đọc chữ trên ảnh (URL / blob URL). onProgress(phần trăm 0–100, mô tả).
 * Các lần gọi được xếp hàng, chạy lần lượt (an toàn khi vừa đọc nền vừa quét).
 * @returns {Promise<{text: string, fields: object, conclusion: string|null, examDate: string|null}>}
 */
let queue = Promise.resolve();
export function scanImage(src, onProgress = () => {}) {
  const run = queue.then(() => scanOne(src, onProgress));
  queue = run.catch(() => {});
  return run;
}
/** Đổi trạng thái của Tesseract thành (phần trăm, mô tả) */
function progressTo(onProgress) {
  return (m) => {
    const p = Math.round((m.progress || 0) * 100);
    if (m.status === 'recognizing text') onProgress(p, `Đang đọc chữ… ${p}%`);
    else if (/load|initializ/i.test(m.status || '')) onProgress(null, 'Đang chuẩn bị công cụ đọc chữ (lần đầu ~5 MB)…');
  };
}
async function scanOne(src, onProgress) {
  onProg = progressTo(onProgress);
  onProgress(null, 'Đang chuẩn bị…');
  try {
    const worker = await getWorker();
    const img = await loadImg(src);
    const s1 = Math.min(1, OCR_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    // rotateAuto: tự chỉnh ảnh chụp hơi nghiêng
    const { data } = await worker.recognize(toCanvas(img, s1), { rotateAuto: true }, { text: true, blocks: true });
    const text = data.text || '';
    let conclusion = extractConclusion(text);
    const line = conclLine(data.blocks);
    if (line) {
      try {
        onProgress(null, 'Đang phóng to vùng “Kết luận” để đọc lại…');
        const c2 = await rereadConclusion(worker, img, s1, line, data.rotateRadians);
        if (c2) conclusion = c2;
      } catch (e) { console.warn('OCR lần 2', e); }
    }
    return { text, fields: parsePatientText(text), conclusion, examDate: extractExamDate(text) };
  } finally {
    scheduleIdle();
    onProg = null;
  }
}

/**
 * Đọc chữ kèm VỊ TRÍ từng dòng, để hiện khung chọn chữ ngay trên ảnh (màn "Chọn chữ").
 * Toạ độ là tỉ lệ 0–1 so với ảnh; angle (radian) là độ nghiêng của dòng chữ trên ảnh.
 * @returns {Promise<{lines: {text: string, cx: number, cy: number, w: number, h: number, isConcl: boolean}[], angle: number}>}
 */
export function readLines(src, onProgress = () => {}) {
  const run = queue.then(() => linesOne(src, onProgress));
  queue = run.catch(() => {});
  return run;
}
async function linesOne(src, onProgress) {
  onProg = progressTo(onProgress);
  onProgress(null, 'Đang chuẩn bị…');
  try {
    const worker = await getWorker();
    const img = await loadImg(src);
    const s = Math.min(1, OCR_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = toCanvas(img, s);
    const { data } = await worker.recognize(c, { rotateAuto: true }, { text: true, blocks: true });
    // rotateAuto xoay ảnh quanh tâm trước khi đọc → khung trả về theo ảnh ĐÃ xoay; xoay ngược lại để khớp ảnh gốc
    const a = data.rotateRadians || 0, cos = Math.cos(a), sin = Math.sin(a);
    const W = c.width, H = c.height;
    const lines = [];
    for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
      const text = String(l.text || '').replace(/\s+/g, ' ').trim();
      if (l.confidence < 30 || text.replace(/[^\p{L}\p{N}]/gu, '').length < 2) continue;   // vệt bẩn, đường kẻ
      const { x0, y0, x1, y1 } = l.bbox;
      const dx = (x0 + x1) / 2 - W / 2, dy = (y0 + y1) / 2 - H / 2;
      lines.push({
        text, isConcl: CONCL_HEAD.test(normMap(text).out),
        cx: 0.5 + (dx * cos + dy * sin) / W, cy: 0.5 + (dy * cos - dx * sin) / H,
        w: (x1 - x0) / W, h: (y1 - y0) / H,
      });
    }
    return { lines, angle: -a };
  } finally {
    scheduleIdle();
    onProg = null;
  }
}
