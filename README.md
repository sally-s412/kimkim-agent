# KimKim Agent

Trợ lý AI cá nhân của San San. Mở ứng dụng, nói chuyện với Kim, Kim lo phần còn lại.

## Chạy trên máy

Cần Node.js 22 trở lên.

```bash
npm install
```

```bash
KIM_PASSCODE=mat-ma-cua-ban KIM_SECRET=mot-chuoi-dai-bat-ky npm run dev
```

Mở `http://localhost:3000`. Dữ liệu nằm trong thư mục `.data`.

## Đưa lên Vercel (gói Hobby)

1. Dự án phải có sẵn Blob Store (bản cũ đã dùng). Giữ nguyên `BLOB_READ_WRITE_TOKEN`.
2. Thêm biến `KIM_PASSCODE` (ít nhất 8 ký tự) và `KIM_SECRET` cho cả Preview và Production.
3. Triển khai bản xem trước, mở thử, rồi mới đưa lên bản chính.
4. Đăng nhập một lần, bấm **Kết nối miễn phí** một lần. Khoá được mã hoá trên máy chủ và dùng chung cho mọi thiết bị.

Bản xem trước đọc và ghi vào `kim-v4-preview/`, tách hẳn dữ liệu thật ở `kim-v4/`.

## Bật đăng nhập bằng Google (không bắt buộc, miễn phí)

Dùng chung project Firebase với KimPay được.

1. [Firebase](https://console.firebase.google.com): *Authentication > Sign-in method*, bật **Google**. *Authentication > Settings > Authorized domains*, thêm `kimkim-agent.vercel.app`.
2. [Google Cloud](https://console.cloud.google.com/apis/credentials), đúng project đó: mở **Web client (auto created by Google Service)**, ở *Authorized redirect URIs* thêm `https://kimkim-agent.vercel.app/api/auth/google`, không có gạch chéo cuối.
3. Firebase, *Project settings > General*: chép **Web API Key**. Trên Vercel thêm biến `FIREBASE_API_KEY`, chỉ cho **Production**, rồi Redeploy.
4. Vào KimKim bằng mật mã, mở **Cài đặt**, bấm **Liên kết tài khoản Google**.

Mời người khác: **Cài đặt > Mọi người**, nhập email Google của họ, tối đa 10 người. Kho Blob miễn phí dùng chung cho cả nhà, nên chỉ mời người quen.

Đừng giới hạn khoá này theo trang web (HTTP referrer), vì máy chủ là nơi dùng nó. App chỉ xin mã định danh, email và tên. Muốn tắt, xoá biến đó rồi Redeploy.

## Kiểm thử

```bash
npm run typecheck && npm test
```

```bash
npm run build && npm run test:e2e
```

Kiểm thử đầu-cuối cần Playwright và Chromium (`npm i -D playwright && npx playwright install chromium`). Chúng chạy bản build thật với một máy chủ AI giả nói cùng giao thức, nên không tốn lượt nào.

## Chi phí

Ứng dụng không có đường nào dẫn tới mô hình trả phí. Có ba lớp chặn:

1. Mã nguồn chỉ chọn mô hình có tên kết thúc `:free` (hoặc `openrouter/free`) **và** mọi giá niêm yết bằng 0. Danh sách được tải lại sau tối đa 6 giờ. Không tải được thì dừng.
2. Mỗi yêu cầu kèm `max_price = 0`, để chính OpenRouter từ chối nếu giá khác 0.
3. Khoá tạo khi kết nối bị giới hạn 0,01 USD và hết hạn sau 1 năm.

## Tài liệu

- [Kiến trúc](docs/ARCHITECTURE.md)
- [Chuyển dữ liệu và quay lại bản cũ](docs/MIGRATION.md)
- [Thay đổi](CHANGELOG.md)
