// Shared helpers: API calls + the light snow effect.

export async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { "content-type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function showError(el, message) {
  el.textContent = message;
  el.classList.add("show");
}
export function hideError(el) {
  el.classList.remove("show");
  el.textContent = "";
}

// Lightweight canvas snow: ~70 soft flakes, cheap on mobile.
export function startSnow() {
  const canvas = document.getElementById("snow");
  if (!canvas || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ctx = canvas.getContext("2d");
  let w, h;
  const flakes = [];
  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener("resize", resize);
  for (let i = 0; i < 70; i++) {
    flakes.push({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 1 + Math.random() * 2.4,
      speed: 0.4 + Math.random() * 0.9,
      drift: Math.random() * Math.PI * 2,
    });
  }
  (function tick() {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    for (const f of flakes) {
      f.y += f.speed;
      f.drift += 0.008;
      f.x += Math.sin(f.drift) * 0.4;
      if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    requestAnimationFrame(tick);
  })();
}
