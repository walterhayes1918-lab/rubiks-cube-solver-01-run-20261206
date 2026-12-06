// main.ts — Rubik's Cube solver for make.fun's rubiks-cube-solver-01-run-20261206.
// Herbert Kociemba's two-phase algorithm, implemented from scratch: a cubie
// model, coordinate move tables, BFS pruning tables, and a node-budgeted
// depth-first search. Node 22, no dependencies, no network, no clock and no
// randomness: every budget is a node count, so two runs write identical bytes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ---------------------------------------------------------------- cube model

const FACES = 'URFDLB';

// The six clockwise quarter turns, exactly as the kit spec defines them
// (generator/subject/cube.mjs): for each face, the cubie now at each
// position came from the listed position (cp/ep), and its orientation
// changes by the listed amount (co/eo).
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

// Facelet positions of each cubie in the 54-letter string (Kociemba order:
// faces U, R, F, D, L, B, nine facelets each, row by row from outside).
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

class Cube {
  constructor() {
    this.cp = [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  clone() {
    const c = new Cube();
    c.cp = this.cp.slice(); c.co = this.co.slice();
    c.ep = this.ep.slice(); c.eo = this.eo.slice();
    return c;
  }
  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
  toFacelets() {
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++)
      for (let n = 0; n < 3; n++)
        out[CORNER_FACELET[i][(n + this.co[i]) % 3]] = CORNER_COLOR[this.cp[i]][n];
    for (let i = 0; i < 12; i++)
      for (let n = 0; n < 2; n++)
        out[EDGE_FACELET[i][(n + this.eo[i]) % 2]] = EDGE_COLOR[this.ep[i]][n];
    return out.join('');
  }
}

function resetCube(c) {
  c.cp = [0, 1, 2, 3, 4, 5, 6, 7];
  c.co = [0, 0, 0, 0, 0, 0, 0, 0];
  c.ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  c.eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
}

// Scratch arrays so applying a turn allocates nothing.
const _cp = new Array(8), _co = new Array(8), _ep = new Array(12), _eo = new Array(12);
function applyBasic(c, b) {
  const ocp = c.cp, oco = c.co, oep = c.ep, oeo = c.eo;
  for (let i = 0; i < 8; i++) { _cp[i] = ocp[b.cp[i]]; _co[i] = (oco[b.cp[i]] + b.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { _ep[i] = oep[b.ep[i]]; _eo[i] = (oeo[b.ep[i]] + b.eo[i]) % 2; }
  for (let i = 0; i < 8; i++) { ocp[i] = _cp[i]; oco[i] = _co[i]; }
  for (let i = 0; i < 12; i++) { oep[i] = _ep[i]; oeo[i] = _eo[i]; }
}

// Move number m = face * 3 + power: power 0 quarter, 1 half, 2 counter-quarter.
function applyMove(c, m) {
  const b = BASIC[(m / 3) | 0];
  const times = (m % 3) + 1;
  for (let k = 0; k < times; k++) applyBasic(c, b);
}

// The cube a 54-letter facelet string names, or null when it names none.
function parseFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = new Cube();
  const seenC = new Array(8).fill(false);
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const a = s[CORNER_FACELET[i][ori]];
    const b = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const d = s[CORNER_FACELET[i][(ori + 2) % 3]];
    let j = -1;
    for (let k = 0; k < 8; k++) {
      const cc = CORNER_COLOR[k];
      if (cc[0] === a && cc[1] === b && cc[2] === d) { j = k; break; }
    }
    if (j < 0 || seenC[j]) return null;
    seenC[j] = true;
    c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Array(12).fill(false);
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
    let j = -1, o = 0;
    for (let k = 0; k < 12; k++) {
      const ec = EDGE_COLOR[k];
      if (ec[0] === a && ec[1] === b) { j = k; break; }
    }
    if (j < 0) {
      for (let k = 0; k < 12; k++) {
        const ec = EDGE_COLOR[k];
        if (ec[0] === b && ec[1] === a) { j = k; o = 1; break; }
      }
    }
    if (j < 0 || seenE[j]) return null;
    seenE[j] = true;
    c.ep[i] = j; c.eo[i] = o;
  }
  if (c.toFacelets() !== s) return null;
  return c;
}

// ---------------------------------------------------------------- coordinates
// Kociemba's coordinates. Phase 1 lives in (twist, flip, slice): the cube is
// in the subgroup G1 = <U, D, R2, F2, L2, B2> exactly when twist = 0,
// flip = 0 and slice = 494 (all four middle-slice edges home). Phase 2 lives
// in (corner permutation, UD-edge permutation, slice permutation).

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function cnk(n, k) {
  if (k < 0 || k > n) return 0;
  if (k > n - k) k = n - k;
  let s = 1;
  for (let i = 0; i < k; i++) s = (s * (n - i)) / (i + 1);
  return Math.round(s);
}

// Corner twist: base-3 digits of co[0..6]; co[7] follows from the sum rule.
function twistGet(c) {
  let v = 0;
  for (let i = 0; i < 7; i++) v = 3 * v + c.co[i];
  return v;
}
function twistSet(c, v) {
  resetCube(c);
  let parity = 0;
  for (let i = 6; i >= 0; i--) { c.co[i] = v % 3; parity += c.co[i]; v = (v / 3) | 0; }
  c.co[7] = (3 - (parity % 3)) % 3;
}

// Edge flip: base-2 digits of eo[0..10]; eo[11] follows from the sum rule.
function flipGet(c) {
  let v = 0;
  for (let i = 0; i < 11; i++) v = 2 * v + c.eo[i];
  return v;
}
function flipSet(c, v) {
  resetCube(c);
  let parity = 0;
  for (let i = 10; i >= 0; i--) { c.eo[i] = v % 2; parity += c.eo[i]; v = (v / 2) | 0; }
  c.eo[11] = (2 - (parity % 2)) % 2;
}

// Slice choice: which 4 of the 12 edge positions hold a middle-slice edge
// (ep >= 8), ranked as a combination: sum of C(p_j, j+1) over the sorted
// positions p_0 < p_1 < p_2 < p_3. Solved slice (positions 8,9,10,11) = 494.
function sliceGet(c) {
  let rank = 0, j = 0;
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) { rank += cnk(i, j + 1); j++; }
  return rank;
}
function sliceSet(c, v) {
  resetCube(c);
  const pos = [0, 0, 0, 0];
  let rem = v;
  for (let j = 3; j >= 0; j--) {
    let p = j === 3 ? 11 : pos[j + 1] - 1;
    while (cnk(p, j + 1) > rem) p--;
    pos[j] = p;
    rem -= cnk(p, j + 1);
  }
  const ep = new Array(12);
  let s = 0, u = 0;
  for (let i = 0; i < 12; i++) {
    if (s < 4 && pos[s] === i) { ep[i] = 8 + s; s++; }
    else { ep[i] = u; u++; }
  }
  c.ep = ep;
}

