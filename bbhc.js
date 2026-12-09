// =====================================================================
//  Điền mẫu Word (.docx): thay các ô {{TEN_O}} bằng dữ liệu hồ sơ BN.
//  Dùng chung cho trình duyệt (app) và Node (kiểm thử).
// =====================================================================

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const DOTS = '…………………';
const PH = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

/** Các ô app tự điền (ghi trong mẫu dạng {{HO_TEN}}) */
export const FIELDS = [
  ['HO_TEN', 'Họ tên bệnh nhân'],
  ['PID', 'Mã BN / PID'],
  ['NGAY_SINH', 'Ngày sinh (hoặc năm sinh)'],
  ['TUOI', 'Tuổi tại ngày hội chẩn'],
  ['GIOI_TINH', 'Giới tính'],
  ['BENH_SU', 'Bệnh sử (mỗi dòng 1 đoạn)'],
  ['CAN_LAM_SANG', '“Cận lâm sàng:” + kết luận từng ảnh, theo ngày chụp'],
  ['CHAN_DOAN', 'Chẩn đoán'],
  ['GIAI_PHAU_BENH', 'Kết luận các ảnh Giải phẫu bệnh'],
  ['KE_HOACH', 'Hướng điều trị (mỗi dòng 1 đoạn)'],
  ['GHI_CHU', 'Ghi chú của hồ sơ'],
  ['BS_DE_XUAT', 'Người xuất biên bản (chức danh + họ tên)'],
  ['NGAY', 'Ngày hội chẩn (2 số)'], ['THANG', 'Tháng'], ['NAM', 'Năm'],
  ['NGAY_HOI_CHAN', 'Ngày hội chẩn dd/mm/yyyy'],
];
/** Ô để trống thì xoá hẳn đoạn (thay vì in dấu chấm) */
const REMOVE_IF_EMPTY = new Set(['CAN_LAM_SANG', 'GHI_CHU']);

const clean = (s) => String(s ?? '').replace(/\t/g, ' ').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');
/** Giá trị → danh sách dòng [{t, b}] (bỏ dòng trống đầu/cuối) */
function toLines(v) {
  const arr = Array.isArray(v) ? v : String(v ?? '').split(/\r?\n/);
  const out = arr.map((x) => (typeof x === 'object' && x ? { t: clean(x.t).trimEnd(), b: !!x.b } : { t: clean(x).trimEnd(), b: false }));
  while (out.length && !out[0].t.trim()) out.shift();
  while (out.length && !out[out.length - 1].t.trim()) out.pop();
  return out;
}
/** Gộp nhiều dòng thành 1 dòng (cho ô nằm giữa câu) */
export function flatten(v) {
  const parts = toLines(v).map((l) => l.t.trim().replace(/^[-–•*+]\s*/, '')).filter(Boolean);
  const lower = (s) => s[0] !== s[0].toLocaleUpperCase('vi') && s[0] === s[0].toLocaleLowerCase('vi');
  // dòng trước hết câu / có dấu phẩy, hoặc dòng sau viết thường (câu bị xuống dòng) → nối bằng dấu cách; còn lại → "; "
  return parts.reduce((acc, s) => (!acc ? s : acc + (/[.;:!?,]$/.test(acc) || lower(s) ? ' ' : '; ') + s), '');
}

const isW = (n, name) => n && n.nodeType === 1 && n.localName === name && n.namespaceURI === W;
function ownerPara(n) { let x = n.parentNode; while (x && !isW(x, 'p')) x = x.parentNode; return x; }
function ownTexts(p) { return [...p.getElementsByTagNameNS(W, 't')].filter((t) => ownerPara(t) === p); }
function setText(t, s) {
  t.textContent = s;
  if (/^\s|\s$|\s\s/.test(s)) t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
}
function makeBold(t) {
  const r = t.parentNode;
  if (!isW(r, 'r')) return;
  const doc = r.ownerDocument;
  let rPr = [...r.childNodes].find((c) => isW(c, 'rPr'));
  if (!rPr) { rPr = doc.createElementNS(W, 'w:rPr'); r.insertBefore(rPr, r.firstChild); }
  const old = [...rPr.childNodes].find((c) => isW(c, 'b'));
  if (old) { old.removeAttributeNS(W, 'val'); old.removeAttribute('w:val'); return; }
  const b = doc.createElementNS(W, 'w:b');
  const after = [...rPr.childNodes].find((c) => c.nodeType === 1 && !['rStyle', 'rFonts'].includes(c.localName));
  rPr.insertBefore(b, after || null);
}

