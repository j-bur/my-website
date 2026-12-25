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
  /** Move time along in small steps, like frames. */
  const run = (from: number, to: number) => { for (let t = from; t <= to; t += 0.04) layer.update(t); };
  return { layer, touch, run, lines: () => lines.geometry.drawRange.count, dots: () => dots.geometry.drawRange.count };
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
    const { layer, touch, run, lines } = makeLayer();
    INSTRUMENT_NODES.forEach((_, i) => layer.playNotes(i, [{ height: 0.5, seconds: 0.1 }], 1, 2));
    layer.update(2.2);
    expect(lines()).toBeGreaterThan(0);
    run(2.2, 3.1);
    expect(touch.mock.calls.filter(([vertex]) => vertex === at(15, 15))).toHaveLength(INSTRUMENT_NODES.length);
    layer.update(5);
    expect(lines()).toBe(0);
  });

  it('sends one bolt for each note of a chord', () => {
    const { layer, touch, run } = makeLayer();
    layer.playNotes(3, [0.1, 0.3, 0.5, 0.7, 0.9].map((height) => ({ height, seconds: 0.2 })), 1, 2);
    run(2, 3.2);
    expect(touch.mock.calls.filter(([vertex]) => vertex === at(15, 15))).toHaveLength(5);
  });

  it('takes a different way each time', () => {
    const ways = Array.from({ length: 12 }, () => {
      const { layer, touch, run } = makeLayer();
      layer.playNotes(0, [{ height: 0.5, seconds: 0.1 }], 1, 2);
      run(2, 3.1);
      return touch.mock.calls.map(([vertex]) => vertex).join();
    });
    expect(new Set(ways).size).toBeGreaterThan(1);
  });

  it('keeps a held note joined to the hub until it ends or is let go', () => {
    const held = [{ height: 0.5, seconds: 4 }];
    const { layer, run, lines } = makeLayer();
    layer.playNotes(2, held, 1, 2);
    run(2, 5.9);
    expect(lines()).toBeGreaterThan(0);
    layer.update(7.5);
    expect(lines()).toBe(0);

    layer.playNotes(2, held, 1, 10);
    layer.update(11.5);
    layer.release(11.5, 1); // another instrument
    layer.update(13);
    expect(lines()).toBeGreaterThan(0);
    layer.release(13);
    layer.update(14.5);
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
