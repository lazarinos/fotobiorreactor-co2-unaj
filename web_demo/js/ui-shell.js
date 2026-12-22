/**
 * Módulo compartido de interfaz y estado de navegación (SSOT · DRY · SoC).
 * Única fuente de verdad para:
 * - Persistencia y sincronización del tema (claro / oscuro) entre todas las páginas.
 * - Estado activo de la barra de navegación (secciones internas y páginas externas).
 * - Salto exacto a anclas tras el renderizado de KaTeX / uPlot / Plotly (evita desfase).
 * - Limpieza segura de listeners en pagehide.
 */

window.PBRShell = (() => {
  const THEME_KEY = "pbr-theme";
  const SECTION_IDS = ["simulador", "modelo", "comparacion", "sensibilidad", "optimizacion", "validacion"];
  const listeners = [];
  let observer = null;
  let suppressSpyUntil = 0;

  function getTheme() {
    const attr = document.documentElement.getAttribute("data-theme");
    return attr === "light" || attr === "dark" ? attr : "dark";
  }

  function applyTheme(theme, persist = true) {
    const next = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (_err) {
        // Ignorar si localStorage está restringido
      }
    }
    const btn = document.getElementById("btn-theme");
    if (btn) {
      const isLight = next === "light";
      btn.textContent = isLight ? "☾" : "☀";
      btn.setAttribute("aria-pressed", String(isLight));
      btn.setAttribute("aria-label", isLight ? "Activar tema oscuro" : "Activar tema claro");
      btn.setAttribute("title", isLight ? "Activar tema oscuro" : "Activar tema claro");
    }
    return next;
  }

  function setActiveNavLink(targetHref) {
    const links = document.querySelectorAll(".nav-links a");
    for (const a of links) {
      const href = a.getAttribute("href") || "";
      const isMatch = href === targetHref || href === `index.html${targetHref}`;
      a.classList.toggle("nav-active", isMatch);
      if (isMatch) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
  }

  function isIndexPage() {
    const path = window.location.pathname.split("/").pop() || "index.html";
    return path === "" || path === "index.html";
  }

  function syncNavFromLocation() {
    const path = window.location.pathname.split("/").pop() || "index.html";
    if (path === "estudios.html") {
      setActiveNavLink("estudios.html");
      return;
    }
    if (path === "bitacora.html") {
      setActiveNavLink("bitacora.html");
      return;
    }
    const hash = window.location.hash.replace(/^#/, "");
    if (hash && SECTION_IDS.includes(hash)) {
      setActiveNavLink(`#${hash}`);
    } else {
      setActiveNavLink("#simulador");
    }
  }

  // Salta de forma exacta a la sección solicitada una vez que las gráficas tienen altura real
  function alignToCurrentHash() {
    if (!isIndexPage()) return;
    const id = window.location.hash.replace(/^#/, "");
    if (!id) return;
    const target = document.getElementById(id);
    if (!target) return;

    suppressSpyUntil = performance.now() + 800;
    const topbar = document.querySelector(".topbar");
    const offset = topbar ? topbar.getBoundingClientRect().height + 24 : 88;
    const targetY = Math.max(0, target.getBoundingClientRect().top + window.scrollY - offset);
    window.scrollTo({ top: targetY, behavior: "instant" });
    document.documentElement.classList.remove("nav-jumping");

    if (SECTION_IDS.includes(id)) {
      setActiveNavLink(`#${id}`);
    }
  }

  function setupScrollSpy() {
    if (!isIndexPage() || typeof IntersectionObserver === "undefined") return;
    const sections = SECTION_IDS.map((id) => document.getElementById(id)).filter(Boolean);
    if (sections.length === 0) return;

    observer = new IntersectionObserver(
      (entries) => {
        if (performance.now() < suppressSpyUntil) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length > 0) {
          setActiveNavLink(`#${visible[0].target.id}`);
        }
      },
      { rootMargin: "-20% 0px -60% 0px", threshold: [0.05, 0.25, 0.5] }
    );
    for (const sec of sections) observer.observe(sec);
  }

  function addListener(target, event, handler) {
    target.addEventListener(event, handler);
    listeners.push({ target, event, handler });
  }

  function init({ onThemeChange } = {}) {
    applyTheme(getTheme(), false);
    syncNavFromLocation();
    setupScrollSpy();

    // Evitar desplazamiento errático al hacer clic en anclas internas
    const navLinks = document.querySelectorAll('.nav-links a[href^="#"]');
    for (const link of navLinks) {
      addListener(link, "click", () => {
        suppressSpyUntil = performance.now() + 700;
        const href = link.getAttribute("href");
        if (href) setActiveNavLink(href);
      });
    }

    const btn = document.getElementById("btn-theme");
    if (btn) {
      addListener(btn, "click", () => {
        const next = applyTheme(getTheme() === "light" ? "dark" : "light", true);
        if (typeof onThemeChange === "function") onThemeChange(next);
      });
    }

    addListener(window, "hashchange", () => {
      syncNavFromLocation();
      alignToCurrentHash();
    });
    addListener(window, "pageshow", () => {
      applyTheme(getTheme(), false);
      syncNavFromLocation();
    });
    addListener(window, "pagehide", destroy);
  }

  function destroy() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    while (listeners.length > 0) {
      const { target, event, handler } = listeners.pop();
      target.removeEventListener(event, handler);
    }
  }

  return { init, destroy, getTheme, applyTheme, syncNavFromLocation, alignToCurrentHash };
})();