// Corner permutation: Lehmer code (factorial number system) of cp.
function cpGet(c) {
  let v = 0;
  for (let i = 0; i < 8; i++) {
    let d = 0;
    for (let j = i + 1; j < 8; j++) if (c.cp[j] < c.cp[i]) d++;
    v += d * FACT[7 - i];
  }
  return v;
}
function cpSet(c, v) {
  resetCube(c);
  const avail = [0, 1, 2, 3, 4, 5, 6, 7];
  for (let i = 0; i < 8; i++) {
    const f = FACT[7 - i];
    const d = (v / f) | 0; v %= f;
    c.cp[i] = avail.splice(d, 1)[0];
  }
}

// UD-edge permutation: Lehmer code of ep[0..7]. Only meaningful inside G1,
// where the eight UD edges occupy the eight UD positions.
function udGet(c) {
  let v = 0;
  for (let i = 0; i < 8; i++) {
    let d = 0;
    for (let j = i + 1; j < 8; j++) if (c.ep[j] < c.ep[i]) d++;
    v += d * FACT[7 - i];
  }
  return v;
}
function udSet(c, v) {
  resetCube(c);
  const avail = [0, 1, 2, 3, 4, 5, 6, 7];
  for (let i = 0; i < 8; i++) {
    const f = FACT[7 - i];
    const d = (v / f) | 0; v %= f;
    c.ep[i] = avail.splice(d, 1)[0];
  }
}

