# Hồ sơ BN – Hội chẩn U xương (bản 2 – không dùng AI)

Web app cài lên iPhone như app thường. Gom ảnh hồ sơ chuyển viện (X-quang, MRI, CLVT phổi, xạ hình xương, GPB, biên bản hội chẩn…) vào đúng hồ sơ bệnh nhân. **Bác sĩ tự chọn bệnh nhân và tích loại cho từng ảnh**: không dùng AI, không mất phí theo lượt. Nhiều bác sĩ cùng đóng góp, xuất **PowerPoint** để hội chẩn.

## Cách dùng hằng ngày

1. Trong Zalo bấm giữ ảnh → **Lưu** (lưu nhiều ảnh về máy).
2. Mở app → nút **+** → **Chọn ảnh từ thư viện** → chọn nhiều ảnh cùng lúc.
3. Màn **Đánh dấu ảnh**:
   - **Bệnh nhân**: chọn BN có sẵn (gõ tìm, không cần dấu), hoặc **Tạo bệnh nhân mới** ngay tại đây.
   - **Đánh dấu tất cả là…**: bấm 1 nút để gán cùng loại cho cả lô (vd tất cả là MRI).
   - Mỗi ảnh có hàng nút **XQ · MRI · CLVT phổi · Xạ hình · GPB · Hội chẩn · Khác**: bấm để tích, bấm lại để bỏ. Chạm ảnh để xem lớn, × để bỏ ảnh khỏi lô.
   - (Tuỳ chọn) **Ngày chụp** áp cho cả lô.
   - **Lưu** → ảnh vào đúng mục trong hồ sơ BN.
4. Ảnh chưa tích loại nằm ở mục **Chưa phân loại** trong hồ sơ; chạm ảnh để tích sau.
5. Không chọn BN → ảnh vào **Hộp thư**; ở đó tích loại và bấm **Xếp vào BN…** (hoặc **Xếp cả lô…**).
6. Trong hồ sơ BN: chạm ảnh để sửa loại, ghi **Kết luận** (hiện trên slide), ngày, vị trí, ghi chú, chuyển sang BN khác.
   **Trình chiếu** (vuốt / phím mũi tên) và **PowerPoint** (slide tiêu đề → bảng tóm tắt kết luận → mỗi ảnh 1 slide, sắp theo mục XQ → MRI → CLVT phổi → Xạ hình → GPB → Hội chẩn → Khác).

Đang ở trang 1 BN mà bấm **+**: app chọn sẵn BN đó (bấm × cạnh tên để bỏ chọn).

## Thành phần

| Thư mục / file | Vai trò |
|---|---|
| `index.html`, `app.js`, `styles.css`, `manifest.webmanifest`, `icons/` | Giao diện (đưa lên GitHub Pages) |
| `config.js` | **Anh sửa** – địa chỉ + khoá công khai của Supabase |
| `supabase/schema.sql` = `supabase/1_SQL_chep_vao_Supabase.txt` | Cơ sở dữ liệu + phân quyền (chạy 1 lần). Mở bản `.txt` để chép |
| `supabase/functions/ingest/index.ts` = `supabase/2_Ham_ingest_chep_vao_Supabase.txt` | *(Tuỳ chọn)* nhận ảnh gửi thẳng từ Zalo qua Phím tắt iOS. Mở bản `.txt` để chép |

Máy chủ: **Supabase** gói miễn phí (đăng nhập, cơ sở dữ liệu, kho ảnh riêng tư). Không cần tài khoản AI.

---

## Cài đặt (làm 1 lần, ~20 phút, trên máy tính)

### Bước 1 – Tạo dự án Supabase
1. Vào https://supabase.com → đăng ký → **New project**.
2. Đặt tên (vd `hoso-bn`), đặt mật khẩu database (lưu lại), **Region: Southeast Asia (Singapore)**.

