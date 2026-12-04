# Nonogram Solver

A deterministic nonogram solver for the make.fun bounty
[nonogram-solver-01-run-20261202](https://make.fun/c/nonogram-solver-01-run-20261202).

![Bounty](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)
![Rank](https://make.fun/badge/nonogram-solver-01-run-20261202/freehrdians-commits/nonogram-solver/rank.svg)
![Reward](https://make.fun/badge/nonogram-solver-01-run-20261202/freehrdians-commits/nonogram-solver/reward.svg)

## How it works

`main.ts` (Node 22, standard library only) reads every instance from
`/input/<id>/puzzle.txt` and writes `/output/<id>/solution.txt`.

- **Line DP**: for each row/column, a forward-backward dynamic program over
  the block clues computes, for every cell, whether it can be filled and
  whether it can be empty in some consistent placement — without enumerating
  placements.
- **Constraint propagation**: cells forced in all placements of a line are
  fixed; only lines whose cells changed are recomputed (dirty-line
  propagation) until a fixpoint or a contradiction.
- **Backtracking search**: when propagation stalls, the solver branches on
  the most constrained line (fewest unknown cells), trying each of its
  consistent placements; if a line has too many placements it samples
  placements from a PRNG seeded deterministically from the puzzle itself.
- Every solution is verified against all row and column clues before it is
  written. The work budget per instance is scaled from the puzzle size, never
  from the wall clock, so two runs write identical bytes.

## Practice set

| Metric | Result |
| --- | --- |
| Score | 500,000 / 1,000,000 (5 of 10 instances solved) |
| Baseline (line-guess 1.0.0) | 200,000 (2 of 10) |
| Total run time | ~22–28 s (limit 60 s) |

## License

MIT — see [LICENSE](LICENSE).
