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

  function getPageKey() {
    const bodyPage = document.body && document.body.dataset ? document.body.dataset.page : "";
    if (bodyPage) return bodyPage.toLowerCase();
    const cleaned = (window.location.pathname || "/")
      .replace(/\/+$/, "")
      .split("/")
      .pop() || "";
    const base = cleaned.replace(/\.html$/i, "").toLowerCase();
    if (base === "estudios") return "estudios";
    if (base === "bitacora") return "bitacora";
    return "index";
  }

  function isIndexPage() {
    return getPageKey() === "index";
  }

  function setActiveNavLink(targetHref) {
    const links = document.querySelectorAll(".nav-links a");
    for (const a of links) {
      const href = a.getAttribute("href") || "";
      const isMatch =
        Boolean(targetHref) &&
        (href === targetHref ||
          href === `index.html${targetHref}` ||
          (targetHref === "estudios.html" && (href === "estudios" || href === "estudios.html")) ||
          (targetHref === "bitacora.html" && (href === "bitacora" || href === "bitacora.html")));
      a.classList.toggle("nav-active", isMatch);
      if (isMatch) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
  }

  function syncNavFromLocation() {
    const page = getPageKey();
    if (page === "estudios") {
      setActiveNavLink("estudios.html");
      return;
    }
    if (page === "bitacora") {
      setActiveNavLink("bitacora.html");
      return;
    }
    const hash = window.location.hash.replace(/^#/, "");
    if (hash && SECTION_IDS.includes(hash)) {
      setActiveNavLink(`#${hash}`);
    } else {
      // En la portada (#portada o inicio sin hash) no marcar una sección falsa
      const simEl = document.getElementById("simulador");
      if (simEl && window.scrollY < Math.max(80, simEl.offsetTop - 160)) {
        setActiveNavLink("");
      }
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

    // Limpiar el estado activo al volver arriba (portada)
    const onScrollTop = () => {
      if (performance.now() < suppressSpyUntil) return;
      const simEl = document.getElementById("simulador");
      if (simEl && window.scrollY < Math.max(80, simEl.offsetTop - 180)) {
        setActiveNavLink("");
      }
    };
    addListener(window, "scroll", onScrollTop);
  }

  function addListener(target, event, handler) {
    target.addEventListener(event, handler);
    listeners.push({ target, event, handler });
  }

  function setupMobileNav() {
    const topbar = document.querySelector(".topbar");
    const inner = document.querySelector(".topbar-inner");
    const actions = document.querySelector(".topbar-actions");
    const nav = document.querySelector(".nav-links");
    if (!topbar || !inner || !actions || !nav) return;

    // Evitar duplicación si init se ejecuta más de una vez
    if (document.getElementById("btn-nav-toggle")) return;

    const btn = document.createElement("button");
    btn.id = "btn-nav-toggle";
    btn.type = "button";
    btn.className = "btn btn-icon nav-toggle";
    btn.setAttribute("aria-label", "Abrir menú de navegación");
    btn.setAttribute("aria-expanded", "false");
    if (!nav.id) nav.id = "primary-nav";
    btn.setAttribute("aria-controls", nav.id);
    btn.innerHTML =
      '<span class="nav-toggle-bars" aria-hidden="true"><span></span><span></span><span></span></span>';
    actions.appendChild(btn);

    const backdrop = document.createElement("div");
    backdrop.className = "nav-backdrop";
    backdrop.setAttribute("aria-hidden", "true");
    document.body.appendChild(backdrop);

    const setOpen = (open) => {
      const next = Boolean(open);
      topbar.classList.toggle("is-menu-open", next);
      nav.classList.toggle("is-open", next);
      backdrop.classList.toggle("is-open", next);
      btn.setAttribute("aria-expanded", String(next));
      btn.setAttribute("aria-label", next ? "Cerrar menú de navegación" : "Abrir menú de navegación");
      document.body.classList.toggle("nav-locked", next);
    };

    addListener(btn, "click", () => {
      setOpen(!topbar.classList.contains("is-menu-open"));
    });
    addListener(backdrop, "click", () => setOpen(false));
    addListener(document, "keydown", (e) => {
      if (e.key === "Escape" && topbar.classList.contains("is-menu-open")) {
        setOpen(false);
        btn.focus();
      }
    });
    addListener(window, "resize", () => {
      if (window.innerWidth > 900 && topbar.classList.contains("is-menu-open")) {
        setOpen(false);
      }
    });

    const allLinks = nav.querySelectorAll("a");
    for (const a of allLinks) {
      addListener(a, "click", () => setOpen(false));
    }
  }

  function init({ onThemeChange } = {}) {
    applyTheme(getTheme(), false);
    syncNavFromLocation();
    setupScrollSpy();
    setupMobileNav();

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
