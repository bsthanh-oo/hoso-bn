# Hồ sơ BN – Hội chẩn U xương (bản 2.16.0)

Web app cài lên iPhone như app thường. Gom ảnh hồ sơ chuyển viện (X-quang, siêu âm, MRI, CLVT phổi, xạ hình xương, GPB, biên bản hội chẩn…) vào đúng hồ sơ bệnh nhân. **Bác sĩ tự chọn bệnh nhân và tích loại cho từng ảnh**; AI chỉ dùng khi bấm nút ✨ AI (tuỳ chọn, khoá Gemini miễn phí). Nhiều bác sĩ cùng đóng góp, xuất **PowerPoint** để hội chẩn.

## Cách dùng hằng ngày

1. Trong Zalo bấm giữ ảnh → **Lưu** (lưu nhiều ảnh về máy).
2. Mở app → nút **+** → **Chọn ảnh từ thư viện** → chọn nhiều ảnh cùng lúc.
3. Màn **Đánh dấu ảnh**:
   - **Bệnh nhân**: chọn BN có sẵn (gõ tìm, không cần dấu), hoặc **Tạo bệnh nhân mới** ngay tại đây.
   - **Đánh dấu tất cả là…**: bấm 1 nút để gán cùng loại cho cả lô (vd tất cả là MRI).
   - Mỗi ảnh có hàng nút **Lâm sàng · XQ · Siêu âm · MRI · CLVT · CLVT phổi · Xạ hình · GPB · Hội chẩn · Khác**: bấm để tích, bấm lại để bỏ. Chạm ảnh để xem lớn, × để bỏ ảnh khỏi lô.
   - (Tuỳ chọn) **Ngày chụp** áp cho cả lô.
   - **Lưu** → ảnh vào đúng mục trong hồ sơ BN.
4. Ảnh chưa tích loại nằm ở mục **Chưa phân loại** trong hồ sơ; chạm ảnh để tích sau.
5. Không chọn BN → ảnh vào **Hộp thư**; ở đó tích loại và bấm **Xếp vào BN…** (hoặc **Xếp cả lô…**).
6. Trong hồ sơ BN: chạm ảnh để sửa loại, ghi **Kết luận** (hiện trên slide), ngày, vị trí, ghi chú, chuyển sang BN khác.
   **Trình chiếu** (vuốt / phím mũi tên) và **PowerPoint**, nền trắng:
   - **Slide đầu:** họ tên, **tuổi**, giới, PID và **Bệnh sử**. Bệnh sử dài tự sang slide “Bệnh sử (tiếp)”, chữ không nhỏ hơn 14pt.
   - Bảng tóm tắt kết luận các ảnh (nếu có ghi kết luận).
   - Mỗi ảnh 1 slide, xếp **theo ngày chụp / KQ (cũ → mới)**; cùng ngày thì theo loại **Lâm sàng → XQ → Siêu âm → MRI → CLVT → CLVT phổi → Xạ hình → GPB → Hội chẩn → Khác**; ảnh chưa có ngày đặt cuối (theo loại).
   - **Slide cuối:** **Chẩn đoán** và **Hướng điều trị**.
7. Hồ sơ BN gồm: họ tên, ngày sinh / năm sinh (app tự tính tuổi), giới, PID, chẩn đoán, **bệnh sử**, **hướng điều trị**, ghi chú.

Đang ở trang 1 BN mà bấm **+**: app chọn sẵn BN đó (bấm × cạnh tên để bỏ chọn).

### Lịch mổ (bản 2.13)
- Hồ sơ bệnh nhân có thêm ô **Ngày phẫu thuật** và **Giờ phẫu thuật** (bấm **Sửa** trên hồ sơ để điền; giờ có thể để trống).
- Thanh dưới cùng có mục **Lịch mổ**: liệt kê các ca có ngày mổ **từ hôm nay trở đi**, ca gần nhất lên trên, chia theo ngày (Hôm nay, Ngày mai, …). Mỗi ca hiện giờ mổ, họ tên, chẩn đoán, hướng điều trị; chạm vào để mở hồ sơ. Số trên biểu tượng = số ca mổ hôm nay.
- Ca đã qua ngày mổ tự rời khỏi danh sách (dữ liệu vẫn giữ trong hồ sơ). Muốn bỏ lịch: xoá ô ngày phẫu thuật.
- Database cũ: chạy `supabase/7_SQL_them_ngay_gio_phau_thuat.txt` một lần.

