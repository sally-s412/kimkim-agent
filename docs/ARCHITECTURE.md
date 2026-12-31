# Kiến trúc

```
Trình duyệt (PWA)                       Vercel Functions                  Bên ngoài
components/  giao diện
lib/client/  trạng thái, giọng nói  →   app/api/*       cửa vào, kiểm quyền
             đọc tệp ngay trên máy      lib/server/*    AI, công cụ, lưu trữ  →  OpenRouter (miễn phí)
             IndexedDB: bản sao offline                                       →  Vercel Blob (riêng tư)
                       lib/shared/*  kiểu dữ liệu, thao tác, ngày giờ (dùng chung hai bên)
```

## Dữ liệu

| Tệp trong Blob | Nội dung |
|---|---|
| `kim-v4/{space}/workspace.json` | Việc, trí nhớ, danh sách chat, yêu cầu duyệt, nhật ký, cài đặt |
| `kim-v4/{space}/chats/{id}.json` | Tin nhắn của một cuộc trò chuyện |
| `kim-v4/files/{id}.jpg` | Ảnh đã thu nhỏ |
| `kim-v4/auth.json` | Passkey, số lần sai, phiên bản phiên đăng nhập |
| `kim-v4/ai.json` | Khoá AI đã mã hoá |

`space` là `personal` hoặc `work`; hai không gian không đọc được của nhau.

Mọi thay đổi là một **thao tác** (`lib/shared/ops.ts`). Trình duyệt áp dụng ngay rồi gửi lên; máy chủ áp dụng cùng hàm đó lên bản mới nhất, ghi kèm `ifMatch`, trùng thì đọc lại và thử lại. Vì vậy hai thiết bị sửa cùng lúc không ghi đè nhau. Mất mạng thì hàng đợi nằm trong IndexedDB và gửi sau.

Gói Hobby cho khoảng 2.000 lần ghi/liệt kê Blob mỗi tháng, nên mỗi lượt chat chỉ ghi một lần; danh sách chat chỉ ghi khi có chat mới hoặc đã cũ hơn 10 phút.

## Một lượt trò chuyện

1. `POST /api/chat` nhận tin nhắn mới và `afterId` (tin nhắn đứng trước). Lịch sử lấy từ máy chủ, không tin trình duyệt.
2. Lệnh rõ ràng ("thêm việc…", "hôm nay cần làm gì") chạy ngay bằng mã, không tốn lượt AI.
3. Chọn mô hình đã xác minh miễn phí, tối đa hai nhóm dự phòng. Mô hình chủ chọn được gọi trước và gọi một mình; nếu nó bận hoặc không còn trong danh sách miễn phí thì dùng nhóm dự phòng. Mức suy nghĩ được đổi sang mức mô hình đó chấp nhận (`thinking` trong `lib/server/free-models.ts`). Plugin bị tắt thì công cụ của nó không được gửi đi. Các lựa chọn khai báo ở `lib/shared/choice.ts` và lưu trong `settings`.
4. Chỉ gửi kèm hồ sơ cơ bản và những trí nhớ có từ trùng với câu hỏi (`recall`).
5. Công cụ chỉ trả kết quả **sau khi** đã lưu xong, nên thẻ trên màn hình luôn là dữ liệu thật.
6. Rời trang hay mất mạng, máy chủ vẫn viết nốt và lưu. Bấm Dừng thì phần đang thấy là phần được giữ.

## Ứng dụng khác

`lib/server/apps/` đọc bốn ứng dụng của San San, `app/api/apps/route.ts` lo kết nối, `lib/shared/apps.ts` giữ kiểu dữ liệu chung. Không có đường nào ghi ngược lại.

| Ứng dụng | Kết nối bằng | Nằm ở đâu |
|---|---|---|
| KimPay | đăng nhập; trình duyệt tự suy khoá từ mật khẩu | cookie HttpOnly đã niêm phong của riêng máy đó, 60 ngày, tự gia hạn |
| KimKim Bistro | mã đồng bộ 24 ký tự | `apps.json`, niêm phong |
| KimNotes | đăng nhập một lần, chỉ giữ phiên | `apps.json`, niêm phong |
| Lịch | địa chỉ iCal bí mật | `apps.json`, niêm phong |

