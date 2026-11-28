(() => {
  "use strict";

  const canvas = document.getElementById("bg");
  const ctx = canvas.getContext("2d");
  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- настройки ---------- */
  const state = {
    color: "#ff2cf7",
    size: 12,        // шаг сетки в пикселях
    speed: 1,
    threshold: 0.5   // порог: выше — яркие точки
  };

  /* ---------- шум (value noise, 3D) ---------- */
  function hash(x, y, z) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  const fade = t => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;

  function noise(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = fade(x - xi), yf = fade(y - yi), zf = fade(z - zi);
    return lerp(
      lerp(
        lerp(hash(xi, yi, zi), hash(xi + 1, yi, zi), xf),
        lerp(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), xf), yf),
      lerp(
        lerp(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), xf),
        lerp(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), xf), yf),
      zf);
  }
  // три октавы, результат около 0..1
  function field(x, y, z) {
    return (noise(x, y, z) * 0.62 + noise(x * 2.1 + 7.3, y * 2.1 + 1.7, z * 1.4) * 0.28 +
            noise(x * 4.3 + 3.1, y * 4.3 + 9.2, z * 2) * 0.10);
  }

  /* ---------- цвет ---------- */
  let rgb = [255, 44, 247];
  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /* ---------- холст ---------- */
  let W = 0, H = 0, dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reduceMotion) draw(performance.now());
  }
  window.addEventListener("resize", resize);

  /* ---------- курсор ---------- */
  const mouse = { x: -9999, y: -9999, sx: -9999, sy: -9999, active: false };
  window.addEventListener("pointermove", e => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (!mouse.active) { mouse.sx = mouse.x; mouse.sy = mouse.y; mouse.active = true; }
  });
  window.addEventListener("pointerleave", () => { mouse.active = false; mouse.x = mouse.y = -9999; });

  /* ---------- отрисовка ---------- */
  const LEVELS = 6; // ступени яркости тусклых точек
  let time = 0, last = performance.now();

  function draw(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!reduceMotion) time += dt * state.speed;

    // плавное следование курсору
    if (mouse.active) {
      mouse.sx += (mouse.x - mouse.sx) * 0.15;
      mouse.sy += (mouse.y - mouse.sy) * 0.15;
    }

    ctx.fillStyle = "#111";
    ctx.fillRect(0, 0, W, H);

    const step = state.size;
    const cols = Math.ceil(W / step) + 1;
    const rows = Math.ceil(H / step) + 1;
    const scale = 0.0065; // масштаб пятен не зависит от размера точки
    const thr = state.threshold;
    const R = step * 0.42;              // радиус яркой точки
    const rMouse = 170;

    const bright = new Path2D();
    const halo = new Path2D();
    const dim = Array.from({ length: LEVELS }, () => new Path2D());

    for (let j = 0; j < rows; j++) {
      const y = j * step + step / 2;
      for (let i = 0; i < cols; i++) {
        const x = i * step + step / 2;
        let v = field(x * scale, y * scale, time * 0.12);

        if (mouse.active) {
          const dx = x - mouse.sx, dy = y - mouse.sy;
          v += 0.16 * Math.exp(-(dx * dx + dy * dy) / (rMouse * rMouse));
        }

        if (v > thr) {
          bright.moveTo(x + R, y);
          bright.arc(x, y, R, 0, 6.2832);
        } else if (v > thr - 0.035) {
          // чёрная кайма вокруг светлых пятен
          halo.moveTo(x + R, y);
          halo.arc(x, y, R, 0, 6.2832);
        } else {
          // тусклые точки: чем ближе к порогу, тем ярче
          const k = Math.max(0, 1 - (thr - v) / 0.28);
          const lvl = Math.min(LEVELS - 1, Math.floor(k * LEVELS));
          const r = R * (0.55 + 0.4 * k);
          dim[lvl].moveTo(x + r, y);
          dim[lvl].arc(x, y, r, 0, 6.2832);
        }
      }
    }

    for (let l = 0; l < LEVELS; l++) {
      const a = 0.07 + (l / (LEVELS - 1)) * 0.38;
      ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
      ctx.fill(dim[l]);
    }
    ctx.fillStyle = "#000";
    ctx.fill(halo);
    ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    ctx.fill(bright);
  }

  function loop(now) {
    draw(now);
    requestAnimationFrame(loop);
  }

  /* ---------- управление ---------- */
  function setColor(hex) {
    state.color = hex;
    rgb = hexToRgb(hex);
    root.style.setProperty("--accent", hex);
  }

  document.querySelectorAll(".sw").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".sw").forEach(b => {
        b.classList.remove("active");
        b.setAttribute("aria-checked", "false");
      });
      btn.classList.add("active");
      btn.setAttribute("aria-checked", "true");
      setColor(btn.dataset.color);
      if (reduceMotion) draw(performance.now());
    });
  });

  function bindRange(id, outId, apply, format) {
    const input = document.getElementById(id);
    const out = document.getElementById(outId);
    const update = () => {
      apply(parseFloat(input.value));
      out.textContent = format(parseFloat(input.value));
      if (reduceMotion) draw(performance.now());
    };
    input.addEventListener("input", update);
    update();
  }
  bindRange("size", "o-size", v => (state.size = v), v => v);
  bindRange("speed", "o-speed", v => (state.speed = v), v => v.toFixed(1));
  // «Заполнение»: больше значение — больше ярких пятен (порог ниже)
  bindRange("fill", "o-fill", v => (state.threshold = 1 - v / 100), v => v);

  /* ---------- старт ---------- */
  setColor(state.color);
  resize();
  if (reduceMotion) draw(performance.now());
  else requestAnimationFrame(loop);
})();

/* блик на стекле следует за курсором */
(() => {
  const els = document.querySelectorAll(".glass");
  window.addEventListener("pointermove", e => {
    els.forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.bottom < -200 || r.top > innerHeight + 200) return;
      el.style.setProperty("--mx", (e.clientX - r.left) + "px");
      el.style.setProperty("--my", (e.clientY - r.top) + "px");
    });
  });
})();