### Cắt ảnh, vuốt chuyển ảnh, ngày ảnh lâm sàng (bản 2.12)
- **Cắt ảnh:** nút ✂ (biểu tượng khung cắt) cạnh nút xoay, ở màn đánh dấu (trước khi lưu) và trong bảng chi tiết ảnh đã lưu.
  Kéo góc / cạnh khung để chọn vùng giữ lại, kéo bên trong khung để di chuyển → **Cắt ảnh**. Ảnh đã lưu: ảnh cắt **thay** ảnh cũ trong hồ sơ (giống khi xoay).
- **Vuốt trái / phải** để sang ảnh sau / trước: trên ảnh ở bảng chi tiết, và khi xem ảnh lớn (máy tính: phím ← →, hoặc nút ‹ › ). Thứ tự theo đúng thứ tự đang hiện trên màn hình (trang BN hoặc Hộp thư).
  Khi đang phóng to, kéo tới mép ảnh rồi vuốt tiếp mới chuyển ảnh.
- **Ảnh / video “Lâm sàng” tự có ngày hôm nay:** khi tích Lâm sàng cho ảnh / video chưa có ngày chụp thì app điền ngày hôm nay (ảnh đã có ngày thì giữ nguyên).
  Ở màn đánh dấu: ảnh / video Lâm sàng mà để trống ô ngày thì lưu với ngày hôm nay. Nhờ vậy ảnh lâm sàng không còn bị dồn xuống cuối PowerPoint.

### Gửi hồ sơ dạng PDF cho người nhà / bác sĩ ngoài nhóm (bản 2.11)
- Trong hồ sơ BN bấm **Gửi PDF** → (tuỳ chọn) **Ẩn họ tên (viết tắt), PID và ngày sinh**, bỏ **Kèm ảnh** nếu chỉ cần phần chữ → **Tạo file PDF**
  → **Lưu / Gửi file…** → chọn Zalo (máy tính: **Tải xuống** rồi gửi file).
- File A4 gồm: họ tên, tuổi, giới, ngày sinh, PID, chẩn đoán, bệnh sử, hướng điều trị; sau đó từng ảnh theo ngày chụp (cũ → mới) kèm loại, ngày, vị trí và kết luận.
  Video chỉ chèn ảnh bìa. **Ghi chú** của hồ sơ và của từng ảnh **không** đưa vào file. Mỗi trang có dòng nhắc bảo mật và số trang.
- Ảnh giữ nguyên độ nét như trong app (phóng to trên điện thoại được). File tên dạng `HoSo_NGUYEN_VAN_A_2026-12-10.pdf`.
- Tạo file ngay trên máy, không cần cài thêm gì trên Supabase. File đã gửi thì không thu hồi được, nên chỉ gửi đúng người; ảnh phim / phiếu KQ có thể vẫn in tên BN.

### Video bệnh nhân (bản 2.9)
- **Thêm video:** nút **Thêm ảnh / video** → *Chọn ảnh / video từ thư viện* hoặc *Quay video bệnh nhân*; trên máy tính có thể kéo – thả file video vào app.
  Video mặc định được tích loại **Lâm sàng** (đổi được), hiện thời lượng và dung lượng ngay ở màn đánh dấu; bấm vào để xem trước.
- **Tự nén trên máy:** video lớn hơn 8 MB hoặc không phải MP4 (vd `.mov` HEVC của iPhone) được nén về **MP4 H.264, tối đa 720p**
  (khoảng 15 MB/phút; video dài thì hạ chất lượng để vừa). Video MP4 nhỏ (vd video lưu từ Zalo) giữ nguyên.
  Video quay dọc giữ đúng chiều (kể cả khi chiếu bằng PowerPoint). Việc nén chạy trên máy, không gửi video đi đâu ngoài kho của nhóm.
