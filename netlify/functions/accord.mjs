// GET /api/accord?id=<id>
// Serves the official North Pole Labor Accord as an HTML page, generated
// on the server from the stored final state of a negotiation that ended
// in a deal. Shareable and printable. No accord exists for games that
// ended in a walkout or at midnight: the strike held, and there is
// nothing to sign.

import { loadGame, accordHTML, resolveStore, jsonResponse, errorResponse, httpError } from "./_lib.mjs";

export default async (req) => {
  try {
    const url = new URL(req.url);
    const store = await resolveStore();
    const record = await loadGame(store, url.searchParams.get("id"));
    if (!record) throw httpError(404, "This negotiation could not be found.");
    const html = accordHTML(record); // throws 400 unless the game ended in a deal
    return new Response(html, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });
  } catch (err) {
    return errorResponse(err);
  }
};
