// Shared core logic for "Strike at the North Pole" — a hidden-demands
// negotiation game. It is December 23, the elves have walked out, and the
// player is Santa's negotiator, bargaining with Jingle, Union Rep of
// Local 1225, across a table to save Christmas.
//
// The union's demands are generated here, on the server, and the hidden
// weights and minimum acceptable levels NEVER leave the server while the
// negotiation runs. Clients only ever receive public state: the round, the
// budget left, what has been offered on each topic, the mood meter, and
// Jingle's written reaction. Only when the game ends (deal, walkout or
// midnight) does the server reveal what the union actually wanted.

import { randomBytes, randomInt } from "node:crypto";

export const TOTAL_ROUNDS = 5;
export const START_BUDGET = 100;
export const START_MOOD = 60;
export const DEAL_THRESHOLD = 0.75;
export const ROUNDS_LEFT_BONUS = 10;

// ---------------------------------------------------------------------------
// Topics and offer levels
// ---------------------------------------------------------------------------

export const TOPICS = [
  {
    id: "cookies",
    name: "Cookie Rations",
    blurb: "Two cookies per shift is a famine, not a ration.",
  },
  {
    id: "cocoa",
    name: "Cocoa Breaks",
    blurb: "Ten minutes with a warm mug. The elves time it with a stopwatch now.",
  },
  {
    id: "heating",
    name: "Workshop Heating",
    blurb: "Elves are gluing toys together with numb fingers.",
  },
  {
    id: "quota",
    name: "Toy Quota Cap",
    blurb: "The quota went up forty percent this year. The elves did not.",
  },
  {
    id: "dayoff",
    name: "Christmas Day Off",
    blurb: "One day. After the big night. Purely for sleeping.",
  },
];

export const LEVELS = {
  token: { id: "token", name: "Token", cost: 5, blurb: "A gesture. Mostly symbolic." },
  fair: { id: "fair", name: "Fair", cost: 15, blurb: "A real offer, honestly meant." },
  generous: { id: "generous", name: "Generous", cost: 30, blurb: "The kind of offer that gets repeated in the workshop." },
};

// Priority weights handed out at game start, one per topic, shuffled.
// Exactly one topic gets 5 (their #1 priority) and exactly one gets 0.25
// (the decoy they barely care about).
const WEIGHTS = [5, 3, 2, 1, 0.25];
const TOTAL_WEIGHT = WEIGHTS.reduce((a, b) => a + b, 0); // 11.25

// Hidden minimum acceptable offer (in points) per weight: the top priority
// needs a serious offer before it counts as met; the decoy needs a crumb.
const MIN_BY_WEIGHT = new Map([
  [5, 30],
  [3, 20],
  [2, 15],
  [1, 10],
  [0.25, 5],
]);

const IMPORTANCE_BY_WEIGHT = new Map([
  [5, "Their #1 priority"],
  [3, "They cared a lot"],
  [2, "A real concern"],
  [1, "A minor ask"],
  [0.25, "The decoy — they barely cared"],
]);

// ---------------------------------------------------------------------------
// Jingle's lines. Several per situation, picked at random, so the table
// talk does not feel canned. The tone is the hint system: big reactions
// for the topics the union truly cares about, a shrug for the decoy, and
// open anger when the #1 priority sits at zero late in the game.
// ---------------------------------------------------------------------------