- **Giới hạn:** gói Supabase miễn phí cho tối đa **50 MB mỗi tệp** và **1 GB tổng**. Video sau khi nén vẫn quá 50 MB → app báo cắt ngắn video rồi thêm lại.
  Máy/trình duyệt không nén được thì app giữ video gốc nếu ≤ 50 MB.
- **Xem:** chạm ô có nút ▶ để phát (có nút toàn màn hình). Trình chiếu trong app phát video ngay trên slide.
- **PowerPoint:** khi bệnh nhân có video, bảng xuất có ô **Nhúng video vào file** (bấm ▶ trên slide để phát). Bỏ chọn thì chỉ chèn ảnh bìa (file nhẹ).
- **Biên bản Word:** video có *Mô tả / kết luận* được liệt kê trong cận lâm sàng dạng `- Lâm sàng (video) (ngày): …`.
- Video không dùng tự đọc chữ, xoay, hay quét tạo BN.
- Video có mặt bệnh nhân là dữ liệu nhạy cảm: nên xin đồng ý của bệnh nhân khi quay / lưu.

### Xoay ảnh (bản 2.8)
- **Khi thêm ảnh** (màn đánh dấu): bấm nút **⟳** ở góc ảnh để xoay phải 90° (bấm nhiều lần để xoay tiếp). Ảnh được lưu theo hướng đã xoay.
- **Ảnh đã lưu:** mở ảnh → nút **⟲ / ⟳** cạnh dòng “Bấm vào ảnh để xem lớn…”. App **tự lưu** sau khoảng 1 giây (bấm nhiều lần chỉ lưu 1 lần);
  ảnh thu nhỏ, trình chiếu, PowerPoint và tự đọc chữ đều dùng ảnh đã xoay. Ảnh đã xoay có thể “Tự đọc từ ảnh” lại.
- **Khung xem ảnh lớn:** nút **⟲ / ⟳** góc trên (phím **R** xoay phải, **Shift+R** xoay trái). Đóng khung xem thì hướng xoay được áp vào ảnh
  (ảnh đã lưu: lưu luôn vào hồ sơ; ảnh đang thêm: áp dụng khi bấm Lưu).
- Mỗi lần xoay, app luôn xoay từ ảnh hiện có nên chất lượng gần như không đổi; muốn trả lại thì xoay ngược lại.

### Xuất biên bản hội chẩn ra Word (bản 2.7)
Trong hồ sơ BN bấm **Biên bản HC** → chọn **ngày hội chẩn** (mặc định hôm nay) → **Tạo file Word** → **Tải xuống** (iPhone: **Lưu / Gửi file…**).
File tên dạng `PID-năm.BBHC.BN.docx` (vd `08401301-2026.BBHC.BN.docx`), mở bằng Word để sửa rồi in.
- **Họ tên, PID, ngày sinh, giới** lấy từ hồ sơ. **BS đề xuất** = chức danh + họ tên của người bấm xuất (sửa ở Cài đặt → Tài khoản).
- **Bệnh sử và kết quả khám lâm sàng/cận lâm sàng:** nội dung ô **Bệnh sử** (mỗi dòng 1 đoạn), tiếp theo là **Cận lâm sàng:** liệt kê kết luận từng ảnh theo ngày chụp,
  dạng `- MRI đùi phải (12/11/2026): …`. Ảnh chưa có kết luận thì không liệt kê.
- **Chẩn đoán** ← ô Chẩn đoán · **Giải phẫu bệnh** ← kết luận các ảnh loại GPB · **Kế hoạch điều trị** ← ô **Hướng điều trị** (mỗi dòng 1 đoạn).
- Ô không có dữ liệu in `…………………` để viết tay.

