# CardMap — web POC cho anh Hải

Đã đọc đầy đủ ý tưởng “Ứng dụng tìm điểm chấp nhận thẻ” qua Chrome extension ngày 30/11/2026. POC tập trung tra cứu điểm bán chấp nhận thẻ: tìm theo tên/chuỗi, tỉnh thành, ngành hàng, mạng thẻ, mức sẵn sàng; tìm quanh vị trí với bán kính 1/3/5/10 km; một admin thêm/sửa địa điểm và hồ sơ thanh toán; thành viên đăng ký/đăng nhập chung để gửi review trải nghiệm thẻ, admin duyệt trước khi công khai. Supabase Free lưu dữ liệu và xác thực admin. OpenStreetMap + Leaflet hiển thị bản đồ thật, nhiều ghim và chọn điểm bán ngay trong POC, không cần API key hay billing.

Web độc lập trong monorepo; không chỉnh ứng dụng Expo hoặc web/bon-chien. Dùng React DOM và Bun, khóa phiên bản trong bun.lock; dùng Leaflet 1.9.4 cho bản đồ, không dùng dịch vụ bản đồ trả phí. Không có dữ liệu hay tài khoản đăng nhập giả được dùng để thay thế Supabase.

## Project Supabase đã thiết lập

Project: **CardMap POC**, ref `xxqqxdepcdxgadskhwqo`, Singapore (`ap-southeast-1`). Organization riêng `fcqzezlqayvosotavlyq`, tạo mới với cấu hình Free mặc định, không chọn compute hoặc add-on trả phí.

Dashboard: https://supabase.com/dashboard/project/xxqqxdepcdxgadskhwqo

Ba migration đã áp dụng. Bảng admins / places / reviews đều bật RLS. Auth cho phép tài khoản email/password, yêu cầu xác nhận email, mật khẩu tối thiểu 10 ký tự. Site URL local `http://127.0.0.1:4178`, cho phép thêm `http://localhost:4178`. Khi deploy phải cập nhật đúng domain HTTPS.

Web đã có `.env.local` chứa URL và anon key public. `.env.infrastructure.local` chứa mật khẩu DB và service-role key, mode 0600; không commit, không đưa vào bundle. `supabase/project.json` chỉ chứa metadata public; `.temp` do CLI tạo được git bỏ qua.

Đã kiểm thử trên project thật: Auth đăng nhập, chặn tài khoản chưa xác nhận email, phân quyền admin/thành viên, điểm bán nháp/công khai và review pending → approved. Các tài khoản QA và điểm bán test đã được dọn, chỉ giữ 4 ví dụ minh họa. Biên bản kiểm thử ở `supabase/live-check.json`.

**Admin chính thức:** cần email do chủ dự án lựa chọn. Sau khi nhận email, chạy `bun scripts/create-admin.ts EMAIL`; script không nhận mật khẩu từ tham số, không thay thế admin khác, không tự gửi email. Mật khẩu khởi tạo (nếu tạo account mới) lưu trong `.env.admin.local` mode 0600 và được git bỏ qua.

**Email cho người dùng bên ngoài:** chưa có SMTP riêng. Supabase default chỉ gửi được tới địa chỉ thuộc team, hiện tối đa 2 email/giờ; không được coi là đăng ký công khai hoàn chỉnh. Giữ xác nhận email bật, dùng nhóm tài khoản thử nghiệm trước; cần SMTP đã xác thực domain để mở public signup. Không tự thêm người dùng vào team của Supabase chỉ để gửi email.

**Logo/art:** SVG vector trong `src/assets/brand/`; brief tại `design/brand/BRIEF.md`. Đã gắn vào header, favicon/Apple icon, đăng nhập, empty state và phần cộng đồng.

## Chạy bản minh họa

Từ thư mục gốc repository:

```sh
bun run --cwd web/diem-den dev
```

Mở http://127.0.0.1:4178. Khi chưa cấu hình Supabase, giao diện hiển thị 4 chi nhánh giả lập của Petrolimex, WinMart, Thế Giới Di Động và Điện Máy Xanh và khóa gửi dữ liệu thật. Có thể mở form review để xem thử; đăng nhập/đăng ký thực tế cần Supabase. Khi đã cấu hình, chỉ đọc dữ liệu thật từ Supabase; lỗi kết nối được hiển thị, không tự thay bằng dữ liệu mẫu. Các vị trí minh họa không phải gợi ý địa điểm thực tế.

## Kết nối Supabase Free và tạo một admin

