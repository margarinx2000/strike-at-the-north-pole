// POST /api/offer
// Body: { id, topic, level }
// Applies one offer server-side, recomputes the hidden satisfaction and
// mood, and returns public state plus Jingle's reaction. The hidden
// weights and minimums are never part of the response while negotiating.

import { makeOffer, resolveStore, jsonResponse, errorResponse } from "./_lib.mjs";

export default async (req) => {
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);
  try {
    const body = await req.json();
    const store = await resolveStore();
    const result = await makeOffer(store, body?.id, body?.topic, body?.level);
    return jsonResponse(result);
  } catch (err) {
    return errorResponse(err);
  }
};