**Mẫu biên bản – làm 1 lần cho cả nhóm:** lần đầu bấm Biên bản HC, app xin file mẫu → chọn `Mau_bien_ban_hoi_chan.docx` (bản mẫu của Trung tâm đã gắn sẵn các ô).
Mẫu lưu trong kho riêng của nhóm trên Supabase (không đưa lên GitHub). Thay / tải mẫu về: **Cài đặt → Mẫu biên bản hội chẩn**.
Muốn sửa mẫu (đổi thành phần hội chẩn, thêm ô…): tải mẫu về, sửa trong Word, giữ các ô dạng `{{HO_TEN}}`, rồi **Thay mẫu khác**.
Các ô dùng được: `{{HO_TEN}}`, `{{PID}}`, `{{NGAY_SINH}}`, `{{TUOI}}`, `{{GIOI_TINH}}`, `{{BENH_SU}}`, `{{CAN_LAM_SANG}}`, `{{CHAN_DOAN}}`, `{{GIAI_PHAU_BENH}}`,
`{{KE_HOACH}}`, `{{GHI_CHU}}`, `{{BS_DE_XUAT}}`, `{{NGAY}}`, `{{THANG}}`, `{{NAM}}`, `{{NGAY_HOI_CHAN}}` (danh sách kèm giải thích có trong Cài đặt).
Ô đứng riêng 1 dòng được tách theo từng dòng của hồ sơ. Ô ở **cuối dòng sau nhãn** (vd `Kế hoạch điều trị: {{KE_HOACH}}`): dữ liệu 1 dòng nằm ngay sau nhãn,
nhiều dòng thì mỗi dòng xuống dòng ngay dưới nhãn (bản 2.7.1). Ô nằm giữa câu được gộp thành 1 dòng. Một ô dùng được nhiều chỗ (vd `{{BS_DE_XUAT}}` cho cả BS đề xuất và Thư ký).

### Xem ảnh lớn: phóng to, thu nhỏ, cuộn (bản 2.6)
Bấm vào ảnh (trong hồ sơ, Hộp thư hoặc màn đánh dấu) để mở khung xem lớn. Ảnh mở **trọn trong màn hình**.
- **Toàn ảnh**: thấy cả tờ. **Vừa ngang**: ảnh rộng bằng màn hình (tối đa 125%), **lăn chuột xuống** để đọc tiếp phần dưới. App nhớ chế độ anh chọn cho lần mở sau.
- **−  /  +**: thu nhỏ / phóng to; bấm vào số **%** để về cỡ gốc 100%.
- Máy tính: **Ctrl + lăn chuột** (Mac: **⌘ + lăn** hoặc chụm 2 ngón trên touchpad) để phóng to đúng chỗ con trỏ; **bấm đúp** vào ảnh để phóng to tại chỗ, bấm đúp lần nữa để trở lại; **giữ chuột kéo** hoặc dùng **thanh cuộn** để di chuyển.
  Phím tắt: **+ / −**, **0** toàn ảnh, **W** vừa ngang, **1** cỡ gốc, **Esc** đóng.
- iPhone: **chụm 2 ngón** để phóng to, **chạm đúp** để phóng to tại chỗ, kéo 1 ngón để di chuyển.
- Đóng: nút **×**, phím **Esc**, hoặc bấm vào nền tối ngoài ảnh.

### Chọn chữ trong ảnh để sao chép (bản 2.16)
- Chạm ảnh → nút **Chọn chữ** cạnh ô Kết luận. Ảnh không gửi đi đâu, không cần khoá.
- **Chữ của máy** (iPhone, iPad, Mac): dùng Live Text có sẵn của Apple. Nhấn giữ vào chữ trên ảnh, kéo để bôi đen, bấm **Sao chép**, rồi bấm **Dán** ở ô bên dưới.
- **App đọc** (mọi máy): app tự khoanh từng dòng chữ trên ảnh; chạm vào dòng nào thì dòng đó vào ô bên dưới, chạm lại để bỏ.
- Sửa lại trong ô nếu cần, rồi bấm **Đưa vào Kết luận** (thêm vào sau phần đang có) hoặc **Sao chép**. Nhớ bấm **Lưu** ở màn ảnh.

