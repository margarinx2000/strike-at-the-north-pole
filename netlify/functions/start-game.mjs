// POST /api/start-game
// Body: { name? } — the player's negotiator nickname, printed later on
// the North Pole Labor Accord if a deal is signed.
// Generates the union's hidden demands server-side and returns public
// state only. The weights and minimums stay in Netlify Blobs.

import { startGame, publicState, resolveStore, jsonResponse, errorResponse } from "./_lib.mjs";

export default async (req) => {
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const store = await resolveStore();
    const record = await startGame(store, { name: body?.name });
    return jsonResponse(publicState(record), 201);
  } catch (err) {
    return errorResponse(err);
  }
};