1. Tạo **project Free mới, riêng cho POC** trong tài khoản của chủ dự án. Không dùng project production có dữ liệu sẵn.
2. Đọc và chạy **ba migration theo thứ tự**: `supabase/migrations/202611300001_places.sql`, `supabase/migrations/202611300002_cardmap.sql`, rồi `supabase/migrations/202611300003_reviews.sql` trong SQL Editor của project mới. Chỉ chạy các migration chưa áp dụng; nếu đã chạy 001–002 thì chỉ cần chạy 003. Khi đã có pipeline, áp dụng migration qua CLI/CI. Script tạo mới hai bảng, không ghi đè bảng hiện có.
3. Trong Authentication > Users, tạo một user email/password, xác nhận email cho user này. Chủ dự án tự đặt và lưu mật khẩu; không ghi mật khẩu vào source hay gửi trong chat.
4. Bật **Allow new users to sign up** và **Confirm email** trong Auth nếu mở đóng góp thành viên. Cấu hình Site URL / redirect đúng domain POC, kiểm tra SMTP và hạn mức email của Supabase. Nếu chỉ dùng nhóm thử nghiệm nội bộ, có thể tắt signup và tạo thành viên đã xác nhận email qua Dashboard. Màn hình đăng nhập là màn hình chung, không cho chọn vai trò.
5. Thay `REPLACE_WITH_ADMIN_EMAIL` trong `supabase/assign-admin.sql` bằng email vừa tạo, rồi chạy qua SQL Editor. Bảng `admins` chỉ cho phép một thành viên; client không thể tự cấp quyền admin. Không chạy lại để thay tài khoản nếu chưa chủ động quyết định đổi quản trị viên.
6. Copy `.env.example` thành `.env.local` **bên trong web/diem-den**. Điền `PUBLIC_SUPABASE_URL` và `PUBLIC_SUPABASE_KEY` (publishable key hoặc anon key). **Không điền service_role/secret key, database password hoặc access token vào các biến PUBLIC.**
7. Chạy lại build/dev vì các giá trị public được gắn vào bundle lúc build. Đăng nhập bằng tài khoản vừa tạo, thêm địa điểm và bật “Công khai” để khách nhìn thấy.

Phiên đăng nhập chỉ giữ trong bộ nhớ, không lưu password/token vào localStorage. Reload tab cần đăng nhập lại; hết hạn cần đăng nhập lại. POC không giữ phiên lâu dài và không có reset password trong app. Supabase Auth xử lý đăng nhập và giới hạn tần suất của dịch vụ.

Quyền được kiểm tra ở Postgres bằng RLS: khách đọc địa điểm công khai; chỉ user có membership admin mới thêm/sửa và xem nháp. Không cấp DELETE; chuyển địa điểm sang nháp để ẩn. Tên, tọa độ, danh mục và độ dài mô tả được ràng buộc ở database. Danh sách giới hạn 500 địa điểm cho POC; nếu tăng quy mô cần phân trang và tìm kiếm phía database.

## Bản đồ miễn phí cho POC

Dùng **Leaflet 1.9.4 + OpenStreetMap**. Không cần Google Cloud project, API key hoặc billing. Desktop: danh sách/chi tiết cuộn riêng bên trái, bản đồ luôn hiển thị bên phải. Mobile: bản đồ ở phía trên danh sách. Ghim đồng bộ với bộ lọc và có thể bấm bằng chuột/bàn phím để mở chi tiết. Nút “Xem tất cả ghim” đưa camera về toàn bộ kết quả. Khi đổi kích thước, map tự cập nhật kích thước và khung nhìn.

Các ô bản đồ tải từ `https://tile.openstreetmap.org/{z}/{x}/{y}.png` với attribution luôn hiển thị. Không có tải hàng loạt, cache-busting hay tải offline; trình duyệt dùng cache và Referer mặc định theo [Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/). Máy chủ tile cộng đồng phù hợp thử nghiệm lưu lượng nhỏ, không phải cam kết dịch vụ miễn phí vô hạn cho production. Khi có lưu lượng lớn cần chọn nhà cung cấp tile phù hợp.

