# Rubik's Cube solver — make.fun bounty rubiks-cube-solver-01-run-20261206

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/walterhayes1918-lab/rubiks-cube-solver-01-run-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/walterhayes1918-lab/rubiks-cube-solver-01-run-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

A Rubik's Cube solver for [Build the best Rubik's Cube solver, 6 December 2026](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206).
One program answers 10 scrambled cubes in a single run, as short as it can in the
half-turn metric.

## How it works

Herbert Kociemba's two-phase algorithm, implemented from scratch in a single
self-contained `main.ts` (Node 22, no dependencies):

- **Cubie model** with the six face turns as the kit spec defines them.
- **Coordinates**: corner twist, edge flip, middle-slice choice, corner permutation,
  UD-edge permutation, slice permutation.
- **Pruning tables** built at runtime by BFS (slice×twist, slice×flip, twist×flip,
  corner-perm×slice-perm, UD-edge-perm×slice-perm).
- **Search**: phase 1 enumerates subgroup states depth-first in rounds; each new
  state gets a phase-2 attempt plus a polish round. The search is budgeted purely
  by node count (40,000,000 per cube) — no clock, no randomness — so two runs
  write identical bytes.

## Run it

```sh
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Reads `/input/<id>/cube.txt` (or `$MAKEFUN_INPUT_DIR`) and writes
`/output/<id>/solution.txt` for every instance.

## Benchmark (practice set, kit scorer)

| entry | practice score | avg moves |
|-------|---------------|-----------|
| House baseline two-phase 1.0.0 | 585,405 | 21.7 |
| This solver | **672,250** | 19.8 |

All 10 practice instances solved; two full runs byte-identical. See the build
notes for the tuning history and the random-scramble correctness test (41/41 solved).

## License

MIT — see [LICENSE](LICENSE).
