import { haversineDistanceMeters } from "./order.ts";

export type RouteNode = {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
};

export type RouteEdge = { from: string; to: string; distanceKm: number };

export type DeliveryRouteEstimate = {
  distanceKm: number;
  durationMinutes: number;
  path: string[];
};

export function dijkstraShortestPath(nodes: RouteNode[], edges: RouteEdge[], startId: string, endId: string) {
  const distances = new Map(nodes.map((node) => [node.id, Number.POSITIVE_INFINITY]));
  const previous = new Map<string, string>();
  const unvisited = new Set(nodes.map((node) => node.id));
  distances.set(startId, 0);

  while (unvisited.size) {
    const current = [...unvisited].reduce((best, id) => (distances.get(id)! < distances.get(best)! ? id : best));
    if (!Number.isFinite(distances.get(current)!)) break;
    unvisited.delete(current);
    if (current === endId) break;
    for (const edge of edges.filter((candidate) => candidate.from === current || candidate.to === current)) {
      const neighbor = edge.from === current ? edge.to : edge.from;
      if (!unvisited.has(neighbor)) continue;
      const nextDistance = distances.get(current)! + edge.distanceKm;
      if (nextDistance < distances.get(neighbor)!) {
        distances.set(neighbor, nextDistance);
        previous.set(neighbor, current);
      }
    }
  }

  const distanceKm = distances.get(endId) ?? Number.POSITIVE_INFINITY;
  const path: string[] = [];
  if (Number.isFinite(distanceKm)) {
    let cursor: string | undefined = endId;
    while (cursor) {
      path.unshift(cursor);
      if (cursor === startId) break;
      cursor = previous.get(cursor);
    }
  }
  return { distanceKm, path };
}

export function estimateDeliveryRoute(input: {
  mart: { latitude: number; longitude: number };
  hub: { latitude: number; longitude: number };
  orderCount: number;
}): DeliveryRouteEstimate {
  const nodes: RouteNode[] = [
    { id: "mart", label: "선택 마트", ...input.mart },
    { id: "hub", label: "지역 배송 거점", ...input.hub },
  ];
  const bundleCount = Math.max(1, Math.min(4, input.orderCount));
  for (let index = 0; index < bundleCount; index += 1) {
    const angle = (Math.PI * 2 * index) / bundleCount;
    nodes.push({
      id: `bundle-${index + 1}`,
      label: `공동배송 주문 묶음 ${index + 1}`,
      latitude: input.hub.latitude + Math.sin(angle) * 0.0022,
      longitude: input.hub.longitude + Math.cos(angle) * 0.0022,
    });
  }
  const edges: RouteEdge[] = [];
  for (let left = 0; left < nodes.length; left += 1) {
    for (let right = left + 1; right < nodes.length; right += 1) {
      if ((nodes[left].id === "mart" && nodes[right].id === "hub") || (nodes[left].id === "hub" && nodes[right].id === "mart")) continue;
      edges.push({ from: nodes[left].id, to: nodes[right].id, distanceKm: coordinateDistanceKm(nodes[left], nodes[right]) });
    }
  }
  const route = dijkstraShortestPath(nodes, edges, "mart", "hub");
  return {
    distanceKm: Math.round(route.distanceKm * 100) / 100,
    durationMinutes: Math.max(8, Math.ceil((route.distanceKm / 18) * 60 + 8)),
    path: route.path.map((id) => nodes.find((node) => node.id === id)?.label ?? id),
  };
}

function coordinateDistanceKm(from: RouteNode, to: RouteNode) {
  return haversineDistanceMeters(from, to) / 1000;
}
