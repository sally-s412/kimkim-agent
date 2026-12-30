# Chuyển dữ liệu

Bản 3 lưu mỗi không gian trong một tệp: `desk-v3/personal.json` và `desk-v3/work.json`.

- Bản 4 **chỉ đọc** hai tệp đó, không sửa, không xoá. Chúng chính là bản sao lưu.
- Lần đầu mở, việc, chat và bản nháp email được đổi sang dạng mới trong bộ nhớ; tệp mới trong `kim-v4/` chỉ được ghi khi có thay đổi đầu tiên.
- Chat cũ được chuyển khi bạn mở và nhắn tiếp.
- Có kiểm thử so sánh tệp cũ từng byte nội dung sau khi dùng bản mới (`tests/e2e/life.test.ts`).

## Trước khi đưa lên bản chính

Trong bản cũ, bấm xuất dữ liệu để có thêm một bản sao JSON trên máy.

## Quay lại bản 3

Trên Vercel, mở lần triển khai cũ và chọn Instant Rollback. Bản 3 đọc lại `desk-v3/` như chưa có gì xảy ra. Việc và chat tạo trong bản 4 không tự về bản 3; dùng **Cài đặt, Tải bản sao** để giữ.
