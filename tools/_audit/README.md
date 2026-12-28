# Audit tools (temporary, removed before merge)

- `tests/zz-pen.test.ts`: per 2026 robot, loads it full, settles, shoots; writes `zz.log` (share of balls sunk > 15 / 30 mm into drawn
  parts while loaded / shooting, `fed` = balls in the feed lane, time to first shot, FUEL/s against the config) and `zz2.log`
  (which part, where, which way). Run a few: `TEAMS=4414,1323 npx vitest run --project fast tests/zz-pen.test.ts`. Delete zz*.log first.
  Some fed overlap is right: wheels squeeze the ball by 10-25 mm. A lane through a plate is not.
- Pictures: `npx vite --port <own port> --strictPort` from the worktree, then (playwright-core is in the rig folder, run from there)
  `run2.mjs <jobs.json> [names]` for frame sheets of a robot doing something in the real physics (see dump.json / clips.json; `cut` slices the
  robot open at that height, `every` = physics steps (90/s) between frames), and `robot2.mjs <season> <team> <poses> "orbit:tilt:zoom|.." <prefix>` for the gallery.
  Both have port 5317 hard-coded: copy them and change it.
