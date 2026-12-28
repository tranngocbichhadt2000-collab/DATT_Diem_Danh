# Hệ thống quản lý điểm danh sinh viên

Ứng dụng web điểm danh bằng mã QR cho ba vai trò: sinh viên, giảng viên và thư ký khoa (admin).
Chạy giống nhau trên Windows và macOS.

- **Sinh viên:** xem lịch học, điểm danh bằng QR hoặc mã 6 số, xem lịch sử, nhận thông báo.
- **Giảng viên:** mở phiên điểm danh, theo dõi ai đã đến, sửa kết quả, điểm danh bù, xem thống kê.
- **Admin:** quản lý tài khoản, môn học, lớp học phần, thời khóa biểu (nhập từ Excel), dữ liệu điểm danh, báo cáo và xuất Excel.

Công nghệ: React, Node.js, Express, MongoDB.

## 1. Cần cài trước

|                           | Windows                                                                              | macOS                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| **Node.js** 22.22 trở lên | Bản LTS tại [nodejs.org](https://nodejs.org)                                         | Bản LTS tại [nodejs.org](https://nodejs.org)                                                    |
| **MongoDB** (chọn một)    | [Docker Desktop](https://www.docker.com/products/docker-desktop/) hoặc MongoDB Atlas | [Docker Desktop](https://www.docker.com/products/docker-desktop/), OrbStack, hoặc MongoDB Atlas |

Kiểm tra bằng `node -v`. Trên Windows hãy dùng PowerShell hoặc Terminal.

> Không dùng bản MongoDB cài rời trên máy: app cần MongoDB dạng _replica set_, còn bản cài rời mặc định không phải. Docker trong dự án và Atlas đều đã đúng.

## 2. Cài đặt

Mở terminal trong thư mục dự án rồi chạy lần lượt:

```
npm install
npm run setup
npm run db
npm run seed
```

| Lệnh            | Việc nó làm                                                   |
| --------------- | ------------------------------------------------------------- |
| `npm run setup` | Tạo file `.env` với khóa bí mật ngẫu nhiên                    |
| `npm run db`    | Chạy MongoDB bằng Docker ở cổng 27018 (bỏ qua nếu dùng Atlas) |
| `npm run seed`  | Nạp dữ liệu mẫu, tính theo ngày hôm nay                       |

### Dùng MongoDB Atlas thay cho Docker

1. Tạo cluster miễn phí tại [mongodb.com/atlas](https://www.mongodb.com/atlas), tạo một database user.
2. Ở mục **Network Access**, cho phép địa chỉ IP của máy bạn. Khi đưa app lên mạng, thêm cả địa chỉ của máy chủ (xem mục 9).
3. Trong Atlas, bấm **Connect → Drivers** và chép chuỗi kết nối. Mở `.env`, dán vào sau `MONGODB_URI=`, thay chỗ mật khẩu bằng mật khẩu của database user, rồi thêm tên database `attendance_demo` ngay sau `.mongodb.net/` (trước dấu `?`).
4. Chạy `npm run seed`. Với database trên mạng, lệnh này chỉ nạp khi database đang trống.

## 3. Chạy app

**Để demo** (một địa chỉ duy nhất, chạy nhanh nhất):

```
npm run build
npm start
```

Mở <http://localhost:4000>.

**Để sửa code** (tự tải lại khi lưu file):

```
npm run dev
```

Mở <http://localhost:5173>. Bấm `Ctrl + C` để dừng.

## 4. Tài khoản demo

Mật khẩu của mọi tài khoản: `123456`

| Vai trò    | Tài khoản             |
| ---------- | --------------------- |
| Admin      | `ADMIN`               |
| Giảng viên | `GV001` (đến `GV004`) |
| Sinh viên  | `SV001` (đến `SV060`) |

GV001 dạy một lớp có buổi học đúng hôm nay, và SV001 học lớp đó. **Hãy chạy `npm run seed` lại vào ngày demo**, ngay trước giờ trình bày. Lệnh này xóa dữ liệu mẫu cũ và nạp lại từ đầu, nên các tab đang mở sẽ phải đăng nhập lại.

Nếu dùng Atlas: lệnh này không tự xóa dữ liệu trên mạng. Trước khi chạy lại, hãy vào **Browse Collections** trên trang Atlas và xóa database `attendance_demo`.

## 5. Kịch bản demo (khoảng 8 phút)

Chuẩn bị: laptop và điện thoại **cùng một Wi-Fi**, laptop nối máy chiếu. Mở Docker rồi chạy lần lượt (dùng Atlas thì bỏ dòng đầu):

```
npm run db
npm run seed
npm run build
npm start
```

1. **Mở phiên.** Trên laptop, đăng nhập `GV001`. Ở **Hôm nay**, bấm **Mở điểm danh** rồi **Bắt đầu**. Bấm nút toàn màn hình.
2. **Quét QR.** Dùng camera của điện thoại quét mã, mở link, đăng nhập `SV001`. Điện thoại báo _Điểm danh thành công_, và tên hiện ra trên màn hình chiếu sau khoảng 2 giây.
3. **Chống điểm danh hộ.** Trên cùng điện thoại đó, đăng xuất, đăng nhập `SV002`, quét lại: app báo thiết bị này đã điểm danh cho sinh viên khác. Mã QR và mã số đổi sau mỗi 20 giây, nên ảnh chụp gửi cho bạn sẽ hết hạn.
4. **Nhập mã.** Trên thiết bị khác (hoặc cửa sổ ẩn danh), đăng nhập `SV003`, bấm **Điểm danh**, nhập mã 6 số đang chiếu.
5. **Đóng phiên.** Bấm **Đóng điểm danh**. Những người chưa điểm danh bị tính vắng và nhận thông báo.
6. **Sửa kết quả.** Bấm **Sửa kết quả**, đổi một sinh viên từ _Vắng_ sang _Có phép_, ghi chú rồi lưu. App lưu lại ai sửa, sửa gì, lúc nào.
7. **Thống kê.** Mở **Thống kê**, chọn lớp **INT2211 01** (lớp vừa điểm danh) để xem tỉ lệ từng buổi và sinh viên có nguy cơ, bấm **Xuất Excel**.
8. **Admin.** Đăng nhập `ADMIN`: xem **Tổng quan**, **Báo cáo**, tìm trong **Dữ liệu điểm danh**, và thử **Thời khóa biểu → tải file mẫu → nhập Excel**.

## 6. Quy tắc điểm danh

- Mặc định phiên mở 15 phút, đến sau 10 phút tính là **muộn**. Giảng viên chỉnh được khi mở.
- **Tỉ lệ vắng** = số buổi vắng không phép / tổng số buổi trong lịch (không tính buổi hủy). Muộn vẫn tính là có đi học. Ngưỡng mặc định 20%, chỉnh được theo từng lớp.
- **Tỉ lệ đi học** trong báo cáo = (có mặt + muộn) / tổng số kết quả của những buổi đã đóng điểm danh. Buổi chưa điểm danh không được tính.
- Mỗi thiết bị chỉ điểm danh được cho một sinh viên trong một phiên.
- Buổi quên điểm danh có thể **điểm danh bù** sau khi kết thúc.
- **Học kỳ hiện tại** là học kỳ gần nhất đã có buổi học bắt đầu. Tạo sẵn lớp cho học kỳ sau không làm đổi số liệu đang xem.
- Lỡ đóng điểm danh thì bấm **Mở lại điểm danh** trong ngày, ở **Hôm nay**, trong danh sách buổi học của lớp, hoặc ở trang kết quả.
- Nhập thời khóa biểu từ Excel thay các buổi sắp tới của những lớp có trong file. File làm một lớp mất hết buổi sắp tới sẽ bị từ chối; lịch mới ít buổi hơn lịch cũ thì app cảnh báo trước khi xác nhận.

## 7. Xử lý lỗi thường gặp

**Điện thoại quét được mã nhưng không mở được trang**

- Kiểm tra laptop và điện thoại cùng Wi-Fi. Tắt dữ liệu di động và VPN trên điện thoại.
- Windows: khi Node.js chạy lần đầu, tường lửa sẽ hỏi. Hãy chọn **Allow access** cho mạng **Private**. Nếu lỡ bấm từ chối: _Windows Security → Firewall & network protection → Allow an app through firewall_, bật cho **Node.js**. Kiểm tra Wi-Fi đang ở chế độ **Private network**.
- Nhiều Wi-Fi trường học chặn các thiết bị nhìn thấy nhau. Khi đó hãy **phát Wi-Fi từ điện thoại** (điểm phát sóng cá nhân) và cho laptop kết nối vào. Nên thử trước ngày demo.
- Nếu laptop có nhiều mạng (Docker, VPN, máy ảo), chọn địa chỉ khác trong ô địa chỉ ngay dưới mã QR. App nhớ lựa chọn này cho các lần sau.

**Điện thoại báo "Chưa nhận được kết quả"**

Mạng bị ngắt trước khi có câu trả lời, nên có thể đã được điểm danh rồi. Kết nối lại rồi bấm **Thử lại**: nếu lần trước đã lưu, app báo lại đúng kết quả đó, kể cả khi mã đã đổi.

**Trong app không có nút "Quét mã QR"**

Trình duyệt chỉ cho trang web dùng camera qua HTTPS, còn trong mạng nội bộ app chạy HTTP. Hãy dùng **ứng dụng camera** của điện thoại để quét, hoặc nhập mã 6 số. Khi đưa app lên mạng có HTTPS, nút này sẽ hiện ra.

**`Cannot listen on port 4000` hoặc `Port 5173 is already in use`**

Có chương trình khác đang dùng cổng đó, thường là một lần chạy trước chưa tắt. Tắt terminal cũ, hoặc với cổng 4000 thì đổi `PORT` trong `.env` (chỉ dùng cho `npm start`).

**`npm run db` báo lỗi**

Docker chưa chạy. Mở Docker Desktop, chờ đến khi báo _running_ rồi chạy lại.

**`connect ECONNREFUSED 127.0.0.1:27018`**

MongoDB chưa chạy, thường gặp sau khi khởi động lại máy. Chạy `npm run db`.

**`MongoDB must run as a replica set`**

`MONGODB_URI` đang trỏ tới bản MongoDB cài rời. Dùng `npm run db` hoặc Atlas.

**`Missing MONGODB_URI or JWT_SECRET`**

Chưa có file `.env`. Chạy `npm run setup`.

**`Không nạp dữ liệu mẫu vào ...`**

`npm run seed` từ chối vì database có dữ liệu không phải do nó tạo. Hãy dùng một database `attendance_demo` trống.

## 8. Kiểm tra tự động

```
npm run check
```

Chạy định dạng, lint, quét lộ khóa bí mật, toàn bộ test và build. Lần đầu, test sẽ tải một bản MongoDB riêng nên cần Internet; test không đụng tới dữ liệu của bạn.

`npm run load` giả lập 100 sinh viên điểm danh trong 10 giây (cần `npm run db` đang chạy). Lệnh này chỉ dùng database riêng `attendance_loadtest` trên máy bạn: nó xóa sạch database đó rồi tạo dữ liệu thử, không đụng tới `attendance_demo`.

## 9. Đưa lên mạng (tùy chọn)

Dùng được với mọi dịch vụ chạy Node.js (Render, Railway, VPS...) cùng MongoDB Atlas.

- Lệnh build: `npm install --include=dev && npm run build`
- Lệnh chạy: `npm start`
- Biến môi trường: `MONGODB_URI`, `JWT_SECRET` (một chuỗi ngẫu nhiên dài), `PUBLIC_URL` (địa chỉ của app, ví dụ `https://diemdanh.example.com`). `PORT` thường do dịch vụ tự đặt.
- **Cho máy chủ vào Atlas:** ở **Network Access** của Atlas, thêm các dải IP đi ra (_outbound_) của dịch vụ. Trên Render: mở trang của service, bấm **Connect → Outbound** rồi chép từng dải. Thiếu bước này thì app không kết nối được database.
- Chỉ chạy **một** bản của app (một instance): việc giới hạn số lần nhập sai mã được đếm trong bộ nhớ của từng bản.
- Gói miễn phí thường cho app ngủ khi không ai dùng, lần mở đầu tiên phải chờ. Hãy mở app trước giờ demo vài phút.

Không dùng tài khoản demo với mật khẩu `123456` trên địa chỉ công khai có dữ liệu thật.

## 10. Hướng phát triển

- Kiểm tra vị trí GPS khi điểm danh, để chắc chắn sinh viên có mặt trong phòng.
- Gửi thông báo qua email hoặc thông báo đẩy.
- Sinh viên gửi đơn xin phép ngay trên app.
- Đăng nhập bằng tài khoản của trường.

## Cấu trúc thư mục

```
client/   Giao diện React: pages theo vai trò, components dùng chung, lib
server/   API Express: modules theo chức năng, models, seed, test
scripts/  Tạo .env, thử tải
```

## Logo trường

Logo Trường Đại học Nguyễn Tất Thành (`client/public/ntt-logo.svg`, và huy hiệu trong `client/public/favicon.svg`) lấy từ trang chính thức [ntt.edu.vn](https://ntt.edu.vn/), thuộc quyền của trường, dùng ở đây cho đồ án. Hãy xin phép trường trước khi đưa ứng dụng lên mạng cho người khác dùng.
