import QUnit from 'qunit';

import { SCORE } from '../src/const.js';
import { BONES, GUARDS, PLAYER_START, PLINTHS, VAN_ZONE, WALLS, BLOCKS, rectContains } from '../src/layout.js';
import { FloorGrid, inCone, museumClock, scoreRun, yawTo } from '../src/logic.js';
import { parseSave } from '../src/save.js';

const grid = new FloorGrid();

QUnit.module('vision');

QUnit.test('a guard looking up the screen sees ahead, not behind', (assert) => {
  const g = { x: 0, z: 0 };
  assert.true(inCone(g, 0, { x: 0, z: -5 }, 8.5, 0.56), 'straight ahead');
  assert.false(inCone(g, 0, { x: 0, z: 5 }, 8.5, 0.56), 'behind');
  assert.false(inCone(g, 0, { x: 0, z: -10 }, 8.5, 0.56), 'out of range');
  assert.false(inCone(g, 0, { x: 5, z: -1 }, 8.5, 0.56), 'too far to the side');
  assert.true(inCone(g, yawTo(g, { x: 5, z: -1 }), { x: 5, z: -1 }, 8.5, 0.56), 'after turning toward it');
});

QUnit.test('walls block line of sight', (assert) => {
  // The Aztec | Hall wall stands at x = -10 between z -22 and -8.
  assert.false(grid.lineOfSight({ x: -14, z: -15 }, { x: -6, z: -15 }), 'through the wall');
  assert.true(grid.lineOfSight({ x: -6, z: -15 }, { x: 6, z: -15 }), 'open hall');
});

QUnit.module('level');

QUnit.test('every bone, plinth, guard waypoint and the start are reachable on the walk grid', (assert) => {
  const start = PLAYER_START;
  const targets = [
    ...BONES.filter((b) => b.id !== 'skull').map((b) => ({ name: b.name, p: b.pos })),
    ...PLINTHS.map((p, i) => ({ name: `plinth ${i}`, p })),
    ...GUARDS.flatMap((g) => g.route.map((p, i) => ({ name: `${g.name} ${i}`, p }))),
  ];
  for (const t of targets) {
    const path = grid.findPath(start, t.p);
    assert.true(path.length > 0, `path to ${t.name}`);
  }
});

QUnit.test('the skull mount can be walked around and the van zone is outside the museum', (assert) => {
  assert.true(grid.findPath(PLAYER_START, { x: 0, z: -6.6 }).length > 0, 'south edge of the mount');
  assert.true(VAN_ZONE.z0 > 14, 'van zone is in the yard');
});

QUnit.test('no bone or plinth sits inside a wall or block', (assert) => {
  const solids = [...WALLS, ...BLOCKS];
  for (const b of BONES) {
    if (b.id === 'skull') continue;
    assert.false(solids.some((r) => rectContains(r, b.pos.x, b.pos.z, 0.3)), b.name);
  }
  for (const [i, p] of PLINTHS.entries()) {
    assert.false(solids.some((r) => rectContains(r, p.x, p.z, 0.3)), `plinth ${i}`);
  }
});

QUnit.test('guard patrol legs never cross a wall', (assert) => {
  for (const g of GUARDS) {
    for (let i = 0; i < g.route.length; i++) {
      const a = g.route[i];
      const b = g.route[(i + 1) % g.route.length];
      if (g.pingPong && i === g.route.length - 1) continue;
      assert.true(grid.lineOfSight(a, b), `${g.name} leg ${i}`);
    }
  }
});

QUnit.module('scoring');

QUnit.test('a clean, fast escape is an S with the ghost bonus', (assert) => {
  const r = scoreRun({ bonesValue: 112000, timeLeft: 200, busts: 0, chases: 0, escaped: true }, SCORE);
  assert.strictEqual(r.grade, 'S');
  assert.true(r.ghost);
  assert.strictEqual(r.total, 112000 + 200 * SCORE.timeBonusPerSecond + SCORE.ghostBonus);
});

QUnit.test('busts cost money and grade, and failing never scores below zero', (assert) => {
  const r = scoreRun({ bonesValue: 112000, timeLeft: 30, busts: 2, chases: 3, escaped: true }, SCORE);
  assert.strictEqual(r.grade, 'C');
  const f = scoreRun({ bonesValue: 0, timeLeft: 0, busts: 3, chases: 5, escaped: false }, SCORE);
  assert.strictEqual(f.total, 0);
  assert.strictEqual(f.grade, 'F');
});

QUnit.test('the museum clock runs midnight to 6 AM', (assert) => {
  assert.strictEqual(museumClock(0, 360), '12:00 AM');
  assert.strictEqual(museumClock(180, 360), '3:00 AM');
  assert.strictEqual(museumClock(359, 360), '5:59 AM');
});

QUnit.module('save');

QUnit.test('bad or missing saves fall back to defaults', (assert) => {
  assert.deepEqual(parseSave(null), { bestHaul: 0, bestGrade: '', muted: false });
  assert.deepEqual(parseSave('{not json'), { bestHaul: 0, bestGrade: '', muted: false });
  assert.deepEqual(parseSave('{"bestHaul":-5,"bestGrade":"Z","muted":"yes"}'), { bestHaul: 0, bestGrade: '', muted: false });
  assert.deepEqual(parseSave('{"bestHaul":1500,"bestGrade":"A","muted":true}'), { bestHaul: 1500, bestGrade: 'A', muted: true });
});