// Slice permutation: Lehmer code of the four slice edges' order in the
// slice positions. Only meaningful inside G1.
function spGet(c) {
  const a = [c.ep[8] - 8, c.ep[9] - 8, c.ep[10] - 8, c.ep[11] - 8];
  let v = 0;
  for (let i = 0; i < 4; i++) {
    let d = 0;
    for (let j = i + 1; j < 4; j++) if (a[j] < a[i]) d++;
    v += d * FACT[3 - i];
  }
  return v;
}
function spSet(c, v) {
  resetCube(c);
  const avail = [8, 9, 10, 11];
  for (let i = 0; i < 4; i++) {
    const f = FACT[3 - i];
    const d = (v / f) | 0; v %= f;
    c.ep[8 + i] = avail.splice(d, 1)[0];
  }
}

// ---------------------------------------------------------------- move tables
// table[v * stride + move] = the coordinate after applying that move to the
// cube with coordinate v. Built by setting a cube to v, applying the move,
// and reading the coordinate back.

function buildMoveTable(size, setFn, getFn) {
  const table = new Int32Array(size * 18);
  const c = new Cube();
  for (let v = 0; v < size; v++) {
    for (let m = 0; m < 18; m++) {
      setFn(c, v);
      applyMove(c, m);
      table[v * 18 + m] = getFn(c);
    }
  }
  return table;
}

function buildMoveTableSubset(size, moves, setFn, getFn) {
  const table = new Int32Array(size * moves.length);
  const c = new Cube();
  for (let v = 0; v < size; v++) {
    for (let k = 0; k < moves.length; k++) {
      setFn(c, v);
      applyMove(c, moves[k]);
      table[v * moves.length + k] = getFn(c);
    }
  }
  return table;
}

// ---------------------------------------------------------------- pruning tables
// BFS distances from the solved state in a pair of coordinates. A table
// entry is an admissible lower bound on the moves still needed, so the max
// over the tables that cover a phase is the search heuristic for that phase.
// States are indexed a * sizeB + b; `root` is the solved pair's index (0
// for most pairs — but the solved slice coordinate is 494, not 0, so the
// slice tables are rooted at 494). The BFS keeps the two coordinates in
// parallel queues so no division is needed on the hot path.

function buildPrune(sizeA, sizeB, transA, transB, nMoves, root) {
  const size = sizeA * sizeB;
  const dist = new Uint8Array(size).fill(255);
  dist[root] = 0;
  const qa = new Int32Array(size);
  const qb = new Int32Array(size);
  let head = 0, tail = 1;
  qa[0] = (root / sizeB) | 0; qb[0] = root % sizeB;
  while (head < tail) {
    const a = qa[head], b = qb[head];
    head++;
    const d = dist[a * sizeB + b] + 1;
    const baseA = a * nMoves, baseB = b * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const a2 = transA[baseA + m];
      const b2 = transB[baseB + m];
      const idx = a2 * sizeB + b2;
      if (dist[idx] === 255) {
        dist[idx] = d;
        qa[tail] = a2; qb[tail] = b2;
        tail++;
      }
    }
  }
  return dist;
}

// ---------------------------------------------------------------- search setup

// Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2 (quarter turns of
// U/D, half turns of R/F/L/B — the moves that stay inside G1).
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const MOVE2K = new Int8Array(18).fill(-1);
for (let k = 0; k < MOVES2.length; k++) MOVE2K[MOVES2[k]] = k;

// Moves allowed after face `last` (6 = none): never the same face twice
// running, and opposite faces only in the order U D, R L, F B, so
// commutative pairs are generated once. U then D is allowed, D then U is not.
const NEXT1 = [];
const NEXT2 = [];
for (let last = 0; last <= 6; last++) {
  const a1 = [], a2 = [];
  for (let f = 0; f < 6; f++) {
    if (last !== 6 && (f === last || f === last - 3)) continue;
    for (let p = 0; p < 3; p++) a1.push(f * 3 + p);
  }
  for (const m of MOVES2) {
    const f = (m / 3) | 0;
    if (last !== 6 && (f === last || f === last - 3)) continue;
    a2.push(m);
  }
  NEXT1.push(a1);
  NEXT2.push(a2);
}

