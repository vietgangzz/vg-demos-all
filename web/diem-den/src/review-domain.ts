import {cardNetworks, type CardNetwork} from "./domain";

export const outcomeLabels = {success: "Thanh toán thành công", difficult: "Thanh toán được, có khó khăn", failed: "Không thanh toán được"} as const;
export type ReviewDraft = {outcome: keyof typeof outcomeLabels; card_network: CardNetwork; surcharge: "unknown" | "no" | "yes"; visited_on: string; comment: string};
export type Review = ReviewDraft & {id: string; place_id: string; author_id: string; status: "pending" | "approved" | "rejected"; created_at: string};

export function validateReview(review: ReviewDraft): string | null {
  if (!Object.hasOwn(outcomeLabels, review.outcome)) return "Vui lòng chọn kết quả thanh toán.";
  if (!cardNetworks.includes(review.card_network)) return "Vui lòng chọn phương thức thanh toán hợp lệ.";
  if (!["unknown", "yes", "no"].includes(review.surcharge)) return "Thông tin phụ phí không hợp lệ.";
  const date = Date.parse(review.visited_on);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(review.visited_on) || Number.isNaN(date)
    || new Date(date).toISOString().slice(0, 10) !== review.visited_on || review.visited_on > new Date().toISOString().slice(0, 10)) return "Ngày trải nghiệm không hợp lệ hoặc nằm trong tương lai.";
  if (review.comment.length > 500) return "Ghi chú tối đa 500 ký tự.";
  if (containsSensitiveData(review.comment)) return "Vui lòng xóa số thẻ, CVV, PIN hoặc OTP khỏi ghi chú.";
  return null;
}

export function containsSensitiveData(text: string): boolean {
  return /(?:\d[ -]?){13,19}/.test(text) || /\b(?:cvv|cvc|pin|otp)\s*[:=]?\s*\d{3,8}\b/i.test(text);
}

export function approvedSummary(reviews: Review[]) {
  const approved = reviews.filter(review => review.status === "approved");
  return {total: approved.length, success: approved.filter(review => review.outcome === "success").length,
    difficult: approved.filter(review => review.outcome === "difficult").length, failed: approved.filter(review => review.outcome === "failed").length};
}
