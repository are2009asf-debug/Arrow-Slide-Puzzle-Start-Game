(function (global) {
  'use strict';

  // Single Unified System: 10,000 Unique Playable Levels (Mixed Hard & Easy)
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

  // Exact sequence for Levels 1..8: H, E, H, H, E, H, H, E; then ~75% Hard, ~25% Easy up to 10,000
  function isEasyLevel(levelId) {
    const id = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(levelId) || 1)));
    if (id <= 8) {
      return id === 2 || id === 5 || id === 8;
    }
    return (id - 8) % 4 === 3;
  }

  function isHardLevel(levelId) {
    return !isEasyLevel(levelId);
  }

  function getDifficultyRank(levelId) {
    return Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(Number(levelId) || 1)));
  }

  function buildSkullMask(rows = 46, cols = 37) {
    const cc = (cols - 1) / 2;
    const lines = [];
    for (let r = 0; r < rows; r++) {
      let s = '';
      for (let c = 0; c < cols; c++) {
        let on = false;
        const dx = c - cc;
        if (r <= 22) {
          const dy = (r - 11.8) / 12.0;
          const rx = r <= 15 ? 15.0 : 14.0;
          const ell = (dx / rx) * (dx / rx) + dy * dy;
          on = ell <= 1.0;
          if (on && r >= 18 && Math.abs(dx) > 11.8) on = false;
          const leftEye =
            Math.pow((c - (cc - 6.1)) / 3.9, 2) + Math.pow((r - 13.5) / 4.3, 2) <= 1.0;
          const rightEye =
            Math.pow((c - (cc + 6.1)) / 3.9, 2) + Math.pow((r - 13.5) / 4.3, 2) <= 1.0;
          if (leftEye || rightEye) on = false;
          const nose = r >= 18 && r <= 22 && Math.abs(dx) <= (r === 18 ? 1.1 : 2.1);
          if (nose) on = false;
        } else if (r <= 31) {
          const jawHalf = r === 31 ? 7.8 : r === 30 ? 9.2 : 10.0;
          on = Math.abs(dx) <= jawHalf;
        } else if (r >= 33 && r <= 45) {
          const t = (r - 39.0) / 5.8;
          const b1 = t * 14.8;
          const b2 = -t * 14.8;
          const nearEnd = Math.abs(dx) >= 13.0 ? 2.3 : 1.7;
          on =
            (Math.abs(dx - b1) <= nearEnd || Math.abs(dx - b2) <= nearEnd) &&
            Math.abs(dx) <= 17.5;
        }
        s += on ? '1' : '0';
      }
      lines.push(s);
    }
    return lines;
  }

  function buildGuitarMask(rows = 54, cols = 33) {
    const cc = (cols - 1) / 2;
    const lines = [];
    for (let r = 0; r < rows; r++) {
      let s = '';
      for (let c = 0; c < cols; c++) {
        let on = false;
        const dx = Math.abs(c - cc);
        if (r <= 5) {
          on = dx <= 5.3;
        } else if (r <= 17) {
          on = dx <= 2.9;
        } else if (r <= 53) {
          if (r <= 30) {
            const t = (r - 24.5) / 6.5;
            const maxW = 6.6 + 5.6 * Math.sqrt(Math.max(0, 1 - t * t * 0.88));
            on = dx <= maxW;
          } else if (r <= 34) {
            const t = Math.abs(r - 32.2) / 2.8;
            const maxW = 9.0 + t * 2.4;
            on = dx <= maxW;
          } else {
            const t = (r - 42.5) / 11.2;
            const maxW = 7.4 + 8.3 * Math.sqrt(Math.max(0, 1 - t * t));
            on = dx <= maxW;
            if (r === 53 && dx > 9.5) on = false;
          }
          const hole = Math.pow((c - cc) / 3.4, 2) + Math.pow((r - 30.8) / 3.3, 2) <= 1.0;
          if (hole) on = false;
        }
        s += on ? '1' : '0';
      }
      lines.push(s);
    }
    return lines;
  }

  const EASY_THEMES = [
    { name: 'Clear Grid', tag: 'Starter Maze', kind: 'rect', emoji: '➤' },
    { name: 'Crisp Trails', tag: 'Bevel Maze', kind: 'bevel', emoji: '💎' },
    { name: 'Arrow Diamond', tag: 'Diamond', kind: 'diamond', emoji: '🔷' },
    { name: 'Archway Path', tag: 'Arch Maze', kind: 'arch', emoji: '🏛️' },
    { name: 'Crossroads', tag: 'Cross Maze', kind: 'cross', emoji: '✚' },
    { name: 'Twin Lane', tag: 'Spire', kind: 'spire', emoji: '🔺' },
    { name: 'Aegis Grid', tag: 'Shield', kind: 'shield', emoji: '🛡️' },
  ];

  const HARD_THEMES = [
    { name: 'Iron Labyrinth', tag: 'Dense Grid', kind: 'rect', emoji: '🔥' },
    { name: 'Zigzag Vault', tag: 'Coiled Maze', kind: 'rect', emoji: '⚡' },
    { name: 'Continent Maze', tag: 'Map Shape', kind: 'island_map', emoji: '🗺️' },
    { name: 'Serpent Coil', tag: 'Bevel Grid', kind: 'bevel', emoji: '🐍' },
    { name: 'Citadel Core', tag: 'Lattice', kind: 'lattice', emoji: '🏰' },
    { name: 'Twin Citadel', tag: 'Twin Towers', kind: 'twin_towers', emoji: '🏛️' },
    { name: 'Hourglass Lock', tag: 'Hourglass', kind: 'hourglass', emoji: '⏳' },
    { name: 'Royal Crown', tag: 'Crown Maze', kind: 'crown', emoji: '👑' },
    { name: 'Aegis Bastion', tag: 'Shield Maze', kind: 'shield', emoji: '🛡️' },
    { name: 'Skull & Bones', tag: 'Skull Maze', kind: 'skull_bones', emoji: '💀' },
    { name: 'Acoustic Guitar', tag: 'Guitar Maze', kind: 'guitar', emoji: '🎸' },
  ];

  function generateProceduralMask(kind, rows, cols, rng) {
    if (kind === 'skull_bones') {
      return buildSkullMask(46, 37);
    }
    if (kind === 'guitar') {
      return buildGuitarMask(54, 33);
    }

    const cr = (rows - 1) / 2;
    const cc = (cols - 1) / 2;
    const mask = [];

    for (let r = 0; r < rows; r++) {
      let rowStr = '';
      for (let c = 0; c < cols; c++) {
        const dr = Math.abs(r - cr);
        const dc = Math.abs(c - cc);
        let on = false;

        if (kind === 'rect' || kind === 'grid') {
          on = true;
        } else if (kind === 'bevel') {
          const cut = dr >= cr - 1.2 && dc >= cc - 1.2;
          on = !cut;
        } else if (kind === 'diamond') {
          on = dr / Math.max(1, cr) + dc / Math.max(1, cc) <= 1.38;
        } else if (kind === 'arch') {
          const topRound = r < 2 && dc > cc - 1.2;
          const notch = r >= rows - 3 && dc <= 1.2;
          on = !topRound && !notch;
        } else if (kind === 'cross') {
          on = dr <= rows * 0.31 || dc <= cols * 0.31;
        } else if (kind === 'spire') {
          const halfW = (r / Math.max(1, rows - 2)) * (cols * 0.56);
          on = r === rows - 1 ? dc <= 2.2 : dc <= halfW + 1.1;
        } else if (kind === 'shield') {
          const botTaper =
            r > rows * 0.62
              ? dc <= cols * (0.5 - ((r - rows * 0.62) / (rows * 0.38)) * 0.36)
              : true;
          on = botTaper;
        } else if (kind === 'twin_towers') {
          const inLeft = c <= Math.floor(cols * 0.38);
          const inRight = c >= Math.ceil(cols * 0.62) - 1;
          const inBridge =
            Math.abs(r - Math.floor(rows * 0.3)) <= 1 ||
            Math.abs(r - Math.floor(rows * 0.7)) <= 1;
          on = inLeft || inRight || inBridge;
        } else if (kind === 'hourglass') {
          const normR = Math.abs(r - cr) / Math.max(1, cr);
          const maxHalfW = 1.6 + normR * (cols * 0.42);
          on = dc <= maxHalfW;
        } else if (kind === 'crown') {
          if (r < 2) {
            on = c % 2 === 0 || dc <= 1.2;
          } else {
            on = true;
          }
        } else if (kind === 'lattice') {
          const isCorner = dr >= cr - 1.2 && dc >= cc - 1.2;
          const isSideNotch =
            (Math.abs(r - Math.floor(rows * 0.33)) <= 0.6 && dc >= cc - 0.6) ||
            (Math.abs(r - Math.floor(rows * 0.66)) <= 0.6 && dc >= cc - 0.6);
          on = !isCorner && !isSideNotch;
        } else if (kind === 'island_map') {
          const nr = (r - cr) / Math.max(1, cr);
          const nc = (c - cc) / Math.max(1, cc);
          const wobble = 0.14 * Math.sin(r * 0.45 + 1.1) + 0.12 * Math.cos(c * 0.52 - 0.6);
          const diagTail =
            r > rows * 0.72 &&
            c > cols * 0.56 &&
            Math.abs(r - rows * 0.78 - (c - cols * 0.64) * 0.9) <= 2.2;
          on = nr * nr * 1.05 + nc * nc * 1.1 + wobble <= 0.96 || diagTail;
          if (r < rows * 0.16 && c < cols * 0.18) on = false;
        } else {
          on = rng() > 0.08;
        }

        rowStr += on ? '1' : '0';
      }
      mask.push(rowStr);
    }

    let count = 0;
    for (const r of mask) for (const ch of r) if (ch === '1') count++;
    if (count < 40) {
      return generateProceduralMask('rect', rows, cols, rng);
    }
    return mask;
  }

  function createBlueprintForLevel(levelId) {
    const id = getDifficultyRank(levelId);
    const hard = isHardLevel(id);
    const progress = (id - 1) / Math.max(1, TOTAL_LEVELS - 1);
    const seed = (id * 2654435761 + 0x9e3779b9) >>> 0;
    const rng = createRng(seed);

    if (!hard) {
      // Easy levels mixed smoothly across 1..10,000
      const theme = EASY_THEMES[(id * 7) % EASY_THEMES.length];
      let cols = 9 + Math.floor(progress * 5); // 9 -> 14
      let rows = 13 + Math.floor(progress * 6); // 13 -> 19
      if (id === 2) {
        cols = 9;
        rows = 13;
      } else if (id === 5) {
        cols = 10;
        rows = 14;
      } else if (id === 8) {
        cols = 10;
        rows = 15;
      }

      const mask = generateProceduralMask(theme.kind, rows, cols, rng);
      const actualCols = mask[0].length;
      const actualRows = mask.length;

      return {
        id,
        mode: 'unified',
        isHard: false,
        isBoss: false,
        difficultyLabel: 'Easy',
        shapeEmoji: theme.emoji,
        name: `${theme.name} #${id}`,
        shapeTag: `Easy · ${actualCols}×${actualRows}`,
        subtitle: `Level ${id.toLocaleString()} · Tap clear arrows to solve!`,
        coinReward: 35 + Math.min(65, Math.floor(id / 150) * 2),
        lives: 3,
        seed,
        mask,
      };
    }

    // Hard levels (75% of all 10,000 levels) with gradual complexity & shape scaling
    let cols = Math.min(28, 16 + Math.floor(Math.pow(progress, 0.72) * 12)); // 16 -> 28
    let rows = Math.min(38, 22 + Math.floor(Math.pow(progress, 0.72) * 16)); // 22 -> 38

    let theme;
    const isSkull = id === 6 || (id > 20 && id % 60 === 0);
    const isGuitar = id === 12 || (id > 20 && id % 60 === 30);
    const isBoss = isSkull || isGuitar || id % 25 === 0;

    if (isSkull) {
      theme = HARD_THEMES[9];
    } else if (isGuitar) {
      theme = HARD_THEMES[10];
    } else if (id === 1) {
      theme = HARD_THEMES[0];
    } else if (id === 3) {
      theme = HARD_THEMES[1];
    } else if (id === 4) {
      theme = HARD_THEMES[2];
    } else {
      // Pseudo-random varied shape for every Hard level
      const idx = Math.floor(rng() * 9);
      theme = HARD_THEMES[idx];
    }

    const mask = generateProceduralMask(theme.kind, rows, cols, rng);
    const actualCols = mask[0].length;
    const actualRows = mask.length;

    const coinReward = 70 + Math.min(180, Math.floor(id / 60) * 2) + (isBoss ? 50 : 0);

    return {
      id,
      mode: 'unified',
      isHard: true,
      isBoss,
      difficultyLabel: 'Hard',
      shapeEmoji: theme.emoji,
      name: isBoss ? `Boss Maze #${id}` : `${theme.name} #${id}`,
      shapeTag: `Hard · ${actualCols}×${actualRows}`,
      subtitle: isBoss
        ? `Boss Level ${id.toLocaleString()} · Untangle the dense labyrinth!`
        : `Level ${id.toLocaleString()} · Unwind blocked zigzag locks!`,
      coinReward,
      lives: 3,
      seed,
      mask,
    };
  }

  function countTurns(cells) {
    let turns = 0;
    for (let i = 2; i < cells.length; i++) {
      const dr1 = cells[i - 1].r - cells[i - 2].r;
      const dc1 = cells[i - 1].c - cells[i - 2].c;
      const dr2 = cells[i].r - cells[i - 1].r;
      const dc2 = cells[i].c - cells[i - 1].c;
      if (dr1 !== dr2 || dc1 !== dc2) turns++;
    }
    return turns;
  }

  function measureDifficultyMetricsFast(arrows, rows, cols) {
    const grid = new Int32Array(rows * cols);
    for (let i = 0; i < arrows.length; i++) {
      const cells = arrows[i].cells;
      for (let j = 0; j < cells.length; j++) {
        grid[cells[j].r * cols + cells[j].c] = i + 1;
      }
    }
    const alive = new Uint8Array(arrows.length);
    alive.fill(1);
    let remaining = arrows.length;
    let waves = 0;
    let initialFree = 0;

    while (remaining > 0) {
      const clearIdx = [];
      for (let i = 0; i < arrows.length; i++) {
        if (!alive[i]) continue;
        const a = arrows[i];
        let r = a.head.r + a.dr;
        let c = a.head.c + a.dc;
        let blocked = false;
        while (r >= 0 && r < rows && c >= 0 && c < cols) {
          if (grid[r * cols + c] !== 0) {
            blocked = true;
            break;
          }
          r += a.dr;
          c += a.dc;
        }
        if (!blocked) clearIdx.push(i);
      }
      if (clearIdx.length === 0) break;
      if (waves === 0) initialFree = clearIdx.length;
      waves++;
      for (let k = 0; k < clearIdx.length; k++) {
        const idx = clearIdx[k];
        alive[idx] = 0;
        remaining--;
        const cells = arrows[idx].cells;
        for (let j = 0; j < cells.length; j++) {
          grid[cells[j].r * cols + cells[j].c] = 0;
        }
      }
    }

    return { waves, initialFree };
  }

  function isArrowClear(arrow, remainingArrows, rows, cols) {
    const grid = new Uint8Array(rows * cols);
    for (let i = 0; i < remainingArrows.length; i++) {
      const other = remainingArrows[i];
      if (other.id === arrow.id) continue;
      for (let j = 0; j < other.cells.length; j++) {
        const c = other.cells[j];
        grid[c.r * cols + c.c] = 1;
      }
    }
    let r = arrow.head.r + arrow.dr;
    let c = arrow.head.c + arrow.dc;
    while (r >= 0 && r < rows && c >= 0 && c < cols) {
      if (grid[r * cols + c]) return false;
      r += arrow.dr;
      c += arrow.dc;
    }
    return true;
  }

  function verifySolvable(arrows, rows, cols) {
    if (!Array.isArray(arrows) || arrows.length === 0) {
      return { solvable: false, order: [], overlap: false };
    }
    const grid = new Int32Array(rows * cols);
    for (let i = 0; i < arrows.length; i++) {
      const cells = arrows[i].cells;
      if (!cells || cells.length < 2) {
        return { solvable: false, order: [], overlap: false };
      }
      for (let j = 0; j < cells.length; j++) {
        const pos = cells[j].r * cols + cells[j].c;
        if (grid[pos] !== 0) {
          return { solvable: false, order: [], overlap: true };
        }
        grid[pos] = i + 1;
      }
    }
    const alive = new Uint8Array(arrows.length);
    alive.fill(1);
    let remaining = arrows.length;
    const order = [];
    let progress = true;

    while (remaining > 0 && progress) {
      progress = false;
      for (let i = 0; i < arrows.length; i++) {
        if (!alive[i]) continue;
        const a = arrows[i];
        let r = a.head.r + a.dr;
        let c = a.head.c + a.dc;
        let blocked = false;
        while (r >= 0 && r < rows && c >= 0 && c < cols) {
          if (grid[r * cols + c] !== 0) {
            blocked = true;
            break;
          }
          r += a.dr;
          c += a.dc;
        }
        if (!blocked) {
          alive[i] = 0;
          remaining--;
          order.push(a.id);
          const cells = a.cells;
          for (let j = 0; j < cells.length; j++) {
            grid[cells[j].r * cols + cells[j].c] = 0;
          }
          progress = true;
        }
      }
    }
    return { solvable: remaining === 0, order, overlap: false };
  }

  function buildEasyPuzzle(blueprint) {
    const rows = blueprint.mask.length;
    const cols = blueprint.mask[0].length;
    const totalCells = rows * cols;
    const activeGrid = new Uint8Array(totalCells);
    const activeCells = [];

    for (let r = 0; r < rows; r++) {
      const rowStr = blueprint.mask[r];
      for (let c = 0; c < cols; c++) {
        if (rowStr[c] === '1') {
          activeGrid[r * cols + c] = 1;
          activeCells.push({ r, c });
        }
      }
    }

    const centerR = (rows - 1) / 2;
    const centerC = (cols - 1) / 2;
    const rng = createRng(blueprint.seed >>> 0);
    const occupied = new Uint8Array(totalCells);
    const selfStamp = new Int32Array(totalCells);
    const rayStamp = new Int32Array(totalCells);
    let stampId = 1;
    let occupiedCount = 0;
    const arrows = [];
    let idCounter = 1;

    const isRayClear = (hr, hc, dir) => {
      let r = hr + dir.dr;
      let c = hc + dir.dc;
      while (r >= 0 && r < rows && c >= 0 && c < cols) {
        if (occupied[r * cols + c]) return false;
        r += dir.dr;
        c += dir.dc;
      }
      return true;
    };

    const growEasyArrow = (head, dir, minLen, maxLen) => {
      const nr0 = head.r - dir.dr;
      const nc0 = head.c - dir.dc;
      if (nr0 < 0 || nr0 >= rows || nc0 < 0 || nc0 >= cols) return null;
      const neckIdx = nr0 * cols + nc0;
      if (!activeGrid[neckIdx] || occupied[neckIdx]) return null;

      const curStamp = stampId++;
      let r = head.r + dir.dr;
      let c = head.c + dir.dc;
      while (r >= 0 && r < rows && c >= 0 && c < cols) {
        rayStamp[r * cols + c] = curStamp;
        r += dir.dr;
        c += dir.dc;
      }

      selfStamp[head.r * cols + head.c] = curStamp;
      selfStamp[neckIdx] = curStamp;
      const reverseWalk = [head, { r: nr0, c: nc0 }];
      let prevStep = { dr: -dir.dr, dc: -dir.dc };
      const desiredLen = minLen + Math.floor(rng() * (maxLen - minLen + 1));

      while (reverseWalk.length < desiredLen) {
        const curr = reverseWalk[reverseWalk.length - 1];
        let bestOpt = null;
        for (let di = 0; di < 4; di++) {
          const d = DIRS[di];
          const nr = curr.r + d.dr;
          const nc = curr.c + d.dc;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
          const idx = nr * cols + nc;
          if (
            !activeGrid[idx] ||
            occupied[idx] ||
            selfStamp[idx] === curStamp ||
            rayStamp[idx] === curStamp
          ) {
            continue;
          }
          const isTurn = d.dr !== prevStep.dr || d.dc !== prevStep.dc;
          const score = (isTurn ? 2.8 : 1.3) + rng() * 1.4;
          if (!bestOpt || score > bestOpt.score) {
            bestOpt = { cell: { r: nr, c: nc }, idx, step: d, score };
          }
        }
        if (!bestOpt) break;
        selfStamp[bestOpt.idx] = curStamp;
        reverseWalk.push(bestOpt.cell);
        prevStep = bestOpt.step;
      }

      const cells = reverseWalk.reverse();
      return { cells, head, dir };
    };

    let progress = true;
    while (progress && occupiedCount < activeCells.length) {
      progress = false;
      const candidates = [];
      for (let ci = 0; ci < activeCells.length; ci++) {
        const cell = activeCells[ci];
        const cIdx = cell.r * cols + cell.c;
        if (occupied[cIdx]) continue;

        for (let di = 0; di < 4; di++) {
          const dir = DIRS[di];
          const nr = cell.r - dir.dr;
          const nc = cell.c - dir.dc;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
          const nIdx = nr * cols + nc;
          if (!activeGrid[nIdx] || occupied[nIdx]) continue;
          if (!isRayClear(cell.r, cell.c, dir)) continue;

          const distCenter = Math.hypot(cell.r - centerR, cell.c - centerC);
          const score = -distCenter * 0.65 + rng() * 1.8;
          candidates.push({ head: cell, dir, score });
        }
      }

      if (candidates.length === 0) break;
      candidates.sort((a, b) => b.score - a.score);

      let chosen = null;
      const tryCount = Math.min(candidates.length, 3);
      for (let i = 0; i < tryCount; i++) {
        const built = growEasyArrow(candidates[i].head, candidates[i].dir, 2, 5);
        if (built) {
          chosen = built;
          break;
        }
      }
      if (!chosen) break;

      for (let pi = 0; pi < chosen.cells.length; pi++) {
        const p = chosen.cells[pi];
        occupied[p.r * cols + p.c] = 1;
        occupiedCount++;
      }

      const useCrimson = rng() < 0.14;
      arrows.push({
        id: `e_${blueprint.id}_${idCounter++}`,
        cells: chosen.cells,
        head: chosen.head,
        dir: chosen.dir.name,
        dr: chosen.dir.dr,
        dc: chosen.dir.dc,
        color: useCrimson ? 'crimson' : 'ink',
      });
      progress = true;
    }

    return arrows;
  }

  function buildHardPuzzle(blueprint) {
    const rows = blueprint.mask.length;
    const cols = blueprint.mask[0].length;
    const totalCells = rows * cols;
    const activeGrid = new Uint8Array(totalCells);
    const activeCells = [];

    for (let r = 0; r < rows; r++) {
      const rowStr = blueprint.mask[r];
      for (let c = 0; c < cols; c++) {
        if (rowStr[c] === '1') {
          activeGrid[r * cols + c] = 1;
          activeCells.push({ r, c });
        }
      }
    }

    const levelProgress = (blueprint.id - 1) / Math.max(1, TOTAL_LEVELS - 1);
    const centerR = (rows - 1) / 2;
    const centerC = (cols - 1) / 2;
    const longMinLen = 5;
    const longMaxLen = Math.min(24, 11 + Math.floor(levelProgress * 13));

    const rng = createRng(blueprint.seed >>> 0);
    const occupied = new Uint8Array(totalCells);
    const selfStamp = new Int32Array(totalCells);
    const rayStamp = new Int32Array(totalCells);
    const rayCounts = new Int16Array(totalCells);
    let stampId = 1;
    let occupiedCount = 0;
    const arrows = [];
    let idCounter = 1;

    const isRayClear = (hr, hc, dir) => {
      let r = hr + dir.dr;
      let c = hc + dir.dc;
      while (r >= 0 && r < rows && c >= 0 && c < cols) {
        if (occupied[r * cols + c]) return false;
        r += dir.dr;
        c += dir.dc;
      }
      return true;
    };

    const growCoiledArrow = (head, dir, minLen, maxLen) => {
      const nr0 = head.r - dir.dr;
      const nc0 = head.c - dir.dc;
      if (nr0 < 0 || nr0 >= rows || nc0 < 0 || nc0 >= cols) return null;
      const neckIdx = nr0 * cols + nc0;
      if (!activeGrid[neckIdx] || occupied[neckIdx]) return null;

      const curStamp = stampId++;
      let r = head.r + dir.dr;
      let c = head.c + dir.dc;
      while (r >= 0 && r < rows && c >= 0 && c < cols) {
        rayStamp[r * cols + c] = curStamp;
        r += dir.dr;
        c += dir.dc;
      }

      selfStamp[head.r * cols + head.c] = curStamp;
      selfStamp[neckIdx] = curStamp;
      const reverseWalk = [head, { r: nr0, c: nc0 }];
      let prevStep = { dr: -dir.dr, dc: -dir.dc };
      const desiredLen = minLen + Math.floor(rng() * (maxLen - minLen + 1));

      while (reverseWalk.length < desiredLen) {
        const curr = reverseWalk[reverseWalk.length - 1];
        let bestOpt = null;

        for (let di = 0; di < 4; di++) {
          const d = DIRS[di];
          const nr = curr.r + d.dr;
          const nc = curr.c + d.dc;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
          const idx = nr * cols + nc;
          if (
            !activeGrid[idx] ||
            occupied[idx] ||
            selfStamp[idx] === curStamp ||
            rayStamp[idx] === curStamp
          ) {
            continue;
          }

          let wallTouch = 0;
          let selfTouch = 0;
          for (let ni = 0; ni < 4; ni++) {
            const nd = DIRS[ni];
            const ar = nr + nd.dr;
            const ac = nc + nd.dc;
            if (ar < 0 || ar >= rows || ac < 0 || ac >= cols) {
              wallTouch++;
              continue;
            }
            const aIdx = ar * cols + ac;
            if (!activeGrid[aIdx] || occupied[aIdx]) {
              wallTouch++;
            } else if (selfStamp[aIdx] === curStamp && !(ar === curr.r && ac === curr.c)) {
              selfTouch++;
            }
          }

          const isTurn = d.dr !== prevStep.dr || d.dc !== prevStep.dc;
          const turnWeight = isTurn ? 4.4 : 0.9;
          const hugWeight = wallTouch * 2.3 + selfTouch * 1.95;
          const lockCrossBonus = Math.min(8, rayCounts[idx]) * 3.4;
          const score = turnWeight + hugWeight + lockCrossBonus + rng() * 1.3;

          if (!bestOpt || score > bestOpt.score) {
            bestOpt = { cell: { r: nr, c: nc }, idx, step: d, score };
          }
        }

        if (!bestOpt) break;
        selfStamp[bestOpt.idx] = curStamp;
        reverseWalk.push(bestOpt.cell);
        prevStep = bestOpt.step;
      }

      if (reverseWalk.length < minLen) return null;
      const cells = reverseWalk.reverse();
      return { cells, head, dir };
    };

    const placePhase = (minLen, maxLen, fillLimitRatio) => {
      const limit = Math.floor(activeCells.length * fillLimitRatio);
      while (occupiedCount < limit) {
        const candidates = [];
        for (let ci = 0; ci < activeCells.length; ci++) {
          const cell = activeCells[ci];
          const cIdx = cell.r * cols + cell.c;
          if (occupied[cIdx]) continue;

          for (let di = 0; di < 4; di++) {
            const dir = DIRS[di];
            const nr = cell.r - dir.dr;
            const nc = cell.c - dir.dc;
            if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
            const nIdx = nr * cols + nc;
            if (!activeGrid[nIdx] || occupied[nIdx]) continue;
            if (!isRayClear(cell.r, cell.c, dir)) continue;

            const distCenter = Math.hypot(cell.r - centerR, cell.c - centerC);
            const lockOnHead = Math.min(6, rayCounts[cIdx]) * 1.8;
            const centerBias = minLen >= 5 ? 1.15 : 0.55;
            const score = lockOnHead - distCenter * centerBias + rng() * 1.8;
            candidates.push({ head: cell, dir, score });
          }
        }

        if (candidates.length === 0) break;
        candidates.sort((a, b) => b.score - a.score);

        let chosen = null;
        const tryCount = Math.min(candidates.length, 3);
        for (let i = 0; i < tryCount; i++) {
          const cand = candidates[i];
          const built = growCoiledArrow(cand.head, cand.dir, minLen, maxLen);
          if (!built) continue;
          if (
            !chosen ||
            countTurns(built.cells) * 2 + built.cells.length >
              countTurns(chosen.cells) * 2 + chosen.cells.length
          ) {
            chosen = built;
            if (built.cells.length >= maxLen - 2 && countTurns(built.cells) >= 3) break;
          }
        }

        if (!chosen) break;

        for (let pi = 0; pi < chosen.cells.length; pi++) {
          const p = chosen.cells[pi];
          occupied[p.r * cols + p.c] = 1;
          occupiedCount++;
        }
        let rr = chosen.head.r + chosen.dir.dr;
        let rc = chosen.head.c + chosen.dir.dc;
        while (rr >= 0 && rr < rows && rc >= 0 && rc < cols) {
          rayCounts[rr * cols + rc] += 1;
          rr += chosen.dir.dr;
          rc += chosen.dir.dc;
        }

        const useCrimson = rng() < 0.18;
        arrows.push({
          id: `h_${blueprint.id}_${idCounter++}`,
          cells: chosen.cells,
          head: chosen.head,
          dir: chosen.dir.name,
          dr: chosen.dir.dr,
          dc: chosen.dir.dc,
          color: useCrimson ? 'crimson' : 'ink',
        });
      }
    };

    placePhase(longMinLen, longMaxLen, 0.52);
    placePhase(3, 6, 0.80);
    placePhase(2, 4, 0.99);

    return arrows;
  }

  function buildValidatedLevel(blueprint) {
    let bp = blueprint;
    let rows = bp.mask.length;
    let cols = bp.mask[0].length;
    let arrows = bp.isHard ? buildHardPuzzle(bp) : buildEasyPuzzle(bp);
    let check = verifySolvable(arrows, rows, cols);

    // Deterministic safety fallback if any rare mask shape produces too few arrows or fails validation
    if (!check.solvable || arrows.length < 8) {
      const fallbackMask = generateProceduralMask('rect', rows, cols, createRng(bp.seed ^ 0x55aa55aa));
      bp = { ...bp, mask: fallbackMask };
      arrows = bp.isHard ? buildHardPuzzle(bp) : buildEasyPuzzle(bp);
      check = verifySolvable(arrows, rows, cols);
    }

    const metrics = measureDifficultyMetricsFast(arrows, rows, cols);
    const targetScore = bp.isHard
      ? arrows.length * 130 + Math.min(5000, bp.id * 2) + (bp.isBoss ? 300 : 0)
      : arrows.length * 100 + Math.min(2000, bp.id * 2);

    return {
      ...bp,
      rows,
      cols,
      waves: metrics.waves,
      targetScore,
      activeMask: bp.mask.map((row) => row.split('').map((ch) => ch === '1')),
      arrows,
    };
  }

  const levelCache = new Map();

  function getLevel(levelId) {
    const id = getDifficultyRank(levelId);
    if (levelCache.has(id)) {
      return levelCache.get(id);
    }
    const built = buildValidatedLevel(createBlueprintForLevel(id));
    if (levelCache.size > 50) {
      const oldestKey = levelCache.keys().next().value;
      levelCache.delete(oldestKey);
    }
    levelCache.set(id, built);
    return built;
  }

  function getLevelSummary(levelId) {
    const id = getDifficultyRank(levelId);
    const bp = createBlueprintForLevel(id);
    return {
      id: bp.id,
      name: bp.name,
      isHard: bp.isHard,
      isBoss: bp.isBoss,
      difficultyLabel: bp.difficultyLabel,
      shapeEmoji: bp.shapeEmoji,
      shapeTag: bp.shapeTag,
      coinReward: bp.coinReward,
      activeMask: bp.mask.map((row) => row.split('').map((ch) => ch === '1')),
    };
  }

  function getDailyChallengeLevel(dateKey) {
    let hash = 2166136261;
    const str = String(dateKey || '2026-12-11');
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const seed = hash >>> 0;
    const rng = createRng(seed);
    const mask = generateProceduralMask('island_map', 26, 20, rng);
    return buildValidatedLevel({
      id: 0,
      isDailyChallenge: true,
      mode: 'daily',
      isHard: true,
      isBoss: true,
      difficultyLabel: 'Daily Challenge',
      shapeEmoji: '🌟',
      name: 'Daily Arrow Challenge',
      shapeTag: 'Daily · 20×26',
      subtitle: 'Solve today’s Daily Challenge for +150 Bonus Coins!',
      coinReward: 150,
      lives: 3,
      seed,
      mask,
    });
  }

  global.TOTAL_LEVELS = TOTAL_LEVELS;
  global.isEasyLevel = isEasyLevel;
  global.isHardLevel = isHardLevel;
  global.isUnifiedHardLevel = isHardLevel;
  global.getLevel = getLevel;
  global.getLevelSummary = getLevelSummary;
  global.getDailyChallengeLevel = getDailyChallengeLevel;
  global.isArrowClear = isArrowClear;
  global.verifySolvable = verifySolvable;
})(window);
