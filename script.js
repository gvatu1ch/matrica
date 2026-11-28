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
    const sy = (window.__scrollY || 0) * 0.3; // фон плывёт при прокрутке

    const bright = new Path2D();
    const halo = new Path2D();
    const dim = Array.from({ length: LEVELS }, () => new Path2D());

    for (let j = 0; j < rows; j++) {
      const y = j * step + step / 2;
      for (let i = 0; i < cols; i++) {
        const x = i * step + step / 2;
        let v = field(x * scale, (y + sy) * scale, time * 0.12);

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
  let raf = 0, px = 0, py = 0;
  const apply = () => {
    raf = 0;
    chars.forEach(ch => {
      const r = ch.getBoundingClientRect();
      const d = Math.hypot(px - (r.left + r.width / 2), py - (r.top + r.height / 2));
      const f = Math.pow(Math.max(0, 1 - d / 230), 2);
      ch.style.setProperty("--ty", (-26 * f).toFixed(1) + "px");
      ch.style.setProperty("--s", (1 + 0.2 * f).toFixed(3));
    });
  };
  window.addEventListener("pointermove", e => { px = e.clientX; py = e.clientY; if (!raf) raf = requestAnimationFrame(apply); });
  document.addEventListener("pointerleave", () => { px = py = -9999; apply(); });
})();

/* ============ плавный скролл с инерцией + блюр при прокрутке ============ */
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) return;
  const fine = matchMedia("(pointer: fine)").matches;
  const canvas = document.getElementById("bg");
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const ease = t => t * t * (3 - 2 * t);
  const docTop = el => { let y = 0; while (el) { y += el.offsetTop; el = el.offsetParent; } return y; };

  const items = [...document.querySelectorAll("[data-r]")].map(el => ({ el, top: 0, h: 0, sig: "" }));
  let vh = innerHeight;
  const measure = () => { vh = innerHeight; items.forEach(it => { it.top = docTop(it.el); it.h = it.el.offsetHeight; it.first = it.top < vh * 0.95; }); };
  measure();
  addEventListener("resize", measure);
  addEventListener("load", measure);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);

  const maxScroll = () => document.documentElement.scrollHeight - innerHeight;
  let target = scrollY, cur = scrollY, lastSet = scrollY, prev = scrollY, blurV = 0, canvasSig = "";

  if (fine) {
    document.documentElement.style.scrollBehavior = "auto";
    addEventListener("wheel", e => {
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const d = e.deltaMode === 1 ? e.deltaY * 34 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
      target = clamp(target + d, 0, maxScroll());
    }, { passive: false });
    // клавиши, ползунок скролла и т.п. — подхватываем без рывков
    addEventListener("scroll", () => {
      if (Math.abs(scrollY - lastSet) > 2) { cur = target = lastSet = scrollY; }
    }, { passive: true });
    document.addEventListener("click", e => {
      const a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a) return;
      const el = document.querySelector(a.getAttribute("href"));
      if (!el) return;
      e.preventDefault();
      target = clamp(docTop(el) - 84, 0, maxScroll());
    });
  }

  let t0 = performance.now();
  function frame(now) {
    const dt = Math.min((now - t0) / 1000, 0.05) || 0.016;
    t0 = now;

    if (fine) {
      cur += (target - cur) * (1 - Math.exp(-dt * 7.5));
      if (Math.abs(target - cur) < 0.05) cur = target;
      if (Math.abs(cur - lastSet) > 0.01) { lastSet = cur; scrollTo(0, cur); }
    }
    const y = fine ? cur : scrollY;
    const v = (y - prev) / dt;
    prev = y;
    window.__scrollY = y;

    // размытие фона зависит от скорости прокрутки
    blurV += (Math.min(Math.abs(v) / 1800, 1) * 7 - blurV) * (1 - Math.exp(-dt * 9));
    const sig = blurV > 0.25 ? "blur(" + (Math.round(blurV * 2) / 2) + "px)" : "none";
    if (sig !== canvasSig) { canvas.style.filter = sig; canvasSig = sig; }

    // блоки появляются из размытия и растворяются при уходе вверх
    for (const it of items) {
      const top = it.top - y, bottom = top + it.h;
      const e = it.first ? 1 : ease(clamp((vh * 0.98 - top) / (vh * 0.34), 0, 1));
      const x = ease(clamp((bottom - 70) / (vh * 0.32), 0, 1));
      const t = Math.min(e, x);
      const onScreen = top < vh && bottom > 0;
      const blur = onScreen ? (1 - t) * 14 : 0;
      const ty = (1 - e) * 48 - (1 - x) * 26;
      const sc = 1 - (1 - t) * 0.035;
      const s = blur.toFixed(1) + "|" + ty.toFixed(1) + "|" + t.toFixed(2) + "|" + sc.toFixed(3);
      if (s === it.sig) continue;
      it.sig = s;
      const st = it.el.style;
      st.filter = blur > 0.15 ? "blur(" + blur.toFixed(1) + "px)" : "";
      st.opacity = (0.1 + 0.9 * t).toFixed(3);
      st.translate = "0 " + ty.toFixed(1) + "px";
      st.scale = sc.toFixed(4);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
