(function (global) {
  'use strict';

  const STORAGE_KEY = 'arrow_puzzle_save_v1';
  const LEGACY_STORAGE_KEY = 'frosty_arrows_save_v1';
  const LEVELS_PER_PAGE = 100;

  const COLOR_STYLES = {
    ink: { stroke: '#111827' },
    crimson: { stroke: '#DC2626' },
    snow: { stroke: '#111827' },
    frost: { stroke: '#111827' },
    gold: { stroke: '#111827' },
    mint: { stroke: '#111827' },
  };

  const BOOSTER_COSTS = {
    hint: 25,
    undo: 20,
    blast: 40,
  };

  const DAILY_REWARDS = [50, 75, 100, 125, 150, 200, 300];

  function starIconSvg(color, litClass = '', popClass = '') {
    return `
      <svg viewBox="0 0 32 32" class="star-badge ${litClass} ${popClass}" aria-hidden="true">
        <polygon
          points="16,2 20.1,10.6 29.6,11.9 22.8,18.5 24.4,28 16,23.5 7.6,28 9.2,18.5 2.4,11.9 11.9,10.6"
          fill="${color}"
          stroke="#ffffff"
          stroke-width="1.3"
          stroke-linejoin="round"
        />
        <polygon
          points="16,6.5 18.2,11.8 23.8,12.6 19.7,16.5 20.6,22.1 16,19.4 11.4,22.1 12.3,16.5 8.2,12.6 13.8,11.8"
          fill="rgba(255,255,255,0.28)"
        />
      </svg>
    `;
  }

  class ArrowPuzzleGame {
    constructor() {
      this.totalLevels = global.TOTAL_LEVELS || 10000;
      this.totalPages = Math.ceil(this.totalLevels / LEVELS_PER_PAGE);
      this.state = this.loadState();
      this.currentPage = Math.max(
        1,
        Math.min(this.totalPages, Math.ceil(this.getUnlockedLevelId() / LEVELS_PER_PAGE))
      );
      this.currentView = 'home'; // 'home' | 'levels' | 'play'
      this.activeLevel = null;
      this.remainingArrows = [];
      this.history = [];
      this.lives = 3;
      this.mistakes = 0;
      this.movesUsed = 0;
      this.combo = 0;
      this.score = 0;
      this.starsAwarded = [false, false, false];
      this.lastPoppedStarIdx = -1;
      this.completingLevel = false;
      this.activeSlideCount = 0;
      this._levelRunToken = 0;
      this.hintArrowId = null;
      this.animatingIds = new Set();

      this.els = {
        loadingScreen: document.getElementById('loading-screen'),
        loadingProgressFill: document.getElementById('loading-progress-fill'),
        loadingStatusText: document.getElementById('loading-status-text'),
        homeScreen: document.getElementById('home-screen'),
        levelsScreen: document.getElementById('levels-screen'),
        playScreen: document.getElementById('play-screen'),
        homeCoins: document.getElementById('home-coins'),
        levelsCoins: document.getElementById('levels-coins'),
        hudCoins: document.getElementById('hud-coins'),
        dailyBadgeDot: document.getElementById('daily-badge-dot'),
        homeTotalScore: document.getElementById('home-total-score'),
        homeCompletedCount: document.getElementById('home-completed-count'),
        homeCurrentLvl: document.getElementById('home-current-lvl'),
        homeTotalLevels: document.getElementById('home-total-levels'),
        homePlayBtn: document.getElementById('home-play-btn'),
        homePlaySub: document.getElementById('home-play-sub'),
        homeDailyStatus: document.getElementById('home-daily-status'),
        homeStreakPill: document.getElementById('home-streak-pill'),
        levelsGrid: document.getElementById('levels-grid'),
        levelsPageLabel: document.getElementById('levels-page-label'),
        levelsPrevBtn: document.getElementById('levels-prev-btn'),
        levelsNextBtn: document.getElementById('levels-next-btn'),
        levelJumpInput: document.getElementById('level-jump-input'),
        hudLevelBadge: document.getElementById('hud-level-badge'),
        hudDifficultyBadge: document.getElementById('hud-difficulty-badge'),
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
        boardFxLayer: document.getElementById('board-fx-layer'),
        boardClearedCount: document.getElementById('board-cleared-count'),
        boardShapeEmoji: document.getElementById('board-shape-emoji'),
        mazeSvg: document.getElementById('maze-svg'),
        soundBtn: document.getElementById('sound-toggle-btn'),
        modalRoot: document.getElementById('modal-root'),
        bannerSlot: document.getElementById('banner-ad-slot'),
        toastContainer: document.getElementById('toast-container'),
      };
    }

    getDefaultState() {
      return {
        coins: 120,
        freeSpinsRemaining: 1,
        dailyStreak: 0,
        lastDailyClaimDate: '',
        dailyChallengeDate: '',
        dailyChallengeProgress: 0,
        dailyBoardDateCompleted: '',
        unlockedLevelId: 1,
        totalScore: 0,
        completed: {}, // { [levelId]: { stars: 3, bestPct: 100, bestScore: 0 } }
      };
    }

    getTodayKey() {
      const d = new Date();
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }

    hasDailyRewardAvailable() {
      return this.state.lastDailyClaimDate !== this.getTodayKey();
    }

    hasDailyBoardAvailable() {
      return this.state.dailyBoardDateCompleted !== this.getTodayKey();
    }

    getDailyChallengeProgressToday() {
      const today = this.getTodayKey();
      if (this.state.dailyChallengeDate !== today) {
        return 0;
      }
      return Math.min(3, Math.max(0, Number(this.state.dailyChallengeProgress) || 0));
    }

    getUnlockedLevelId() {
      return Math.max(1, Math.min(this.totalLevels, Number(this.state.unlockedLevelId) || 1));
    }

    loadState() {
      const defaults = this.getDefaultState();
      try {
        let raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) {
          const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
          if (legacyRaw) raw = legacyRaw;
        }
        if (!raw) return defaults;
        const parsed = JSON.parse(raw);
        const mergedCompleted =
          parsed.completed && typeof parsed.completed === 'object' ? { ...parsed.completed } : {};
        return {
          ...defaults,
          ...parsed,
          coins: Math.max(0, Number(parsed.coins ?? defaults.coins) || 0),
          freeSpinsRemaining: Math.max(0, Number(parsed.freeSpinsRemaining ?? 1) || 0),
          dailyStreak: Math.max(0, Number(parsed.dailyStreak) || 0),
          lastDailyClaimDate: typeof parsed.lastDailyClaimDate === 'string' ? parsed.lastDailyClaimDate : '',
          dailyChallengeDate: typeof parsed.dailyChallengeDate === 'string' ? parsed.dailyChallengeDate : '',
          dailyChallengeProgress: Math.max(0, Number(parsed.dailyChallengeProgress) || 0),
          dailyBoardDateCompleted:
            typeof parsed.dailyBoardDateCompleted === 'string' ? parsed.dailyBoardDateCompleted : '',
          unlockedLevelId: Math.max(1, Math.min(this.totalLevels, Number(parsed.unlockedLevelId) || 1)),
          totalScore: Math.max(0, Number(parsed.totalScore) || 0),
          completed: mergedCompleted,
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

    resetAllProgress() {
      this.state = this.getDefaultState();
      this.currentPage = 1;
      this.saveState();
      this.renderHome();
      if (this.currentView === 'levels') {
        this.renderLevelsScreen();
      }
      this.showToast('All game progress has been reset.');
    }

    async init() {
      this.updateLoadingProgress(25, 'Preparing 10,000 levels...');
      this.spawnSnowflakes();
      this.bindEvents();
      global.AdManager.registerUI({
        onToast: (msg) => this.showToast(msg),
        overlayRoot: this.els.modalRoot,
        bannerRoot: this.els.bannerSlot,
      });

      this.updateLoadingProgress(65, 'Loading player progress...');
      this.syncSoundIcon();
      this.renderHome();
      global.AdManager.mountBanner(true);
      global.AdManager.setNativeAdMenuVisible(true);
      this._syncBoosterAvailability(global.AdManager.getRewardedState());
      global.AdManager.subscribeRewardedState((st) => this._syncBoosterAvailability(st));

      this.updateLoadingProgress(100, 'Ready to play!');
      this.dismissLoadingScreen();

      await global.AdManager.showAppOpenIfEligible();
    }

    updateLoadingProgress(pct, msg) {
      if (this.els.loadingProgressFill) {
        this.els.loadingProgressFill.style.width = `${pct}%`;
      }
      if (this.els.loadingStatusText && msg) {
        this.els.loadingStatusText.textContent = msg;
      }
    }

    dismissLoadingScreen() {
      const overlay = this.els.loadingScreen;
      if (!overlay) return;
      setTimeout(() => {
        overlay.classList.add('fade-out');
        setTimeout(() => {
          overlay.classList.add('hidden');
        }, 380);
      }, 280);
    }

    _syncBoosterAvailability(adState) {
      const ids = ['booster-hint-btn', 'booster-undo-btn', 'booster-blast-btn'];
      ids.forEach((id) => {
        const btn = document.getElementById(id);
        if (!btn) return;
        btn.disabled = Boolean(adState.inFlight);
        btn.style.opacity = adState.inFlight ? '0.65' : '1';
        const pill = btn.querySelector('.booster-ad-pill');
        if (pill) {
          pill.textContent = adState.inFlight ? '...' : !adState.online ? 'AD · OFF' : '🎬 AD';
        }
      });
    }

    spawnSnowflakes() {
      const layer = document.getElementById('snow-layer');
      if (!layer) return;
      for (let i = 0; i < 20; i++) {
        const flake = document.createElement('div');
        flake.className = 'snowflake';
        const size = 3 + (i % 4) * 1.3;
        flake.style.width = `${size}px`;
        flake.style.height = `${size}px`;
        flake.style.left = `${(i * 4.9) % 100}%`;
        flake.style.animationDuration = `${8 + (i % 5) * 2.1}s`;
        flake.style.animationDelay = `${-(i % 6) * 1.4}s`;
        layer.appendChild(flake);
      }
    }

    bindEvents() {
      const unlockAudio = () => {
        global.SoundFX.unlockAudioOnGesture();
      };
      document.addEventListener('pointerdown', unlockAudio, { once: true });
      document.addEventListener('keydown', unlockAudio, { once: true });

      document.getElementById('home-coins-btn').addEventListener('click', () => this.openCoinModal());
      document.getElementById('levels-coins-btn').addEventListener('click', () => this.openCoinModal());
      document.getElementById('hud-coins-btn').addEventListener('click', () => this.openCoinModal());

      document.getElementById('home-daily-btn').addEventListener('click', () => this.openDailyModal());
      document.getElementById('home-daily-reward-btn').addEventListener('click', () => this.openDailyModal());
      document.getElementById('home-daily-challenge-btn').addEventListener('click', () =>
        this.startDailyChallenge()
      );
      document.getElementById('home-spin-btn').addEventListener('click', () => this.openSpinModal());
      document.getElementById('home-settings-btn').addEventListener('click', () => this.openSettingsModal());

      this.els.soundBtn.addEventListener('click', () => {
        const next = !global.SoundFX.enabled;
        global.SoundFX.setEnabled(next);
        global.SoundFX.setMusicEnabled(next);
        this.syncSoundIcon();
        this.showToast(next ? 'Sound & Music: ON' : 'Sound & Music: OFF');
      });

      this.els.homePlayBtn.addEventListener('click', () => {
        this.startLevel(this.getUnlockedLevelId());
      });

      document.getElementById('home-levels-btn').addEventListener('click', () => {
        this.currentPage = Math.max(
          1,
          Math.min(this.totalPages, Math.ceil(this.getUnlockedLevelId() / LEVELS_PER_PAGE))
        );
        this.goToLevels();
      });

      document.getElementById('levels-back-btn').addEventListener('click', () => this.goToHome());

      this.els.levelsPrevBtn.addEventListener('click', () => {
        if (this.currentPage > 1) {
          this.currentPage -= 1;
          this.renderLevelsScreen();
        }
      });
      this.els.levelsNextBtn.addEventListener('click', () => {
        if (this.currentPage < this.totalPages) {
          this.currentPage += 1;
          this.renderLevelsScreen();
        }
      });

      const handleJump = () => {
        const unlocked = this.getUnlockedLevelId();
        const raw = Number(this.els.levelJumpInput.value);
        if (!Number.isFinite(raw) || raw < 1 || raw > this.totalLevels) {
          this.showToast(`Enter a level between 1 and ${this.totalLevels.toLocaleString()}`);
          return;
        }
        const targetId = Math.floor(raw);
        this.currentPage = Math.ceil(targetId / LEVELS_PER_PAGE);
        this.renderLevelsScreen();
        if (targetId <= unlocked) {
          this.startLevel(targetId);
        } else {
          this.showToast(`Showing Level ${targetId}. Complete Level ${targetId - 1} to unlock!`);
        }
      };
      document.getElementById('level-jump-btn').addEventListener('click', handleJump);
      this.els.levelJumpInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleJump();
      });

      document.getElementById('hud-back-btn').addEventListener('click', () => this.goToHome());
      document.getElementById('hud-pause-btn').addEventListener('click', () => this.openPauseModal());
      document.getElementById('hud-restart-btn').addEventListener('click', () => {
        if (this.activeLevel) {
          if (this.activeLevel.isDailyChallenge) {
            this.startDailyChallenge();
          } else {
            this.startLevel(this.activeLevel.id);
          }
        }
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
        if (this.currentView === 'play' || this.currentView === 'levels') {
          this.goToHome();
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

      const availW = Math.max(80, stage.clientWidth - 8);
      const availH = Math.max(80, stage.clientHeight - 12);
      const maxW = Math.min(availW, 430);
      const maxH = Math.min(availH, 540);

      let aspect = 0.72;
      if (this.activeLevel) {
        const geo = this.getBoardGeometry(this.activeLevel);
        aspect = geo.boardW / Math.max(1, geo.boardH);
      }

      let frameW = maxW;
      let frameH = frameW / aspect;
      if (frameH > maxH) {
        frameH = maxH;
        frameW = frameH * aspect;
      }

      const wPx = `${Math.floor(frameW)}px`;
      const hPx = `${Math.floor(frameH)}px`;
      if (frame.style.width !== wPx) frame.style.width = wPx;
      if (frame.style.height !== hPx) frame.style.height = hPx;
    }

    syncSoundIcon() {
      if (this.els.soundBtn) {
        this.els.soundBtn.textContent = global.SoundFX.enabled ? '🔊' : '🔇';
      }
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
      const text = String(this.state.coins);
      if (this.els.homeCoins) this.els.homeCoins.textContent = text;
      if (this.els.levelsCoins) this.els.levelsCoins.textContent = text;
      if (this.els.hudCoins) this.els.hudCoins.textContent = text;
    }

    goToHome() {
      this._levelRunToken += 1;
      this.activeSlideCount = 0;
      this.completingLevel = false;
      this.currentView = 'home';
      this.els.playScreen.classList.add('hidden');
      this.els.levelsScreen.classList.add('hidden');
      this.els.homeScreen.classList.remove('hidden');
      this.renderHome();
      global.AdManager.mountBanner(true);
      global.AdManager.setNativeAdMenuVisible(true);
    }

    goToLevels() {
      this._levelRunToken += 1;
      this.activeSlideCount = 0;
      this.completingLevel = false;
      this.currentView = 'levels';
      this.els.playScreen.classList.add('hidden');
      this.els.homeScreen.classList.add('hidden');
      this.els.levelsScreen.classList.remove('hidden');
      this.renderLevelsScreen();
      global.AdManager.mountBanner(true);
      global.AdManager.setNativeAdMenuVisible(false);
    }

    renderHome() {
      this.updateCoinDisplays();
      if (this.els.dailyBadgeDot) {
        this.els.dailyBadgeDot.classList.toggle('hidden', !this.hasDailyRewardAvailable());
      }

      const unlockedId = this.getUnlockedLevelId();
      const completedCount = Object.keys(this.state.completed).length;
      const currentIsHard = global.isHardLevel ? global.isHardLevel(unlockedId) : true;

      if (this.els.homeTotalScore) {
        this.els.homeTotalScore.textContent = (this.state.totalScore || 0).toLocaleString();
      }
      if (this.els.homeCompletedCount) {
        this.els.homeCompletedCount.textContent = completedCount.toLocaleString();
      }
      if (this.els.homeCurrentLvl) {
        this.els.homeCurrentLvl.textContent = unlockedId.toLocaleString();
      }
      if (this.els.homeTotalLevels) {
        this.els.homeTotalLevels.textContent = this.totalLevels.toLocaleString();
      }
      if (this.els.homePlaySub) {
        this.els.homePlaySub.textContent = `Level ${unlockedId.toLocaleString()} · ${currentIsHard ? 'Hard' : 'Easy'}`;
      }
      if (this.els.homeStreakPill) {
        const streakDay = (this.state.dailyStreak || 0) + (this.hasDailyRewardAvailable() ? 1 : 0);
        this.els.homeStreakPill.textContent = `🔥 Day ${Math.max(1, streakDay)}`;
      }
      if (this.els.homeDailyStatus) {
        const dailyCleared = this.getDailyChallengeProgressToday();
        const dailyBoardDone = !this.hasDailyBoardAvailable();
        this.els.homeDailyStatus.textContent = dailyBoardDone
          ? `Daily Puzzle cleared! Today's progress: ${dailyCleared}/3 levels.`
          : `Daily Puzzle ready (+150 🪙) · Today: ${dailyCleared}/3 levels`;
      }
    }

    renderLevelsScreen() {
      this.updateCoinDisplays();
      const unlockedId = this.getUnlockedLevelId();
      const currentPage = Math.max(1, Math.min(this.totalPages, this.currentPage || 1));
      this.currentPage = currentPage;

      const startId = (currentPage - 1) * LEVELS_PER_PAGE + 1;
      const endId = Math.min(this.totalLevels, startId + LEVELS_PER_PAGE - 1);
      this.els.levelsPageLabel.textContent = `Page ${currentPage} / ${this.totalPages} (${startId.toLocaleString()}–${endId.toLocaleString()})`;
      this.els.levelsPrevBtn.disabled = currentPage <= 1;
      this.els.levelsNextBtn.disabled = currentPage >= this.totalPages;

      const frag = document.createDocumentFragment();

      for (let id = startId; id <= endId; id++) {
        const lvl = global.getLevelSummary(id);
        const isUnlocked = lvl.id <= unlockedId;
        const isCurrent = lvl.id === unlockedId;
        const record = this.state.completed[lvl.id];
        const isCompleted = Boolean(record);
        const starsCount = record ? record.stars : 0;

        const diffClass = lvl.isHard ? 'hard' : 'easy';
        const diffLabel = lvl.isBoss ? 'BOSS' : lvl.isHard ? 'HARD' : 'EASY';

        const card = document.createElement('button');
        card.type = 'button';
        card.className = `level-card ${lvl.isHard ? 'hard-card' : 'easy-card'} ${!isUnlocked ? 'locked' : ''} ${isCurrent ? 'current-card' : ''} ${lvl.isBoss ? 'boss-card' : ''}`;
        card.innerHTML = `
          <div class="level-card-top">
            <span class="level-num">Lvl ${lvl.id}</span>
            <span class="level-diff-pill ${lvl.isBoss ? 'boss' : diffClass}">${diffLabel}</span>
          </div>
          <div class="level-card-mid">
            <div class="level-card-status">
              ${isCompleted ? '<span class="level-done-chip">✓ Done</span>' : isUnlocked ? `+${lvl.coinReward} 🪙` : '🔒 Locked'}
            </div>
            ${this.renderMiniMaskSvg(lvl.activeMask, lvl.isHard)}
          </div>
          <div class="level-stars-row">
            ${starIconSvg('#EF4444', starsCount >= 1 ? 'lit' : '')}
            ${starIconSvg('#FACC15', starsCount >= 2 ? 'lit' : '')}
            ${starIconSvg('#38BDF8', starsCount >= 3 ? 'lit' : '')}
          </div>
        `;

        card.addEventListener('click', () => {
          if (isUnlocked) {
            this.startLevel(lvl.id);
          } else {
            this.showToast(`Complete Level ${lvl.id - 1} to unlock!`);
          }
        });

        frag.appendChild(card);
      }

      this.els.levelsGrid.innerHTML = '';
      this.els.levelsGrid.appendChild(frag);
    }

    renderMiniMaskSvg(mask, isHard) {
      const rows = mask.length;
      const cols = mask[0].length;
      const step = Math.max(1, Math.floor(Math.max(rows, cols) / 14));
      const cell = 3;
      let drawCols = 0;
      let drawRows = 0;
      let rects = '';
      const fill = isHard ? '#FDA4AF' : '#7DD3FC';
      for (let r = 0, rr = 0; r < rows; r += step, rr++) {
        drawRows = rr + 1;
        for (let c = 0, cc = 0; c < cols; c += step, cc++) {
          if (cc + 1 > drawCols) drawCols = cc + 1;
          if (mask[r][c]) {
            rects += `<rect x="${cc * cell}" y="${rr * cell}" width="${cell - 0.4}" height="${cell - 0.4}" rx="0.6" fill="${fill}" opacity="0.88"/>`;
          }
        }
      }
      const w = Math.max(6, drawCols * cell);
      const h = Math.max(6, drawRows * cell);
      return `<svg class="level-mini-svg" viewBox="0 0 ${w} ${h}" aria-hidden="true">${rects}</svg>`;
    }

    startDailyChallenge() {
      const todayKey = this.getTodayKey();
      const blueprint = global.getDailyChallengeLevel(todayKey);
      this._beginBlueprintRun(blueprint);
    }

    startLevel(levelId) {
      const blueprint = global.getLevel(levelId);
      this._beginBlueprintRun(blueprint);
    }

    _beginBlueprintRun(blueprint) {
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
      this.movesUsed = 0;
      this.combo = 0;
      this.score = 0;
      this.starsAwarded = [false, false, false];
      this.lastPoppedStarIdx = -1;
      this.completingLevel = false;
      this.hintArrowId = null;
      this.animatingIds.clear();

      if (this.els.boardFxLayer) {
        this.els.boardFxLayer.innerHTML = '';
      }

      this.currentView = 'play';
      this.els.homeScreen.classList.add('hidden');
      this.els.levelsScreen.classList.add('hidden');
      this.els.playScreen.classList.remove('hidden');

      const isHard = Boolean(blueprint.isHard);
      const shapeEmoji = blueprint.shapeEmoji || (isHard ? '🔥' : '➤');
      this.els.hudLevelBadge.textContent = blueprint.isDailyChallenge
        ? '🌟 DAILY'
        : `${shapeEmoji} LVL ${blueprint.id.toLocaleString()}`;
      this.els.hudLevelBadge.classList.toggle('hard-badge', isHard);
      if (this.els.hudDifficultyBadge) {
        this.els.hudDifficultyBadge.textContent = blueprint.isDailyChallenge
          ? 'ARROW PUZZLE · DAILY'
          : `ARROW PUZZLE · ${isHard ? 'HARD' : 'EASY'}`;
        this.els.hudDifficultyBadge.classList.toggle('hard', isHard);
      }
      if (this.els.boardShapeEmoji) {
        this.els.boardShapeEmoji.textContent = shapeEmoji;
      }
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
      const maxLives = this.activeLevel ? this.activeLevel.lives : 3;
      if (maxLives <= 3) {
        let hearts = '';
        for (let i = 0; i < maxLives; i++) {
          hearts += i < this.lives ? '❤️' : '🤍';
        }
        this.els.hudLives.textContent = hearts;
      } else {
        this.els.hudLives.textContent = `❤️ ${this.lives}`;
      }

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

      if (this.els.boardClearedCount) {
        const cleared = this.activeLevel
          ? this.activeLevel.arrows.length - this.remainingArrows.length
          : 0;
        this.els.boardClearedCount.textContent = String(cleared);
      }

      const star1 = pct >= 35;
      const star2 = pct >= 70;
      const star3 = pct >= 100;

      this.els.hudStars.innerHTML = `
        ${starIconSvg('#EF4444', star1 ? 'lit' : '', this.lastPoppedStarIdx === 0 ? 'star-pop' : '')}
        ${starIconSvg('#FACC15', star2 ? 'lit' : '', this.lastPoppedStarIdx === 1 ? 'star-pop' : '')}
        ${starIconSvg('#38BDF8', star3 ? 'lit' : '', this.lastPoppedStarIdx === 2 ? 'star-pop' : '')}
      `;
      this.lastPoppedStarIdx = -1;
    }

    getBoardGeometry(lvl) {
      let minR = lvl.rows - 1;
      let maxR = 0;
      let minC = lvl.cols - 1;
      let maxC = 0;
      let hasCells = false;

      for (const a of lvl.arrows) {
        for (const p of a.cells) {
          hasCells = true;
          if (p.r < minR) minR = p.r;
          if (p.r > maxR) maxR = p.r;
          if (p.c < minC) minC = p.c;
          if (p.c > maxC) maxC = p.c;
        }
      }

      if (!hasCells) {
        minR = 0;
        maxR = Math.max(0, lvl.rows - 1);
        minC = 0;
        maxC = Math.max(0, lvl.cols - 1);
      }

      const spanCols = Math.max(1, maxC - minC + 1);
      const spanRows = Math.max(1, maxR - minR + 1);
      const maxSpan = Math.max(spanCols, spanRows);
      const isUltraDense = maxSpan >= 36;
      const isDense = maxSpan >= 24;
      const isMediumDense = maxSpan >= 16;

      const cellSize = isUltraDense ? 11 : isDense ? 14 : isMediumDense ? 17 : 20;
      const pad = isUltraDense ? 6 : isDense ? 8 : isMediumDense ? 10 : 12;
      const effectiveCols = isMediumDense ? spanCols : Math.max(10, spanCols);
      const effectiveRows = isMediumDense ? spanRows : Math.max(14, spanRows);
      const contentW = spanCols * cellSize;
      const contentH = spanRows * cellSize;
      const boardW = effectiveCols * cellSize + pad * 2;
      const boardH = effectiveRows * cellSize + pad * 2;
      const offsetX = (boardW - contentW) / 2 - minC * cellSize;
      const offsetY = (boardH - contentH) / 2 - minR * cellSize;

      return {
        cellSize,
        pad,
        boardW,
        boardH,
        offsetX,
        offsetY,
        minR,
        maxR,
        minC,
        maxC,
        isDense,
        strokeWidth: isUltraDense ? 1.15 : isDense ? 1.35 : isMediumDense ? 1.55 : 1.8,
        cornerR: isUltraDense ? 0.9 : isDense ? 1.1 : isMediumDense ? 1.3 : 1.5,
        endOffset: isUltraDense ? 1.0 : isDense ? 1.2 : isMediumDense ? 1.35 : 1.5,
        headPoints: isUltraDense
          ? '3.3,0 -1.4,-2.0 -1.4,2.0'
          : isDense
          ? '4.0,0 -1.7,-2.4 -1.7,2.4'
          : isMediumDense
          ? '4.4,0 -1.8,-2.7 -1.8,2.7'
          : '4.8,0 -2.0,-3.0 -2.0,3.0',
        hitStroke: isUltraDense ? 11 : isDense ? 13 : isMediumDense ? 15 : 17,
        hitR: isUltraDense ? 5.5 : isDense ? 6.5 : isMediumDense ? 7.5 : 8.5,
        haloStroke: isUltraDense ? 3.6 : isDense ? 4.2 : isMediumDense ? 4.8 : 5.5,
      };
    }

    renderBoard() {
      const lvl = this.activeLevel;
      const svg = this.els.mazeSvg;
      const geo = this.getBoardGeometry(lvl);
      svg.setAttribute('viewBox', `0 0 ${geo.boardW} ${geo.boardH}`);
      svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

      let html = '';
      for (const arrow of this.remainingArrows) {
        const style = COLOR_STYLES[arrow.color] || COLOR_STYLES.ink;
        const isHint = this.hintArrowId === arrow.id;
        html += this.buildArrowSvg(arrow, style, geo, isHint);
      }

      svg.innerHTML = html;

      svg.querySelectorAll('[data-arrow-id]').forEach((el) => {
        el.addEventListener('click', () => {
          const id = el.getAttribute('data-arrow-id');
          this.handleArrowTap(id, el);
        });
      });
    }

    buildWindingPathD(centers, arrow, geo) {
      if (centers.length === 0) return '';
      const endOff = geo ? geo.endOffset : 1.5;
      if (centers.length === 1) {
        const p = centers[0];
        return `M ${(p.x - arrow.dc * 3.8).toFixed(1)} ${(p.y - arrow.dr * 3.8).toFixed(1)} L ${(p.x - arrow.dc * endOff).toFixed(1)} ${(p.y - arrow.dr * endOff).toFixed(1)}`;
      }

      const r = geo ? geo.cornerR : 1.5;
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

        const cr = Math.min(r, len1 * 0.4, len2 * 0.4);
        const ex = curr.x - ux1 * cr;
        const ey = curr.y - uy1 * cr;
        const fx = curr.x + ux2 * cr;
        const fy = curr.y + uy2 * cr;
        d += ` L ${ex.toFixed(1)} ${ey.toFixed(1)} Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${fx.toFixed(1)} ${fy.toFixed(1)}`;
      }

      const last = centers[centers.length - 1];
      const endX = last.x - arrow.dc * endOff;
      const endY = last.y - arrow.dr * endOff;
      d += ` L ${endX.toFixed(1)} ${endY.toFixed(1)}`;
      return d;
    }

    buildArrowSvg(arrow, style, geo, isHint) {
      const centers = arrow.cells.map((p) => ({
        x: geo.offsetX + p.c * geo.cellSize + geo.cellSize / 2,
        y: geo.offsetY + p.r * geo.cellSize + geo.cellSize / 2,
      }));

      const headCenter = {
        x: geo.offsetX + arrow.head.c * geo.cellSize + geo.cellSize / 2,
        y: geo.offsetY + arrow.head.r * geo.cellSize + geo.cellSize / 2,
      };

      const pathD = this.buildWindingPathD(centers, arrow, geo);

      let angleDeg = 0;
      if (arrow.dir === 'RIGHT') angleDeg = 0;
      else if (arrow.dir === 'DOWN') angleDeg = 90;
      else if (arrow.dir === 'LEFT') angleDeg = 180;
      else if (arrow.dir === 'UP') angleDeg = -90;

      const hintAura = isHint
        ? `<path class="arrow-hint-aura" d="${pathD}" fill="none" stroke="rgba(251,191,36,0.48)" stroke-width="${geo.haloStroke}" stroke-linecap="round" stroke-linejoin="round"/>`
        : '';

      const bodyMarkup = `
        <path class="arrow-stroke" d="${pathD}" fill="none" stroke="${style.stroke}" stroke-width="${geo.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>
      `;

      const arrowHead = `
        <g class="arrow-head-group" transform="translate(${headCenter.x.toFixed(1)}, ${headCenter.y.toFixed(1)}) rotate(${angleDeg})">
          <polygon class="arrow-head-poly" points="${geo.headPoints}" fill="${style.stroke}" stroke="${style.stroke}" stroke-width="0.4" stroke-linejoin="round"/>
        </g>
      `;

      const hitTarget = `
        <path class="arrow-hit" d="${pathD}" fill="none" stroke="transparent" stroke-width="${geo.hitStroke}" stroke-linecap="round" stroke-linejoin="round"/>
        <circle class="arrow-hit" cx="${headCenter.x.toFixed(1)}" cy="${headCenter.y.toFixed(1)}" r="${geo.hitR}" fill="transparent"/>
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

    spawnTapRipple(arrow, isClear) {
      const fxLayer = this.els.boardFxLayer;
      if (!fxLayer || !this.activeLevel) return;
      const geo = this.getBoardGeometry(this.activeLevel);
      const xPct = ((geo.offsetX + arrow.head.c * geo.cellSize + geo.cellSize / 2) / geo.boardW) * 100;
      const yPct = ((geo.offsetY + arrow.head.r * geo.cellSize + geo.cellSize / 2) / geo.boardH) * 100;
      const dot = document.createElement('div');
      dot.className = 'tap-ripple';
      dot.style.left = `${xPct.toFixed(1)}%`;
      dot.style.top = `${yPct.toFixed(1)}%`;
      if (!isClear) {
        dot.style.borderColor = '#ef4444';
        dot.style.background = 'rgba(239, 68, 68, 0.25)';
      }
      fxLayer.appendChild(dot);
      setTimeout(() => dot.remove(), 460);
    }

    spawnWinConfetti() {
      const fxLayer = this.els.boardFxLayer;
      if (!fxLayer) return;
      const colors = ['#38BDF8', '#A855F7', '#FBBF24', '#10B981', '#F43F5E'];
      for (let i = 0; i < 18; i++) {
        const piece = document.createElement('div');
        piece.className = 'confetti-dot';
        const angle = (i / 18) * Math.PI * 2;
        const dist = 60 + (i % 4) * 32;
        piece.style.left = '50%';
        piece.style.top = '50%';
        piece.style.backgroundColor = colors[i % colors.length];
        piece.style.setProperty('--tx', `${(Math.cos(angle) * dist).toFixed(0)}px`);
        piece.style.setProperty('--ty', `${(Math.sin(angle) * dist).toFixed(0)}px`);
        fxLayer.appendChild(piece);
        setTimeout(() => piece.remove(), 950);
      }
    }

    handleArrowTap(arrowId, domEl) {
      if (this.animatingIds.has(arrowId) || this.lives <= 0) return;
      const idx = this.remainingArrows.findIndex((a) => a.id === arrowId);
      if (idx === -1) return;
      const arrow = this.remainingArrows[idx];
      this.movesUsed += 1;

      const clear = global.isArrowClear(
        arrow,
        this.remainingArrows,
        this.activeLevel.rows,
        this.activeLevel.cols
      );

      this.spawnTapRipple(arrow, clear);

      if (clear) {
        this.clearArrowWithAnimation(arrow, domEl, false);
      } else {
        global.SoundFX.playBlocked();
        if (domEl) {
          domEl.style.setProperty('--nx', `${arrow.dc * 12}px`);
          domEl.style.setProperty('--ny', `${arrow.dr * 12}px`);
          domEl.classList.remove('blocked');
          void domEl.offsetWidth;
          domEl.classList.add('blocked');
          setTimeout(() => {
            if (domEl.isConnected) domEl.classList.remove('blocked');
          }, 420);
        }

        this.combo = 0;
        this.mistakes += 1;
        this.lives = Math.max(0, this.lives - 1);
        this.history.push({ type: 'mistake' });

        if (this.els.hudLives) {
          this.els.hudLives.classList.remove('pulse');
          void this.els.hudLives.offsetWidth;
          this.els.hudLives.classList.add('pulse');
        }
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

      const removeIdx = this.remainingArrows.findIndex((a) => a.id === arrow.id);
      if (removeIdx !== -1) {
        const [removed] = this.remainingArrows.splice(removeIdx, 1);
        this.history.push({ type: 'clear', arrow: removed, points: pointsEarned });
      }

      const newPct = this.getCompletionPct();
      const milestones = [
        { pct: 35, idx: 0, bonus: 5, label: 'Red Star' },
        { pct: 70, idx: 1, bonus: 5, label: 'Yellow Star' },
        { pct: 100, idx: 2, bonus: 10, label: 'Blue Star' },
      ];
      for (const m of milestones) {
        if (prevPct < m.pct && newPct >= m.pct && !this.starsAwarded[m.idx]) {
          this.starsAwarded[m.idx] = true;
          this.lastPoppedStarIdx = m.idx;
          this.state.coins += m.bonus;
          this.saveState();
          this.updateCoinDisplays();
          global.SoundFX.playStarLit(m.idx);
          this.showToast(`★ ${m.label} collected! +${m.bonus} Coins`);
        }
      }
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
      const geo = this.getBoardGeometry(lvl);
      const centers = arrow.cells.map((p) => ({
        x: geo.offsetX + p.c * geo.cellSize + geo.cellSize / 2,
        y: geo.offsetY + p.r * geo.cellSize + geo.cellSize / 2,
      }));
      const headCenter = {
        x: geo.offsetX + arrow.head.c * geo.cellSize + geo.cellSize / 2,
        y: geo.offsetY + arrow.head.r * geo.cellSize + geo.cellSize / 2,
      };
      let angleDeg = 0;
      if (arrow.dir === 'RIGHT') angleDeg = 0;
      else if (arrow.dir === 'DOWN') angleDeg = 90;
      else if (arrow.dir === 'LEFT') angleDeg = 180;
      else if (arrow.dir === 'UP') angleDeg = -90;

      const bodyD = this.buildWindingPathD(centers, arrow, geo);
      const exitDist = Math.max(lvl.cols, lvl.rows) * geo.cellSize + 80;
      const exitX = headCenter.x + arrow.dc * exitDist;
      const exitY = headCenter.y + arrow.dr * exitDist;
      const fullRunD = `${bodyD} L ${exitX.toFixed(1)} ${exitY.toFixed(1)}`;

      const origLen = Math.max(8, strokePath.getTotalLength());
      strokePath.setAttribute('d', fullRunD);
      const fullLen = Math.max(origLen + 20, strokePath.getTotalLength());
      strokePath.style.strokeDasharray = `${origLen} ${fullLen + 140}`;
      strokePath.style.strokeDashoffset = '0';

      const totalTravel = origLen + exitDist * 0.72;
      const durationMs = 280;
      const startTime = performance.now();
      this.activeSlideCount += 1;

      const step = (now) => {
        if (this._levelRunToken !== runToken || !domEl.isConnected) {
          this.animatingIds.delete(arrow.id);
          return;
        }
        const t = Math.min(1, (now - startTime) / durationMs);
        const ease = t * t * (0.45 + 0.55 * t);
        const travel = ease * totalTravel;
        strokePath.style.strokeDashoffset = `${(-travel).toFixed(1)}`;

        const headDist = Math.min(fullLen - 0.5, origLen + travel);
        const pt = strokePath.getPointAtLength(headDist);
        const hx = pt.x + arrow.dc * geo.endOffset;
        const hy = pt.y + arrow.dr * geo.endOffset;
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

    computeEarnedStars(lvl) {
      const totalArrows = Math.max(1, lvl.arrows.length);
      const efficiency = totalArrows / Math.max(totalArrows, this.movesUsed || totalArrows);
      if (this.mistakes === 0 && efficiency >= 0.92) {
        return 3;
      }
      if (this.mistakes <= (lvl.isHard ? 2 : 1) && efficiency >= 0.7) {
        return 2;
      }
      return 1;
    }

    async onLevelComplete() {
      if (this.completingLevel) return;
      this.completingLevel = true;
      global.SoundFX.playWin();
      this.spawnWinConfetti();

      const lvl = this.activeLevel;
      const todayKey = this.getTodayKey();
      const lifeBonus = this.lives * 50;
      const finalScore = this.score + lifeBonus;
      this.score = finalScore;
      this.updateHudStats();

      const stars = this.computeEarnedStars(lvl);
      let earned = lvl.coinReward;

      if (lvl.isDailyChallenge) {
        if (this.state.dailyBoardDateCompleted === todayKey) {
          earned = 40; // Replay coin bonus if already cleared today
        } else {
          this.state.dailyBoardDateCompleted = todayKey;
        }
        this.state.totalScore = (this.state.totalScore || 0) + finalScore;
      } else {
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
      }

      if (this.state.dailyChallengeDate !== todayKey) {
        this.state.dailyChallengeDate = todayKey;
        this.state.dailyChallengeProgress = 0;
      }
      this.state.dailyChallengeProgress = Math.min(3, (this.state.dailyChallengeProgress || 0) + 1);

      this.state.coins += earned;
      this.saveState();
      this.updateCoinDisplays();
      global.AdManager.recordLevelCompleted();

      await global.AdManager.maybeShowInterstitialBetweenLevels();

      const surpassed = Math.min(99, Math.max(76, 97 - this.mistakes * 4));
      this.openWinModal(lvl, stars, surpassed, earned, finalScore);
    }

    openWinModal(lvl, stars, surpassed, earned, finalScore) {
      let doubled = false;
      const isDaily = Boolean(lvl.isDailyChallenge);
      const isHard = Boolean(lvl.isHard);
      const hasNext = !isDaily && lvl.id < this.totalLevels;
      const pillLabel = isDaily
        ? '🌟 DAILY CHALLENGE'
        : `${isHard ? '🔥 HARD' : '❄️ EASY'} · LEVEL ${lvl.id.toLocaleString()} / ${this.totalLevels.toLocaleString()}`;

      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop';
      wrap.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-pill">${pillLabel}</div>
          <h2 class="modal-title">🎉 Level Completed!</h2>
          <div class="win-stars-display">
            ${starIconSvg('#EF4444', stars >= 1 ? 'lit star-pop' : '')}
            ${starIconSvg('#FACC15', stars >= 2 ? 'lit star-pop' : '')}
            ${starIconSvg('#38BDF8', stars >= 3 ? 'lit star-pop' : '')}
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
            <button type="button" class="btn ${isHard ? 'btn-red' : 'btn-primary'}" data-next-level>
              ${isDaily ? '▶ Play Main Level' : hasNext ? 'Next Level →' : '🏆 All 10,000 Complete!'}
            </button>
            <button type="button" class="btn btn-secondary" data-back-home>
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
        if (isDaily) {
          this.startLevel(this.getUnlockedLevelId());
        } else if (hasNext) {
          this.startLevel(lvl.id + 1);
        } else {
          this.goToHome();
        }
      });

      wrap.querySelector('[data-back-home]').addEventListener('click', () => {
        wrap.remove();
        this.goToHome();
      });

      this.els.modalRoot.appendChild(wrap);
    }

    openOutOfLivesModal() {
      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop';
      wrap.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-pill">ARROW PUZZLE: TAP PUZZLE GAMES · GAME OVER</div>
          <h2 class="modal-title">Out of Lives! ❤️</h2>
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
            <button type="button" class="btn btn-secondary" data-exit-home>
              🏠 Back to Home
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
        if (this.activeLevel && this.activeLevel.isDailyChallenge) {
          this.startDailyChallenge();
        } else if (this.activeLevel) {
          this.startLevel(this.activeLevel.id);
        }
      });

      wrap.querySelector('[data-exit-home]').addEventListener('click', () => {
        cleanupClose();
        this.goToHome();
      });
    }

    openCoinModal() {
      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop';
      wrap.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-pill">ARROW PUZZLE TREASURY</div>
          <h2 class="modal-title" data-modal-coins>🪙 ${this.state.coins} Coins</h2>
          <p class="modal-desc">
            Earn free coins by watching a rewarded video ad or clearing Arrow Puzzle levels!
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
            <path d="M100,100 L${x1},${y1} A96,96 0 0,1 ${x2},${y2} Z" fill="${sliceColors[i]}" stroke="#0B1730" stroke-width="2"/>
            <text x="${tx}" y="${ty}" fill="#FFFFFF" font-size="13" font-weight="900" text-anchor="middle" dominant-baseline="middle" transform="rotate(${midDeg + 90}, ${tx}, ${ty})">+${amt}</text>
          `;
        })
        .join('');

      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop';
      wrap.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-pill">ARROW PUZZLE PRIZE WHEEL</div>
          <h2 class="modal-title">🎁 Spin Wheel</h2>
          <div class="wheel-wrap">
            <div class="wheel-pointer" aria-hidden="true"></div>
            <svg class="wheel-svg" viewBox="0 0 200 200" data-wheel-svg>
              ${slicesMarkup}
              <circle cx="100" cy="100" r="18" fill="#0B1730" stroke="#FDE047" stroke-width="3"/>
              <text x="100" y="101" fill="#FDE047" font-size="12" font-weight="900" text-anchor="middle" dominant-baseline="middle">➤</text>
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
          actionBtn.innerHTML = '✨ Spinning...';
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

    openPauseModal() {
      if (!this.activeLevel || this.currentView !== 'play') return;
      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop';
      wrap.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-pill">ARROW PUZZLE: TAP PUZZLE GAMES</div>
          <h2 class="modal-title">⏸ ${this.activeLevel.name}</h2>
          <p class="modal-desc">
            ${this.activeLevel.isDailyChallenge ? 'Daily Challenge Puzzle' : `${this.activeLevel.isHard ? '🔥 Hard' : '❄️ Easy'} · Level ${this.activeLevel.id.toLocaleString()}`}
          </p>
          <div class="modal-actions-col">
            <button type="button" class="btn btn-primary" data-pause-resume>▶ Resume Game</button>
            <button type="button" class="btn btn-secondary" data-pause-restart>↻ Restart Level</button>
            <button type="button" class="btn btn-secondary" data-pause-settings>⚙️ Settings</button>
            <button type="button" class="btn btn-secondary" data-pause-home>🏠 Back to Home</button>
          </div>
        </div>
      `;

      wrap.querySelector('[data-pause-resume]').addEventListener('click', () => wrap.remove());
      wrap.querySelector('[data-pause-restart]').addEventListener('click', () => {
        wrap.remove();
        if (this.activeLevel.isDailyChallenge) {
          this.startDailyChallenge();
        } else {
          this.startLevel(this.activeLevel.id);
        }
      });
      wrap.querySelector('[data-pause-settings]').addEventListener('click', () => {
        wrap.remove();
        this.openSettingsModal();
      });
      wrap.querySelector('[data-pause-home]').addEventListener('click', () => {
        wrap.remove();
        this.goToHome();
      });

      this.els.modalRoot.appendChild(wrap);
    }

    openSettingsModal() {
      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop';
      wrap.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-pill">ARROW PUZZLE: TAP PUZZLE GAMES</div>
          <h2 class="modal-title">⚙️ Settings</h2>
          <div class="settings-list">
            <div class="setting-row">
              <div>
                <div class="setting-label">🎵 Background Music</div>
                <div class="setting-sub">Ambient puzzle soundtrack</div>
              </div>
              <button type="button" class="toggle-pill ${global.SoundFX.musicEnabled ? 'on' : 'off'}" data-toggle-bgm>
                ${global.SoundFX.musicEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div class="setting-row">
              <div>
                <div class="setting-label">🔊 Sound Effects</div>
                <div class="setting-sub">Tap, combo, and win audio</div>
              </div>
              <button type="button" class="toggle-pill ${global.SoundFX.enabled ? 'on' : 'off'}" data-toggle-sfx>
                ${global.SoundFX.enabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div class="setting-row">
              <div>
                <div class="setting-label">📳 Vibration</div>
                <div class="setting-sub">Haptic feedback on taps</div>
              </div>
              <button type="button" class="toggle-pill ${global.SoundFX.vibrationEnabled ? 'on' : 'off'}" data-toggle-vib>
                ${global.SoundFX.vibrationEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
          <div class="modal-actions-col">
            <button type="button" class="btn btn-secondary" data-open-privacy>📜 Privacy Policy</button>
            <button type="button" class="btn btn-red" data-open-reset>🗑️ Reset Progress</button>
            <button type="button" class="btn btn-primary" data-close-settings>Done</button>
          </div>
        </div>
      `;

      const updatePill = (btn, active) => {
        btn.classList.toggle('on', active);
        btn.classList.toggle('off', !active);
        btn.textContent = active ? 'ON' : 'OFF';
      };

      const bgmBtn = wrap.querySelector('[data-toggle-bgm]');
      bgmBtn.addEventListener('click', () => {
        global.SoundFX.setMusicEnabled(!global.SoundFX.musicEnabled);
        updatePill(bgmBtn, global.SoundFX.musicEnabled);
      });

      const sfxBtn = wrap.querySelector('[data-toggle-sfx]');
      sfxBtn.addEventListener('click', () => {
        global.SoundFX.setEnabled(!global.SoundFX.enabled);
        this.syncSoundIcon();
        updatePill(sfxBtn, global.SoundFX.enabled);
      });

      const vibBtn = wrap.querySelector('[data-toggle-vib]');
      vibBtn.addEventListener('click', () => {
        const next = !global.SoundFX.vibrationEnabled;
        global.SoundFX.setVibrationEnabled(next);
        if (next) global.SoundFX.vibrate(20);
        updatePill(vibBtn, next);
      });

      wrap.querySelector('[data-open-privacy]').addEventListener('click', () => {
        wrap.remove();
        this.openPrivacyModal();
      });

      wrap.querySelector('[data-open-reset]').addEventListener('click', () => {
        wrap.remove();
        this.openResetConfirmModal();
      });

      wrap.querySelector('[data-close-settings]').addEventListener('click', () => wrap.remove());
      this.els.modalRoot.appendChild(wrap);
    }

    openResetConfirmModal() {
      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop';
      wrap.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-pill">CONFIRM RESET</div>
          <h2 class="modal-title">Reset All Progress?</h2>
          <p class="modal-desc">
            This will erase your unlocked levels, stars, total score, daily streak, and coin balance. This action cannot be undone.
          </p>
          <div class="modal-actions-row">
            <button type="button" class="btn btn-secondary" data-reset-cancel>Cancel</button>
            <button type="button" class="btn btn-red" data-reset-confirm>Reset</button>
          </div>
        </div>
      `;

      wrap.querySelector('[data-reset-cancel]').addEventListener('click', () => wrap.remove());
      wrap.querySelector('[data-reset-confirm]').addEventListener('click', () => {
        wrap.remove();
        this.resetAllProgress();
        if (this.currentView === 'play') {
          this.goToHome();
        }
      });

      this.els.modalRoot.appendChild(wrap);
    }

    openPrivacyModal() {
      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop';
      wrap.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-pill">ARROW PUZZLE: TAP PUZZLE GAMES</div>
          <h2 class="modal-title">📜 Privacy Policy</h2>
          <div class="privacy-scroll">
            <p><strong>Local Progress Storage:</strong> Arrow Puzzle: Tap Puzzle Games stores your level progress, stars, score, coins, and audio preferences locally on your device.</p>
            <p><strong>Advertising Services:</strong> This application integrates Google Mobile Ads (AdMob) to serve banner, interstitial, rewarded, native, and app-open ads. Google AdMob may process device identifiers and ad interaction data in accordance with Google’s Privacy Policy.</p>
            <p><strong>Controls:</strong> You can manage sound, music, and vibration preferences or reset your saved puzzle progress anytime from Settings.</p>
          </div>
          <button type="button" class="btn btn-primary" data-privacy-close>Close</button>
        </div>
      `;
      wrap.querySelector('[data-privacy-close]').addEventListener('click', () => wrap.remove());
      this.els.modalRoot.appendChild(wrap);
    }

    openDailyModal() {
      const todayKey = this.getTodayKey();
      const canClaim = this.state.lastDailyClaimDate !== todayKey;
      const streakIdx = Math.min(
        DAILY_REWARDS.length - 1,
        Math.max(0, this.state.dailyStreak % DAILY_REWARDS.length)
      );
      const todayReward = DAILY_REWARDS[streakIdx];

      const daysMarkup = DAILY_REWARDS.map((amt, i) => {
        const claimed = i < streakIdx || (!canClaim && i === streakIdx);
        const isToday = canClaim && i === streakIdx;
        return `
          <div class="daily-day-card ${claimed ? 'claimed' : ''} ${isToday ? 'today' : ''}">
            <span class="daily-day-num">Day ${i + 1}</span>
            <span aria-hidden="true">${claimed ? '✅' : isToday ? '🎁' : '🪙'}</span>
            <span class="daily-day-amt">+${amt}</span>
          </div>
        `;
      }).join('');

      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop';
      wrap.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-pill">ARROW PUZZLE · DAILY REWARDS</div>
          <h2 class="modal-title">🎁 Day ${streakIdx + 1} Reward</h2>
          <p class="modal-desc">
            ${canClaim ? `Claim your daily +${todayReward} coins bonus!` : 'Today’s reward claimed! Come back tomorrow to continue your streak.'}
          </p>
          <div class="daily-grid">${daysMarkup}</div>
          <div class="modal-actions-col">
            <button type="button" class="btn btn-gold" data-daily-claim ${canClaim ? '' : 'disabled'}>
              ${canClaim ? `🎁 Claim +${todayReward} Coins` : '✓ Claimed Today'}
            </button>
            <button type="button" class="btn btn-secondary" data-daily-close>Close</button>
          </div>
        </div>
      `;

      wrap.querySelector('[data-daily-claim]').addEventListener('click', () => {
        if (!this.hasDailyRewardAvailable()) return;
        this.state.coins += todayReward;
        this.state.lastDailyClaimDate = todayKey;
        this.state.dailyStreak = (this.state.dailyStreak || 0) + 1;
        this.saveState();
        this.updateCoinDisplays();
        this.renderHome();
        global.SoundFX.playCoin();
        wrap.remove();
        this.showToast(`Daily Reward claimed: +${todayReward} Coins!`);
      });

      wrap.querySelector('[data-daily-close]').addEventListener('click', () => wrap.remove());
      this.els.modalRoot.appendChild(wrap);
    }

    async promptBoosterPayment(title, cost, adRewardType) {
      const adState = global.AdManager.getRewardedState();
      if (adState.ready) {
        const res = await global.AdManager.showRewardedVideo(adRewardType, title);
        return Boolean(res.rewarded);
      }

      return new Promise((resolve) => {
        const canAfford = this.state.coins >= cost;
        const wrap = document.createElement('div');
        wrap.className = 'modal-backdrop';
        wrap.innerHTML = `
          <div class="modal-card" role="dialog" aria-modal="true">
            <div class="modal-pill">REWARDED AD BOOSTER</div>
            <h2 class="modal-title">${title}</h2>
            <p class="modal-desc">Watch a short rewarded ad to unlock this booster for free!</p>
            <div class="ad-status-note" data-booster-ad-status></div>
            <div class="modal-actions-col">
              <button type="button" class="btn btn-gold" data-pay-ad>
                <span class="btn-spinner"></span> Loading Rewarded Ad...
              </button>
              ${
                canAfford
                  ? `<button type="button" class="btn btn-primary" data-pay-coins>🪙 Or Use ${cost} Coins</button>`
                  : ''
              }
              <button type="button" class="btn btn-secondary" data-pay-cancel>Cancel</button>
            </div>
          </div>
        `;

        const watchBtn = wrap.querySelector('[data-pay-ad]');
        const statusEl = wrap.querySelector('[data-booster-ad-status]');
        let settled = false;
        let inFlight = false;
        global.AdManager.requestRewardedPreload();

        const finish = (val) => {
          if (settled) return;
          settled = true;
          unsubscribe();
          wrap.remove();
          resolve(val);
        };

        const updateWatchBtn = (st) => {
          if (!wrap.isConnected || settled) return;
          if (st.inFlight || inFlight) {
            watchBtn.disabled = true;
            watchBtn.innerHTML = '<span class="btn-spinner"></span> Opening Rewarded Ad...';
            statusEl.textContent = '';
          } else if (st.ready) {
            watchBtn.disabled = false;
            watchBtn.innerHTML = '🎬 Watch Ad (Free)';
            statusEl.textContent = 'Rewarded ad is ready!';
          } else if (!st.online) {
            watchBtn.disabled = true;
            watchBtn.innerHTML = 'Offline · Waiting for Connection';
            statusEl.textContent = 'Connect to the internet to watch a rewarded ad.';
          } else {
            watchBtn.disabled = true;
            watchBtn.innerHTML = '<span class="btn-spinner"></span> Loading Rewarded Ad...';
            statusEl.textContent = st.reason || 'Preloading Google Mobile Ads...';
          }
        };

        const unsubscribe = global.AdManager.subscribeRewardedState(updateWatchBtn);

        watchBtn.addEventListener('click', async () => {
          if (watchBtn.disabled || inFlight) return;
          inFlight = true;
          watchBtn.disabled = true;
          try {
            const res = await global.AdManager.showRewardedVideo(adRewardType, title);
            if (res.rewarded) {
              finish(true);
            }
          } finally {
            inFlight = false;
            if (wrap.isConnected && !settled) {
              updateWatchBtn(global.AdManager.getRewardedState());
            }
          }
        });

        const coinsBtn = wrap.querySelector('[data-pay-coins]');
        if (coinsBtn) {
          coinsBtn.addEventListener('click', () => {
            if (this.state.coins >= cost) {
              this.state.coins -= cost;
              this.saveState();
              this.updateCoinDisplays();
              finish(true);
            } else {
              finish(false);
            }
          });
        }

        wrap.querySelector('[data-pay-cancel]').addEventListener('click', () => finish(false));
        this.els.modalRoot.appendChild(wrap);
      });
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

      const paid = await this.promptBoosterPayment('💡 Hint Booster', BOOSTER_COSTS.hint, 'booster_hint');
      if (paid) {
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

      const paid = await this.promptBoosterPayment('↩️ Undo Move', BOOSTER_COSTS.undo, 'booster_undo');
      if (paid) {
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

      const paid = await this.promptBoosterPayment('❄️ Blast Path', BOOSTER_COSTS.blast, 'booster_blast');
      if (paid) {
        const domEl = this.els.mazeSvg.querySelector(`[data-arrow-id="${target.id}"]`);
        this.clearArrowWithAnimation(target, domEl, true);
        this.showToast('Frost Blast cleared the path!');
      }
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const game = new ArrowPuzzleGame();
    global.ArrowPuzzleGame = game;
    game.init();
  });
})(window);
