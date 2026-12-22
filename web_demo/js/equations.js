/**
 * Módulo de ecuaciones dinámicas con KaTeX (SoC: única responsabilidad de fórmulas).
 * Renderiza cada ecuación una sola vez en formato de 2 líneas alineadas usando \htmlClass{...}
 * para evitar desbordamientos y barras de desplazamiento horizontales, y actualiza únicamente
 * los nodos numéricos en cada fotograma sin re-renderizar LaTeX.
 */

window.PBREquations = (() => {
  const DEFINITIONS = [
    {
      id: "eq-biomass",
      tex: String.raw`\begin{aligned}
\frac{dX}{dt} &= (\mu - k_d)\,X \\
&= \bigl(\htmlClass{val-live eq-mu}{0.0000}\;-\;\htmlClass{val-live eq-kd}{0.0010}\bigr)\;\cdot\;\htmlClass{val-chl eq-x}{0.1000}\;=\;\htmlClass{val-chl eq-dx}{0.00000}\;\text{g/(L}\cdot\text{h)}
\end{aligned}`,
    },
    {
      id: "eq-mu",
      tex: String.raw`\begin{aligned}
\mu &= \mu_{\max}\,f_I\,f_C\,f_T\,f_{\text{pH}} \\
&= \htmlClass{val-live eq-mumax}{0.035}\;\cdot\;\htmlClass{val-live eq-fi}{0.50}\;\cdot\;\htmlClass{val-live eq-fc}{0.50}\;\cdot\;\htmlClass{val-live eq-ft}{1.00}\;\cdot\;\htmlClass{val-live eq-fph}{1.00}\;=\;\htmlClass{val-live eq-mu2}{0.0000}\;\text{h}^{-1}
\end{aligned}`,
    },
    {
      id: "eq-transfer",
      tex: String.raw`\begin{aligned}
r_{\text{tr}} &= \min\!\Big(k_L a\,(C^*_{\text{CO}_2} - \alpha_0 C_T),\;F_{\text{CO}_2,\text{in}}\Big) \\
&= \htmlClass{val-atm eq-rtr}{0.0000}\;\text{mmol/(L}\cdot\text{h)}
\end{aligned}`,
    },
    {
      id: "eq-carbon",
      tex: String.raw`\begin{aligned}
\frac{dC_T}{dt} &= r_{\text{tr}} - r_C \\
&= \htmlClass{val-atm eq-rtr2}{0.0000}\;-\;\htmlClass{val-live eq-rc}{0.0000}\;=\;\htmlClass{val-live eq-dct}{0.0000}\;\text{mmol/(L}\cdot\text{h)}
\end{aligned}`,
    },
  ];

  let mounted = false;

  function mount() {
    if (mounted || typeof katex === "undefined") return;
    for (const def of DEFINITIONS) {
      const target = document.getElementById(def.id);
      if (!target) continue;
      katex.render(def.tex, target, {
        displayMode: true,
        throwOnError: false,
        trust: (ctx) => ctx.command === "\\htmlClass",
        strict: false,
      });
    }
    mounted = true;
  }

  function setClassText(cls, text) {
    const nodes = document.getElementsByClassName(cls);
    for (let i = 0; i < nodes.length; i++) {
      nodes[i].textContent = text;
    }
  }

  function updateFrame(sim, idx) {
    if (!mounted) mount();
    const s = sim.series;
    const c = sim.constants;
    const sp = sim.species;
    const i = Math.max(0, Math.min(idx, s.X.length - 1));

    const mu = s.mu[i];
    const X = s.X[i];
    const dX = (mu - sp.kd) * X;
    const fC = s.fC[i];
    const rtr_mmol = s.rtr[i] * 1000.0;
    const rC_mmol = s.rC[i] * 1000.0;
    const dCT_mmol = rtr_mmol - rC_mmol;

    setClassText("eq-mu", mu.toFixed(4));
    setClassText("eq-mu2", mu.toFixed(4));
    setClassText("eq-kd", sp.kd.toFixed(4));
    setClassText("eq-x", X.toFixed(4));
    setClassText("eq-dx", dX.toFixed(5));

    setClassText("eq-mumax", sp.mu_max.toFixed(3));
    setClassText("eq-fi", c.fI.toFixed(2));
    setClassText("eq-fc", fC.toFixed(2));
    setClassText("eq-ft", c.fT.toFixed(2));
    setClassText("eq-fph", c.fpH.toFixed(2));

    setClassText("eq-rtr", rtr_mmol.toFixed(4));
    setClassText("eq-rtr2", rtr_mmol.toFixed(4));
    setClassText("eq-rc", rC_mmol.toFixed(4));
    setClassText("eq-dct", dCT_mmol.toFixed(4));

    const auxEl = document.getElementById("eq-aux-readout");
    if (auxEl) {
      auxEl.innerHTML =
        `<span>C*<sub>CO₂</sub> = <strong class="val-atm">${(c.cStar * 1e6).toFixed(2)} µmol/L</strong></span>` +
        `<span>α₀ = <strong class="val-live">${c.alpha0.toExponential(2)}</strong></span>` +
        `<span>k<sub>L</sub>a = <strong class="val-live">${c.kLa.toFixed(1)} h⁻¹</strong></span>` +
        `<span>F<sub>CO₂,in</sub> = <strong class="val-atm">${(c.maxSupply * 1000).toFixed(4)} mmol/(L·h)</strong></span>`;
    }
  }

  return { mount, updateFrame };
})();
