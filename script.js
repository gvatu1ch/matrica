(() => {
  "use strict";

  const canvas = document.getElementById("bg");
  const ctx = canvas.getContext("2d", { alpha: false });
  const root = document.documentElement;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const state = { color: "#ff2cf7", size: 12, speed: 1, threshold: 0.5 };

  /* ---------- шум: таблица случайных значений, без хэшей на лету ---------- */
  const N = 256, MASK = 255;
  const tab = new Float32Array(N * N);
  let seed = 1337;
  for (let i = 0; i < tab.length; i++) {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    tab[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function vn(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const x0 = xi & MASK, y0 = (yi & MASK) * N, x1 = (xi + 1) & MASK, y1 = ((yi + 1) & MASK) * N;
    const a = tab[y0 + x0], b = tab[y0 + x1], c = tab[y1 + x0], d = tab[y1 + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  /* ---------- цвет и спрайты точек ---------- */
  let rgb = [255, 44, 247];
  const hexToRgb = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

  const LEVELS = 6;
  let dpr = 1, S = 0, R = 0, spBright, spHalo, spDim = [];

  function makeSprite(radius, fill) {
    const c = document.createElement("canvas");
    c.width = c.height = S * dpr;
    const g = c.getContext("2d");
    g.scale(dpr, dpr);
    g.fillStyle = fill;
    g.beginPath();
    g.arc(S / 2, S / 2, radius, 0, 6.2832);
    g.fill();
    return c;
  }
  function buildSprites() {
    R = state.size * 0.42;
    S = Math.ceil(R) * 2 + 2;
    spBright = makeSprite(R, `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`);
    spHalo = makeSprite(R, "#000");
    spDim = [];
    for (let l = 0; l < LEVELS; l++) {
      const k = (l + 0.5) / LEVELS;
      const a = 0.07 + (l / (LEVELS - 1)) * 0.38;
      spDim.push(makeSprite(R * (0.55 + 0.4 * k), `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`));
    }
  }

  /* ---------- холст ---------- */
  let W = 0, H = 0;
  function resize() {
    dpr = devicePixelRatio >= 1.5 ? 2 : 1;
    W = innerWidth; H = innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildSprites();
    draw(performance.now(), true);
  }
  addEventListener("resize", resize);

  const mouse = { x: -9999, y: -9999, sx: -9999, sy: -9999, active: false };
  addEventListener("pointermove", e => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (!mouse.active) { mouse.sx = mouse.x; mouse.sy = mouse.y; mouse.active = true; }
  }, { passive: true });
  document.addEventListener("pointerleave", () => { mouse.active = false; });

  /* ---------- отрисовка (30 кадров/с — глаз не отличает, а браузеру легче) ---------- */
  let time = 0, last = performance.now();
  const FRAME = 1000 / 30;

  function draw(now, force) {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (!reduceMotion) time += dt * state.speed;

    if (mouse.active) {
      mouse.sx += (mouse.x - mouse.sx) * 0.3;
      mouse.sy += (mouse.y - mouse.sy) * 0.3;
    }

    ctx.fillStyle = "#111";
    ctx.fillRect(0, 0, W, H);

    const step = state.size;
    const cols = Math.ceil(W / step) + 1, rows = Math.ceil(H / step) + 1;
    const sc = 0.0065 * step;               // шаг в единицах решётки шума
    const thr = state.threshold;
    const t = time;
    const ox1 = t * 0.20, oy1 = t * 0.11, ox2 = -t * 0.28 + 7.3, oy2 = t * 0.21 + 1.7, ox3 = t * 0.35 + 3.1, oy3 = -t * 0.18 + 9.2;
    const half = S / 2, off = step / 2;
    const useMouse = mouse.active;
    const mR2 = 170 * 170;
    const lowEdge = thr - 0.035;

    for (let j = 0; j < rows; j++) {
      const py = j * step + off;
      const fy = (j + 0.5) * sc / step * step; // (py * 0.0065)
      const ny = (j + 0.5) * sc;
      for (let i = 0; i < cols; i++) {
        const px = i * step + off;
        const nx = (i + 0.5) * sc;
        let v = vn(nx + ox1, ny + oy1) * 0.62 + vn(nx * 2.1 + ox2, ny * 2.1 + oy2) * 0.28 + vn(nx * 4.3 + ox3, ny * 4.3 + oy3) * 0.10;
        if (useMouse) {
          const dx = px - mouse.sx, dy = py - mouse.sy;
          const d2 = dx * dx + dy * dy;
          if (d2 < mR2 * 6) v += 0.16 * Math.exp(-d2 / mR2);
        }
        let sp;
        if (v > thr) sp = spBright;
        else if (v > lowEdge) sp = spHalo;
        else {
          const k = Math.max(0, 1 - (thr - v) / 0.28);
          sp = spDim[Math.min(LEVELS - 1, (k * LEVELS) | 0)];
        }
        ctx.drawImage(sp, Math.round(px - half), Math.round(py - half), S, S);
      }
    }
  }

  function loop(now) {
    requestAnimationFrame(loop);
    if (document.hidden || now - last < FRAME - 2) return;
    draw(now);
  }

  /* ---------- управление ---------- */
  function setColor(hex) {
    state.color = hex; rgb = hexToRgb(hex);
    root.style.setProperty("--accent", hex);
    if (spBright) buildSprites();
  }
  document.querySelectorAll(".sw").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".sw").forEach(b => { b.classList.remove("active"); b.setAttribute("aria-checked", "false"); });
      btn.classList.add("active"); btn.setAttribute("aria-checked", "true");
      setColor(btn.dataset.color);
      if (reduceMotion) draw(performance.now(), true);
    });
  });
  function bindRange(id, outId, apply, format, rebuild) {
    const input = document.getElementById(id), out = document.getElementById(outId);
    const update = () => {
      apply(parseFloat(input.value));
      out.textContent = format(parseFloat(input.value));
      if (rebuild && spBright) buildSprites();
      if (reduceMotion && spBright) draw(performance.now(), true);
    };
    input.addEventListener("input", update);
    update();
  }
  bindRange("size", "o-size", v => (state.size = v), v => v, true);
  bindRange("speed", "o-speed", v => (state.speed = v), v => v.toFixed(1));
  bindRange("fill", "o-fill", v => (state.threshold = 1 - v / 100), v => v);

  setColor(state.color);
  resize();
  if (!reduceMotion) requestAnimationFrame(loop);
})();

