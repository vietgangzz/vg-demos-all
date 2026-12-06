import {request, type Session} from "./api";
import {validateReview, type Review, type ReviewDraft} from "./review-domain";

export function listReviews(placeId: string, token?: string): Promise<Review[]> {
  return request<Review[]>(`/rest/v1/reviews?select=*&place_id=eq.${encodeURIComponent(placeId)}&order=created_at.desc&limit=50`, token);
}

export async function submitReview(placeId: string, draft: ReviewDraft, session: Session): Promise<Review> {
  if (Date.now() >= session.expires_at) throw new Error("Phiên đã hết hạn. Vui lòng đăng nhập lại.");
  const error = validateReview(draft);
  if (error) throw new Error(error);
  const rows = await request<Review[]>("/rest/v1/reviews", session.access_token, {method: "POST", headers: {Prefer: "return=representation"}, body: JSON.stringify({...draft, place_id: placeId, author_id: session.user.id})});
  if (!rows.length) throw new Error("Chưa gửi được review. Vui lòng thử lại.");
  return rows[0];
}

export async function moderateReview(id: string, status: "approved" | "rejected", session: Session): Promise<Review> {
  const rows = await request<Review[]>(`/rest/v1/reviews?id=eq.${encodeURIComponent(id)}&status=eq.pending`, session.access_token, {
    method: "PATCH", headers: {Prefer: "return=representation"}, body: JSON.stringify({status}),
  });
  if (!rows.length) throw new Error("Review đã được xử lý hoặc bạn không có quyền duyệt.");
  return rows[0];
}