### Đọc kết luận bằng AI Gemini + đọc trên máy chính xác hơn (bản 2.14)
- **Đọc từ ảnh** (trên máy, miễn phí, ảnh không rời máy) giờ tự chỉnh ảnh hơi nghiêng, tăng tương phản, và **phóng to riêng vùng “Kết luận” để đọc lại** → ít sai chữ hơn với chữ nhỏ.
- Nút mới **✨ AI** cạnh **Đọc từ ảnh**: dùng **AI Gemini** của Google đọc kết luận + ngày chụp/KQ, chính xác hơn nhiều với ảnh chụp nghiêng, mờ, nhiều cột.
  - Cần **khoá Gemini miễn phí**: Cài đặt → *Đọc kết luận bằng AI* → làm theo hướng dẫn (aistudio.google.com/apikey → *Create API key* → dán vào app). Khoá chỉ lưu trên từng máy, không lên máy chủ, không nằm trong mã nguồn.
  - Chỉ chạy khi bấm, mỗi lần 1 ảnh. Lần đầu app hỏi xác nhận.
  - ⚠️ Ảnh (có thể có tên, mã BN) được **gửi lên Google**; với khoá miễn phí Google có thể lưu và cho người xem nội dung để cải thiện AI. Ảnh nhạy cảm → dùng **Đọc từ ảnh**.
  - Không bật thanh toán cho khoá thì không mất tiền; hết lượt miễn phí app sẽ báo.
- AI vẫn có thể sai – **luôn kiểm tra trước khi bấm Lưu**.

### Tự đọc ngày chụp / KQ + ô ngày trên máy tính (bản 2.5)
- Khi tự đọc ảnh, app tìm cả **ngày chụp / ngày kết quả** và điền vào ô **Ngày chụp / KQ** (chỉ khi ô còn trống).
- **Chỉ nhận ngày từ năm 2018 đến hôm nay**; bỏ qua ngày đứng sau nhãn *Ngày sinh / Sinh ngày / Năm sinh / DOB / NS* (kể cả trẻ sinh sau 2018),
  ngày trên thẻ BHYT / CCCD, ngày trong tương lai, ngày không có thật (31/02…).
- Ưu tiên: ngày có nhãn *chụp / thực hiện / làm / khám / KQ / hội chẩn / lấy mẫu / study date* → ngày ký *“…, ngày 12 tháng 11 năm 2026”* → các ngày khác (lấy ngày muộn nhất).
  Nhận các dạng 12/11/2026, 12-11-26, 2026-11-12, 12-Nov-2026, 20261112 (in trên phim).
- Nút **Đọc từ ảnh** trong ảnh giờ điền cả kết luận và ngày (hỏi trước khi thay ngày đang có).
- **Ô ngày trên máy tính** hiện dạng **dd/MMM/yyyy** (vd 12/Nov/2026); gõ tay được 12/11/2026, 12/Nov/2026, 12112026… hoặc bấm biểu tượng lịch. Trên iPhone vẫn dùng ô ngày của máy.

### Dán ảnh chụp màn hình từ máy tính (bản 2.4)
1. Mở app trên máy tính (Safari / Chrome), đăng nhập như trên iPhone.
2. Chụp vùng màn hình **vào clipboard**: Mac **⌘ + Control + Shift + 4** rồi kéo chọn vùng · Windows **Win + Shift + S**.
   (Hoặc chuột phải vào ảnh trên web / Zalo PC → *Sao chép ảnh*.)
3. Quay lại app, bấm **⌘V** (Windows **Ctrl+V**) ở **bất kỳ đâu** → màn **Đánh dấu ảnh** mở ra.
   Đang ở trang 1 BN thì BN đó được chọn sẵn. Đang mở màn Đánh dấu thì ảnh được **thêm vào lô đang làm** – cứ chụp rồi dán liên tiếp.
4. Hoặc bấm **+ → Dán ảnh từ clipboard**, hay nút **Dán ảnh** trong màn Đánh dấu (trình duyệt có thể hỏi cho phép đọc clipboard).
5. Cũng có thể **kéo – thả** file ảnh từ Finder / màn hình nền vào cửa sổ app.
Ảnh dán vào vẫn được tự đọc “Kết luận”, quét họ tên / PID như ảnh thường. Trên iPhone: chụp màn hình → chạm ảnh thu nhỏ → Sao chép → vào app bấm **+ → Dán ảnh từ clipboard**.

