export type MapPoint = {id: string; x: number; y: number};
export type MapCluster<T extends MapPoint> = {x: number; y: number; points: T[]};

// Use screen pixels so markers separate naturally as the user zooms in.
export function clusterMapPoints<T extends MapPoint>(points: T[], distance = 52): MapCluster<T>[] {
  const parent = points.map((_, index) => index);
  function root(index: number): number {
    while (parent[index] !== index) {parent[index] = parent[parent[index]]; index = parent[index];}
    return index;
  }
  for (let a = 0; a < points.length; a++) {
    for (let b = a + 1; b < points.length; b++) {
      if ((points[a].x - points[b].x) ** 2 + (points[a].y - points[b].y) ** 2 < distance ** 2) parent[root(b)] = root(a);
    }
  }
  const groups = new Map<number, T[]>();
  points.forEach((point, index) => {
    const id = root(index);
    const group = groups.get(id) ?? [];
    group.push(point); groups.set(id, group);
  });
  return [...groups.values()].map(group => ({
    x: group.reduce((sum, point) => sum + point.x, 0) / group.length,
    y: group.reduce((sum, point) => sum + point.y, 0) / group.length,
    points: group,
  }));
}
