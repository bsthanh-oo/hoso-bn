// =====================================================================
//  Edge Function "ingest" – nhận ảnh từ Phím tắt iOS vào Hộp thư (TUỲ CHỌN)
//  Không dùng AI, không tốn phí ngoài gói Supabase.
//
//  Phím tắt gọi: POST multipart/form-data (trường "file" = ảnh)
//                + header  x-ingest-token: <mã cá nhân trong Cài đặt của app>
//  Nhớ TẮT "Verify JWT" cho function này (Phím tắt không có phiên đăng nhập;
//  hàm tự kiểm tra mã cá nhân bên trong).
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const MAX_BYTES = 15_000_000;

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-ingest-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function text(body: string, status = 200) {
  return new Response(body, { status, headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8" } });
}

function serviceKey(): string {
  const multi = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (multi) {
    try {
      const o = JSON.parse(multi) as Record<string, string>;
      const k = o["default"] ?? Object.values(o)[0];
      if (k) return k;
    } catch { /* bỏ qua */ }
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  throw new Error("Thiếu khoá dịch vụ Supabase trong môi trường Edge Function");
}

function sniffMime(b: Uint8Array): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  const box = new TextDecoder().decode(b.subarray(4, 12));
  if (box.startsWith("ftyp")) return "image/heic";
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return text("Chỉ hỗ trợ POST", 405);
  try {
    const admin = createClient(SUPABASE_URL, serviceKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const url = new URL(req.url);
    const token = (req.headers.get("x-ingest-token") ?? url.searchParams.get("token") ?? "").trim();
    if (!token) return text("Thiếu mã cá nhân (header x-ingest-token).", 401);

    const { data: sec } = await admin.from("user_secrets").select("user_id").eq("ingest_token", token).maybeSingle();
    if (!sec) return text("Mã Phím tắt không đúng. Mở app > Cài đặt để lấy mã mới.", 401);
    const userId = sec.user_id as string;

    const { data: prof } = await admin.from("profiles").select("default_team_id").eq("id", userId).maybeSingle();
    const teamId = prof?.default_team_id as string | undefined;
    const { data: mem } = teamId
      ? await admin.from("team_members").select("user_id").eq("team_id", teamId).eq("user_id", userId).maybeSingle()
      : { data: null };
    if (!teamId || !mem) return text("Tài khoản chưa vào nhóm nào. Mở app để tạo hoặc tham gia nhóm.", 400);

    // Ảnh: multipart (trường "file" hoặc trường tệp đầu tiên) hoặc thân yêu cầu là tệp
    let bytes: Uint8Array | null = null;
    let batch = url.searchParams.get("batch") ?? "";
    const ct = req.headers.get("content-type") ?? "";
    if (ct.includes("multipart/form-data")) {
      const form = await req.formData();
      let f = form.get("file");
      if (!(f instanceof File)) {
        for (const [, v] of form.entries()) if (v instanceof File) { f = v; break; }
      }
      if (f instanceof File) bytes = new Uint8Array(await f.arrayBuffer());
      batch = String(form.get("batch") ?? batch);
    } else {
      const buf = new Uint8Array(await req.arrayBuffer());
      if (buf.length) bytes = buf;
    }
    if (!bytes) return text("Không nhận được ảnh. Kiểm tra trường 'file' trong Phím tắt.", 400);

    const mime = sniffMime(bytes);
    if (mime === "image/heic") {
      return text("Ảnh dạng HEIC. Thêm bước 'Chuyển đổi hình ảnh' sang JPEG trong Phím tắt.", 415);
    }
    if (!mime) return text("Tệp không phải ảnh JPEG/PNG.", 415);
    if (bytes.length > MAX_BYTES) {
      return text("Ảnh quá lớn. Thêm bước 'Đổi kích cỡ hình ảnh' (rộng 2000) trong Phím tắt.", 413);
    }

    // Gom các ảnh gửi liên tiếp (cách nhau < 90 giây) vào cùng 1 lô
    if (!batch) {
      const { data: last } = await admin.from("documents").select("batch_id, created_at")
        .eq("uploaded_by", userId).eq("source", "shortcut")
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      const recent = last && Date.now() - new Date(last.created_at).getTime() < 90_000;
      batch = recent && last.batch_id ? last.batch_id : "sc-" + crypto.randomUUID().slice(0, 8);
    }

    const id = crypto.randomUUID();
    const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
    const path = `${teamId}/${id}.${ext}`;
    const up = await admin.storage.from("docs").upload(path, bytes, { contentType: mime, upsert: false });
    if (up.error) return text("Lỗi lưu ảnh: " + up.error.message, 500);

    const { error } = await admin.from("documents").insert({
      id, team_id: teamId, storage_path: path, batch_id: batch, source: "shortcut", uploaded_by: userId,
    });
    if (error) {
      await admin.storage.from("docs").remove([path]);
      return text("Lỗi ghi dữ liệu: " + error.message, 500);
    }
    return text("Đã nhận ảnh vào Hộp thư");
  } catch (e) {
    console.error(e);
    return text("Lỗi: " + (e instanceof Error ? e.message : String(e)), 500);
  }
});
