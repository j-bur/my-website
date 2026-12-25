import * as THREE from 'three';
import type { MeshGraph, SpatialHash } from './meshGraph';
import { buildSpatialHash, findNearestVertex } from './meshGraph';
import { HUB_NODE_INDEX, INSTRUMENT_NODES } from './meshConfig';
import { vertexAtScreen, type PlacedNavNode } from './navNodes';

/**
 * Music on the mesh: light that runs along the mesh's own edges.
 *
 * Every instrument is joined to the hub by a bundle of routes, like strings.
 * A note sends a spark down one of them (high notes one side, low notes the other),
 * and lights up the few facets around the instrument.
 *
 * This is an overlay with its own small buffers, drawn over the finished mesh.
 * It is invisible while no music plays, and the mesh's own materials are untouched.
 */

/** Routes from each instrument to the hub. */
const LANES = 7;
/** Sideways distance between neighbouring routes at their widest, in world units. */
const LANE_SPREAD = 42;
/** Seconds a spark takes to reach the hub (two beats of the song). */
const TRAVEL_SECONDS = 1.0;
/** Part of the route that glows behind a spark. */
const TAIL = 0.42;
/** Light around an instrument: how many facets it reaches, how fast, how long and how brightly each glows. */
const RING_HOPS = 3;
const RING_SECONDS_PER_HOP = 0.05;
const RING_FADE_SECONDS = 0.28;
const RING_GLOW = 0.5;

/** Brightness of the route shown while the cursor is on an instrument. */
const HOVER_GLOW = 0.8;

const MAX_SEGMENTS = 6000;
const MAX_POINTS = 1500;

interface Spark { slot: number; route: number[]; start: number; strength: number; reached: number }
interface Ring { slot: number; hops: [number, number][][]; start: number; strength: number }

interface InstrumentSlot {
  vertex: number;
  color: THREE.Color;
  /** Routes to the hub. */
  lanes: number[][];
  /** Edges around the node, grouped by hop distance from it. */
  rings: [number, number][][];
  /** How strongly the node glows; jumps up on each note, then falls. */
  level: number;
  state: InstrumentState;
}

export type InstrumentState = 'hidden' | 'on' | 'muted';

/** Pick a mesh vertex for each instrument from its place on the screen. */
export function placeInstrumentNodes(graph: MeshGraph, camera: THREE.PerspectiveCamera): PlacedNavNode[] {
  return INSTRUMENT_NODES.map((def) => {
    const vertex = vertexAtScreen(graph, camera, def.screen);
    return {
      label: def.label,
      url: '',
      external: false,
      hoverRadiusMultiplier: 0.5,
      hoverPriority: 1,
      vertexIndex: vertex,
      baseX: graph.positions[vertex * 2],
      baseZ: graph.positions[vertex * 2 + 1],
    };
  });
}

/** Walk the graph from vertex to vertex, always stepping closer to each target in turn. */
export function routeThrough(graph: MeshGraph, from: number, targets: number[]): number[] {
  const { positions: p, adjacency } = graph;
  const route = [from];
  let at = from;
  for (const target of targets) {
    const distance = (v: number) =>
      (p[v * 2] - p[target * 2]) ** 2 + (p[v * 2 + 1] - p[target * 2 + 1]) ** 2;
    while (at !== target) {
      let next = at;
      for (const n of adjacency[at]) if (distance(n) < distance(next)) next = n;
      if (next === at) break; // no neighbour is closer
      at = next;
      route.push(at);
    }
  }
  return route;
}

export class MusicLayer {
  readonly object = new THREE.Group();

  private slots: InstrumentSlot[];
  private sparks: Spark[] = [];
  private rings: Ring[] = [];
  private hover: { slot: number; path: number[] } | null = null;
  private lastTime = 0;

  private segmentGeometry = new THREE.BufferGeometry();
  private pointGeometry = new THREE.BufferGeometry();
  private segmentPosition = new Float32Array(MAX_SEGMENTS * 6);
  private segmentGlow = new Float32Array(MAX_SEGMENTS * 8);
  private pointPosition = new Float32Array(MAX_POINTS * 3);
  private pointGlow = new Float32Array(MAX_POINTS * 4);
  private pointSize = new Float32Array(MAX_POINTS);
  private segmentCount = 0;
  private pointCount = 0;

  private graph: MeshGraph;
  /** Called when a spark passes a vertex, so the faces around it can light up. */
  private onTouch: (vertex: number, energy: number) => void;