// Budgets, all in nodes: the search is deterministic because it never reads
// the clock.
const BUDGET = 40000000; // nodes per cube, phase 1 + phase 2 together
const D1MAX = 14;        // deepest phase-1 round
const EARLY_STOP = 16;   // stop a cube once a solution this short is found
const CAP1 = 8000;       // nodes for a G1 state's first phase-2 attempt
const CAP2 = 30000;      // nodes for a polish attempt on the same state

// Move tables and pruning tables, built once for the whole set.
const TWT = buildMoveTable(2187, twistSet, twistGet);
const FLT = buildMoveTable(2048, flipSet, flipGet);
const SLT = buildMoveTable(495, sliceSet, sliceGet);
const CPT2 = buildMoveTableSubset(40320, MOVES2, cpSet, cpGet);
const UDT = buildMoveTableSubset(40320, MOVES2, udSet, udGet);
const SPT = buildMoveTableSubset(24, MOVES2, spSet, spGet);
const PST = buildPrune(2187, 495, TWT, SLT, 18, 494);   // slice x twist (solved slice is 494)
const PSF = buildPrune(2048, 495, FLT, SLT, 18, 494);   // slice x flip (solved slice is 494)
const PTF = buildPrune(2187, 2048, TWT, FLT, 18, 0);    // twist x flip
const PCP = buildPrune(40320, 24, CPT2, SPT, 10, 0);     // corner perm x slice perm
const PUD = buildPrune(40320, 24, UDT, SPT, 10, 0);      // UD-edge perm x slice perm

const MOVE_NAMES = [];
for (let f = 0; f < 6; f++)
  for (const s of ['', '2', "'"]) MOVE_NAMES.push(FACES[f] + s);

// ---------------------------------------------------------------- the search
// Per-cube state, reset by solveCube.
let SPENT = 0;        // nodes spent on this cube
let BESTLEN = 23;     // best solution length found so far
let BEST = null;      // best solution (array of move numbers)
let ABORTED = false;  // the node budget ran out mid-enumeration
let SEEN;             // G1 states already attempted, keyed (cp, ud, sp)
let POLISH;           // states whose first attempt ran out of nodes
let STARTCUBE;        // the scrambled cube being solved
const PATH1 = new Int8Array(16);
const PATH2 = new Int8Array(24);

// Phase 2: iterative-deepening DFS from a G1 state (cp, ud, sp), looking for
// a solution shorter than BESTLEN - d1. Returns 1 when one is found (BEST
// updated), 0 when none shorter exists for this state, -1 when the node cap
// or the cube budget stopped the search before it could prove either way.
function phase2(cp, ud, sp, h2, d1, cap, lastFace) {
  let nodes = 0;
  let aborted = false;
  function dfs(depth, target, cp, ud, sp, last) {
    if (++nodes > cap || SPENT + nodes >= BUDGET) { aborted = true; return false; }
    if (depth === target) return cp === 0 && ud === 0 && sp === 0;
    const rem = target - depth;
    if (Math.max(PCP[cp * 24 + sp], PUD[ud * 24 + sp]) > rem) return false;
    const next = NEXT2[last];
    for (let i = 0; i < next.length; i++) {
      const m = next[i];
      const k = MOVE2K[m];
      PATH2[depth] = m;
      if (dfs(depth + 1, target, CPT2[cp * 10 + k], UDT[ud * 10 + k], SPT[sp * 10 + k], (m / 3) | 0)) return true;
      if (aborted) return false;
    }
    return false;
  }
  for (let d2 = h2; d1 + d2 < BESTLEN; d2++) {
    if (dfs(0, d2, cp, ud, sp, lastFace)) {
      BEST = [];
      for (let i = 0; i < d1; i++) BEST.push(PATH1[i]);
      for (let i = 0; i < d2; i++) BEST.push(PATH2[i]);
      BESTLEN = d1 + d2;
      SPENT += nodes;
      return 1;
    }
    if (aborted) { SPENT += nodes; return -1; }
  }
  SPENT += nodes;
  return 0;
}

