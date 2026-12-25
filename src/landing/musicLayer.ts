import * as THREE from 'three';
import type { MeshGraph, SpatialHash } from './meshGraph';
import { buildSpatialHash, findNearestVertex } from './meshGraph';
import { HUB_NODE_INDEX, INSTRUMENT_NODES } from './meshConfig';
import { vertexAtScreen, type PlacedNavNode } from './navNodes';

/**
 * Music on the mesh: light that runs along the mesh's own edges.
 *
 * Every note sends a bolt from its instrument to the hub, and a chord sends one for each of
 * its notes, fanned out by pitch. Every bolt finds its own slightly random way. A bolt is as
 * long as its note: short notes are sparks, and a note still held when its bolt arrives
 * stays joined to the hub like an arc of lightning until it is let go.
 *
 * This is an overlay with its own small buffers, drawn over the finished mesh.
 * It is invisible while no music plays, and the mesh's own materials are untouched.
 */

/** Seconds a bolt takes to reach the hub, and how much that varies from bolt to bolt. */
const TRAVEL_SECONDS = 0.9;
const TRAVEL_VARIATION = 0.12;
/** Bolts are at least this long, in seconds. */
const SHORTEST_BOLT = 0.24;
/** Part of the route that glows brightly behind the head of a bolt. */
const LEAD = 0.42;
/** How far a route bends, as parts of the distance to the hub: between notes of a chord, over the range, and at random. */
const CHORD_FAN = 0.09;
const PITCH_BEND = 0.16;
const RANDOM_BEND = 0.12;
const RANDOM_WIGGLE = 0.045;
/** Seconds between the notes of a chord, like a quick strum. */
const CHORD_STAGGER = 0.018;
/** Held notes: brightness of the arc, how often it strikes a new way, and how long the old way lingers. */
const ARC_GLOW = 0.65;
const ARC_SECONDS: readonly [number, number] = [0.09, 0.26];
const ARC_FADE_SECONDS = 0.16;
/** Notes shorter than the first have no arc; longer than the second have a full one, in seconds. */
const ARC_FROM: readonly [number, number] = [0.4, 0.9];
/** Light around an instrument: how many facets it reaches, how fast, how long and how brightly each glows. */
const RING_HOPS = 3;
const RING_SECONDS_PER_HOP = 0.05;
const RING_FADE_SECONDS = 0.28;
const RING_GLOW = 0.5;

/** Brightness of the route shown while the cursor is on an instrument. */
const HOVER_GLOW = 0.8;

const MAX_SEGMENTS = 9000;
const MAX_POINTS = 4000;

/** A note to play: its place in the instrument's range (0 low, 1 high) and its length. */
export interface VoiceLight { height: number; seconds: number }

interface Bolt {
  slot: number;
  route: number[];
  /** How far this bolt's routes bend to the side, kept when an arc strikes again. */
  bend: number;
  start: number;
  travel: number;
  /** Seconds the note is held. */
  hold: number;
  strength: number;
  reached: number;
  /** When a held bolt that has arrived next changes its way. */
  nextStrike: number;
}
/** An old way of an arc, fading out. */
interface Afterglow { slot: number; route: number[]; start: number; strength: number }
interface Ring { slot: number; hops: [number, number][][]; start: number; strength: number }

interface InstrumentSlot {
  vertex: number;
  color: THREE.Color;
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

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
/** Random number from -1 to 1. */
const either = () => Math.random() * 2 - 1;
/** Start quickly and settle into the hub; past the end, keep going at a steady pace. */
const ease = (p: number) => (p < 1 ? 1 - (1 - Math.max(p, 0)) ** 1.6 : p);

export class MusicLayer {
  readonly object = new THREE.Group();

