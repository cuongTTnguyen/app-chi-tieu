# QUY TẮC DỰ ÁN: SỔ CHI TIÊU CL (QUOTA-SAVING MODE)

## 1. Nguyên tắc tiết kiệm Token & Quota (BẮT BUỘC)
- **KHÔNG** quét toàn bộ thư mục hoặc đọc các file không được nhắc tên trong prompt.
- **KHÔNG** refactor, đổi tên biến, hoặc định dạng lại code ngoài phạm vi yêu cầu.
- **KHÔNG** thêm thư viện npm, bundler (Vite/Webpack) hay framework mới; giữ nguyên kiến trúc Vanilla JS + Tailwind CDN.
- Chỉ trả lời ngắn gọn những file đã sửa và tóm tắt thay đổi dưới 5 dòng.

## 2. Bản đồ kiến trúc & Điểm neo (Anchors)
- **Dữ liệu LocalStorage:**
  - `finance_buddy_transactions`: mảng giao dịch `{id, type, workspace, amount, account, category, date, tag, note}`
  - `finance_buddy_categories`: `{expense: [...], income: [...]}`
  - `finance_buddy_profiles`: `{user1, user2, shared}`
  - `finance_buddy_funds`: danh sách ví/quỹ (`type: 'personal' | 'shared'`)
  - `finance_buddy_recurring_reminders`: danh sách nhắc định kỳ
  - `finance_buddy_workspace` (`user1` | `user2` | `shared`) & `finance_buddy_active_person` (`user1` | `user2`)
- **Đồng bộ Firebase (`firebase-sync.js`):**
  - Mọi dữ liệu mới cần đồng bộ cloud PHẢI được đăng ký vào `DATA_KEYS` trong `firebase-sync.js` và gọi `window.FinanceCloudSync?.scheduleSync()` khi lưu.
- **Giao diện dùng chung (`layout.js`):**
  - Inject Sidebar, Bottom Nav, nút `+`, Modal Tính năng mở rộng (`#feature-menu-modal`), Modal Nhắc định kỳ, Modal Cloud Sync, `window.appToast()`, và `window.appConfirm()`.
  - Khi thêm nút tính năng mới vào menu mở rộng, chèn vào lưới `<div class="grid grid-cols-4 gap-4">` trong `layout.js`.
- **Logic chính (`app.js` & `enhancements.js`):**
  - `app.js` chứa toàn bộ logic xử lý giao dịch, biểu đồ Chart.js, danh mục, quỹ, nhắc nhở.
  - `enhancements.js` ghi đè một số hàm (`setWorkspace`, `openAvatarPicker`) và xử lý chống chớp trắng khi chuyển trang. Luôn kiểm tra xung đột với `enhancements.js` trước khi sửa `app.js`.
- **Service Worker (`sw.js`):**
  - Nếu tạo file HTML/JS/CSS mới, bắt buộc thêm vào mảng `APP_SHELL` và tăng hậu tố `CACHE_NAME` trong `sw.js`.