# 🏫 TNUT 3D Campus - Web Game 3D ĐH Kỹ Thuật Công Nghiệp Thái Nguyên

Dự án Game 3D chạy trên trình duyệt web được xây dựng bằng **Three.js** và **Vite**, dựng trực tiếp từ dữ liệu OpenStreetMap (OSM) thực tế quanh khuôn viên **Trường Đại học Kỹ thuật Công nghiệp Thái Nguyên (TNUT)** và trục **Đường 3 Tháng 2**.

## Chạy trên máy

Dùng Node.js 24.21 hoặc Node.js 26 có hỗ trợ SQLite tích hợp. Tại thư mục dự án, chạy các lệnh sau rồi mở [ứng dụng trên máy](http://localhost:5173).

~~~sh
npm ci
npm run dev
~~~

Chạy `npm test` để kiểm tra. Để xem bản dựng, dừng máy chủ phát triển rồi chạy `npm run build` và `npm run preview`. Cả hai chế độ dùng cổng 5173.

Bản mẫu `server/snapshots/tnut.sqlite` chỉ chứa bố cục khuôn viên. Khi chạy lần đầu, máy chủ nhập bố cục này vào `.tnut-data/tnut.sqlite`. Ảnh, mô tả và thay đổi của bạn được lưu trên máy. Chức năng biên tập cần máy chủ cục bộ.

Dữ liệu bản đồ © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Xem [nguồn mô hình nhân vật](models/README.md) và [nguồn biểu trưng](src/assets/README.md).

## Phạm vi bản đồ và tối ưu hiển thị

Bản chạy giữ toàn bộ khuôn viên TNUT và một dải xung quanh 60 m tính từ khung bao khuôn viên (khoảng 702 × 628 m). Đường đi qua mép được cắt thành các đoạn riêng, giữ đủ 24 tòa nhà. Cổng Bắc phía giảng đường E đã được bỏ; còn cổng Chính, Nam và Tây.

Dữ liệu OSM đầy đủ vẫn được giữ trong `src/data/tnut_map.json`. Vite tự cắt dữ liệu trước khi gửi đến trình duyệt, áp dụng cho cả chạy thử và bản build. Đổi tham số `margin` mặc định trong `src/mapGeometry.js` nếu muốn điều chỉnh phạm vi. Chạy `npm test` để kiểm tra cắt đường và hình học góc nối.

Mỗi vùng giao nhau chỉ có một mặt đường: đường chính/nhựa được ưu tiên, các nhánh bê tông được cắt tới mép đường chính. Sân, phần bê tông bù nút giao và vỉa hè cũng được cắt khỏi lòng đường để tránh hai bề mặt trùng cao độ gây nhấp nháy. `src/roadSurfaces.js` giữ nguyên cao độ, độ dốc và UV khi cắt; kiểm thử có kiểm tra hình học thực tại vị trí lỗi và dọc trục Tây.

---

## 🌟 Tính Năng Nổi Bật

1. **Bản đồ 3D thực tế từ OpenStreetMap**:
   - Dựng chính xác ranh giới khuôn viên trường TNUT.
   - 24 tòa nhà giảng đường, khu thực hành, khu chức năng được extrude 3D từ polygon thực tế.
   - Trục đường chính **Đường 3 Tháng 2** (Quốc lộ 3), Đường Phú Xá và toàn bộ hệ thống đường nội bộ khuôn viên trường.
   - Hàng cây xanh, vỉa hè, cột đèn đường chiếu sáng và biển hiệu 3D bay trên các giảng đường.
2. **Di chuyển ở góc nhìn thứ nhất**
   - Dùng `WASD` hoặc các phím mũi tên để di chuyển theo hướng nhìn. Kéo chuột để nhìn quanh, giữ `Shift` để chạy, nhấn `Space` để nhảy và `R` để về điểm xuất phát.
   - Tốc độ đi là 3,6 m/s, chạy 8,5 m/s, bay 16 m/s và bay nhanh 28 m/s.
   - `F` bật/tắt bay: giữ `Space` để lên, `Ctrl` để xuống, `Shift` để bay nhanh. Nhả các phím độ cao để lơ lửng; tắt bay để đáp xuống đất hoặc mái bên dưới.
   - Điện thoại chơi nằm ngang: joystick tròn bên trái để đi 360° theo hướng camera, nhấn nút Chạy để tăng tốc; vuốt vùng trống bằng ngón còn lại để xoay góc nhìn ngang/dọc. Các nút nhảy/bay/hạ/chạy ở bên phải. Nhả hoặc hủy chạm, đổi chiều máy, mở biên tập hay chuyển ứng dụng đều xóa thao tác đang giữ.
   - Nút bắt đầu/toàn màn hình yêu cầu fullscreen và khóa ngang khi trình duyệt hỗ trợ. Khi điện thoại ở dọc, game tạm dừng và hiển thị hướng dẫn xoay ngang; trình duyệt không hỗ trợ khóa tự động vẫn có thể chơi bằng cách xoay máy thủ công.
   - Va chạm theo hình học của nhà, thân cây, cột, hàng rào và vật cản; giữ khoảng mở của cổng/nhà xe, hỗ trợ leo bậc thấp và đáp xuống mái. Vật cản cập nhật khi di chuyển, thay đổi kích thước hoặc ẩn công trình trong biên tập. Bộ lọc không gian và BVH chỉ kiểm tra hình học lân cận người chơi.
   - Hỗ trợ cả **bàn phím PC** và **phím ảo cảm ứng (Mobile touch controls)**.
3. **Minimap 2D thời gian thực**:
   - Hiển thị góc trên màn hình toàn cảnh khuôn viên trường, đường sá, tòa nhà, vị trí người chơi và mục tiêu nhiệm vụ.
   - Khi đi bộ cách mép công trình dưới 7 m, chọn **Xem thông tin** để xem loại công trình, số tầng, mô tả và ảnh. Chọn **Chỉnh sửa thông tin** để lưu mô tả và ảnh từ thiết bị.
4. **Chuỗi nhiệm vụ sinh viên TNUT**:
   - Nộp đồ án tốt nghiệp tại giảng đường trung tâm.
   - Ăn trưa tại quán cơm sinh viên đối diện cổng trường.
   - Rút tiền học phí tại ATM BIDV Phú Xá.
   - Gửi hồ sơ thực tập tại Bưu Điện Phú Xá.
   - Cà phê check-in thư giãn.
   - Nhặt đồng xu vàng tăng điểm với hiệu ứng âm thanh sống động (Web Audio API).

---

## Dựng công trình và chỉnh đất bằng chuột

Để căn giảng đường, nhấn `E`, chọn **A8–A11** rồi chọn tòa. Kéo tòa để dời hoặc nhập tọa độ tâm X, Z và cao độ theo mét. Góc xoay tính theo độ so với hướng gốc. Dùng nút ±1° để căn nhẹ, `R` hoặc `Shift+R` để xoay 15° theo hai chiều. `Ctrl+Z` hoàn tác và **Về vị trí gốc** chỉ đặt lại tòa đang chọn. Sân và đường giữ nguyên vị trí.

Chọn **Mở biên tập 3D** ở màn hình đầu, nhấn `E` khi đang đi hoặc mở `/?editor=build`. Các tòa chính và đường cũ tạo thành khung. Chọn một mẫu trong **Thư viện**, di chuột đến vị trí rồi bấm để đặt. Kéo vật thể để dời, nhấn `R` để xoay hoặc `Delete` để xóa. Với đường, dốc, lối đi, hàng rào và bờ kè, có thể kéo từ đầu đến cuối. Chọn thềm để sửa số bậc, chiều rộng, chiều dài và tổng chiều cao.

Trong **Sân Hiệu bộ → Bậc thang giữa sân**, chỉnh riêng từng thang nối hai ô. **Dài ngang** là chiều dài mép bậc, **Sâu tổng** là khoảng chạy toàn thang. Nhập **Số bậc** rồi nhấn Enter để chia đều chênh cao giữa hai sân.

Trong **Sân Hiệu bộ**, kéo thanh **Rộng** hoặc **Dài** của từng ô, hay nhập số mét. Trên mặt bằng, kéo chấm tròn ở bốn góc để căn riêng từng góc; kéo ô vuông giữa cạnh để dời cả cạnh. Kéo nhãn ở giữa ô để dời toàn bộ sân, giữ Shift khi kéo nhãn để dời riêng ô đó. Bấm **Xem toàn sân** để căn khung nhìn. Khi đến cuối thanh trượt, thả rồi kéo tiếp để tăng thêm. Khung và số đo cập nhật khi kéo, mặt sân thay đổi khi thả.

Ranh sân tự mở rộng vượt kích thước ban đầu 58 × 76 m. Mỗi ô thay đổi độc lập. Kéo dài một ô sẽ dịch các ô phía sau, giữ kích thước của chúng và hai lối ngang rộng 1,5 m. Chiều rộng tối thiểu là 16 m, chiều dài tối thiểu của ba ô lần lượt là 10, 10 và 5 m. Giới hạn kỹ thuật là 1.000 m cho mỗi chiều của từng ô. Bấm **Khôi phục kích thước cả 3 ô** để trở về bố cục gốc, dùng `Ctrl+Z`/`Ctrl+Y` để hoàn tác/làm lại và bấm **Lưu** để lưu vào SQLite.

Trong **Đường → Chỉnh dáng đường**, kéo chấm tròn để dời từng điểm, kể cả hai đầu. Kéo dấu **+** để chèn điểm uốn. Chọn chấm rồi bấm **Xóa điểm** để bỏ điểm đó. **Duỗi thẳng** nối hai đầu hiện tại, giữ nguyên bề rộng và vỉa hè. Có thể tìm đường cạnh sân bóng bằng mã **930606834**.

Để sửa đường trắng có sẵn, bấm trực tiếp lên mặt đường hoặc chọn **Đường** và tìm theo tên hoặc mã. Đường có kè trong khu Hiệu bộ là **Đường dạo bộ cảnh quan**. Mỗi lần chọn sẽ tô sáng cả tuyến. Kéo chấm tròn ở một đầu để thay đổi chiều dài và giữ đầu kia cố định, hoặc kéo ô vuông giữa tuyến để đổi bề rộng. Cũng có thể nhập số mét vào ô **Rộng**, **Dài** và **Vỉa hè mỗi bên**. Chiều rộng mặt đường chưa gồm vỉa hè và bó vỉa. Nhập 0 cho vỉa hè để bỏ cả hai dải bên. Các dốc, bậc thềm đặt riêng và trục nhựa cũ vẫn được giữ.

Chọn **Xóa đường** hoặc nhấn `Delete`. Sau khi tải lại, vào **Đường → Đã xóa**, chọn tuyến và bấm **Khôi phục đường**. Để bỏ các chỉnh sửa kích thước, dùng **Về kích thước gốc**.

Trong **Địa hình**, bấm từ 3 đến 64 điểm quanh khu đất. Kéo từng đỉnh để sửa ranh giới, kéo nền để di chuyển bản đồ. Diện tích tối thiểu là 1 m². Các cạnh không được cắt nhau. Chấm trắng đánh dấu tâm các công trình và vật thể trong vùng. Chọn **Nâng/hạ đều** nếu muốn nhập một mức chung, chẳng hạn `2` để nâng 2 m hoặc `-1.5` để hạ 1,5 m, rồi chọn **Áp dụng**. Chọn vùng trong danh sách để sửa hoặc xóa. Dùng **Góc nghiêng** để kiểm tra độ dốc và `Ctrl+Z` hoặc `Ctrl+Y` để hoàn tác hoặc làm lại.

**Mặt cắt 2D** mở sau khi khoanh được vùng hợp lệ. A và B đánh dấu hai đầu đường cắt trên bản đồ. Bấm tại vị trí bất kỳ giữa A và B trên biểu đồ để thêm điểm gấp khúc, rồi kéo từng chấm lên hoặc xuống. Chọn điểm giữa để nhập khoảng cách từ A, nhập độ nâng/hạ theo mét hoặc xóa điểm. Hai nút xoay đổi hướng đường cắt. Bấm **Áp dụng** để dựng lại độ dốc theo từng đoạn rồi bấm **Lưu**.

Bấm **Phóng to biểu đồ** để mở mặt cắt trong cửa sổ lớn. Dùng `+` và `−` để đổi mức phóng, kéo thanh ngang để xem từng đoạn, hoặc bấm **Toàn mặt cắt** để trở về A–B. Các điểm vẫn chỉnh được trong cửa sổ lớn. Bấm `Esc` để về biểu đồ nhỏ và giữ bản chỉnh đang làm.

Bấm vào mặt đường tại đoạn cần sửa rồi chọn **Mặt cắt 2D tại đoạn này**. Khi **Kè và bậc khi nâng đường** được bật, phần nền cạnh đường giữ cao độ ở chỗ đường được nâng. Ứng dụng dựng kè tại mép có chênh cao và thêm bậc tại lối đi bộ nối vào mép đó. Kè và bậc được dựng lại khi sửa hoặc hoàn tác mặt cắt, hoặc khi thay đổi đường và lối đi liên quan.

Mặt cắt dọc ôm theo mặt đường dùng chung độ dốc cho mặt nhựa, bó vỉa và vỉa hè. Với mặt cắt dọc san nền, dải đất thấp sát hai bên cũng được đắp và vuốt dốc theo đường. Các vùng mặt cắt nối đầu nhau chuyển tiếp giữa những điểm cao độ bên trong vùng.

Đường và lối đi tự vẽ uốn theo độ dốc dọc tuyến. Nhà và bậc thềm giữ nguyên hình dạng nên cần khoanh trọn móng. Vật đặt trên sân hoặc trên dốc đường sẽ đi theo mặt đỡ tại điểm đặt. Khi đổi cao độ của vùng có sẵn, số nhập vào thay thế giá trị cũ.

Để làm dốc riêng trên đường, vào **Địa hình**, chọn vùng đã tạo và bật **Chỉ vát phần đường**. Nhập **Chiều dài dốc** từ 1 đến 60 m rồi bấm **Cập nhật vùng** và **Lưu**. Với mức nâng 2 m, thử dốc dài 16 m hoặc tăng lên 20–24 m để đi thoải hơn. Đường và vỉa hè chuyển dốc ở phía thấp, tính vuông góc với mép vùng. Phần đất hai bên giữ cao độ và có kè đứng tại ranh giới. Bỏ chọn và cập nhật để trở về cách vát cả nền.

Khi hai vùng nâng có chung cạnh, bật **Chỉ vát phần đường** ở cả hai vùng để nối phần chênh cao. Chẳng hạn, đường từ vùng +1 m sang vùng +1,5 m chỉ tăng thêm 0,5 m. Ứng dụng ghép cạnh khi hai vùng nằm về hai phía, hai đầu tương ứng cách nhau tối đa 2% chiều dài cạnh (tối đa 2 m) và lệch ngang không quá 0,5 m. Việc ghép cạnh chỉ dùng khi dựng hình và tính cao độ, giữ nguyên các điểm đã lưu.

Các vùng chồng nhau cộng dồn, mỗi vùng cho phép thay đổi tối đa 30 m. Mặc định, mép đất chuyển dốc ra ngoài vùng. Đường cũ thay đổi theo mặt đất nhưng giữ tuyến. Mỗi tòa nhà và vật thể tự đặt dịch chuyển theo độ chênh tại tâm, giữ độ cao tương đối ban đầu. Hãy khoanh trọn móng và các bậc liên quan. Chọn **Lưu** và chờ **Đã lưu vào SQLite** trước khi tắt máy chủ. Các vùng này độc lập với bản nháp khảo sát mở bằng `T`.

Biên tập 3D (E) tự lưu vị trí, tên, số tầng, công trình, cây, tuyến đường, vùng địa hình, bản nháp đường và danh sách đã xóa hoặc ẩn vào bảng `editor_state` qua `/api/campus/editor`. Ứng dụng tải bản SQLite trước khi dựng cảnh. Nếu một trình duyệt cũ đã có bố cục riêng, bản cục bộ đầu tiên được giữ dưới khóa `tnut_layout_before_sqlite`.

Thông báo **Đã lưu vào SQLite** xuất hiện sau khi giao dịch hoàn tất. Nếu mất kết nối, ứng dụng giữ thay đổi bố cục trong trình duyệt và thử gửi lại. Nếu hai tab sửa đồng thời, máy chủ từ chối bản cũ. Khi tải lại, ứng dụng giữ bản nháp xung đột trong localStorage với tiền tố `tnut_editor_conflict_` và mở bản SQLite mới hơn.

Thông tin từng công trình được lưu qua `/api/campus/buildings/<id>`. Mô tả trong bảng `building_info`, ảnh nhị phân và chú thích trong bảng `building_photos` được ghi cùng một giao dịch. Khi mở thẻ, ứng dụng chuyển dữ liệu cũ từ IndexedDB nếu chưa có bản SQLite cho công trình đó.


## Cao độ và chỉnh địa hình

Nhấn `T` ngoài trình biên tập 3D hoặc mở trang với `?editor=1`. Trình chỉnh dùng bản đồ nhìn từ trên xuống. Kéo điểm lên/xuống để đổi H, chọn công cụ Di chuyển điểm để đổi X/Z, hoặc dùng brush. Nút **Áp dụng vào khuôn viên** cập nhật cảnh 3D và lưu bản nháp theo phiên của tab. Xuất JSON để lưu lâu dài. Khi xuất PNG, tải thêm JSON đi kèm để giữ thông tin hiệu chỉnh ảnh.

- `src/data/elevation.json` nhận mảng `[{ "x": 0, "z": 0, "h": 38.1 }]` hoặc đối tượng có trường `points`. X/Z dùng tọa độ mét của khuôn viên, H dùng cao độ tuyệt đối so với mực nước biển. `datum` là cao độ tuyệt đối tương ứng với Y=0. Khi thiếu datum, dự án dùng cao độ điểm đầu tiên hoặc minH của ảnh. `influenceRadius` tính bằng mét và nên phủ khoảng cách giữa các điểm đo liền kề.
- Với `public/heightmap.png`, khai báo `heightmap: {bounds: {minX, minZ, maxX, maxZ}, minH, maxH}` trong JSON. Dùng ảnh xám 8 bit nếu không có `encoding`, hoặc `encoding: "rgb24"` cho PNG xuất từ trình chỉnh. Gốc ảnh trên trái là `(minX, minZ)`. Với `public/satellite.png`, khai báo `satelliteBounds` theo cùng quy ước. Nếu thiếu bounds của ảnh nền, ảnh được phủ lên giới hạn bản đồ.
- `src/data/campus.json` chứa dữ liệu san nền. Trong `buildings`, thêm `{id, floorLevel, grade}` với ID của tòa trong bản đồ hiện tại và cao độ sàn tuyệt đối. Có thể bổ sung `polygon: [{x,z}, ...]` cho nền; `yards` dùng polygon và floorLevel. `grade.type` nhận `slope`, `stairs`, hoặc `wall`. `runPerRise: 2` là 2 m ngang cho 1 m cao. `roads` nhận `{id, grades: [{from, to, offset, transition, blendWidth}]}`. `from/to` là lý trình theo chiều danh sách điểm tim đường; offset âm đào xuống, dương đắp lên.
- `axes` trong elevation.json nhận `[{name, points: [{x,z,h}, ...]}]`. Nên dùng số đo kiểm tra độc lập với điểm nội suy. Báo cáo so sánh H thực đo với H của mặt địa hình sau san nền.
