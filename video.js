// =====================================================================
//  VIDEO: đọc thông tin, chụp ảnh bìa, nén về MP4 (H.264, tối đa 720p)
//  Mọi xử lý chạy trên máy người dùng; video không gửi đi đâu ngoài kho của nhóm.
// =====================================================================

export const MB_CDN = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.5/dist/bundles/mediabunny.min.mjs';
export const VIDEO_MAX = 50 * 1024 * 1024;          // giới hạn 1 tệp của gói Supabase miễn phí
export const COMPRESS_OVER = 8 * 1024 * 1024;       // MP4 nhỏ hơn mức này (vd video từ Zalo) giữ nguyên
const VIDEO_EXT = /\.(mp4|m4v|mov|qt|webm|3gp|3g2|mkv|avi)$/i;

export const isVideoFile = (f) => (f?.type || '').startsWith('video/') || VIDEO_EXT.test(f?.name || '');
export const isVideoPath = (p) => /\.(mp4|m4v|mov|qt|webm|3gp|3g2|mkv|avi)$/i.test(p || '');
export const isMp4 = (f) => f?.type === 'video/mp4' || /\.(mp4|m4v)$/i.test(f?.name || '');
export const fmtMB = (b) => `${(b / 1048576).toFixed(b < 10 * 1048576 ? 1 : 0).replace('.', ',')} MB`;
export const fmtDur = (s) => {
  if (!s || !isFinite(s)) return '';
  const t = Math.round(s), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
};
/** Đuôi file + kiểu MIME để lưu */
export function videoExt(f) {
  const m = (f.name || '').match(/\.([a-z0-9]+)$/i);
  const e = (m ? m[1] : (f.type || 'video/mp4').split('/')[1] || 'mp4').toLowerCase().replace('quicktime', 'mov');
  return /^(mp4|m4v|mov|webm|3gp|3g2|mkv|avi)$/.test(e) ? e : 'mp4';
}
export const videoMime = (ext) => ({ mov: 'video/quicktime', webm: 'video/webm', '3gp': 'video/3gpp', '3g2': 'video/3gpp2', mkv: 'video/x-matroska', avi: 'video/x-msvideo' })[ext] || 'video/mp4';

function waitFor(el, ok, ms) {
  return new Promise((res, rej) => {
    const done = (f) => (e) => { clearTimeout(t); el.removeEventListener(ok, a); el.removeEventListener('error', b); f(e); };
    const a = done(res), b = done(() => rej(new Error('Không đọc được video')));
    const t = setTimeout(() => { el.removeEventListener(ok, a); el.removeEventListener('error', b); rej(new Error('Hết thời gian đọc video')); }, ms);
    el.addEventListener(ok, a, { once: true });
    el.addEventListener('error', b, { once: true });
  });
}

/** Thời lượng, kích thước và ảnh bìa (JPEG) của video. Không đọc được thì trả về số 0 / poster null. */
export async function probeVideo(blob) {
  const url = URL.createObjectURL(blob);
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
  v.preload = 'auto';
  v.src = url;
  const out = { duration: 0, width: 0, height: 0, poster: null };
  try {
    await waitFor(v, 'loadedmetadata', 12000);
    out.duration = isFinite(v.duration) ? v.duration : 0;
    if (v.readyState < 2) {                                   // iPhone: cần "chạy thử" mới có khung hình
      try { await v.play(); v.pause(); } catch { /* bỏ qua */ }
      if (v.readyState < 2) await waitFor(v, 'loadeddata', 6000).catch(() => {});
    }
    const t = Math.min(1, out.duration * 0.1);
    if (t > 0.05) { v.currentTime = t; await waitFor(v, 'seeked', 6000).catch(() => {}); }
    out.width = v.videoWidth; out.height = v.videoHeight;
    if (out.width && out.height) {
      const s = Math.min(1, 960 / Math.max(out.width, out.height));
      const c = document.createElement('canvas');
      c.width = Math.round(out.width * s); c.height = Math.round(out.height * s);
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      out.poster = await new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', 0.8));
    }
  } catch { /* không đọc được: để trống */ }
  finally {
    v.removeAttribute('src'); v.load();
    URL.revokeObjectURL(url);
  }
  return out;
}

let mbPromise = null;
const loadMediabunny = () => (mbPromise ||= import(MB_CDN).catch((e) => { mbPromise = null; throw e; }));

