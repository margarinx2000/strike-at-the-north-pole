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

// Tiny WebAudio sound kit: no audio files, just oscillators and a noise
// buffer. The context is created lazily by unlock(), which must be called
// from a user gesture (browsers refuse to start audio before one).
// Volumes are kept low on purpose: these are table noises, not alarms.
export function createSoundKit() {
  let ctx = null;
  let master = null;
  let muted = false;
  try {
    muted = localStorage.getItem("strike-muted") === "1";
  } catch {
    /* storage unavailable (private mode etc.) — sound simply defaults on */
  }

  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.6;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
  }

  function tone(freq, { type = "sine", at = 0, dur = 0.35, gain = 0.08, slideTo = null } = {}) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst({ at = 0, dur = 0.09, gain = 0.05, freq = 1800 } = {}) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + at;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(master);
    src.start(t0);
  }

  return {
    unlock,
    get muted() {
      return muted;
    },
    toggleMuted() {
      muted = !muted;
      try {
        localStorage.setItem("strike-muted", muted ? "1" : "0");
      } catch {
        /* ignore — the toggle still works for this session */
      }
      if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.6, ctx.currentTime, 0.02);
      return muted;
    },
    // A soft paper-rustle tick as an offer lands on the table.
    tick() {
      noiseBurst({});
      noiseBurst({ at: 0.05, dur: 0.06, gain: 0.03, freq: 1200 });
    },
    // A small sleigh-bell chime for the moment a deal is signed.
    chime() {
      tone(1568, { type: "sine", dur: 0.5, gain: 0.07 });
      tone(2093, { type: "sine", at: 0.07, dur: 0.55, gain: 0.06 });
      tone(2637, { type: "triangle", at: 0.14, dur: 0.6, gain: 0.045 });
    },
    // A low thud for a walkout, or for a mood crash after an offer.
    thud() {
      tone(110, { type: "sine", dur: 0.32, gain: 0.14, slideTo: 48 });
    },
  };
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