  constructor(
    graph: MeshGraph,
    placed: PlacedNavNode[],
    instrumentBase: number,
    segmentMaterial: THREE.ShaderMaterial,
    pointMaterial: THREE.ShaderMaterial,
    onTouch: (vertex: number, energy: number) => void,
  ) {
    this.graph = graph;
    this.onTouch = onTouch;
    const hash = buildSpatialHash(graph.positions, graph.vertexCount, 80);
    const hub = placed[HUB_NODE_INDEX].vertexIndex;
    this.slots = INSTRUMENT_NODES.map((def, i) => {
      const vertex = placed[instrumentBase + i].vertexIndex;
      return {
        vertex,
        color: new THREE.Color().setStyle(def.color, THREE.LinearSRGBColorSpace),
        lanes: this.buildLanes(hash, vertex, hub),
        rings: this.buildRings(vertex),
        level: 0,
        state: 'hidden',
      };
    });

    this.addAttributes(this.segmentGeometry, this.segmentPosition, this.segmentGlow, MAX_SEGMENTS * 2);
    this.addAttributes(this.pointGeometry, this.pointPosition, this.pointGlow, MAX_POINTS);
    this.pointGeometry.setAttribute('aSize', new THREE.BufferAttribute(this.pointSize, 1).setUsage(THREE.DynamicDrawUsage));

    const segments = new THREE.LineSegments(this.segmentGeometry, segmentMaterial);
    const points = new THREE.Points(this.pointGeometry, pointMaterial);
    // Vertices move in the shader, so Three.js cannot tell when they are off screen.
    segments.frustumCulled = false;
    points.frustumCulled = false;
    this.object.add(segments, points);
  }

  private addAttributes(geometry: THREE.BufferGeometry, position: Float32Array, glow: Float32Array, count: number): void {
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aGlow', new THREE.BufferAttribute(glow, 4).setUsage(THREE.DynamicDrawUsage));
    // The shared shader hides vertices until the opening reveal reaches them; music is never hidden.
    geometry.setAttribute('aHopDist', new THREE.BufferAttribute(new Float32Array(count).fill(-1000), 1));
    geometry.setDrawRange(0, 0);
  }

  private buildLanes(hash: SpatialHash, from: number, hub: number): number[][] {
    const p = this.graph.positions;
    const ax = p[from * 2], az = p[from * 2 + 1];
    const bx = p[hub * 2], bz = p[hub * 2 + 1];
    const length = Math.hypot(bx - ax, bz - az) || 1;
    const nx = -(bz - az) / length, nz = (bx - ax) / length;
    return Array.from({ length: LANES }, (_, lane) => {
      const bow = (lane - (LANES - 1) / 2) * LANE_SPREAD;
      const targets: number[] = [];
      for (let step = 1; step <= 8; step++) {
        const t = step / 9;
        const side = Math.sin(Math.PI * t) * bow;
        const v = findNearestVertex(hash, p, ax + (bx - ax) * t + nx * side, az + (bz - az) * t + nz * side);
        if (v >= 0) targets.push(v);
      }
      targets.push(hub);
      return routeThrough(this.graph, from, targets);
    });
  }

  private buildRings(from: number): [number, number][][] {
    const { adjacency } = this.graph;
    const hop = new Map<number, number>([[from, 0]]);
    const rings: [number, number][][] = Array.from({ length: RING_HOPS }, () => []);
    let frontier = [from];
    for (let h = 0; h < RING_HOPS; h++) {
      const next: number[] = [];
      for (const v of frontier) {
        for (const n of adjacency[v]) {
          const known = hop.get(n);
          if (known === undefined) {
            hop.set(n, h + 1);
            next.push(n);
          }
          // Edges leading outward, and edges between vertices of the same ring once each.
          if (known === undefined || known === h + 1 || (known === h && v < n)) rings[h].push([v, n]);
        }
      }
      frontier = next;
    }
    return rings;
  }

  setState(slot: number, state: InstrumentState): void {
    this.slots[slot].state = state;
  }

  /** Light the way from the hub to an instrument while the cursor is on it. */
  showPath(slot: number, path: number[]): void {
    this.hover = { slot, path };
  }

  clearPath(): void {
    this.hover = null;
  }

  getLevel(slot: number): number {
    return this.slots[slot].level;
  }

  /** A note starts. `height` is its place in the instrument's range (0 low, 1 high). */
  playNote(slot: number, height: number, strength: number, time: number): void {
    const s = this.slots[slot];
    s.level = Math.max(s.level, strength);
    this.onTouch(s.vertex, 0.35 + strength * 0.45);
    this.rings.push({ slot, hops: s.rings, start: time, strength });
    const lane = Math.min(Math.floor(height * LANES), LANES - 1);
    this.sparks.push({ slot, route: s.lanes[lane], start: time, strength, reached: 0 });
  }