// A phase-1 sequence of length d1 just reached G1. Replay it on the start
// cube to read the state's full coordinates, then try phase 2 on it —
// unless an identical state was already tried, or it cannot beat the best.
function considerG1(d1) {
  const c = STARTCUBE.clone();
  for (let i = 0; i < d1; i++) applyMove(c, PATH1[i]);
  const cp = cpGet(c), ud = udGet(c), sp = spGet(c);
  const key = (cp * 40320 + ud) * 24 + sp;
  if (SEEN.has(key)) return;
  SEEN.add(key);
  const h2 = Math.max(PCP[cp * 24 + sp], PUD[ud * 24 + sp]);
  if (d1 + h2 >= BESTLEN) return;
  const lastFace = d1 === 0 ? 6 : (PATH1[d1 - 1] / 3) | 0;
  const r = phase2(cp, ud, sp, h2, d1, CAP1, lastFace);
  if (r === -1 && d1 + h2 < BESTLEN) POLISH.push([cp, ud, sp, h2, d1, lastFace]);
}

// Phase 1: depth-first enumeration of move sequences of exactly `target`
// moves, pruned by the phase-1 heuristic. Every sequence that lands in G1
// gets a phase-2 attempt on the spot.
function phase1dfs(depth, target, tw, fl, sl, last) {
  if (++SPENT >= BUDGET) { ABORTED = true; return; }
  if (depth === target) {
    if (tw === 0 && fl === 0 && sl === 494) considerG1(depth);
    return;
  }
  const rem = target - depth;
  if (Math.max(PST[tw * 495 + sl], PSF[fl * 495 + sl], PTF[tw * 2048 + fl]) > rem) return;
  const next = NEXT1[last];
  for (let i = 0; i < next.length; i++) {
    const m = next[i];
    PATH1[depth] = m;
    phase1dfs(depth + 1, target, TWT[tw * 18 + m], FLT[fl * 18 + m], SLT[sl * 18 + m], (m / 3) | 0);
    if (ABORTED) return;
  }
}

// States whose first phase-2 attempt ran out of nodes get one more attempt
// with a bigger cap, now that the best length may have tightened.
function polish() {
  const queue = POLISH;
  POLISH = [];
  for (const [cp, ud, sp, h2, d1, lastFace] of queue) {
    if (SPENT >= BUDGET || BESTLEN <= EARLY_STOP) return;
    if (d1 + h2 >= BESTLEN) continue;
    phase2(cp, ud, sp, h2, d1, CAP2, lastFace);
  }
}

// Solve one scrambled cube. Returns the move numbers of the shortest
// solution found within the node budget (never null: the first G1 state
// always yields a phase-2 solution, and an empty array when already solved).
function solveCube(start) {
  STARTCUBE = start;
  SPENT = 0; BESTLEN = 23; BEST = null; ABORTED = false;
  SEEN = new Set(); POLISH = [];
  const tw0 = twistGet(start), fl0 = flipGet(start), sl0 = sliceGet(start);
  const h1min = Math.max(PST[tw0 * 495 + sl0], PSF[fl0 * 495 + sl0], PTF[tw0 * 2048 + fl0]);
  for (let d1 = h1min; d1 <= D1MAX; d1++) {
    if (d1 >= BESTLEN || SPENT >= BUDGET || BESTLEN <= EARLY_STOP) break;
    phase1dfs(0, d1, tw0, fl0, sl0, 6);
    if (ABORTED) break;
    polish();
  }
  return BEST ?? [];
}

// ---------------------------------------------------------------- driver
// Reads every instance under the input directory, solves it, and writes its
// move string to the matching output directory.

for (const id of readdirSync(INPUT_DIR).sort()) {
  const text = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
  const cube = parseFacelets(text);
  if (cube === null) throw new Error(id + '/cube.txt names no cube');
  const moves = solveCube(cube);
  mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
  writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), moves.map((m) => MOVE_NAMES[m]).join(' ') + '\n');
}
