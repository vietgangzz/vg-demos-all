import {describe, expect, test} from "bun:test";
import {demoPlaces} from "./demo";
import {distanceKm, filterPlaces, isHttpsUrl, mapsLink, validatePlace, verificationState} from "./domain";

describe("CardMap discovery and evidence", () => {
  test("Vietnamese search handles accents, đ and chain names", () => {
    expect(filterPlaces(demoPlaces, "dien may", "Tất cả", "Tất cả").map(place => place.id)).toEqual(["sample-4"]);
    expect(filterPlaces(demoPlaces, "the gioi di dong", "Tất cả", "Tất cả").map(place => place.id)).toEqual(["sample-3"]);
  });
  test("combines city, category, card network and readiness", () => {
    expect(filterPlaces(demoPlaces, "", "Siêu thị", "Nghệ An", {card: "JCB"})).toHaveLength(1);
    expect(filterPlaces(demoPlaces, "", "Siêu thị", "Nghệ An", {card: "JCB", readyOnly: true})).toEqual([]);
    expect(filterPlaces(demoPlaces, "", "Tất cả", "Tất cả", {card: "UnionPay"}).map(place => place.id)).toEqual(["sample-3"]);
    expect(filterPlaces(demoPlaces, "", "Tất cả", "Tất cả", {card: "American Express"})).toEqual([]);
  });
  test("distance is zero at origin, symmetric and approximately 1.112 km per .01 degree latitude", () => {
    const origin = {latitude: 0, longitude: 0};
    const nearby = {latitude: .01, longitude: 0};
    expect(distanceKm(origin, origin)).toBe(0);
    expect(distanceKm(origin, nearby)).toBeCloseTo(1.112, 2);
    expect(distanceKm(origin, nearby)).toBe(distanceKm(nearby, origin));
  });
  test("nearby results exclude distant points and sort by distance", () => {
    const rows = filterPlaces(demoPlaces, "", "Tất cả", "Tất cả", {origin: demoPlaces[0], radius: 3});
    expect(rows[0].id).toBe("sample-1");
    expect(rows.map(place => place.id)).not.toContain("sample-4");
  });
  test("rejects malformed coordinates and incomplete text", () => {
    for (const place of demoPlaces) expect(validatePlace(place)).toBeNull();
    for (const latitude of [NaN, Infinity, -91, 91]) expect(validatePlace({...demoPlaces[0], latitude})).not.toBeNull();
    expect(validatePlace({...demoPlaces[0], name: "   "})).not.toBeNull();
    expect(validatePlace({...demoPlaces[0], description: "a".repeat(2001)})).not.toBeNull();
    expect(validatePlace({...demoPlaces[0], readiness: 6})).not.toBeNull();
  });
  test("verification requires evidence and date independently of readiness", () => {
    expect(validatePlace({...demoPlaces[0], readiness: 5})).toBeNull();
    expect(validatePlace({...demoPlaces[0], verification_source: "community"})).not.toBeNull();
    expect(validatePlace({...demoPlaces[0], verification_source: "community", source_note: "Admin ghi nhận báo cáo thực tế", last_verified_on: "2026-01-01"})).toBeNull();
    expect(validatePlace({...demoPlaces[0], verification_source: "chain_policy", source_note: "Chính sách chuỗi", last_verified_on: "2026-01-01"})).not.toBeNull();
  });
  test("rejects impossible dates, future dates and verification dates on unverified records", () => {
    for (const last_verified_on of ["2026-02-30", "2099-01-01", "not-a-date"]) {
      expect(validatePlace({...demoPlaces[0], verification_source: "community", source_note: "Test", last_verified_on})).not.toBeNull();
    }
    expect(validatePlace({...demoPlaces[0], last_verified_on: "2026-01-01"})).not.toBeNull();
  });
  test("older evidence becomes stale without changing merchant readiness", () => {
    const place = {...demoPlaces[0], verification_source: "community" as const, last_verified_on: "2026-01-01"};
    expect(verificationState(place, new Date("2026-04-10")).stale).toBe(true);
    expect(verificationState(place, new Date("2026-01-10")).stale).toBe(false);
    expect(verificationState(demoPlaces[0]).label).toBe("Chưa xác thực");
    expect(place.readiness).toBe(4);
  });
  test("source links reject script URLs, embedded credentials and invalid hosts", () => {
    for (const url of ["javascript:alert(1)", "https://", "https://user:password@example.com", "http://example.com"]) expect(isHttpsUrl(url)).toBe(false);
    expect(isHttpsUrl("https://example.com/policy")).toBe(true);
  });
  test("encodes map URLs without allowing arbitrary hosts or parameters", () => {
    expect(new URL(mapsLink(demoPlaces[0])).hostname).toBe("www.google.com");
    const url = new URL(mapsLink(demoPlaces[0]));
    expect(url.searchParams.get("api")).toBe("1");
    expect(url.searchParams.get("query")).toBe("18.679,105.681");
    expect(url.searchParams.has("key")).toBe(false);
  });
});