  /** Move everything along and refill the overlay's buffers. */
  update(time: number): void {
    const dt = Math.min(Math.max(time - this.lastTime, 0), 0.1);
    this.lastTime = time;
    this.segmentCount = 0;
    this.pointCount = 0;

    for (const s of this.slots) {
      s.level *= Math.exp(-dt * 5);
      if (s.state === 'hidden') continue;
      const on = s.state === 'on';
      this.addPoint(s.vertex, s.color, on ? 0.95 : 0.35, on ? 11 + s.level * 17 : 8);
    }

    if (this.hover) {
      const { slot, path } = this.hover;
      for (let i = 1; i < path.length; i++) {
        this.addSegment(path[i - 1], path[i], this.slots[slot].color, HOVER_GLOW, HOVER_GLOW);
      }
    }

    this.sparks = this.sparks.filter((spark) => time - spark.start < TRAVEL_SECONDS * (1 + TAIL));
    for (const spark of this.sparks) this.drawSpark(spark, time);

    const ringLife = RING_HOPS * RING_SECONDS_PER_HOP + RING_FADE_SECONDS;
    this.rings = this.rings.filter((ring) => time - ring.start < ringLife);
    for (const ring of this.rings) this.drawRing(ring, time);

    this.upload(this.segmentGeometry, this.segmentCount * 2);
    this.upload(this.pointGeometry, this.pointCount);
  }

  private drawSpark(spark: Spark, time: number): void {
    const { color } = this.slots[spark.slot];
    const { route } = spark;
    const steps = route.length - 1;
    const progress = (time - spark.start) / TRAVEL_SECONDS;
    // Start quickly and settle into the hub.
    const head = (progress < 1 ? 1 - (1 - progress) ** 1.6 : progress) * steps;
    const tail = Math.max(TAIL * steps, 1);

    for (let i = Math.max(Math.floor(head - tail), 0); i < Math.min(head, steps); i++) {
      const near = 1 - Math.min(Math.max((head - i) / tail, 0), 1);
      const far = 1 - Math.min(Math.max((head - i - 1) / tail, 0), 1);
      this.addSegment(route[i], route[i + 1], color, near * near * spark.strength, far * far * spark.strength);
      this.addPoint(route[i], color, near * spark.strength * 0.8, 3 + near * 3);
    }

    const reached = Math.min(Math.floor(head), steps);
    if (progress < 1) this.addPoint(route[Math.min(Math.round(head), steps)], color, spark.strength, 7 + spark.strength * 7);
    for (; spark.reached < reached; spark.reached++) {
      const last = spark.reached + 1 === steps;
      this.onTouch(route[spark.reached + 1], (last ? 0.45 : 0.22) * spark.strength);
    }
  }

  private drawRing(ring: Ring, time: number): void {
    const { color } = this.slots[ring.slot];
    const age = time - ring.start;
    ring.hops.forEach((edges, hop) => {
      const since = age - hop * RING_SECONDS_PER_HOP;
      if (since < 0 || since > RING_FADE_SECONDS) return;
      const glow = (1 - since / RING_FADE_SECONDS) * ring.strength * (1 - hop / (RING_HOPS + 1)) * RING_GLOW;
      for (const [a, b] of edges) this.addSegment(a, b, color, glow, glow);
    });
  }

  private addSegment(a: number, b: number, color: THREE.Color, glowA: number, glowB: number): void {
    if (this.segmentCount >= MAX_SEGMENTS) return;
    const p = this.graph.positions;
    const i = this.segmentCount++;
    this.segmentPosition.set([p[a * 2], 0, p[a * 2 + 1], p[b * 2], 0, p[b * 2 + 1]], i * 6);
    this.segmentGlow.set([color.r, color.g, color.b, glowA, color.r, color.g, color.b, glowB], i * 8);
  }

  private addPoint(v: number, color: THREE.Color, glow: number, size: number): void {
    if (this.pointCount >= MAX_POINTS) return;
    const p = this.graph.positions;
    const i = this.pointCount++;
    this.pointPosition.set([p[v * 2], 0, p[v * 2 + 1]], i * 3);
    this.pointGlow.set([color.r, color.g, color.b, glow], i * 4);
    this.pointSize[i] = size;
  }

  private upload(geometry: THREE.BufferGeometry, vertices: number): void {
    geometry.setDrawRange(0, vertices);
    if (vertices === 0) return;
    for (const name of ['position', 'aGlow', 'aSize']) {
      const attribute = geometry.getAttribute(name) as THREE.BufferAttribute | undefined;
      if (!attribute) continue;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, vertices * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }

  dispose(): void {
    this.segmentGeometry.dispose();
    this.pointGeometry.dispose();
  }
}
