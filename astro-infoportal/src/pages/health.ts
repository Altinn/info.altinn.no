import { env } from "cloudflare:workers";
import { elasticsearchConfig } from "@api/elasticsearch/client";
import { runHealthCheck } from "@services/Health/HealthCheckService";
import type { APIRoute } from "astro";

export const GET: APIRoute = async ({url}) => {
    const healthCheck = await runHealthCheck(url.origin, {
        umbracoApiUrl: env.UMBRACO_API_URL,
        elasticsearch: elasticsearchConfig,
    });

    const responseJson:string = JSON.stringify(healthCheck, null, 2);

    if (healthCheck.status !== "Healthy") {
        console.error("[health] status not healthy", JSON.stringify(healthCheck));
    }

    return new Response(responseJson, {
        status: 200,
        headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
        },
    });
};