### Bước 2 – Tạo cơ sở dữ liệu
1. Trong thư mục `supabase`, mở file **`1_SQL_chep_vao_Supabase.txt`** (bấm đúp – máy Mac sẽ mở bằng TextEdit).
   File này giống hệt `schema.sql`; dùng bản `.txt` vì trên máy có cài Horos, đuôi `.sql` sẽ tự mở bằng Horos và không thấy mã.
   (Muốn mở chính `schema.sql`: bấm chuột phải → **Mở bằng** → **TextEdit**.)
2. Trong TextEdit bấm **⌘A** (chọn tất cả) → **⌘C** (sao chép). Dòng đầu tiên phải là `-- ====…` và có dòng `HỒ SƠ BN – HỘI CHẨN U XƯƠNG`.
3. Supabase: menu trái **SQL Editor** → **New query** → bấm vào ô soạn thảo → **⌘V** (dán) → **Run** → thấy “Success” là xong.
   (Đã chạy bản cũ có AI rồi thì chạy lại file mới cũng được, không mất dữ liệu.)

### Bước 3 – Điền cấu hình cho app
Cần **2 giá trị khác nhau**, nằm ở 2 chỗ khác nhau trong Supabase:

| Giá trị | Trông như thế nào | Lấy ở đâu |
|---|---|---|
| **Project URL** | `https://abcdefghijklmnop.supabase.co` | Nút **Connect** ở đầu trang dự án, hoặc **Integrations → Data API** (bản cũ: **Project Settings → Data API**) |
| **Publishable key** | chuỗi dài bắt đầu bằng `sb_publishable_` | **Project Settings → API Keys** (dự án cũ: tab *Legacy*, khoá **anon public**) |

Không tìm thấy Project URL: nhìn thanh địa chỉ trình duyệt khi đang mở dự án, dạng `supabase.com/dashboard/project/abcdefghijklmnop/…`.
Đoạn chữ sau `project/` là mã dự án → Project URL là `https://abcdefghijklmnop.supabase.co`.

1. Mở `config.js` bằng TextEdit (chuột phải → **Mở bằng** → **TextEdit**).
2. Thay **`https://YOUR-PROJECT.supabase.co`** bằng Project URL, và **`YOUR-PUBLISHABLE-KEY`** bằng Publishable key. Giữ nguyên dấu nháy `'…'`. Ví dụ sau khi sửa:
   ```js
   SUPABASE_URL: 'https://abcdefghijklmnop.supabase.co',
   SUPABASE_KEY: 'sb_publishable_xxxxxxxxxxxxxxxxxxxx',
   ```
3. **Không** dán secret key (`sb_secret_…`) hay *service_role* key vào đây.
4. Lưu (**⌘S**). Nếu TextEdit hỏi định dạng, chọn giữ đuôi **.js**, không đổi sang .rtf.

### Bước 4 – (Tuỳ chọn) Gửi thẳng từ Zalo bằng Phím tắt iOS
Bỏ qua bước này nếu chỉ dùng cách “Lưu ảnh → chọn trong app”.
1. Supabase: **Edge Functions** → **Deploy a new function** → **Via Editor** → tên đúng là **`ingest`** → xoá mã mẫu → mở file **`supabase/2_Ham_ingest_chep_vao_Supabase.txt`** bằng TextEdit, **⌘A**, **⌘C**, dán vào → **Deploy**.
   (File này giống hệt `functions/ingest/index.ts`; dùng bản `.txt` vì đuôi `.ts` trên Mac hay bị mở bằng trình xem video.)
2. Tắt xác thực JWT cho hàm vừa tạo. Hàm `ingest` **chỉ có sau khi làm xong bước 4.1**; nó nằm trên trang Supabase của anh, không phải file trên máy:
   - Menu bên trái Supabase → **Edge Functions** → danh sách hàm → bấm vào tên **`ingest`**.
   - Mở tab **Details** (chi tiết / cài đặt của hàm).
   - Tìm công tắc **Verify JWT** (có bản ghi *Enforce JWT verification* hoặc *Verify JWT with legacy secret*) → gạt sang **tắt** → **Save**.
   (Lý do: Phím tắt iOS không có phiên đăng nhập; hàm tự kiểm tra mã cá nhân của từng bác sĩ.)
