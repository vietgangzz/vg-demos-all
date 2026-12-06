import {expect, test} from "bun:test";
import {clusterMapPoints} from "./map-clusters";

test("nearby map pins collapse into one count while a distant merchant stays separate", () => {
  const groups = clusterMapPoints([{id: "fuel", x: 100, y: 100}, {id: "market", x: 112, y: 117}, {id: "phone", x: 105, y: 88}, {id: "appliance", x: 300, y: 200}]);
  expect(groups.map(group => group.points.map(point => point.id))).toEqual([["fuel", "market", "phone"], ["appliance"]]);
});
test("zoomed-in merchants become separate targets", () => {
  expect(clusterMapPoints([{id: "a", x: 100, y: 100}, {id: "b", x: 170, y: 100}, {id: "c", x: 100, y: 170}])).toHaveLength(3);
});
test("identical coordinates remain a single cluster for the place picker", () => {
  const groups = clusterMapPoints([{id: "a", x: 10, y: 20}, {id: "b", x: 10, y: 20}]);
  expect(groups).toHaveLength(1);
  expect(groups[0].x).toBe(10);
  expect(groups[0].y).toBe(20);
  expect(groups[0].points).toHaveLength(2);
});
test("diagonal neighbors outside the actual radius do not merge", () => {
  expect(clusterMapPoints([{id: "a", x: 0, y: 0}, {id: "b", x: 45, y: 45}])).toHaveLength(2);
});
test("transitive overlaps cannot leave a middle pin covering a cluster", () => {
  const points = [{id: "a", x: 0, y: 0}, {id: "b", x: 40, y: 0}, {id: "c", x: 80, y: 0}];
  expect(clusterMapPoints(points)).toHaveLength(1);
  expect(points.map(point => point.x)).toEqual([0, 40, 80]);
  expect(clusterMapPoints([])).toEqual([]);
});
