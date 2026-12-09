# Cửu Thiên Kiếm Trận — 3D Tiên Hiệp & Ma Pháp Đối Kháng (1v1 PvE & PvP Online)

Tựa game hành động đối kháng 3D góc nhìn thứ ba chạy trực tiếp trên trình duyệt bằng **HTML5, CSS3, JavaScript (ES6+), Three.js, Web Audio API và WebRTC (PeerJS)**. Toàn bộ mô hình 3D, hiệu ứng VFX Lãnh Địa và âm thanh đều được sinh bằng code (procedural), không phụ thuộc tài nguyên `.glb` hay `.mp3` bên ngoài.

## Tính năng nổi bật
- **Đấu với Máy (PvE):** 3 mức độ AI (*Dễ – Trung Bình – Khó*).
- **Đấu với Người Chơi (PvP Online qua ID Phòng):** Chơi 1v1 trực tiếp giữa 2 trình duyệt qua WebRTC P2P (`PeerJS`) — hỗ trợ **Tạo Phòng lấy mã ID 6 ký tự**, **Sao chép Link mời (`?room=XXXXXX`)**, đồng bộ chọn đội hình và chiến đấu thời gian thực ngay trên GitHub Pages tĩnh.
- **Đội hình 4 vai trò chuyển đổi tức thời (`1`–`4`, hồi 1s) dùng chung thanh máu 10.000 HP:**
  - **Slot 1 – DPS (5 hệ: Hỏa, Lôi, Thủy, Mộc, Băng):** 5 Lãnh Địa Chiêu Nộ (Q) hoành tráng khóa bất động hai bên.
  - **Slot 2 – Tanker (Hệ Nham):** Khiên Nham 50% HP duy trì khi đổi tướng & Thiên Thạch hóa đá 2s.
  - **Slot 3 – Buff (Buff ATK / Buff HP):** Pháp trận tăng 45% ATK đổi màu theo hệ DPS hoặc Tứ Thủy Châu chuyển 5% sát thương thành hồi máu.
  - **Slot 4 – Heal (Quang / Thánh Dược):** Hồi 30% HP tức thì & Cột Ánh Sáng phủ toàn đấu trường.

## Điều khiển
| Phím | Chức năng |
|---|---|
| `W A S D` | Di chuyển quanh lôi đài |
| `Space` / `Shift` | Lướt né nhanh |
| `Chuột trái (LMB)` | Đánh thường (chuỗi combo 3–4 đòn) |
| `E` | Chiêu Nguyên Tố (CD 10s, tự khóa mục tiêu) |
| `Q` | Chiêu Nộ / Lãnh Địa (DPS CD 30s, vai trò khác CD 20s) |
| `1` `2` `3` `4` | Chuyển đổi DPS / Tank / Buff / Heal (CD 1s) |
| `M` / `H` / `Esc` | Tắt-bật âm thanh / Xem phím tắt / Tạm dừng |

## Hướng dẫn Deploy lên GitHub Pages (2 phút)
1. Tạo một repository trống mới trên GitHub (ví dụ: `3d-combat-online`).
2. Mở terminal tại thư mục dự án và đẩy mã nguồn lên:
   ```bash
   git remote add origin https://github.com/<TEN_TAI_KHOAN>/3d-combat-online.git
   git branch -M main
   git push -u origin main
   ```
3. Trên GitHub, vào **Settings → Pages**:
   - **Source:** chọn `Deploy from a branch`
   - **Branch:** chọn `main` / thư mục `/ (root)` → bấm **Save**.
4. Sau khoảng 1–2 phút, trang web sẽ hoạt động tại `https://<TEN_TAI_KHOAN>.github.io/3d-combat-online/`.
5. Mở link đó, bấm **Đấu với Người Chơi (PvP Online) → Tạo Phòng & Lấy ID**, gửi mã ID hoặc Link mời cho bạn bè để vào chiến đấu 1v1!
