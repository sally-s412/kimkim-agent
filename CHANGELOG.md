# Thay đổi

## 4.4.0 (31/12/2026)

**Mỗi người một tài khoản.** Chủ nhà mời bằng email trong Cài đặt, mục Mọi người. Người được mời đăng nhập bằng Google.

- Việc, trí nhớ, trò chuyện, ảnh, tên gọi, khuôn mặt hoặc vân tay, kết nối AI và ứng dụng khác đều riêng từng người.
- Dữ liệu của chủ nhà ở nguyên chỗ cũ, không phải chuyển.
- Mỗi người tự kết nối OpenRouter miễn phí của mình. Khoá đặt trên máy chủ chỉ dành cho chủ nhà.
- Chủ nhà gỡ một người, hoặc người đó tự xoá tài khoản, thì toàn bộ dữ liệu của họ bị xoá.
- Hai người dùng chung một trình duyệt không thấy và không ghi nhầm vào của nhau.
- Đổi được tên Kim gọi bạn. Mật mã nay là lối vào riêng của chủ nhà, nằm sau một nút.

## 4.3.0 (31/12/2026)

- **Đăng nhập bằng Google**, qua Firebase như KimPay. Liên kết một lần trong Cài đặt, sau đó mở KimKim bằng đúng tài khoản đó. Tài khoản khác bị từ chối. Mật mã và khuôn mặt, vân tay vẫn dùng được.
- Nút Google chỉ hiện khi đã thêm `FIREBASE_API_KEY` trên Vercel, cách làm ở README.
- Màn hình đăng nhập chào chung cho mọi người và luôn thấy rõ mặt Kim: hai cột trên máy tính và khi xoay ngang, một cột trên điện thoại và máy tính bảng.

## 4.2.0 (31/12/2026)

**Kết nối các ứng dụng khác**, ở mục Ứng dụng trên thanh bên. Kim chỉ đọc, không sửa gì bên đó.

- **KimPay**: tổng chi, theo nhóm, ngân sách, hoá đơn sắp tới, tìm khoản chi. Mật khẩu không rời trình duyệt; mỗi máy kết nối riêng. Khoản chi mới được điền sẵn để bạn tự bấm Lưu trong KimPay.
- **Lịch** Google, Outlook, iCloud qua địa chỉ iCal bí mật, kể cả lịch lặp, buổi dời và buổi huỷ.
- **KimNotes**: tìm trong ghi chú. Sổ khoá PIN và sổ trong thùng rác không được đọc.
- **KimKim Bistro**: bữa ăn đã chọn hoặc gợi ý, đồ trong bếp.
- KimFilm và KimKim Studio giữ mọi thứ trên máy nên chỉ có nút mở nhanh.
- Hỏi ngắn như "hôm nay tiêu bao nhiêu", "tối nay ăn gì", "lịch hôm nay" được trả lời ngay, không qua AI, không tốn lượt.
- Tắt được cả nhóm trong menu dấu cộng.

**Giao diện**

- Trang chủ có thẻ Hôm nay: việc, sự kiện, bữa tới và số đã tiêu; tích xong ngay tại chỗ, lỡ tay thì tích lại.
- Gợi ý câu tiếp theo dưới câu trả lời cuối.
- Kim đổi dáng theo lúc: xong hết việc, khuya, giờ trưa, sáng Chủ nhật, dịp lễ, khi bạn gửi ảnh hay tài liệu.

## 4.1.2 (30/12/2026)

- Khung app đứng yên trên iPhone. Trước đây sau khi gõ chữ, iOS đẩy cả trang lên rồi không trả về, nên phần đầu chui dưới đồng hồ và hở một khoảng ở đáy. Nay trang tự về đúng chỗ khi bàn phím đóng, khi quay lại app, và ngón tay chỉ kéo được những danh sách thật sự cuộn (`lib/client/frame.ts`).
- Icon app và favicon mới: Kim quấn khăn, đội vịt vàng, trên nền xanh dương.

## 4.1.1 (30/12/2026)

- Kim nói lại đúng giọng gốc: thân thiện, xưng mình, nhẹ nhàng khi chưa làm được, không cộc hay kiêu. Các câu có sẵn trong app cũng đổi theo.
- Khi mô hình hỏng giữa luồng hoặc trả về rỗng, Kim chuyển sang mô hình miễn phí khác và thử lại mô hình đầu thêm một lần.
- Báo đúng lý do (đông, chính sách riêng tư, bị từ chối) kèm nguyên văn từ dịch vụ, thay vì luôn nói "đang đông".
- Khung chat không còn bị đẩy lên khi mở từ màn hình chính iPhone.

## 4.1.0 (30/12/2026)

- **Icon ứng dụng và favicon** là gương mặt KimKim, kể cả `favicon.ico`.
- **Khung chat** hai tầng: ô nhập ở trên, thanh công cụ ở dưới.
- **Menu mô hình**: chọn trong các mô hình miễn phí đã xác minh hoặc để Kim tự chọn, chọn mức suy nghĩ, xem số lượt còn lại. Tên mô hình trả lời hiện dưới mỗi câu.
- **Menu dấu cộng**: tệp, ảnh, chụp; bật tắt plugin Lịch và việc, Trí nhớ, Soạn email; phong cách trả lời.
- **Trang chủ và thanh bên** sắp lại; mục tài khoản nằm cuối thanh bên.

## 4.0.0 (31/12/2026)

Làm lại toàn bộ.

- **Kim**: dùng bộ ảnh mới; chớp mắt, liếc, vểnh tai, nghiêng đầu, mấp máy theo giọng đọc, phản ứng khi chạm.
- **Giao diện**: nền xanh dương gradient đổi theo giờ, sáng và tối.
- **Trò chuyện**: trả lời chạy chữ, nhớ nhiều lượt, sửa, trả lời lại, dừng, viết tiếp, bảng và mã, tệp và ảnh, đọc to, ghim, lưu trữ, tìm kiếm, trò chuyện tạm.
- **Giọng nói**: nghe tiếng Việt, hiện chữ tức thì, tự biết khi nói xong, đọc trả lời, chạm để ngắt.
- **Công cụ**: xếp nhiều việc một lúc, báo trùng giờ, nhắc qua Lịch của máy, nháp email, ghi nhớ và quên.
- **Duyệt và nhật ký**: xoá, quên và email luôn chờ bạn.
- **Đăng nhập**: mật mã và passkey thay cho khoá theo từng trình duyệt; kết nối AI một lần cho mọi máy.
- **Chi phí**: xác minh giá bằng 0 trước khi gọi, trần giá 0, hiện số lượt còn lại.
- **PWA**: icon và màn hình khởi động có mặt Kim, mở và ghi việc khi mất mạng.
- Dữ liệu bản 3 được chuyển sang, bản gốc giữ nguyên.

## 3.x

Trợ lý bàn làm việc: việc cần làm, hỏi đáp từng câu, nháp email.
