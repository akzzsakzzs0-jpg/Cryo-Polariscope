(() => {
      "use strict";

      const canvas = document.getElementById("labCanvas");
      const ctx = canvas.getContext("2d");
      const angleSlider = document.getElementById("angleSlider");
      const tempSlider = document.getElementById("tempSlider");
      const angleValue = document.getElementById("angleValue");
      const tempValue = document.getElementById("tempValue");
      const transmissionValue = document.getElementById("transmission");
      const clarityValue = document.getElementById("clarity");
      const matchState = document.getElementById("matchState");
      const startOverlay = document.getElementById("startOverlay");
      const runStatus = document.getElementById("runStatus");
      const statusText = document.getElementById("statusText");

      const target = { angle: 118, temp: -56 };
      const state = { angle: 45, temp: -40, running: false, won: false, lastTime: 0 };
      let width = 900;
      let height = 570;
      let dpr = 1;
      let particles = [];

      const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
      const radians = (degrees) => degrees * Math.PI / 180;
      const wrapAngleDifference = (a, b) => {
        const difference = Math.abs(a - b) % 180;
        return Math.min(difference, 180 - difference);
      };

      function resizeCanvas() {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = rect.width;
        height = rect.height;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        createParticles();
      }

      function createParticles() {
        const count = Math.max(12, Math.round(width / 28));
        particles = Array.from({ length: count }, () => ({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - .5) * 24,
          vy: (Math.random() - .5) * 24,
          radius: 1 + Math.random() * 2.2,
          alpha: .2 + Math.random() * .5
        }));
      }

      function drawBackground(time) {
        const gradient = ctx.createLinearGradient(0, 0, width, height);
        gradient.addColorStop(0, "#091a29");
        gradient.addColorStop(.52, "#0b2333");
        gradient.addColorStop(1, "#071522");
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);

        ctx.save();
        ctx.strokeStyle = "rgba(146, 205, 230, .045)";
        ctx.lineWidth = 1;
        for (let x = 20; x < width; x += 38) {
          ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
        }
        for (let y = 18; y < height; y += 38) {
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
        }
        ctx.restore();

        const frost = clamp((-state.temp) / 80, 0, 1);
        for (const particle of particles) {
          particle.x += particle.vx * (time / 1000);
          particle.y += particle.vy * (time / 1000);
          if (particle.x < 0 || particle.x > width) particle.vx *= -1;
          if (particle.y < 0 || particle.y > height) particle.vy *= -1;
          particle.x = clamp(particle.x, 0, width);
          particle.y = clamp(particle.y, 0, height);
          ctx.beginPath();
          ctx.fillStyle = `rgba(176, 236, 255, ${particle.alpha * frost})`;
          ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
          ctx.fill();
        }

        // Ice motes use circle-circle collision detection and exchange velocity on contact.
        for (let i = 0; i < particles.length; i++) {
          for (let j = i + 1; j < particles.length; j++) {
            const a = particles[i], b = particles[j];
            const dx = b.x - a.x, dy = b.y - a.y;
            const distance = Math.hypot(dx, dy);
            const minimum = a.radius + b.radius;
            if (distance > 0 && distance < minimum) {
              const nx = dx / distance, ny = dy / distance;
              const relativeSpeed = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
              if (relativeSpeed > 0) {
                a.vx -= relativeSpeed * nx;
                a.vy -= relativeSpeed * ny;
                b.vx += relativeSpeed * nx;
                b.vy += relativeSpeed * ny;
              }
              const overlap = (minimum - distance) * .5;
              a.x -= nx * overlap; a.y -= ny * overlap;
              b.x += nx * overlap; b.y += ny * overlap;
            }
          }
        }
      }

      function drawOptics(time) {
        const centerX = width * .51;
        const centerY = height * .53;
        const coreW = Math.min(width * .29, 250);
        const coreH = Math.min(height * .47, 250);
        const sourceX = width * .12;
        const analyzerX = width * .88;
        const intensity = Math.pow(Math.cos(radians(state.angle)), 2);
        const stress = clamp(.4 + (state.temp - target.temp) / 150, .08, .9);
        const clarity = clamp(.35 + (-state.temp / 80) * .45 + intensity * .2, .15, 1);

        // Cryogenic chamber outline and glass reflections.
        ctx.save();
        ctx.shadowColor = "rgba(74, 202, 238, .24)";
        ctx.shadowBlur = 24;
        ctx.strokeStyle = "rgba(115, 218, 243, .35)";
        ctx.lineWidth = 2;
        roundedRect(ctx, centerX - coreW / 2 - 18, centerY - coreH / 2 - 20, coreW + 36, coreH + 40, 15);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(196, 247, 255, .1)";
        ctx.lineWidth = 1;
        roundedRect(ctx, centerX - coreW / 2 - 11, centerY - coreH / 2 - 13, coreW + 22, coreH + 26, 10);
        ctx.stroke();

        // Polarized beam with Malus-law transmission through the analyzer.
        const beamGradient = ctx.createLinearGradient(sourceX, centerY, analyzerX, centerY);
        beamGradient.addColorStop(0, "rgba(92, 228, 250, .02)");
        beamGradient.addColorStop(.18, `rgba(92, 228, 250, ${.1 + intensity * .27})`);
        beamGradient.addColorStop(.5, `rgba(119, 239, 255, ${.04 + intensity * .15})`);
        beamGradient.addColorStop(.82, `rgba(92, 228, 250, ${.08 + intensity * .5})`);
        beamGradient.addColorStop(1, "rgba(92, 228, 250, .02)");
        ctx.fillStyle = beamGradient;
        ctx.fillRect(sourceX, centerY - 5, analyzerX - sourceX, 10);
        ctx.strokeStyle = `rgba(133, 239, 255, ${.28 + intensity * .6})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(sourceX, centerY); ctx.lineTo(analyzerX, centerY); ctx.stroke();

        drawFilter(sourceX, centerY, 20, 0, "P");
        drawFilter(analyzerX, centerY, 22, state.angle, "A");

        // Refractive sample: stress fringes bend with the valve temperature and filter angle.
        ctx.save();
        roundedRect(ctx, centerX - coreW / 2, centerY - coreH / 2, coreW, coreH, 9);
        ctx.clip();
        const sampleGlow = ctx.createRadialGradient(centerX, centerY, 2, centerX, centerY, coreW * .65);
        sampleGlow.addColorStop(0, `rgba(144, 241, 255, ${.22 + stress * .22})`);
        sampleGlow.addColorStop(.55, `rgba(42, 141, 174, ${.21 + clarity * .1})`);
        sampleGlow.addColorStop(1, "rgba(17, 61, 85, .62)");
        ctx.fillStyle = sampleGlow;
        ctx.fillRect(centerX - coreW / 2, centerY - coreH / 2, coreW, coreH);

        const fringeAlpha = (.12 + clarity * .49) * (.28 + intensity * .72);
        const phase = time / 7200;
        const spacing = 15 + stress * 13;
        ctx.lineWidth = 1.15;
        for (let i = -7; i <= 7; i++) {
          const offset = i * spacing;
          ctx.beginPath();
          for (let step = 0; step <= 60; step++) {
            const x = centerX - coreW * .56 + step / 60 * coreW * 1.12;
            const normalizedX = (x - centerX) / (coreW * .56);
            const wave = Math.sin(normalizedX * 5 + phase + stress * 3);
            const y = centerY + offset + wave * (8 + 14 * stress) + Math.sin(step * .12 + i) * 2;
            if (step === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = `rgba(${Math.round(94 + i * 2)}, ${Math.round(220 + i)}, 255, ${fringeAlpha * (1 - Math.abs(i) / 11)})`;
          ctx.stroke();
        }

        // A faint second fringe direction makes the stress field legible at low transmission.
        ctx.lineWidth = .75;
        for (let i = -4; i <= 4; i++) {
          ctx.beginPath();
          const offset = i * 24;
          ctx.ellipse(centerX + offset * .22, centerY, coreW * .26, coreH * (.18 + Math.abs(i) * .018), radians(18), 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(157, 241, 255, ${fringeAlpha * .22})`;
          ctx.stroke();
        }

        // Specimen stress marker.
        ctx.beginPath();
        ctx.arc(centerX, centerY, 5 + stress * 3, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 216, 151, ${.42 + clarity * .4})`;
        ctx.shadowColor = "#ffd68a";
        ctx.shadowBlur = 14;
        ctx.fill();
        ctx.restore();

        // Labels and sensor traces.
        ctx.shadowBlur = 0;
        ctx.textAlign = "center";
        ctx.font = "700 10px system-ui, sans-serif";
        ctx.fillStyle = "rgba(194, 225, 238, .73)";
        ctx.fillText("POLARIZER", sourceX, centerY + coreH * .58);
        ctx.fillText("ICE CORE", centerX, centerY + coreH * .58);
        ctx.fillText("ANALYZER", analyzerX, centerY + coreH * .58);
        ctx.textAlign = "left";
        ctx.font = "10px ui-monospace, monospace";
        ctx.fillStyle = "rgba(143, 191, 212, .65)";
        ctx.fillText(`STRESS FIELD  ${Math.round(stress * 100)}%`, 20, 27);
        ctx.fillText(`T ${state.temp}°C`, 20, 43);
        ctx.restore();
      }

      function drawFilter(x, y, radius, angle, label) {
        ctx.save();
        ctx.translate(x, y);
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(8, 24, 37, .9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(133, 226, 249, .7)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.rotate(radians(angle));
        ctx.strokeStyle = "#baf5ff";
        ctx.shadowColor = "#62e5f5";
        ctx.shadowBlur = 8;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-radius * .63, 0); ctx.lineTo(radius * .63, 0); ctx.stroke();
        ctx.restore();
      }

      function roundedRect(context, x, y, w, h, radius) {
        const r = Math.min(radius, w / 2, h / 2);
        context.beginPath();
        context.moveTo(x + r, y);
        context.arcTo(x + w, y, x + w, y + h, r);
        context.arcTo(x + w, y + h, x, y + h, r);
        context.arcTo(x, y + h, x, y, r);
        context.arcTo(x, y, x + w, y, r);
        context.closePath();
      }

      function render(time) {
        const delta = state.lastTime ? Math.min((time - state.lastTime) / 1000, .04) : 0;
        state.lastTime = time;
        drawBackground(delta);
        drawOptics(time);
        requestAnimationFrame(render);
      }

      function updateReadouts() {
        state.angle = Number(angleSlider.value);
        state.temp = Number(tempSlider.value);
        angleValue.textContent = state.angle;
        tempValue.textContent = state.temp < 0 ? `−${Math.abs(state.temp)}` : "0";
        const transmission = Math.round(Math.pow(Math.cos(radians(state.angle)), 2) * 100);
        const clarity = Math.round(clamp(35 + (-state.temp / 80) * 45 + transmission * .2, 15, 100));
        transmissionValue.textContent = `${transmission}%`;
        clarityValue.textContent = `${clarity}%`;
        if (!state.won) {
          matchState.className = "match-state";
          matchState.innerHTML = '<span class="match-icon">◉</span><span>Adjust the analyzer and frost valve to resolve the stress fingerprint.</span>';
        }
      }

      function setAngle(value) {
        angleSlider.value = String((value % 181 + 181) % 181);
        updateReadouts();
      }

      function checkAlignment() {
        if (!state.running) {
          setMessage("warning", "Start the experiment before checking the optical readout.");
          return;
        }
        const angleError = wrapAngleDifference(state.angle, target.angle);
        const tempError = Math.abs(state.temp - target.temp);
        if (angleError <= 2 && tempError <= 2) {
          state.won = true;
          setMessage("success", "Exact match confirmed. Stress fingerprint locked — calibration complete!");
          statusText.textContent = "Calibration complete";
          runStatus.classList.remove("paused");
          return;
        }
        const angleHint = angleError > 2 ? `analyzer is ${Math.round(angleError)}° off` : "analyzer aligned";
        const tempHint = tempError > 2 ? `valve is ${Math.round(tempError)}°C off` : "valve aligned";
        setMessage("warning", `${angleHint}; ${tempHint}. Fine-tune both controls and check again.`);
      }

      function setMessage(kind, text) {
        const icon = kind === "success" ? "✓" : kind === "warning" ? "△" : "◉";
        matchState.className = `match-state ${kind}`;
        matchState.innerHTML = `<span class="match-icon">${icon}</span><span>${text}</span>`;
      }

      function startExperiment() {
        state.running = true;
        state.won = false;
        startOverlay.classList.add("hidden");
        runStatus.classList.remove("paused");
        statusText.textContent = "Experiment running";
        setMessage("", "Adjust the analyzer and frost valve to resolve the stress fingerprint.");
      }

      function resetExperiment() {
        state.angle = 45;
        state.temp = -40;
        state.won = false;
        angleSlider.value = "45";
        tempSlider.value = "-40";
        updateReadouts();
        startOverlay.classList.remove("hidden");
        runStatus.classList.add("paused");
        statusText.textContent = "Lab on standby";
      }

      document.getElementById("rotateLeft").addEventListener("click", () => setAngle(state.angle - 5));
      document.getElementById("rotateRight").addEventListener("click", () => setAngle(state.angle + 5));
      angleSlider.addEventListener("input", updateReadouts);
      tempSlider.addEventListener("input", updateReadouts);
      document.getElementById("checkButton").addEventListener("click", checkAlignment);
      document.getElementById("resetButton").addEventListener("click", resetExperiment);
      document.getElementById("startButton").addEventListener("click", startExperiment);
      document.addEventListener("keydown", (event) => {
        if (event.target instanceof HTMLInputElement) return;
        if (event.key === "ArrowLeft") { event.preventDefault(); setAngle(state.angle - 1); }
        if (event.key === "ArrowRight") { event.preventDefault(); setAngle(state.angle + 1); }
        if (event.code === "Space") { event.preventDefault(); checkAlignment(); }
        if (event.key.toLowerCase() === "r") resetExperiment();
      });

      updateReadouts();
      resizeCanvas();
      new ResizeObserver(resizeCanvas).observe(canvas);
      requestAnimationFrame(render);
    })();