export const REACTIONS = {
  opening: [
    "Jingle adjusts his tiny tie and slides a folder across the table. “Let's be clear, friend. The workshop is cold, the cocoa is water, and the elves have had enough. You have five rounds. Impress me.”",
    "“Evening,” says Jingle, Union Rep, Local 1225. “Four hundred elves are sitting at home right now, knitting picket signs. Five rounds, negotiator. Make them count.”",
  ],
  priorityGenerous: [
    "Jingle's ears perk straight up. “Now THAT,” he says, “is the first sensible thing management has said all year.”",
    "He tries to hide a smile behind his clipboard. He fails completely. “The lads will want to hear about this one.”",
    "Jingle actually puts his pen down. “You lead with that? Keep talking.”",
  ],
  priorityFair: [
    "“A start,” Jingle nods, slowly. “The elves notice effort. We notice bigger effort more, but... a start.”",
    "He writes something down. It might be your offer. It might be a doodle of a cookie. Hard to say.",
    "“Fair,” he says, in the exact tone of a man tasting soup that needs salt. “Fair.”",
  ],
  priorityToken: [
    "Jingle stares at the offer. Then at you. Then back at the offer. “Is this a joke you tell at parties?”",
    "“A token,” he says flatly. “On the thing we care about most. Bold strategy.”",
    "He slides the offer back across the table by one inch. Not a rejection. A warning.",
  ],
  highGenerous: [
    "“The workshop will buzz about that,” Jingle admits. “Good. Not the whole story, but good.”",
    "He nods with genuine respect. “You did your homework. Some of it, anyway.”",
  ],
  highFair: [
    "“Noted, and appreciated,” Jingle says. “The union keeps receipts. Good ones, too.”",
    "A small, real nod. “That moves something. Keep going.”",
  ],
  highToken: [
    "“Crumbs,” Jingle sighs. “We make toys, not pigeons.”",
    "He writes it down in very, very small letters.",
  ],
  midGenerous: [
    "“Generous,” Jingle says, a little surprised. “On that? Huh. The union accepts, and quietly wonders about your priorities.”",
    "He shrugs happily. “We will not say no. We also would not have rioted without it.”",
  ],
  midFair: [
    "“Fine,” he says. “Fine is a word. It is in the minutes now.”",
    "“Reasonable.” He underlines something twice, which for Jingle is nearly applause.",
  ],
  midToken: [
    "Jingle pockets the token offer without looking at it. “Every little helps, they tell me.”",
    "“Mm.” That is the entire review.",
  ],
  decoy: [
    "Jingle blinks. “That? We put that on the list as a joke. But sure. Thanks, I guess.”",
    "“The union accepts,” he says, “with a shrug you could hang a coat on.”",
    "He looks almost embarrassed for you. “Lovely. The lads will... frame that, probably.”",
  ],
  decoyGenerous: [
    "“You spent THAT on the thing we care about least?” Jingle whistles. “The elves will frame this offer. In the break room. As comedy.”",
    "Jingle accepts before you can change your mind, a little too quickly. “Management is very generous. Very... interesting priorities.”",
  ],
  priorityUntouchedEarly: [
    "“One thing, though,” Jingle adds. “There is a topic nobody has mentioned yet. The elves talk about little else.”",
    "He taps the folder. “You are dancing around something, negotiator. The lads have noticed.”",
  ],
  priorityUntouchedLate: [
    "His smile is gone. “We are deep into this now, and the big one is still at zero. The lads are watching.”",
    "“Last-chance territory,” Jingle says quietly. “You know what they want. Everyone in this room knows.”",
  ],
  closeToDeal: [
    "Jingle leans back in his chair. “We are closer than I expected to be. I will give you that.”",
    "“The mood in the workshop is... thawing,” he says. “Do not ruin it.”",
  ],
  deal: [
    "Jingle stands, extends a hand the size of a thimble, and grins. “Deal. The elves go back to work, and Christmas is saved. Somebody ring the sleigh bells.”",
  ],
  walkout: [
    "Jingle closes his folder with terrible calm. “That is enough. The union walks.” Behind him, four hundred tiny boots march out in perfect, furious silence.",
  ],
  midnight: [
    "Somewhere above the workshop, a clock strikes twelve. Jingle sighs. “No deal, then. The strike holds. I hope the reindeer know how to wrap.”",
  ],
};

function pickLine(bank) {
  return bank[randomInt(bank.length)];
}

function reactionCategory(weight, levelId) {
  if (weight >= 5) return levelId === "generous" ? "priorityGenerous" : levelId === "fair" ? "priorityFair" : "priorityToken";
  if (weight >= 3) return levelId === "generous" ? "highGenerous" : levelId === "fair" ? "highFair" : "highToken";
  if (weight >= 1) return levelId === "generous" ? "midGenerous" : levelId === "fair" ? "midFair" : "midToken";
  return levelId === "generous" ? "decoyGenerous" : "decoy";
}

// Mood change caused by an offer, before the end-of-round penalties.
function moodDeltaForOffer(weight, levelId) {
  const table =
    weight >= 5
      ? { token: 3, fair: 8, generous: 14 }
      : weight >= 3
        ? { token: 2, fair: 6, generous: 11 }
        : weight >= 1
          ? { token: 0, fair: 3, generous: 6 }
          : { token: 0, fair: 1, generous: 2 };
  return table[levelId] ?? 0;
}

// ---------------------------------------------------------------------------
// Store abstraction (same shape as the sibling app: Netlify Blobs in
// production, an in-memory Map in tests)
// ---------------------------------------------------------------------------

export async function defaultStore() {
  const { getStore } = await import("@netlify/blobs");
  const blobs = getStore({ name: "strike-negotiations", consistency: "strong" });
  return {
    async getJSON(key) {
      const value = await blobs.get(key, { type: "json" });
      return value ?? null;
    },
    async setJSON(key, value) {
      await blobs.setJSON(key, value);
    },
  };
}

export function memoryStore() {
  const map = new Map();
  return {
    async getJSON(key) {
      return map.has(key) ? structuredClone(map.get(key)) : null;
    },
    async setJSON(key, value) {
      map.set(key, structuredClone(value));
    },
  };
}

let injectedStore = null;
export function __setStoreForTests(store) {
  injectedStore = store;
}
export async function resolveStore() {
  return injectedStore ?? (await defaultStore());
}

// ---------------------------------------------------------------------------
// Hidden demands
// ---------------------------------------------------------------------------

function shuffledWeights() {
  const weights = [...WEIGHTS];
  for (let i = weights.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [weights[i], weights[j]] = [weights[j], weights[i]];
  }
  return weights;
}