3. Tạo Phím tắt trên iPhone: làm **sau Bước 6** (cần app đã chạy và anh đã đăng nhập, đã có nhóm) – xem **Bước 7** bên dưới.
4. *Chỉ khi trước đây đã cài bản có AI* (đã tạo hàm `classify`). Chưa từng tạo thì bỏ qua:
   - **Edge Functions** → bấm **`classify`** → tab **Details** → kéo xuống cuối → **Delete function** → xác nhận.
   - **Edge Functions** → **Secrets** → dòng **`ANTHROPIC_API_KEY`** → biểu tượng thùng rác → xác nhận.
   - (Nếu đã tạo khoá ở console.anthropic.com: vào **API Keys** → xoá khoá đó.)

### Bước 5 – Đưa app lên mạng (GitHub Pages)
1. GitHub → tạo repo mới, vd **`hoso-bn`** (Public cũng được: code không chứa bí mật, dữ liệu được bảo vệ bằng phân quyền trong database).
2. **Add file → Upload files** → kéo thả `index.html`, `app.js`, `styles.css`, `config.js`, `manifest.webmanifest` và thư mục `icons`.
   (Cập nhật từ bản cũ: chỉ cần tải đè `app.js`, `styles.css`; giữ nguyên `config.js` đã điền.)
3. Repo → **Settings → Pages** → *Deploy from a branch* → `main` / `(root)` → Save. Sau 1–2 phút có địa chỉ `https://<tên-github>.github.io/hoso-bn/`.
4. Supabase: **Authentication → URL Configuration** → **Site URL** = địa chỉ trên (để link xác nhận email / đặt lại mật khẩu mở đúng app).
5. (Tuỳ chọn) **Authentication → Sign In / Providers → Email**: tắt *Confirm email* nếu muốn đồng nghiệp đăng ký xong dùng ngay.

### Bước 6 – Cài lên iPhone và mời đồng nghiệp
1. Mở địa chỉ app bằng **Safari** → **Chia sẻ** → **Thêm vào MH chính**. Đăng ký → **Tạo nhóm** (vd “Trung tâm Sarcoma”).
2. **Cài đặt → Chia sẻ lời mời** (gửi qua Zalo). Đồng nghiệp mở link, đăng ký, mã nhóm điền sẵn. Trưởng nhóm có thể **Đổi mã** và **Xoá** thành viên.

### Bước 7 – (Tuỳ chọn) Tạo Phím tắt “Gửi vào Hồ sơ BN” trên iPhone
Cần đã làm Bước 4.1 và 4.2. Mỗi bác sĩ làm trên iPhone của mình (vì mỗi người có **mã cá nhân** riêng). Khoảng 5 phút.
Tên tác vụ ghi theo iPhone tiếng Việt, trong ngoặc là tên tiếng Anh.

**A. Lấy 2 thông tin trong app**
1. Mở app Hồ sơ BN → **Cài đặt** → mục **Gửi nhanh từ Zalo**.
2. **Địa chỉ (URL)** – của anh là: `https://qqrlobbkcgabcczhmxhv.supabase.co/functions/v1/ingest`
3. **Mã cá nhân** → bấm **Hiện** → bấm **Chép** (đã chép vào bộ nhớ tạm). Mã dài 64 ký tự, **giữ bí mật**.

**B. Tạo Phím tắt** – mở app **Phím tắt** (Shortcuts, biểu tượng 2 hình vuông chồng màu hồng-tím):
1. Tab **Phím tắt** → nút **+** (góc trên phải) → bấm vào tên ở trên cùng → **Đổi tên** → gõ `Gửi vào Hồ sơ BN`.
2. Bấm biểu tượng **ⓘ** ở dưới cùng → bật **Hiển thị trong Bảng chia sẻ** (Show in Share Sheet) → **Xong**.
   Đầu phím tắt hiện dòng *“Nhận **Bất kỳ** đầu vào từ **Bảng chia sẻ**”* → bấm chữ **Bất kỳ** → bấm **Xoá tất cả** → chỉ tích **Hình ảnh** → **Xong**.