### Tự đọc “Kết luận” trên ảnh (bản 2.3)
Khi lưu ảnh, app đọc chữ trên ảnh (ngay trên iPhone, miễn phí), tìm mục **“Kết luận”** rồi tự điền vào ô **Kết luận** của đúng ảnh đó.
- Bật / tắt bằng ô **“Tự đọc phần Kết luận trên ảnh”** ở màn Đánh dấu ảnh (app nhớ lựa chọn). Ảnh **Lâm sàng** không đọc.
- App đọc lần lượt sau khi lưu xong, mỗi ảnh vài giây. Anh có thể đóng bảng tiến trình; app vẫn đọc tiếp.
- Nhận các kiểu: *KẾT LUẬN:*, *Kết luận hội chẩn:*, *KẾT LUẬN (CHẨN ĐOÁN GIẢI PHẪU BỆNH):*, *4. Kết luận*, *Conclusion/Impression*;
  lấy cả kết luận nhiều dòng / gạch đầu dòng; tự dừng ở *Đề nghị, Ý kiến, Hướng điều trị, Bác sĩ…, “Hà Nội, ngày…”*, chữ ký, dòng chấm.
- **Không ghi đè** kết luận đã có. Ảnh không có chữ “Kết luận” (ảnh phim) thì để trống.
- Đọc lại 1 ảnh: chạm ảnh → nút **Đọc từ ảnh** cạnh ô Kết luận → kiểm tra → **Lưu**.
- Ảnh cũ chưa có kết luận: trang hồ sơ BN hiện dải **“N ảnh chưa có kết luận – Tự đọc từ ảnh”**.
- Chữ đọc từ ảnh có thể sai vài ký tự (nhất là chữ in đậm, ảnh mờ) – **luôn liếc kiểm tra trước khi hội chẩn**.

Trên slide: ảnh nằm bên trái, khung **KẾT LUẬN** bên phải, chữ đậm **cỡ lớn nhất vừa khung (tối đa 28pt)**; ghi chú (nếu có) in nghiêng bên dưới.
Kết luận cũng được tổng hợp vào slide **Tóm tắt cận lâm sàng**.

### Quét họ tên / ngày sinh / PID từ ảnh để tạo BN mới (bản 2.1)
App **đọc chữ ngay trên iPhone** (công cụ mã nguồn mở Tesseract): miễn phí, ảnh không gửi đi đâu.
Lần đầu dùng, máy tải công cụ đọc chữ + dữ liệu tiếng Việt (~5 MB, chỉ 1 lần; dùng Wi-Fi cho nhanh).
- **Màn Đánh dấu ảnh** → **Quét họ tên / PID từ ảnh để tạo BN** → chọn ảnh có thông tin (phiếu kết quả, giấy chuyển viện, biên bản hội chẩn).
- **Ảnh trong Hộp thư hoặc trong hồ sơ** → chạm ảnh → **Quét tạo / tìm BN**. Ảnh tự xếp vào BN đó; app hỏi có xếp luôn các ảnh cùng lô không.
- **Bệnh nhân mới** (nút + ở danh sách BN) → **Quét họ tên / ngày sinh / PID từ ảnh** → chọn ảnh trong máy.

Sau khi đọc:
- Nếu **trùng PID**, hoặc trùng **họ tên + năm sinh** với hồ sơ đã có → app đưa hồ sơ đó ra để **dùng lại** (tránh tạo trùng).
- Nếu chưa có → mở form **Bệnh nhân mới** đã điền sẵn họ tên, ngày sinh, năm sinh, giới, PID. **Luôn kiểm tra lại trước khi bấm Tạo hồ sơ.**
- Mục **“Chữ đọc được từ ảnh”** hiện toàn bộ chữ app đọc được, để chép phần app chưa tự điền.

