// GET /api/get-state?id=<id>
// Returns public state only: round, budget, offers so far, mood and
// Jingle's last reaction. Hidden demands appear only once the game ends.

import { loadGame, publicState, resolveStore, jsonResponse, errorResponse, httpError } from "./_lib.mjs";

export default async (req) => {
  try {
    const url = new URL(req.url);
    const store = await resolveStore();
    const record = await loadGame(store, url.searchParams.get("id"));
    if (!record) throw httpError(404, "This negotiation could not be found.");
    return jsonResponse(publicState(record));
  } catch (err) {
    return errorResponse(err);
  }
};