3. Ô **Tìm kiếm tác vụ** ở dưới → gõ `lặp lại` → chọn **Lặp lại với Từng mục** (Repeat with Each).
   Kiểm tra nó ghi *“Lặp lại với từng mục trong **Đầu vào Phím tắt**”*. Nếu không, bấm vào chữ màu xanh → chọn **Đầu vào Phím tắt**.
   Sẽ có 2 dòng: **Lặp lại với từng mục…** và **Kết thúc Lặp lại**. 3 tác vụ tiếp theo phải nằm **giữa** 2 dòng này
   (nếu tác vụ mới rơi xuống dưới **Kết thúc Lặp lại**: bấm giữ tác vụ đó và kéo lên trên).
4. Tìm `chuyển đổi hình ảnh` → **Chuyển đổi Hình ảnh** (Convert Image) → chọn định dạng **JPEG**.
   Đầu vào phải là **Mục Lặp lại** (Repeat Item) – thường tự điền sẵn.
5. Tìm `đổi kích cỡ` → **Đổi kích cỡ Hình ảnh** (Resize Image) → bấm số chiều rộng → gõ **2000** → chiều cao để **Tự động**.
   Đầu vào phải là **Hình ảnh đã chuyển đổi** – thường tự điền sẵn.
6. Tìm `url` → **Nhận Nội dung của URL** (Get Contents of URL):
   - Bấm chữ **URL** → dán địa chỉ ở mục A.2.
   - Bấm mũi tên **›** (Hiện thêm) để mở rộng.
   - **Phương thức** (Method): đổi **GET** → **POST**.
   - **Tiêu đề** (Headers) → **Thêm tiêu đề mới**: ô **Khoá** gõ `x-ingest-token`; ô **Văn bản** dán **mã cá nhân** ở mục A.3.
   - **Nội dung yêu cầu** (Request Body): đổi **JSON** → **Biểu mẫu** (Form) → **Thêm trường mới** → chọn **Tệp** (File):
     ô **Khoá** gõ `file`; bấm ô **Tệp** → **Chọn Biến** → bấm vào khối **Hình ảnh đã đổi kích cỡ** ở bước 5.
7. Tìm `thông báo` → **Hiển thị Thông báo** (Show Notification) → gõ `Đã gửi ảnh vào Hồ sơ BN`.
   Tác vụ này để **dưới** dòng **Kết thúc Lặp lại** (để chỉ báo 1 lần).
8. Bấm **Xong** (góc trên phải).

Phím tắt hoàn chỉnh trông như sau:
```
Nhận Hình ảnh từ Bảng chia sẻ
Lặp lại với từng mục trong Đầu vào Phím tắt
    Chuyển đổi Mục Lặp lại sang JPEG
    Đổi kích cỡ Hình ảnh đã chuyển đổi thành 2000 x Tự động
    Nhận nội dung của https://qqrlobbkcgabcczhmxhv.supabase.co/functions/v1/ingest
        (POST · Tiêu đề x-ingest-token = mã cá nhân · Biểu mẫu: file = Hình ảnh đã đổi kích cỡ)
Kết thúc Lặp lại
Hiển thị thông báo "Đã gửi ảnh vào Hồ sơ BN"
```

**C. Dùng thử**
1. Mở app **Ảnh** → chọn 1–2 ảnh → nút **Chia sẻ** → kéo hàng biểu tượng xuống dưới cùng → **Gửi vào Hồ sơ BN**.
   (Không thấy: kéo xuống cuối → **Sửa tác vụ** → bật **Gửi vào Hồ sơ BN** để đưa lên trên.)
