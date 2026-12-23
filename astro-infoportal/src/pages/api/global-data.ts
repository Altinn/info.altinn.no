import { env } from "cloudflare:workers";
import { purgeCachedStartPages } from "@api/umbraco/startPageCache";
import { isAuthorizedPurge } from "@services/GlobalData/purgeAuthorization";
import type { APIRoute } from "astro";

export const prerender = false;

// Umbraco calls this when the start page, or a node it picks, is published, so the next render reads the start page
// and its banner from Umbraco again. Without this route, /api/[...path] would proxy the call to Umbraco.
export const DELETE: APIRoute = async ({ request }) => {
  const token = env.GLOBAL_DATA_PURGE_TOKEN;
  if (!token) return emptyResponse(503);
  if (!(await isAuthorizedPurge(request.headers.get("Authorization"), token)))
    return emptyResponse(401);

  await purgeCachedStartPages();
  return emptyResponse(204);
};

function emptyResponse(status: number): Response {
  return new Response(null, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
