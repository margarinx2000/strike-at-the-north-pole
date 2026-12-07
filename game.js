// Strike at the North Pole — client side.
// The client is deliberately dumb: it renders public state and sends
// offers. The union's hidden demands never reach this file.

import { api, showError, hideError, startSnow, createSoundKit } from "./common.js";

startSnow();

const introCard = document.getElementById("intro-card");
const gameCard = document.getElementById("game-card");
const endingCard = document.getElementById("ending-card");
const introError = document.getElementById("intro-error");
const gameError = document.getElementById("game-error");
const startBtn = document.getElementById("start-btn");
const againBtn = document.getElementById("again-btn");
const muteBtn = document.getElementById("mute-btn");

const sound = createSoundKit();
function paintMuteBtn() {
  muteBtn.textContent = sound.muted ? "🔇" : "🔊";
}
paintMuteBtn();
muteBtn.addEventListener("click", () => {
  sound.unlock();
  sound.toggleMuted();
  paintMuteBtn();
});

let state = null;
let busy = false;

function faceClass(s) {
  if (s.status === "deal") return "face-deal";
  if (s.status === "walkout" || s.status === "midnight") return "face-gone";
  if (s.mood >= 76) return "face-beaming";
  if (s.mood >= 51) return "face-warm";
  if (s.mood >= 26) return "face-grumbling";
  return "face-frosty";
}

// The crowd behind the table follows the same mood bands as Jingle's face.
function crowdClass(s) {
  if (s.status === "walkout" || s.status === "midnight") return "crowd-gone";
  if (s.mood >= 76) return "crowd-beaming";
  if (s.mood >= 51) return "crowd-warm";
  if (s.mood >= 26) return "crowd-grumbling";
  return "crowd-frosty";
}

function render(s) {
  state = s;
  document.getElementById("reaction").textContent = s.reaction;
  document.getElementById("jingle").setAttribute(
    "class",
    `jingle-svg ${faceClass(s)}`
  );
  const crowd = document.getElementById("elf-crowd");
  if (crowd) crowd.setAttribute("class", `elf-crowd ${crowdClass(s)}`);

  document.getElementById("budget-value").textContent = `${s.budgetLeft} / ${s.budgetTotal}`;
  document.getElementById("budget-bar").style.width = `${(s.budgetLeft / s.budgetTotal) * 100}%`;
  document.getElementById("mood-value").textContent = s.mood;
  document.getElementById("mood-label").textContent = s.moodLabel;
  const moodBar = document.getElementById("mood-bar");
  moodBar.style.width = `${s.mood}%`;
  moodBar.classList.toggle("good", s.mood >= 51);
  document.getElementById("round-value").textContent = `${s.round} / ${s.totalRounds} played`;

  const pips = document.getElementById("round-pips");
  pips.innerHTML = "";
  for (let i = 0; i < s.totalRounds; i++) {
    const pip = document.createElement("span");
    pip.className = "pip" + (i < s.round ? " spent" : "");
    pips.appendChild(pip);
  }

  const totalOffered = Object.values(s.offered).reduce((a, b) => a + b, 0);
  document.getElementById("spent-value").textContent = `${totalOffered} offered`;

  const topicsEl = document.getElementById("topics");
  topicsEl.innerHTML = "";
  for (const topic of s.topics) {
    const card = document.createElement("article");
    card.className = "topic";
    const title = document.createElement("h3");
    title.textContent = topic.name;
    const blurb = document.createElement("p");
    blurb.className = "blurb";
    blurb.textContent = topic.blurb;
    const offered = document.createElement("div");
    offered.className = "offered";
    offered.innerHTML = `Offered so far: <span class="pts">${topic.offered} pts</span>`;
    const levels = document.createElement("div");
    levels.className = "levels";
    for (const level of s.levels) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "level-btn" + (level.id === "generous" ? " generous" : "");
      btn.disabled = busy || level.cost > s.budgetLeft || s.status !== "negotiating";
      btn.innerHTML = `${level.name}<small>${level.cost} pts</small>`;
      btn.addEventListener("click", () => makeOffer(topic.id, level.id));
      levels.appendChild(btn);
    }
    card.append(title, blurb, offered, levels);
    topicsEl.appendChild(card);
  }

  if (s.status !== "negotiating") {
    renderEnding(s);
  }
}