2. Lần đầu iPhone hỏi *cho phép kết nối tới …supabase.co* → **Luôn cho phép**.
3. Thấy thông báo “Đã gửi ảnh vào Hồ sơ BN” → mở app → tab **Hộp thư**: ảnh đã có ở đó → tích loại → **Xếp vào BN…** / **Xếp cả lô…**.
4. Trong Zalo: mở ảnh → nút **Chia sẻ** / **⋯** → **Chia sẻ qua ứng dụng khác** (nếu có) → **Gửi vào Hồ sơ BN**.
   Nếu Zalo không hiện bảng chia sẻ của iPhone: bấm giữ ảnh → **Lưu**, rồi làm như bước C.1 từ app Ảnh (chọn được nhiều ảnh một lần).

**Lỗi thường gặp khi dùng Phím tắt**
| Thông báo | Sửa |
|---|---|
| “Mã Phím tắt không đúng” | Chép lại mã cá nhân (A.3) vào ô **Văn bản** của tiêu đề `x-ingest-token` |
| “Thiếu mã cá nhân” | Khoá tiêu đề phải đúng `x-ingest-token` (chữ thường, có gạch nối) |
| “Không nhận được ảnh” | Trường biểu mẫu phải là kiểu **Tệp**, khoá đúng `file` |
| “Ảnh dạng HEIC” | Thiếu bước 4 (Chuyển đổi sang JPEG) hoặc bước 4 nằm ngoài vòng lặp |
| “Invalid JWT” / lỗi 401 | Chưa tắt Verify JWT cho hàm `ingest` (Bước 4.2) |
| “Tài khoản chưa vào nhóm nào” | Mở app, tạo hoặc tham gia nhóm trước |

**Chia cho đồng nghiệp:** trong app Phím tắt bấm giữ phím tắt → **Chia sẻ** → **Sao chép liên kết iCloud** → gửi qua Zalo.
Đồng nghiệp thêm phím tắt, rồi **bắt buộc** thay mã cá nhân trong tiêu đề `x-ingest-token` bằng mã của chính họ (lấy ở mục Cài đặt trong app trên máy họ).
Trước khi gửi link, nên xoá mã của anh khỏi phím tắt (hoặc sau đó bấm **Đổi mã cá nhân** trong app).

---

## Lưu ý

- **Dữ liệu bệnh nhân**: ảnh hồ sơ có định danh là dữ liệu cá nhân nhạy cảm. Ảnh lưu trên máy chủ Supabase (Singapore). Nên trao đổi với phòng CNTT / pháp chế bệnh viện trước khi dùng với dữ liệu thật, và dùng mật khẩu mạnh.
- **Bảo mật đã có**: kho ảnh riêng tư (link xem ảnh hết hạn sau 1 giờ); mỗi nhóm chỉ thấy dữ liệu của nhóm mình; chỉ người tải lên hoặc trưởng nhóm được xoá ảnh; chỉ người tạo hoặc trưởng nhóm được xoá hồ sơ BN.
- **Chi phí**: gói miễn phí Supabase có 1 GB kho ảnh ≈ 1.500–2.000 ảnh (app tự nén ảnh về cạnh dài 2000 px). Gói miễn phí có thể tạm dừng dự án nếu lâu không có ai dùng – vào supabase.com bấm khôi phục.
- **Chưa hỗ trợ**: tệp PDF (chụp màn hình trang PDF rồi thêm như ảnh), ảnh DICOM gốc.

## Khi gặp lỗi

| Hiện tượng | Cách xử lý |
|---|---|
| “Chưa cấu hình kết nối máy chủ” | Kiểm tra `config.js` đã điền đúng và đã tải lên GitHub |
| Phím tắt báo “Mã Phím tắt không đúng” | Vào Cài đặt app chép lại mã cá nhân vào Phím tắt |
| Phím tắt báo “Ảnh dạng HEIC” / “Ảnh quá lớn” | Thêm bước *Chuyển đổi Hình ảnh → JPEG* và *Đổi kích cỡ* (rộng 2000) |
| Phím tắt báo lỗi 401 “Invalid JWT” | Chưa tắt Verify JWT cho hàm `ingest` (Bước 4.2) |
| Xem lỗi chi tiết của hàm | Supabase → Edge Functions → `ingest` → **Logs** |

Phiên bản 2.0.0
