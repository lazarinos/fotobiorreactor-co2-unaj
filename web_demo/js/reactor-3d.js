/**
 * Vista 3D interactiva de la columna. Canvas proyectado en perspectiva, sin WebGL
 * ni dependencias externas. El API update/destroy coincide con reactor-svg.js.
 */
window.PBRReactor3D = (() => {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const rgb = (a, b, t) => `rgb(${Math.round(mix(a[0], b[0], t))}, ${Math.round(mix(a[1], b[1], t))}, ${Math.round(mix(a[2], b[2], t))})`;

  function createReactor(container) {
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
    };
    let yaw = -0.52;
    let pitch = -0.16;
    let zoom = 1.08;
    let width = 1;
    let height = 1;
    let dpr = 1;
    let rafId = null;
    let destroyed = false;
    let lastTs = 0;
    let dragging = false;
    let lastPointer = null;
    const bubbles = Array.from({ length: 30 }, (_, i) => ({
      phase: (i * 0.61803398875) % 1,
      x: Math.sin(i * 2.41) * 0.19,
      z: Math.cos(i * 1.73) * 0.19,
      radius: 0.018 + (i % 4) * 0.004,
      speed: 0.10 + (i % 7) * 0.018,
    }));
    const cells = Array.from({ length: 38 }, (_, i) => ({
      phase: (i * 0.41421356237) % 1,
      x: Math.sin(i * 3.11) * 0.24,
      z: Math.cos(i * 2.33) * 0.24,
      size: 0.022 + (i % 5) * 0.004,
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

    function pathEllipse(y, radius, steps = 72) {
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        pts.push(project(Math.cos(a) * radius, y, Math.sin(a) * radius));
      }
      return pts;
    }
    function strokePath(pts, color, lineWidth, close = false) {
      if (!pts.length) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      if (close) ctx.closePath();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
    function fillPath(pts, fill, stroke = null) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.stroke();
      }
    }

    function draw(now) {
      if (destroyed) return;
      const dt = Math.min(0.06, lastTs ? (now - lastTs) / 1000 : 0.016);
      lastTs = now;
      yaw += dragging ? 0 : dt * 0.12;
      ctx.clearRect(0, 0, width, height);
      const cx = width * 0.5;
      const topY = 0.38;
      const bottomY = -1.96;
      const radius = 0.49;
      const liquidY = bottomY + (topY - bottomY) * 0.80;
      const isChl = state.speciesKey === "chlorella";
      const vigor = clamp(state.fT * state.fpH, 0, 1);
      const density = clamp((Math.log1p(Math.max(0, state.biomass - 0.08) * 2.6) / Math.log1p(4)), 0, 1);
      const liquidBase = isChl ? [119, 192, 58] : [44, 190, 211];
      const liquidDeep = isChl ? [20, 96, 32] : [7, 82, 112];

      // Base de apoyo y difusor.
      const foot = pathEllipse(bottomY - 0.08, radius * 1.24);
      fillPath(foot, "rgba(109, 141, 148, .16)", "rgba(193, 220, 224, .30)");
      const baseTop = pathEllipse(bottomY + 0.03, radius * 1.10);
      fillPath(baseTop, "rgba(123, 156, 162, .38)", "rgba(206, 230, 233, .55)");

      // Gas y medio líquido dentro del cilindro transparente.
      const topEllipse = pathEllipse(topY, radius);
      const bottomEllipse = pathEllipse(bottomY, radius);
      const leftTop = project(-radius, topY, 0);
      const leftBottom = project(-radius, bottomY, 0);
      const rightTop = project(radius, topY, 0);
      const rightBottom = project(radius, bottomY, 0);
      const liquidTop = pathEllipse(liquidY, radius * 0.985);
      const liquidBottom = pathEllipse(bottomY + 0.04, radius * 0.985);
      // Plano de líquido frontal visible dentro del vidrio, con sombreado de profundidad.
      const liquidLeftTop = project(-radius * 0.91, liquidY, 0);
      const liquidRightTop = project(radius * 0.91, liquidY, 0);
      const liquidLeftBottom = project(-radius * 0.91, bottomY + 0.08, 0);
      const liquidRightBottom = project(radius * 0.91, bottomY + 0.08, 0);
      const liquidGrad = ctx.createLinearGradient(0, liquidLeftTop.y, 0, liquidLeftBottom.y);
      liquidGrad.addColorStop(0, isChl ? "rgba(143, 216, 70, 0.50)" : "rgba(68, 205, 221, 0.50)");
      liquidGrad.addColorStop(1, isChl ? "rgba(35, 126, 43, 0.76)" : "rgba(12, 112, 147, 0.76)");
      ctx.globalAlpha = 1;
      fillPath([liquidLeftTop, liquidRightTop, liquidRightBottom, liquidLeftBottom], liquidGrad);
      strokePath([liquidLeftTop, liquidRightTop], isChl ? "rgba(216, 255, 148, .90)" : "rgba(180, 255, 255, .90)", 2.0);

      // Haz PAR suave que cae dentro del volumen de cultivo.
      const lightTop = project(-radius * 0.75, liquidY - 0.06, radius * 0.06);
      const lightMid = project(-radius * 0.25, -0.9, radius * 0.04);
      const lightBottom = project(radius * 0.05, bottomY + 0.2, 0);
      const lightGrad = ctx.createLinearGradient(lightTop.x, lightTop.y, lightMid.x, lightMid.y);
      lightGrad.addColorStop(0, `rgba(255, 226, 133, ${0.30 + state.irradiance / 1800})`);
      lightGrad.addColorStop(1, "rgba(255, 226, 133, 0.01)");
      fillPath([lightTop, lightMid, lightBottom], lightGrad);

      // Microalgas y burbujas se proyectan en perspectiva y se ordenan por profundidad.
      const activeBubbles = Math.round(8 + clamp(state.vvm / 0.75, 0, 1) * 22);
      const activeCells = Math.round(12 + density * 24);
      const objects = [];
      for (let i = 0; i < activeCells; i++) {
        const c = cells[i];
        const y = bottomY + 0.22 + c.phase * 1.78;
        const drift = Math.sin(now * 0.00045 + c.spin) * 0.035;
        objects.push({ kind: "cell", c, p: project(c.x + drift, y, c.z + Math.cos(now * 0.00037 + c.spin) * 0.03) });
      }
      for (let i = 0; i < activeBubbles; i++) {
        const b = bubbles[i];
        const phase = (b.phase + now * 0.00004 * b.speed * (0.65 + state.vvm)) % 1;
        const y = bottomY + 0.16 + phase * 1.86;
        objects.push({ kind: "bubble", b, p: project(b.x + Math.sin(now * 0.001 + i) * 0.02, y, b.z) });
      }
      objects.sort((a, b) => b.p.depth - a.p.depth);
      for (const o of objects) {
        const p = o.p;
        if (o.kind === "bubble") {
          const r = Math.max(1.2, o.b.radius * p.scale * 1.45);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(222, 250, 250, .33)";
          ctx.fill();
          ctx.strokeStyle = "rgba(233, 255, 255, .86)";
          ctx.lineWidth = Math.max(0.65, r * 0.13);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(p.x - r * 0.28, p.y - r * 0.3, Math.max(0.6, r * 0.19), 0, Math.PI * 2);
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

      // Menisco, paredes frontal y posterior y reflejos del vidrio.
      const meniscus = pathEllipse(liquidY, radius * 0.985);
      ctx.beginPath();
      ctx.moveTo(meniscus[0].x, meniscus[0].y);
      for (let i = 1; i < meniscus.length; i++) ctx.lineTo(meniscus[i].x, meniscus[i].y);
      ctx.closePath();
      ctx.fillStyle = isChl ? "rgba(190, 232, 132, .35)" : "rgba(163, 241, 243, .32)";
      ctx.fill();
      strokePath(meniscus, "rgba(228, 255, 246, .72)", 1.2);
      strokePath([leftTop, leftBottom], "rgba(220, 250, 252, .92)", 2.6);
      strokePath([rightTop, rightBottom], "rgba(181, 230, 235, .62)", 1.8);
      strokePath(topEllipse, "rgba(235, 255, 255, .94)", 2.0);
      strokePath(bottomEllipse, "rgba(193, 235, 239, .72)", 1.4);
      const shineTop = project(-radius * 0.72, topY - 0.02, radius * 0.63);
      const shineBottom = project(-radius * 0.72, bottomY + 0.14, radius * 0.63);
      strokePath([shineTop, shineBottom], "rgba(245, 255, 255, .42)", Math.max(2, width * 0.012));
      // Tapa, tubo de salida y difusor visible.
      strokePath(pathEllipse(topY, radius * 1.08), "rgba(210, 241, 244, .34)", 1.0);
      const outletA = project(0, topY, 0);
      const outletB = project(0, topY + 0.22, 0);
      strokePath([outletA, outletB], "rgba(216, 242, 244, .75)", 2.4);
      const sparger = pathEllipse(bottomY + 0.12, radius * 0.68, 48);
      strokePath(sparger, "rgba(218, 234, 235, .65)", 2.3);

      // Etiquetas discretas integradas a la vista.
      ctx.fillStyle = "rgba(226, 241, 241, .76)";
      ctx.font = `${Math.max(10, width * 0.035)}px Inter, sans-serif`;
      ctx.textAlign = "center";
      rafId = requestAnimationFrame(draw);
    }

    function resize() {
      const rect = container.getBoundingClientRect();
      width = Math.max(180, rect.width);
      height = Math.max(240, Math.min(400, width * 0.82));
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
      const onReset = () => { yaw = -0.52; pitch = -0.16; zoom = 1.08; };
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