// Builds the hidden demand set. `forced` lets tests pin an exact layout:
// { weights: {topicId: weight}, } (mins are derived from the weights).
export function generateDemands(forced = null) {
  let weights;
  if (forced?.weights) {
    weights = { ...forced.weights };
  } else {
    const shuffled = shuffledWeights();
    weights = {};
    TOPICS.forEach((topic, i) => {
      weights[topic.id] = shuffled[i];
    });
  }
  const mins = {};
  for (const topic of TOPICS) {
    mins[topic.id] = MIN_BY_WEIGHT.get(weights[topic.id]);
  }
  const priorityTopic = TOPICS.find((t) => weights[t.id] === 5).id;
  const decoyTopic = TOPICS.find((t) => weights[t.id] === 0.25).id;
  return { weights, mins, priorityTopic, decoyTopic };
}

// Hidden satisfaction, 0..1. Never serialised into a live response.
export function satisfactionOf(record) {
  let total = 0;
  for (const topic of TOPICS) {
    const w = record.hidden.weights[topic.id];
    const min = record.hidden.mins[topic.id];
    const offered = record.offered[topic.id] ?? 0;
    total += w * Math.min(offered / min, 1);
  }
  return total / TOTAL_WEIGHT;
}

// ---------------------------------------------------------------------------
// Core operations
// ---------------------------------------------------------------------------

const gameKey = (id) => `game:${id}`;

function newGameId() {
  return randomBytes(8).toString("base64url").replace(/[-_]/g, "").slice(0, 10).toLowerCase();
}

export async function startGame(store, opts = {}) {
  const hidden = generateDemands(opts.demands ?? null);
  const negotiatorName =
    String(opts.name ?? "").trim().slice(0, 40) || "Santa's Negotiator";
  const record = {
    id: newGameId(),
    createdAt: Date.now(),
    negotiatorName,
    status: "negotiating", // negotiating | deal | walkout | midnight
    round: 0, // offers made so far
    budgetLeft: START_BUDGET,
    mood: START_MOOD,
    offered: Object.fromEntries(TOPICS.map((t) => [t.id, 0])),
    history: [], // { topic, level, cost } per offer, in order
    // Server-side only. Never serialised into a response while negotiating.
    hidden,
    reaction: pickLine(REACTIONS.opening),
    score: null,
    title: null, // negotiator title, awarded when the game ends
  };
  await store.setJSON(gameKey(record.id), record);
  return record;
}

export async function loadGame(store, id) {
  if (!id || typeof id !== "string") return null;
  return store.getJSON(gameKey(id));
}

export function moodLabel(mood) {
  if (mood >= 76) return "Nearly humming carols";
  if (mood >= 51) return "Listening";
  if (mood >= 26) return "Grumbling";
  if (mood >= 1) return "Frosty";
  return "Gone";
}

function revealOf(record) {
  return TOPICS.map((topic) => {
    const weight = record.hidden.weights[topic.id];
    const min = record.hidden.mins[topic.id];
    const offered = record.offered[topic.id] ?? 0;
    return {
      id: topic.id,
      name: topic.name,
      importance: IMPORTANCE_BY_WEIGHT.get(weight),
      minPoints: min,
      offered,
      met: offered >= min,
    };
  }).sort((a, b) => b.minPoints - a.minPoints);
}

// Public state: everything a client may see. While the negotiation runs
// this contains NO weights, NO minimums and NO satisfaction figure. The
// hidden demands are attached only once the game is over.
export function publicState(record) {
  const state = {
    id: record.id,
    status: record.status,
    negotiatorName: record.negotiatorName,
    title: record.title,
    round: record.round,
    roundsLeft: TOTAL_ROUNDS - record.round,
    totalRounds: TOTAL_ROUNDS,
    budgetLeft: record.budgetLeft,
    budgetTotal: START_BUDGET,
    mood: record.mood,
    moodLabel: moodLabel(record.mood),
    offered: { ...record.offered },
    topics: TOPICS.map((t) => ({
      id: t.id,
      name: t.name,
      blurb: t.blurb,
      offered: record.offered[t.id] ?? 0,
    })),
    levels: Object.values(LEVELS).map((l) => ({ id: l.id, name: l.name, cost: l.cost, blurb: l.blurb })),
    reaction: record.reaction,
    score: record.score,
  };
  if (record.status !== "negotiating") {
    state.reveal = revealOf(record);
    state.gazettePath = `/api/gazette?id=${record.id}`;
  }
  if (record.status === "deal") {
    state.accordPath = `/api/accord?id=${record.id}`;
  }
  return state;
}

