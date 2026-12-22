/**
 * Hero Photobioreactor Live Physics Canvas
 * Clean, lightweight 60fps borosilicate bubble-column visualization with:
 * - Exact 80% working volume (6.283 L)
 * - Porous bottom sparger releasing CO2 micro-bubbles with sinusoidal turbulence
 * - Hydrostatic bubble expansion during ascent + surface burst ripples
 * - Reactive dual vertical LED PAR illumination bars
 * - Smooth harmonic meniscus wave
 * - Minimal 1px HUD callouts (0.62 atm, 80% útil, LED PAR)
 * - Smooth color/optical-density/bubble-rate transition between Chlorella & Arthrospira
 */
(function () {
  "use strict";

  const SPECIES = {
    chlorella: {
      name: "Chlorella vulgaris",
      short: "C. vulgaris",
      // Emerald vibrant chlorophyll palette (RGB)
      top: [52, 211, 153],      // #34D399
      mid: [16, 185, 129],      // #10B981
      bot: [4, 108, 78],        // #046C4E
      meniscus: [167, 243, 208],// #A7F3D0
      led: [110, 231, 183],     // soft emerald-white PAR
      bubbleTint: [220, 252, 231],
      opacity: 0.72,
      bubbleRate: 1.0,
      turbulence: 1.0,
    },
    arthrospira: {
      name: "Arthrospira platensis",
      short: "A. platensis",
      // Deeper blue-green / phycocyanin teal palette (RGB)
      top: [45, 212, 191],      // #2DD4BF
      mid: [13, 148, 136],      // #0D9488
      bot: [15, 76, 92],        // #0F4C5C
      meniscus: [153, 246, 228],// #99F6E4
      led: [103, 232, 249],     // cool cyan-teal PAR
      bubbleTint: [207, 250, 254],
      opacity: 0.80,
      bubbleRate: 1.24,
      turbulence: 1.18,
    },
  };

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpRgb(c1, c2, t) {
    return [
      Math.round(lerp(c1[0], c2[0], t)),
      Math.round(lerp(c1[1], c2[1], t)),
      Math.round(lerp(c1[2], c2[2], t)),
    ];
  }

  function rgba(c, a) {
    return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
  }

  function createHeroReactor(container) {
    if (!container) return null;

    const canvas = container.querySelector("canvas");
    if (!canvas) return null;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const reducedMotion =
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let targetKey = "chlorella";
    let blend = 0; // 0 = chlorella, 1 = arthrospira
    let width = 380;
    let height = 460;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let rafId = null;
    let visible = true;
    let time = 0;
    let lastTs = 0;

    // Bubble & ripple pools
    const bubbles = [];
    const ripples = [];
    const BUBBLE_COUNT = 54;

    function spawnBubble(randomY) {
      return {
        xNorm: (Math.random() - 0.5) * 0.72, // spread around sparger
        yNorm: randomY ? Math.random() : 0.0, // 0 = sparger, 1 = meniscus
        speed: 0.14 + Math.random() * 0.14,
        baseR: 1.15 + Math.random() * 2.15,
        phase: Math.random() * Math.PI * 2,
        freq: 2.2 + Math.random() * 2.4,
        amp: 0.028 + Math.random() * 0.048,
        alpha: 0.35 + Math.random() * 0.45,
      };
    }

    for (let i = 0; i < BUBBLE_COUNT; i++) {
      bubbles.push(spawnBubble(true));
    }

    function resize() {
      const rect = container.getBoundingClientRect();
      width = Math.max(240, Math.round(rect.width || 380));
      height = Math.max(300, Math.round(rect.height || 460));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }

    function drawRoundRect(x, y, w, h, r) {
      const rr = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.arcTo(x + w, y, x + w, y + h, rr);
      ctx.arcTo(x + w, y + h, x, y + h, rr);
      ctx.arcTo(x, y + h, x, y, rr);
      ctx.arcTo(x, y, x + w, y, rr);
      ctx.closePath();
    }

    function render(ts) {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      if (!reducedMotion) {
        time += dt;
      }

      // Smooth species transition
      const goal = targetKey === "arthrospira" ? 1 : 0;
      blend = reducedMotion ? goal : lerp(blend, goal, Math.min(1, dt * 4.2));

      const topC = lerpRgb(SPECIES.chlorella.top, SPECIES.arthrospira.top, blend);
      const midC = lerpRgb(SPECIES.chlorella.mid, SPECIES.arthrospira.mid, blend);
      const botC = lerpRgb(SPECIES.chlorella.bot, SPECIES.arthrospira.bot, blend);
      const menC = lerpRgb(SPECIES.chlorella.meniscus, SPECIES.arthrospira.meniscus, blend);
      const ledC = lerpRgb(SPECIES.chlorella.led, SPECIES.arthrospira.led, blend);
      const bubC = lerpRgb(SPECIES.chlorella.bubbleTint, SPECIES.arthrospira.bubbleTint, blend);
      const opacity = lerp(SPECIES.chlorella.opacity, SPECIES.arthrospira.opacity, blend);
      const bubbleRate = lerp(SPECIES.chlorella.bubbleRate, SPECIES.arthrospira.bubbleRate, blend);
      const turb = lerp(SPECIES.chlorella.turbulence, SPECIES.arthrospira.turbulence, blend);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const isLight = document.documentElement.getAttribute("data-theme") === "light";

      // Column geometry (centered with space for HUD callouts)
      const colW = Math.min(168, width * 0.44);
      const colH = Math.min(350, height * 0.78);
      const colX = Math.round(width * 0.5 - colW * 0.5);
      const colY = Math.round((height - colH) * 0.46);
      const colBottom = colY + colH;
      const fillFrac = 0.80; // Exact 80% working volume (6.283 L)
      const liquidTopBase = colBottom - colH * fillFrac;

      // Ambient reactor glow behind glass
      const aura = ctx.createRadialGradient(
        colX + colW / 2,
        liquidTopBase + (colBottom - liquidTopBase) * 0.45,
        12,
        colX + colW / 2,
        liquidTopBase + (colBottom - liquidTopBase) * 0.45,
        colW * 1.45
      );
      aura.addColorStop(0, rgba(midC, isLight ? 0.16 : 0.24));
      aura.addColorStop(0.55, rgba(topC, isLight ? 0.05 : 0.08));
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, width, height);

      // Dual reactive LED PAR vertical bars
      const barOffset = 18;
      const barW = 3;
      const barY = colY + 26;
      const barH = colH - 48;
      const ledPulse = reducedMotion ? 0.88 : 0.82 + 0.14 * Math.sin(time * 1.9);

      [-1, 1].forEach((side) => {
        const bx = side === -1 ? colX - barOffset - barW : colX + colW + barOffset;
        // Soft light wash inward
        const wash = ctx.createLinearGradient(
          bx + (side === -1 ? barW : 0),
          0,
          bx + (side === -1 ? barW + 44 : -44),
          0
        );
        wash.addColorStop(0, rgba(ledC, (isLight ? 0.26 : 0.34) * ledPulse));
        wash.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = wash;
        const wx = side === -1 ? bx + barW : bx - 44;
        ctx.fillRect(wx, barY, 44, barH);

        // LED bar core
        ctx.save();
        ctx.shadowColor = rgba(ledC, 0.85 * ledPulse);
        ctx.shadowBlur = 12;
        ctx.fillStyle = rgba([236, 254, 255], 0.82 * ledPulse);
        drawRoundRect(bx, barY, barW, barH, 2);
        ctx.fill();
        ctx.restore();

        // Thin end mounts
        ctx.fillStyle = isLight ? "rgba(71,85,105,0.45)" : "rgba(148,163,184,0.35)";
        ctx.fillRect(bx - 1, barY - 3, barW + 2, 3);
        ctx.fillRect(bx - 1, barY + barH, barW + 2, 3);
      });

      // Borosilicate glass interior background
      ctx.save();
      drawRoundRect(colX, colY, colW, colH, 10);
      ctx.fillStyle = isLight ? "rgba(241, 245, 249, 0.55)" : "rgba(9, 20, 26, 0.62)";
      ctx.fill();
      ctx.clip();

      // Liquid medium gradient with harmonic meniscus wave
      const waveAmp = reducedMotion ? 1.6 : 2.3;
      ctx.beginPath();
      ctx.moveTo(colX, colBottom);
      const segs = 36;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const wx = colX + u * colW;
        const wy =
          liquidTopBase +
          Math.sin(u * Math.PI * 3.0 + time * 2.1) * waveAmp * 0.65 +
          Math.sin(u * Math.PI * 5.0 - time * 1.45) * waveAmp * 0.35;
        ctx.lineTo(wx, wy);
      }
      ctx.lineTo(colX + colW, colBottom);
      ctx.closePath();

      const liqGrad = ctx.createLinearGradient(0, liquidTopBase, 0, colBottom);
      liqGrad.addColorStop(0, rgba(topC, opacity * 0.82));
      liqGrad.addColorStop(0.45, rgba(midC, opacity * 0.90));
      liqGrad.addColorStop(1, rgba(botC, Math.min(0.95, opacity * 1.05)));
      ctx.fillStyle = liqGrad;
      ctx.fill();

      // Subtle internal horizontal LED scatter sheen
      const coreSheen = ctx.createLinearGradient(colX, 0, colX + colW, 0);
      coreSheen.addColorStop(0, rgba(ledC, 0.24 * ledPulse));
      coreSheen.addColorStop(0.28, rgba(ledC, 0.04));
      coreSheen.addColorStop(0.72, rgba(ledC, 0.04));
      coreSheen.addColorStop(1, rgba(ledC, 0.22 * ledPulse));
      ctx.fillStyle = coreSheen;
      ctx.fillRect(colX, liquidTopBase - 4, colW, colBottom - liquidTopBase + 4);

      // Surface meniscus highlight curve
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const wx = colX + u * colW;
        const wy =
          liquidTopBase +
          Math.sin(u * Math.PI * 3.0 + time * 2.1) * waveAmp * 0.65 +
          Math.sin(u * Math.PI * 5.0 - time * 1.45) * waveAmp * 0.35;
        if (i === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.strokeStyle = rgba(menC, 0.78);
      ctx.lineWidth = 2;
      ctx.stroke();

      // Bottom porous stainless-steel sparger
      const spW = colW * 0.52;
      const spX = colX + (colW - spW) / 2;
      const spY = colBottom - 16;
      ctx.fillStyle = "rgba(148, 163, 184, 0.65)";
      ctx.fillRect(colX + colW / 2 - 4, spY + 6, 8, 12);
      const spGrad = ctx.createLinearGradient(spX, spY, spX, spY + 7);
      spGrad.addColorStop(0, "rgba(226, 232, 240, 0.85)");
      spGrad.addColorStop(1, "rgba(71, 85, 105, 0.85)");
      ctx.fillStyle = spGrad;
      drawRoundRect(spX, spY, spW, 7, 3.5);
      ctx.fill();

      // Sparger pores
      ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
      for (let i = 0; i < 6; i++) {
        const px = spX + 8 + (i / 5) * (spW - 16);
        ctx.beginPath();
        ctx.arc(px, spY + 2.2, 1.0, 0, Math.PI * 2);
        ctx.fill();
      }

      // CO2 micro-bubbles physics (sinusoidal turbulence + hydrostatic expansion)
      const travelH = spY - liquidTopBase - 2;
      for (let i = 0; i < bubbles.length; i++) {
        const b = bubbles[i];
        if (!reducedMotion) {
          b.yNorm += b.speed * bubbleRate * dt;
        }
        if (b.yNorm >= 1) {
          ripples.push({
            xNorm: b.xNorm + Math.sin(time * b.freq + b.phase) * b.amp * turb,
            age: 0,
            maxAge: 0.65 + Math.random() * 0.25,
            maxR: 6 + Math.random() * 5,
          });
          bubbles[i] = spawnBubble(false);
          continue;
        }

        const rise = b.yNorm;
        const spread = 0.72 + rise * 0.38;
        const sway = Math.sin(time * b.freq + b.phase + rise * 4.5) * b.amp * turb;
        const bx = colX + colW * 0.5 + (b.xNorm * spread * 0.5 + sway) * colW * 0.82;
        const by = spY - rise * travelH;
        // Hydrostatic expansion as bubble ascends
        const br = b.baseR * (1 + 0.52 * rise);

        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fillStyle = rgba(bubC, b.alpha * 0.42);
        ctx.fill();
        ctx.strokeStyle = rgba([255, 255, 255], b.alpha * 0.78);
        ctx.lineWidth = 0.75;
        ctx.stroke();

        // Crisp specular glint on larger bubbles
        if (br > 2.0) {
          ctx.beginPath();
          ctx.arc(bx - br * 0.32, by - br * 0.32, br * 0.26, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,255,255,0.8)";
          ctx.fill();
        }
      }

      // Surface burst ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        if (!reducedMotion) rp.age += dt;
        const p = rp.age / rp.maxAge;
        if (p >= 1) {
          ripples.splice(i, 1);
          continue;
        }
        const rx = colX + colW * 0.5 + rp.xNorm * colW * 0.42;
        ctx.beginPath();
        ctx.ellipse(rx, liquidTopBase + 1, rp.maxR * p, rp.maxR * p * 0.28, 0, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(menC, (1 - p) * 0.65);
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }

      // Subtle vertical glass specular reflections
      const specL = ctx.createLinearGradient(colX, 0, colX + 26, 0);
      specL.addColorStop(0, "rgba(255, 255, 255, 0.22)");
      specL.addColorStop(0.55, "rgba(255, 255, 255, 0.05)");
      specL.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = specL;
      ctx.fillRect(colX + 4, colY + 6, 22, colH - 12);

      const specR = ctx.createLinearGradient(colX + colW - 18, 0, colX + colW, 0);
      specR.addColorStop(0, "rgba(255, 255, 255, 0)");
      specR.addColorStop(1, rgba(ledC, 0.16));
      ctx.fillStyle = specR;
      ctx.fillRect(colX + colW - 18, colY + 6, 14, colH - 12);

      ctx.restore();

      // Crisp borosilicate outer glass border
      drawRoundRect(colX, colY, colW, colH, 10);
      ctx.strokeStyle = isLight ? "rgba(15, 23, 42, 0.22)" : "rgba(203, 213, 225, 0.28)";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Brushed stainless-steel top & bottom flanges
      const drawCap = (y, h, wExtra) => {
        const cw = colW + wExtra * 2;
        const cx = colX - wExtra;
        const cg = ctx.createLinearGradient(cx, y, cx + cw, y);
        cg.addColorStop(0, isLight ? "#94A3B8" : "#334155");
        cg.addColorStop(0.32, isLight ? "#E2E8F0" : "#94A3B8");
        cg.addColorStop(0.65, isLight ? "#CBD5E1" : "#64748B");
        cg.addColorStop(1, isLight ? "#64748B" : "#1E293B");
        ctx.fillStyle = cg;
        drawRoundRect(cx, y, cw, h, 4);
        ctx.fill();
        ctx.strokeStyle = isLight ? "rgba(15,23,42,0.18)" : "rgba(255,255,255,0.16)";
        ctx.lineWidth = 0.8;
        ctx.stroke();
      };
      drawCap(colY - 10, 12, 6);
      drawCap(colBottom - 2, 13, 10);

      // Minimal gas exhaust nozzle at top
      ctx.fillStyle = isLight ? "#64748B" : "#94A3B8";
      drawRoundRect(colX + colW * 0.66, colY - 22, 8, 13, 2);
      ctx.fill();

      // Minimal HUD callout labels (1px lines at 20% opacity, no heavy boxes)
      const hudLine = isLight ? "rgba(15, 23, 42, 0.24)" : "rgba(226, 232, 240, 0.22)";
      const hudText = isLight ? "#334155" : "#CBD5E1";
      const hudSub = isLight ? "#64748B" : "#94A3B8";

      ctx.font = '500 10.5px "JetBrains Mono", monospace';
      ctx.textBaseline = "middle";

      const drawCallout = (anchorX, anchorY, endX, endY, label, sub, alignRight) => {
        ctx.beginPath();
        ctx.moveTo(anchorX, anchorY);
        ctx.lineTo(endX, endY);
        ctx.strokeStyle = hudLine;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(anchorX, anchorY, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = rgba(menC, 0.9);
        ctx.fill();

        ctx.textAlign = alignRight ? "right" : "left";
        const tx = alignRight ? endX - 6 : endX + 6;
        ctx.fillStyle = hudText;
        ctx.fillText(label, tx, sub ? endY - 5.5 : endY);
        if (sub) {
          ctx.fillStyle = hudSub;
          ctx.font = '400 9.5px "JetBrains Mono", monospace';
          ctx.fillText(sub, tx, endY + 6.5);
          ctx.font = '500 10.5px "JetBrains Mono", monospace';
        }
      };

      // Only draw HUD callouts when container has enough horizontal room
      if (width >= 320) {
        // Right top: 80% útil (meniscus level)
        drawCallout(
          colX + colW + 2,
          liquidTopBase,
          Math.min(width - 68, colX + colW + 34),
          liquidTopBase,
          "80% útil",
          "6.283 L",
          false
        );

        // Right bottom: 0.62 atm (headspace/pressure context)
        drawCallout(
          colX + colW + 2,
          colY + 20,
          Math.min(width - 68, colX + colW + 34),
          colY + 20,
          "0.62 atm",
          "Juliaca",
          false
        );

        // Left mid: LED PAR
        drawCallout(
          colX - barOffset - barW - 2,
          colY + colH * 0.56,
          Math.max(58, colX - barOffset - barW - 28),
          colY + colH * 0.56,
          "LED PAR",
          null,
          true
        );
      }

      if (visible && !reducedMotion) {
        rafId = window.requestAnimationFrame(render);
      } else {
        rafId = null;
      }
    }

    function start() {
      if (rafId == null && visible) {
        lastTs = 0;
        rafId = window.requestAnimationFrame(render);
      }
    }

    function setSpecies(key) {
      if (key === "chlorella" || key === "arthrospira") {
        targetKey = key;
        if (reducedMotion || rafId == null) {
          lastTs = 0;
          render(performance.now());
        }
      }
    }

    resize();
    render(performance.now());

    // ResizeObserver for crisp DPR scaling
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => {
        resize();
        render(performance.now());
      });
      ro.observe(container);
    } else {
      window.addEventListener("resize", () => {
        resize();
        render(performance.now());
      });
    }

    // Pause animation when scrolled out of view
    if (window.IntersectionObserver) {
      const io = new IntersectionObserver(
        (entries) => {
          visible = entries.some((e) => e.isIntersecting);
          if (visible && !reducedMotion) {
            start();
          }
        },
        { threshold: 0.05 }
      );
      io.observe(container);
    }

    // Wire species toggle pills inside container
    const pills = container.querySelectorAll("[data-hero-species]");
    pills.forEach((btn) => {
      btn.addEventListener("click", () => {
        const sp = btn.getAttribute("data-hero-species");
        setSpecies(sp);
        pills.forEach((p) => {
          const active = p === btn;
          p.classList.toggle("is-active", active);
          p.setAttribute("aria-pressed", active ? "true" : "false");
        });
      });
    });

    return { setSpecies };
  }

  document.addEventListener("DOMContentLoaded", () => {
    const stage = document.getElementById("hero-pbr-live");
    if (stage) createHeroReactor(stage);
  });
})();
