<div align="center">

<img src="../../src/renderer/static/assets/logo.svg" width="72" alt="Holdsight" />

# Holdsight

**Ứng dụng theo dõi danh mục tiền mã hóa miễn phí, mã nguồn mở cho Windows, macOS và Linux. Riêng tư, chỉ đọc, không cần tài khoản, không theo dõi.**

[English](../../README.md) · [中文](README.zh-CN.md) · [हिन्दी](README.hi.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Türkçe](README.tr.md) · [Tiếng Việt](README.vi.md) · [Bahasa Indonesia](README.id.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [العربية](README.ar.md) · [Українська](README.uk.md) · [فارسی](README.fa.md)

</div>

<img src="../img/portfolio.png" alt="Holdsight" width="900" />

## Holdsight

Holdsight là **ứng dụng máy tính theo dõi danh mục tiền mã hóa ở chế độ chỉ xem**. Dán **địa chỉ ví công khai** hoặc **tên ENS**, ứng dụng sẽ đọc blockchain công khai và hiển thị số dư, tài sản staking, lãi/lỗ, lịch sử giá trị và giao dịch gần đây ở một nơi, theo loại tiền bạn chọn. Ứng dụng không bao giờ hỏi khóa riêng hay cụm từ khôi phục và **không thể chuyển tiền của bạn**. Không tài khoản, không đám mây, không phân tích: mọi dữ liệu được mã hóa và lưu trên máy bạn.

## Tính năng

- 16 mạng: Bitcoin, Ethereum, Solana, TRON và các mạng EVM như BNB Chain, Base, Arbitrum, Optimism, Polygon
- Tài sản trên sàn và nhập tay: nhập số lượng, giá trực tiếp tự động được thêm (77 đồng phổ biến), không cần API key
- Lãi/lỗ theo giá mua trung bình của bạn: từng đồng và toàn danh mục
- Nhận diện staking (stETH, rETH, JitoSOL...)
- Cảnh báo giá và thông báo tiền vào/ra ví, chạy nền ở khay hệ thống
- Lịch sử giá trị 7, 30, 90 ngày hoặc toàn bộ
- Ẩn số dư, khóa PIN, giao diện tối và sáng; airdrop rác và giao dịch giá trị 0 ("address poisoning") được ẩn mặc định
- Sao lưu mã hóa bằng mật khẩu (AES-256), xuất CSV, kiểm tra quyền token (revoke.cash)
- 12 loại tiền, 19 ngôn ngữ; trên Windows tự cập nhật và chỉ cài bản cập nhật do tác giả ký

## Tải về

Mở [bản phát hành mới nhất](../../../../releases/latest) và tải tệp cho hệ điều hành của bạn: `Holdsight-Setup-…-x64.exe` cho Windows, `.dmg` cho macOS, `.AppImage` hoặc `.deb` cho Linux. Trình cài đặt chưa được ký số (dự án miễn phí) nên lần đầu sẽ có cảnh báo. Hãy đối chiếu SHA-256 ghi trong bản phát hành.

## Có an toàn không?

Chỉ đọc, không bao giờ chạm vào khóa riêng; dữ liệu chỉ nằm trên máy bạn; cửa sổ chạy trong sandbox và chỉ truy cập internet qua https tới danh sách máy chủ công khai cố định; không có thư viện bên thứ ba khi chạy; bản cập nhật chỉ được cài khi chữ ký Ed25519 của tác giả hợp lệ. Chi tiết: [SECURITY.md](../../SECURITY.md).

---

Mô tả đầy đủ (tiếng Anh): [README](../../README.md). Ứng dụng chỉ hiển thị thông tin công khai, không phải lời khuyên tài chính, thuế hay pháp lý.
