/**
 * Reactor de columna de burbujeo animado en SVG + requestAnimationFrame.
 * Representa geometría 0.10 × 1.00 m (80 % volumen útil = 6.283 L):
 * - Color RGB del cultivo se oscurece progresivamente con la biomasa X(t).
 * - Haz lateral de luz (atenuación cualitativa tipo Beer-Lambert) varía con I y X(t).
 * - Burbujas emergen del difusor y ascienden a velocidad y cantidad proporcionales a vvm (hasta 1.50).
 * - Microalgas ("plantitas"): células esféricas con cloroplasto en copa (Chlorella vulgaris)
 *   y filamentos helicoidales multiciclo (Arthrospira platensis) con circulación convectiva.
 */

window.PBRReactorSVG = (() => {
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

  // Crea un filamento helicoidal de Arthrospira platensis (3.5 espiras visibles)
  function spiralPathD() {
    return "M -8 0 Q -6 -4 -4 0 T 0 0 T 4 0 T 8 0";
  }

  function createReactor(container, { compact = false, annotations = false } = {}) {
    container.innerHTML = "";
    const width = compact ? 195 : 238;
    const height = compact ? 345 : 415;

    const svg = el("svg", {
      viewBox: annotations ? `-62 0 ${width + 102} ${height}` : `0 0 ${width} ${height}`,
      width: "100%",
      role: "img",
      "aria-label":
        "Esquema animado del fotobiorreactor de columna de burbujeo de 0.10 por 1.00 metros con microalgas y burbujas",
    });

    const uid = Math.random().toString(36).slice(2, 8);
    const defs = el("defs");
    const colX = compact ? 52 : 70;
    const colW = compact ? 84 : 92;
    const colTop = 26;
    const colH = compact ? 275 : 335;
    const liqTop = colTop + colH * 0.20; // 20 % headspace, 80 % volumen útil
    const liqH = colH * 0.80;

    // Clip para el líquido
    const clipId = `liq-clip-${uid}`;
    const clip = el("clipPath", { id: clipId });
    clip.appendChild(el("rect", { x: colX + 2, y: liqTop, width: colW - 4, height: liqH - 2, rx: 6 }));
    defs.appendChild(clip);

    // Gradiente de vidrio cilíndrico
    const glassGradId = `glass-grad-${uid}`;
    const glassGrad = el("linearGradient", { id: glassGradId, x1: "0%", y1: "0%", x2: "100%", y2: "0%" });
    glassGrad.appendChild(el("stop", { offset: "0%", "stop-color": "#ffffff", "stop-opacity": "0.22" }));
    glassGrad.appendChild(el("stop", { offset: "16%", "stop-color": "#ffffff", "stop-opacity": "0.04" }));
    glassGrad.appendChild(el("stop", { offset: "82%", "stop-color": "#000000", "stop-opacity": "0.06" }));
    glassGrad.appendChild(el("stop", { offset: "100%", "stop-color": "#ffffff", "stop-opacity": "0.14" }));
    defs.appendChild(glassGrad);

    // Haz de luz lateral con atenuación dentro del medio (Beer-Lambert cualitativo)
    const beamGradId = `beam-grad-${uid}`;
    const beamGrad = el("linearGradient", { id: beamGradId, x1: "0%", y1: "0%", x2: "100%", y2: "0%" });
    const beamStop0 = el("stop", { offset: "0%", "stop-color": "#F9D678", "stop-opacity": "0.38" });
    const beamStop1 = el("stop", { offset: "58%", "stop-color": "#F2B134", "stop-opacity": "0.12" });
    const beamStop2 = el("stop", { offset: "100%", "stop-color": "#F2B134", "stop-opacity": "0.0" });
    beamGrad.appendChild(beamStop0);
    beamGrad.appendChild(beamStop1);
    beamGrad.appendChild(beamStop2);
    defs.appendChild(beamGrad);

    svg.appendChild(defs);

    // Panel LED y flechas de irradiancia lateral
    const lightGroup = el("g", { class: "light-rays" });
    const rayYPositions = [liqTop + 34, liqTop + 92, liqTop + 150, liqTop + 208];
    const lightLines = [];
    const lightHeads = [];

    const ledBar = el("rect", {
      x: compact ? 24 : 12,
      y: liqTop + 12,
      width: compact ? 6 : 7,
      height: liqH - 28,
      rx: 3,
      fill: "#F7C86A",
      opacity: compact ? "0.78" : "0.85",
      style: "filter: drop-shadow(0 0 6px rgba(247, 200, 106, 0.55));",
    });
    lightGroup.appendChild(ledBar);

    const arrowX1 = compact ? 34 : 24;
    for (const ry of rayYPositions) {
      const line = el("line", {
        x1: arrowX1,
        y1: ry,
        x2: colX - 10,
        y2: ry,
        stroke: "#F7C86A",
        "stroke-width": compact ? "1.3" : "1.6",
        "stroke-dasharray": "4 3",
        opacity: compact ? "0.65" : "0.75",
      });
      const head = el("polygon", {
        points: `${colX - 10},${ry - 3.5} ${colX - 4},${ry} ${colX - 10},${ry + 3.5}`,
        fill: "#F7C86A",
        opacity: compact ? "0.78" : "0.85",
      });
      lightGroup.appendChild(line);
      lightGroup.appendChild(head);
      lightLines.push(line);
      lightHeads.push(head);
    }
    const lightLbl = el("text", {
      x: compact ? 27 : 15,
      y: liqTop - 5,
      "text-anchor": "middle",
      fill: "#F7C86A",
      "font-size": "9.5",
      "font-weight": "600",
      "font-family": "JetBrains Mono, monospace",
    });
    lightLbl.textContent = "PAR";
    lightGroup.appendChild(lightLbl);
    svg.appendChild(lightGroup);

    // Cilindro exterior (headspace + soporte)
    svg.appendChild(
      el("rect", {
        x: colX,
        y: colTop,
        width: colW,
        height: colH,
        rx: 10,
        fill: "rgba(18, 49, 58, 0.55)",
        stroke: "#2C6272",
        "stroke-width": "1.8",
      })
    );

    // Medio líquido con color dinámico interpolado
    const liquidRect = el("rect", {
      x: colX + 2,
      y: liqTop,
      width: colW - 4,
      height: liqH - 2,
      rx: 6,
      fill: "#3E6B24",
      "fill-opacity": "0.52",
    });
    svg.appendChild(liquidRect);

    // Menisco superior
    const meniscus = el("ellipse", {
      cx: colX + colW / 2,
      cy: liqTop,
      rx: (colW - 4) / 2,
      ry: 4,
      fill: "#6EA33A",
      "fill-opacity": "0.65",
    });
    svg.appendChild(meniscus);

    // Contenido recortado dentro del líquido: haz de luz, microalgas y burbujas
    const insideGroup = el("g", { "clip-path": `url(#${clipId})` });

    const beamRect = el("rect", {
      x: colX + 2,
      y: liqTop,
      width: colW - 4,
      height: liqH - 2,
      fill: `url(#${beamGradId})`,
      "pointer-events": "none",
    });
    insideGroup.appendChild(beamRect);

    const cellsGroup = el("g");
    const bubblesGroup = el("g");
    insideGroup.appendChild(cellsGroup);
    insideGroup.appendChild(bubblesGroup);
    svg.appendChild(insideGroup);

    // Difusor (sparger) poroso en la base
    const spargerX = colX + 14;
    const spargerW = colW - 28;
    svg.appendChild(
      el("rect", {
        x: spargerX,
        y: colTop + colH - 12,
        width: spargerW,
        height: 6,
        rx: 3,
        fill: "#A6C1C6",
        opacity: "0.9",
      })
    );
    // Pequeños poros del difusor
    for (let i = 0; i < 6; i++) {
      svg.appendChild(
        el("circle", {
          cx: spargerX + 6 + (i * (spargerW - 12)) / 5,
          cy: colTop + colH - 9,
          r: 1.0,
          fill: "#0B1F24",
          opacity: "0.65",
        })
      );
    }

    // Salida de gas (O2) en la parte superior
    svg.appendChild(
      el("line", {
        x1: colX + colW / 2,
        y1: colTop,
        x2: colX + colW / 2,
        y2: colTop - 13,
        stroke: "#CFE2E6",
        "stroke-width": "1.8",
      })
    );
    svg.appendChild(
      el("polygon", {
        points: `${colX + colW / 2 - 3.5},${colTop - 12} ${colX + colW / 2},${colTop - 18} ${colX + colW / 2 + 3.5},${colTop - 12}`,
        fill: "#CFE2E6",
      })
    );
    const outLabel = el("text", {
      x: colX + colW / 2 + 8,
      y: colTop - 10,
      fill: "#E8F1F2",
      "font-size": "10.5",
      "font-weight": "600",
      "font-family": "JetBrains Mono, monospace",
    });
    outLabel.textContent = compact ? "Salida O₂" : "O₂ ↑ · D=0.10 m";
    svg.appendChild(outLabel);

    // Tubo de entrada de gas inferior
    svg.appendChild(
      el("line", {
        x1: colX + colW / 2,
        y1: colTop + colH,
        x2: colX + colW / 2,
        y2: colTop + colH + 17,
        stroke: "#CFE2E6",
        "stroke-width": "2.4",
      })
    );
    const gasLabel = el("text", {
      x: colX + colW / 2,
      y: colTop + colH + 31,
      "text-anchor": "middle",
      fill: "#E8F1F2",
      "font-size": "10.5",
      "font-weight": "600",
      "font-family": "JetBrains Mono, monospace",
    });
    gasLabel.textContent = "Aire + CO₂";
    svg.appendChild(gasLabel);

    // Brillo de vidrio superior
    svg.appendChild(
      el("rect", {
        x: colX,
        y: colTop,
        width: colW,
        height: colH,
        rx: 10,
        fill: `url(#${glassGradId})`,
        "pointer-events": "none",
      })
    );

    // Cotas geométricas en vista principal
    if (!compact) {
      const dimX = colX + colW + 14;
      svg.appendChild(el("line", { x1: dimX, y1: colTop, x2: dimX, y2: colTop + colH, stroke: "#2C6272", "stroke-width": "1" }));
      svg.appendChild(el("line", { x1: dimX - 4, y1: colTop, x2: dimX + 4, y2: colTop, stroke: "#2C6272", "stroke-width": "1" }));
      svg.appendChild(el("line", { x1: dimX - 4, y1: colTop + colH, x2: dimX + 4, y2: colTop + colH, stroke: "#2C6272", "stroke-width": "1" }));
      const hTxt = el("text", {
        x: dimX + 7,
        y: colTop + colH / 2 + 3,
        fill: "#E8F1F2",
        "font-size": "10.5",
        "font-weight": "600",
        "font-family": "JetBrains Mono, monospace",
      });
      hTxt.textContent = "1.00 m";
      svg.appendChild(hTxt);

      const dTxt = el("text", {
        x: colX + colW / 2,
        y: colTop + colH + 45,
        "text-anchor": "middle",
        fill: "#CFE2E6",
        "font-size": "10",
        "font-weight": "500",
        "font-family": "JetBrains Mono, monospace",
      });
      dTxt.textContent = "Útil: 6.283 L (80 %)";
      svg.appendChild(dTxt);
    }

    container.appendChild(svg);

    // Pool de burbujas (nacen sobre el ancho del difusor)
    const MAX_BUBBLES = 50;
    const bubbles = [];
    for (let i = 0; i < MAX_BUBBLES; i++) {
      const r = 1.4 + Math.random() * 2.5;
      const startX = spargerX + 4 + Math.random() * (spargerW - 8);
      const node = el("circle", {
        cx: startX,
        cy: liqTop + Math.random() * liqH,
        r,
        fill: "rgba(232, 241, 242, 0.12)",
        stroke: "#E8F1F2",
        "stroke-width": "0.9",
        opacity: "0.55",
      });
      bubblesGroup.appendChild(node);
      bubbles.push({
        node,
        x: startX,
        y: parseFloat(node.getAttribute("cy")),
        r,
        speed: 0.65 + Math.random() * 0.7,
        phase: Math.random() * Math.PI * 2,
        spread: (Math.random() - 0.5) * 14,
      });
    }

    // Pool de microalgas ("plantitas") diferenciadas visualmente del medio
    const MAX_CELLS = 54;
    const cells = [];
    const colCenter = colX + colW / 2;
    for (let i = 0; i < MAX_CELLS; i++) {
      const u = Math.random(); // 0..1 posición transversal normalizada
      const cx = colX + 9 + u * (colW - 18);
      const cy = liqTop + 14 + Math.random() * (liqH - 30);
      const radius = 2.5 + Math.random() * 1.9;

      // Grupo Chlorella: esfera verde lima con contorno oscuro + brillo de cloroplasto
      const chlG = el("g", { opacity: "0" });
      chlG.appendChild(
        el("circle", {
          cx: 0,
          cy: 0,
          r: radius.toFixed(1),
          fill: "#A3E635",
          stroke: "#1B3B12",
          "stroke-width": "0.8",
        })
      );
      chlG.appendChild(
        el("circle", {
          cx: (-radius * 0.28).toFixed(1),
          cy: (-radius * 0.28).toFixed(1),
          r: (radius * 0.34).toFixed(1),
          fill: "#ECFCCB",
          opacity: "0.8",
        })
      );

      // Grupo Arthrospira: filamento helicoidal de varias espiras en turquesa luminoso
      const artG = el("g", { opacity: "0" });
      artG.appendChild(
        el("path", {
          d: spiralPathD(),
          fill: "none",
          stroke: "#062C38",
          "stroke-width": "3.2",
          "stroke-linecap": "round",
          opacity: "0.65",
        })
      );
      artG.appendChild(
        el("path", {
          d: spiralPathD(),
          fill: "none",
          stroke: "#5EEAD4",
          "stroke-width": "1.6",
          "stroke-linecap": "round",
        })
      );

      cellsGroup.appendChild(chlG);
      cellsGroup.appendChild(artG);

      cells.push({
        chlG,
        artG,
        x: cx,
        y: cy,
        lane: cx < colCenter ? -1 : 1,
        phase: Math.random() * Math.PI * 2,
        rot: Math.random() * 360,
        rotSpeed: (Math.random() - 0.5) * 32,
        speed: 0.65 + Math.random() * 0.75,
        isRising: Math.abs(cx - colCenter) < colW * 0.26,
      });
    }

    const callouts = {};
    let focusedComponent = "";
    if (annotations) {
      const right = colX + colW + 15;
      const left = colX - 14;
      const parts = {
        light: { title: "Luz PAR", x: left, y: liqTop + 7, px: Number(ledBar.getAttribute("x")) + 3, py: liqTop + 21 },
        outlet: { title: "Salida de O₂", x: right, y: colTop - 7, px: colCenter, py: colTop - 17 },
        glass: { title: "Pared de vidrio", x: right, y: liqTop + 48, px: colX + colW, py: liqTop + 48 },
        medium: { title: "Medio de cultivo", x: left, y: liqTop + 78, px: colCenter - 12, py: liqTop + 78 },
        bubbles: { title: "Burbujas", x: right, y: liqTop + liqH * 0.54, px: colCenter, py: liqTop + liqH * 0.54 },
        algae: { title: "Microalgas", x: left, y: liqTop + liqH * 0.70, px: colCenter, py: liqTop + liqH * 0.70 },
        sparger: { title: "Difusor", x: right, y: colTop + colH - 9, px: colCenter, py: colTop + colH - 9 },
      };
      const layer = el("g", { class: "reactor-svg-callouts", "aria-hidden": "true", "pointer-events": "none" });
      for (const [key, { title, x, y, px, py }] of Object.entries(parts)) {
        const onLeft = x < colCenter;
        const group = el("g", { display: "none" });
        const line = el("line", { x1: x + (onLeft ? 4 : -4), y1: y, x2: px, y2: py });
        const marker = el("circle", { cx: px, cy: py, r: 3.5 });
        const label = el("text", { x, y: y + 4, "text-anchor": onLeft ? "end" : "start" });
        label.textContent = title;
        group.append(line, marker, label);
        layer.appendChild(group);
        callouts[key] = { group, line, marker, y };
      }
      svg.appendChild(layer);
    }

    function focusComponent(component) {
      focusedComponent = component;
      for (const [key, { group }] of Object.entries(callouts)) {
        group.setAttribute("display", component === key || component === "all" ? "inline" : "none");
      }
      if (annotations) {
        outLabel.setAttribute("visibility", component === "outlet" || component === "all" ? "hidden" : "visible");
        lightLbl.setAttribute("visibility", component === "light" || component === "all" ? "hidden" : "visible");
      }
    }

    function setCalloutPoint(callout, point) {
      if (!point) return;
      callout.line.setAttribute("x2", point.x);
      callout.line.setAttribute("y2", point.y);
      callout.marker.setAttribute("cx", point.x);
      callout.marker.setAttribute("cy", point.y);
    }

    const state = {
      speciesKey: "chlorella",
      biomass: 0.10,
      vvm: 0.20,
      activeCells: 12,
      irradiance: 120,
      kLa: 32.1,
      co2ppm: 425,
      pressureAtm: 0.62,
      fT: 1.0,
      fpH: 1.0,
    };

    let lastTs = performance.now();
    let rafId = null;
    let destroyed = false;
    let lastActiveBubbles = -1;

    function updateVisuals(nextState) {
      Object.assign(state, nextState);
      const isChl = state.speciesKey === "chlorella";

      // Escala de biomasa suave hasta ~1.6 g/L
      const normX = Math.min(1.0, Math.max(0.0, Math.log1p(Math.max(0, state.biomass - 0.08) * 2.6) / Math.log1p(4.0)));
      const vigor = Math.max(0.0, Math.min(1.0, state.fT * state.fpH));

      // Oscurecimiento REAL del medio (más oliva/opaco si hay estrés térmico o de pH)
      const chlHigh = lerpRgb([112, 108, 44], [36, 84, 24], vigor);
      const artHigh = lerpRgb([64, 88, 90], [11, 79, 99], vigor);
      const parseRgb = (str) => str.match(/\d+/g).map(Number);

      const liquidColor = isChl
        ? lerpRgb([163, 217, 119], parseRgb(chlHigh), normX)
        : lerpRgb([103, 216, 232], parseRgb(artHigh), normX);
      const meniscusColor = isChl
        ? lerpRgb([187, 230, 145], [58, 118, 36], normX)
        : lerpRgb([145, 230, 242], [22, 112, 134], normX);
      const fillOp = 0.24 + normX * 0.58;

      liquidRect.setAttribute("fill", liquidColor);
      liquidRect.setAttribute("fill-opacity", fillOp.toFixed(3));
      meniscus.setAttribute("fill", meniscusColor);
      meniscus.setAttribute("fill-opacity", Math.min(0.92, fillOp + 0.16).toFixed(3));

      // Etiqueta viva del gas alimentado
      if (!compact) {
        gasLabel.textContent = `${Math.round(state.co2ppm)} ppm · ${state.pressureAtm.toFixed(2)} atm`;
      }

      // Intensidad del LED, flechas y penetración del haz (Beer-Lambert cualitativo)
      const normI = Math.min(1.0, Math.max(0.15, state.irradiance / 250.0));
      ledBar.setAttribute("opacity", (0.28 + normI * 0.72).toFixed(2));
      for (const l of lightLines) {
        l.setAttribute("opacity", (0.22 + normI * 0.73).toFixed(2));
        l.setAttribute("stroke-width", (1.0 + normI * 1.4).toFixed(2));
      }
      for (const h of lightHeads) {
        h.setAttribute("opacity", (0.28 + normI * 0.72).toFixed(2));
      }
      beamStop0.setAttribute("stop-opacity", (0.08 + normI * 0.34).toFixed(2));
      const penetration = Math.max(24, Math.round(82 - normX * 52));
      beamStop1.setAttribute("offset", `${penetration}%`);
      beamStop1.setAttribute("stop-opacity", (0.04 + normI * 0.14).toFixed(2));

      // Densidad visible de "plantitas" (células / filamentos) proporcional a X(t)
      const activeCells = Math.max(7, Math.round(7 + normX * (MAX_CELLS - 7)));
      state.activeCells = activeCells;
      for (let i = 0; i < MAX_CELLS; i++) {
        const show = i < activeCells;
        cells[i].chlG.setAttribute("opacity", show && isChl ? "0.92" : "0");
        cells[i].artG.setAttribute("opacity", show && !isChl ? "0.94" : "0");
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

      const vvmNorm = Math.min(1.0, Math.max(0.0, state.vvm / 1.50));
      const vvmFactor = 0.45 + (state.vvm / 0.20) * 0.72;
      const activeBubbles = Math.max(7, Math.min(MAX_BUBBLES, Math.round(7 + vvmNorm * (MAX_BUBBLES - 7))));
      const updateBubbleVis = activeBubbles !== lastActiveBubbles;
      if (updateBubbleVis) lastActiveBubbles = activeBubbles;

      // Burbujas ascendentes desde el difusor: tamaño inverso a kLa + leve expansión hidrostática
      const klaNorm = Math.min(1.0, Math.max(0.0, (state.kLa - 2.0) / 70.0));
      const bubbleSizeScale = lerp(1.42, 0.72, klaNorm);
      const bubbleCallout = focusedComponent === "all" || focusedComponent === "bubbles" ? callouts.bubbles : null;
      let bubbleTarget;
      for (let i = 0; i < MAX_BUBBLES; i++) {
        const b = bubbles[i];
        if (i >= activeBubbles) {
          if (updateBubbleVis) b.node.setAttribute("opacity", "0");
          continue;
        }
        if (updateBubbleVis) b.node.setAttribute("opacity", "0.62");
        b.y -= 42 * b.speed * Math.min(3.0, vvmFactor) * dtSec;
        if (b.y < liqTop + 5) {
          b.y = colTop + colH - 15;
          b.x = spargerX + 4 + Math.random() * (spargerW - 8);
        }
        const heightFrac = Math.max(0, Math.min(1, (colTop + colH - b.y) / liqH));
        const wobbleX = b.x + b.spread * heightFrac + Math.sin(now * 0.004 + b.phase) * 2.2;
        const dynR = b.r * bubbleSizeScale * (1.0 + 0.14 * heightFrac);
        b.node.setAttribute("cx", wobbleX.toFixed(1));
        b.node.setAttribute("cy", b.y.toFixed(1));
        b.node.setAttribute("r", dynR.toFixed(2));
        if (bubbleCallout && (!bubbleTarget || Math.abs(b.y - bubbleCallout.y) < Math.abs(bubbleTarget.y - bubbleCallout.y))) {
          bubbleTarget = { x: wobbleX, y: b.y };
        }
      }
      if (bubbleCallout) setCalloutPoint(bubbleCallout, bubbleTarget);

      // Circulación convectiva realista: solo muta los nodos visibles
      const convSpeed = 12 * Math.min(2.6, vvmFactor);
      const isChl = state.speciesKey === "chlorella";
      const activeCells = state.activeCells;
      const cellCallout = focusedComponent === "all" || focusedComponent === "algae" ? callouts.algae : null;
      let cellTarget;
      for (let i = 0; i < activeCells; i++) {
        const c = cells[i];
        if (c.isRising) {
          c.y -= convSpeed * c.speed * dtSec;
          if (c.y < liqTop + 10) {
            c.isRising = false;
            c.x = c.lane < 0 ? colX + 10 + Math.random() * 14 : colX + colW - 24 + Math.random() * 14;
          }
        } else {
          c.y += convSpeed * 0.72 * c.speed * dtSec;
          if (c.y > colTop + colH - 18) {
            c.isRising = true;
            c.x = colCenter + (Math.random() - 0.5) * (colW * 0.42);
          }
        }
        const swayX = Math.sin(now * 0.0018 * c.speed + c.phase) * 2.8;
        c.rot += c.rotSpeed * Math.min(2.0, vvmFactor) * dtSec;
        const tx = (c.x + swayX).toFixed(1);
        const ty = c.y.toFixed(1);
        if (isChl) {
          c.chlG.setAttribute("transform", `translate(${tx}, ${ty})`);
        } else {
          c.artG.setAttribute("transform", `translate(${tx}, ${ty}) rotate(${c.rot.toFixed(1)})`);
        }
        if (cellCallout && (!cellTarget || Math.abs(c.y - cellCallout.y) < Math.abs(cellTarget.y - cellCallout.y))) {
          cellTarget = { x: tx, y: c.y };
        }
      }
      if (cellCallout) setCalloutPoint(cellCallout, cellTarget);

      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
    updateVisuals(state);

    return {
      update: updateVisuals,
      focusComponent,
      destroy: () => {
        destroyed = true;
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      },
    };
  }

  return { createReactor };
})();