App nhận các nhãn hay gặp: *Họ và tên / Họ tên (người bệnh) / Người bệnh / Bệnh nhân / Patient name*; *Ngày sinh / Sinh ngày / Năm sinh / DOB / Tuổi*;
*PID / Mã BN / Mã người bệnh / Mã y tế / Số hồ sơ / Mã lưu trữ / ID*; *Giới tính*. Ảnh phim chỉ in tên ở góc (không có nhãn) thì app đoán tên và ghi chú “đoán”.
Đọc tốt nhất với ảnh chụp thẳng, rõ, đủ sáng; chữ viết tay thường không đọc được.

## Thành phần

| Thư mục / file | Vai trò |
|---|---|
| `index.html`, `app.js`, `styles.css`, `manifest.webmanifest`, `icons/` | Giao diện (đưa lên GitHub Pages) |
| `config.js` | **Anh sửa** – địa chỉ + khoá công khai của Supabase |
| `ocr.js` | Đọc chữ trên ảnh + tách họ tên / ngày sinh / PID (bản 2.1) |
| `textpick.js` | Màn Chọn chữ trên ảnh để sao chép / đưa vào Kết luận (bản 2.16) |
| `ai.js` | Nút ✨ AI: đọc kết luận bằng Gemini, khoá lưu trên máy (bản 2.14) |
| `bbhc.js` | Điền mẫu biên bản hội chẩn Word (bản 2.7) |
| `video.js` | Đọc thông tin, ảnh bìa và nén video trên máy (bản 2.9) |
| `supabase/schema.sql` = `supabase/1_SQL_chep_vao_Supabase.txt` | Cơ sở dữ liệu + phân quyền (chạy 1 lần). Mở bản `.txt` để chép |

Máy chủ: **Supabase** gói miễn phí (đăng nhập, cơ sở dữ liệu, kho ảnh riêng tư). Không bắt buộc tài khoản AI (nút ✨ AI cần khoá Gemini miễn phí, tuỳ chọn).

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
   (Chạy lại file nhiều lần cũng được, không mất dữ liệu. File đã có phần **cấp quyền** ở cuối – Supabase từ 2026 bắt buộc phần này.)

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

### Bước 4 – Đưa app lên mạng (GitHub Pages)
1. GitHub → tạo repo mới, vd **`hoso-bn`** (Public cũng được: code không chứa bí mật, dữ liệu được bảo vệ bằng phân quyền trong database).
2. **Add file → Upload files** → kéo thả `index.html`, `app.js`, `ocr.js`, `ai.js`, `textpick.js`, `styles.css`, `config.js`, `manifest.webmanifest` và thư mục `icons`.
   **Cập nhật từ bản 2.9 lên 2.10 / 2.11:** chỉ cần tải lên 1 file `app.js`; các file khác giữ nguyên.
   **Lên 2.14:** tải `app.js`, `ocr.js` và file mới `ai.js`.
   **Lên 2.15** (thêm loại ảnh Siêu âm): tải `app.js` và `ocr.js`; không cần chạy thêm SQL.
   **Lên 2.16** (chọn chữ trong ảnh): tải `app.js`, `ocr.js`, `styles.css` và file mới `textpick.js`.
   (Đang ở bản cũ hơn 2.9: tải thêm `bbhc.js`, `video.js`, `styles.css`.)
   (Nếu đang ở bản cũ hơn 2.5: tải thêm `ocr.js`.)
   Database cần các cột mới: chạy `supabase/4_SQL_them_ngay_sinh.txt` và `supabase/5_SQL_them_benh_su_huong_dieu_tri.txt`, `supabase/7_SQL_them_ngay_gio_phau_thuat.txt`.
   Nếu chưa chạy, app vẫn lưu được hồ sơ nhưng báo trường nào chưa lưu.
   **Bản vá bảo mật (12/2026):** database tạo từ bản 2.5 trở về trước chạy thêm `supabase/6_SQL_va_loi_bao_mat.txt` (file `1_SQL` mới đã gồm sẵn phần này).
