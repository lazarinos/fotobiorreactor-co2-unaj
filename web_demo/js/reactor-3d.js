/**
 * Vista 3D interactiva de la columna. Canvas proyectado en perspectiva, sin WebGL
 * ni dependencias externas. El API update/destroy coincide con reactor-svg.js.
 */
window.PBRReactor3D = (() => {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const rgba = (color, alpha) => `rgba(${color.join(", ")}, ${alpha})`;
  const defaultPitch = 0.20;

  function createReactor(container, options = {}) {
    container.innerHTML = "";
    const canvas = document.createElement("canvas");
    canvas.className = "reactor-3d-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Fotobiorreactor 3D animado. Arrastra para girar y usa los controles para ampliar.");
    container.appendChild(canvas);
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return { update() {}, destroy() {} };

    const buttons = document.createElement("div");
    buttons.className = "reactor-3d-controls";
    buttons.setAttribute("aria-label", "Controles de vista 3D");
    buttons.innerHTML = `<button type="button" aria-label="Alejar reactor" title="Alejar">−</button><button type="button" aria-label="Acercar reactor" title="Acercar">+</button><button type="button" aria-label="Restablecer vista 3D" title="Restablecer vista">↺</button>`;
    container.appendChild(buttons);
    const [zoomOut, zoomIn, reset] = buttons.querySelectorAll("button");

    const state = {
      speciesKey: "chlorella", biomass: 0.1, vvm: 0.2, irradiance: 120,
      kLa: 32, co2ppm: 425, pressureAtm: 0.62, fT: 1, fpH: 1,
      focusComponent: null,
    };
    let yaw = -0.52;
    let pitch = defaultPitch;
    let zoom = 1.08;
    let width = 1;
    let height = 1;
    let dpr = 1;
    let rafId = null;
    let destroyed = false;
    let lastTs = 0;
    let dragging = false;
    let lastPointer = null;
    const pointInDisk = (i, seed, extent) => {
      const radial = Math.sqrt((i * 0.61803398875 + seed) % 1) * extent;
      const angle = i * 2.39996322973 + seed * Math.PI * 2;
      return { x: Math.cos(angle) * radial, z: Math.sin(angle) * radial };
    };
    const bubbles = Array.from({ length: 30 }, (_, i) => ({
      phase: (i * 0.61803398875) % 1,
      ...pointInDisk(i, 0.19, 0.38),
      radius: 0.034 + (i % 5) * 0.006,
      speed: 0.10 + (i % 7) * 0.018,
    }));
    const cells = Array.from({ length: 38 }, (_, i) => ({
      phase: (i * 0.41421356237) % 1,
      ...pointInDisk(i, 0.47, 0.34),
      size: 0.025 + (i % 5) * 0.005,
      spin: i * 0.73,
    }));

    const camera = { distance: 4.35 };
    function project(x, y, z) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const rx = x * cy - z * sy;
      const rz = x * sy + z * cy;
      const ry = y * cp - rz * sp;
      const depth = camera.distance - (rz * cp + y * sp);
      const k = (height * 0.92) * zoom / Math.max(1.8, depth);
      return { x: width * 0.5 + rx * k, y: height * 0.51 - ry * k, scale: k, depth };
    }

    function projectRimPoint(y, radius, angle) {
      const worldAngle = angle - yaw;
      return project(radius * Math.cos(worldAngle), y, radius * Math.sin(worldAngle));
    }

    function projectRimArc(y, radius, start, end, steps = 36) {
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        pts.push(projectRimPoint(y, radius, mix(start, end, i / steps)));
      }
      return pts;
    }

    function pathEllipse(y, radius, steps = 72) {
      return projectRimArc(y, radius, 0, Math.PI * 2, steps);
    }

    function tracePath(pts, close = false) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      if (close) ctx.closePath();
    }

    function strokePath(pts, color, lineWidth, close = false) {
      tracePath(pts, close);
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
    function fillPath(pts, fill, stroke = null) {
      tracePath(pts, true);
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.stroke();
      }
    }

    const labelHeight = 23;
    const labelPadding = 7;

    function drawCallout(label, point, x, y, labelWidth, side, showAll) {
      const edge = side === "left" ? x + labelWidth : x;
      strokePath([point, { x: edge, y: y + labelHeight / 2 }], "rgba(255, 204, 94, .96)", showAll ? 1 : 1.7);
      ctx.beginPath();
      ctx.arc(point.x, point.y, showAll ? 3.5 : 8, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 204, 94, .98)";
      ctx.lineWidth = showAll ? 1.25 : 2;
      ctx.stroke();
      ctx.fillStyle = "rgba(255, 204, 94, .22)";
      ctx.fill();
      ctx.fillStyle = "rgba(6, 23, 27, .94)";
      ctx.strokeStyle = "rgba(255, 204, 94, .92)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x, y, labelWidth, labelHeight, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#FFF2C4";
      ctx.fillText(label, x + labelPadding, y + 15, labelWidth - 2 * labelPadding);
    }

    function drawComponentLabels(targets, selection, reactorHalfWidth) {
      ctx.save();
      ctx.font = "600 11px Inter, sans-serif";
      ctx.textAlign = "left";
      const textWidth = (label) => Math.ceil(ctx.measureText(label).width) + 2 * labelPadding;
      const margin = 6;
      if (selection === "all") {
        const columnWidth = Math.max(65, width / 2 - reactorHalfWidth - 2 * margin);
        const spacing = labelHeight + 5;
        for (const side of ["left", "right"]) {
          const column = Object.values(targets)
            .filter((target) => target.side === side)
            .sort((a, b) => a.point.y - b.point.y);
          // La columna derecha empieza debajo de los botones de zoom.
          let nextY = side === "right" ? 44 : margin;
          column.forEach(({ label, shortLabel, point }, index) => {
            const text = textWidth(label) <= columnWidth ? label : shortLabel;
            const labelWidth = Math.min(textWidth(text), columnWidth);
            const lastY = height - margin - labelHeight - (column.length - 1 - index) * spacing;
            const y = clamp(point.y - labelHeight / 2, nextY, lastY);
            const x = side === "left" ? margin : width - labelWidth - margin;
            drawCallout(text, point, x, y, labelWidth, side, true);
            nextY = y + spacing;
          });
        }
      } else if (targets[selection]) {
        const { label, point } = targets[selection];
        const side = point.x < width * 0.55 ? "right" : "left";
        const labelWidth = Math.max(94, textWidth(label));
        const startX = side === "right" ? point.x + 14 : point.x - labelWidth - 14;
        const x = clamp(startX, margin, width - labelWidth - margin);
        const y = clamp(point.y - 26, 44, height - labelHeight - margin);
        drawCallout(label, point, x, y, labelWidth, side, false);
      }
      ctx.restore();
    }

    function draw(now) {
      if (destroyed) return;
      const dt = Math.min(0.06, lastTs ? (now - lastTs) / 1000 : 0.016);
      lastTs = now;
      yaw += dragging ? 0 : dt * 0.12;
      ctx.clearRect(0, 0, width, height);
      const topY = 0.38;
      const bottomY = -1.96;
      const radius = 0.49;
      const liquidY = bottomY + (topY - bottomY) * 0.80;
      const liquidFloorY = bottomY + 0.04;
      const liquidRadius = radius * 0.96;
      const isChl = state.speciesKey === "chlorella";
      const density = clamp((Math.log1p(Math.max(0, state.biomass - 0.08) * 2.6) / Math.log1p(4)), 0, 1);
      const liquidLit = isChl ? [128, 207, 75] : [67, 202, 221];
      const liquidShade = isChl ? [28, 91, 45] : [14, 79, 107];
      const cameraY = camera.distance * Math.sin(pitch);
      const cameraRadius = camera.distance * Math.cos(pitch);

      // Base de apoyo y difusor.
      const foot = pathEllipse(bottomY - 0.08, radius * 1.24);
      fillPath(foot, "rgba(109, 141, 148, .16)", "rgba(193, 220, 224, .30)");
      const baseTop = pathEllipse(bottomY + 0.03, radius * 1.10);
      fillPath(baseTop, "rgba(123, 156, 162, .38)", "rgba(206, 230, 233, .55)");

      // Gas y medio líquido dentro del cilindro transparente.
      const topEllipse = pathEllipse(topY, radius);
      const bottomEllipse = pathEllipse(bottomY, radius);
      const glassTangent = Math.asin(radius / cameraRadius);
      const sidePoint = (side, y) => projectRimPoint(y, radius, side === 1 ? glassTangent : Math.PI - glassTangent);
      const leftTop = sidePoint(-1, topY);
      const leftBottom = sidePoint(-1, bottomY);
      const rightTop = sidePoint(1, topY);
      const rightBottom = sidePoint(1, bottomY);
      // Los arcos se unen en las tangentes a la cámara para formar la silueta del líquido.
      const tangent = Math.asin(liquidRadius / cameraRadius);
      const rimNear = (y) => projectRimArc(y, liquidRadius, tangent, Math.PI - tangent);
      const rimFar = (y) => projectRimArc(y, liquidRadius, tangent, -Math.PI - tangent);
      const surfaceNear = rimNear(liquidY);
      const surfaceFar = rimFar(liquidY);
      const upperEdge = cameraY >= liquidY ? surfaceFar : surfaceNear;
      const lowerEdge = cameraY >= liquidFloorY ? rimNear(liquidFloorY) : rimFar(liquidFloorY);
      const liquidOutline = [...upperEdge, ...lowerEdge.reverse()];
      const surface = [...surfaceNear, ...surfaceFar.slice().reverse()];

      const middleY = (liquidY + liquidFloorY) * 0.5;
      const left = projectRimPoint(middleY, liquidRadius, Math.PI - tangent).x;
      const right = projectRimPoint(middleY, liquidRadius, tangent).x;
      const liquidGrad = ctx.createLinearGradient(left, 0, right, 0);
      liquidGrad.addColorStop(0, rgba(liquidShade, 0.80));
      liquidGrad.addColorStop(0.26, rgba(liquidLit, 0.67));
      liquidGrad.addColorStop(0.54, rgba(liquidLit, 0.47));
      liquidGrad.addColorStop(1, rgba(liquidShade, 0.88));
      fillPath(liquidOutline, liquidGrad);

      const surfaceY = project(0, liquidY, 0).y;
      const floorY = project(0, liquidFloorY, 0).y;
      const lightGrad = ctx.createLinearGradient(0, surfaceY, 0, floorY);
      lightGrad.addColorStop(0, rgba(liquidLit, 0.12 + clamp(state.irradiance / 2000, 0, 0.2)));
      lightGrad.addColorStop(0.45, rgba(liquidLit, 0));
      lightGrad.addColorStop(1, rgba(liquidShade, 0.50));
      fillPath(liquidOutline, lightGrad);

      // Microalgas y burbujas se proyectan en perspectiva y se ordenan por profundidad.
      ctx.save();
      tracePath(liquidOutline, true);
      ctx.clip();
      const activeBubbles = Math.round(8 + clamp(state.vvm / 0.75, 0, 1) * 22);
      const activeCells = Math.round(12 + density * 24);
      const objects = [];
      for (let i = 0; i < activeCells; i++) {
        const c = cells[i];
        const y = mix(liquidFloorY + 0.16, liquidY - 0.12, c.phase) + Math.sin(now * 0.0007 + c.spin) * 0.035;
        const drift = Math.sin(now * 0.00045 + c.spin) * 0.035;
        objects.push({ kind: "cell", c, p: project(c.x + drift, y, c.z + Math.cos(now * 0.00037 + c.spin) * 0.03) });
      }
      for (let i = 0; i < activeBubbles; i++) {
        const b = bubbles[i];
        const phase = (b.phase + now * 0.00004 * b.speed * (0.65 + state.vvm)) % 1;
        const y = mix(liquidFloorY + 0.12, liquidY, phase);
        objects.push({ kind: "bubble", b, p: project(b.x + Math.sin(now * 0.001 + i) * 0.02, y, b.z) });
      }
      objects.sort((a, b) => b.p.depth - a.p.depth);
      for (const o of objects) {
        const p = o.p;
        if (o.kind === "bubble") {
          const r = Math.max(2.8, o.b.radius * p.scale * 1.8);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          const sphere = ctx.createRadialGradient(p.x - r * 0.34, p.y - r * 0.40, r * 0.08, p.x, p.y, r);
          sphere.addColorStop(0, "rgba(255, 255, 255, .92)");
          sphere.addColorStop(0.32, "rgba(173, 230, 238, .72)");
          sphere.addColorStop(1, "rgba(89, 163, 179, .30)");
          ctx.fillStyle = sphere;
          ctx.fill();
          ctx.strokeStyle = "rgba(233, 255, 255, .86)";
          ctx.lineWidth = Math.max(0.9, r * 0.12);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(p.x - r * 0.28, p.y - r * 0.3, Math.max(1.0, r * 0.19), 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255, 255, 255, .84)";
          ctx.fill();
        } else if (isChl) {
          const r = Math.max(2.0, o.c.size * p.scale * 1.55);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(127, 200, 71, .88)";
          ctx.fill();
          ctx.strokeStyle = "rgba(207, 244, 164, .88)";
          ctx.lineWidth = Math.max(0.65, r * 0.12);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(p.x + r * 0.10, p.y, r * 0.58, -0.85, 1.3);
          ctx.strokeStyle = "rgba(31, 103, 40, .88)";
          ctx.lineWidth = Math.max(1, r * 0.25);
          ctx.stroke();
        } else {
          const r = Math.max(1.7, o.c.size * p.scale * 1.1);
          ctx.beginPath();
          ctx.moveTo(p.x - r * 1.8, p.y);
          for (let n = 0; n <= 14; n++) {
            const u = n / 14;
            ctx.lineTo(p.x - r * 1.8 + u * r * 3.6, p.y + Math.sin(u * Math.PI * 4 + o.c.spin + now * 0.0015) * r * 0.85);
          }
          ctx.strokeStyle = "rgba(54, 214, 224, .92)";
          ctx.lineWidth = Math.max(1.2, r * 0.50);
          ctx.lineCap = "round";
          ctx.stroke();
        }
      }
      ctx.restore();

      // Menisco, paredes frontal y posterior y reflejos del vidrio.
      const surfaceColor = isChl ? [221, 250, 169] : [187, 246, 250];
      fillPath(surface, rgba(surfaceColor, cameraY >= liquidY ? 0.36 : 0.16));
      strokePath(surfaceFar, rgba(surfaceColor, 0.42), 1);
      strokePath(surfaceNear, rgba(surfaceColor, 0.85), 1.5);
      strokePath([leftTop, leftBottom], "rgba(220, 250, 252, .92)", 2.6);
      strokePath([rightTop, rightBottom], "rgba(181, 230, 235, .62)", 1.8);
      strokePath(topEllipse, "rgba(235, 255, 255, .94)", 2.0);
      strokePath(bottomEllipse, "rgba(193, 235, 239, .72)", 1.4);
      const shineTop = projectRimPoint(topY - 0.02, radius, 2.45);
      const shineBottom = projectRimPoint(bottomY + 0.14, radius, 2.45);
      strokePath([shineTop, shineBottom], "rgba(245, 255, 255, .42)", Math.max(2, width * 0.012));
      // Tapa, tubo de salida y difusor visible.
      strokePath(pathEllipse(topY, radius * 1.08), "rgba(210, 241, 244, .34)", 1.0);
      const outletA = project(0, topY, 0);
      const outletB = project(0, topY + 0.22, 0);
      strokePath([outletA, outletB], "rgba(216, 242, 244, .75)", 2.4);
      const sparger = pathEllipse(bottomY + 0.12, radius * 0.68, 48);
      strokePath(sparger, "rgba(218, 234, 235, .65)", 2.3);

      if (state.focusComponent) {
        const particleNear = (kind, y) => {
          const reference = project(0, y, 0);
          let closest = reference;
          let distance = Infinity;
          for (const object of objects) {
            if (object.kind !== kind) continue;
            const offset = Math.abs(object.p.y - reference.y);
            if (offset >= distance) continue;
            closest = object.p;
            distance = offset;
          }
          return closest;
        };
        const componentTargets = {
          glass: { label: "Pared de vidrio", shortLabel: "Vidrio", side: "right", point: sidePoint(1, middleY) },
          medium: { label: "Medio de cultivo", shortLabel: "Cultivo", side: "left", point: project(0, middleY, 0) },
          bubbles: { label: "Burbujas de gas", shortLabel: "Burbujas", side: "right", point: particleNear("bubble", liquidY - 0.40) },
          algae: { label: "Microalgas", shortLabel: "Microalgas", side: "left", point: particleNear("cell", liquidFloorY + 0.50) },
          sparger: { label: "Difusor de gas", shortLabel: "Difusor", side: "right", point: project(0, bottomY + 0.12, 0) },
          outlet: { label: "Salida de O₂", shortLabel: "Salida O₂", side: "right", point: outletB },
          light: { label: "Luz PAR", shortLabel: "Luz PAR", side: "left", point: projectRimPoint(liquidY - 0.12, liquidRadius, 2.45) },
        };
        drawComponentLabels(componentTargets, state.focusComponent, Math.max(rightTop.x, rightBottom.x) - width / 2);
      }
      rafId = requestAnimationFrame(draw);
    }

    function resize() {
      const rect = container.getBoundingClientRect();
      width = Math.max(180, rect.width);
      const minHeight = options.minHeight ?? 240;
      const maxHeight = options.maxHeight ?? 400;
      const heightScale = options.heightScale ?? 0.82;
      height = Math.max(minHeight, Math.min(maxHeight, width * heightScale));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function setZoom(next) {
      zoom = clamp(next, 0.68, 2.4);
    }
    const onPointerDown = (e) => {
      dragging = true;
      lastPointer = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add("is-dragging");
    };
    const onPointerMove = (e) => {
      if (!dragging || !lastPointer) return;
      yaw += (e.clientX - lastPointer.x) * 0.009;
      pitch = clamp(pitch + (e.clientY - lastPointer.y) * 0.006, -0.62, 0.62);
      lastPointer = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = () => {
      dragging = false;
      lastPointer = null;
      canvas.classList.remove("is-dragging");
    };
    const onWheel = (e) => {
      e.preventDefault();
      setZoom(zoom * (e.deltaY < 0 ? 1.10 : 0.91));
    };
    const onZoomIn = () => setZoom(zoom * 1.2);
    const onZoomOut = () => setZoom(zoom / 1.2);
    const onReset = () => { yaw = -0.52; pitch = defaultPitch; zoom = 1.08; };
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    zoomIn.addEventListener("click", onZoomIn);
    zoomOut.addEventListener("click", onZoomOut);
    reset.addEventListener("click", onReset);
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    resize();
    rafId = requestAnimationFrame(draw);

    return {
      update(nextState) { Object.assign(state, nextState); },
      focusComponent(component) { state.focusComponent = component || null; },
      resize,
      destroy() {
        destroyed = true;
        if (rafId !== null) cancelAnimationFrame(rafId);
        resizeObserver.disconnect();
        canvas.removeEventListener("pointerdown", onPointerDown);
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("pointerup", onPointerUp);
        canvas.removeEventListener("pointercancel", onPointerUp);
        canvas.removeEventListener("wheel", onWheel);
        zoomIn.removeEventListener("click", onZoomIn);
        zoomOut.removeEventListener("click", onZoomOut);
        reset.removeEventListener("click", onReset);
      },
    };
  }

  return { createReactor };
})();
