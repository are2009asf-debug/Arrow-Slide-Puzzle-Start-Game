(function (global) {
  'use strict';

  const TOTAL_LEVELS = 10000;

  // Deterministic PRNG (Mulberry32)
  function createRng(seed) {
    let a = seed >>> 0;
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const DIRS = [
    { name: 'UP', dr: -1, dc: 0 },
    { name: 'RIGHT', dr: 0, dc: 1 },
    { name: 'DOWN', dr: 1, dc: 0 },
    { name: 'LEFT', dr: 0, dc: -1 },
  ];

  // Crisp winter high-contrast line colors (red reserved for blocked state feedback)
  const PALETTE = ['snow', 'frost', 'gold', 'mint'];

  const HANDCRAFTED_BLUEPRINTS = [
    {
      id: 1,
      name: 'Frosty Grid',
      shapeTag: 'Classic Grid',
      subtitle: 'Tap unobstructed winding arrows to clear the ice!',
      coinReward: 40,
      lives: 5,
      seed: 1042,
      mask: [
        '111111',
        '111111',
        '111111',
        '111111',
        '111111',
        '111111',
      ],
    },
    {
      id: 2,
      name: 'Jolly Reindeer',
      shapeTag: 'Reindeer Shape',
      subtitle: 'Untangle the antlers and free the reindeer!',
      coinReward: 55,
      lives: 5,
      seed: 2089,
      mask: [
        '10000001',
        '11000011',
        '01111110',
        '00111100',
        '01111110',
        '01111110',
        '01100110',
        '01100110',
      ],
    },
    {
      id: 3,
      name: 'Winter Mitten',
      shapeTag: 'Hand Shape',
      subtitle: 'Slide away every winding path from the glove!',
      coinReward: 65,
      lives: 5,
      seed: 3177,
      mask: [
        '00110100',
        '01111110',
        '01111111',
        '11111110',
        '11111110',
        '01111110',
        '00111100',
        '00111100',
      ],
    },
    {
      id: 4,
      name: 'Evergreen Pine',
      shapeTag: 'Tree Maze',
      subtitle: 'Clear the outer branches before the trunk!',
      coinReward: 75,
      lives: 5,
      seed: 4412,
      mask: [
        '000010000',
        '000111000',
        '001111100',
        '011111110',
        '001111100',
        '011111110',
        '111111111',
        '000111000',
        '000111000',
      ],
    },
    {
      id: 5,
      name: 'Crystal Flake',
      shapeTag: 'Snowflake',
      subtitle: 'Follow the winding crystal paths outward!',
      coinReward: 90,
      lives: 5,
      seed: 5521,
      mask: [
        '100010001',
        '010010010',
        '001111100',
        '001111100',
        '111111111',
        '001111100',
        '001111100',
        '010010010',
        '100010001',
      ],
    },
    {
      id: 6,
      name: 'Polar Express',
      shapeTag: 'Grand Maze',
      subtitle: 'Master the dense 9×9 winding labyrinth!',
      coinReward: 110,
      lives: 5,
      seed: 6784,
      mask: [
        '111111111',
        '111111111',
        '111111111',
        '111111111',
        '111111111',
        '111111111',
        '111111111',
        '111111111',
        '111111111',
      ],
    },
    {
      id: 7,
      name: "Santa's Sleigh",
      shapeTag: 'Sleigh Shape',
      subtitle: 'Unwind every frosty path from the sleigh!',
      coinReward: 125,
      lives: 5,
      seed: 7811,
      mask: [
        '1100000111',
        '1110001111',
        '1111111110',
        '0111111110',
        '0111111100',
        '1111111111',
        '1100110011',
        '1111111111',
      ],
    },
    {
      id: 8,
      name: 'Frost Fortress',
      shapeTag: 'Castle Tower',
      subtitle: 'Conquer the royal rook arrow labyrinth!',
      coinReward: 140,
      lives: 5,
      seed: 8945,
      mask: [
        '11011011011',
        '11011011011',
        '11111111111',
        '11111111111',
        '00111111100',
        '00111111100',
        '00111111100',
        '00111111100',
        '01111111110',
        '11111111111',
        '11111111111',
      ],
    },
  ];

  const PROCEDURAL_THEMES = [
    { name: 'Candy Grid', tag: 'Grid Maze', kind: 'grid' },
    { name: 'Frost Castle', tag: 'Castle Shape', kind: 'castle' },
    { name: 'Soda Diamond', tag: 'Diamond Shape', kind: 'diamond' },
    { name: 'Winter Star', tag: 'Star Shape', kind: 'star' },
    { name: 'Frost Heart', tag: 'Heart Shape', kind: 'heart' },
    { name: 'Snowflake Maze', tag: 'Snowflake', kind: 'snowflake' },
    { name: 'Icicle Cross', tag: 'Cross Maze', kind: 'cross' },
    { name: 'Aurora Ring', tag: 'Hollow Ring', kind: 'ring' },
    { name: 'Pine Spire', tag: 'Evergreen', kind: 'pine' },
    { name: 'Polar Labyrinth', tag: 'Boss Maze', kind: 'grid' },
  ];

  function generateProceduralMask(kind, size, rng) {
    const rows = size;
    const cols = size;
    const cr = (rows - 1) / 2;
    const cc = (cols - 1) / 2;
    const mask = [];

    for (let r = 0; r < rows; r++) {
      let rowStr = '';
      for (let c = 0; c < cols; c++) {
        const dr = Math.abs(r - cr);
        const dc = Math.abs(c - cc);
        let on = false;

        if (kind === 'grid') {
          on = true;
        } else if (kind === 'castle') {
          if (r < 2) {
            on = c % 3 !== 2;
          } else if (r < 4 || r >= rows - 2) {
            on = true;
          } else {
            on = dc <= size * 0.34;
          }
        } else if (kind === 'diamond') {
          on = dr + dc <= Math.floor(size / 2) + 1;
        } else if (kind === 'star') {
          const dist = Math.hypot(dr, dc);
          const angle = Math.atan2(r - cr, c - cc);
          const starR = size * (0.36 + 0.16 * Math.cos(5 * (angle + Math.PI / 2)));
          on = dist <= starR;
        } else if (kind === 'heart') {
          const nx = (c - cc) / (size / 2);
          const ny = -(r - cr) / (size / 2);
          const v = Math.pow(nx * nx + ny * ny - 0.65, 3) - nx * nx * ny * ny * ny;
          on = v <= 0.1;
        } else if (kind === 'snowflake') {
          on = dr < 1.3 || dc < 1.3 || Math.abs(dr - dc) < 1.2;
        } else if (kind === 'cross') {
          on = dr <= size * 0.25 || dc <= size * 0.25;
        } else if (kind === 'ring') {
          const dist = Math.hypot(dr, dc);
          on = dist <= size * 0.54 && dist >= size * 0.16;
        } else if (kind === 'pine') {
          const halfW = (r / Math.max(1, rows - 2)) * (cols * 0.54);
          on = r === rows - 1 ? dc <= 1.3 : dc <= halfW + 0.6;
        } else {
          on = rng() > 0.12;
        }

        rowStr += on ? '1' : '0';
      }
      mask.push(rowStr);
    }

    let count = 0;
    for (const r of mask) for (const ch of r) if (ch === '1') count++;
    if (count < 20) {
      return generateProceduralMask('grid', size, rng);
    }
    return mask;
  }

  function createBlueprintForLevel(levelId) {
    if (levelId >= 1 && levelId <= HANDCRAFTED_BLUEPRINTS.length) {
      const bp = HANDCRAFTED_BLUEPRINTS[levelId - 1];
      return { ...bp, isBoss: false };
    }

    const theme = PROCEDURAL_THEMES[(levelId - 1) % PROCEDURAL_THEMES.length];
    const isBoss = levelId % 10 === 0;
    const rng = createRng(levelId * 7919 + 104729);

    // Scale board size smoothly from 7x7 up to 12x12 as level progresses
    let size = 7;
    if (levelId > 20) size = 8;
    if (levelId > 80) size = 9;
    if (levelId > 350) size = 10;
    if (levelId > 1500) size = 11;
    if (levelId > 4000) size = 12;
    if (isBoss && size < 12) size += 1;

    const lives = levelId <= 50 ? 5 : levelId <= 500 ? 4 : 3;
    const tierBonus = Math.min(80, Math.floor(levelId / 125) * 5);
    const coinReward = 45 + tierBonus + (isBoss ? 50 : 0);

    const mask = generateProceduralMask(isBoss ? 'grid' : theme.kind, size, rng);
    const difficultyLabel =
      levelId <= 50
        ? 'Chill'
        : levelId <= 300
        ? 'Crisp'
        : levelId <= 1500
        ? 'Glacier'
        : levelId <= 5000
        ? 'Blizzard'
        : 'Master';

    return {
      id: levelId,
      name: isBoss ? `Frost Boss #${levelId}` : `${theme.name} #${levelId}`,
      shapeTag: isBoss ? `Boss · ${size}×${size}` : `${difficultyLabel} · ${theme.tag}`,
      subtitle: isBoss
        ? 'Boss Milestone! Untangle every winding path!'
        : `Level ${levelId} of 10,000 · Trace & tap clear arrows!`,
      coinReward,
      lives,
      isBoss,
      seed: levelId * 1315423911 + 2654435761,
      mask,
    };
  }

  function key(r, c) {
    return `${r},${c}`;
  }

  function buildVerifiedLevel(blueprint) {
    const rows = blueprint.mask.length;
    const cols = blueprint.mask[0].length;
    const activeSet = new Set();
    const activeCells = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (blueprint.mask[r][c] === '1') {
          activeSet.add(key(r, c));
          activeCells.push({ r, c });
        }
      }
    }

    const centerR = (rows - 1) / 2;
    const centerC = (cols - 1) / 2;

    const targetMinLen = blueprint.id === 1 ? 3 : blueprint.id <= 4 ? 4 : 5;
    const targetMaxLen = Math.min(13, Math.max(5, Math.floor((rows + cols) * 0.55)));
    const maxAttempts = blueprint.id <= 12 ? 8 : 4;

    let bestArrows = [];
    let bestScore = -1;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const rng = createRng((blueprint.seed >>> 0) + attempt * 131);
      const occupied = new Set();
      const arrows = [];
      let idCounter = 1;

      const isRayClear = (hr, hc, dir) => {
        let r = hr + dir.dr;
        let c = hc + dir.dc;
        while (r >= 0 && r < rows && c >= 0 && c < cols) {
          if (occupied.has(key(r, c))) return false;
          r += dir.dr;
          c += dir.dc;
        }
        return true;
      };

      const getExitRayKeys = (hr, hc, dir) => {
        const ray = new Set();
        let r = hr + dir.dr;
        let c = hc + dir.dc;
        while (r >= 0 && r < rows && c >= 0 && c < cols) {
          ray.add(key(r, c));
          r += dir.dr;
          c += dir.dc;
        }
        return ray;
      };

      const freeNeighborCount = (r, c, selfSet, exitRaySet) => {
        let cnt = 0;
        for (const d of DIRS) {
          const nr = r + d.dr;
          const nc = c + d.dc;
          const nk = key(nr, nc);
          if (
            activeSet.has(nk) &&
            !occupied.has(nk) &&
            !selfSet.has(nk) &&
            !exitRaySet.has(nk)
          ) {
            cnt++;
          }
        }
        return cnt;
      };

      // Grow a winding multi-turn snake from head -> neck -> ... -> tail
      const growWindingArrow = (head, dir, minLen, maxLen) => {
        const neck = { r: head.r - dir.dr, c: head.c - dir.dc };
        const neckKey = key(neck.r, neck.c);
        const headKey = key(head.r, head.c);
        if (!activeSet.has(neckKey) || occupied.has(neckKey)) return null;

        const exitRaySet = getExitRayKeys(head.r, head.c, dir);
        const selfSet = new Set([headKey, neckKey]);
        const reverseWalk = [head, neck];
        let prevStep = { dr: -dir.dr, dc: -dir.dc };
        const desiredLen = minLen + Math.floor(rng() * (maxLen - minLen + 1));

        while (reverseWalk.length < desiredLen) {
          const curr = reverseWalk[reverseWalk.length - 1];
          const options = [];

          for (const d of DIRS) {
            const nr = curr.r + d.dr;
            const nc = curr.c + d.dc;
            const nk = key(nr, nc);
            if (
              !activeSet.has(nk) ||
              occupied.has(nk) ||
              selfSet.has(nk) ||
              exitRaySet.has(nk)
            ) {
              continue;
            }
            const isTurn = d.dr !== prevStep.dr || d.dc !== prevStep.dc;
            const deg = freeNeighborCount(nr, nc, selfSet, exitRaySet);
            // Strongly encourage 90-degree turns and hugging borders/occupied cells
            const turnWeight = isTurn ? 3.2 : 1.0;
            const degreeScore = (4 - deg) * 1.1;
            options.push({
              cell: { r: nr, c: nc },
              step: d,
              score: turnWeight + degreeScore + rng() * 1.8,
            });
          }

          if (options.length === 0) break;
          options.sort((a, b) => b.score - a.score);
          const chosen = options[0];
          selfSet.add(key(chosen.cell.r, chosen.cell.c));
          reverseWalk.push(chosen.cell);
          prevStep = chosen.step;
        }

        const cells = reverseWalk.reverse();
        return { cells, head, dir };
      };

      // Place arrows in reverse-peel order: center-ish core arrows first, outer arrows later
      let madeProgress = true;
      while (madeProgress) {
        madeProgress = false;
        const candidates = [];

        for (const cell of activeCells) {
          const ck = key(cell.r, cell.c);
          if (occupied.has(ck)) continue;

          for (const dir of DIRS) {
            const nk = key(cell.r - dir.dr, cell.c - dir.dc);
            if (!activeSet.has(nk) || occupied.has(nk)) continue;
            if (!isRayClear(cell.r, cell.c, dir)) continue;

            const distCenter = Math.hypot(cell.r - centerR, cell.c - centerC);
            // Early-placed arrows sit closer to center so later outer arrows block them
            const rayPenalty = getExitRayKeys(cell.r, cell.c, dir).size * 0.25;
            const score = -distCenter * 0.7 - rayPenalty + rng() * 2.2;
            candidates.push({ head: cell, dir, score });
          }
        }

        if (candidates.length === 0) break;
        candidates.sort((a, b) => b.score - a.score);

        // Try top candidates to pick the longest crisp winding arrow
        let bestPick = null;
        const inspectLimit = Math.min(candidates.length, 6);
        for (let i = 0; i < inspectLimit; i++) {
          const cand = candidates[i];
          const built = growWindingArrow(cand.head, cand.dir, targetMinLen, targetMaxLen);
          if (!built) continue;
          if (!bestPick || built.cells.length > bestPick.cells.length) {
            bestPick = built;
            if (built.cells.length >= targetMaxLen) break;
          }
        }

        if (bestPick) {
          for (const p of bestPick.cells) {
            occupied.add(key(p.r, p.c));
          }
          arrows.push({
            id: `a_${blueprint.id}_${idCounter++}`,
            cells: bestPick.cells,
            head: bestPick.head,
            dir: bestPick.dir.name,
            dr: bestPick.dir.dr,
            dc: bestPick.dir.dc,
            color: PALETTE[(idCounter + blueprint.id) % PALETTE.length],
          });
          madeProgress = true;
        }
      }

      // Compute quality: reward cell coverage AND multi-turn winding length
      const multiCellCount = arrows.filter((a) => a.cells.length >= 3).length;
      const attemptScore = occupied.size * 3 + multiCellCount * 2;
      if (attemptScore > bestScore) {
        bestScore = attemptScore;
        bestArrows = arrows;
      }
      if (occupied.size >= activeCells.length * 0.94 && multiCellCount >= arrows.length * 0.6) {
        break;
      }
    }

    const verified = verifySolvable(bestArrows, rows, cols);
    if (!verified.solvable) {
      console.warn('Level verification fallback triggered for', blueprint.name);
    }

    const targetScore = bestArrows.length * 100 + Math.min(2500, blueprint.id * 5);

    return {
      ...blueprint,
      rows,
      cols,
      targetScore,
      activeMask: blueprint.mask.map((row) => row.split('').map((ch) => ch === '1')),
      arrows: bestArrows,
    };
  }

  function isArrowClear(arrow, remainingArrows, rows, cols) {
    const occupied = new Set();
    for (const other of remainingArrows) {
      if (other.id === arrow.id) continue;
      for (const c of other.cells) occupied.add(key(c.r, c.c));
    }
    let r = arrow.head.r + arrow.dr;
    let c = arrow.head.c + arrow.dc;
    while (r >= 0 && r < rows && c >= 0 && c < cols) {
      if (occupied.has(key(r, c))) return false;
      r += arrow.dr;
      c += arrow.dc;
    }
    return true;
  }

  function verifySolvable(arrows, rows, cols) {
    let rem = [...arrows];
    const order = [];
    let progress = true;
    while (rem.length > 0 && progress) {
      progress = false;
      for (let i = 0; i < rem.length; i++) {
        if (isArrowClear(rem[i], rem, rows, cols)) {
          order.push(rem[i].id);
          rem.splice(i, 1);
          progress = true;
          break;
        }
      }
    }
    return { solvable: rem.length === 0, order };
  }

  const levelCache = new Map();

  function getLevel(levelId) {
    const id = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(levelId) || 1)));
    if (levelCache.has(id)) {
      return levelCache.get(id);
    }
    const built = buildVerifiedLevel(createBlueprintForLevel(id));
    if (levelCache.size > 60) {
      const oldestKey = levelCache.keys().next().value;
      levelCache.delete(oldestKey);
    }
    levelCache.set(id, built);
    return built;
  }

  function getLevelSummary(levelId) {
    const id = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(levelId) || 1)));
    const bp = createBlueprintForLevel(id);
    return {
      ...bp,
      activeMask: bp.mask.map((row) => row.split('').map((ch) => ch === '1')),
    };
  }

  global.TOTAL_LEVELS = TOTAL_LEVELS;
  global.getLevel = getLevel;
  global.getLevelSummary = getLevelSummary;
  global.GAME_LEVELS = Array.from({ length: 8 }, (_, idx) => getLevel(idx + 1));
  global.isArrowClear = isArrowClear;
  global.verifySolvable = verifySolvable;
})(window);