Nút chỉ đường vẫn mở vị trí bằng Google Maps, không gọi Maps API và không cần key. Trong lượt kiểm tra Google Cloud, chưa tạo credential, bật API hay thay đổi billing; theo yêu cầu ưu tiên miễn phí, POC chuyển sang OpenStreetMap. Google hiện có [Maps Demo Key không cần billing](https://developers.google.com/maps/documentation/javascript/demo-key) cho prototype đủ điều kiện; nếu muốn dùng Google sau này có thể đánh giá phương án đó riêng.

[Supabase Free](https://supabase.com/pricing) phù hợp dữ liệu thử nghiệm nhỏ. Chưa tạo project hoặc tài khoản admin thật.

## Kiểm tra

```sh
bun run --cwd web/diem-den lint
bun run --cwd web/diem-den typecheck
bun run --cwd web/diem-den test
bun run --cwd web/diem-den test:db
bun run --cwd web/diem-den build
```

Sau khi tạo Supabase, chạy `supabase/verify-rls.sql` trên project thử nghiệm để xác minh khách/non-admin không được xem nháp, ghi dữ liệu hoặc tự cấp admin. Script rollback dữ liệu kiểm tra. SQL/RLS đã kiểm thử bằng Postgres/PGlite qua test:db và kiểm thử Auth/REST thật bằng scripts/verify-live-project.ts. Gửi email public vẫn cần SMTP riêng.

Kiểm tra tay sau khi kết nối: admin tạo nháp → tab ẩn danh không thấy; công khai → tab ẩn danh thấy; chuyển lại nháp → tab khách reload không thấy; đăng nhập thành viên không có membership admin → chỉ có quyền gửi review, không được thêm/sửa điểm bán hoặc duyệt nội dung. Kiểm tra thêm quyền UPDATE qua REST bằng non-admin token; không được thay đổi bất kỳ dòng nào.

## Bàn giao và triển khai

`bun run build` tạo static bundle trong `dist/`, có thể deploy lên static hosting với HTTPS. Preview server chỉ phục vụ local, không phải server production. Supabase project đã tạo và kết nối; admin chính thức còn chờ email chủ dự án chọn. Không cần billing bản đồ và chưa publish website. Không có secret nào cần đưa lên hosting; các biến PUBLIC đều là cấu hình public, bảo vệ dữ liệu bằng RLS.

## Phạm vi nghiệp vụ CardMap

- Mức sẵn sàng: chưa xác định, không chấp nhận, hạn chế, có điều kiện, sẵn sàng, rất sẵn sàng. Đây là thông tin admin nhập trong POC, chưa phải điểm tính tự động từ báo cáo cộng đồng.
- Nguồn xác thực độc lập: chưa xác thực, chính sách chuỗi, điểm bán xác nhận, trải nghiệm thực tế do admin ghi nhận. Nguồn đã xác thực cần ghi chú bằng chứng và ngày; chính sách chuỗi cần URL HTTPS. Không có phần trăm độ tin cậy giả lập.
- Thông tin hơn 90 ngày được cảnh báo cần kiểm tra lại; không tự thay đổi mức sẵn sàng.
- Không gắn nhãn mọi chi nhánh thuộc một chuỗi là đã xác thực. Các chi nhánh demo hoàn toàn giả lập, đều có nhãn chưa xác thực; không phải xác nhận thực tế về các thương hiệu này.
- Tìm quanh vị trí chỉ chạy khi người dùng bấm nút và đồng ý quyền của trình duyệt. Tọa độ người dùng giữ trong bộ nhớ tab, dùng tính khoảng cách Haversine cục bộ; không gửi đến Supabase/Google, không lưu lịch sử. Khoảng cách là đường chim bay, không phải quãng đường di chuyển.
- Không thu số thẻ, CVV, OTP, hóa đơn hay dữ liệu tài chính cá nhân.

Chưa triển khai: thêm địa điểm bởi cộng đồng, hệ thống uy tín/level, cấp quyền tự động và quảng cáo. Đã có đăng ký/đăng nhập thành viên, review thanh toán có cấu trúc và kiểm duyệt bởi admin. Không có thuật toán chứng minh độ tin cậy khi chưa có dữ liệu báo cáo thực tế. Giai đoạn tiếp theo nên thử một khu vực với nhóm điểm bán nhỏ, kiểm tra việc người dùng tra cứu được thông tin hữu ích và khả năng cập nhật dữ liệu trước khi mở rộng.

Nguồn ý tưởng: https://chatgpt.com/share/6b0bb482-1908-83ec-87dc-7c882fe3928b

## Kết quả sửa UI

Nguyên nhân: banner lớn và phần chi tiết chứa map bên dưới khiến bản đồ nằm ngoài màn hình đầu tiên (đo được y≈1664px ở viewport cao 990px). Chuyển sang khung ứng dụng theo chiều cao màn hình, map là pane độc lập và sidebar có vùng cuộn riêng. Không dùng iframe phụ thuộc API key để thay thế vùng map.

## Hướng cộng đồng và level

Ghi nhận yêu cầu từ ảnh trao đổi: người dùng cấp đầu có ít quyền, đóng góp để lên level và mở thêm chức năng. Đề xuất giữ tra cứu cơ bản miễn phí; level mở quyền thêm địa điểm, gửi bằng chứng, hỗ trợ xác minh. Chỉ đóng góp được duyệt mới tính điểm, không cho tự xác thực hay nâng cấp thành admin tự động. Đây là hướng nghiệp vụ giai đoạn sau; POC vẫn chỉ cho một admin; thành viên có thể gửi review sau khi xác nhận email. Hệ thống level chưa triển khai, không có tự cấp quyền admin theo số lượng review.

Đã kiểm tra sau sửa: build, lint/typecheck của web và toàn repo, 10 test nghiệp vụ, audit 14 packages không phát hiện lỗ hổng. Qua Chrome: tải tile thật; bấm ghim mở đúng hồ sơ; lọc thẻ đổi số ghim 4 → 1 → 0; modal đăng nhập; desktop 1440×900 không tràn trang; mobile 390×844 không tràn ngang. Chưa kiểm thử ghi Supabase vì chưa có project kết nối.

## Review dịch vụ thanh toán thẻ và phân quyền

- Login dùng chung cho thành viên và admin. Vai trò admin đọc từ bảng admins, không đọc user_metadata hoặc lựa chọn trên form đăng ký. RLS bảo vệ quyền thực tế ở database.
- Thành viên đã xác nhận email gửi kết quả thành công / có khó khăn / không thành công, mạng thẻ, ngày trải nghiệm, phụ phí và ghi chú tối đa 500 ký tự. Review ban đầu pending; khách chỉ đọc approved tại địa điểm công khai, người gửi đọc review của mình, admin đọc hàng chờ.
- Chỉ admin duyệt/từ chối review của người khác; không tự duyệt review của chính mình. Thành viên không sửa trạng thái hoặc tác giả. Một review / địa điểm / ngày trải nghiệm; tối đa 10 review trong 24 giờ, kiểm tra trong transaction có advisory lock.
- Client và database chặn một số mẫu số thẻ/CVV/PIN/OTP. Đây là bộ lọc cơ bản, không đảm bảo phát hiện mọi dữ liệu nhạy cảm; cần kiểm duyệt nội dung trước khi công khai. Không có upload hóa đơn.
- Review không tự tăng mức sẵn sàng, điểm uy tín hoặc quyền. Tổng hợp hiển thị chỉ tính approved trong tối đa 50 review gần nhất được tải.
- Token chỉ ở bộ nhớ. Khi email xác nhận trả token trong URL fragment, ứng dụng xóa fragment rồi yêu cầu đăng nhập bình thường. Chưa triển khai reset password trong app.

`bun run test:db` chạy cả ba migration trong Postgres/PGlite cục bộ, mô phỏng các vai trò/JWT subject của Supabase. Đã xác minh 20 điều kiện: chống giả tác giả, tự cấp admin, user chưa xác nhận email, tự duyệt, sửa review, lộ pending và vượt hạn mức. Đây là kiểm tra SQL/RLS. Kiểm thử Auth/REST thật đã chạy riêng, kết quả lưu trong supabase/live-check.json; không tự gửi email trong bộ kiểm thử.

## Bộ icon địa điểm

6 icon SVG riêng: xăng dầu, siêu thị, điện tử, điện máy, quán ăn và dịch vụ. Dùng chung hình trong danh sách, bộ lọc và ghim. Ghim tròn 30px dùng màu trạng thái và icon trắng chỉ loại địa điểm; bỏ nền pastel và chấm màu phụ để tránh rối ở kích thước nhỏ. File SVG xuất tại `design/venue-icons/`, tái xuất bằng `bun run icons:export`.

## Ghim bản đồ gọn và không che nhau

Các điểm cách nhau dưới 52px ở mức zoom hiện tại được gom thành cụm có số lượng. Bấm cụm để zoom tới các điểm; khi trùng tọa độ hoặc ở zoom tối đa, mở danh sách chọn địa điểm. Vùng bấm vẫn 44px, hình ghim chỉ 30px; trạng thái chọn dùng viền mảnh. Clustering được cập nhật khi zoom/pan, không thay đổi tọa độ dữ liệu. Đổi kích thước màn hình giữ vị trí đang chọn. Có 5 test bổ sung cho nhóm gần/xa, điểm trùng, khoảng cách chéo và chuỗi chồng lấn.
