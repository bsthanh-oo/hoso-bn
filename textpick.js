// =====================================================================
//  textpick.js – màn "Chọn chữ": chọn chữ ngay trên ảnh rồi sao chép
//  hoặc đưa vào ô Kết luận. Có 2 cách, đều chạy trên máy:
//   • "Chữ của máy": Live Text của Apple – nhấn giữ vào chữ trên ảnh.
//   • "App đọc": Tesseract khoanh từng dòng, chạm dòng nào lấy dòng đó.
// =====================================================================
import { readLines } from './ocr.js';

const MODE_KEY = 'hoso-pick-mode';           // cách chọn chữ lần trước: 'live' | 'app'
const BULLET = /^(?:[-+•*–]|\d{1,2}[.)])\s*/;
/** Live Text có trên Safari / WebKit của iPhone, iPad, Mac; trình duyệt khác thì không */
const HAS_LIVE = /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (/Mac/.test(navigator.platform) && /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Firefox/.test(navigator.userAgent));

const readMode = () => { try { return localStorage.getItem(MODE_KEY); } catch { return null; } };
const saveMode = (m) => { try { localStorage.setItem(MODE_KEY, m); } catch { /* bỏ qua */ } };

/** Nối các dòng bị ngắt thành đoạn; giữ xuống dòng trước gạch đầu dòng / đánh số */
function joinLines(parts) {
  return parts.reduce((s, p) => (!s ? p : s + (BULLET.test(p) ? '\n' : ' ') + p), '');
}

