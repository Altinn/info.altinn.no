import { afterEach, describe, expect, it, vi } from "vitest";
import { searchPages, selectRelevantSemanticHits } from "./SearchService";

// knn _score for cosine similarity is (1 + cosine) / 2.
const hit = (id: string, cosine: number) => ({
  _id: id,
  _score: (1 + cosine) / 2,
  _source: { title: id },
});

// 20 candidates: the given leaders, then filler down to a noise floor of 0.82.
const candidates = (leaders: number[]) => [
  ...leaders.map((cosine, i) => hit(`lead${i}`, cosine)),
  ...Array.from({ length: 20 - leaders.length }, (_, i) =>
    hit(`noise${i}`, 0.835 - i * 0.001),
  ),
];

const ids = (hits: Array<Record<string, unknown>>) => hits.map((h) => h._id);

describe("selectRelevantSemanticHits", () => {
  it("keeps hits that clearly beat the query's noise floor", () => {
    const hits = candidates([0.88, 0.86, 0.835]);
    expect(ids(selectRelevantSemanticHits(hits))).toEqual(["lead0", "lead1"]);
  });

  it("keeps nothing when no hit stands out (unrelated query)", () => {
    const hits = candidates([0.836, 0.835]);
    expect(selectRelevantSemanticHits(hits)).toEqual([]);
  });

  it("keeps nothing when there are too few candidates to judge", () => {
    const hits = candidates([0.95]).slice(0, 10);
    expect(selectRelevantSemanticHits(hits)).toEqual([]);
  });

  it("returns at most 5 hits", () => {
    const hits = candidates([0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9]);
    expect(selectRelevantSemanticHits(hits)).toHaveLength(5);
  });
});

describe("searchPages result text", () => {
  afterEach(() => vi.unstubAllGlobals());

  const config = { url: "http://es", indexPrefix: "infoportal" };

  // Page 2, so that only the keyword search runs.
  const search = async (hit: Record<string, unknown>) => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ hits: { total: 1, hits: [hit] } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await searchPages(config, "mva", "nb", 2);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    return { text: result.items[0].ingress, body };
  };

  it("shows the metaDescription when the page has one", async () => {
    const { text } = await search({
      _source: { ingress: "Ingress", metaDescription: "Description" },
      highlight: { ingress: ["<em>Ingress</em>"] },
    });
    expect(text).toBe("Description");
  });

  it("shows the whole metaDescription with the matching words highlighted", async () => {
    const { text, body } = await search({
      _source: { ingress: "Ingress", metaDescription: "About mva" },
      highlight: { metaDescription: ["About <em>mva</em>"] },
    });
    expect(text).toBe("About <em>mva</em>");
    expect(body.highlight.fields.metaDescription).toEqual({
      number_of_fragments: 0,
    });
  });

  it.each([undefined, "", "  "])(
    "shows the ingress when the metaDescription is %j",
    async (metaDescription) => {
      const source = { ingress: "About mva", metaDescription };
      const plain = await search({ _source: source });
      expect(plain.text).toBe("About mva");

      const highlighted = await search({
        _source: source,
        highlight: { ingress: ["About <em>mva</em>"] },
      });
      expect(highlighted.text).toBe("About <em>mva</em>");
    },
  );

  it("escapes markup in the metaDescription", async () => {
    const { text } = await search({
      _source: {},
      highlight: {
        metaDescription: ["<em>mva</em> < 50 000 <img src=x onerror=alert(1)>"],
      },
    });
    expect(text).toBe(
      "<em>mva</em> &lt; 50 000 &lt;img src=x onerror=alert(1)>",
    );
  });
});
