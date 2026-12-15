import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runHealthCheck } from "./HealthCheckService";

const ELASTICSEARCH_URL = "https://search.example.test";

function isElasticsearch(request: Request) {
  return new URL(request.url).host === new URL(ELASTICSEARCH_URL).host;
}

const fetchMock = vi.fn<(request: Request) => Promise<Response>>();

function checkHealth() {
  return runHealthCheck("https://info.example.test", {
    umbracoApiUrl: "https://cms.example.test/",
    elasticsearch: {
      url: ELASTICSEARCH_URL,
      indexPrefix: "infoportal",
      apiKey: "test-key",
    },
  });
}

function elasticsearchRequests() {
  return fetchMock.mock.calls
    .map(([request]) => request)
    .filter(isElasticsearch);
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  fetchMock.mockImplementation(async () => new Response("", { status: 503 }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

describe("health elasticsearch probe", () => {
  it("asks the cluster info endpoint with the API key instead of searching", async () => {
    await checkHealth();

    const requests = elasticsearchRequests();
    expect(requests.map((request) => request.url)).toEqual([
      `${ELASTICSEARCH_URL}/`,
    ]);
    expect(requests[0].headers.get("Authorization")).toBe("ApiKey test-key");
    const allUrls = fetchMock.mock.calls.map(([request]) => request.url);
    expect(
      allUrls.some((url) => url.includes("/sok") || url.includes("_search")),
    ).toBe(false);
  });

  it("is healthy when Elasticsearch returns cluster info", async () => {
    fetchMock.mockImplementation(async (request) =>
      isElasticsearch(request)
        ? new Response(
            JSON.stringify({ name: "serverless", cluster_name: "abc123" }),
            { status: 200 },
          )
        : new Response("", { status: 503 }),
    );

    const health = await checkHealth();

    expect(health.entries.elasticsearch.status).toBe("Healthy");
  });

  it("is unhealthy when Elasticsearch rejects the key", async () => {
    fetchMock.mockImplementation(async (request) =>
      isElasticsearch(request)
        ? new Response(JSON.stringify({ error: "security_exception" }), {
            status: 403,
          })
        : new Response("", { status: 503 }),
    );

    const health = await checkHealth();

    expect(health.entries.elasticsearch.status).toBe("Unhealthy");
  });
});