  private slots: InstrumentSlot[];
  private bolts: Bolt[] = [];
  private afterglows: Afterglow[] = [];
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
  private hash: SpatialHash;
  private hub: number;
  private hubRings: [number, number][][];
  /** Called when a bolt passes a vertex, so the faces around it can light up. */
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
    this.hash = buildSpatialHash(graph.positions, graph.vertexCount, 80);
    this.hub = placed[HUB_NODE_INDEX].vertexIndex;
    this.hubRings = this.buildRings(this.hub);
    this.slots = INSTRUMENT_NODES.map((def, i) => {
      const vertex = placed[instrumentBase + i].vertexIndex;
      return {
        vertex,
        color: new THREE.Color().setStyle(def.color, THREE.LinearSRGBColorSpace),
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

  /** Find a way to the hub that bends to one side and wanders a little; never the same twice. */
  private findRoute(from: number, bend: number): number[] {
    const p = this.graph.positions;
    const ax = p[from * 2], az = p[from * 2 + 1];
    const dx = p[this.hub * 2] - ax, dz = p[this.hub * 2 + 1] - az;
    const slow = either() * RANDOM_WIGGLE, quick = either() * RANDOM_WIGGLE;
    const targets: number[] = [];
    const steps = 12;
    for (let step = 1; step < steps; step++) {
      const t = step / steps;
      // Bolts burst apart early, then close in on the hub.
      const side = Math.sin(Math.PI * t ** 0.7) * bend
        + Math.sin(Math.PI * t) * (Math.sin(t * 7) * slow + Math.sin(t * 17) * quick);
      const v = findNearestVertex(this.hash, p, ax + dx * t - dz * side, az + dz * t + dx * side);
      if (v >= 0) targets.push(v);
    }
    targets.push(this.hub);
    return routeThrough(this.graph, from, targets);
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

  /** Notes start together: one bolt for each, lowest first. */
  playNotes(slot: number, voices: readonly VoiceLight[], strength: number, time: number): void {
    const s = this.slots[slot];
    s.level = Math.max(s.level, strength);
    this.onTouch(s.vertex, 0.35 + strength * 0.45);
    this.rings.push({ slot, hops: s.rings, start: time, strength });
    const middle = voices.reduce((sum, v) => sum + v.height, 0) / voices.length;
    const lean = (middle - 0.5) * PITCH_BEND + either() * RANDOM_BEND;
    voices.forEach(({ seconds }, i) => {
      const bend = lean + (i - (voices.length - 1) / 2) * CHORD_FAN + either() * CHORD_FAN * 0.3;
      this.bolts.push({
        slot,
        route: this.findRoute(s.vertex, bend),
        bend,
        start: time + i * CHORD_STAGGER,
        travel: TRAVEL_SECONDS * (1 + either() * TRAVEL_VARIATION),
        hold: Math.max(seconds, SHORTEST_BOLT),
        strength: strength / voices.length ** 0.3, // a big chord is wider, not much brighter
        reached: 0,
        nextStrike: 0,
      });
    });
  }

  /** Let go of held notes, because the music stopped, jumped or an instrument was switched off. */
  release(time: number, slot?: number): void {
    for (const bolt of this.bolts) {
      if (slot === undefined || bolt.slot === slot) bolt.hold = Math.min(bolt.hold, Math.max(time - bolt.start, SHORTEST_BOLT));
    }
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

    this.bolts = this.bolts.filter((bolt) => time - bolt.start < bolt.hold + bolt.travel);
    for (const bolt of this.bolts) this.drawBolt(bolt, time);

    this.afterglows = this.afterglows.filter((old) => time - old.start < ARC_FADE_SECONDS);
    for (const { slot, route, start, strength } of this.afterglows) {
      const glow = strength * (1 - (time - start) / ARC_FADE_SECONDS);
      for (let i = 1; i < route.length; i++) this.addSegment(route[i - 1], route[i], this.slots[slot].color, glow, glow);
    }

    const ringLife = RING_HOPS * RING_SECONDS_PER_HOP + RING_FADE_SECONDS;
    this.rings = this.rings.filter((ring) => time - ring.start < ringLife);
    for (const ring of this.rings) this.drawRing(ring, time);

    this.upload(this.segmentGeometry, this.segmentCount * 2);
    this.upload(this.pointGeometry, this.pointCount);
  }

  private drawBolt(bolt: Bolt, time: number): void {
    const age = time - bolt.start;
    if (age < 0) return;
    const { color } = this.slots[bolt.slot];
    const { strength, travel, hold } = bolt;
    const arc = ARC_GLOW * clamp01((hold - ARC_FROM[0]) / (ARC_FROM[1] - ARC_FROM[0]));
    const joined = age >= travel && age < hold;

    if (joined && time >= bolt.nextStrike) {
      // Lightning keeps looking for a better way to the ground.
      if (bolt.nextStrike > 0) {
        this.afterglows.push({ slot: bolt.slot, route: bolt.route, start: time, strength: arc * strength });
        bolt.route = this.findRoute(this.slots[bolt.slot].vertex, bolt.bend + either() * CHORD_FAN * 0.5);
      } else {
        this.rings.push({ slot: bolt.slot, hops: this.hubRings, start: time, strength });
      }
      bolt.nextStrike = time + ARC_SECONDS[0] + Math.random() * (ARC_SECONDS[1] - ARC_SECONDS[0]);
    }

    const { route } = bolt;
    const steps = route.length - 1;
    const head = ease(age / travel) * steps;
    const tail = age > hold ? ease((age - hold) / travel) * steps : 0;
    const lead = Math.max(LEAD * steps, 1);
    const glowAt = (i: number) => {
      const bright = clamp01(1 - (head - i) / lead) ** 2;
      const shimmer = 0.75 + 0.25 * Math.sin(i * 0.9 - time * 26 + bolt.bend * 90);
      const body = arc * shimmer * (age > hold ? clamp01((i - tail) / 3) : 1);
      return Math.max(bright * (age > hold ? clamp01((i - tail) / 2 + 0.3) : 1), body) * strength;
    };

    for (let i = Math.floor(tail); i < Math.min(head, steps); i++) {
      const near = glowAt(i);
      this.addSegment(route[i], route[i + 1], color, near, glowAt(i + 1));
      this.addPoint(route[i], color, near * 0.8, 3 + near * 3);
    }

    if (age < travel) this.addPoint(route[Math.min(Math.round(head), steps)], color, strength, 6 + strength * 7);
    if (joined) this.addPoint(this.hub, color, strength * (0.6 + 0.3 * Math.random()), 16 + strength * 12);
    const reached = Math.min(Math.floor(head), steps);
    for (; bolt.reached < reached; bolt.reached++) {
      const last = bolt.reached + 1 === steps;
      this.onTouch(route[bolt.reached + 1], (last ? 0.45 : 0.22) * strength);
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
