import Delaunator from 'delaunator';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { INSTRUMENT_NODES } from '../meshConfig';
import { buildMeshGraph } from '../meshGraph';
import { MusicLayer, routeThrough } from '../musicLayer';
import type { PlacedNavNode } from '../navNodes';

const SIZE = 30;
const points: number[] = [];
for (let row = 0; row < SIZE; row++) {
  for (let col = 0; col < SIZE; col++) {
    points.push(col * 40 + ((row * 7 + col * 3) % 11), row * 40 + ((row * 5 + col * 13) % 9));
  }
}
const pairs = Array.from({ length: points.length / 2 }, (_, i) => [points[i * 2], points[i * 2 + 1]] as [number, number]);
const graph = buildMeshGraph(points, new Uint32Array(Delaunator.from(pairs).triangles), 150);
const at = (row: number, col: number) => row * SIZE + col;
const node = (vertexIndex: number): PlacedNavNode => ({
  label: '', url: '', external: false, vertexIndex, baseX: points[vertexIndex * 2], baseZ: points[vertexIndex * 2 + 1],
});

function makeLayer() {
  const placed = [node(at(15, 15)), node(at(3, 3)), node(at(3, 26)), node(at(26, 3)), node(at(26, 26)), node(at(28, 15))];
  const touch = vi.fn();
  const layer = new MusicLayer(graph, placed, 1, new THREE.ShaderMaterial(), new THREE.ShaderMaterial(), touch);
  const [lines, dots] = layer.object.children as [THREE.LineSegments, THREE.Points];
  return { layer, touch, lines: () => lines.geometry.drawRange.count, dots: () => dots.geometry.drawRange.count };
}

describe('routeThrough', () => {
  it('follows real mesh edges to the target', () => {
    const route = routeThrough(graph, at(2, 2), [at(10, 20), at(25, 25)]);
    expect(route[0]).toBe(at(2, 2));
    expect(route).toContain(at(10, 20));
    expect(route[route.length - 1]).toBe(at(25, 25));
    for (let i = 1; i < route.length; i++) expect(graph.adjacency[route[i - 1]]).toContain(route[i]);
  });
});

describe('MusicLayer', () => {
  it('draws nothing until instruments are shown', () => {
    const { layer, lines, dots } = makeLayer();
    layer.update(1);
    expect(lines() + dots()).toBe(0);
    INSTRUMENT_NODES.forEach((_, i) => layer.setState(i, 'on'));
    layer.update(1.1);
    expect(dots()).toBe(INSTRUMENT_NODES.length);
  });

  it('sends each note to the hub, then goes dark again', () => {
    const { layer, touch, lines } = makeLayer();
    INSTRUMENT_NODES.forEach((_, i) => layer.playNote(i, 0.5, 1, 2));
    layer.update(2.2);
    expect(lines()).toBeGreaterThan(0);
    layer.update(3.05);
    expect(touch.mock.calls.filter(([vertex]) => vertex === at(15, 15))).toHaveLength(INSTRUMENT_NODES.length);
    layer.update(5);
    expect(lines()).toBe(0);
  });

  it('lights the way to a hovered instrument until the cursor leaves', () => {
    const { layer, lines } = makeLayer();
    const path = routeThrough(graph, at(15, 15), [at(3, 3)]);
    layer.showPath(0, path);
    layer.update(1);
    expect(lines()).toBe((path.length - 1) * 2);
    layer.clearPath();
    layer.update(1.1);
    expect(lines()).toBe(0);
  });
});
