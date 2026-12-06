import {describe, expect, test} from "bun:test";
import {approvedSummary, containsSensitiveData, validateReview, type ReviewDraft, type Review} from "./review-domain";

const draft: ReviewDraft = {outcome: "success", card_network: "Visa", surcharge: "no", visited_on: "2026-01-01", comment: "Nhân viên hỗ trợ nhanh, thanh toán thành công."};
describe("credit-card payment experience reviews", () => {
  test("accepts a structured review without personal card data", () => {
    expect(validateReview(draft)).toBeNull();
    expect(validateReview({...draft, comment: ""})).toBeNull();
  });
  test("rejects invalid networks, outcomes, impossible or future visit dates", () => {
    for (const visited_on of ["2026-02-30", "2099-01-01", "invalid"]) expect(validateReview({...draft, visited_on})).not.toBeNull();
    expect(validateReview({...draft, outcome: "invented" as ReviewDraft["outcome"]})).not.toBeNull();
    expect(validateReview({...draft, card_network: "Unknown" as ReviewDraft["card_network"]})).not.toBeNull();
    expect(validateReview({...draft, comment: "a".repeat(501)})).not.toBeNull();
  });
  test("blocks common card-number and security-code patterns", () => {
    for (const comment of ["4111 1111 1111 1111", "4111-1111-1111-1111", "CVV: 123", "OTP 123456", "PIN=1234"]) {
      expect(containsSensitiveData(comment)).toBe(true);
      expect(validateReview({...draft, comment})).not.toBeNull();
    }
    expect(containsSensitiveData("Thanh toán 250.000 đồng, máy POS cần thử lại.")).toBe(false);
  });
  test("pending and rejected reviews never affect the public summary", () => {
    const reviews = [
      {...draft, status: "approved", outcome: "success"},
      {...draft, status: "approved", outcome: "difficult"},
      {...draft, status: "pending", outcome: "failed"},
      {...draft, status: "rejected", outcome: "failed"},
    ] as Review[];
    expect(approvedSummary(reviews)).toEqual({total: 2, success: 1, difficult: 1, failed: 0});
  });
});
