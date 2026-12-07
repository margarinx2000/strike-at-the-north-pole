// Local logic test for "Strike at the North Pole" — exercises the exact
// core functions the Netlify Functions call, against an in-memory stand-in
// for Netlify Blobs. Run: node test/logic.test.mjs

import assert from "node:assert/strict";
import {
  memoryStore,
  generateDemands,
  startGame,
  loadGame,
  publicState,
  makeOffer,
  satisfactionOf,
  accordHTML,
  gazetteHTML,
  negotiatorTitle,
  REACTIONS,
  TOPICS,
  TOTAL_ROUNDS,
  START_BUDGET,
  START_MOOD,
} from "../netlify/functions/_lib.mjs";

let passed = 0;
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed += 1;
      console.log(`  ok - ${name}`);
    });
}

// A pinned demand layout used by most tests:
// cookies = #1 priority (min 30), cocoa = cared a lot (min 20),
// heating = real concern (min 15), quota = minor (min 10),
// dayoff = the decoy (min 5).
const FORCED = {
  weights: { cookies: 5, cocoa: 3, heating: 2, quota: 1, dayoff: 0.25 },
};

console.log("Strike at the North Pole logic tests");

await check("hidden demands: exactly one #1 priority and one decoy, mins derived from weights", async () => {
  for (let i = 0; i < 25; i++) {
    const d = generateDemands();
    const weights = Object.values(d.weights);
    assert.equal(weights.filter((w) => w === 5).length, 1, "one top priority");
    assert.equal(weights.filter((w) => w === 0.25).length, 1, "one decoy");
    assert.deepEqual([...weights].sort((a, b) => a - b), [0.25, 1, 2, 3, 5]);
    assert.equal(d.mins[d.priorityTopic], 30);
    assert.equal(d.mins[d.decoyTopic], 5);
    assert.equal(Object.keys(d.weights).length, TOPICS.length);
  }
  const pinned = generateDemands(FORCED);
  assert.equal(pinned.priorityTopic, "cookies");
  assert.equal(pinned.decoyTopic, "dayoff");
  assert.deepEqual(pinned.mins, { cookies: 30, cocoa: 20, heating: 15, quota: 10, dayoff: 5 });
});

await check("no API response leaks hidden weights, minimums or satisfaction while negotiating", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED });
  const responses = [publicState(record)];
  responses.push(await makeOffer(store, record.id, "cocoa", "fair"));
  responses.push(publicState(await loadGame(store, record.id)));
  for (const res of responses) {
    const serialised = JSON.stringify(res);
    for (const forbidden of ["weights", "minPoints", "satisfaction", "priorityTopic", "decoyTopic", "hidden", "11.25"]) {
      assert.ok(!serialised.includes(`"${forbidden}"`) && !serialised.includes(forbidden), `response must not contain ${forbidden}`);
    }
    assert.equal(res.reveal, undefined, "no reveal while negotiating");
    assert.equal(res.status, "negotiating");
  }
});

await check("reactions hint: a generous offer on the #1 priority gets a big reaction", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED });
  const after = await makeOffer(store, record.id, "cookies", "generous");
  assert.ok(
    REACTIONS.priorityGenerous.includes(after.reaction),
    `reaction should be a priority-generous line, got: ${after.reaction}`
  );
});

await check("reactions hint: an offer on the decoy gets a shrug, plus an early warning about the untouched priority", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED });
  const after = await makeOffer(store, record.id, "dayoff", "token");
  assert.ok(
    REACTIONS.decoy.some((line) => after.reaction.includes(line)),
    `reaction should include a decoy shrug, got: ${after.reaction}`
  );
  assert.ok(
    REACTIONS.priorityUntouchedEarly.some((line) => after.reaction.includes(line)),
    "reaction should warn that the priority is untouched"
  );
});

await check("mood drops when the priority is ignored and the table is full of tokens", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED });
  assert.equal(record.mood, START_MOOD);
  const after = await makeOffer(store, record.id, "dayoff", "token");
  // 60 + 0 (decoy token) - 15 (priority untouched) - 8 (insultingly low total) = 37
  assert.equal(after.mood, 37);
});

