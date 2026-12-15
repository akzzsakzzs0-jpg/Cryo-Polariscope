(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const overlay = document.getElementById("gameOverlay");
  const overlayButton = document.getElementById("overlayButton");
  const moveButtons = Array.from(document.querySelectorAll(".move-button[data-dx]"));
  const filterButtons = [
    document.getElementById("rotateFilterLeft"),
    document.getElementById("rotateFilterRight")
  ];
  const valveButtons = Array.from(document.querySelectorAll(".valve-option"));
  const soundButton = document.getElementById("soundButton");
  const hudMessage = document.getElementById("hudMessage");

  const levels = [
    {
      name: "Frostline",
      title: "Ice-core survey",
      description: "Set Crossflow, align the 60° polarizer, and reach extraction.",
      moves: 12,
      filterTarget: 60,
      valveTarget: 1,
      map: [
        "#########",
        "#S..#..E#",
        "#.#.#.#.#",
        "#.#R.PVF#",
        "#...###.#",
        "#F......#",
        "#########"
      ]
    },
    {
      name: "Blue Maw",
      title: "Deep-ice recovery",
      description: "Set Deep Freeze, align the 120° polarizer, and reach extraction.",
      moves: 21,
      filterTarget: 120,
      valveTarget: 2,
      map: [
        "###########",
        "#S...#...E#",
        "#.#..#.#..#",
        "#.#R...F..#",
        "#...##....#",
        "#F.R.PV#..#",
        "#...#....F#",
        "###########"
      ]
    }
  ];

  const valveArrangements = [
    { name: "Rime", shortName: "Rime", icon: "❄" },
    { name: "Crossflow", shortName: "Flow", icon: "⇄" },
    { name: "Deep Freeze", shortName: "Deep", icon: "◆" }
  ];

  const state = {
    phase: "menu",
    levelIndex: 0,
    map: levels[0].map.map((row) => row.split("")),
    player: { x: 1, y: 1 },
    movesLeft: levels[0].moves,
    filterAngle: 30,
    valveArrangement: 0,
    integrity: 3,
    refunds: 0,
    collected: new Set(),
    effects: [],
    stars: [],
    width: 900,
    height: 570,
    pixelRatio: 1,
    frameTime: 0,
    shakeUntil: 0,
    messageUntil: 0,
    overlayAction: null,
    soundEnabled: false,
    audioContext: null
  };

  const colors = {
    floor: "#184a62",
    wall: "#10172d",
    grid: "rgba(141, 207, 231, .28)",
    cyan: "#62e5f5",
    red: "#ff8291",
    green: "#82f2b1"
  };

  function getMetrics() {
    const level = levels[state.levelIndex] || levels[0];
    const rows = level.map.length;
    const columns = level.map[0].length;
    const cell = Math.min((state.width - 44) / columns, (state.height - 44) / rows);
    return {
      cell,
      x: (state.width - cell * columns) / 2,
      y: (state.height - cell * rows) / 2,
      rows,
      columns
    };
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    state.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    state.width = rect.width;
    state.height = rect.height;
    canvas.width = Math.round(rect.width * state.pixelRatio);
    canvas.height = Math.round(rect.height * state.pixelRatio);
    ctx.setTransform(state.pixelRatio, 0, 0, state.pixelRatio, 0, 0);
    state.effects.length = 0;
    state.stars = Array.from({ length: Math.min(42, Math.round(rect.width / 16)) }, (_, index) => ({
      x: (index * 97.31 + 23) % rect.width,
      y: (index * 61.73 + 17) % rect.height,
      radius: .5 + (index % 3) * .35,
      alpha: .12 + (index % 5) * .055
    }));
  }

  function startLevel(index) {
    state.levelIndex = index;
    const level = levels[index];
    state.map = level.map.map((row) => row.split(""));
    state.movesLeft = level.moves;
    state.filterAngle = 30;
    state.valveArrangement = 0;
    state.integrity = 3;
    state.refunds = 0;
    state.collected = new Set();
    state.effects = [];
    state.shakeUntil = 0;
    state.phase = "playing";

    for (let y = 0; y < state.map.length; y++) {
      const x = state.map[y].indexOf("S");
      if (x !== -1) {
        state.player = { x, y };
        break;
      }
    }

    overlay.classList.add("hidden");
    document.getElementById("levelLabel").textContent = `LEVEL ${index + 1} / ${levels.length}`;
    document.getElementById("missionTitle").textContent = level.title;
    document.getElementById("missionDescription").textContent = level.description;
    document.getElementById("levelValue").innerHTML = `${String(index + 1).padStart(2, "0")} <small>/ ${String(levels.length).padStart(2, "0")}</small>`;
    document.getElementById("levelName").textContent = level.name;
    document.getElementById("runStatus").dataset.state = "playing";
    document.getElementById("statusText").textContent = "Survey in progress";
    setMessage("Collect the cyan crystals to refund moves.", "info");
    updateHud();
    playTone("start");
  }

  function showOverlay({ icon, eyebrow, title, message, button, action }) {
    document.getElementById("overlayIcon").textContent = icon;
    document.getElementById("overlayEyebrow").textContent = eyebrow;
    document.getElementById("overlayTitle").textContent = title;
    document.getElementById("overlayMessage").textContent = message;
    overlayButton.textContent = button;
    state.overlayAction = action;
    overlay.classList.remove("hidden");
    overlayButton.focus({ preventScroll: true });
  }

  function finishLevel(won, reason) {
    if (state.phase !== "playing") return;
    state.phase = won ? "won" : "lost";
    const status = document.getElementById("runStatus");
    status.dataset.state = won ? "won" : "lost";

    if (!won) {
      document.getElementById("statusText").textContent = "Survey lost";
      document.getElementById("effectMessage").textContent = reason;
      setMessage(reason, "danger");
      burstAtPlayer(colors.red, 22);
      playTone("lose");
      showOverlay({
        icon: "✕",
        eyebrow: "Signal lost",
        title: "Survey ended",
        message: `${reason} Restart the level and plan a safer route.`,
        button: "Retry level",
        action: () => startLevel(state.levelIndex)
      });
      updateHud();
      return;
    }

    burstAtPlayer(colors.green, 26);
    playTone("win");
    updateHud();
    if (state.levelIndex + 1 < levels.length) {
      document.getElementById("statusText").textContent = "Level secured";
      document.getElementById("effectMessage").textContent = "Beacon reached — next sector unlocked.";
      setMessage("Sector secure. Level 2 unlocked.", "good");
      showOverlay({
        icon: "✦",
        eyebrow: "Level secured",
        title: "Beacon reached",
        message: `Level ${state.levelIndex + 1} complete. Your drone is clear to enter the next sector.`,
        button: "Continue to Level 2",
        action: () => startLevel(state.levelIndex + 1)
      });
    } else {
      document.getElementById("statusText").textContent = "Mission complete";
      document.getElementById("effectMessage").textContent = "Both sectors cleared. Great navigation.";
      setMessage("All sectors cleared. Mission complete!", "good");
      showOverlay({
        icon: "❄",
        eyebrow: "Mission complete",
        title: "Ice recovered",
        message: "Both cryogenic sectors are secure. You guided the drone through the fractures and recovered the core.",
        button: "Play again",
        action: () => startLevel(0)
      });
    }
  }

  function tileAt(x, y) {
    if (y < 0 || y >= state.map.length || x < 0 || x >= state.map[0].length) return "#";
    return state.map[y][x];
  }

  function move(dx, dy) {
    if (state.phase !== "playing") return;
    const nextX = state.player.x + dx;
    const nextY = state.player.y + dy;
    const tile = tileAt(nextX, nextY);
    if (tile === "P" && state.filterAngle !== levels[state.levelIndex].filterTarget) {
      const target = levels[state.levelIndex].filterTarget;
      setMessage(`Polarizer gate locked — align the analyzer to ${target}° first.`, "info");
      document.getElementById("effectMessage").textContent = `Gate locked: align to ${target}°`;
      playTone("blocked");
      return;
    }
    if (tile === "V" && state.valveArrangement !== levels[state.levelIndex].valveTarget) {
      const target = valveArrangements[levels[state.levelIndex].valveTarget].name;
      setMessage(`Frost valve locked — select ${target} to open this passage.`, "info");
      document.getElementById("effectMessage").textContent = `Valve locked: ${target} required`;
      playTone("blocked");
      return;
    }
    if (tile === "#") {
      document.getElementById("effectMessage").textContent = "Solid ice — choose another route.";
      playTone("blocked");
      return;
    }

    state.movesLeft -= 1;
    state.player = { x: nextX, y: nextY };
    document.getElementById("effectMessage").textContent = "Drone moved.";
    playTone("move");

    const key = `${nextX},${nextY}`;
    if (tile === "R" && !state.collected.has(key)) {
      state.collected.add(key);
      state.movesLeft += 3;
      state.refunds += 1;
      setMessage("Refund crystal collected: +3 moves.", "good");
      document.getElementById("effectMessage").textContent = "Move refund secured: +3.";
      burstAtPlayer(colors.cyan, 18);
      playTone("refund");
    }

    if (tile === "F") {
      state.movesLeft -= 2;
      state.integrity -= 1;
      state.shakeUntil = performance.now() + 230;
      setMessage("Frost fracture! −2 extra moves and −1 integrity.", "danger");
      document.getElementById("effectMessage").textContent = "Fracture hit — move budget and integrity lost.";
      burstAtPlayer(colors.red, 18);
      playTone("hazard");
    }

    updateHud();
    if (tile === "E") {
      finishLevel(true);
    } else if (state.integrity <= 0) {
      finishLevel(false, "Drone integrity depleted.");
    } else if (state.movesLeft <= 0) {
      finishLevel(false, "Move budget exhausted before reaching the beacon.");
    }
  }

  function rotateFilter(direction) {
    if (state.phase !== "playing" || state.movesLeft <= 0) return;
    state.filterAngle = (state.filterAngle + direction * 15 + 360) % 360;
    state.movesLeft -= 1;
    const aligned = state.filterAngle === levels[state.levelIndex].filterTarget;
    setMessage(
      aligned ? `Analyzer aligned at ${state.filterAngle}° — polarized gate unlocked.` : `Analyzer rotated to ${state.filterAngle}°. Gate target: ${levels[state.levelIndex].filterTarget}°.`,
      aligned ? "good" : "info"
    );
    document.getElementById("effectMessage").textContent = aligned ? "Polarized gate unlocked." : `Analyzer angle: ${state.filterAngle}°`;
    playTone("rotate");
    updateHud();
    if (state.movesLeft <= 0) finishLevel(false, "Move budget exhausted while rotating the analyzer.");
  }

  function setValveArrangement(index) {
    if (state.phase !== "playing" || !Number.isInteger(index) || index < 0 || index >= valveArrangements.length) return;
    if (index === state.valveArrangement) return;
    if (state.movesLeft <= 0) return;
    state.valveArrangement = index;
    state.movesLeft -= 1;
    const ready = index === levels[state.levelIndex].valveTarget;
    const arrangement = valveArrangements[index].name;
    setMessage(
      ready ? `${arrangement} arrangement set — frost-valve gate unlocked.` : `${arrangement} arrangement selected. Check the gate requirement.`,
      ready ? "good" : "info"
    );
    document.getElementById("effectMessage").textContent = `${arrangement} valve arrangement active.`;
    playTone("valve");
    updateHud();
    if (state.movesLeft <= 0) finishLevel(false, "Move budget exhausted while tuning the frost valve.");
  }

  function cycleValveArrangement(direction) {
    const next = (state.valveArrangement + direction + valveArrangements.length) % valveArrangements.length;
    setValveArrangement(next);
  }

  function updateHud() {
    const level = levels[state.levelIndex] || levels[0];
    const maxMoves = level.moves;
    document.getElementById("movesValue").textContent = Math.max(0, state.movesLeft);
    document.getElementById("budgetBar").style.width = `${Math.max(0, Math.min(100, state.movesLeft / maxMoves * 100))}%`;
    document.getElementById("budgetBar").classList.toggle("low", state.movesLeft <= Math.ceil(maxMoves * .3));
    document.getElementById("integrityValue").textContent = `${"♥ ".repeat(Math.max(0, state.integrity))}${"♡ ".repeat(Math.max(0, 3 - state.integrity))}`.trim();
    document.getElementById("refundValue").textContent = state.refunds;
    document.getElementById("droneCoords").textContent = `${String.fromCharCode(65 + state.player.x)}${state.player.y + 1}`;
    document.getElementById("filterAngleValue").textContent = state.filterAngle;
    document.getElementById("filterTargetValue").textContent = level.filterTarget;
    document.getElementById("filterDial").style.setProperty("--filter-angle", `${state.filterAngle}deg`);
    const aligned = state.filterAngle === level.filterTarget;
    const filterStatus = document.getElementById("filterStatus");
    filterStatus.textContent = aligned ? "Gate aligned" : "Gate locked";
    filterStatus.dataset.aligned = String(aligned);
    const arrangement = valveArrangements[state.valveArrangement];
    const targetArrangement = valveArrangements[level.valveTarget];
    document.getElementById("valveName").textContent = arrangement.name;
    document.getElementById("valveTargetName").textContent = targetArrangement.name;
    document.getElementById("valveIcon").textContent = arrangement.icon;
    const valveReady = state.valveArrangement === level.valveTarget;
    const valveStatus = document.getElementById("valveStatus");
    valveStatus.textContent = valveReady ? "Valve gate unlocked" : "Valve gate locked";
    valveStatus.dataset.ready = String(valveReady);
    valveButtons.forEach((button, index) => {
      button.setAttribute("aria-pressed", String(index === state.valveArrangement));
      button.disabled = state.phase !== "playing" || state.movesLeft <= 0;
    });
    moveButtons.forEach((button) => { button.disabled = state.phase !== "playing"; });
    filterButtons.forEach((button) => { button.disabled = state.phase !== "playing" || state.movesLeft <= 0; });
  }

  function setMessage(text, tone) {
    document.getElementById("messageText").textContent = text;
    document.getElementById("messageIcon").textContent = tone === "good" ? "✓" : tone === "danger" ? "⚠" : "◉";
    hudMessage.dataset.tone = tone;
  }

  function burstAtPlayer(color, count) {
    const metrics = getMetrics();
    const cell = metrics.cell;
    const x = metrics.x + (state.player.x + .5) * cell;
    const y = metrics.y + (state.player.y + .5) * cell;
    const room = Math.max(0, 90 - state.effects.length);
    for (let i = 0; i < Math.min(count, room); i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 28 + Math.random() * 95;
      state.effects.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: .35 + Math.random() * .5,
        maxLife: .85,
        radius: 1.5 + Math.random() * 2.4,
        color
      });
    }
  }

  function playTone(type) {
    if (!state.soundEnabled || !state.audioContext) return;
    const presets = {
      move: [340, .045, "sine"],
      blocked: [120, .075, "triangle"],
      rotate: [520, .08, "sine"],
      valve: [430, .12, "triangle"],
      refund: [720, .18, "sine"],
      hazard: [95, .22, "sawtooth"],
      win: [880, .32, "sine"],
      lose: [150, .35, "triangle"],
      start: [490, .12, "sine"]
    };
    const [frequency, duration, waveform] = presets[type];
    const now = state.audioContext.currentTime;
    const oscillator = state.audioContext.createOscillator();
    const gain = state.audioContext.createGain();
    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(frequency, now);
    gain.gain.setValueAtTime(.0001, now);
    gain.gain.exponentialRampToValueAtTime(.075, now + .012);
    gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(state.audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  function draw(time) {
    const dt = state.frameTime ? Math.min((time - state.frameTime) / 1000, .05) : 0;
    state.frameTime = time;
    ctx.clearRect(0, 0, state.width, state.height);
    const background = ctx.createLinearGradient(0, 0, state.width, state.height);
    background.addColorStop(0, "#0b1c31");
    background.addColorStop(.55, "#172542");
    background.addColorStop(1, "#081a2a");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, state.width, state.height);

    for (const star of state.stars) {
      ctx.globalAlpha = star.alpha * (.8 + Math.sin(time / 900 + star.x) * .2);
      ctx.fillStyle = "#b8edff";
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const metrics = getMetrics();
    ctx.save();
    if (time < state.shakeUntil) {
      ctx.translate((Math.random() - .5) * 5, (Math.random() - .5) * 5);
    }
    drawBoard(metrics, time);
    drawEffects(dt);
    ctx.restore();
    requestAnimationFrame(draw);
  }

  function drawBoard(metrics, time) {
    const { cell, x: startX, y: startY } = metrics;
    const floorColors = state.levelIndex === 0
      ? ["#184a62", "#1a4168", "#1c5360", "#203e69"]
      : ["#23435f", "#293f6b", "#214d65", "#303e70"];
    for (let y = 0; y < state.map.length; y++) {
      for (let x = 0; x < state.map[y].length; x++) {
        const px = startX + x * cell;
        const py = startY + y * cell;
        const tile = state.map[y][x];
        const inset = Math.max(1, cell * .045);
        const size = cell - inset * 2;

        ctx.fillStyle = tile === "#" ? colors.wall : floorColors[(x + y * 2) % floorColors.length];
        roundedRect(px + inset, py + inset, size, size, Math.max(3, cell * .1));
        ctx.fill();
        ctx.strokeStyle = tile === "#" ? "rgba(137, 147, 205, .2)" : colors.grid;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        if (tile === "F") drawFracture(px, py, cell, time);
        if (tile === "R" && !state.collected.has(`${x},${y}`)) drawRefund(px, py, cell, time);
        if (tile === "P") drawPolarizerGate(px, py, cell, time);
        if (tile === "V") drawValveGate(px, py, cell, time);
        if (tile === "E") drawExit(px, py, cell, time);
        if (tile === "S" && state.phase !== "playing" && state.phase !== "won" && state.phase !== "lost") {
          ctx.fillStyle = "rgba(98, 229, 245, .12)";
          ctx.fillRect(px + inset, py + inset, size, size);
        }
      }
    }
    drawPlayer(startX + (state.player.x + .5) * cell, startY + (state.player.y + .5) * cell, cell, time);
  }

  function drawFracture(x, y, cell, time) {
    const pulse = .38 + (Math.sin(time / 170) + 1) * .14;
    const cx = x + cell / 2, cy = y + cell / 2, radius = cell * .28;
    ctx.save();
    ctx.fillStyle = `rgba(255, 91, 113, ${pulse * .17})`;
    ctx.beginPath(); ctx.arc(cx, cy, radius * 1.55, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255, 130, 145, ${pulse})`;
    ctx.lineWidth = Math.max(1.3, cell * .025);
    ctx.lineCap = "round";
    for (let branch = 0; branch < 3; branch++) {
      const angle = branch * Math.PI * 2 / 3 + .28;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      const mx = cx + Math.cos(angle) * radius * .55;
      const my = cy + Math.sin(angle) * radius * .55;
      ctx.lineTo(mx, my);
      ctx.lineTo(cx + Math.cos(angle + .38) * radius, cy + Math.sin(angle + .38) * radius);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawRefund(x, y, cell, time) {
    const cx = x + cell / 2, cy = y + cell / 2;
    const radius = cell * (.15 + Math.sin(time / 240 + x) * .012);
    ctx.save();
    ctx.shadowColor = colors.cyan;
    ctx.shadowBlur = cell * .22;
    ctx.translate(cx, cy);
    ctx.rotate(time / 1500);
    ctx.beginPath();
    ctx.moveTo(0, -radius * 1.35);
    ctx.lineTo(radius * .78, 0);
    ctx.lineTo(0, radius * 1.35);
    ctx.lineTo(-radius * .78, 0);
    ctx.closePath();
    ctx.fillStyle = "rgba(98, 229, 245, .32)";
    ctx.fill();
    ctx.strokeStyle = colors.cyan;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "rgba(198, 247, 255, .86)";
    ctx.font = `700 ${Math.max(8, cell * .12)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("+3", cx, cy + cell * .37);
  }

  function drawExit(x, y, cell, time) {
    const cx = x + cell / 2, cy = y + cell / 2;
    const radius = cell * (.22 + Math.sin(time / 290) * .018);
    ctx.save();
    ctx.shadowColor = colors.green;
    ctx.shadowBlur = cell * .24;
    ctx.strokeStyle = colors.green;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "rgba(130, 242, 177, .13)";
    ctx.beginPath(); ctx.arc(cx, cy, radius * .67, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#c9ffdd";
    ctx.font = `700 ${Math.max(8, cell * .22)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("E", cx, cy);
    ctx.textBaseline = "alphabetic";
  }

  function drawPolarizerGate(x, y, cell, time) {
    const cx = x + cell / 2, cy = y + cell / 2;
    const targetAngle = levels[state.levelIndex].filterTarget;
    const aligned = state.filterAngle === targetAngle;
    const radius = cell * (.29 + Math.sin(time / 300) * .012);
    ctx.save();
    ctx.shadowColor = aligned ? colors.green : "#a78bfa";
    ctx.shadowBlur = cell * .2;
    ctx.fillStyle = aligned ? "rgba(130, 242, 177, .13)" : "rgba(167, 139, 250, .13)";
    ctx.beginPath(); ctx.arc(cx, cy, radius * 1.3, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = aligned ? colors.green : "rgba(167, 139, 250, .85)";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.stroke();
    ctx.translate(cx, cy);
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(2, cell * .045);
    ctx.beginPath();
    ctx.rotate(targetAngle * Math.PI / 180);
    ctx.moveTo(-radius * .72, 0);
    ctx.lineTo(radius * .72, 0);
    ctx.strokeStyle = aligned ? colors.green : "rgba(167, 139, 250, .9)";
    ctx.stroke();
    ctx.rotate((state.filterAngle - targetAngle) * Math.PI / 180);
    ctx.beginPath();
    ctx.moveTo(-radius * .56, 0);
    ctx.lineTo(radius * .56, 0);
    ctx.strokeStyle = colors.cyan;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = aligned ? "#c9ffdd" : "#e2d9ff";
    ctx.font = `700 ${Math.max(8, cell * .12)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("POL", cx, cy + cell * .39);
  }

  function drawValveGate(x, y, cell, time) {
    const cx = x + cell / 2, cy = y + cell / 2;
    const target = levels[state.levelIndex].valveTarget;
    const ready = state.valveArrangement === target;
    const radius = cell * (.27 + Math.sin(time / 330) * .012);
    ctx.save();
    ctx.shadowColor = ready ? colors.green : "#62e5f5";
    ctx.shadowBlur = cell * .18;
    ctx.strokeStyle = ready ? colors.green : "rgba(98, 229, 245, .8)";
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.stroke();
    ctx.translate(cx, cy);
    ctx.rotate(state.valveArrangement * Math.PI / 3);
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(2, cell * .045);
    ctx.beginPath();
    ctx.moveTo(-radius * .58, 0);
    ctx.lineTo(radius * .58, 0);
    ctx.moveTo(0, -radius * .48);
    ctx.lineTo(0, radius * .48);
    ctx.strokeStyle = ready ? "#c9ffdd" : "#baf6ff";
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = ready ? "#c9ffdd" : "#baf6ff";
    ctx.font = `700 ${Math.max(8, cell * .11)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("VALVE", cx, cy + cell * .39);
  }

  function drawPlayer(cx, cy, cell, time) {
    const radius = cell * .22;
    ctx.save();
    ctx.shadowColor = colors.cyan;
    ctx.shadowBlur = cell * .28;
    ctx.fillStyle = "rgba(98, 229, 245, .18)";
    ctx.beginPath(); ctx.arc(cx, cy, radius * 1.45, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#baf6ff";
    ctx.strokeStyle = "#46bfd6";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy + Math.sin(time / 170) * 1.2, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#0e3c50";
    ctx.beginPath(); ctx.arc(cx, cy, radius * .37, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawEffects(dt) {
    for (let index = state.effects.length - 1; index >= 0; index--) {
      const particle = state.effects[index];
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= .985;
      particle.vy *= .985;
      if (particle.life <= 0) {
        state.effects.splice(index, 1);
        continue;
      }
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function roundedRect(x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  moveButtons.forEach((button) => {
    button.addEventListener("click", () => move(Number(button.dataset.dx), Number(button.dataset.dy)));
  });
  document.getElementById("rotateFilterLeft").addEventListener("click", () => rotateFilter(-1));
  document.getElementById("rotateFilterRight").addEventListener("click", () => rotateFilter(1));
  valveButtons.forEach((button) => {
    button.addEventListener("click", () => setValveArrangement(Number(button.dataset.valve)));
  });

  document.getElementById("restartButton").addEventListener("click", () => {
    startLevel(state.levelIndex);
  });
  overlayButton.addEventListener("click", () => {
    if (state.overlayAction) state.overlayAction();
  });
  document.addEventListener("keydown", (event) => {
    if (event.repeat || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
    const directions = {
      ArrowUp: [0, -1], w: [0, -1],
      ArrowDown: [0, 1], s: [0, 1],
      ArrowLeft: [-1, 0], a: [-1, 0],
      ArrowRight: [1, 0], d: [1, 0]
    };
    const direction = directions[event.key] || directions[event.key.toLowerCase()];
    if (direction) {
      event.preventDefault();
      move(direction[0], direction[1]);
    } else if (event.key.toLowerCase() === "q" || event.key.toLowerCase() === "e") {
      event.preventDefault();
      rotateFilter(event.key.toLowerCase() === "q" ? -1 : 1);
    } else if (event.key.toLowerCase() === "z" || event.key.toLowerCase() === "x") {
      event.preventDefault();
      cycleValveArrangement(event.key.toLowerCase() === "z" ? -1 : 1);
    }
  });

  soundButton.addEventListener("click", () => {
    if (!state.audioContext) {
      const AudioContextType = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextType) {
        soundButton.textContent = "Audio unavailable";
        soundButton.disabled = true;
        return;
      }
      state.audioContext = new AudioContextType();
    }
    state.soundEnabled = !state.soundEnabled;
    soundButton.textContent = `Sound: ${state.soundEnabled ? "on" : "off"}`;
    soundButton.setAttribute("aria-pressed", String(state.soundEnabled));
    playTone("start");
  });

  state.overlayAction = () => startLevel(0);
  updateHud();
  new ResizeObserver(resizeCanvas).observe(canvas);
  requestAnimationFrame(draw);
})();
