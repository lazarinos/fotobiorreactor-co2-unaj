/**
 * Módulo compartido de interfaz y estado de navegación (SSOT · DRY · SoC).
 * Única fuente de verdad para:
 * - Persistencia y sincronización del tema (claro / oscuro) entre todas las páginas.
 * - Estado activo de la barra de navegación (pestañas y anclas de sección).
 * - Limpieza segura de listeners en pagehide.
 */

window.PBRShell = (() => {
  const THEME_KEY = "pbr-theme";
  const listeners = [];
  let observer = null;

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
      const isMatch = href === targetHref;
      a.classList.toggle("nav-active", isMatch);
      if (isMatch) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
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
    const hash = window.location.hash;
    const validHashes = ["#simulador", "#modelo", "#comparacion", "#sensibilidad", "#optimizacion", "#validacion"];
    if (hash && validHashes.includes(hash)) {
      setActiveNavLink(hash);
    } else {
      setActiveNavLink("#simulador");
    }
  }

  function setupScrollSpy() {
    const path = window.location.pathname.split("/").pop() || "index.html";
    if (path !== "" && path !== "index.html") return;
    if (typeof IntersectionObserver === "undefined") return;

    const sectionIds = ["simulador", "modelo", "comparacion", "sensibilidad", "optimizacion", "validacion"];
    const sections = sectionIds.map((id) => document.getElementById(id)).filter(Boolean);
    if (sections.length === 0) return;

    observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length > 0) {
          setActiveNavLink(`#${visible[0].target.id}`);
        }
      },
      { rootMargin: "-25% 0px -55% 0px", threshold: [0.1, 0.35, 0.6] }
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

    const btn = document.getElementById("btn-theme");
    if (btn) {
      addListener(btn, "click", () => {
        const next = applyTheme(getTheme() === "light" ? "dark" : "light", true);
        if (typeof onThemeChange === "function") onThemeChange(next);
      });
    }

    addListener(window, "hashchange", syncNavFromLocation);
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

  return { init, destroy, getTheme, applyTheme, syncNavFromLocation };
})();
