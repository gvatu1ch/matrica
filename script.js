/* ============ фон: серое точечное поле, весь расчёт на видеокарте ============ */
(() => {
  "use strict";
  const canvas = document.getElementById("bg");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const SIZE = 12;                 // шаг сетки точек, px
  const THR = 0.5;                 // порог яркой области
  const DOT = [122, 122, 134];     // цвет точек (серый)
  const FPS = 30;                  // фон медленный, 30 кадров/с хватает и вдвое легче для стекла

  const mouse = { x: -9999, y: -9999, sx: -9999, sy: -9999, active: false };
  addEventListener("pointermove", e => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (!mouse.active) { mouse.sx = mouse.x; mouse.sy = mouse.y; mouse.active = true; }
  }, { passive: true });
  document.addEventListener("pointerleave", () => { mouse.active = false; });

  let time = 0, last = performance.now(), lastDraw = 0;
  const pickDpr = () => Math.max(1, Math.min(devicePixelRatio || 1, Math.sqrt(1.8e6 / (innerWidth * innerHeight)), 2));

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
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = {};
    ["uRes", "uStep", "uSc", "uTime", "uThr", "uColor", "uMouse", "uMR"].forEach(n => (U[n] = gl.getUniformLocation(prog, n)));
    gl.uniform1f(U.uSc, 0.0065 * SIZE);
    gl.uniform1f(U.uThr, THR);
    gl.uniform3f(U.uColor, DOT[0] / 255, DOT[1] / 255, DOT[2] / 255);
    let dpr = 1;
    return {
      resize() {
        dpr = pickDpr();
        canvas.width = Math.round(innerWidth * dpr);
        canvas.height = Math.round(innerHeight * dpr);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(U.uRes, canvas.width, canvas.height);
        gl.uniform1f(U.uStep, SIZE * dpr);
        gl.uniform1f(U.uMR, 170 * dpr);
      },
      draw() {
        gl.uniform1f(U.uTime, time);
        gl.uniform3f(U.uMouse, mouse.sx * dpr, mouse.sy * dpr, mouse.active ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    };
  }

  // без WebGL — один статичный кадр на Canvas 2D
  function create2D() {
    const ctx = canvas.getContext("2d", { alpha: false });
    const h = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
    const vn = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      return h(xi, yi) * (1 - u) * (1 - v) + h(xi + 1, yi) * u * (1 - v) + h(xi, yi + 1) * (1 - u) * v + h(xi + 1, yi + 1) * u * v;
    };
    return {
      resize() { canvas.width = innerWidth; canvas.height = innerHeight; this.draw(); },
      draw() {
        ctx.fillStyle = "#111"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        const R = SIZE * 0.42, sc = 0.0065 * SIZE;
        for (let j = 0; j < canvas.height / SIZE + 1; j++) for (let i = 0; i < canvas.width / SIZE + 1; i++) {
          const nx = (i + .5) * sc, ny = (j + .5) * sc;
          const v = vn(nx, ny) * .62 + vn(nx * 2.1 + 7.3, ny * 2.1 + 1.7) * .28 + vn(nx * 4.3 + 3.1, ny * 4.3 + 9.2) * .1;
          ctx.fillStyle = v > THR ? `rgb(${DOT})` : v > THR - .035 ? "#000" : `rgba(${DOT},${.07 + Math.max(0, 1 - (THR - v) / .28) * .38})`;
          ctx.beginPath(); ctx.arc(i * SIZE + SIZE / 2, j * SIZE + SIZE / 2, R, 0, 6.2832); ctx.fill();
        }
      }
    };
  }

  const gl = createGL();
  const r = gl || create2D();
  r.resize();
  addEventListener("resize", () => r.resize());

  if (gl && !reduceMotion) {
    const loop = now => {
      requestAnimationFrame(loop);
      if (document.hidden) { last = now; return; }
      if (now - lastDraw < 1000 / FPS - 2) return;
      lastDraw = now;
      time += Math.min((now - last) / 1000, 0.1);
      last = now;
      if (mouse.active) { mouse.sx += (mouse.x - mouse.sx) * 0.3; mouse.sy += (mouse.y - mouse.sy) * 0.3; }
      gl.draw();
    };
    requestAnimationFrame(loop);
  } else if (gl) gl.draw();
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
    const hr = h1.getBoundingClientRect();
    const near = px > hr.left - 240 && px < hr.right + 240 && py > hr.top - 240 && py < hr.bottom + 240;
    if (!near && !wasNear) return;
    wasNear = near;
    chars.forEach(ch => {
      let f = 0;
      if (near) {
        const r = ch.getBoundingClientRect();
        f = Math.pow(Math.max(0, 1 - Math.hypot(px - (r.left + r.width / 2), py - (r.top + r.height / 2)) / 230), 2);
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
  if (!brands.some(b => /Chromium/i.test(b.brand))) return; // в других браузерах — размытие без преломления
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("width", "0"); svg.setAttribute("height", "0"); svg.setAttribute("aria-hidden", "true");
  svg.style.cssText = "position:absolute;pointer-events:none";
  const defs = document.createElementNS(NS, "defs");
  svg.appendChild(defs);
  document.body.appendChild(svg);

  const els = [...document.querySelectorAll(".glass")];
  const recs = new Map();
  let uid = 0;

  function build(el) {
    const w = el.offsetWidth, h = el.offsetHeight;
    if (w < 4 || h < 4) return;
    const prev = recs.get(el);
    if (prev && prev.w === w && prev.h === h) return;

    const s = 0.4;                                     // карта в низком разрешении — её всё равно растягивают
    const mw = Math.max(2, Math.round(w * s)), mh = Math.max(2, Math.round(h * s));
    const rad = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, Math.min(w, h) / 2);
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
        const qx = Math.abs(X - cx) - (cx - rad), qy = Math.abs(Y - cy) - (cy - rad);
        let sd, nx, ny;
        if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); sd = l - rad; nx = qx / l * Math.sign(X - cx); ny = qy / l * Math.sign(Y - cy); }
        else if (qx > qy) { sd = qx - rad; nx = Math.sign(X - cx); ny = 0; }
        else { sd = qy - rad; nx = 0; ny = Math.sign(Y - cy); }
        const dIn = -sd;
        const mag = dIn >= 0 && dIn < bezel ? Math.pow(1 - dIn / bezel, 2.2) : 0;
        const i = (y * mw + x) * 4;
        d[i] = 128 - nx * mag * 127;                   // сдвиг к центру — эффект выпуклой линзы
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
      fd.setAttribute("scale", "44");
      fd.setAttribute("xChannelSelector", "R"); fd.setAttribute("yChannelSelector", "G");
      f.append(fi, fd); defs.appendChild(f);
      rec = { f, fi };
      el.style.setProperty("--lg", "url(#" + id + ")");
    }
    for (const a of ["x", "y"]) { rec.f.setAttribute(a, "0"); rec.fi.setAttribute(a, "0"); }
    rec.f.setAttribute("width", w); rec.f.setAttribute("height", h);
    rec.fi.setAttribute("width", w); rec.fi.setAttribute("height", h);
    rec.fi.setAttribute("href", cv.toDataURL());
    rec.w = w; rec.h = h;
    recs.set(el, rec);
  }

  let t = 0;
  const refresh = () => els.forEach(build);
  const later = ms => { clearTimeout(t); t = setTimeout(refresh, ms); };
  addEventListener("resize", () => later(150));
  if ("ResizeObserver" in window) { const ro = new ResizeObserver(() => later(100)); els.forEach(el => ro.observe(el)); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(refresh);
  refresh();
})();

/* ============ авто-упрощение стекла, если устройство не тянет ============ */
(() => {
  if (/[?&]q=full/.test(location.search)) return;   // ?q=full — отключить авто-упрощение
  const root = document.documentElement;
  let level = 0, busy = false;
  function measure(done) {
    let n = 0, prev = 0, sum = 0;
    const f = t => {
      if (document.hidden) { prev = 0; return requestAnimationFrame(f); }
      if (prev) { sum += t - prev; n++; }
      prev = t;
      n < 70 ? requestAnimationFrame(f) : done(sum / n);
    };
    requestAnimationFrame(f);
  }
  function check() {
    if (busy || level >= 2) return;
    busy = true;
    measure(avg => {
      busy = false;
      if (avg > 24) {                               // меньше ~40 кадров/с
        level++;
        root.classList.add(level === 1 ? "g-lite" : "g-flat"); // 1: без преломления, 2: без размытия под стеклом
        setTimeout(check, 700);
      }
    });
  }
  setTimeout(check, 3600);                          // после вступительной анимации
  let scrolled = false;
  addEventListener("scroll", () => { if (!scrolled) { scrolled = true; setTimeout(check, 250); } }, { passive: true });
})();