await check("mood rises on a generous offer to the #1 priority", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED });
  const after = await makeOffer(store, record.id, "cookies", "generous");
  // 60 + 14 = 74, no penalties: priority touched, average is generous
  assert.equal(after.mood, 74);
});

await check("correct play reaches a deal, with score = budget left + rounds-left bonus", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED });
  let state = await makeOffer(store, record.id, "cookies", "generous"); // sat 5/11.25
  assert.equal(state.status, "negotiating");
  state = await makeOffer(store, record.id, "cocoa", "generous"); // sat 8/11.25 = 0.711
  assert.equal(state.status, "negotiating");
  state = await makeOffer(store, record.id, "heating", "fair"); // sat 10/11.25 = 0.889 -> deal
  assert.equal(state.status, "deal");
  assert.equal(state.outcome, "deal");
  // Spent 30 + 30 + 15 = 75, budget left 25, rounds left 2 -> 25 + 2*10 = 45
  assert.equal(state.budgetLeft, 25);
  assert.equal(state.score, 45);
  // Closed in 3 rounds with two Generous offers: a fast, generous closer.
  assert.equal(state.title, "The Cookie Whisperer");
  assert.equal(state.accordPath, `/api/accord?id=${record.id}`);
  // The ending reveals what the union actually wanted.
  assert.equal(state.reveal.length, 5);
  const cookies = state.reveal.find((r) => r.id === "cookies");
  assert.equal(cookies.importance, "Their #1 priority");
  assert.equal(cookies.minPoints, 30);
  assert.equal(cookies.offered, 30);
  assert.equal(cookies.met, true);
  const dayoff = state.reveal.find((r) => r.id === "dayoff");
  assert.ok(dayoff.importance.startsWith("The decoy"));
  assert.equal(dayoff.met, false);
});

await check("flooding one topic alone cannot force a deal", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED });
  let state = await makeOffer(store, record.id, "cookies", "generous");
  state = await makeOffer(store, record.id, "cookies", "generous"); // offered 60, still capped at min 30
  assert.equal(state.status, "negotiating");
  const loaded = await loadGame(store, record.id);
  assert.ok(satisfactionOf(loaded) < 0.75, "satisfaction stays below the deal threshold");
});

await check("ignoring the union entirely walks them out before round 5", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED });
  let state = await makeOffer(store, record.id, "dayoff", "token"); // mood 37
  state = await makeOffer(store, record.id, "dayoff", "token"); // mood 14
  assert.equal(state.status, "negotiating");
  state = await makeOffer(store, record.id, "dayoff", "token"); // mood 0 -> walkout
  assert.equal(state.status, "walkout");
  assert.equal(state.mood, 0);
  assert.equal(state.round, 3);
  assert.equal(state.reveal.length, 5, "the walkout ending also reveals the demands");
  assert.equal(state.score, null);
  assert.equal(state.title, "The Grinch's Favorite");
  assert.equal(state.accordPath, undefined, "no accord when the union walks out");
});

await check("five rounds without a deal end at midnight, and the table then closes", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED });
  let state;
  for (const topic of ["cookies", "cocoa", "heating", "quota", "dayoff"]) {
    state = await makeOffer(store, record.id, topic, "fair"); // fair everywhere: sat 8/11.25 = 0.711
  }
  assert.equal(state.round, TOTAL_ROUNDS);
  assert.equal(state.status, "midnight");
  assert.equal(state.budgetLeft, START_BUDGET - 75);
  assert.equal(state.reveal.length, 5, "the midnight ending reveals the demands");
  await assert.rejects(
    () => makeOffer(store, record.id, "cookies", "token"),
    (err) => err.status === 400
  );
});

await check("an offer that costs more than the remaining budget is refused", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED });
  await makeOffer(store, record.id, "quota", "generous");
  await makeOffer(store, record.id, "dayoff", "generous");
  const state = await makeOffer(store, record.id, "heating", "generous");
  assert.equal(state.budgetLeft, 10);
  assert.equal(state.status, "negotiating");
  await assert.rejects(
    () => makeOffer(store, record.id, "cookies", "generous"),
    (err) => err.status === 400 && /Christmas Spirit/.test(err.message)
  );
  const after = await makeOffer(store, record.id, "cookies", "token"); // 5 <= 10, allowed
  assert.equal(after.budgetLeft, 5);
});

