/**
 * Vista microscópica interactiva de microalgas ("plantitas") en SVG + rAF.
 * Representa cualitativamente el estado fisiológico real de la simulación:
 * - Chlorella vulgaris: células esféricas con cloroplasto en copa (en crecimiento forman tétradas).
 * - Arthrospira platensis: tricomas helicoidales multiciclo con ondulación suave.
 * - La densidad visible responde a X(t), el vigor/color a los factores limitantes (fT, fpH, fC, fI),
 *   y la agitación interna a la aireación (vvm).
 */

window.PBRMicroscope = (() => {
  const SVG_NS = "http://www.w3.org/2000/svg";

  function el(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    return node;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpRgb(c1, c2, t) {
    const r = Math.round(lerp(c1[0], c2[0], t));
    const g = Math.round(lerp(c1[1], c2[1], t));
    const b = Math.round(lerp(c1[2], c2[2], t));
    return `rgb(${r}, ${g}, ${b})`;
  }

  // Tricoma helicoidal detallado de Arthrospira (5 espiras)
  function trichomePath(len = 26) {
    const s = len / 5;
    return `M ${-len / 2} 0 ` +
      `q ${s * 0.25} -5 ${s * 0.5} 0 t ${s * 0.5} 0 ` +
      `t ${s * 0.5} 0 t ${s * 0.5} 0 t ${s * 0.5} 0 ` +
      `t ${s * 0.5} 0 t ${s * 0.5} 0 t ${s * 0.5} 0 ` +
      `t ${s * 0.5} 0 t ${s * 0.5} 0`;
  }

  function createMicroscope(container) {
    container.innerHTML = "";
    const size = 156;
    const cx = size / 2;
    const cy = size / 2;
    const radius = 68;
    const uid = Math.random().toString(36).slice(2, 8);

    const svg = el("svg", {
      viewBox: `0 0 ${size} ${size}`,
      width: "100%",
      role: "img",
      "aria-label": "Vista microscópica interactiva de la morfología y vigor del cultivo microalgal",
    });

    const defs = el("defs");
    const clipId = `scope-clip-${uid}`;
    const clip = el("clipPath", { id: clipId });
    clip.appendChild(el("circle", { cx, cy, r: radius - 2 }));
    defs.appendChild(clip);

    const bgGradId = `scope-bg-${uid}`;
    const bgGrad = el("radialGradient", { id: bgGradId, cx: "46%", cy: "42%", r: "58%" });
    const bgStop0 = el("stop", { offset: "0%", "stop-color": "#1A4D3E", "stop-opacity": "0.55" });
    const bgStop1 = el("stop", { offset: "100%", "stop-color": "#07181D", "stop-opacity": "0.95" });
    bgGrad.appendChild(bgStop0);
    bgGrad.appendChild(bgStop1);
    defs.appendChild(bgGrad);
    svg.appendChild(defs);

    // Campo óptico circular
    svg.appendChild(el("circle", { cx, cy, r: radius, fill: `url(#${bgGradId})`, stroke: "#2C6272", "stroke-width": "2" }));

    // Retícula sutil de ocular de microscopio
    const grid = el("g", { opacity: "0.22", stroke: "#A6C1C6", "stroke-width": "0.6" });
    grid.appendChild(el("line", { x1: cx - radius + 6, y1: cy, x2: cx + radius - 6, y2: cy, "stroke-dasharray": "2 4" }));
    grid.appendChild(el("line", { x1: cx, y1: cy - radius + 6, x2: cx, y2: cy + radius - 6, "stroke-dasharray": "2 4" }));
    grid.appendChild(el("circle", { cx, cy, r: radius * 0.5, fill: "none", "stroke-dasharray": "2 4" }));
    svg.appendChild(grid);

    // Grupo de organismos recortado al ocular
    const orgGroup = el("g", { "clip-path": `url(#${clipId})` });
    svg.appendChild(orgGroup);

    // Anillo óptico exterior y barra de escala
    svg.appendChild(el("circle", { cx, cy, r: radius, fill: "none", stroke: "#3B7A8C", "stroke-width": "1.2", opacity: "0.6" }));
    const scaleTxt = el("text", {
      x: cx,
      y: size - 4,
      "text-anchor": "middle",
      fill: "#A6C1C6",
      "font-size": "8",
      "font-family": "JetBrains Mono, monospace",
    });
    scaleTxt.textContent = "400× · escala ilustrativa";
    svg.appendChild(scaleTxt);

    container.appendChild(svg);

    // Pool de células / tricomas en el ocular
    const MAX_ORGS = 28;
    const orgs = [];
    for (let i = 0; i < MAX_ORGS; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.sqrt(Math.random()) * (radius - 14);
      const x = cx + Math.cos(ang) * dist;
      const y = cy + Math.sin(ang) * dist;
      const r = 4.2 + Math.random() * 2.2;

      // Chlorella: esfera con pared celular, cloroplasto en copa y brillo
      const chlG = el("g", { opacity: "0" });
      const chlBody = el("circle", { cx: 0, cy: 0, r: r.toFixed(1), fill: "#84CC16", stroke: "#1A3A10", "stroke-width": "1.1" });
      const chlCup = el("path", {
        d: `M ${(-r * 0.55).toFixed(1)} ${(-r * 0.1).toFixed(1)} A ${(r * 0.65).toFixed(1)} ${(r * 0.65).toFixed(1)} 0 0 0 ${(r * 0.55).toFixed(1)} ${(-r * 0.1).toFixed(1)}`,
        fill: "none",
        stroke: "#D9F99D",
        "stroke-width": "1.4",
        "stroke-linecap": "round",
        opacity: "0.85",
      });
      const chlSpec = el("circle", {
        cx: (-r * 0.3).toFixed(1),
        cy: (-r * 0.3).toFixed(1),
        r: (r * 0.24).toFixed(1),
        fill: "#F7FEE7",
        opacity: "0.82",
      });
      chlG.appendChild(chlBody);
      chlG.appendChild(chlCup);
      chlG.appendChild(chlSpec);

      // Arthrospira: filamento helicoidal de varias espiras
      const artG = el("g", { opacity: "0" });
      const len = 22 + Math.random() * 14;
      const artShadow = el("path", {
        d: trichomePath(len),
        fill: "none",
        stroke: "#062A34",
        "stroke-width": "3.8",
        "stroke-linecap": "round",
        opacity: "0.65",
      });
      const artBody = el("path", {
        d: trichomePath(len),
        fill: "none",
        stroke: "#2DD4BF",
        "stroke-width": "2.0",
        "stroke-linecap": "round",
      });
      artG.appendChild(artShadow);
      artG.appendChild(artBody);

      orgGroup.appendChild(chlG);
      orgGroup.appendChild(artG);

      orgs.push({
        chlG,
        chlBody,
        artG,
        artBody,
        baseX: x,
        baseY: y,
        phase: Math.random() * Math.PI * 2,
        rot: Math.random() * 360,
        rotSpeed: (Math.random() - 0.5) * 20,
        drift: 0.6 + Math.random() * 0.8,
      });
    }

    const state = {
      speciesKey: "chlorella",
      biomass: 0.1,
      activeCount: 8,
      vvm: 0.2,
      fI: 0.5,
      fC: 0.5,
      fT: 1.0,
      fpH: 1.0,
    };

    let lastTs = performance.now();
    let rafId = null;
    let destroyed = false;

    function update(next) {
      Object.assign(state, next);
      const isChl = state.speciesKey === "chlorella";

      // Vigor fisiológico combinado (0..1)
      const vigor = Math.max(0, Math.min(1, state.fT * state.fpH));
      const normX = Math.min(1, Math.max(0, Math.log1p(Math.max(0, state.biomass - 0.08) * 2.6) / Math.log1p(4.0)));
      const activeCount = Math.max(4, Math.round(4 + normX * (MAX_ORGS - 4)));
      state.activeCount = activeCount;

      // Color saludable vs. estresado (si T o pH se alejan del óptimo)
      const chlColor = lerpRgb([181, 166, 86], [132, 204, 22], vigor);
      const artColor = lerpRgb([130, 152, 138], [45, 212, 191], vigor);

      bgStop0.setAttribute(
        "stop-color",
        isChl ? lerpRgb([58, 62, 34], [26, 77, 46], vigor) : lerpRgb([40, 56, 60], [12, 74, 92], vigor)
      );

      for (let i = 0; i < MAX_ORGS; i++) {
        const o = orgs[i];
        const show = i < activeCount;
        o.chlG.setAttribute("opacity", show && isChl ? (0.55 + vigor * 0.43).toFixed(2) : "0");
        o.artG.setAttribute("opacity", show && !isChl ? (0.55 + vigor * 0.43).toFixed(2) : "0");
        if (show) {
          if (isChl) o.chlBody.setAttribute("fill", chlColor);
          else o.artBody.setAttribute("stroke", artColor);
        }
      }
    }

    function tick(now) {
      if (destroyed) return;
      if (document.hidden) {
        lastTs = now;
        rafId = requestAnimationFrame(tick);
        return;
      }
      const dtSec = Math.min(0.05, (now - lastTs) / 1000.0);
      lastTs = now;

      const ag = 0.65 + Math.min(2.2, state.vvm / 0.25);
      const isChl = state.speciesKey === "chlorella";
      for (let i = 0; i < state.activeCount; i++) {
        const o = orgs[i];
        const dx = Math.sin(now * 0.0009 * o.drift * ag + o.phase) * (2.6 * ag);
        const dy = Math.cos(now * 0.0008 * o.drift * ag + o.phase) * (2.2 * ag);
        o.rot += o.rotSpeed * dtSec * Math.max(0.35, ag * 0.6);
        const tx = (o.baseX + dx).toFixed(1);
        const ty = (o.baseY + dy).toFixed(1);
        if (isChl) {
          o.chlG.setAttribute("transform", `translate(${tx}, ${ty})`);
        } else {
          o.artG.setAttribute("transform", `translate(${tx}, ${ty}) rotate(${o.rot.toFixed(1)})`);
        }
      }
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
    update(state);

    return {
      update,
      destroy: () => {
        destroyed = true;
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      },
    };
  }

  return { createMicroscope };
})();
