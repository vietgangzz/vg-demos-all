import {describe, expect, test} from "bun:test";
import {readinessSummary, trustLevel, type VoteCounts} from "./domain";
import {levelFor} from "./levels";
import {alongRoute, withSpine} from "./routing";
import {isPartner} from "./partners";

const base = {readiness: 0, base_readiness: 0};
describe("readiness by votes", () => {
  test("takes the most-voted star and reports its share (brief example: 3 sao, 22/48)", () => {
    const votes: VoteCounts = [2, 6, 22, 12, 6];
    expect(readinessSummary({...base, votes})).toEqual({stars: 3, count: 22, total: 48, fromVotes: true, byAgreement: false});
  });
  test("ties resolve to the lower, more cautious star", () => {
    expect(readinessSummary({...base, votes: [0, 0, 5, 5, 0]}).stars).toBe(3);
  });
  test("falls back to the admin baseline when nobody voted", () => {
    expect(readinessSummary({readiness: 4, base_readiness: 4, votes: [0, 0, 0, 0, 0]})).toEqual({stars: 4, count: 0, total: 0, fromVotes: false, byAgreement: false});
  });
});
describe("verification colors", () => {
  test("gray with no moderator, amber for 1–4, green from 5", () => {
    expect(trustLevel({verifiers: 0}).tone).toBe("gray");
    expect(trustLevel({verifiers: 1}).tone).toBe("amber");
    expect(trustLevel({verifiers: 4}).tone).toBe("amber");
    expect(trustLevel({verifiers: 5}).tone).toBe("green");
  });
  test("agreed partners are green without moderators", () => {
    expect(trustLevel({partner: true, verifiers: 0})).toMatchObject({tone: "green", label: "Đối tác xác thực"});
  });
});
describe("levels", () => {
  test("thresholds 0 / 20 / 80 / 250 and progress", () => {
    expect(levelFor(0).current.level).toBe(1);
    expect(levelFor(19).current.level).toBe(1);
    expect(levelFor(20).current.level).toBe(2);
    expect(levelFor(80).current.level).toBe(3);
    expect(levelFor(250).current.level).toBe(4);
    expect(levelFor(50).toNext).toBe(30);
    expect(levelFor(500).next).toBeUndefined();
  });
});
describe("places along a route", () => {
  const line: [number, number][] = [[105, 20], [105, 19], [105, 18]]; // straight north → south
  const at = (latitude: number, longitude: number) => ({latitude, longitude});
  test("keeps places within the radius and orders them by distance travelled", () => {
    const stops = alongRoute(line, [at(18.5, 105.02), at(19.5, 105.01), at(19, 105.5), at(18.9, 106)], 5);
    expect(stops.map(stop => stop.place.latitude)).toEqual([19.5, 18.5]);
    expect(stops[0].km).toBeLessThan(stops[1].km);
    expect(stops[0].offKm).toBeLessThan(2.1);
  });
  test("radius is respected", () => {
    expect(alongRoute(line, [at(19.5, 105.05)], 3)).toHaveLength(0);
    expect(alongRoute(line, [at(19.5, 105.05)], 10)).toHaveLength(1);
  });
});
describe("highway via-points", () => {
  const thaiHoa = {name: "Thái Hòa", latitude: 19.3226, longitude: 105.4561}, vungTau = {name: "Vũng Tàu", latitude: 10.346, longitude: 107.0843};
  test("long north–south trips are pinned to Quốc lộ 1, short ones are not", () => {
    const points = withSpine(thaiHoa, vungTau);
    expect(points[0]).toBe(thaiHoa); expect(points.at(-1)).toBe(vungTau); expect(points.length).toBeGreaterThan(8);
    const lats = points.map(point => point.latitude); expect(lats).toEqual([...lats].sort((a, b) => b - a));
    expect(withSpine(vungTau, {name: "Bà Rịa", latitude: 10.5, longitude: 107.17})).toHaveLength(2);
  });
  test("works in the reverse direction", () => {
    const back = withSpine(vungTau, thaiHoa).map(point => point.latitude);
    expect(back).toEqual([...back].sort((a, b) => a - b));
  });
});
describe("default partners", () => {
  test("major chains are partners; others are not", () => {
    for (const chain of ["Petrolimex", "WinMart", "WIN", "TH True Mart", "Thế Giới Di Động", "Điện Máy Xanh", "FPT Shop", "Long Châu", "WinMart+"]) expect(isPartner({chain})).toBe(true);
    for (const chain of ["PVOIL", "Co.opmart", "Twin Peaks", "", "Winery"]) expect(isPartner({chain})).toBe(false);
    expect(isPartner({chain: "PVOIL", partner: true})).toBe(true);
  });
  test("partners default to 5 stars + green until votes exist, then votes win", () => {
    const place = {chain: "Petrolimex", readiness: 0, base_readiness: 0};
    expect(readinessSummary(place)).toMatchObject({stars: 5, byAgreement: true, total: 0});
    expect(trustLevel(place)).toMatchObject({tone: "green"});
    expect(readinessSummary({...place, votes: [0, 0, 6, 2, 1]})).toMatchObject({stars: 3, byAgreement: false, total: 9});
    expect(readinessSummary({chain: "PVOIL", readiness: 2, base_readiness: 2}).stars).toBe(2);
  });
});