/* ============ заголовок по буквам + реакция на курсор ============ */
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const h1 = document.querySelector(".hero h1");
  if (!h1) return;
  let idx = 0;
  h1.querySelectorAll(".l1, .l2").forEach(line => {
    const text = line.textContent;
    line.textContent = "";
    text.split(" ").forEach((word, wi, arr) => {
      const w = document.createElement("span");
      w.className = "word";
      w.setAttribute("aria-hidden", "true");
      [...word].forEach(chr => {
        const s = document.createElement("span");
        s.className = "ch";
        s.textContent = chr;
        s.style.setProperty("--i", idx++);
        w.appendChild(s);
      });
      line.appendChild(w);
      if (wi < arr.length - 1) line.appendChild(document.createTextNode(" "));
    });
  });
  if (reduce || !matchMedia("(pointer: fine)").matches) return;
  const chars = [...h1.querySelectorAll(".ch")];
  let raf = 0, px = -9999, py = -9999, wasNear = false;
  const apply = () => {
    raf = 0;
    // за пределами заголовка ничего не считаем
    const hr = h1.getBoundingClientRect();
    const near = px > hr.left - 240 && px < hr.right + 240 && py > hr.top - 240 && py < hr.bottom + 240;
    if (!near && !wasNear) return;
    wasNear = near;
    chars.forEach(ch => {
      let f = 0;
      if (near) {
        const r = ch.getBoundingClientRect();
        const d = Math.hypot(px - (r.left + r.width / 2), py - (r.top + r.height / 2));
        f = Math.pow(Math.max(0, 1 - d / 230), 2);
      }
      ch.style.setProperty("--ty", (-26 * f).toFixed(1) + "px");
      ch.style.setProperty("--s", (1 + 0.2 * f).toFixed(3));
    });
  };
  addEventListener("pointermove", e => { px = e.clientX; py = e.clientY; if (!raf) raf = requestAnimationFrame(apply); }, { passive: true });
})();

/* ============ блик на стекле: считается только для элемента под курсором ============ */
(() => {
  if (!matchMedia("(pointer: fine)").matches) return;
  let g = null, gx = 0, gy = 0, raf = 0;
  document.addEventListener("pointermove", e => {
    g = e.target.closest && e.target.closest(".glass");
    if (!g) return;
    gx = e.clientX; gy = e.clientY;
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0;
      const r = g.getBoundingClientRect();
      g.style.setProperty("--mx", (gx - r.left) + "px");
      g.style.setProperty("--my", (gy - r.top) + "px");
    });
  }, { passive: true });
})();
