(function (global) {
  'use strict';

  const STORAGE_KEY = 'frosty_arrows_save_v1';
  const LEVELS_PER_PAGE = 20;

  const COLOR_STYLES = {
    snow: { stroke: '#0F172A' },
    frost: { stroke: '#0369A1' },
    gold: { stroke: '#1E293B' },
    mint: { stroke: '#0F766E' },
  };

  function pineTreeSvg(color, litClass = '') {
    return `
      <svg viewBox="0 0 32 32" class="pine-star ${litClass}" aria-hidden="true">
        <polygon points="16,2 25,13 20,13 27,22 5,22 12,13 7,13" fill="${color}" stroke="#ffffff" stroke-width="1.3" stroke-linejoin="round"/>
        <rect x="13.5" y="22" width="5" height="6" rx="1.2" fill="#92400E"/>
        <circle cx="16" cy="4" r="1.8" fill="#FEF08A"/>
      </svg>
    `;
  }

  class FrostyGame {
    constructor() {
      this.state = this.loadState();
      this.totalLevels = global.TOTAL_LEVELS || 10000;
      this.totalPages = Math.ceil(this.totalLevels / LEVELS_PER_PAGE);
      this.currentPage = Math.max(
        1,
        Math.min(this.totalPages, Math.ceil((this.state.unlockedLevelId || 1) / LEVELS_PER_PAGE))
      );
      this.currentView = 'menu'; // 'menu' | 'play'
      this.activeLevel = null;
      this.remainingArrows = [];
      this.history = [];
      this.lives = 5;
      this.mistakes = 0;
      this.combo = 0;
      this.score = 0;
      this.completingLevel = false;
      this.activeSlideCount = 0;
      this._levelRunToken = 0;
      this.hintArrowId = null;
      this.animatingIds = new Set();

      this.els = {
        menuScreen: document.getElementById('menu-screen'),
        playScreen: document.getElementById('play-screen'),
        levelsGrid: document.getElementById('levels-grid'),
        menuCoins: document.getElementById('menu-coins'),
        menuCompletedCount: document.getElementById('menu-completed-count'),
        menuTotalScore: document.getElementById('menu-total-score'),
        menuCurrentLvl: document.getElementById('menu-current-lvl'),
        levelsPageLabel: document.getElementById('levels-page-label'),
        levelsPrevBtn: document.getElementById('levels-prev-btn'),
        levelsNextBtn: document.getElementById('levels-next-btn'),
        levelJumpInput: document.getElementById('level-jump-input'),
        hudCoins: document.getElementById('hud-coins'),
        hudLevelBadge: document.getElementById('hud-level-badge'),
        hudLives: document.getElementById('hud-lives'),
        hudScore: document.getElementById('hud-score'),
        hudTarget: document.getElementById('hud-target'),
        hudComboBadge: document.getElementById('hud-combo-badge'),
        hudProgressPct: document.getElementById('hud-progress-pct'),
        hudProgressFill: document.getElementById('hud-progress-fill'),
        hudStars: document.getElementById('hud-stars'),
        boardStage: document.querySelector('.board-stage'),
        boardSubtitle: document.getElementById('board-subtitle'),
        boardFrame: document.querySelector('.board-frame'),
        mazeSvg: document.getElementById('maze-svg'),
        soundBtn: document.getElementById('sound-toggle-btn'),
        modalRoot: document.getElementById('modal-root'),
        bannerSlot: document.getElementById('banner-ad-slot'),
        toastContainer: document.getElementById('toast-container'),
      };
    }

    loadState() {
      const defaults = {
        coins: 120,
        freeSpinsRemaining: 1,
        unlockedLevelId: 1,
        totalScore: 0,
        unlockedBonusIds: [],
        completed: {}, // { [levelId]: { stars: 3, bestPct: 100, bestScore: 0 } }
      };
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return defaults;
        const parsed = JSON.parse(raw);
        return {
          ...defaults,
          ...parsed,
          unlockedLevelId: Math.max(1, Math.min(global.TOTAL_LEVELS || 10000, Number(parsed.unlockedLevelId) || 1)),
          totalScore: Number(parsed.totalScore) || 0,
          completed: parsed.completed && typeof parsed.completed === 'object' ? parsed.completed : {},
        };
      } catch (_) {
        return defaults;
      }
    }

    saveState() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      } catch (_) {}
    }

    async init() {
      this.spawnSnowflakes();
      this.bindEvents();
      global.AdManager.registerUI({
        onToast: (msg) => this.showToast(msg),
        overlayRoot: this.els.modalRoot,
        bannerRoot: this.els.bannerSlot,
      });

      this.syncSoundIcon();
      this.renderMenu();
      global.AdManager.mountBanner(true);
      global.AdManager.setNativeAdMenuVisible(true);
      this._syncBoosterAvailability(global.AdManager.getRewardedState());
      global.AdManager.subscribeRewardedState((st) => this._syncBoosterAvailability(st));

      // Show App Open Ad once on initial launch with cooldown protection
      await global.AdManager.showAppOpenIfEligible();
    }

    _syncBoosterAvailability(adState) {
      const boosters = [
        document.getElementById('booster-hint-btn'),
        document.getElementById('booster-undo-btn'),
        document.getElementById('booster-blast-btn'),
      ];
      const disabled = !adState.ready || adState.inFlight;
      boosters.forEach((btn) => {
        if (!btn) return;
        btn.disabled = disabled;
        btn.style.opacity = disabled ? '0.62' : '1';
        const pill = btn.querySelector('.booster-ad-pill');
        if (pill) {
          pill.textContent = adState.inFlight ? '...' : adState.ready ? 'AD' : adState.loading ? 'LOAD' : 'RETRY';
        }
      });
    }

    spawnSnowflakes() {
      const layer = document.getElementById('snow-layer');
      if (!layer) return;
      for (let i = 0; i < 24; i++) {
        const flake = document.createElement('div');
        flake.className = 'snowflake';
        const size = 3 + (i % 5) * 1.4;
        flake.style.width = `${size}px`;
        flake.style.height = `${size}px`;
        flake.style.left = `${(i * 4.3) % 100}%`;
        flake.style.animationDuration = `${7 + (i % 6) * 2.1}s`;
        flake.style.animationDelay = `${-(i % 7) * 1.3}s`;
        layer.appendChild(flake);
      }
    }

    bindEvents() {
      document.getElementById('menu-coins-btn').addEventListener('click', () => this.openCoinModal());
      document.getElementById('hud-coins-btn').addEventListener('click', () => this.openCoinModal());
      document.getElementById('menu-spin-btn').addEventListener('click', () => this.openSpinModal());
      document.getElementById('ad-inspector-btn').addEventListener('click', () => this.openAdInspector());
      document.getElementById('menu-play-current-btn').addEventListener('click', () => {
        this.startLevel(this.state.unlockedLevelId || 1);
      });

      this.els.levelsPrevBtn.addEventListener('click', () => {
        if (this.currentPage > 1) {
          this.currentPage -= 1;
          this.renderMenu();
        }
      });
      this.els.levelsNextBtn.addEventListener('click', () => {
        if (this.currentPage < this.totalPages) {
          this.currentPage += 1;
          this.renderMenu();
        }
      });

      const handleJump = () => {
        const raw = Number(this.els.levelJumpInput.value);
        if (!Number.isFinite(raw) || raw < 1 || raw > this.totalLevels) {
          this.showToast(`Enter a level between 1 and ${this.totalLevels.toLocaleString()}`);
          return;
        }
        const targetId = Math.floor(raw);
        this.currentPage = Math.ceil(targetId / LEVELS_PER_PAGE);
        this.renderMenu();
        if (targetId <= this.state.unlockedLevelId) {
          this.startLevel(targetId);
        } else {
          this.showToast(`Showing Level ${targetId}. Complete Level ${targetId - 1} to unlock!`);
        }
      };
      document.getElementById('level-jump-btn').addEventListener('click', handleJump);
      this.els.levelJumpInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleJump();
      });

      this.els.soundBtn.addEventListener('click', () => {
        global.SoundFX.setEnabled(!global.SoundFX.enabled);
        this.syncSoundIcon();
      });

      document.getElementById('hud-back-btn').addEventListener('click', () => this.goToMenu());
      document.getElementById('hud-restart-btn').addEventListener('click', () => {
        if (this.activeLevel) this.startLevel(this.activeLevel.id);
      });

      document.getElementById('booster-hint-btn').addEventListener('click', () => this.useHintBooster());
      document.getElementById('booster-undo-btn').addEventListener('click', () => this.useUndoBooster());
      document.getElementById('booster-blast-btn').addEventListener('click', () => this.useBlastBooster());

      window.addEventListener('resize', () => this.fitBoardFrame());
      if (typeof ResizeObserver === 'function' && this.els.boardStage) {
        this._boardResizeObserver = new ResizeObserver(() => this.fitBoardFrame());
        this._boardResizeObserver.observe(this.els.boardStage);
      }

      // Android hardware/gesture Back handler hook
      global.handleAndroidBack = () => {
        if (this.els.modalRoot.children.length > 0) {
          this.els.modalRoot.innerHTML = '';
          return true;
        }
        if (this.currentView === 'play') {
          this.goToMenu();
          return true;
        }
        return false;
      };
    }

    fitBoardFrame() {
      const stage = this.els.boardStage;
      const frame = this.els.boardFrame;
      if (!stage || !frame || this.currentView !== 'play') return;
      if (stage.clientWidth <= 0 || stage.clientHeight <= 0) return;
      const availW = Math.max(80, stage.clientWidth - 4);
      const availH = Math.max(80, stage.clientHeight - 8);
      const side = Math.floor(Math.min(availW, availH, 420));
      frame.style.width = `${side}px`;
      frame.style.height = `${side}px`;
    }

    syncSoundIcon() {
      this.els.soundBtn.textContent = global.SoundFX.enabled ? '🔊' : '🔇';
    }

    showToast(message) {
      const el = document.createElement('div');
      el.className = 'toast-msg';
      el.textContent = message;
      this.els.toastContainer.appendChild(el);
      setTimeout(() => {
        el.remove();
      }, 2600);
    }

    updateCoinDisplays() {
      this.els.menuCoins.textContent = this.state.coins;
      this.els.hudCoins.textContent = this.state.coins;
    }

    goToMenu() {
      this._levelRunToken += 1;
      this.activeSlideCount = 0;
      this.completingLevel = false;
      this.currentView = 'menu';
      this.els.playScreen.classList.add('hidden');
      this.els.menuScreen.classList.remove('hidden');
      this.renderMenu();
      global.AdManager.mountBanner(true);
      global.AdManager.setNativeAdMenuVisible(true);
    }

    renderMenu() {
      this.updateCoinDisplays();
      const completedCount = Object.keys(this.state.completed).length;
      if (this.els.menuCompletedCount) {
        this.els.menuCompletedCount.textContent = completedCount.toLocaleString();
      }
      if (this.els.menuTotalScore) {
        this.els.menuTotalScore.textContent = (this.state.totalScore || 0).toLocaleString();
      }
      if (this.els.menuCurrentLvl) {
        this.els.menuCurrentLvl.textContent = this.state.unlockedLevelId.toLocaleString();
      }

      const startId = (this.currentPage - 1) * LEVELS_PER_PAGE + 1;
      const endId = Math.min(this.totalLevels, startId + LEVELS_PER_PAGE - 1);
      this.els.levelsPageLabel.textContent = `Page ${this.currentPage} / ${this.totalPages} (${startId}–${endId})`;
      this.els.levelsPrevBtn.disabled = this.currentPage <= 1;
      this.els.levelsNextBtn.disabled = this.currentPage >= this.totalPages;

      this.els.levelsGrid.innerHTML = '';

      for (let id = startId; id <= endId; id++) {
        const lvl = global.getLevelSummary(id);
        const isUnlocked = lvl.id <= this.state.unlockedLevelId;
        const isCurrent = lvl.id === this.state.unlockedLevelId;
        const record = this.state.completed[lvl.id];
        const starsCount = record ? record.stars : 0;

        const card = document.createElement('button');
        card.type = 'button';
        card.className = `level-card ${!isUnlocked ? 'locked' : ''} ${isCurrent ? 'current-card' : ''} ${lvl.isBoss ? 'boss-card' : ''}`;
        card.innerHTML = `
          <div class="level-card-top">
            <span class="level-tag ${lvl.isBoss ? 'bonus' : ''}">
              ${lvl.isBoss ? `BOSS ${lvl.id}` : `LVL ${lvl.id}`}
            </span>
            <span class="level-meta">${isUnlocked ? `+${lvl.coinReward} 🪙` : '🔒'}</span>
          </div>
          <div class="level-preview-wrap">
            <div>
              <div class="level-name">${lvl.name}</div>
              <div class="level-meta">${lvl.shapeTag}</div>
            </div>
            ${this.renderMiniMaskSvg(lvl.activeMask)}
          </div>
          <div class="level-stars-row">
            ${pineTreeSvg('#EF4444', starsCount >= 1 ? 'lit' : '')}
            ${pineTreeSvg('#FBBF24', starsCount >= 2 ? 'lit' : '')}
            ${pineTreeSvg('#38BDF8', starsCount >= 3 ? 'lit' : '')}
          </div>
        `;

        card.addEventListener('click', () => {
          if (isUnlocked) {
            this.startLevel(lvl.id);
          } else {
            this.showToast(`Complete Level ${lvl.id - 1} to unlock!`);
          }
        });

        this.els.levelsGrid.appendChild(card);
      }
    }

    renderMiniMaskSvg(mask) {
      const rows = mask.length;
      const cols = mask[0].length;
      const cell = 4;
      const w = cols * cell;
      const h = rows * cell;
      let rects = '';
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (mask[r][c]) {
            rects += `<rect x="${c * cell}" y="${r * cell}" width="${cell - 0.6}" height="${cell - 0.6}" rx="0.8" fill="#7DD3FC" opacity="0.85"/>`;
          }
        }
      }
      return `<svg class="level-mini-svg" viewBox="0 0 ${w} ${h}" aria-hidden="true">${rects}</svg>`;
    }

    startLevel(levelId) {
      const blueprint = global.getLevel(levelId);
      this._levelRunToken += 1;
      this.activeSlideCount = 0;
      this.activeLevel = blueprint;
      this.remainingArrows = blueprint.arrows.map((a) => ({
        ...a,
        cells: a.cells.map((c) => ({ ...c })),
        head: { ...a.head },
      }));
      this.history = [];
      this.lives = blueprint.lives;
      this.mistakes = 0;
      this.combo = 0;
      this.score = 0;
      this.completingLevel = false;
      this.hintArrowId = null;
      this.animatingIds.clear();

      this.currentView = 'play';
      this.els.menuScreen.classList.add('hidden');
      this.els.playScreen.classList.remove('hidden');

      this.els.hudLevelBadge.textContent = `LVL ${blueprint.id.toLocaleString()} · ${blueprint.name}`;
      this.els.boardSubtitle.textContent = blueprint.subtitle;
      this.updateCoinDisplays();
      this.updateHudStats();
      this.fitBoardFrame();
      requestAnimationFrame(() => this.fitBoardFrame());
      this.renderBoard();
      global.AdManager.setNativeAdMenuVisible(false);
      global.AdManager.mountBanner(true);
    }

    getCompletionPct() {
      if (!this.activeLevel || this.activeLevel.arrows.length === 0) return 100;
      const total = this.activeLevel.arrows.length;
      const cleared = total - this.remainingArrows.length;
      return Math.round((cleared / total) * 100);
    }

    updateHudStats() {
      this.els.hudLives.textContent = `♥ ${this.lives}`;
      if (this.els.hudScore) {
        this.els.hudScore.textContent = this.score.toLocaleString();
      }
      if (this.els.hudTarget && this.activeLevel) {
        this.els.hudTarget.textContent = (this.activeLevel.targetScore || 500).toLocaleString();
      }
      if (this.els.hudComboBadge) {
        this.els.hudComboBadge.textContent = `Combo ×${this.combo}`;
      }

      const pct = this.getCompletionPct();
      this.els.hudProgressPct.textContent = `${pct}%`;
      this.els.hudProgressFill.style.width = `${pct}%`;

      const star1 = pct >= 35;
      const star2 = pct >= 70;
      const star3 = pct >= 100;

      this.els.hudStars.innerHTML = `
        ${pineTreeSvg('#EF4444', star1 ? 'lit' : '')}
        ${pineTreeSvg('#FBBF24', star2 ? 'lit' : '')}
        ${pineTreeSvg('#38BDF8', star3 ? 'lit' : '')}
      `;
    }

    renderBoard() {
      const lvl = this.activeLevel;
      const svg = this.els.mazeSvg;
      const pad = 22;
      const cellSize = 48;
      const gridW = lvl.cols * cellSize;
      const gridH = lvl.rows * cellSize;
      svg.setAttribute('viewBox', `0 0 ${gridW + pad * 2} ${gridH + pad * 2}`);
      svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

      let html = '';

      // Subtle anchor dots for crisp winding arrows on a single clean white board
      for (let r = 0; r < lvl.rows; r++) {
        for (let c = 0; c < lvl.cols; c++) {
          if (!lvl.activeMask[r][c]) continue;
          const cx = pad + c * cellSize + cellSize / 2;
          const cy = pad + r * cellSize + cellSize / 2;
          html += `<circle cx="${cx}" cy="${cy}" r="1.8" fill="rgba(148,163,184,0.32)"/>`;
        }
      }

      // Winding continuous arrows
      for (const arrow of this.remainingArrows) {
        const style = COLOR_STYLES[arrow.color] || COLOR_STYLES.snow;
        const isHint = this.hintArrowId === arrow.id;
        html += this.buildArrowSvg(arrow, style, pad, cellSize, isHint);
      }

      svg.innerHTML = html;

      svg.querySelectorAll('[data-arrow-id]').forEach((el) => {
        el.addEventListener('click', () => {
          const id = el.getAttribute('data-arrow-id');
          this.handleArrowTap(id, el);
        });
      });
    }

    buildWindingPathD(centers, arrow) {
      if (centers.length === 0) return '';
      if (centers.length === 1) {
        const p = centers[0];
        return `M ${(p.x - arrow.dc * 10).toFixed(1)} ${(p.y - arrow.dr * 10).toFixed(1)} L ${(p.x - arrow.dc * 3).toFixed(1)} ${(p.y - arrow.dr * 3).toFixed(1)}`;
      }

      const r = 12;
      let d = `M ${centers[0].x.toFixed(1)} ${centers[0].y.toFixed(1)}`;

      for (let i = 1; i < centers.length - 1; i++) {
        const prev = centers[i - 1];
        const curr = centers[i];
        const next = centers[i + 1];

        const dx1 = curr.x - prev.x;
        const dy1 = curr.y - prev.y;
        const len1 = Math.hypot(dx1, dy1) || 1;

        const dx2 = next.x - curr.x;
        const dy2 = next.y - curr.y;
        const len2 = Math.hypot(dx2, dy2) || 1;

        const ux1 = dx1 / len1;
        const uy1 = dy1 / len1;
        const ux2 = dx2 / len2;
        const uy2 = dy2 / len2;

        if (Math.abs(ux1 - ux2) < 0.01 && Math.abs(uy1 - uy2) < 0.01) {
          continue;
        }

        const cr = Math.min(r, len1 * 0.45, len2 * 0.45);
        const ex = curr.x - ux1 * cr;
        const ey = curr.y - uy1 * cr;
        const fx = curr.x + ux2 * cr;
        const fy = curr.y + uy2 * cr;
        d += ` L ${ex.toFixed(1)} ${ey.toFixed(1)} Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${fx.toFixed(1)} ${fy.toFixed(1)}`;
      }

      const last = centers[centers.length - 1];
      const endX = last.x - arrow.dc * 4.5;
      const endY = last.y - arrow.dr * 4.5;
      d += ` L ${endX.toFixed(1)} ${endY.toFixed(1)}`;
      return d;
    }

    buildArrowSvg(arrow, style, pad, cellSize, isHint) {
      const centers = arrow.cells.map((p) => ({
        x: pad + p.c * cellSize + cellSize / 2,
        y: pad + p.r * cellSize + cellSize / 2,
      }));

      const headCenter = {
        x: pad + arrow.head.c * cellSize + cellSize / 2,
        y: pad + arrow.head.r * cellSize + cellSize / 2,
      };

      const pathD = this.buildWindingPathD(centers, arrow);

      let angleDeg = 0;
      if (arrow.dir === 'RIGHT') angleDeg = 0;
      else if (arrow.dir === 'DOWN') angleDeg = 90;
      else if (arrow.dir === 'LEFT') angleDeg = 180;
      else if (arrow.dir === 'UP') angleDeg = -90;

      const hintAura = isHint
        ? `<path class="arrow-hint-aura" d="${pathD}" fill="none" stroke="rgba(251,191,36,0.35)" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>`
        : '';

      const bodyMarkup = `
        <path class="arrow-stroke" d="${pathD}" fill="none" stroke="${style.stroke}" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/>
      `;

      const arrowHead = `
        <g class="arrow-head-group" transform="translate(${headCenter.x}, ${headCenter.y}) rotate(${angleDeg})">
          <polygon class="arrow-head-poly" points="13,0 -5.5,-8.5 -5.5,8.5" fill="${style.stroke}" stroke="${style.stroke}" stroke-width="1.4" stroke-linejoin="round"/>
        </g>
      `;

      const hitTarget = `
        <path class="arrow-hit" d="${pathD}" fill="none" stroke="transparent" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/>
        <circle class="arrow-hit" cx="${headCenter.x}" cy="${headCenter.y}" r="18" fill="transparent"/>
      `;

      return `
        <g class="arrow-group ${isHint ? 'hinted' : ''}" data-arrow-id="${arrow.id}">
          ${hintAura}
          ${bodyMarkup}
          ${arrowHead}
          ${hitTarget}
        </g>
      `;
    }

    handleArrowTap(arrowId, domEl) {
      if (this.animatingIds.has(arrowId) || this.lives <= 0) return;
      const idx = this.remainingArrows.findIndex((a) => a.id === arrowId);
      if (idx === -1) return;
      const arrow = this.remainingArrows[idx];

      const clear = global.isArrowClear(
        arrow,
        this.remainingArrows,
        this.activeLevel.rows,
        this.activeLevel.cols
      );

      if (clear) {
        this.clearArrowWithAnimation(arrow, domEl, false);
      } else {
        // Blocked bounce + coral-red highlight + lose 1 life
        global.SoundFX.playBlocked();
        domEl.style.setProperty('--nx', `${arrow.dc * 12}px`);
        domEl.style.setProperty('--ny', `${arrow.dr * 12}px`);
        domEl.classList.remove('blocked');
        void domEl.offsetWidth;
        domEl.classList.add('blocked');
        setTimeout(() => {
          if (domEl.isConnected) domEl.classList.remove('blocked');
        }, 420);

        this.combo = 0;
        this.mistakes += 1;
        this.lives = Math.max(0, this.lives - 1);
        this.history.push({ type: 'mistake' });

        this.els.hudLives.classList.remove('pulse');
        void this.els.hudLives.offsetWidth;
        this.els.hudLives.classList.add('pulse');
        this.updateHudStats();

        if (this.lives === 0) {
          setTimeout(() => this.openOutOfLivesModal(), 260);
        }
      }
    }

    clearArrowWithAnimation(arrow, domEl, isBlast) {
      this.animatingIds.add(arrow.id);
      if (this.hintArrowId === arrow.id) this.hintArrowId = null;

      const prevPct = this.getCompletionPct();
      const pointsEarned = isBlast ? 100 : 100 + this.combo * 25;
      this.score += pointsEarned;

      if (isBlast) {
        global.SoundFX.playBlast();
      } else {
        global.SoundFX.playTapClear(this.combo);
        this.combo += 1;
      }

      // Immediately update logical board so chained arrows can slide-run without delay
      const removeIdx = this.remainingArrows.findIndex((a) => a.id === arrow.id);
      if (removeIdx !== -1) {
        const [removed] = this.remainingArrows.splice(removeIdx, 1);
        this.history.push({ type: 'clear', arrow: removed, points: pointsEarned });
      }

      const newPct = this.getCompletionPct();
      if (prevPct < 35 && newPct >= 35) global.SoundFX.playStarLit(0);
      else if (prevPct < 70 && newPct >= 70) global.SoundFX.playStarLit(1);
      else if (prevPct < 100 && newPct >= 100) global.SoundFX.playStarLit(2);
      this.updateHudStats();

      const runToken = this._levelRunToken;
      const strokePath = domEl ? domEl.querySelector('.arrow-stroke') : null;
      const headGroup = domEl ? domEl.querySelector('.arrow-head-group') : null;

      if (!domEl || !strokePath || !headGroup || typeof strokePath.getTotalLength !== 'function') {
        this.animatingIds.delete(arrow.id);
        if (domEl && domEl.isConnected) domEl.remove();
        if (this.remainingArrows.length === 0 && this.activeSlideCount === 0) {
          this.onLevelComplete();
        }
        return;
      }

      domEl.style.pointerEvents = 'none';
      domEl.classList.remove('hinted', 'blocked');
      const aura = domEl.querySelector('.arrow-hint-aura');
      if (aura) aura.remove();
      domEl.querySelectorAll('.arrow-hit').forEach((h) => h.remove());

      const lvl = this.activeLevel;
      const pad = 22;
      const cellSize = 48;
      const centers = arrow.cells.map((p) => ({
        x: pad + p.c * cellSize + cellSize / 2,
        y: pad + p.r * cellSize + cellSize / 2,
      }));
      const headCenter = {
        x: pad + arrow.head.c * cellSize + cellSize / 2,
        y: pad + arrow.head.r * cellSize + cellSize / 2,
      };
      let angleDeg = 0;
      if (arrow.dir === 'RIGHT') angleDeg = 0;
      else if (arrow.dir === 'DOWN') angleDeg = 90;
      else if (arrow.dir === 'LEFT') angleDeg = 180;
      else if (arrow.dir === 'UP') angleDeg = -90;

      const bodyD = this.buildWindingPathD(centers, arrow);
      const exitDist = Math.max(lvl.cols, lvl.rows) * cellSize + 96;
      const exitX = headCenter.x + arrow.dc * exitDist;
      const exitY = headCenter.y + arrow.dr * exitDist;
      const fullRunD = `${bodyD} L ${exitX.toFixed(1)} ${exitY.toFixed(1)}`;

      const origLen = Math.max(8, strokePath.getTotalLength());
      strokePath.setAttribute('d', fullRunD);
      const fullLen = Math.max(origLen + 20, strokePath.getTotalLength());
      strokePath.style.strokeDasharray = `${origLen} ${fullLen + 140}`;
      strokePath.style.strokeDashoffset = '0';

      const totalTravel = origLen + exitDist * 0.72;
      const durationMs = 310;
      const startTime = performance.now();
      this.activeSlideCount += 1;

      const step = (now) => {
        if (this._levelRunToken !== runToken || !domEl.isConnected) {
          this.animatingIds.delete(arrow.id);
          return;
        }
        const t = Math.min(1, (now - startTime) / durationMs);
        // Smooth accelerating slide-run ease
        const ease = t * t * (0.45 + 0.55 * t);
        const travel = ease * totalTravel;
        strokePath.style.strokeDashoffset = `${(-travel).toFixed(1)}`;

        const headDist = Math.min(fullLen - 0.5, origLen + travel);
        const pt = strokePath.getPointAtLength(headDist);
        const hx = pt.x + arrow.dc * 4.5;
        const hy = pt.y + arrow.dr * 4.5;
        headGroup.setAttribute(
          'transform',
          `translate(${hx.toFixed(1)}, ${hy.toFixed(1)}) rotate(${angleDeg})`
        );

        if (t > 0.74) {
          domEl.style.opacity = String(Math.max(0, 1 - (t - 0.74) / 0.26));
        }

        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          this.animatingIds.delete(arrow.id);
          if (domEl.isConnected) domEl.remove();
          this.activeSlideCount = Math.max(0, this.activeSlideCount - 1);
          if (this.remainingArrows.length === 0 && this.activeSlideCount === 0) {
            this.onLevelComplete();
          }
        }
      };

      requestAnimationFrame(step);
    }

    async onLevelComplete() {
      if (this.completingLevel) return;
      this.completingLevel = true;
      global.SoundFX.playWin();

      const lvl = this.activeLevel;
      const lifeBonus = this.lives * 50;
      const finalScore = this.score + lifeBonus;
      this.score = finalScore;
      this.updateHudStats();

      const earned = lvl.coinReward;
      this.state.coins += earned;

      const stars = this.mistakes === 0 ? 3 : this.mistakes <= 2 ? 2 : 1;
      const prev = this.state.completed[lvl.id];
      const prevBestScore = prev && prev.bestScore ? prev.bestScore : 0;
      const scoreGain = Math.max(0, finalScore - prevBestScore);
      this.state.totalScore = (this.state.totalScore || 0) + scoreGain;

      this.state.completed[lvl.id] = {
        stars: Math.max(stars, prev ? prev.stars : 0),
        bestPct: 100,
        bestScore: Math.max(finalScore, prevBestScore),
      };

      if (lvl.id >= this.state.unlockedLevelId && lvl.id < this.totalLevels) {
        this.state.unlockedLevelId = lvl.id + 1;
        this.currentPage = Math.ceil(this.state.unlockedLevelId / LEVELS_PER_PAGE);
      }

      this.saveState();
      this.updateCoinDisplays();
      global.AdManager.recordLevelCompleted();

      // Natural level-completion transition: show preloaded Interstitial when frequency cap allows
      await global.AdManager.maybeShowInterstitialBetweenLevels();

      const surpassed = Math.min(99, Math.max(76, 97 - this.mistakes * 4));
      this.openWinModal(lvl, stars, surpassed, earned, finalScore);
    }

    openWinModal(lvl, stars, surpassed, earned, finalScore) {
      let doubled = false;
      const hasNext = lvl.id < this.totalLevels;
      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop';
      wrap.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-pill">LEVEL ${lvl.id.toLocaleString()} / ${this.totalLevels.toLocaleString()}</div>
          <h2 class="modal-title">🎉 Level Completed!</h2>
          <div class="win-stars-display">
            ${pineTreeSvg('#EF4444', stars >= 1 ? 'lit' : '')}
            ${pineTreeSvg('#FBBF24', stars >= 2 ? 'lit' : '')}
            ${pineTreeSvg('#38BDF8', stars >= 3 ? 'lit' : '')}
          </div>
          <div class="win-stat-box">
            <div>
              <div class="win-stat-val">${finalScore.toLocaleString()}</div>
              <div class="win-stat-lbl">Score · Target ${lvl.targetScore.toLocaleString()}</div>
            </div>
            <div>
              <div class="win-stat-val" data-win-coins>+${earned} 🪙</div>
              <div class="win-stat-lbl">Coins Earned</div>
            </div>
            <div>
              <div class="win-stat-val">${surpassed}%</div>
              <div class="win-stat-lbl">Surpassed</div>
            </div>
          </div>
          <div class="modal-actions-col">
            <button type="button" class="btn btn-gold" data-double-coins>
              ✨ Double Coins (+${earned} 🪙) · Ad
            </button>
            <button type="button" class="btn btn-primary" data-next-level>
              ${hasNext ? 'Next Level →' : '🏆 All 10,000 Complete!'}
            </button>
            <button type="button" class="btn btn-secondary" data-back-menu>
              🏠 Home
            </button>
          </div>
        </div>
      `;

      const doubleBtn = wrap.querySelector('[data-double-coins]');
      const coinsEl = wrap.querySelector('[data-win-coins]');

      doubleBtn.addEventListener('click', async () => {
        if (doubled) return;
        const res = await global.AdManager.showRewardedInterstitialWithOptIn({
          promptTitle: 'Double Level Coins?',
          promptBody: `Watch a short ad to double your coins (+${earned} extra 🪙)?`,
          rewardLabel: `+${earned} Bonus Coins!`,
          rewardType: 'double_level_coins',
        });
        if (res.rewarded) {
          doubled = true;
          this.state.coins += earned;
          this.saveState();
          this.updateCoinDisplays();
          global.SoundFX.playCoin();
          coinsEl.textContent = `+${earned * 2} 🪙`;
          doubleBtn.disabled = true;
          doubleBtn.textContent = '✓ Coins Doubled!';
          this.showToast(`+${earned} Bonus Coins Added!`);
        }
      });

      wrap.querySelector('[data-next-level]').addEventListener('click', () => {
        wrap.remove();
        if (hasNext) {
          this.startLevel(lvl.id + 1);
        } else {
          this.goToMenu();
        }
      });

      wrap.querySelector('[data-back-menu]').addEventListener('click', () => {
        wrap.remove();
        this.goToMenu();
      });

      this.els.modalRoot.appendChild(wrap);
    }

    openOutOfLivesModal() {
      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop';
      wrap.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-pill">OUT OF LIVES</div>
          <h2 class="modal-title">Frozen Path! ❄️</h2>
          <p class="modal-desc">
            You ran out of hearts on <strong>${this.activeLevel.name}</strong>. Watch a short video ad for +3 extra hearts or restart fresh!
          </p>
          <div class="ad-status-note" data-lives-ad-status></div>
          <div class="modal-actions-col">
            <button type="button" class="btn btn-gold" data-watch-continue>
              <span class="btn-spinner"></span> Loading Rewarded Ad...
            </button>
            <button type="button" class="btn btn-primary" data-free-restart>
              ↻ Play Again
            </button>
            <button type="button" class="btn btn-secondary" data-exit-menu>
              Back to Menu
            </button>
          </div>
        </div>
      `;

      const watchBtn = wrap.querySelector('[data-watch-continue]');
      const statusEl = wrap.querySelector('[data-lives-ad-status]');
      global.AdManager.requestRewardedPreload();

      this.els.modalRoot.appendChild(wrap);

      const updateWatchBtn = (st) => {
        if (!wrap.isConnected) {
          unsubscribe();
          return;
        }
        if (st.inFlight) {
          watchBtn.disabled = true;
          watchBtn.innerHTML = '<span class="btn-spinner"></span> Opening Rewarded Ad...';
          statusEl.textContent = '';
        } else if (st.ready) {
          watchBtn.disabled = false;
          watchBtn.innerHTML = '🎬 Resume Game (+3 ♥ · Watch Ad)';
          statusEl.textContent = '';
        } else if (!st.online) {
          watchBtn.disabled = true;
          watchBtn.innerHTML = 'Offline · Waiting for Connection';
          statusEl.textContent = 'Connect to the internet to load a rewarded ad.';
        } else {
          watchBtn.disabled = true;
          watchBtn.innerHTML = '<span class="btn-spinner"></span> Loading Rewarded Ad...';
          statusEl.textContent = st.reason || 'Preloading Google Mobile Ads...';
        }
      };

      const unsubscribe = global.AdManager.subscribeRewardedState(updateWatchBtn);
      const cleanupClose = () => {
        unsubscribe();
        wrap.remove();
      };

      watchBtn.addEventListener('click', async () => {
        if (watchBtn.disabled) return;
        const res = await global.AdManager.showRewardedVideo('resume_game');
        if (res.rewarded) {
          cleanupClose();
          this.lives = 3;
          this.updateHudStats();
          global.SoundFX.playCoin();
          this.showToast('Game resumed with +3 Hearts!');
        }
      });

      wrap.querySelector('[data-free-restart]').addEventListener('click', () => {
        cleanupClose();
        this.startLevel(this.activeLevel.id);
      });

      wrap.querySelector('[data-exit-menu]').addEventListener('click', () => {
        cleanupClose();
        this.goToMenu();
      });
    }

    openCoinModal() {
      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop';
      wrap.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-pill">WINTER TREASURY</div>
          <h2 class="modal-title" data-modal-coins>🪙 ${this.state.coins} Coins</h2>
          <p class="modal-desc">
            Earn free coins by watching a rewarded video ad or clearing winter arrow mazes!
          </p>
          <div class="ad-status-note" data-coin-ad-status></div>
          <div class="modal-actions-col">
            <button type="button" class="btn btn-gold" data-watch-coins>
              <span class="btn-spinner"></span> Loading Rewarded Ad...
            </button>
            <button type="button" class="btn btn-secondary" data-close-coin>
              Close
            </button>
          </div>
        </div>
      `;

      const watchBtn = wrap.querySelector('[data-watch-coins]');
      const statusEl = wrap.querySelector('[data-coin-ad-status]');
      global.AdManager.requestRewardedPreload();

      this.els.modalRoot.appendChild(wrap);

      let coinAdInFlight = false;
      const updateWatchBtn = (st) => {
        if (!wrap.isConnected) {
          unsubscribe();
          return;
        }
        if (st.inFlight || coinAdInFlight) {
          watchBtn.disabled = true;
          watchBtn.innerHTML = '<span class="btn-spinner"></span> Opening Rewarded Ad...';
          statusEl.textContent = '';
        } else if (st.ready) {
          watchBtn.disabled = false;
          watchBtn.innerHTML = '🎬 Watch Ad for Coins (+100)';
          statusEl.textContent = '';
        } else if (!st.online) {
          watchBtn.disabled = true;
          watchBtn.innerHTML = 'Offline · Waiting for Connection';
          statusEl.textContent = 'Connect to the internet to load a rewarded ad.';
        } else {
          watchBtn.disabled = true;
          watchBtn.innerHTML = '<span class="btn-spinner"></span> Loading Rewarded Ad...';
          statusEl.textContent = st.reason || 'Preloading Google Mobile Ads...';
        }
      };

      const unsubscribe = global.AdManager.subscribeRewardedState(updateWatchBtn);
      const cleanupClose = () => {
        unsubscribe();
        wrap.remove();
      };

      watchBtn.addEventListener('click', async () => {
        if (watchBtn.disabled || coinAdInFlight) return;
        coinAdInFlight = true;
        watchBtn.disabled = true;
        try {
          const res = await global.AdManager.showRewardedVideo('free_coins_100');
          if (res.rewarded) {
            // Give exactly 100 coins strictly after OnUserEarnedRewardListener fires
            this.state.coins += 100;
            this.saveState();
            this.updateCoinDisplays();
            global.SoundFX.playCoin();
            cleanupClose();
            this.showToast('+100 Coins added to your balance!');
          }
        } finally {
          coinAdInFlight = false;
          if (wrap.isConnected) {
            updateWatchBtn(global.AdManager.getRewardedState());
          }
        }
      });

      wrap.querySelector('[data-close-coin]').addEventListener('click', cleanupClose);
    }

    openSpinModal() {
      const prizes = [25, 50, 75, 100, 150, 200];
      const sliceColors = ['#EF4444', '#10B981', '#F59E0B', '#38BDF8', '#A855F7', '#F43F5E'];
      let currentRotation = 0;
      let spinning = false;
      let spinAdInFlight = false;

      const slicesMarkup = prizes
        .map((amt, i) => {
          const startDeg = i * 60 - 90;
          const endDeg = startDeg + 60;
          const rad1 = (startDeg * Math.PI) / 180;
          const rad2 = (endDeg * Math.PI) / 180;
          const x1 = 100 + 96 * Math.cos(rad1);
          const y1 = 100 + 96 * Math.sin(rad1);
          const x2 = 100 + 96 * Math.cos(rad2);
          const y2 = 100 + 96 * Math.sin(rad2);
          const midDeg = startDeg + 30;
          const midRad = (midDeg * Math.PI) / 180;
          const tx = 100 + 62 * Math.cos(midRad);
          const ty = 100 + 62 * Math.sin(midRad);
          return `
            <path d="M100,100 L${x1},${y1} A96,96 0 0,1 ${x2},${y2} Z" fill="${sliceColors[i]}" stroke="#0F2744" stroke-width="2"/>
            <text x="${tx}" y="${ty}" fill="#FFFFFF" font-size="13" font-weight="900" text-anchor="middle" dominant-baseline="middle" transform="rotate(${midDeg + 90}, ${tx}, ${ty})">+${amt}</text>
          `;
        })
        .join('');

      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop';
      wrap.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-pill">WINTER PRIZE WHEEL</div>
          <h2 class="modal-title">🎁 Spin Wheel</h2>
          <div class="wheel-wrap">
            <div class="wheel-pointer" aria-hidden="true"></div>
            <svg class="wheel-svg" viewBox="0 0 200 200" data-wheel-svg>
              ${slicesMarkup}
              <circle cx="100" cy="100" r="18" fill="#0F2744" stroke="#FDE047" stroke-width="3"/>
              <text x="100" y="101" fill="#FDE047" font-size="12" font-weight="900" text-anchor="middle" dominant-baseline="middle">❄️</text>
            </svg>
          </div>
          <div class="ad-status-note" data-spin-status></div>
          <div class="modal-actions-col">
            <button type="button" class="btn btn-gold" data-spin-action></button>
            <button type="button" class="btn btn-secondary" data-close-spin>Close</button>
          </div>
        </div>
      `;

      const wheelSvg = wrap.querySelector('[data-wheel-svg]');
      const actionBtn = wrap.querySelector('[data-spin-action]');
      const statusEl = wrap.querySelector('[data-spin-status]');
      const closeBtn = wrap.querySelector('[data-close-spin]');
      global.AdManager.requestRewardedPreload();
      this.els.modalRoot.appendChild(wrap);

      const performSpin = () => {
        if (spinning) return;
        spinning = true;
        this.state.freeSpinsRemaining = Math.max(0, this.state.freeSpinsRemaining - 1);
        this.saveState();

        const winIndex = Math.floor(Math.random() * prizes.length);
        // Align chosen slice center (winIndex * 60 + 30) to top pointer (0deg)
        const targetOffset = (360 - (winIndex * 60 + 30)) % 360;
        const baseTurns = Math.ceil(currentRotation / 360) * 360 + 1440;
        currentRotation = baseTurns + targetOffset;
        wheelSvg.style.transform = `rotate(${currentRotation}deg)`;

        global.SoundFX.playStarLit(1);
        refreshSpinButton(global.AdManager.getRewardedState());

        setTimeout(() => {
          spinning = false;
          const won = prizes[winIndex];
          this.state.coins += won;
          this.saveState();
          this.updateCoinDisplays();
          global.SoundFX.playCoin();
          this.showToast(`You won +${won} Coins!`);
          if (wrap.isConnected) {
            refreshSpinButton(global.AdManager.getRewardedState());
          }
        }, 2650);
      };

      const refreshSpinButton = (adState) => {
        if (!wrap.isConnected) {
          unsubscribe();
          return;
        }
        if (spinning) {
          actionBtn.disabled = true;
          actionBtn.innerHTML = '❄️ Spinning...';
          statusEl.textContent = 'Good luck!';
          return;
        }
        if (this.state.freeSpinsRemaining > 0) {
          actionBtn.disabled = false;
          actionBtn.innerHTML = `🎁 Spin Wheel (${this.state.freeSpinsRemaining})`;
          statusEl.textContent = 'Free spin ready! Tap to win coins.';
          return;
        }
        if (adState.inFlight || spinAdInFlight) {
          actionBtn.disabled = true;
          actionBtn.innerHTML = '<span class="btn-spinner"></span> Opening Rewarded Ad...';
          statusEl.textContent = '';
        } else if (adState.ready) {
          actionBtn.disabled = false;
          actionBtn.innerHTML = '🎬 Watch Ad &amp; Spin Again';
          statusEl.textContent = 'Watch a complete rewarded ad to earn another spin.';
        } else if (!adState.online) {
          actionBtn.disabled = true;
          actionBtn.innerHTML = 'Offline · Waiting for Connection';
          statusEl.textContent = 'Connect to the internet to load a rewarded ad.';
        } else {
          actionBtn.disabled = true;
          actionBtn.innerHTML = '<span class="btn-spinner"></span> Loading Rewarded Ad...';
          statusEl.textContent = adState.reason || 'Preloading Google Mobile Ads...';
        }
      };

      const unsubscribe = global.AdManager.subscribeRewardedState(refreshSpinButton);
      const cleanupClose = () => {
        if (spinning) return;
        unsubscribe();
        wrap.remove();
      };

      actionBtn.addEventListener('click', async () => {
        if (actionBtn.disabled || spinning || spinAdInFlight) return;
        if (this.state.freeSpinsRemaining > 0) {
          performSpin();
          return;
        }
        // Grant +1 spin strictly after OnUserEarnedRewardListener fires
        spinAdInFlight = true;
        actionBtn.disabled = true;
        try {
          const res = await global.AdManager.showRewardedVideo('spin_again');
          if (res.rewarded) {
            this.state.freeSpinsRemaining += 1;
            this.saveState();
            performSpin();
          }
        } finally {
          spinAdInFlight = false;
          if (wrap.isConnected) {
            refreshSpinButton(global.AdManager.getRewardedState());
          }
        }
      });

      closeBtn.addEventListener('click', cleanupClose);
    }

    async useHintBooster() {
      if (!this.activeLevel || this.remainingArrows.length === 0) return;
      const clearable = this.remainingArrows.find((a) =>
        global.isArrowClear(a, this.remainingArrows, this.activeLevel.rows, this.activeLevel.cols)
      );
      if (!clearable) {
        this.showToast('No clearable arrow found!');
        return;
      }

      const res = await global.AdManager.showRewardedVideo('booster_hint', 'Hint Booster');
      if (res.rewarded) {
        this.hintArrowId = clearable.id;
        global.SoundFX.playStarLit(1);
        this.renderBoard();
        this.showToast('Hint activated! Tap the glowing arrow.');
      }
    }

    async useUndoBooster() {
      if (this.history.length === 0) {
        this.showToast('Nothing to undo yet!');
        return;
      }

      const res = await global.AdManager.showRewardedVideo('booster_undo', 'Undo Move');
      if (res.rewarded) {
        const last = this.history.pop();
        if (last.type === 'clear') {
          this.remainingArrows.push(last.arrow);
          this.score = Math.max(0, this.score - (last.points || 100));
        } else if (last.type === 'mistake') {
          this.lives = Math.min(this.activeLevel.lives, this.lives + 1);
          this.mistakes = Math.max(0, this.mistakes - 1);
        }
        global.SoundFX.playCoin();
        this.updateHudStats();
        this.renderBoard();
        this.showToast('Last move undone!');
      }
    }

    async useBlastBooster() {
      if (!this.activeLevel || this.remainingArrows.length === 0) return;
      const target =
        this.remainingArrows.find((a) =>
          global.isArrowClear(a, this.remainingArrows, this.activeLevel.rows, this.activeLevel.cols)
        ) || this.remainingArrows[0];

      const res = await global.AdManager.showRewardedVideo('booster_blast', 'Blast Path');
      if (res.rewarded) {
        const domEl = this.els.mazeSvg.querySelector(`[data-arrow-id="${target.id}"]`);
        this.clearArrowWithAnimation(target, domEl, true);
        this.showToast('Frost Blast cleared the path!');
      }
    }

    openAdInspector() {
      const cfg = global.AD_CONFIG;
      const cooldown = global.AdManager.getInterstitialCooldownRemainingSec();
      const adState = global.AdManager.syncRewardedStateFromNative();
      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop';
      wrap.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true" style="max-width:420px;">
          <div class="modal-pill">ADMOB SDK STATUS</div>
          <h2 class="modal-title" style="font-size:18px;">Google Mobile Ads SDK</h2>
          <div class="inspector-list">
            <div class="inspector-row">
              <strong>Build Mode:</strong> ${cfg.USE_TEST_IDS ? 'Development (Debug · Test IDs)' : 'Production (Release · Live IDs)'}<br/>
              <strong>Rewarded Ad Status:</strong> ${adState.state} ${adState.reason ? `(${adState.reason})` : ''}<br/>
              <strong>Interstitial Cap:</strong> ${global.AdManager.levelsCompletedSinceInterstitial}/${cfg.COOLDOWNS.INTERSTITIAL_EVERY_N_LEVELS} lvls · Cooldown: ${cooldown}s
            </div>
            <button type="button" class="btn btn-secondary" data-reload-rewarded>↻ Reload Rewarded Ad</button>
            <div class="inspector-row">
              <div><strong>APP_ID:</strong> ${global.getAdUnitId('APP_ID')}</div>
              <div><strong>BANNER:</strong> ${global.getAdUnitId('BANNER')}</div>
              <div><strong>INTERSTITIAL:</strong> ${global.getAdUnitId('INTERSTITIAL')}</div>
              <div><strong>REWARDED_INT:</strong> ${global.getAdUnitId('REWARDED_INTERSTITIAL')}</div>
              <div><strong>REWARDED:</strong> ${global.getAdUnitId('REWARDED_VIDEO')}</div>
              <div><strong>NATIVE_ADV:</strong> ${global.getAdUnitId('NATIVE_ADVANCED')}</div>
              <div><strong>APP_OPEN:</strong> ${global.getAdUnitId('APP_OPEN')}</div>
            </div>
          </div>
          <button type="button" class="btn btn-primary" data-close-inspector>Done</button>
        </div>
      `;

      wrap.querySelector('[data-reload-rewarded]').addEventListener('click', () => {
        global.AdManager.requestRewardedPreload();
        this.showToast('Reloading Google Mobile Ads Rewarded Ad...');
      });

      wrap.querySelector('[data-close-inspector]').addEventListener('click', () => {
        wrap.remove();
      });

      this.els.modalRoot.appendChild(wrap);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const game = new FrostyGame();
    global.FrostyGame = game;
    game.init();
  });
})(window);
