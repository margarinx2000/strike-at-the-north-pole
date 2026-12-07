// GET /api/gazette?id=<id>
// Serves the North Pole Gazette front page for a finished negotiation,
// generated on the server from the stored final state of the game.
// Unlike the Accord it exists for every ending — deal, walkout and
// midnight — because the Gazette reports the news, good or bad. While a
// negotiation is still running it refuses (400): the paper does not print
// rumours, and the union's hidden priorities stay hidden until the end.

import { loadGame, gazetteHTML, resolveStore, jsonResponse, errorResponse, httpError } from "./_lib.mjs";

export default async (req) => {
  try {
    const url = new URL(req.url);
    const store = await resolveStore();
    const record = await loadGame(store, url.searchParams.get("id"));
    if (!record) throw httpError(404, "This negotiation could not be found.");
    const html = gazetteHTML(record); // throws 400 while the game is still negotiating
    return new Response(html, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });
  } catch (err) {
    return errorResponse(err);
  }
};
