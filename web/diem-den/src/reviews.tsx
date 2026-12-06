import {useEffect, useState} from "react";
import {configured, type Session} from "./api";
import {approvedSummary, outcomeLabels, type Review} from "./review-domain";
import {listReviews, moderateReview} from "./review-api";
import {ReviewForm} from "./review-form";

export function Reviews({placeId, session, onLogin}: {placeId: string; session: Session | null; onLogin: () => void}) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(configured);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [writing, setWriting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!configured) return;
    let active = true;
    listReviews(placeId, session?.access_token).then(rows => {if (active) setReviews(rows);})
      .catch(error => {if (active) setError(error.message);})
      .finally(() => {if (active) setLoading(false);});
    return () => {active = false;};
  }, [placeId, session?.access_token, reload]);
  async function moderate(id: string, status: "approved" | "rejected") {
    if (!session?.isAdmin) return;
    setBusyId(id); setError("");
    try {const saved = await moderateReview(id, status, session); setReviews(previous => previous.map(review => review.id === id ? saved : review));}
    catch (error) {setError(error instanceof Error ? error.message : "Chưa duyệt được review.");}
    finally {setBusyId(null);}
  }
  const summary = approvedSummary(reviews);
  return <section className="reviews" aria-labelledby="reviews-title">
    <div className="reviews-heading"><div><p className="eyebrow">TRẢI NGHIỆM THANH TOÁN THẺ</p><h3 id="reviews-title">Cộng đồng chia sẻ</h3></div><button onClick={() => setWriting(value => !value)}>{writing ? "Đóng form" : "Viết review"}</button></div>
    {summary.total > 0 && <><div className="review-summary"><span><b>{summary.success}</b>Thành công</span><span><b>{summary.difficult}</b>Có khó khăn</span><span><b>{summary.failed}</b>Không được</span></div><p className="muted small">Tổng hợp từ review đã duyệt đang hiển thị, tối đa 50 review gần nhất.</p></>}
    {message && <p className="notice" role="status">{message}</p>}
    {writing && <ReviewForm placeId={placeId} session={session} onLogin={onLogin} onSaved={review => {
      setReviews(previous => [review, ...previous]); setWriting(false); setMessage("Đã gửi review. Chỉ bạn và admin thấy nội dung trong lúc chờ duyệt.");
    }} />}
    {loading ? <p className="muted small" role="status">Đang tải review…</p> : error ? <div role="alert"><p className="error small">{error}</p><button onClick={() => {setError(""); setLoading(true); setReload(value => value + 1);}}>Thử tải lại review</button></div>
      : reviews.length === 0 ? <p className="review-empty">Chưa có review được duyệt. Bạn có thể chia sẻ trải nghiệm thanh toán đầu tiên tại đây.</p>
        : <div className="review-list">{reviews.map(review => <article className="review-card" key={review.id}>
          <div className="review-meta"><span>{session?.user.id === review.author_id ? "Review của bạn" : "Thành viên cộng đồng"}</span><time dateTime={review.visited_on}>{new Intl.DateTimeFormat("vi-VN", {timeZone: "UTC"}).format(new Date(review.visited_on))}</time></div>
          <strong className={`review-outcome outcome-${review.outcome}`}>{outcomeLabels[review.outcome]}</strong>
          <p className="small">{review.card_network} · Phụ phí: {({unknown: "chưa rõ", no: "không ghi nhận", yes: "có ghi nhận"})[review.surcharge]}</p>
          {review.comment && <p className="review-comment">{review.comment}</p>}
          <span className={`review-state state-${review.status}`}>{({pending: "Chờ duyệt · chưa công khai", approved: "Đã duyệt", rejected: "Không được công khai"})[review.status]}</span>
          {session?.isAdmin && review.status === "pending" && <div className="moderation-actions"><button disabled={busyId !== null || review.author_id === session.user.id} onClick={() => moderate(review.id, "approved")}>Duyệt công khai</button><button disabled={busyId !== null || review.author_id === session.user.id} onClick={() => moderate(review.id, "rejected")}>Từ chối</button>{review.author_id === session.user.id && <p className="small muted">Không tự duyệt review của mình.</p>}</div>}
        </article>)}</div>}
  </section>;
}