export async function makeOffer(store, id, topicId, levelId) {
  const record = await loadGame(store, id);
  if (!record) throw httpError(404, "This negotiation could not be found.");
  if (record.status !== "negotiating") {
    throw httpError(400, "This negotiation is already over.");
  }
  const topic = TOPICS.find((t) => t.id === topicId);
  if (!topic) throw httpError(400, "That is not a topic on the table.");
  const level = LEVELS[levelId];
  if (!level) throw httpError(400, "That is not an offer level.");
  if (level.cost > record.budgetLeft) {
    throw httpError(400, "Not enough Christmas Spirit left for that offer.");
  }

  // Apply the offer.
  record.offered[topic.id] += level.cost;
  record.budgetLeft -= level.cost;
  record.round += 1;
  record.history.push({ topic: topic.id, level: level.id, cost: level.cost });

  const weight = record.hidden.weights[topic.id];
  const satisfaction = satisfactionOf(record);

  // The deal check comes first: a deal on the table ends the game happily
  // even if the mood math below would have dipped.
  if (satisfaction >= DEAL_THRESHOLD) {
    record.status = "deal";
    record.score = record.budgetLeft + (TOTAL_ROUNDS - record.round) * ROUNDS_LEFT_BONUS;
    record.title = negotiatorTitle(record);
    record.reaction = pickLine(REACTIONS.deal);
    await store.setJSON(gameKey(record.id), record);
    return { ...publicState(record), outcome: "deal" };
  }

  // Mood: the offer itself moves it, then the end-of-round penalties bite.
  let delta = moodDeltaForOffer(weight, level.id);
  const priorityUntouched = record.offered[record.hidden.priorityTopic] === 0;
  if (priorityUntouched) {
    delta -= 15;
    if (record.round >= 3) delta -= 5; // late in the game, patience runs out
  }
  const totalOffered = Object.values(record.offered).reduce((a, b) => a + b, 0);
  if (totalOffered / record.round < 10) {
    delta -= 8; // insultingly low overall: a table full of tokens
  }
  record.mood = Math.max(0, Math.min(100, record.mood + delta));

  // Reaction text: the main line for this offer, plus a hint suffix.
  let reaction = pickLine(REACTIONS[reactionCategory(weight, level.id)]);
  if (priorityUntouched && record.mood > 0) {
    reaction +=
      " " +
      pickLine(record.round >= 3 ? REACTIONS.priorityUntouchedLate : REACTIONS.priorityUntouchedEarly);
  } else if (satisfaction >= 0.55) {
    reaction += " " + pickLine(REACTIONS.closeToDeal);
  }

  if (record.mood <= 0) {
    record.status = "walkout";
    record.title = negotiatorTitle(record);
    record.reaction = pickLine(REACTIONS.walkout);
  } else if (record.round >= TOTAL_ROUNDS) {
    record.status = "midnight";
    record.title = negotiatorTitle(record);
    record.reaction = pickLine(REACTIONS.midnight);
  } else {
    record.reaction = reaction;
  }

  await store.setJSON(gameKey(record.id), record);
  return { ...publicState(record), outcome: record.status === "negotiating" ? "continue" : record.status };
}

// ---------------------------------------------------------------------------
// The negotiator title, awarded at the end of the game from how the
// player actually played: speed, generosity, thrift, nerve.
// ---------------------------------------------------------------------------

export function negotiatorTitle(record) {
  if (record.status === "walkout" || record.status === "midnight") {
    return "The Grinch's Favorite";
  }
  const generousCount = (record.history ?? []).filter((h) => h.level === "generous").length;
  if (record.round <= 3 && generousCount >= 2) return "The Cookie Whisperer";
  if (record.budgetLeft >= 35) return "The Iron Candy Cane";
  if (record.round >= TOTAL_ROUNDS) return "The Last-Minute Miracle";
  return "The Silver Bell";
}

// ---------------------------------------------------------------------------
// The North Pole Labor Accord: the official contract document, generated
// on the server from the stored final game state when a deal is signed.
// Served by the accord function as a printable HTML page at a shareable
// URL. It records what was actually agreed (the public offer totals),
// never the union's hidden weights or minimums.
// ---------------------------------------------------------------------------

const ACCORD_CLAUSES = {
  cookies:
    "The Workshop shall keep the cookie jars of all shifts filled in accordance with the provision below, and no elf shall be expected to glue a rocking horse on an empty stomach.",
  cocoa:
    "Cocoa breaks shall be observed at the provision below, served warm, with marshmallows counted as a right and not a privilege.",
  heating:
    "The Workshop heating shall be maintained at the provision below, such that no elf need wear three pairs of mittens indoors.",
  quota:
    "The toy quota shall be capped in accordance with the provision below, and the cap shall not creep upward in the night like frost on a window.",
  dayoff:
    "Christmas Day, following the Great Delivery, shall be a day of rest at the provision below, for sleeping, and for nothing resembling a toy.",
};

function provisionLabel(points) {
  if (points >= 30) return "a Generous provision";
  if (points >= 15) return "a Fair provision";
  if (points >= 5) return "a Token provision";
  return "no provision (the union notes this with a long sigh)";
}