- Sổ KimPay được mã hoá đầu cuối. Máy chủ chỉ mở nó trong bộ nhớ cho đúng một yêu cầu rồi bỏ. Các phép tính trong `kimpay.ts` theo đúng `calc.ts` của KimPay.
- Địa chỉ lịch chỉ được trỏ về Google, Outlook, iCloud, không theo chuyển hướng, tối đa 6 MB.
- Chữ trong KimNotes nằm trong bộ nhớ máy chủ và chỉ tải thêm phần thay đổi. Sổ khoá không được giữ chữ nào.
- Mô hình chỉ nhận công cụ của ứng dụng đã kết nối, và chỉ nhận dữ liệu khi gọi công cụ. Kết quả đó nằm trong lịch sử trò chuyện như mọi câu trả lời.
- Khi một ứng dụng đổi giao thức, sửa tệp cùng tên trong `lib/server/apps/`. `KIM_APPS_URL` cho phép chạy `tests/e2e/apps.test.ts` với mã máy chủ thật của các ứng dụng thay cho bản đóng thế.

## Quyền tự quyết

| Kim tự làm | Kim phải xin duyệt |
|---|---|
| Thêm, sửa, đánh dấu xong việc; ghi nhớ | Xoá việc; quên; gửi email |

Email được chuyển sang ứng dụng thư của bạn, bạn là người bấm gửi. Kim không bao giờ nói "đã gửi".

## Nhiều người dùng

- `lib/server/who.ts`: mọi hàm đọc hay ghi dữ liệu riêng đều nhận một `Who`; thiếu thì không biên dịch được. `guard()` trả về `Who` của phiên.
- Chủ nhà dùng thư mục gốc `kim-v4/` như trước. Người khác ở `kim-v4/u/<mã>/`, mã là băm của số tài khoản Google. Bên trong có `auth.json`, `ai.json`, `apps.json`, `personal/`, `work/`, `files/`.
- `people.json` ở gốc giữ lời mời và danh sách người dùng. Chỉ chủ nhà đọc và sửa được, qua `/api/people`; nó không chứa nội dung của ai.
- Phiên của thành viên được niêm phong bằng khoá khác với phiên chủ nhà, vì các bản triển khai cũ chỉ biết một người và không được phép hiểu nhầm.
- Trình duyệt gửi kèm `x-kim-who`. Trang còn mở của người trước bị từ chối khi người khác đã đăng nhập, rồi bản sao trên máy được xoá.
- Xoá tài khoản: đóng `auth.json` trước rồi xoá cả thư mục. Máy chủ khác đang chạy nhận ra trong tối đa một phút.

## Bảo mật

- Đăng nhập Google (`app/api/auth/google`) đi qua Firebase (`lib/server/firebase.ts`): Firebase trao đổi mã và kiểm câu trả lời của Google; `state` và phiên Firebase nằm trong cookie đã niêm phong, dùng trong 10 phút. Chỉ tài khoản chủ nhà đã liên kết, hoặc email đã xác minh và đã được mời, mới mở được phiên. Không giữ token nào.
- Chủ nhà vào bằng mật mã đặt ở máy chủ, Google đã liên kết, hoặc passkey (Face ID/vân tay). Người được mời vào bằng Google hoặc passkey của họ. Sai nhiều lần thì khoá tăng dần.
- Phiên là cookie `__Host-`, HttpOnly, mã hoá; "Đăng xuất mọi thiết bị" vô hiệu mọi phiên.
- Mọi API kiểm phiên và nguồn gốc yêu cầu. Khoá AI không bao giờ xuống trình duyệt.
- CSP chỉ cho kết nối về chính ứng dụng. Ảnh từ xa trong câu trả lời đổi thành liên kết.
- Nội dung tệp đính kèm được đánh dấu là dữ liệu. Hành động khó đảo ngược luôn cần bấm duyệt, nên một tệp có cài lệnh cũng không tự xoá hay gửi gì được.

## Kim

Artwork từ bộ ảnh của San San. `components/kim/Kim.tsx` ghép 8 lớp (tai, thân, mắt, mí, hàm) và điều khiển bằng lò xo; 12 trạng thái là 12 bộ số trong `FACES`. Các tư thế còn lại là ảnh tĩnh cho từng khoảnh khắc (`POSES`). Hàm chỉ động khi trình duyệt báo đang phát tiếng thật. Bật "giảm chuyển động" thì Kim đứng yên.

## Thiết kế

Nền là một bầu trời **xanh dương gradient** đổi theo giờ (rạng sáng, trưa, chiều tối, đêm); giao diện tối luôn là trời đêm. Màu xanh làm bộ lông nâu cam của Kim nổi bật, và màu lông chỉ dùng cho hai thứ cần chú ý: ngôi sao quan trọng và số việc chờ duyệt. Kim đứng sau "chiếc bàn" là ô nhập; khi trò chuyện, Kim ló đầu trên mép ô nhập. Token nằm ở đầu `app/globals.css`.
