import {cardNetworks} from "./domain";
import {Modal} from "./forms";
import {NetworkMark} from "./network-marks";
import {Stars} from "./rating";
import {starMeanings} from "./rating-copy";

export function HelpDialog({onClose, onLevels}: {onClose: () => void; onLevels?: () => void}) {
  return <Modal title="Hướng dẫn nhanh" onClose={onClose}>
    <ol className="help-steps">
      <li><b>1</b><div><strong>Tìm nơi nhận thẻ</strong><p>Gõ tên, chọn tỉnh, ngành hàng hoặc phương thức (Visa, QR…). Bấm một địa điểm để xem chi tiết.</p></div></li>
      <li><b>2</b><div><strong>Xem độ tin cậy</strong><p>Mỗi nơi có <em>số sao</em> (cộng đồng bình chọn) và <em>màu xác thực</em> (người kiểm duyệt đã kiểm chứng).</p></div></li>
      <li><b>3</b><div><strong>Đi đường dài? Dùng Lộ trình</strong><p>Chọn điểm đi và đến, CardMap liệt kê nơi nhận thẻ dọc đường và cho biết ở km thứ mấy để bạn không chạy lố.</p></div></li>
    </ol>
    <h3 className="help-h">Số sao nghĩa là gì?</h3>
    <ul className="help-stars">{starMeanings.map((item, index) => index > 0 && <li key={item.label}><Stars value={index} size={14} /><span><b>{item.label}</b> {item.detail}</span></li>)}</ul>
    <p className="small muted">Số sao là mức được <b>nhiều người chọn nhất</b>. “22/48” nghĩa là 22 trong 48 người bình chọn chọn đúng mức đó. Chuỗi đối tác lớn mặc định 5 sao cho đến khi cộng đồng bình chọn.</p>
    <h3 className="help-h">Màu xác thực</h3>
    <ul className="help-trust">
      <li><span className="trust trust-gray"><i />Chưa xác thực</span>Chưa có người kiểm duyệt nào kiểm chứng.</li>
      <li><span className="trust trust-amber"><i />2/5 xác thực</span>Có 1–4 người kiểm duyệt đã xác nhận.</li>
      <li><span className="trust trust-green"><i />Đã xác thực</span>Từ 5 người kiểm duyệt, hoặc đối tác lớn theo thỏa thuận.</li>
    </ul>
    <h3 className="help-h">Màu ghim trên bản đồ</h3>
    <p className="small muted">Ghim <b style={{color: "var(--ok-fg)"}}>xanh</b> = nhận thẻ tốt (4–5 sao), <b style={{color: "var(--warn-fg)"}}>vàng</b> = có điều kiện (3 sao), <b style={{color: "var(--bad-fg)"}}>đỏ</b> = hạn chế hoặc không nhận (1–2 sao), <b>xám</b> = chưa rõ. Biểu tượng trong ghim là ngành hàng.</p>
    <h3 className="help-h">Phương thức thanh toán</h3>
    <div className="help-methods">{cardNetworks.map(name => <span key={name}><NetworkMark name={name} />{name}</span>)}</div>
    {onLevels && <button type="button" className="full" onClick={() => {onClose(); onLevels();}}>Xem cấp độ và cách kiếm điểm</button>}
  </Modal>;
}