export function escapeHTML(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const ROMAN = ["I", "II", "III", "IV", "V"];

export function accordHTML(record) {
  if (record.status !== "deal") {
    throw httpError(400, "No accord was signed in this negotiation.");
  }
  const name = escapeHTML(record.negotiatorName || "Santa's Negotiator");
  const title = escapeHTML(record.title || negotiatorTitle(record));
  const articles = TOPICS.map((topic, i) => {
    const points = record.offered[topic.id] ?? 0;
    return `      <article>
        <h3>Article ${ROMAN[i]} — ${escapeHTML(topic.name)}</h3>
        <p>${escapeHTML(ACCORD_CLAUSES[topic.id])}</p>
        <p class="agreed">Agreed provision: <strong>${points} points of Christmas Spirit</strong> — ${provisionLabel(points)}.</p>
      </article>`;
  }).join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>The North Pole Labor Accord — ${name}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=Mountains+of+Christmas:wght@700&family=Playfair+Display:ital,wght@0,600;0,800;1,500&family=Nunito:wght@400;700&display=swap" rel="stylesheet" />
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #0d2b1d; font-family: Georgia, "Times New Roman", serif; color: #2b2118; }
  .sheet {
    position: relative; max-width: 780px; margin: 28px auto; background: #fff8ea;
    padding: 56px 54px 64px; border: 1px solid #d9c48f;
    outline: 4px double #b98a1d; outline-offset: -14px;
    box-shadow: 0 24px 60px rgba(0,0,0,.45);
  }
  .orn { text-align: center; color: #b98a1d; letter-spacing: .5em; }
  h1 { font-family: "Playfair Display", Georgia, serif; font-weight: 800; text-align: center;
       font-size: clamp(1.7rem, 5vw, 2.5rem); margin: 10px 0 2px; color: #14532d; }
  .sub { text-align: center; font-style: italic; color: #7a6a58; margin: 0 0 4px; }
  .meta { text-align: center; font-family: Nunito, sans-serif; font-size: .85rem; letter-spacing: .12em;
          text-transform: uppercase; color: #8f1d24; font-weight: 700; margin-bottom: 22px; }
  .rule { border: none; border-top: 2px solid #b98a1d; margin: 18px 0; }
  p { line-height: 1.65; }
  article { margin: 20px 0; }
  article h3 { font-family: "Playfair Display", Georgia, serif; color: #8f1d24; margin: 0 0 4px; font-size: 1.12rem; }
  article p { margin: 4px 0; }
  .agreed { font-family: Nunito, sans-serif; font-size: .95rem; }
  .stamp {
    position: absolute; top: 92px; right: 34px; transform: rotate(11deg);
    border: 3.5px solid #c22730; color: #c22730; border-radius: 8px;
    padding: 8px 14px; font-family: Nunito, sans-serif; font-weight: 800;
    letter-spacing: .14em; text-transform: uppercase; text-align: center;
    opacity: .85; background: rgba(255,248,234,.55);
  }
  .stamp small { display: block; font-size: .68rem; letter-spacing: .2em; }
  .signatures { display: flex; gap: 24px; flex-wrap: wrap; margin-top: 38px; align-items: flex-end; }
  .sig-block { flex: 1 1 220px; }
  .sig-name { font-family: "Mountains of Christmas", cursive; font-size: 1.9rem; color: #14532d; border-bottom: 1.5px solid #2b2118; padding-bottom: 2px; }
  .sig-role { font-family: Nunito, sans-serif; font-size: .82rem; color: #7a6a58; margin-top: 5px; }
  .seal {
    width: 118px; height: 118px; border-radius: 50%; flex: 0 0 auto; margin: 0 auto;
    background: radial-gradient(circle at 35% 32%, #e2544e, #a11f27 55%, #7c141c);
    box-shadow: inset 0 3px 8px rgba(255,255,255,.45), inset 0 -6px 12px rgba(0,0,0,.35), 0 6px 14px rgba(0,0,0,.3);
    display: flex; align-items: center; justify-content: center; transform: rotate(-8deg);
  }
  .seal-inner {
    width: 88px; height: 88px; border-radius: 50%; border: 2px solid rgba(255,220,190,.75);
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    color: #ffe9d2; font-family: "Playfair Display", serif; text-align: center; line-height: 1.1;
  }
  .seal-inner .star { font-size: 1.35rem; }
  .seal-inner .np { font-weight: 800; letter-spacing: .18em; font-size: .8rem; }
  .seal-inner .yr { font-size: .62rem; letter-spacing: .24em; }
  .fineprint { font-family: Nunito, sans-serif; font-size: .78rem; color: #7a6a58; text-align: center; margin-top: 34px; }
  .toolbar { max-width: 780px; margin: 18px auto 0; text-align: center; }
  .toolbar button {
    font-family: Nunito, sans-serif; font-weight: 800; font-size: 1rem; cursor: pointer;
    background: #e3a008; color: #3a2703; border: none; border-radius: 10px; padding: 12px 22px;
  }
  @media (max-width: 600px) {
    .sheet { padding: 40px 22px 48px; margin: 12px; }
    .stamp { position: static; transform: rotate(-3deg); display: inline-block; margin: 8px auto; }
    .stamp-wrap { text-align: center; }
  }
  @media print {
    body { background: #fff; }
    .sheet { box-shadow: none; margin: 0 auto; }
    .toolbar { display: none; }
    @page { margin: 14mm; }
  }
</style>
</head>
<body>
  <div class="toolbar"><button onclick="window.print()">🖨️ Print or save the Accord as PDF</button></div>
  <main class="sheet">
    <div class="orn">❄ ❄ ❄</div>
    <h1>The North Pole Labor Accord</h1>
    <p class="sub">Concluded between Elf Local 1225 and the Office of Santa Claus</p>
    <p class="meta">December 23, 2026 · The Bargaining Table, Santa's Workshop · Accord No. ${escapeHTML(record.id)}</p>
    <div class="stamp-wrap"><div class="stamp"><small>Ratified</small>Score ${record.score}</div></div>
    <hr class="rule" />
    <p>WHEREAS on the twenty-third day of December the elves of the Workshop did lay down their tools and walk out, and the sleigh stood parked and the bells were silent; and WHEREAS the parties, desiring that Christmas be saved and that no elf be taken for granted ever again, did meet across the bargaining table and negotiate in good faith; NOW THEREFORE the parties agree as follows.</p>
    <p>This Accord was negotiated on behalf of Santa Claus by <strong>${name}</strong>, hereafter styled <strong>${title}</strong>, across ${record.round} round${record.round === 1 ? "" : "s"} of bargaining, and concluded with the union in a mood recorded as <strong>${escapeHTML(moodLabel(record.mood))}</strong>.</p>
${articles}
    <hr class="rule" />
    <p>In witness whereof, the parties have set their hands and the Great Seal of the North Pole to this Accord, on the twenty-third day of December, in the year of the Great Walkout.</p>
    <div class="signatures">
      <div class="sig-block">
        <div class="sig-name">Jingle</div>
        <div class="sig-role">Jingle, Union Representative, Elf Local 1225</div>
      </div>
      <div class="seal" aria-hidden="true"><div class="seal-inner"><span class="star">★</span><span class="np">N·P</span><span class="yr">EST. 1225</span></div></div>
      <div class="sig-block">
        <div class="sig-name">${name}</div>
        <div class="sig-role">Santa's Negotiator, styled ${title}</div>
      </div>
    </div>
    <p class="fineprint">Filed with the North Pole Registry of Agreements · Accord No. ${escapeHTML(record.id)} · Generated by the Office of the Bargaining Table from the official record of the negotiation · The sleigh flies on schedule.</p>
  </main>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// The North Pole Gazette: the morning-after newspaper front page for a
// finished negotiation, generated on the server from the stored final
// state and served by the gazette function at /api/gazette?id=<id>.
// Unlike the Accord it exists for EVERY ending, deal, walkout and
// midnight alike, because the Gazette reports the news, good or bad.
// It can only be generated once the game is over: while the bargaining
// runs, the Gazette has nothing to print and refuses, so the union's
// hidden priorities stay hidden until the reveal, exactly as in play.
// ---------------------------------------------------------------------------

const GAZETTE_HEADLINES = {
  deal: {
    kicker: "Extra! Extra! · The Night Edition",
    headline: "CHRISTMAS SAVED: ELVES BACK AT THE BENCHES",
    deck: "Deal struck at the bargaining table — the sleigh flies on schedule",
  },
  walkout: {
    kicker: "Talks Break Down at the Workshop",
    headline: "TALKS COLLAPSE: SLEIGH GROUNDED",
    deck: "Union mood hits zero — four hundred elves march out into the snow",
  },
  midnight: {
    kicker: "The Clock Decides",
    headline: "MIDNIGHT STRIKES, NO DEAL",
    deck: "Five rounds, no signature — the strike holds and the workshop stays dark",
  },
};

function gazetteArticle(record) {
  const name = escapeHTML(record.negotiatorName || "Santa's Negotiator");
  const title = escapeHTML(record.title || negotiatorTitle(record));
  const spent = START_BUDGET - record.budgetLeft;
  const priority = TOPICS.find((t) => t.id === record.hidden.priorityTopic);
  const decoy = TOPICS.find((t) => t.id === record.hidden.decoyTopic);
  const pName = escapeHTML(priority.name);
  const dName = escapeHTML(decoy.name);
  const pMin = record.hidden.mins[priority.id];
  const pOffered = record.offered[priority.id] ?? 0;
  const pMet = pOffered >= pMin;
  const dOffered = record.offered[decoy.id] ?? 0;
  const rounds = `${record.round} round${record.round === 1 ? "" : "s"}`;
  const moodBit = `The union's mood at the end stood at ${record.mood} of 100, officially recorded as “${escapeHTML(moodLabel(record.mood))}”.`;

  const priorityPara = pMet
    ? `The folder is open now, and the Gazette can report what the union wanted all along. Their whole heart was <strong>${pName}</strong>: the elves needed ${pMin} points of Christmas Spirit on it, and the table gave them ${pOffered}. The demand was met in full, and the workshop noticed.`
    : `The folder is open now, and the Gazette can report what the union wanted all along. Their whole heart was <strong>${pName}</strong>: the elves needed ${pMin} points of Christmas Spirit on it, and the table gave them ${pOffered}. It was never met in full${record.status === "deal" ? ", though the rest of the package carried the day" : ""}.`;

  const decoyPara =
    dOffered === 0
      ? `And the famous decoy? <strong>${dName}</strong>, the demand the union barely cared about, drew not a single point of Spirit. The negotiator never took the bait, and Jingle, to his credit, never let on.`
      : dOffered >= 30
        ? `And the famous decoy? <strong>${dName}</strong>, the demand the union barely cared about, drew ${dOffered} points of Spirit. The Gazette declines to comment further. The elves have framed the offer in the break room.`
        : `And the famous decoy? <strong>${dName}</strong>, the demand the union barely cared about, drew ${dOffered} points of Spirit. A small price for a red herring, as these things go.`;

  if (record.status === "deal") {
    return [
      `<strong>SANTA'S WORKSHOP, Dec. 24 —</strong> Christmas is saved. After ${rounds} of hard bargaining across the workshop table, <strong>${name}</strong>, Santa's negotiator, styled <strong>${title}</strong>, reached a deal with Jingle, Union Representative of Elf Local 1225, and four hundred elves returned to their benches in time for the Great Delivery.`,
      priorityPara,
      decoyPara,
      `The deal cost ${spent} points of Christmas Spirit and closed with ${record.budgetLeft} points unspent, for an official score of <strong>${record.score}</strong>. ${moodBit} The Accord has been signed, sealed and filed with the North Pole Registry of Agreements, and the sleigh, this newspaper is pleased to confirm, flies on schedule.`,
    ];
  }
  if (record.status === "walkout") {
    return [
      `<strong>SANTA'S WORKSHOP, Dec. 24 —</strong> The talks are over, and not in the way anyone wanted. After ${rounds} at the workshop table, the union's mood hit zero, Jingle closed his folder with terrible calm, and four hundred elves marched out into the snow in perfect, furious silence.`,
      priorityPara,
      decoyPara,
      `${name}, Santa's negotiator, leaves the table styled <strong>${title}</strong>. ${moodBit} The sleigh remains parked, the bells are silent, and the reindeer, reached for comment at the stables, said nothing at all.`,
    ];
  }
  return [
    `<strong>SANTA'S WORKSHOP, Dec. 24 —</strong> The clock above the workshop struck twelve last night with no deal on the table. ${rounds} of bargaining ended as they began: in silence, with the folder closed and the sleigh still parked.`,
    priorityPara,
    decoyPara,
    `${name}, Santa's negotiator, leaves the table styled <strong>${title}</strong>. ${moodBit} The strike holds. The Gazette's advice to children everywhere: lower your expectations gently, and leave out a cookie anyway. You never know.`,
  ];
}

export function gazetteHTML(record) {
  if (record.status !== "deal" && record.status !== "walkout" && record.status !== "midnight") {
    throw httpError(400, "This negotiation is not over yet. The Gazette has nothing to print.");
  }
  const { kicker, headline, deck } = GAZETTE_HEADLINES[record.status];
  const name = escapeHTML(record.negotiatorName || "Santa's Negotiator");
  const paragraphs = gazetteArticle(record)
    .map((p) => `      <p>${p}</p>`)
    .join("\n");
  const folderRows = revealOf(record)
    .map(
      (row) =>
        `        <li><span class="f-name">${escapeHTML(row.name)}</span><span class="f-imp">${escapeHTML(row.importance)}</span><span class="f-nums">wanted ${row.minPoints} · offered ${row.offered} · <strong class="${row.met ? "f-met" : "f-missed"}">${row.met ? "met" : "missed"}</strong></span></li>`
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>The North Pole Gazette — ${escapeHTML(headline)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=UnifrakturMaguntia&family=Playfair+Display:ital,wght@0,700;0,900;1,600&family=Nunito:wght@400;700;800&display=swap" rel="stylesheet" />
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #0d2b1d; font-family: Georgia, "Times New Roman", serif; color: #1d1a16; }
  .paper {
    max-width: 820px; margin: 28px auto; background: #f8f3e1;
    padding: 34px 44px 44px; border: 2px solid #1d1a16;
    box-shadow: 0 24px 60px rgba(0,0,0,.45);
  }
  .topline {
    display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap;
    font-family: Nunito, sans-serif; font-size: .76rem; font-weight: 700;
    letter-spacing: .08em; text-transform: uppercase;
    border-top: 3px solid #1d1a16; border-bottom: 1px solid #1d1a16; padding: 6px 0;
  }
  .masthead {
    font-family: "UnifrakturMaguntia", "Playfair Display", Georgia, serif;
    font-weight: 400; text-align: center; font-size: clamp(2.4rem, 8vw, 4.2rem);
    margin: 14px 0 0; line-height: 1;
  }
  .motto { text-align: center; font-style: italic; color: #5a5344; margin: 6px 0 0; font-size: .95rem; }
  .rule-heavy { border: none; border-top: 6px double #1d1a16; margin: 16px 0 0; }
  .kicker {
    text-align: center; font-family: Nunito, sans-serif; font-weight: 800;
    letter-spacing: .22em; text-transform: uppercase; font-size: .8rem; color: #8f1d24; margin: 18px 0 0;
  }
  .headline {
    font-family: "Playfair Display", Georgia, serif; font-weight: 900; text-align: center;
    text-transform: uppercase; line-height: 1.08; margin: 8px 0 0;
    font-size: clamp(1.8rem, 6vw, 3rem);
  }
  .deck { text-align: center; font-style: italic; font-size: 1.12rem; color: #3d382e; margin: 10px 0 0; }
  .byline {
    text-align: center; font-family: Nunito, sans-serif; font-size: .8rem; font-weight: 700;
    letter-spacing: .1em; text-transform: uppercase; color: #5a5344;
    border-top: 1px solid #1d1a16; border-bottom: 1px solid #1d1a16; padding: 7px 0; margin: 18px 0;
  }
  .article { columns: 2; column-gap: 30px; column-rule: 1px solid #cfc39f; }
  .article p { line-height: 1.62; margin: 0 0 12px; text-align: justify; hyphens: auto; }
  .article p:first-of-type::first-letter {
    font-family: "Playfair Display", Georgia, serif; font-weight: 900;
    font-size: 3.1em; float: left; line-height: .82; padding: 4px 8px 0 0;
  }
  .folder-box { border: 2px solid #1d1a16; padding: 16px 18px; margin-top: 20px; background: #fdfaf0; }
  .folder-box h3 {
    font-family: "Playfair Display", Georgia, serif; margin: 0 0 4px; font-size: 1.05rem;
    text-transform: uppercase; letter-spacing: .04em; text-align: center;
  }
  .folder-box .sub { text-align: center; font-style: italic; color: #5a5344; margin: 0 0 10px; font-size: .9rem; }
  .folder-box ul { list-style: none; margin: 0; padding: 0; }
  .folder-box li {
    display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap;
    padding: 7px 0; border-top: 1px dotted #8a8069; font-family: Nunito, sans-serif; font-size: .92rem;
  }
  .folder-box li:first-child { border-top: none; }
  .f-name { font-weight: 800; }
  .f-imp { color: #5a5344; flex: 1; }
  .f-nums { font-weight: 700; white-space: nowrap; }
  .f-met { color: #1d7a44; }
  .f-missed { color: #c22730; }
  .extras { display: flex; gap: 16px; flex-wrap: wrap; margin-top: 20px; }
  .extra {
    flex: 1 1 220px; border: 1px solid #1d1a16; padding: 12px 14px;
    font-size: .92rem; line-height: 1.5; background: #fdfaf0;
  }
  .extra h4 {
    font-family: Nunito, sans-serif; margin: 0 0 6px; font-size: .78rem;
    letter-spacing: .14em; text-transform: uppercase;
  }
  .extra p { margin: 0; }
  .fineprint { font-family: Nunito, sans-serif; font-size: .78rem; color: #5a5344; text-align: center; margin-top: 26px; }
  .toolbar { max-width: 820px; margin: 18px auto 0; text-align: center; }
  .toolbar button {
    font-family: Nunito, sans-serif; font-weight: 800; font-size: 1rem; cursor: pointer;
    background: #e3a008; color: #3a2703; border: none; border-radius: 10px; padding: 12px 22px;
  }
  @media (max-width: 640px) {
    .paper { padding: 24px 18px 32px; margin: 12px; }
    .article { columns: 1; }
    .f-nums { white-space: normal; }
  }
  @media print {
    body { background: #fff; }
    .paper { box-shadow: none; margin: 0 auto; }
    .toolbar { display: none; }
    @page { margin: 14mm; }
  }
</style>
</head>
<body>
  <div class="toolbar"><button onclick="window.print()">🖨️ Print or save the Gazette as PDF</button></div>
  <main class="paper">
    <div class="topline"><span>Vol. CXXV · No. 358</span><span>Thursday, December 24, 2026</span><span>Price: one candy cane</span></div>
    <h1 class="masthead">The North Pole Gazette</h1>
    <p class="motto">“All the news that's fit to wrap” · Santa's Workshop · Printed nightly since 1823</p>
    <hr class="rule-heavy" />
    <p class="kicker">${escapeHTML(kicker)}</p>
    <h2 class="headline">${escapeHTML(headline)}</h2>
    <p class="deck">${escapeHTML(deck)}</p>
    <p class="byline">By Holly Berry, Chief Negotiation Correspondent · Negotiator of record: ${name}</p>
    <div class="article">
${paragraphs}
    </div>
    <aside class="folder-box">
      <h3>Inside the Folder</h3>
      <p class="sub">The union's five demands, as they truly ranked — published now that the bargaining is done.</p>
      <ul>
${folderRows}
      </ul>
    </aside>
    <div class="extras">
      <div class="extra">
        <h4>Workshop Weather</h4>
        <p>Snow, continuing through Christmas, with gusts of tinsel after midnight. Visibility at the sleigh port: perfect. It is always perfect. Nobody knows why.</p>
      </div>
      <div class="extra">
        <h4>A Word from the Cocoa Board</h4>
        <p>Cocoa: it is a right, not a privilege. Marshmallows are a right too, and always were. This message was approved by four hundred elves.</p>
      </div>
    </div>
    <p class="fineprint">The North Pole Gazette · Edition No. ${escapeHTML(record.id)} · Generated by the Office of the Bargaining Table from the official record of the negotiation · Errors and omissions excepted; the Gazette regrets nothing.</p>
  </main>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// HTTP helpers for the function handlers (same style as the sibling app)
// ---------------------------------------------------------------------------

export function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export function errorResponse(err) {
  const status = err.status ?? 500;
  const body = { error: err.message ?? "Something went wrong." };
  if (status >= 500) console.error(err);
  return jsonResponse(body, status);
}