function renderEnding(s) {
  gameCard.classList.add("hidden");
  endingCard.classList.remove("hidden");
  const badge = document.getElementById("ending-badge");
  const title = document.getElementById("ending-title");
  const scoreLine = document.getElementById("score-line");
  const titleLine = document.getElementById("title-line");
  const accordLink = document.getElementById("accord-link");
  const gazetteLink = document.getElementById("gazette-link");
  const contract = document.getElementById("contract");

  // Jingle himself appears on the ending card, wearing the expression the
  // ending earned: the big deal grin, or the walkout face.
  const faceSlot = document.getElementById("ending-jingle");
  faceSlot.innerHTML = "";
  const jingleSvg = document.getElementById("jingle");
  if (jingleSvg) {
    const clone = jingleSvg.cloneNode(true);
    clone.removeAttribute("id");
    clone.setAttribute("class", `jingle-svg ${s.status === "deal" ? "face-deal" : "face-gone"}`);
    faceSlot.appendChild(clone);
  }

  // The Gazette covers every ending, deal or disaster alike.
  if (s.gazettePath) {
    gazetteLink.href = s.gazettePath;
    gazetteLink.classList.remove("hidden");
  } else {
    gazetteLink.classList.add("hidden");
  }
  titleLine.innerHTML = s.title
    ? `🏅 Your negotiator title: <span class="the-title">${s.title}</span>`
    : "";
  if (s.status === "deal") {
    badge.textContent = "🤝🎄";
    title.textContent = "Deal! Christmas is saved";
    title.className = "ending-title win";
    scoreLine.textContent = `Your score: ${s.score} (Spirit saved: ${s.budgetLeft}, rounds to spare: ${s.roundsLeft})`;
    contract.classList.remove("hidden");
    if (s.accordPath) {
      accordLink.href = s.accordPath;
      accordLink.classList.remove("hidden");
    }
  } else if (s.status === "walkout") {
    badge.textContent = "🧦❄️";
    title.textContent = "The union walked out";
    title.className = "ending-title lose";
    scoreLine.textContent = "The mood hit zero. Four hundred elves, gone like breath on a window.";
    contract.classList.add("hidden");
  } else {
    badge.textContent = "🕛🔕";
    title.textContent = "Midnight. The strike holds";
    title.className = "ending-title lose";
    scoreLine.textContent = "Five rounds, no deal. The sleigh stays parked this year.";
    contract.classList.add("hidden");
  }
  document.getElementById("ending-reaction").textContent = s.reaction;

  const list = document.getElementById("reveal-list");
  list.innerHTML = "";
  for (const row of s.reveal ?? []) {
    const li = document.createElement("li");
    const left = document.createElement("div");
    const name = document.createElement("span");
    name.className = "r-name";
    name.textContent = row.name;
    const imp = document.createElement("span");
    imp.className = "r-imp";
    imp.textContent = row.importance;
    left.append(name, imp);
    const nums = document.createElement("div");
    nums.className = "r-nums";
    nums.innerHTML = `wanted ${row.minPoints} · you offered ${row.offered} <span class="${row.met ? "met" : "missed"}">${row.met ? "✓ met" : "✗ missed"}</span>`;
    li.append(left, nums);
    list.appendChild(li);
  }
  endingCard.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function makeOffer(topicId, levelId) {
  if (busy || !state) return;
  busy = true;
  sound.unlock();
  sound.tick(); // the paper-rustle of an offer landing on the table
  const prevMood = state.mood;
  hideError(gameError);
  render(state); // disables buttons while the offer travels
  try {
    const next = await api("/api/offer", {
      method: "POST",
      body: JSON.stringify({ id: state.id, topic: topicId, level: levelId }),
    });
    busy = false;
    if (next.status === "deal") sound.chime();
    else if (next.status === "walkout") sound.thud();
    else if (prevMood - next.mood >= 10) sound.thud(); // a mood crash lands heavily too
    render(next);
  } catch (err) {
    busy = false;
    showError(gameError, err.message);
    render(state);
  }
}

async function startGame() {
  sound.unlock(); // first gesture: the audio context may start now
  hideError(introError);
  startBtn.disabled = true;
  try {
    const name = document.getElementById("negotiator-name").value.trim();
    const s = await api("/api/start-game", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
    introCard.classList.add("hidden");
    endingCard.classList.add("hidden");
    gameCard.classList.remove("hidden");
    render(s);
    gameCard.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    showError(introError, err.message);
  } finally {
    startBtn.disabled = false;
  }
}

startBtn.addEventListener("click", startGame);
againBtn.addEventListener("click", () => {
  endingCard.classList.add("hidden");
  introCard.classList.remove("hidden");
  introCard.scrollIntoView({ behavior: "smooth", block: "start" });
});