await check("bad input is rejected: unknown game, topic and level", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED });
  await assert.rejects(() => makeOffer(store, "nope", "cookies", "fair"), (err) => err.status === 404);
  await assert.rejects(() => makeOffer(store, record.id, "reindeer", "fair"), (err) => err.status === 400);
  await assert.rejects(() => makeOffer(store, record.id, "cookies", "lavish"), (err) => err.status === 400);
});

await check("negotiator nickname is stored, with a sensible default", async () => {
  const store = memoryStore();
  const named = await startGame(store, { demands: FORCED, name: "  Margarin  " });
  assert.equal(named.negotiatorName, "Margarin");
  assert.equal(publicState(named).negotiatorName, "Margarin");
  const anon = await startGame(store, { demands: FORCED });
  assert.equal(anon.negotiatorName, "Santa's Negotiator");
});

await check("a thrifty deal earns The Iron Candy Cane", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED });
  await makeOffer(store, record.id, "cookies", "generous"); // 30, sat 5/11.25
  await makeOffer(store, record.id, "cocoa", "fair"); // 15, sat 7.25/11.25
  const state = await makeOffer(store, record.id, "heating", "fair"); // 15, sat 9.25/11.25 -> deal
  assert.equal(state.status, "deal");
  assert.equal(state.budgetLeft, 40, "kept 40 Spirit unspent");
  assert.equal(state.title, "The Iron Candy Cane");
});

await check("an ordinary deal earns The Silver Bell, a fifth-round deal The Last-Minute Miracle", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED });
  await makeOffer(store, record.id, "cookies", "fair");
  await makeOffer(store, record.id, "cocoa", "generous");
  await makeOffer(store, record.id, "heating", "fair");
  const state = await makeOffer(store, record.id, "quota", "generous"); // deal in round 4, only 10 left
  assert.equal(state.status, "deal");
  assert.equal(state.title, "The Silver Bell");

  const store2 = memoryStore();
  const record2 = await startGame(store2, { demands: FORCED });
  await makeOffer(store2, record2.id, "cookies", "fair");
  await makeOffer(store2, record2.id, "cocoa", "fair");
  await makeOffer(store2, record2.id, "heating", "fair");
  await makeOffer(store2, record2.id, "quota", "fair");
  const state2 = await makeOffer(store2, record2.id, "cookies", "fair"); // tops cookies to its min in round 5
  assert.equal(state2.status, "deal");
  assert.equal(state2.round, 5);
  assert.equal(state2.title, "The Last-Minute Miracle");
  assert.equal(negotiatorTitle(await loadGame(store2, record2.id)), "The Last-Minute Miracle");
});

await check("the Accord is generated from the actual negotiated terms", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED, name: "Margarin" });
  await makeOffer(store, record.id, "cookies", "generous");
  await makeOffer(store, record.id, "cocoa", "generous");
  const state = await makeOffer(store, record.id, "heating", "fair");
  assert.equal(state.status, "deal");
  const html = accordHTML(await loadGame(store, record.id));
  assert.ok(html.includes("The North Pole Labor Accord"));
  assert.ok(html.includes("December 23, 2026"), "dated December 23");
  assert.ok(html.includes("Margarin"), "signed by the negotiator");
  assert.ok(html.includes("The Cookie Whisperer"), "carries the negotiator title");
  assert.ok(html.includes("Score 45"), "the final score is stamped on it");
  for (const topic of TOPICS) {
    assert.ok(html.includes(topic.name), `accord covers ${topic.name}`);
  }
  assert.ok(html.includes("30 points of Christmas Spirit"), "records the generous cookies provision");
  assert.ok(html.includes("0 points of Christmas Spirit"), "records the topics that got nothing");
  assert.ok(!html.includes('"weights"') && !html.includes("satisfaction"), "no hidden machinery in the document");
});

