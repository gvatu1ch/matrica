(() => {
  "use strict";

  const canvas = document.getElementById("bg");
  const root = document.documentElement;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const state = { color: "#ff2cf7", size: 12, speed: 1, threshold: 0.5 };
  let rgb = [255, 44, 247];
  const hexToRgb = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

  const mouse = { x: -9999, y: -9999, sx: -9999, sy: -9999, active: false };
  addEventListener("pointermove", e => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (!mouse.active) { mouse.sx = mouse.x; mouse.sy = mouse.y; mouse.active = true; }
  }, { passive: true });
  document.addEventListener("pointerleave", () => { mouse.active = false; });

  let time = 0, last = performance.now();
  const advance = now => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (!reduceMotion) time += dt * state.speed;
    if (mouse.active) { mouse.sx += (mouse.x - mouse.sx) * 0.25; mouse.sy += (mouse.y - mouse.sy) * 0.25; }
  };

  /* =====================  WebGL: весь фон считает видеокарта  ===================== */
  function createGL() {
    const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "high-performance" });
    if (!gl) return null;

    const VS = "attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }";
    const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes; uniform float uStep; uniform float uSc; uniform float uTime; uniform float uThr;
uniform vec3 uColor; uniform vec3 uMouse; uniform float uMR;
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y);
}
void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 cell = floor(p / uStep);
  vec2 c = (cell + .5) * uStep;
  vec2 n = (cell + .5) * uSc;
  float t = uTime;
  float v = vn(n + vec2(t * .20, t * .11)) * .62
          + vn(n * 2.1 + vec2(-t * .28 + 7.3, t * .21 + 1.7)) * .28
          + vn(n * 4.3 + vec2(t * .35 + 3.1, -t * .18 + 9.2)) * .10;
  if (uMouse.z > .5) { vec2 dm = c - uMouse.xy; v += .16 * exp(-dot(dm, dm) / (uMR * uMR)); }
  float R = uStep * .42;
  float d = length(p - c);
  vec3 bg = vec3(.0667);
  vec3 col; float r;
  if (v > uThr) { col = uColor; r = R; }
  else if (v > uThr - .035) { col = vec3(0.); r = R; }
  else {
    float k = max(0., 1. - (uThr - v) / .28);
    float l = min(5., floor(k * 6.));
    col = mix(bg, uColor, .07 + l / 5. * .38);
    r = R * (.55 + .4 * (l + .5) / 6.);
  }
  float cov = 1. - smoothstep(r - .75, r + .75, d);
  gl_FragColor = vec4(mix(bg, col, cov), 1.);
}`;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
    const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const U = {};
    ["uRes", "uStep", "uSc", "uTime", "uThr", "uColor", "uMouse", "uMR"].forEach(n => (U[n] = gl.getUniformLocation(prog, n)));
    let dpr = 1;

    return {
      resize() {
        dpr = Math.min(devicePixelRatio || 1, 1.5);
        canvas.width = Math.round(innerWidth * dpr);
        canvas.height = Math.round(innerHeight * dpr);
        gl.viewport(0, 0, canvas.width, canvas.height);
      },
      draw() {
        gl.uniform2f(U.uRes, canvas.width, canvas.height);
        gl.uniform1f(U.uStep, state.size * dpr);
        gl.uniform1f(U.uSc, 0.0065 * state.size);
        gl.uniform1f(U.uTime, time);
        gl.uniform1f(U.uThr, state.threshold);
        gl.uniform3f(U.uColor, rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
        gl.uniform3f(U.uMouse, mouse.sx * dpr, mouse.sy * dpr, mouse.active ? 1 : 0);
        gl.uniform1f(U.uMR, 170 * dpr);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    };
  }

  /* =====================  запасной вариант без WebGL (Canvas 2D)  ===================== */
  function create2D() {
    const ctx = canvas.getContext("2d", { alpha: false });
    const LEVELS = 6;
    let dpr = 1, S = 0, R = 0, spBright, spHalo, spDim = [], W = 0, H = 0, lastDraw = 0;
    const N = 256, MASK = 255, tab = new Float32Array(N * N);
    let seed = 1337;
    for (let i = 0; i < tab.length; i++) {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      tab[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    const vn = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const x0 = xi & MASK, y0 = (yi & MASK) * N, x1 = (xi + 1) & MASK, y1 = ((yi + 1) & MASK) * N;
      const a = tab[y0 + x0], b = tab[y0 + x1], c = tab[y1 + x0], d = tab[y1 + x1];
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    const sprite = (radius, fill) => {
      const c = document.createElement("canvas"); c.width = c.height = S * dpr;
      const g = c.getContext("2d"); g.scale(dpr, dpr); g.fillStyle = fill;
      g.beginPath(); g.arc(S / 2, S / 2, radius, 0, 6.2832); g.fill(); return c;
    };
    const build = () => {
      R = state.size * 0.42; S = Math.ceil(R) * 2 + 2;
      spBright = sprite(R, `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`); spHalo = sprite(R, "#000"); spDim = [];
      for (let l = 0; l < LEVELS; l++) spDim.push(sprite(R * (0.55 + 0.4 * (l + 0.5) / LEVELS), `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${0.07 + (l / (LEVELS - 1)) * 0.38})`));
    };
    return {
      resize() {
        dpr = devicePixelRatio >= 1.5 ? 2 : 1; W = innerWidth; H = innerHeight;
        canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); build();
      },
      invalidate() { build(); },
      draw(now) {
        if (now - lastDraw < 32) return; lastDraw = now;
        ctx.fillStyle = "#111"; ctx.fillRect(0, 0, W, H);
        const step = state.size, cols = Math.ceil(W / step) + 1, rows = Math.ceil(H / step) + 1, sc = 0.0065 * step, thr = state.threshold, t = time;
        const half = S / 2, off = step / 2;
        for (let j = 0; j < rows; j++) {
          const ny = (j + 0.5) * sc, py = j * step + off;
          for (let i = 0; i < cols; i++) {
            const nx = (i + 0.5) * sc, px = i * step + off;
            let v = vn(nx + t * 0.2, ny + t * 0.11) * 0.62 + vn(nx * 2.1 - t * 0.28 + 7.3, ny * 2.1 + t * 0.21 + 1.7) * 0.28 + vn(nx * 4.3 + t * 0.35 + 3.1, ny * 4.3 - t * 0.18 + 9.2) * 0.1;
            if (mouse.active) { const dx = px - mouse.sx, dy = py - mouse.sy; v += 0.16 * Math.exp(-(dx * dx + dy * dy) / 28900); }
            const sp = v > thr ? spBright : v > thr - 0.035 ? spHalo : spDim[Math.min(LEVELS - 1, (Math.max(0, 1 - (thr - v) / 0.28) * LEVELS) | 0)];
            ctx.drawImage(sp, Math.round(px - half), Math.round(py - half), S, S);
          }
        }
      }
    };
  }

  const r = createGL() || create2D();
  const redraw = () => { if (reduceMotion) { advance(performance.now()); r.draw(performance.now()); } };

  function setColor(hex) {
    state.color = hex; rgb = hexToRgb(hex);
    root.style.setProperty("--accent", hex);
    if (r.invalidate) r.invalidate();
  }
  document.querySelectorAll(".sw").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".sw").forEach(b => { b.classList.remove("active"); b.setAttribute("aria-checked", "false"); });
      btn.classList.add("active"); btn.setAttribute("aria-checked", "true");
      setColor(btn.dataset.color); redraw();
    });
  });
  function bindRange(id, outId, apply, format) {
    const input = document.getElementById(id), out = document.getElementById(outId);
    const update = () => { apply(parseFloat(input.value)); out.textContent = format(parseFloat(input.value)); if (r.invalidate) r.invalidate(); redraw(); };
    input.addEventListener("input", update);
    apply(parseFloat(input.value)); out.textContent = format(parseFloat(input.value));
  }
  bindRange("size", "o-size", v => (state.size = v), v => v);
  bindRange("speed", "o-speed", v => (state.speed = v), v => v.toFixed(1));
  bindRange("fill", "o-fill", v => (state.threshold = 1 - v / 100), v => v);

  // переключатель «реальное размытие стекла»
  const hq = document.getElementById("hq");
  if (hq) {
    try { if (localStorage.getItem("hq") === "1") { hq.checked = true; root.classList.add("hq"); } } catch (e) {}
    hq.addEventListener("change", () => {
      root.classList.toggle("hq", hq.checked);
      try { localStorage.setItem("hq", hq.checked ? "1" : "0"); } catch (e) {}
    });
  }

  setColor(state.color);
  r.resize();
  addEventListener("resize", () => { r.resize(); redraw(); });
  advance(performance.now()); r.draw(performance.now());

  if (!reduceMotion) {
    const loop = now => {
      requestAnimationFrame(loop);
      if (document.hidden) { last = now; return; }
      advance(now);
      r.draw(now);
    };
    requestAnimationFrame(loop);
  }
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


/* ============ жидкое стекло: преломление на краях (Chrome / Edge) ============ */
(() => {
  const brands = (navigator.userAgentData && navigator.userAgentData.brands) || [];
  if (!brands.some(b => /Chromium/i.test(b.brand))) return; // в других браузерах остаётся размытие без преломления
  const root = document.documentElement;
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("width", "0"); svg.setAttribute("height", "0");
  svg.setAttribute("aria-hidden", "true");
  svg.style.cssText = "position:absolute;pointer-events:none";
  const defs = document.createElementNS(NS, "defs");
  svg.appendChild(defs);
  document.body.appendChild(svg);

  const els = [...document.querySelectorAll(".glass")];
  const sizes = new Map();
  let uid = 0;

  function build(el) {
    const w = el.offsetWidth, h = el.offsetHeight;
    if (w < 4 || h < 4) return;
    const prev = sizes.get(el);
    if (prev && prev.w === w && prev.h === h) return;

    const s = 0.5;                                   // карта в половинном разрешении
    const mw = Math.max(2, Math.round(w * s)), mh = Math.max(2, Math.round(h * s));
    const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, Math.min(w, h) / 2);
    const bezel = Math.min(26, Math.min(w, h) / 2 * 0.9);
    const cv = document.createElement("canvas");
    cv.width = mw; cv.height = mh;
    const g = cv.getContext("2d");
    const img = g.createImageData(mw, mh), d = img.data;
    const cx = w / 2, cy = h / 2;
    for (let y = 0; y < mh; y++) {
      const Y = (y + 0.5) / s;
      for (let x = 0; x < mw; x++) {
        const X = (x + 0.5) / s;
        const qx = Math.abs(X - cx) - (cx - r), qy = Math.abs(Y - cy) - (cy - r);
        let sd, nx, ny;
        if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); sd = l - r; nx = qx / l * Math.sign(X - cx); ny = qy / l * Math.sign(Y - cy); }
        else if (qx > qy) { sd = qx - r; nx = Math.sign(X - cx); ny = 0; }
        else { sd = qy - r; nx = 0; ny = Math.sign(Y - cy); }
        const dIn = -sd;
        let mag = 0;
        if (dIn >= 0 && dIn < bezel) mag = Math.pow(1 - dIn / bezel, 2.2);
        const i = (y * mw + x) * 4;
        d[i] = 128 - nx * mag * 127;                 // сдвиг к центру — эффект выпуклой линзы
        d[i + 1] = 128 - ny * mag * 127;
        d[i + 2] = 128; d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);

    let rec = prev;
    if (!rec) {
      const id = "lg" + (uid++);
      const f = document.createElementNS(NS, "filter");
      f.setAttribute("id", id);
      f.setAttribute("filterUnits", "userSpaceOnUse");
      f.setAttribute("color-interpolation-filters", "sRGB");
      const fi = document.createElementNS(NS, "feImage");
      fi.setAttribute("preserveAspectRatio", "none");
      fi.setAttribute("result", "m");
      const fd = document.createElementNS(NS, "feDisplacementMap");
      fd.setAttribute("in", "SourceGraphic"); fd.setAttribute("in2", "m");
      fd.setAttribute("scale", "46");
      fd.setAttribute("xChannelSelector", "R"); fd.setAttribute("yChannelSelector", "G");
      f.append(fi, fd); defs.appendChild(f);
      rec = { id, f, fi };
      el.style.setProperty("--lg", "url(#" + id + ")");
    }
    for (const a of ["x", "y"]) { rec.f.setAttribute(a, "0"); rec.fi.setAttribute(a, "0"); }
    rec.f.setAttribute("width", w); rec.f.setAttribute("height", h);
    rec.fi.setAttribute("width", w); rec.fi.setAttribute("height", h);
    rec.fi.setAttribute("href", cv.toDataURL());
    rec.w = w; rec.h = h;
    sizes.set(el, rec);
  }

  const refresh = () => { if (root.classList.contains("hq")) els.forEach(build); };
  const hq = document.getElementById("hq");
  if (hq) hq.addEventListener("change", () => { if (hq.checked) requestAnimationFrame(refresh); });
  let t = 0;
  addEventListener("resize", () => { clearTimeout(t); t = setTimeout(refresh, 150); });
  if ("ResizeObserver" in window) {
    const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(refresh, 100); });
    els.forEach(el => ro.observe(el));
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(refresh);
  refresh();
})();