3. Repo → **Settings → Pages** → *Deploy from a branch* → `main` / `(root)` → Save. Sau 1–2 phút có địa chỉ `https://<tên-github>.github.io/hoso-bn/`.
4. Supabase: **Authentication → URL Configuration** → **Site URL** = địa chỉ trên (để link xác nhận email / đặt lại mật khẩu mở đúng app).
5. (Tuỳ chọn) **Authentication → Sign In / Providers → Email**: tắt *Confirm email* nếu muốn đồng nghiệp đăng ký xong dùng ngay.

### Bước 5 – Cài lên iPhone và mời đồng nghiệp
1. Mở địa chỉ app bằng **Safari** → **Chia sẻ** → **Thêm vào MH chính**. Đăng ký → **Tạo nhóm** (vd “Trung tâm Sarcoma”).
2. **Cài đặt → Chia sẻ lời mời** (gửi qua Zalo). Đồng nghiệp mở link, đăng ký, mã nhóm điền sẵn. Trưởng nhóm có thể **Đổi mã** và **Xoá** thành viên.

---

## Lưu ý

- **Dữ liệu bệnh nhân**: ảnh hồ sơ có định danh là dữ liệu cá nhân nhạy cảm. Ảnh lưu trên máy chủ Supabase ở vùng chọn khi tạo dự án (dự án hiện tại: Seoul, Hàn Quốc). Nên trao đổi với phòng CNTT / pháp chế bệnh viện trước khi dùng với dữ liệu thật, và dùng mật khẩu mạnh.
- **Bảo mật đã có**: kho ảnh riêng tư (link xem ảnh hết hạn sau 1 giờ); mỗi nhóm chỉ thấy dữ liệu của nhóm mình; chỉ người tải lên hoặc trưởng nhóm được xoá ảnh; chỉ người tạo hoặc trưởng nhóm được xoá hồ sơ BN; hàm kiểm tra quyền nằm ngoài API, người chưa đăng nhập không gọi được hàm nào; mật khẩu được Supabase lưu dạng băm (bcrypt).
- **Security Advisor của Supabase** (sau bản vá 6) còn 2 loại nhắc, không phải lỗi:
  - 4 hàm `create_team`, `join_team`, `regenerate_join_code`, `regenerate_ingest_token` gọi được khi đã đăng nhập. Đây là chủ ý: app cần 3 hàm đầu để tạo / vào nhóm và đổi mã nhóm. Mỗi hàm tự kiểm tra người gọi; vào nhóm phải có mã đúng, đổi mã nhóm phải là trưởng nhóm.
    Hàm `regenerate_ingest_token` còn sót từ tính năng Phím tắt đã gỡ (bản 2.10), app không gọi nữa; để lại không ảnh hưởng gì.
  - *Leaked password protection* (chặn mật khẩu đã bị lộ) chỉ bật được từ gói Pro.
- **Chi phí**: gói miễn phí Supabase có 1 GB kho ảnh ≈ 1.500–2.000 ảnh (app tự nén ảnh về cạnh dài 2000 px). Gói miễn phí có thể tạm dừng dự án nếu lâu không có ai dùng – vào supabase.com bấm khôi phục.
- **Chưa hỗ trợ**: tệp PDF (chụp màn hình trang PDF rồi thêm như ảnh), ảnh DICOM gốc.

## Khi gặp lỗi

| Hiện tượng | Cách xử lý |
|---|---|
| “Chưa cấu hình kết nối máy chủ” | Kiểm tra `config.js` đã điền đúng và đã tải lên GitHub |
| Quét ảnh báo “Không tải được công cụ đọc chữ” | Kiểm tra mạng; lần đầu cần tải ~5 MB |
| Lưu hồ sơ báo “CHƯA lưu được ngày sinh / bệnh sử / hướng điều trị” | Chạy `supabase/4_SQL…` và `supabase/5_SQL…` trong SQL Editor |
| “permission denied for table …” | Chạy file `supabase/3_SQL_cap_quyen_chay_them.txt` trong SQL Editor (hoặc chạy lại toàn bộ file 1_SQL mới), rồi tải lại app |

Phiên bản 2.16.0 · database: bản vá bảo mật 6 (12/2026)