/**
 * Nén video về MP4 H.264, cạnh dài tối đa maxSide, ~bitrate bit/s. Tiếng được giữ (chép nguyên nếu được).
 * Hướng quay dọc/ngang được "đốt" vào hình để PowerPoint cũng hiện đúng chiều.
 * Trả về { file, lostAudio }. Lỗi (trình duyệt không hỗ trợ, định dạng lạ…) → ném lỗi để app giữ video gốc.
 */
export async function compressVideo(file, { onProgress, maxSide = 1280, bitrate = 2_000_000 } = {}) {
  if (typeof VideoEncoder === 'undefined') throw new Error('Trình duyệt chưa hỗ trợ nén video');
  const MB = await loadMediabunny();
  const input = new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS });
  try {
    const vt = await input.getPrimaryVideoTrack();
    if (!vt) throw new Error('Không thấy hình trong video');
    if (!(await vt.canDecode())) throw new Error(`Trình duyệt không giải mã được video (${(await vt.getCodec()) || 'định dạng lạ'})`);
    const w = await vt.getDisplayWidth(), h = await vt.getDisplayHeight();
    // Video dài: hạ bitrate (và 480p nếu cần) để file nén vẫn dưới ~45 MB
    const dur = await input.computeDuration().catch(() => 0);
    if (dur > 0) {
      const fit = Math.floor((45 * 8 * 1048576) / dur) - 160_000;
      if (fit < bitrate) bitrate = Math.max(350_000, fit);
      if (bitrate < 900_000) maxSide = Math.min(maxSide, 854);
    }
    const k = Math.min(1, maxSide / Math.max(w, h));
    const even = (x) => Math.max(2, Math.round(x / 2) * 2);
    const video = { codec: 'avc', quality: new MB.Quality({ bitrate }), forceTranscode: true, allowTransformationMetadata: false };
    if (w >= h) video.width = even(w * k); else video.height = even(h * k);
    const at = await input.getPrimaryAudioTrack();
    const output = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new MB.BufferTarget() });
    const conv = await MB.Conversion.init({ input, output, video, audio: at ? {} : { discard: true }, showWarnings: false });
    if (!conv.isValid || !conv.utilizedTracks.some((t) => t.type === 'video')) {
      throw new Error('Không chuyển được video: ' + (conv.discardedTracks.map((d) => d.reason).join(', ') || 'không rõ'));
    }
    const lostAudio = !!at && !conv.utilizedTracks.some((t) => t.type === 'audio');
    let last = -1;
    conv.onProgress = (p) => { const pc = Math.min(99, Math.round(p * 100)); if (pc !== last) { last = pc; onProgress?.(pc); } };
    await conv.execute();
    const name = (file.name || 'video').replace(/\.[^.]+$/, '') + '.mp4';
    return { file: new File([output.target.buffer], name, { type: 'video/mp4' }), lostAudio };
  } finally {
    try { input.dispose(); } catch { /* bỏ qua */ }
  }
}

/**
 * Chuẩn bị video trước khi tải lên:
 *  - MP4 nhỏ (≤ 8 MB, vd video từ Zalo) → giữ nguyên
 *  - Lớn hơn, hoặc không phải MP4 (vd .mov HEVC của iPhone) → nén về MP4 H.264 720p
 *  - Nén lỗi → giữ video gốc nếu ≤ 50 MB; quá 50 MB → báo lỗi
 * Trả về { file, note }.
 */
export async function prepareVideo(file, onProgress) {
  let out = file, note = '';
  if (file.size > COMPRESS_OVER || !isMp4(file)) {
    try {
      const r = await compressVideo(file, { onProgress });
      const keepOrig = (r.lostAudio && file.size <= VIDEO_MAX) || (isMp4(file) && r.file.size >= file.size);
      if (!keepOrig) { out = r.file; note = `đã nén ${fmtMB(file.size)} → ${fmtMB(r.file.size)}${r.lostAudio ? ', không giữ được tiếng' : ''}`; }
      else note = 'giữ video gốc';
    } catch (e) {
      console.warn('Nén video:', e);
      if (file.size > VIDEO_MAX) throw new Error(`Video ${fmtMB(file.size)} quá giới hạn 50 MB và không nén được trên máy này (${e.message}). Hãy cắt ngắn video rồi thêm lại.`);
      note = 'giữ video gốc';
    }
  }
  if (out.size > VIDEO_MAX) throw new Error(`Video sau khi nén vẫn ${fmtMB(out.size)}, quá giới hạn 50 MB/tệp – hãy cắt ngắn video rồi thêm lại.`);
  return { file: out, note };
}
