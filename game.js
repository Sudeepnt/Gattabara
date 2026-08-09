(function () {
  "use strict";

  const CONFIG = {
    players: {
      human: {
        id: "human",
        name: "You",
        color: "#2a7be8",
        glow: "#86beff",
        startCellId: "4-2",
        startIndex: 8
      },
      bot: {
        id: "bot",
        name: "Bot Bora",
        color: "#d8922e",
        glow: "#f4cb73",
        startCellId: "0-2",
        startIndex: 0
      }
    },
    rolls: [1, 2, 3, 4, 8],
    boardSize: 5,
    pieceCount: 4,
    cellStepMs: 120,
    botThinkMs: [520, 860]
  };

  const PHASES = {
    START: "START",
    WAITING_FOR_ROLL: "WAITING_FOR_ROLL",
    ROLLING: "ROLLING",
    CHOOSING_PAWN: "CHOOSING_PAWN",
    MOVING: "MOVING",
    RESOLVING: "RESOLVING",
    BOT_THINKING: "BOT_THINKING",
    GAME_OVER: "GAME_OVER"
  };

  const BOARD = createBoardModel();
  const QUERY = new URLSearchParams(window.location.search);
  const DEBUG_MODE = QUERY.get("debug") === "true";
  const SELF_TEST_MODE = QUERY.get("selftest") === "true";

  function createBoardModel() {
    const cells = [];
    const safeIds = new Set(["0-2", "2-0", "2-4", "4-2", "2-2"]);

    for (let row = 0; row < 5; row += 1) {
      for (let col = 0; col < 5; col += 1) {
        cells.push({
          id: `${row}-${col}`,
          row,
          col,
          safe: safeIds.has(`${row}-${col}`)
        });
      }
    }

    const outerRing = [
      "0-2", "0-3", "0-4", "1-4", "2-4", "3-4", "4-4", "4-3",
      "4-2", "4-1", "4-0", "3-0", "2-0", "1-0", "0-0", "0-1"
    ];

    const innerRing = [
      "1-2", "1-3", "2-3", "3-3",
      "3-2", "3-1", "2-1", "1-1"
    ];

    const cellById = Object.fromEntries(cells.map((cell) => [cell.id, cell]));

    // The routes are explicit so the board animation matches the intended direction:
    // Blue leaves bottom-center to the right; Bot Bora leaves top-center to the left.
    const humanOuter = [
      "4-2", "4-3", "4-4", "3-4", "2-4", "1-4", "0-4", "0-3",
      "0-2", "0-1", "0-0", "1-0", "2-0", "3-0", "4-0", "4-1"
    ];
    const botOuter = [
      "0-2", "0-1", "0-0", "1-0", "2-0", "3-0", "4-0", "4-1",
      "4-2", "4-3", "4-4", "3-4", "2-4", "1-4", "0-4", "0-3"
    ];
    // Numbered Blue route:
    // 23-24-25-20-15-10-5-4-3-2-1-6-11-16-21-22-17-12-7-8-9-14-19-18-13.
    const humanInner = ["3-1", "2-1", "1-1", "1-2", "1-3", "2-3", "3-3", "3-2"];
    // Bora follows the same route rotated 180 degrees.
    const botInner = ["1-3", "2-3", "3-3", "3-2", "3-1", "2-1", "1-1", "1-2"];

    return {
      cells,
      cellById,
      safeIds,
      outerRing,
      innerRing,
      centerId: "2-2",
      routes: {
        human: {
          outer: humanOuter,
          inner: humanInner
        },
        bot: {
          outer: botOuter,
          inner: botInner
        }
      }
    };
  }

  const RulesEngine = {
    isBonusRoll(roll) {
      return roll === 4 || roll === 8;
    },

    canEnterBoard(roll) {
      return roll === 4 || roll === 8;
    },

    getPawnDisplayState(state, pawn) {
      const route = BOARD.routes[pawn.playerId];
      if (pawn.status === "BASE") {
        return { status: "BASE", cellId: null };
      }

      if (pawn.status === "FINISHED") {
        return { status: "FINISHED", cellId: BOARD.centerId };
      }

      const outerLen = route.outer.length;
      const innerLen = route.inner.length;

      if (pawn.progress < outerLen) {
        return { status: "OUTER", cellId: route.outer[pawn.progress] };
      }

      const innerIndex = pawn.progress - outerLen;
      if (innerIndex >= 0 && innerIndex < innerLen) {
        return { status: "INNER", cellId: route.inner[innerIndex] };
      }

      return { status: "FINISHED", cellId: BOARD.centerId };
    },

    simulateAdvance(state, pawn, roll) {
      if (pawn.status === "BASE" || pawn.status === "FINISHED") {
        return null;
      }

      const player = state.players[pawn.playerId];
      const route = BOARD.routes[pawn.playerId];
      const outerLen = route.outer.length;
      const innerLen = route.inner.length;
      const totalToFinish = outerLen + innerLen;

      let progress = pawn.progress;
      const path = [];

      for (let step = 0; step < roll; step += 1) {
        const atOuterEnd = progress === outerLen - 1;
        if (atOuterEnd) {
          if (player.hasCapturedOpponent) {
            progress = outerLen;
          } else {
            return null;
          }
        } else {
          progress += 1;
        }

        if (progress > totalToFinish) {
          return null;
        }

        if (progress === totalToFinish) {
          path.push(BOARD.centerId);
        } else if (progress >= outerLen) {
          path.push(route.inner[progress - outerLen]);
        } else {
          path.push(route.outer[progress]);
        }
      }

      if (progress > totalToFinish) {
        return null;
      }

      return {
        progress,
        path,
        status: progress === totalToFinish ? "FINISHED" : progress >= outerLen ? "INNER" : "OUTER"
      };
    },

    getLegalMoves(state, playerId, roll) {
      const pawns = state.pawns.filter((pawn) => pawn.playerId === playerId);
      const moves = [];

      pawns.forEach((pawn) => {
        if (pawn.status === "BASE" && this.canEnterBoard(roll)) {
          moves.push({
            pawnId: pawn.id,
            type: "ENTER",
            scoreHint: 250
          });
          return;
        }

        const simulation = this.simulateAdvance(state, pawn, roll);
        if (!simulation) {
          return;
        }

        moves.push({
          pawnId: pawn.id,
          type: "MOVE",
          simulation
        });
      });

      return moves;
    },

    applyMove(state, move, roll) {
      const pawn = state.pawnMap[move.pawnId];
      const player = state.players[pawn.playerId];
      const events = [];

      if (move.type === "ENTER") {
        pawn.status = "OUTER";
        pawn.progress = 0;
        events.push({ type: "ENTER", pawnId: pawn.id, cellId: BOARD.routes[pawn.playerId].outer[0] });
      } else {
        pawn.progress = move.simulation.progress;
        pawn.status = move.simulation.status;
        if (pawn.status === "FINISHED") {
          pawn.finished = true;
          player.finishedCount += 1;
          events.push({ type: "FINISH", pawnId: pawn.id });
        }
      }

      const landing = this.resolveLanding(state, pawn);
      if (landing.capture) {
        player.hasCapturedOpponent = true;
        events.push({ type: "CAPTURE", pawnId: pawn.id, targetPawnId: landing.capture.id, cellId: landing.cellId });
      }

      return {
        events,
        extraTurn: this.isBonusRoll(roll) || landing.capture,
        winner: this.checkWinner(state)
      };
    },

    resolveLanding(state, pawn) {
      const display = this.getPawnDisplayState(state, pawn);
      if (!display.cellId || BOARD.safeIds.has(display.cellId)) {
        return { capture: null, cellId: display.cellId };
      }

      const opponent = state.pawns.find((candidate) => {
        if (candidate.playerId === pawn.playerId || candidate.status === "BASE" || candidate.status === "FINISHED") {
          return false;
        }
        return this.getPawnDisplayState(state, candidate).cellId === display.cellId;
      });

      if (!opponent) {
        return { capture: null, cellId: display.cellId };
      }

      opponent.status = "BASE";
      opponent.progress = -1;
      opponent.finished = false;
      return { capture: opponent, cellId: display.cellId };
    },

    checkWinner(state) {
      const winner = Object.values(state.players).find((player) => player.finishedCount >= CONFIG.pieceCount);
      return winner ? winner.id : null;
    }
  };

  const AudioEngine = {
    ctx: null,
    enabled: true,
    unlocked: false,

    ensureUnlocked() {
      if (this.unlocked) {
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        this.enabled = false;
        return;
      }
      this.ctx = this.ctx || new AudioCtx();
      const buffer = this.ctx.createBuffer(1, 1, 22050);
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.ctx.destination);
      source.start(0);
      this.unlocked = true;
    },

    setEnabled(value) {
      this.enabled = value;
    },

    tone(type, frequency, duration, volume, sweep = 0) {
      if (!this.enabled || !this.unlocked || !this.ctx) {
        return;
      }
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, now);
      if (sweep) {
        osc.frequency.linearRampToValueAtTime(frequency + sweep, now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    },

    noise(duration, volume, cutoff = 900) {
      if (!this.enabled || !this.unlocked || !this.ctx) {
        return;
      }
      const sampleCount = Math.floor(this.ctx.sampleRate * duration);
      const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i += 1) {
        channel[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
      }
      const source = this.ctx.createBufferSource();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      filter.type = "lowpass";
      filter.frequency.value = cutoff;
      gain.gain.setValueAtTime(volume, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);
      source.buffer = buffer;
      source.connect(filter).connect(gain).connect(this.ctx.destination);
      source.start();
    },

    roll() {
      this.tone("triangle", 240, 0.16, 0.05, 90);
      setTimeout(() => this.tone("triangle", 320, 0.14, 0.04, 80), 90);
    },
    thud() {
      this.noise(0.32, 0.19, 280);
      this.tone("sine", 92, 0.34, 0.18, -48);
      this.tone("triangle", 54, 0.42, 0.13, -22);
      setTimeout(() => this.noise(0.18, 0.08, 620), 45);
    },
    step() {
      this.tone("sine", 460 + Math.random() * 100, 0.07, 0.028, 70);
      this.noise(0.035, 0.012, 1600);
    },
    capture() {
      this.noise(0.2, 0.13, 700);
      this.tone("sawtooth", 210, 0.18, 0.095, -150);
      setTimeout(() => this.tone("square", 92, 0.24, 0.08, -35), 38);
      setTimeout(() => this.tone("triangle", 620, 0.1, 0.045, -260), 75);
    },
    bonus() {
      this.tone("triangle", 540, 0.14, 0.05, 120);
      setTimeout(() => this.tone("triangle", 690, 0.14, 0.045, 80), 90);
    },
    finish() {
      this.tone("sine", 420, 0.18, 0.06, 160);
      setTimeout(() => this.tone("triangle", 620, 0.2, 0.055, 180), 85);
      setTimeout(() => this.tone("sine", 880, 0.3, 0.05, 220), 175);
      setTimeout(() => this.noise(0.16, 0.025, 2400), 130);
    },
    victory(winnerId) {
      const melody = winnerId === "human"
        ? [392, 523, 659, 784, 1046, 1318]
        : [330, 440, 554, 659, 880, 1108];
      melody.forEach((frequency, index) => {
        setTimeout(() => {
          this.tone(index % 2 ? "triangle" : "sine", frequency, 0.34, 0.065, 70);
          if (index % 2 === 0) {
            this.tone("triangle", frequency / 2, 0.38, 0.035, 30);
          }
        }, index * 145);
      });
      setTimeout(() => {
        this.noise(0.28, 0.045, 2600);
        this.tone("sine", melody[melody.length - 1], 0.65, 0.06, 180);
      }, 900);
    }
  };

  const Game = {
    state: null,
    ui: {},
    transient: {
      legalPawnIds: [],
      pathCellIds: [],
      forcedRoll: null,
      particles: 0
    },

    init() {
      this.cacheDom();
      this.buildTutorial();
      this.bindEvents();
      this.createState();
      this.render();
      if (DEBUG_MODE) {
        this.buildDebugPanel();
      }
      window.ChowkaBaraDebug = {
        getState: () => structuredClone(this.state),
        setForcedRoll: (value) => { this.transient.forcedRoll = value; }
      };
      this.updateRotateOverlay();
    },

    cacheDom() {
      this.ui = {
        boardSvg: document.getElementById("boardSvg"),
        boardFrame: document.getElementById("boardFrame"),
        boardEffects: document.getElementById("boardEffects"),
        underwaterEffects: document.getElementById("underwaterEffects"),
        statusBanner: document.getElementById("statusBanner"),
        cowrieTray: document.getElementById("cowrieTray"),
        rollLabel: document.getElementById("rollLabel"),
        rollValue: document.getElementById("rollValue"),
        humanRollBadge: document.getElementById("humanRollBadge"),
        botRollBadge: document.getElementById("botRollBadge"),
        primaryAction: document.getElementById("primaryAction"),
        settingsButton: document.getElementById("settingsButton"),
        settingsMenu: document.getElementById("settingsMenu"),
        soundToggle: document.getElementById("soundToggle"),
        restartButton: document.getElementById("restartButton"),
        helpButton: document.getElementById("helpButton"),
        startOverlay: document.getElementById("startOverlay"),
        tutorialOverlay: document.getElementById("tutorialOverlay"),
        tutorialDeck: document.getElementById("tutorialDeck"),
        gameOverOverlay: document.getElementById("gameOverOverlay"),
        victoryEffects: document.getElementById("victoryEffects"),
        gameOverTitle: document.getElementById("gameOverTitle"),
        gameOverSubtitle: document.getElementById("gameOverSubtitle"),
        rotateOverlay: document.getElementById("rotateOverlay"),
        toast: document.getElementById("toast"),
        debugPanel: document.getElementById("debugPanel")
      };
    },

    createState() {
      const pawns = [];
      Object.keys(CONFIG.players).forEach((playerId) => {
        for (let i = 0; i < CONFIG.pieceCount; i += 1) {
          pawns.push({
            id: `${playerId}-${i + 1}`,
            playerId,
            status: "BASE",
            progress: -1,
            finished: false
          });
        }
      });

      this.state = {
        phase: PHASES.START,
        currentPlayerId: "human",
        players: {
          human: { id: "human", name: "You", hasCapturedOpponent: false, finishedCount: 0 },
          bot: { id: "bot", name: "Bot Bora", hasCapturedOpponent: false, finishedCount: 0 }
        },
        pawns,
        pawnMap: Object.fromEntries(pawns.map((pawn) => [pawn.id, pawn])),
        currentRoll: null,
        lastResolvedRoll: null,
        lastResolvedPlayerId: null,
        lastRollByPlayer: {
          human: null,
          bot: null
        },
        bonusDrought: {
          human: 0,
          bot: 0
        },
        cowrieResults: [0, 0, 0, 0],
        winner: null,
        moveCount: 0
      };
      this.transient.legalPawnIds = [];
      this.transient.pathCellIds = [];
      this.transient.particles = 0;
    },

    buildTutorial() {
      const cards = [
        ["Roll the four cowries.", "Each shell lands open or closed."],
        ["Your roll will be 1, 2, 3, 4 or 8.", "Four open is Chamma. Zero open is Ashta."],
        ["Tap a glowing piece to move it.", "Only legal pieces react."],
        ["Land on your opponent to send them back.", "Capturing also grants a bonus turn."],
        ["Crossed squares are safe.", "Safe squares cannot be captured."],
        ["Get all four pieces to the center first.", "Roll 4 or 8 for an extra turn."]
      ];
      this.ui.tutorialDeck.innerHTML = cards.map(([title, body]) => (
        `<div class="tutorial-card-item"><strong>${title}</strong><span>${body}</span></div>`
      )).join("");
    },

    bindEvents() {
      document.getElementById("playButton").addEventListener("click", () => {
        AudioEngine.ensureUnlocked();
        this.ui.startOverlay.classList.add("hidden");
        this.startMatch();
        this.launchGameIntro();
      });
      document.getElementById("showHowToButton").addEventListener("click", () => {
        this.ui.tutorialOverlay.classList.remove("hidden");
      });
      document.getElementById("tutorialCloseButton").addEventListener("click", () => {
        AudioEngine.ensureUnlocked();
        this.ui.tutorialOverlay.classList.add("hidden");
        this.ui.startOverlay.classList.add("hidden");
        this.startMatch();
        this.launchGameIntro();
      });
      document.getElementById("playAgainButton").addEventListener("click", () => {
        this.clearVictoryCelebration();
        this.ui.gameOverOverlay.classList.add("hidden");
        this.createState();
        this.startMatch();
      });
      this.ui.helpButton.addEventListener("click", (event) => {
        event.stopPropagation();
        this.closeSettings();
        window.setTimeout(() => this.ui.tutorialOverlay.classList.remove("hidden"), 0);
      });
      this.ui.restartButton.addEventListener("click", (event) => {
        event.stopPropagation();
        this.closeSettings();
        this.createState();
        this.startMatch();
      });
      this.ui.soundToggle.addEventListener("click", (event) => {
        event.stopPropagation();
        AudioEngine.ensureUnlocked();
        AudioEngine.setEnabled(!AudioEngine.enabled);
        this.ui.soundToggle.textContent = AudioEngine.enabled ? "Sound On" : "Sound Off";
        this.closeSettings();
      });
      this.ui.settingsButton.addEventListener("click", (event) => {
        event.stopPropagation();
        const willOpen = this.ui.settingsMenu.classList.contains("hidden");
        this.ui.settingsMenu.classList.toggle("hidden", !willOpen);
        this.ui.settingsButton.setAttribute("aria-expanded", String(willOpen));
      });
      this.ui.settingsMenu.addEventListener("click", (event) => event.stopPropagation());
      document.addEventListener("click", () => this.closeSettings());
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          this.closeSettings();
        }
      });
      this.ui.primaryAction.addEventListener("click", () => {
        AudioEngine.ensureUnlocked();
        if (this.state.phase === PHASES.WAITING_FOR_ROLL && this.state.currentPlayerId === "human") {
          this.rollCowries();
        }
      });
      window.addEventListener("resize", () => this.updateRotateOverlay());
    },

    closeSettings() {
      this.ui.settingsMenu.classList.add("hidden");
      this.ui.settingsButton.setAttribute("aria-expanded", "false");
    },

    startMatch() {
      if (this.state.phase === PHASES.GAME_OVER) {
        this.createState();
      }
      this.state.phase = PHASES.WAITING_FOR_ROLL;
      this.state.currentPlayerId = "human";
      this.state.currentRoll = null;
      this.transient.legalPawnIds = [];
      this.render();
    },

    launchUnderwaterIntro() {
      this.ui.underwaterEffects.replaceChildren();
      this.ui.underwaterEffects.classList.remove("intro-current");
      void this.ui.underwaterEffects.offsetWidth;
      this.ui.underwaterEffects.classList.add("intro-current");

      for (let i = 0; i < 200; i += 1) {
        const bubble = document.createElement("span");
        bubble.className = "intro-bubble";
        const isLarge = Math.random() < 0.78;
        const size = isLarge ? 30 + Math.random() * 62 : 6 + Math.random() * 22;
        bubble.style.setProperty("--bubble-x", `${-4 + Math.random() * 108}%`);
        bubble.style.setProperty("--bubble-y", `${-8 + Math.random() * 54}vh`);
        bubble.style.setProperty("--bubble-size", `${size.toFixed(1)}px`);
        bubble.style.setProperty("--bubble-delay", `${Math.random() * 1250}ms`);
        bubble.style.setProperty("--bubble-duration", `${2800 + Math.random() * 1700}ms`);
        bubble.style.setProperty("--bubble-drift", `${-120 + Math.random() * 240}px`);
        bubble.style.setProperty("--bubble-rise", `${-(65 + Math.random() * 90)}vh`);
        bubble.style.setProperty("--bubble-opacity", `${0.38 + Math.random() * 0.55}`);
        this.ui.underwaterEffects.appendChild(bubble);
        setTimeout(() => bubble.remove(), 6000);
      }

      setTimeout(() => this.ui.underwaterEffects.classList.remove("intro-current"), 5800);
    },

    launchGameIntro() {
      const appShell = document.querySelector(".app-shell");
      this.ui.boardFrame.classList.remove("board-drop-in");
      appShell.classList.remove("intro-impact");
      void this.ui.boardFrame.offsetWidth;
      this.ui.boardFrame.classList.add("board-drop-in");

      setTimeout(() => {
        appShell.classList.add("intro-impact");
        AudioEngine.thud();
        if (navigator.vibrate) {
          navigator.vibrate([70, 35, 110]);
        }
        this.launchUnderwaterIntro();
      }, 535);

      setTimeout(() => {
        this.ui.boardFrame.classList.remove("board-drop-in");
        appShell.classList.remove("intro-impact");
      }, 1250);
    },

    updateRotateOverlay() {
      const isPhone = window.innerWidth < 900;
      const landscape = window.innerWidth > window.innerHeight;
      this.ui.rotateOverlay.classList.toggle("hidden", !(isPhone && landscape));
    },

    randomCowries() {
      const forced = this.transient.forcedRoll;
      if (forced) {
        this.transient.forcedRoll = null;
        if (forced === 8) {
          return [0, 0, 0, 0];
        }
        if (forced === 4) {
          return [1, 1, 1, 1];
        }
        const results = [1, 0, 0, 0];
        for (let i = 0; i < forced - 1; i += 1) {
          results[i + 1] = 1;
        }
        return results;
      }
      if (this.state.bonusDrought[this.state.currentPlayerId] >= 2) {
        return Math.random() < 0.5 ? [1, 1, 1, 1] : [0, 0, 0, 0];
      }
      return Array.from({ length: 4 }, () => (Math.random() < 0.5 ? 1 : 0));
    },

    rollToValue(results) {
      const openCount = results.reduce((sum, value) => sum + value, 0);
      return openCount === 0 ? 8 : openCount;
    },

    async rollCowries() {
      if (![PHASES.WAITING_FOR_ROLL, PHASES.BOT_THINKING].includes(this.state.phase)) {
        return;
      }

      this.state.phase = PHASES.ROLLING;
      this.state.currentRoll = null;
      const preview = Array.from({ length: 4 }, () => (Math.random() < 0.5 ? 1 : 0));
      this.state.cowrieResults = preview;
      AudioEngine.roll();
      this.render();
      await delay(680);

      const results = this.randomCowries();
      const value = this.rollToValue(results);
      this.state.cowrieResults = results;
      this.state.currentRoll = value;
      this.state.lastResolvedRoll = value;
      this.state.lastResolvedPlayerId = this.state.currentPlayerId;
      this.state.lastRollByPlayer[this.state.currentPlayerId] = value;
      this.state.bonusDrought[this.state.currentPlayerId] = RulesEngine.isBonusRoll(value)
        ? 0
        : this.state.bonusDrought[this.state.currentPlayerId] + 1;

      const special = value === 4 ? "Chamma!" : value === 8 ? "Ashta!" : `${value}`;
      this.showToast(special);
      if (value === 4 || value === 8) {
        AudioEngine.bonus();
        vibrate([18, 24, 18]);
      }

      const moves = RulesEngine.getLegalMoves(this.state, this.state.currentPlayerId, value);
      this.transient.legalPawnIds = moves.map((move) => move.pawnId);

      if (!moves.length) {
        this.render();
        const activeName = this.state.currentPlayerId === "human" ? "You" : "Bot Bora";
        const blockedFromBase = this.state.currentPlayerId === "human"
          && this.state.pawns
            .filter((pawn) => pawn.playerId === "human")
            .every((pawn) => pawn.status === "BASE")
          && !RulesEngine.canEnterBoard(value);
        this.showToast(blockedFromBase ? "Need 4 or 8 to enter" : "No legal move");
        this.ui.rollLabel.innerHTML = blockedFromBase
          ? `<strong>${activeName}</strong> rolled <strong>${value}</strong>. Need <strong>4</strong> or <strong>8</strong> to enter.`
          : `<strong>${activeName}</strong> rolled <strong>${value}</strong>. No legal move.`;
        await delay(700);
        this.finishTurn(false);
        return;
      }

      this.state.phase = this.state.currentPlayerId === "human" ? PHASES.CHOOSING_PAWN : PHASES.BOT_THINKING;
      this.render();

      if (this.state.currentPlayerId === "bot") {
        await delay(randomInt(CONFIG.botThinkMs[0], CONFIG.botThinkMs[1]));
        const botMove = Bot.chooseMove(this.state, value, moves);
        if (botMove) {
          await this.executeMove(botMove);
        }
      }
    },

    async onPawnTap(pawnId) {
      if (this.state.phase !== PHASES.CHOOSING_PAWN || this.state.currentPlayerId !== "human") {
        return;
      }

      const moves = RulesEngine.getLegalMoves(this.state, "human", this.state.currentRoll);
      const move = moves.find((candidate) => candidate.pawnId === pawnId);
      if (!move) {
        return;
      }
      await this.executeMove(move);
    },

    async executeMove(move) {
      this.state.phase = PHASES.MOVING;
      this.transient.legalPawnIds = [];
      const pawn = this.state.pawnMap[move.pawnId];
      const beforeDisplay = RulesEngine.getPawnDisplayState(this.state, pawn);

      if (move.type === "ENTER") {
        this.transient.pathCellIds = [BOARD.routes[pawn.playerId].outer[0]];
        this.render();
        await delay(120);
        await this.animateEnter(pawn);
      } else {
        this.transient.pathCellIds = move.simulation.path.slice();
        this.render();
        await delay(150);
        await this.animatePath(pawn, beforeDisplay.cellId, move.simulation.path);
      }
      this.transient.pathCellIds = [];

      this.state.phase = PHASES.RESOLVING;
      const result = RulesEngine.applyMove(this.state, move, this.state.currentRoll);
      this.state.moveCount += 1;

      for (const event of result.events) {
        if (event.type === "CAPTURE") {
          this.render();
          document.body.classList.add("hit-stop");
          await delay(75);
          document.body.classList.remove("hit-stop");
          this.impactAtCell(event.cellId, CONFIG.players[pawn.playerId].color);
          AudioEngine.capture();
          vibrate([22, 30, 22]);
          this.showToast("Capture!");
        } else if (event.type === "FINISH") {
          this.render();
          this.centerRipple();
          AudioEngine.finish();
          this.showToast("Finished!");
        }
      }

      if (result.winner) {
        this.state.phase = PHASES.GAME_OVER;
        this.state.winner = result.winner;
        this.render();
        this.showGameOver(result.winner);
        AudioEngine.victory(result.winner);
        this.celebrateBoard();
        return;
      }

      if (result.extraTurn) {
        this.showToast("Bonus turn");
        this.finishTurn(true);
        return;
      }

      this.finishTurn(false);
    },

    finishTurn(extraTurn) {
      this.state.currentRoll = null;
      this.transient.legalPawnIds = [];
      this.transient.pathCellIds = [];
      this.state.phase = PHASES.WAITING_FOR_ROLL;
      if (!extraTurn) {
        this.state.currentPlayerId = this.state.currentPlayerId === "human" ? "bot" : "human";
      }
      this.render();
      if (this.state.currentPlayerId === "bot" && this.state.phase !== PHASES.GAME_OVER) {
        this.state.phase = PHASES.BOT_THINKING;
        this.render();
        setTimeout(() => this.rollCowries(), randomInt(CONFIG.botThinkMs[0], CONFIG.botThinkMs[1]));
      }
    },

    async animateEnter(pawn) {
      const route = BOARD.routes[pawn.playerId];
      const startCell = route.outer[0];
      const pieceNode = document.getElementById(`piece-${pawn.id}`);
      if (pieceNode) {
        pieceNode.classList.add("piece-animating");
      }
      this.render({
        animationOverride: {
          [pawn.id]: {
            cellId: startCell,
            scale: 1.12
          }
        }
      });
      AudioEngine.step();
      await delay(CONFIG.cellStepMs + 80);
      if (pieceNode) {
        pieceNode.classList.remove("piece-animating");
      }
    },

    async animatePath(pawn, startCellId, path) {
      const override = {};
      const fullPath = [startCellId].concat(path);
      for (let i = 1; i < fullPath.length; i += 1) {
        this.transient.pathCellIds = path.slice(i);
        override[pawn.id] = { cellId: fullPath[i], scale: 1, bouncing: true };
        this.render({ animationOverride: override });
        AudioEngine.step();
        await delay(CONFIG.cellStepMs + 15);
      }
      delete override[pawn.id];
    },

    showGameOver(winnerId) {
      this.ui.gameOverTitle.textContent = winnerId === "human" ? "You Win" : "Bora Won";
      this.ui.gameOverSubtitle.textContent = winnerId === "human"
        ? "All four blue pieces reached the center."
        : "Bora brought all four orange pieces home first.";
      this.ui.gameOverOverlay.classList.toggle("winner-human", winnerId === "human");
      this.ui.gameOverOverlay.classList.toggle("winner-bora", winnerId === "bot");
      this.ui.gameOverOverlay.classList.remove("hidden");
      this.launchVictoryCelebration(winnerId);
    },

    launchVictoryCelebration(winnerId) {
      this.clearVictoryCelebration();
      const palette = winnerId === "human"
        ? ["#168dff", "#5fd8ff", "#ffd15b", "#0d55c8"]
        : ["#ff7614", "#ffb132", "#ffd15b", "#c8320c"];

      for (let i = 0; i < 34; i += 1) {
        const balloon = document.createElement("span");
        balloon.className = "victory-balloon";
        balloon.style.setProperty("--balloon-x", `${3 + Math.random() * 94}%`);
        balloon.style.setProperty("--balloon-size", `${22 + Math.random() * 30}px`);
        balloon.style.setProperty("--balloon-color", palette[i % palette.length]);
        balloon.style.setProperty("--balloon-delay", `${Math.random() * 1600}ms`);
        balloon.style.setProperty("--balloon-duration", `${3200 + Math.random() * 1800}ms`);
        balloon.style.setProperty("--balloon-drift", `${-45 + Math.random() * 90}px`);
        this.ui.victoryEffects.appendChild(balloon);
      }

      for (let i = 0; i < 70; i += 1) {
        const confetti = document.createElement("i");
        confetti.className = "victory-confetti";
        confetti.style.setProperty("--confetti-x", `${Math.random() * 100}%`);
        confetti.style.setProperty("--confetti-color", palette[i % palette.length]);
        confetti.style.setProperty("--confetti-delay", `${Math.random() * 1100}ms`);
        confetti.style.setProperty("--confetti-duration", `${2100 + Math.random() * 1700}ms`);
        this.ui.victoryEffects.appendChild(confetti);
      }

      this.ui.gameOverOverlay.classList.remove("victory-shake");
      void this.ui.gameOverOverlay.offsetWidth;
      this.ui.gameOverOverlay.classList.add("victory-shake");
      vibrate([80, 40, 80, 40, 140]);
    },

    clearVictoryCelebration() {
      this.ui.victoryEffects.replaceChildren();
      this.ui.gameOverOverlay.classList.remove("victory-shake", "winner-human", "winner-bora");
    },

    impactAtCell(cellId, color) {
      this.ui.boardFrame.classList.remove("shake");
      document.querySelector(".app-shell").classList.remove("screen-shake");
      void this.ui.boardFrame.offsetWidth;
      this.ui.boardFrame.classList.add("shake");
      document.querySelector(".app-shell").classList.add("screen-shake");
      this.spawnBurst(cellId, color, 10);
    },

    centerRipple() {
      for (let i = 0; i < 3; i += 1) {
        const ring = document.createElement("div");
        ring.className = "center-ripple";
        ring.style.setProperty("--ripple-delay", `${i * 90}ms`);
        this.ui.boardEffects.appendChild(ring);
        setTimeout(() => ring.remove(), 900 + i * 90);
      }
      this.spawnBurst("2-2", "#ffd76a", 12);
    },

    celebrateBoard() {
      this.spawnBurst("2-2", "#f0be5c", 18);
      this.spawnBurst("2-2", "#74b0ff", 18);
    },

    spawnBurst(cellId, color, count) {
      const position = getVisualPointForCell(cellId);
      for (let i = 0; i < count; i += 1) {
        const div = document.createElement("div");
        div.className = count > 12 ? "confetti" : "spark";
        const angle = (Math.PI * 2 * i) / count;
        const distance = 24 + Math.random() * 64;
        div.style.background = color;
        div.style.left = `${(position.x / 640) * 100}%`;
        div.style.top = `${(position.y / 760) * 100}%`;
        div.style.setProperty("--x0", "0px");
        div.style.setProperty("--y0", "0px");
        div.style.setProperty("--x1", `${Math.cos(angle) * distance}px`);
        div.style.setProperty("--y1", `${Math.sin(angle) * distance}px`);
        this.ui.boardEffects.appendChild(div);
        setTimeout(() => div.remove(), 760);
      }
    },

    showToast(message) {
      this.ui.toast.textContent = message;
      this.ui.toast.classList.remove("hidden");
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => this.ui.toast.classList.add("hidden"), 1200);
    },

    buildDebugPanel() {
      this.ui.debugPanel.classList.remove("hidden");
      this.ui.debugPanel.innerHTML = `
        <h3>Debug Mode</h3>
        <div class="debug-grid">
          <button data-roll="1">1</button>
          <button data-roll="2">2</button>
          <button data-roll="3">3</button>
          <button data-roll="4">4</button>
          <button data-roll="8">8</button>
        </div>
        <div class="debug-stack">
          <button data-debug-action="capture">Human capture setup</button>
          <button data-debug-action="capture-hit">Test capture effects</button>
          <button data-debug-action="near-finish">Human near finish</button>
          <button data-debug-action="fruit-three">Test 14 + 3 to fruit</button>
          <button data-debug-action="three-finished">Human at 3/4 finished</button>
          <button data-debug-action="human-win">Show Human Win</button>
          <button data-debug-action="bora-win">Show Bora Win</button>
          <button data-debug-action="reset">Reset game</button>
        </div>
      `;
      this.ui.debugPanel.addEventListener("click", (event) => {
        const roll = event.target.getAttribute("data-roll");
        const action = event.target.getAttribute("data-debug-action");
        if (roll) {
          this.transient.forcedRoll = Number(roll);
          this.showToast(`Next roll: ${roll}`);
        }
        if (action) {
          this.applyDebugAction(action);
        }
      });
    },

    applyDebugAction(action) {
      this.createState();
      this.startMatch();
      const humanPawns = this.state.pawns.filter((pawn) => pawn.playerId === "human");
      const botPawns = this.state.pawns.filter((pawn) => pawn.playerId === "bot");
      if (action === "capture" || action === "capture-hit") {
        this.state.players.human.hasCapturedOpponent = false;
        humanPawns[0].status = "OUTER";
        humanPawns[0].progress = 1;
        botPawns[0].status = "OUTER";
        botPawns[0].progress = 11;
      } else if (action === "near-finish" || action === "fruit-three") {
        this.state.players.human.hasCapturedOpponent = true;
        humanPawns[0].status = "INNER";
        humanPawns[0].progress = 21;
      } else if (action === "three-finished") {
        this.state.players.human.hasCapturedOpponent = true;
        humanPawns.slice(0, 3).forEach((pawn) => {
          pawn.status = "FINISHED";
          pawn.progress = 24;
          pawn.finished = true;
        });
        this.state.players.human.finishedCount = 3;
        humanPawns[3].status = "INNER";
        humanPawns[3].progress = 23;
      } else if (action === "human-win" || action === "bora-win") {
        const winnerId = action === "human-win" ? "human" : "bot";
        const winningPawns = winnerId === "human" ? humanPawns : botPawns;
        winningPawns.forEach((pawn) => {
          pawn.status = "FINISHED";
          pawn.progress = 24;
          pawn.finished = true;
        });
        this.state.players[winnerId].finishedCount = 4;
        this.state.phase = PHASES.GAME_OVER;
        this.state.winner = winnerId;
        this.render();
        this.showGameOver(winnerId);
        AudioEngine.victory(winnerId);
        this.celebrateBoard();
        return;
      }
      this.render();
      if (action === "fruit-three") {
        this.transient.forcedRoll = 3;
        window.setTimeout(() => this.rollCowries(), 0);
      } else if (action === "capture-hit") {
        this.transient.forcedRoll = 2;
        window.setTimeout(() => this.rollCowries(), 0);
      }
    },

    render(options = {}) {
      const animationOverride = options.animationOverride || {};
      renderBoardSvg(this.ui.boardSvg, this.state, this.transient.legalPawnIds, this.transient.pathCellIds, animationOverride, (pawnId) => this.onPawnTap(pawnId));
      renderCowries(this.ui.cowrieTray, this.state.cowrieResults, this.state.phase === PHASES.ROLLING);
      const currentPlayer = CONFIG.players[this.state.currentPlayerId];
      const phaseText = this.state.phase === PHASES.START ? "PRESS PLAY"
        : this.state.phase === PHASES.WAITING_FOR_ROLL && this.state.currentPlayerId === "human" ? "YOUR TURN"
        : this.state.phase === PHASES.WAITING_FOR_ROLL && this.state.currentPlayerId === "bot" ? "BOT BORA'S TURN"
        : this.state.phase === PHASES.BOT_THINKING ? "BOT BORA'S TURN"
        : this.state.phase === PHASES.ROLLING && this.state.currentPlayerId === "human" ? "YOU ARE ROLLING"
        : this.state.phase === PHASES.ROLLING ? "BOT BORA IS ROLLING"
        : this.state.phase === PHASES.CHOOSING_PAWN ? "YOUR MOVE: CHOOSE A PIECE"
        : this.state.phase === PHASES.MOVING && this.state.currentPlayerId === "human" ? "YOUR PIECE IS MOVING"
        : this.state.phase === PHASES.MOVING ? "BOT BORA IS MOVING"
        : this.state.phase === PHASES.GAME_OVER ? "GAME OVER"
        : `${currentPlayer.name.toUpperCase()} RESOLVING`;

      const statusClass = this.state.phase === PHASES.GAME_OVER || this.state.phase === PHASES.START
        ? "turn-neutral"
        : this.state.currentPlayerId === "human" ? "turn-human" : "turn-bot";
      this.ui.statusBanner.className = `status-banner ${statusClass}`;
      this.ui.statusBanner.textContent = phaseText;

      const visibleRoll = this.state.currentRoll || this.state.lastResolvedRoll;
      const visibleRollPlayerId = this.state.currentRoll
        ? this.state.currentPlayerId
        : this.state.lastResolvedPlayerId;
      this.ui.rollLabel.innerHTML = visibleRoll
        ? this.state.currentRoll
          ? `<strong>${this.state.currentPlayerId === "human" ? "You" : "Bot Bora"}</strong> rolled <strong>${formatRollText(visibleRoll)}</strong>`
          : "Roll the four cowries"
        : "Roll the four cowries";
      this.ui.rollValue.className = `roll-value ${visibleRollPlayerId ? `roll-${visibleRollPlayerId}` : ""}`.trim();
      this.ui.rollValue.textContent = visibleRoll || "-";
      this.ui.humanRollBadge.textContent = formatRollText(this.state.lastRollByPlayer.human);
      this.ui.botRollBadge.textContent = formatRollText(this.state.lastRollByPlayer.bot);
      const actionTurnClass = this.state.phase === PHASES.START || this.state.phase === PHASES.GAME_OVER
        ? "action-neutral"
        : this.state.currentPlayerId === "human" ? "action-human" : "action-bot";
      this.ui.primaryAction.className = `primary-button ${actionTurnClass}`;
      this.ui.primaryAction.disabled = !(this.state.phase === PHASES.WAITING_FOR_ROLL && this.state.currentPlayerId === "human");
      this.ui.primaryAction.textContent = this.state.phase === PHASES.START ? "Roll Cowries"
        : this.state.phase === PHASES.WAITING_FOR_ROLL && this.state.currentPlayerId === "human"
        ? "Roll Cowries"
        : this.state.phase === PHASES.CHOOSING_PAWN ? "Tap A Glowing Piece"
        : this.state.currentPlayerId === "bot" && this.state.phase === PHASES.ROLLING ? "Bot Bora Rolling"
        : this.state.currentPlayerId === "bot" && this.state.phase === PHASES.MOVING ? "Bot Bora Moving"
        : this.state.currentPlayerId === "bot" ? "Bot Bora Thinking"
        : "Your Move In Progress";
    }
  };

  const Bot = {
    chooseMove(state, roll, legalMoves) {
      let best = null;
      legalMoves.forEach((move) => {
        const score = this.scoreMove(state, roll, move);
        if (!best || score > best.score) {
          best = { move, score };
        }
      });
      return best ? best.move : null;
    },

    scoreMove(state, roll, move) {
      const pawn = state.pawnMap[move.pawnId];
      let score = Math.random() * 15;
      if (move.type === "ENTER") {
        score += 150;
      } else {
        const sim = move.simulation;
        if (sim.status === "FINISHED") {
          score += 1000;
        }
        const landingCell = sim.path[sim.path.length - 1];
        const opponents = state.pawns.filter((candidate) => candidate.playerId !== pawn.playerId);
        const captureTarget = opponents.find((candidate) => {
          if (candidate.status === "BASE" || candidate.status === "FINISHED") {
            return false;
          }
          return RulesEngine.getPawnDisplayState(state, candidate).cellId === landingCell && !BOARD.safeIds.has(landingCell);
        });
        if (captureTarget) {
          score += 700;
        }
        if (pawn.progress < 16 && sim.progress >= 16) {
          score += 300;
        }
        if (BOARD.safeIds.has(landingCell)) {
          score += 200;
        }
        score += sim.progress * 6;
      }
      if (RulesEngine.isBonusRoll(roll)) {
        score += 35;
      }
      return score;
    }
  };

  function renderBoardSvg(svg, state, legalPawnIds, pathCellIds, animationOverride, onPawnTap) {
    const highlightedCells = new Set(pathCellIds);
    const cellsMarkup = BOARD.cells.map((cell) => renderCell(cell, highlightedCells.has(cell.id))).join("");
    const linesMarkup = renderDecor();
    const basesMarkup = renderBases();
    const piecesMarkup = renderPieces(state, legalPawnIds, animationOverride);
    svg.innerHTML = `
      <defs>
        <linearGradient id="boardBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#c17a43"></stop>
          <stop offset="46%" stop-color="#985329"></stop>
          <stop offset="100%" stop-color="#703719"></stop>
        </linearGradient>
        <linearGradient id="woodFrame" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#f0a047"></stop>
          <stop offset="22%" stop-color="#9a4e1d"></stop>
          <stop offset="70%" stop-color="#51220b"></stop>
          <stop offset="100%" stop-color="#c57028"></stop>
        </linearGradient>
        <linearGradient id="humanPawn" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#70d8ff"></stop>
          <stop offset="38%" stop-color="#087ee9"></stop>
          <stop offset="100%" stop-color="#003b9d"></stop>
        </linearGradient>
        <linearGradient id="botPawn" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ffd15c"></stop>
          <stop offset="38%" stop-color="#ff7a00"></stop>
          <stop offset="100%" stop-color="#a92c00"></stop>
        </linearGradient>
        <filter id="woodTexture" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.014 0.14" numOctaves="2" seed="8" result="grain"></feTurbulence>
          <feColorMatrix in="grain" type="saturate" values="0" result="mono"></feColorMatrix>
          <feBlend in="SourceGraphic" in2="mono" mode="soft-light"></feBlend>
        </filter>
        <filter id="innerShadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="20" stdDeviation="24" flood-color="#000" flood-opacity="0.3"></feDropShadow>
        </filter>
        <filter id="pieceShadow" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="0" dy="8" stdDeviation="8" flood-color="#000" flood-opacity="0.35"></feDropShadow>
        </filter>
        <radialGradient id="centerGlow" cx="50%" cy="50%" r="60%">
          <stop offset="0%" stop-color="#f8f1b9" stop-opacity="0.95"></stop>
          <stop offset="100%" stop-color="#e1952f" stop-opacity="0.24"></stop>
        </radialGradient>
      </defs>
      <rect x="8" y="3" rx="54" width="624" height="752" fill="#061c35" stroke="#087fd0" stroke-width="5" filter="url(#innerShadow)"></rect>
      <rect x="15" y="9" rx="48" width="610" height="108" fill="url(#boardBg)" stroke="#ffad32" stroke-width="4"></rect>
      <rect x="15" y="625" rx="34" width="610" height="122" fill="#062a50" stroke="#088de3" stroke-width="3"></rect>
      <rect x="17" y="68" rx="38" ry="38" width="606" height="588" fill="url(#woodFrame)" stroke="#2b1004" stroke-width="5"></rect>
      <rect x="22" y="73" rx="34" ry="34" width="596" height="578" fill="none" stroke="#f0a34b" stroke-width="3" opacity="0.72"></rect>
      <rect x="31" y="82" rx="27" ry="27" width="578" height="560" fill="#4a210d" stroke="#bd6c27" stroke-width="4"></rect>
      <rect x="50" y="96" width="540" height="540" fill="url(#boardBg)"></rect>
      ${linesMarkup}
      ${cellsMarkup}
      ${basesMarkup}
      ${piecesMarkup}
    `;

    svg.querySelectorAll("[data-pawn-id]").forEach((node) => {
      node.addEventListener("click", () => onPawnTap(node.getAttribute("data-pawn-id")));
    });
  }

  function renderDecor() {
    const gridLines = Array.from({ length: 6 }, (_, index) => {
      const at = 50 + index * 108;
      return `<path d="M${at} 96V636 M50 ${96 + index * 108}H590" stroke="#291104" stroke-width="4"></path>`;
    }).join("");
    const studs = [];
    for (let row = 1; row < 5; row += 1) {
      for (let col = 1; col < 5; col += 1) {
        studs.push(`<circle cx="${50 + col * 108}" cy="${96 + row * 108}" r="8" fill="#e4a53c" stroke="#4a2309" stroke-width="4"></circle>`);
      }
    }
    const grain = Array.from({ length: 13 }, (_, index) => {
      const y = 116 + index * 40;
      const bend = index % 2 === 0 ? 8 : -7;
      return `<path d="M58 ${y} C180 ${y + bend},250 ${y - bend},360 ${y} S510 ${y + bend},582 ${y - 2}" fill="none" stroke="#e1a060" stroke-width="2" opacity="0.1"></path>`;
    }).join("");
    return `<g>${grain}${gridLines}${studs.join("")}</g>`;
  }

  function renderCell(cell, highlighted) {
    const size = 108;
    const x = 50 + cell.col * size;
    const y = 96 + cell.row * size;
    const cellNumber = cell.row * CONFIG.boardSize + cell.col + 1;
    const marked = ["0-2", "2-0", "2-2", "2-4", "4-2"].includes(cell.id);
    const panelTone = (cell.row + cell.col) % 3 === 0
      ? "rgba(255,190,108,0.08)"
      : (cell.row + cell.col) % 3 === 1
        ? "rgba(38,12,3,0.07)"
        : "rgba(255,220,160,0.025)";
    return `
      <g>
        <rect x="${x + 3}" y="${y + 3}" width="${size - 6}" height="${size - 6}" fill="${panelTone}"></rect>
        ${highlighted ? `<rect class="path-cell-highlight" x="${x + 6}" y="${y + 6}" width="${size - 12}" height="${size - 12}" rx="10"></rect>` : ""}
        <text x="${x + 11}" y="${y + 18}" fill="#f3c77b" opacity="0.72" font-family="Trebuchet MS, sans-serif" font-size="13" font-weight="800">${cellNumber}</text>
        ${marked ? renderSafeMark(x, y, size) : ""}
      </g>
    `;
  }

  function renderSafeMark(x, y, size) {
    const pad = 30;
    return `
      <g opacity="0.95">
        <path d="M${x + pad} ${y + pad} L${x + size - pad} ${y + size - pad}" stroke="#e0ae55" stroke-width="7" stroke-linecap="square"></path>
        <path d="M${x + size - pad} ${y + pad} L${x + pad} ${y + size - pad}" stroke="#e0ae55" stroke-width="7" stroke-linecap="square"></path>
      </g>
    `;
  }

  function renderBases() {
    return `
      <g font-family="Trebuchet MS, sans-serif" font-weight="900">
        <text x="58" y="53" fill="#ff8b14" font-size="24">BOT / BORA</text>
        <text x="58" y="713" fill="#1cc7ff" font-size="24">YOU / BLUE</text>
      </g>
    `;
  }

  function renderPieces(state, legalPawnIds, animationOverride) {
    const occupancy = {};
    state.pawns.forEach((pawn) => {
      const override = animationOverride[pawn.id];
      let slotKey = "base";
      let cellId = null;
      if (override && override.cellId) {
        cellId = override.cellId;
        slotKey = cellId;
      } else {
        const display = RulesEngine.getPawnDisplayState(state, pawn);
        cellId = display.cellId;
        slotKey = display.status === "BASE" ? `base-${pawn.playerId}` : display.status === "FINISHED" ? "finish" : cellId;
      }
      occupancy[slotKey] = occupancy[slotKey] || [];
      occupancy[slotKey].push(pawn.id);
    });

    return state.pawns.map((pawn) => {
      const override = animationOverride[pawn.id];
      const display = override && override.cellId
        ? { status: "OUTER", cellId: override.cellId }
        : RulesEngine.getPawnDisplayState(state, pawn);
      const slotKey = display.status === "BASE" ? `base-${pawn.playerId}` : display.status === "FINISHED" ? "finish" : display.cellId;
      const stack = occupancy[slotKey] || [];
      const index = stack.indexOf(pawn.id);
      const point = getPiecePoint(display, pawn.playerId, index, display.status);
      const isLegal = legalPawnIds.includes(pawn.id);
      const playerStyle = CONFIG.players[pawn.playerId];
      const scale = override && override.scale ? override.scale : isLegal ? 1.06 : 1;
      const visualClass = isLegal
        ? "pawn-legal"
        : display.status === "BASE"
          ? "pawn-illegal"
          : "pawn-resting";
      return `
        <g class="pawn-piece ${visualClass} ${override && override.bouncing ? "pawn-step-bounce" : ""}" data-pawn-id="${pawn.id}" data-status="${pawn.status}" data-progress="${pawn.progress}" style="transform-origin:${point.x}px ${point.y}px; cursor:${isLegal ? "pointer" : "default"};">
          ${isLegal ? `<circle cx="${point.x}" cy="${point.y}" r="32" fill="${playerStyle.glow}" opacity="0.22">
            <animate attributeName="r" values="28;36;28" dur="1.2s" repeatCount="indefinite"></animate>
          </circle>` : ""}
          <g filter="url(#pieceShadow)" transform="translate(${point.x} ${point.y}) scale(${scale})">
            <ellipse cx="0" cy="19" rx="22" ry="7" fill="${pawn.playerId === "human" ? "#00368d" : "#a52e00"}" opacity="0.9"></ellipse>
            <path d="M-19 16 C-17 8,-10 5,-8-3 C-5-10,5-10,8-3 C10 5,17 8,19 16 C11 22,-11 22,-19 16Z" fill="url(#${pawn.playerId === "human" ? "humanPawn" : "botPawn"})" stroke="${pawn.playerId === "human" ? "#00368d" : "#9b2800"}" stroke-width="2"></path>
            <rect x="-6" y="-13" width="12" height="9" rx="4" fill="url(#${pawn.playerId === "human" ? "humanPawn" : "botPawn"})"></rect>
            <circle cx="0" cy="-20" r="11" fill="url(#${pawn.playerId === "human" ? "humanPawn" : "botPawn"})" stroke="${pawn.playerId === "human" ? "#00368d" : "#9b2800"}" stroke-width="2"></circle>
            <circle cx="-4" cy="-24" r="4" fill="rgba(255,255,255,0.48)"></circle>
            <path d="M-12 11 Q0 16 12 11" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2"></path>
          </g>
        </g>
      `;
    }).join("");
  }

  function getPiecePoint(display, playerId, stackIndex, status) {
    if (status === "BASE") {
      const y = playerId === "human" ? 704 : 49;
      const x = 360 + stackIndex * 56;
      return { x, y };
    }
    if (status === "FINISHED") {
      const offsets = [
        [-16, -16], [16, -16], [-16, 16], [16, 16]
      ];
      const [dx, dy] = offsets[stackIndex % offsets.length];
      return { x: 320 + dx, y: 358 + dy };
    }
    const cellPoint = getVisualPointForCell(display.cellId);
    const offsets = [
      [-16, -16], [16, -16], [-16, 16], [16, 16]
    ];
    const [dx, dy] = offsets[stackIndex % offsets.length];
    return { x: cellPoint.x + dx, y: cellPoint.y + dy };
  }

  function getVisualPointForCell(cellId) {
    const [row, col] = cellId.split("-").map(Number);
    return {
      x: 50 + col * 108 + 52,
      y: 96 + row * 108 + 52
    };
  }

  function renderCowries(container, results, rolling) {
    container.innerHTML = results.map((result) => `
      <div class="cowrie ${result ? "open" : "closed"} ${rolling ? "rolling" : ""}">
        <div class="cowrie-shell"></div>
        <div class="cowrie-label">${result ? "Open" : "Closed"}</div>
      </div>
    `).join("");
  }

  function runGameTests() {
    const assert = (condition, label) => {
      if (!condition) {
        throw new Error(`Test failed: ${label}`);
      }
      console.log(`PASS: ${label}`);
    };

    const state = createTestState();
    assert(Game.rollToValue([0, 0, 0, 0]) === 8, "cowrie sum 0 -> 8");
    assert(Game.rollToValue([1, 1, 1, 1]) === 4, "cowrie sum 4 -> 4");
    assert(RulesEngine.isBonusRoll(4), "bonus for 4");
    assert(RulesEngine.isBonusRoll(8), "bonus for 8");
    assert(RulesEngine.canEnterBoard(4), "pawn enters board on 4");
    assert(RulesEngine.canEnterBoard(8), "pawn enters board on 8");
    assert(!RulesEngine.canEnterBoard(1) && !RulesEngine.canEnterBoard(2) && !RulesEngine.canEnterBoard(3), "cannot enter board on 1/2/3");
    assert(BOARD.routes.human.outer[1] === "4-3", "human moves right from start");
    assert(BOARD.routes.human.outer[4] === "2-4", "human four-step move reaches right crossed square");
    assert(BOARD.routes.bot.outer[1] === "0-1", "bot moves left from start");
    const numberedHumanRoute = BOARD.routes.human.outer
      .concat(BOARD.routes.human.inner, BOARD.centerId)
      .map((cellId) => {
        const [row, col] = cellId.split("-").map(Number);
        return row * CONFIG.boardSize + col + 1;
      });
    assert(numberedHumanRoute.join("-") === "23-24-25-20-15-10-5-4-3-2-1-6-11-16-21-22-17-12-7-8-9-14-19-18-13", "full numbered human route");

    const legalOnFour = RulesEngine.getLegalMoves(state, "human", 4);
    assert(legalOnFour.length === 4 && legalOnFour.every((move) => move.type === "ENTER"), "legal pawn calculation");

    const humanPawn = state.pawnMap["human-1"];
    humanPawn.status = "OUTER";
    humanPawn.progress = 2;
    const botPawn = state.pawnMap["bot-1"];
    botPawn.status = "OUTER";
    botPawn.progress = 12;
    const safeMove = RulesEngine.getLegalMoves(state, "human", 2).find((move) => move.pawnId === "human-1");
    const safeLanding = safeMove.simulation.path[safeMove.simulation.path.length - 1];
    assert(safeLanding === "2-4", "safe test lands on crossed square");
    const safeResult = RulesEngine.applyMove(state, safeMove, 2);
    assert(!safeResult.events.find((event) => event.type === "CAPTURE"), "safe-square capture prevention");

    const captureState = createTestState();
    const attacker = captureState.pawnMap["human-1"];
    const target = captureState.pawnMap["bot-1"];
    attacker.status = "OUTER";
    attacker.progress = 1;
    target.status = "OUTER";
    target.progress = 11;
    const captureMove = RulesEngine.getLegalMoves(captureState, "human", 2).find((move) => move.pawnId === "human-1");
    const captureResult = RulesEngine.applyMove(captureState, captureMove, 2);
    assert(captureResult.events.some((event) => event.type === "CAPTURE"), "normal capture");
    assert(target.status === "BASE", "captured pawn returns to base");
    assert(captureState.players.human.hasCapturedOpponent, "first capture unlocks inner route");

    const innerBlocked = createTestState();
    const runner = innerBlocked.pawnMap["human-1"];
    runner.status = "OUTER";
    runner.progress = 15;
    const blockedMove = RulesEngine.getLegalMoves(innerBlocked, "human", 1).find((move) => move.pawnId === "human-1");
    assert(!blockedMove && runner.progress === 15, "pawn waits at inner gate before capture");

    const gateAttacker = innerBlocked.pawnMap["bot-1"];
    gateAttacker.status = "OUTER";
    gateAttacker.progress = 6;
    const gateCaptureMove = RulesEngine.getLegalMoves(innerBlocked, "bot", 1).find((move) => move.pawnId === "bot-1");
    const gateCaptureResult = RulesEngine.applyMove(innerBlocked, gateCaptureMove, 1);
    assert(gateCaptureResult.events.some((event) => event.type === "CAPTURE") && runner.status === "BASE", "waiting pawn remains capturable");

    runner.status = "OUTER";
    runner.progress = 15;
    innerBlocked.players.human.hasCapturedOpponent = true;
    const innerMove = RulesEngine.getLegalMoves(innerBlocked, "human", 1).find((move) => move.pawnId === "human-1");
    assert(innerMove.simulation.progress === 16 && innerMove.simulation.path[0] === "3-1", "inner route enters at cell 17 after capture");

    const twoStepInnerMove = RulesEngine.getLegalMoves(innerBlocked, "human", 2).find((move) => move.pawnId === "human-1");
    assert(twoStepInnerMove.simulation.path.join(",") === "3-1,2-1", "cell 22 plus 2 follows 17 then 12");

    const finishState = createTestState();
    finishState.players.human.hasCapturedOpponent = true;
    const finisher = finishState.pawnMap["human-1"];
    finisher.status = "INNER";
    finisher.progress = 21;
    const exactFruitMove = RulesEngine.getLegalMoves(finishState, "human", 3).find((move) => move.pawnId === "human-1");
    assert(exactFruitMove && exactFruitMove.simulation.path.join(",") === "3-3,3-2,2-2", "cell 14 plus 3 follows 19, 18, then 13");
    assert(!RulesEngine.getLegalMoves(finishState, "human", 4).find((move) => move.pawnId === "human-1"), "overshoot rejected");

    const winState = createTestState();
    winState.players.human.finishedCount = 3;
    winState.players.human.hasCapturedOpponent = true;
    ["human-1", "human-2", "human-3"].forEach((id) => {
      winState.pawnMap[id].status = "FINISHED";
      winState.pawnMap[id].progress = 24;
    });
    const last = winState.pawnMap["human-4"];
    last.status = "INNER";
    last.progress = 23;
    const winMove = RulesEngine.getLegalMoves(winState, "human", 1).find((move) => move.pawnId === "human-4");
    const winResult = RulesEngine.applyMove(winState, winMove, 1);
    assert(winResult.winner === "human", "fourth finished pawn triggers win");

    return "All Gattabara tests passed";
  }

  function runSmokeSimulation(gameCount = 12) {
    let discardedStalemates = 0;
    for (let i = 0; i < gameCount; i += 1) {
      const state = createTestState();
      let turn = 0;
      while (!state.winner && turn < 2000) {
        const playerId = state.currentPlayerId;
        const roll = CONFIG.rolls[randomInt(0, CONFIG.rolls.length - 1)];
        const legalMoves = RulesEngine.getLegalMoves(state, playerId, roll);
        if (!legalMoves.length) {
          state.currentPlayerId = playerId === "human" ? "bot" : "human";
          turn += 1;
          continue;
        }
        const move = Bot.chooseMove(state, roll, legalMoves);
        const result = RulesEngine.applyMove(state, move, roll);
        if (result.winner) {
          state.winner = result.winner;
          break;
        }
        if (!result.extraTurn) {
          state.currentPlayerId = playerId === "human" ? "bot" : "human";
        }
        turn += 1;
      }
      if (!state.winner) {
        discardedStalemates += 1;
        if (discardedStalemates > 50) {
          throw new Error("Smoke simulation exceeded stalemate retry limit");
        }
        i -= 1;
      }
    }
    return `${gameCount} smoke simulations reached GAME_OVER (${discardedStalemates} stalemates discarded)`;
  }

  function createTestState() {
    const pawns = [];
    Object.keys(CONFIG.players).forEach((playerId) => {
      for (let i = 0; i < CONFIG.pieceCount; i += 1) {
        pawns.push({
          id: `${playerId}-${i + 1}`,
          playerId,
          status: "BASE",
          progress: -1,
          finished: false
        });
      }
    });
    return {
      phase: PHASES.WAITING_FOR_ROLL,
      currentPlayerId: "human",
      players: {
        human: { id: "human", name: "You", hasCapturedOpponent: false, finishedCount: 0 },
        bot: { id: "bot", name: "Bot Bora", hasCapturedOpponent: false, finishedCount: 0 }
      },
      pawns,
      pawnMap: Object.fromEntries(pawns.map((pawn) => [pawn.id, pawn])),
      currentRoll: null,
      cowrieResults: [0, 0, 0, 0],
      winner: null
    };
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function vibrate(pattern) {
    if (navigator.vibrate) {
      navigator.vibrate(pattern);
    }
  }

  function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function formatRollText(value) {
    if (!value) {
      return "-";
    }
    if (value === 4) {
      return "4 CHAMMA";
    }
    if (value === 8) {
      return "8 ASHTA";
    }
    return String(value);
  }

  window.runGameTests = runGameTests;
  window.runSmokeSimulation = runSmokeSimulation;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => Game.init(), { once: true });
  } else {
    Game.init();
  }

  if (SELF_TEST_MODE) {
    setTimeout(() => {
      try {
        console.log(runGameTests());
        console.log(runSmokeSimulation());
      } catch (error) {
        console.error(error);
      }
    }, 50);
  }
})();