/** src: URL ảnh cùng nguồn (blob:). onUse(text): bấm "Đưa vào Kết luận". */
export function openTextPicker(src, { onUse, onClose, toast, closeIcon }) {
  const el = document.createElement('div');
  el.className = 'lightbox tp';
  el.innerHTML = `
    <div class="lb-top">
      <div class="tp-tabs grow" ${HAS_LIVE ? '' : 'hidden'}>
        <button type="button" data-tp="live">Chữ của máy</button><button type="button" data-tp="app">App đọc</button></div>
      <b class="grow" ${HAS_LIVE ? 'hidden' : ''}>Chọn chữ trong ảnh</b>
      <button type="button" class="icon-btn" data-tp="out" aria-label="Thu nhỏ">−</button>
      <button type="button" class="icon-btn" data-tp="in" aria-label="Phóng to">+</button>
      <button type="button" class="icon-btn" data-tp="close" aria-label="Đóng">${closeIcon}</button>
    </div>
    <div class="tp-hint" role="status"></div>
    <div class="tp-stage"><div class="tp-box"><img alt=""><div class="tp-lines"></div></div></div>
    <div class="tp-foot">
      <textarea class="input" rows="3" aria-label="Chữ đã chọn"></textarea>
      <div class="tp-acts">
        <button type="button" class="btn sm" data-tp="paste">Dán</button>
        <button type="button" class="btn sm" data-tp="clear">Xoá</button>
        <button type="button" class="btn sm" data-tp="copy">Sao chép</button>
        <button type="button" class="btn sm primary" data-tp="use">Đưa vào Kết luận</button></div>
    </div>`;
  const q = (s) => el.querySelector(s);
  const stage = q('.tp-stage'), box = q('.tp-box'), img = q('img'), layer = q('.tp-lines'), hint = q('.tp-hint'), ta = q('textarea');
  let mode = null, zoom = 1, closed = false, lines = null, reading = false, status = '', built = '';
  const picked = new Set();

  // ---- Phóng to / thu nhỏ (cuộn, kéo bằng thanh cuộn sẵn có của trình duyệt để không cản nhấn giữ chọn chữ) ----
  const baseW = () => Math.min(stage.clientWidth, img.naturalWidth || Infinity);
  function setZoom(z) {
    z = Math.min(5, Math.max(1, z));
    const fx = (stage.scrollLeft + stage.clientWidth / 2) / stage.scrollWidth;
    const fy = (stage.scrollTop + stage.clientHeight / 2) / stage.scrollHeight;
    zoom = z;
    layout();
    stage.scrollLeft = fx * stage.scrollWidth - stage.clientWidth / 2;
    stage.scrollTop = fy * stage.scrollHeight - stage.clientHeight / 2;
  }
  function layout() {
    if (!img.naturalWidth) return;
    const w = Math.round(baseW() * zoom);
    box.style.width = w + 'px';
    box.style.height = Math.round(w * img.naturalHeight / img.naturalWidth) + 'px';
  }

  // ---- Cách 2: app đọc ----
  function showHint() {
    hint.textContent = mode === 'live'
      ? 'Nhấn giữ vào chữ trên ảnh, kéo để bôi đen, bấm “Sao chép” rồi bấm “Dán” ở dưới. Không bôi được thì chuyển sang “App đọc”.'
      : status;
  }
  async function startReading() {
    if (lines || reading) return;
    reading = true;
    const say = (t) => { status = t; if (!closed) showHint(); };
    try {
      const r = await readLines(src, (pct, msg) => say(msg));
      if (closed) return;
      lines = r.lines;
      say(lines.length ? 'Chạm vào dòng chữ muốn lấy, chạm lại để bỏ. Sửa được ở ô bên dưới.'
        : 'App không đọc được chữ nào trên ảnh này. Thử cắt sát phần chữ hoặc xoay ảnh cho thẳng.');
      const deg = r.angle * 180 / Math.PI;
      lines.forEach((l, i) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'tp-line'; b.dataset.i = i;
        b.setAttribute('aria-label', l.text); b.setAttribute('aria-pressed', 'false');
        b.style.cssText = `left:${l.cx * 100}%;top:${l.cy * 100}%;width:${l.w * 100}%;height:${l.h * 100}%;transform:translate(-50%,-50%) rotate(${deg}deg)`;
        layer.append(b);
      });
      if (mode === 'app') focusConclusion();
    } catch (e) {
      say('Lỗi đọc chữ: ' + (e.message || e));
    } finally { reading = false; }
  }
  /** Phóng cho dòng chữ đủ to để chạm, cuộn tới dòng "Kết luận" nếu có */
  function focusConclusion() {
    const l = lines.findLast((x) => x.isConcl);
    if (!l) return;
    const lh = l.h * box.clientHeight / zoom;
    zoom = Math.min(2, Math.max(1, 24 / lh));
    layout();
    stage.scrollTop = l.cy * box.clientHeight - stage.clientHeight * 0.2;
    stage.scrollLeft = Math.max(0, (l.cx - l.w / 2) * box.clientWidth - 12);
  }
  function toggleLine(b) {
    const i = +b.dataset.i, on = !picked.has(i);
    if (on) picked.add(i); else picked.delete(i);
    b.setAttribute('aria-pressed', String(on));
    const next = joinLines([...picked].sort((x, y) => x - y).map((k) => lines[k].text));
    if (ta.value === built) ta.value = next;                                  // chưa sửa tay: xếp lại theo thứ tự trên ảnh
    else if (on) ta.value = joinLines([ta.value.trimEnd(), lines[i].text].filter(Boolean));   // đã sửa tay: giữ nguyên, chỉ thêm / bớt dòng này
    else ta.value = ta.value.replace(lines[i].text, '').replace(/ {2,}/g, ' ').trim();
    built = ta.value === next ? next : null;
  }
  function clearAll() {
    picked.clear(); ta.value = ''; built = '';
    layer.querySelectorAll('[aria-pressed="true"]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  }

  function setMode(m, remember) {
    mode = m;
    if (remember) saveMode(m);
    el.dataset.mode = m;
    el.querySelectorAll('.tp-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tp === m));
    showHint();
    if (m === 'app') startReading();
  }

  async function copy() {
    const t = ta.value.trim();
    if (!t) return toast('Chưa chọn chữ nào');
    try { await navigator.clipboard.writeText(t); toast('Đã sao chép'); }
    catch { ta.focus(); ta.select(); toast('Trình duyệt chặn sao chép tự động – chữ đã được bôi đen, bấm Sao chép của máy'); }
  }
  async function paste() {
    try {
      const t = (await navigator.clipboard.readText()).trim();
      if (!t) return toast('Chưa có chữ nào được sao chép');
      ta.value = ta.value.trim() ? ta.value.trimEnd() + '\n' + t : t;
    } catch { ta.focus(); toast('Nhấn giữ vào ô chữ rồi chọn Dán'); }
  }
  function close() {
    if (closed) return;
    closed = true;
    el.remove();
    document.removeEventListener('keydown', onKey, true);
    removeEventListener('resize', layout);
    onClose?.();
  }
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };

  el.addEventListener('click', (e) => {
    const line = e.target.closest('.tp-line');
    if (line) return toggleLine(line);
    const act = e.target.closest('[data-tp]')?.dataset.tp;
    ({
      close, copy, paste, clear: clearAll,
      in: () => setZoom(zoom * 1.4), out: () => setZoom(zoom / 1.4),
      live: () => setMode('live', true), app: () => setMode('app', true),
      use: () => {
        const t = ta.value.trim();
        if (!t) return toast('Chưa chọn chữ nào');
        onUse(t); close();
      },
    })[act]?.();
  });
  document.addEventListener('keydown', onKey, true);
  addEventListener('resize', layout);
  img.onload = () => { layout(); setMode(HAS_LIVE && readMode() !== 'app' ? 'live' : 'app'); };
  img.onerror = () => { hint.textContent = 'Không tải được ảnh'; };
  document.body.append(el);
  img.src = src;
}
