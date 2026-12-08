export type MapPoint = {id: string; x: number; y: number};
export type MapCluster<T extends MapPoint> = {x: number; y: number; points: T[]};

// Use screen pixels so markers separate naturally as the user zooms in.
// Greedy, non-transitive: a point joins the first cluster whose seed is within `distance`. Chaining (A near B near C…)
// would otherwise swallow a whole highway of evenly spaced stops into one bubble.
export function clusterMapPoints<T extends MapPoint>(points: T[], distance = 52): MapCluster<T>[] {
  const clusters: {seed: T; points: T[]}[] = [];
  for (const point of points) {
    const home = clusters.find(cluster => (cluster.seed.x - point.x) ** 2 + (cluster.seed.y - point.y) ** 2 < distance ** 2);
    if (home) home.points.push(point); else clusters.push({seed: point, points: [point]});
  }
  const centre = (group: T[]) => ({x: group.reduce((sum, point) => sum + point.x, 0) / group.length, y: group.reduce((sum, point) => sum + point.y, 0) / group.length});
  let result = clusters.map(({points: group}) => ({...centre(group), points: group}));
  // Then merge any two markers that would still overlap, so no pin ever sits on top of a cluster badge.
  for (let merged = true; merged;) {
    merged = false;
    outer: for (let a = 0; a < result.length; a++) for (let b = a + 1; b < result.length; b++) {
      if ((result[a].x - result[b].x) ** 2 + (result[a].y - result[b].y) ** 2 < distance ** 2) {
        const group = [...result[a].points, ...result[b].points];
        result = [...result.filter((_, index) => index !== a && index !== b), {...centre(group), points: group}];
        merged = true; break outer;
      }
    }
  }
  return result;
}