/** Điền 1 đoạn văn. Trả về số ô đã thay. */
function fillPara(p, values) {
  const ts = ownTexts(p);
  if (!ts.length) return 0;
  const full = ts.map((t) => t.textContent).join('');
  if (!full.includes('{{')) return 0;

  // Ô đứng 1 mình trong đoạn → mỗi dòng giá trị thành 1 đoạn riêng (giữ nguyên định dạng đoạn)
  const solo = full.trim().match(/^\{\{\s*([A-Za-z0-9_]+)\s*\}\}$/);
  if (solo) {
    const key = solo[1].toUpperCase();
    if (!(key in values)) return 0;
    const lines = toLines(values[key]);
    if (!lines.length && REMOVE_IF_EMPTY.has(key)) { p.parentNode.removeChild(p); return 1; }
    const list = lines.length ? lines : [{ t: DOTS, b: false }];
    for (const ln of list) {
      const q = p.cloneNode(true);
      const qt = ownTexts(q);
      qt.forEach((t, i) => setText(t, i === 0 ? ln.t : ''));
      if (ln.b) makeBold(qt[0]);
      p.parentNode.insertBefore(q, p);
    }
    p.parentNode.removeChild(p);
    return 1;
  }

  // Ô nằm trong câu (có thể bị Word cắt qua nhiều đoạn chữ) → thay tại chỗ.
  //  - Ô ở cuối dòng (vd "Kế hoạch điều trị: {{KE_HOACH}}") mà dữ liệu nhiều dòng → mỗi dòng xuống dòng ngay dưới nhãn
  //  - Ô giữa câu → nhiều dòng gộp thành 1 dòng
  let pos = 0;
  const segs = ts.map((t) => { const s = { t, start: pos, text: t.textContent }; pos += s.text.length; return s; });
  const hits = [...full.matchAll(PH)].filter((m) => m[1].toUpperCase() in values).reverse();
  const breaks = [];
  for (const m of hits) {
    const a = m.index, b = a + m[0].length;
    const key = m[1].toUpperCase();
    const lines = toLines(values[key]);
    const multi = lines.length > 1 && !full.slice(b).trim();
    const val = multi ? '' : flatten(values[key]) || DOTS;
    const i = segs.findIndex((s) => a >= s.start && a < s.start + s.text.length);
    const j = segs.findIndex((s) => b > s.start && b <= s.start + s.text.length);
    if (i < 0 || j < 0) continue;
    if (i === j) {
      const s = segs[i];
      s.text = s.text.slice(0, a - s.start) + val + s.text.slice(b - s.start);
    } else {
      segs[i].text = segs[i].text.slice(0, a - segs[i].start) + val;
      for (let k = i + 1; k < j; k++) segs[k].text = '';
      segs[j].text = segs[j].text.slice(b - segs[j].start);
    }
    if (multi) breaks.push({ t: segs[i].t, lines });
  }
  segs.forEach((s) => { if (s.text !== s.t.textContent) setText(s.t, s.text); });
  for (const { t, lines } of breaks) addLineBreaks(p, t, lines);
  return hits.length;
}
/** Sau đoạn chữ t: thêm mỗi dòng 1 lần xuống dòng (Shift+Enter), cùng định dạng chữ với ô */
function addLineBreaks(p, t, lines) {
  const doc = p.ownerDocument;
  const run = t.parentNode;
  const rPr = [...run.childNodes].find((c) => isW(c, 'rPr'));
  let after = run;
  for (const ln of lines) {
    const r = doc.createElementNS(W, 'w:r');
    if (rPr) r.appendChild(rPr.cloneNode(true));
    r.appendChild(doc.createElementNS(W, 'w:br'));
    const nt = doc.createElementNS(W, 'w:t');
    r.appendChild(nt);
    setText(nt, ln.t);
    if (ln.b) makeBold(nt);
    run.parentNode.insertBefore(r, after.nextSibling);
    after = r;
  }
  // Đoạn căn đều 2 bên: Word kéo giãn dòng kết thúc bằng Shift+Enter → chuyển sang căn trái
  const pPr = [...p.childNodes].find((c) => isW(c, 'pPr'));
  const jc = pPr && [...pPr.childNodes].find((c) => isW(c, 'jc'));
  if (jc && /^(both|distribute)$/.test(jc.getAttributeNS(W, 'val') || jc.getAttribute('w:val'))) jc.setAttributeNS(W, 'w:val', 'left');
}

function parse(xml, env) {
  const doc = new env.DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('File mẫu Word bị lỗi cấu trúc');
  return doc;
}
const serialize = (doc, env) => {
  const s = new env.XMLSerializer().serializeToString(doc);
  return s.startsWith('<?xml') ? s : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + s;
};
const partsOf = (zip) => Object.keys(zip.files).filter((n) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(n));

/** Đọc mẫu: trả về danh sách ô {{...}} tìm thấy (đã gộp chữ bị cắt qua nhiều đoạn) */
export async function scanDocx(input, env = globalThis) {
  const zip = await env.JSZip.loadAsync(input);
  if (!zip.file('word/document.xml')) throw new Error('Đây không phải file Word (.docx)');
  const found = new Set();
  for (const name of partsOf(zip)) {
    const doc = parse(await zip.file(name).async('string'), env);
    for (const p of [...doc.getElementsByTagNameNS(W, 'p')]) {
      const full = ownTexts(p).map((t) => t.textContent).join('');
      for (const m of full.matchAll(PH)) found.add(m[1].toUpperCase());
    }
  }
  const known = new Set(FIELDS.map(([k]) => k));
  return { known: [...found].filter((k) => known.has(k)), unknown: [...found].filter((k) => !known.has(k)) };
}

/** Điền mẫu → Blob (trình duyệt) hoặc Uint8Array (Node) */
export async function fillDocx(input, values, env = globalThis) {
  const zip = await env.JSZip.loadAsync(input);
  if (!zip.file('word/document.xml')) throw new Error('Đây không phải file Word (.docx)');
  let count = 0;
  for (const name of partsOf(zip)) {
    const doc = parse(await zip.file(name).async('string'), env);
    for (const p of [...doc.getElementsByTagNameNS(W, 'p')]) if (p.parentNode) count += fillPara(p, values);
    zip.file(name, serialize(doc, env), { createFolders: false });
  }
  const type = typeof Blob !== 'undefined' && env.Blob !== null ? 'blob' : 'uint8array';
  const out = await zip.generateAsync({ type, mimeType: DOCX_MIME, compression: 'DEFLATE' });
  return { out, count };
}