await check("no Accord exists before a deal, and nicknames are escaped in it", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED, name: "<script>alert(1)</script>" });
  assert.throws(() => accordHTML(record), (err) => err.status === 400);
  await makeOffer(store, record.id, "cookies", "generous");
  await makeOffer(store, record.id, "cocoa", "generous");
  await makeOffer(store, record.id, "heating", "fair");
  const html = accordHTML(await loadGame(store, record.id));
  assert.ok(!html.includes("<script>alert(1)</script>"), "nickname cannot inject markup");
  assert.ok(html.includes("&lt;script&gt;"), "nickname is escaped");
});

await check("the Gazette reports a deal: headline, negotiator, title and the real story", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED, name: "Margarin" });
  await makeOffer(store, record.id, "cookies", "generous");
  await makeOffer(store, record.id, "cocoa", "generous");
  const state = await makeOffer(store, record.id, "heating", "fair");
  assert.equal(state.status, "deal");
  assert.equal(state.gazettePath, `/api/gazette?id=${record.id}`, "finished games link their Gazette");
  const html = gazetteHTML(await loadGame(store, record.id));
  assert.ok(html.includes("The North Pole Gazette"), "the masthead");
  assert.ok(html.includes("CHRISTMAS SAVED: ELVES BACK AT THE BENCHES"), "the deal headline");
  assert.ok(html.includes("December 24, 2026"), "dated the morning after");
  assert.ok(html.includes("Margarin"), "names the negotiator");
  assert.ok(html.includes("The Cookie Whisperer"), "carries the negotiator title");
  assert.ok(html.includes("Cookie Rations"), "names the union's real #1 priority");
  assert.ok(html.includes("Christmas Day Off"), "names the decoy");
  assert.ok(html.includes("met in full"), "reports that the priority was met");
  assert.ok(html.includes("official score of <strong>45</strong>"), "prints the final score");
  assert.ok(!html.includes('"weights"') && !html.includes("satisfaction"), "no hidden machinery in the paper");
});

await check("the Gazette reports a walkout with its own headline and the real priority", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED, name: "Margarin" });
  await makeOffer(store, record.id, "dayoff", "token");
  await makeOffer(store, record.id, "dayoff", "token");
  const state = await makeOffer(store, record.id, "dayoff", "token");
  assert.equal(state.status, "walkout");
  const html = gazetteHTML(await loadGame(store, record.id));
  assert.ok(html.includes("TALKS COLLAPSE: SLEIGH GROUNDED"), "the walkout headline");
  assert.ok(html.includes("Margarin"), "names the negotiator");
  assert.ok(html.includes("Cookie Rations"), "names the union's real #1 priority");
  assert.ok(html.includes("never met in full"), "reports that the priority was missed");
  assert.ok(html.includes("The Grinch&#39;s Favorite"), "carries the walkout title (apostrophe escaped)");
});

await check("the Gazette reports a midnight ending with its own headline and the real priority", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED, name: "Margarin" });
  let state;
  for (const topic of ["cookies", "cocoa", "heating", "quota", "dayoff"]) {
    state = await makeOffer(store, record.id, topic, "fair");
  }
  assert.equal(state.status, "midnight");
  const html = gazetteHTML(await loadGame(store, record.id));
  assert.ok(html.includes("MIDNIGHT STRIKES, NO DEAL"), "the midnight headline");
  assert.ok(html.includes("Margarin"), "names the negotiator");
  assert.ok(html.includes("Cookie Rations"), "names the union's real #1 priority");
});

await check("no Gazette exists while the negotiation is still running", async () => {
  const store = memoryStore();
  const record = await startGame(store, { demands: FORCED });
  assert.equal(publicState(record).gazettePath, undefined, "no Gazette link while negotiating");
  assert.throws(() => gazetteHTML(record), (err) => err.status === 400);
  await makeOffer(store, record.id, "cookies", "fair");
  const mid = await loadGame(store, record.id);
  assert.equal(mid.status, "negotiating");
  assert.throws(() => gazetteHTML(mid), (err) => err.status === 400, "still refused mid-game");
});

console.log(`\nAll ${passed} checks passed.`);
