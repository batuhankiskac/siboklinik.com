// Regression tests for bug hunt round 5 (see .bughunt/ledger.md).
import { describe, expect, it } from "vitest";
import { articleSchema, serviceSchema } from "@/lib/schema";

const base = {
  path: "/x",
  title: "T",
  description: "D",
  imageUrl: null,
  createdAt: "2026-01-01T10:00:00.000Z",
};
const nodes = (schema: object) =>
  (schema as { "@graph": Record<string, unknown>[] })["@graph"];

describe("BH-20 lastReviewed is the calendar day in Istanbul", () => {
  it("does not fall back to the previous UTC day", () => {
    // 00:30 on 2 February in Istanbul.
    const updatedAt = "2026-02-01T21:30:00.000Z";
    expect(nodes(articleSchema({ ...base, updatedAt }))[0].lastReviewed).toBe("2026-02-02");
    expect(nodes(serviceSchema({ ...base, updatedAt }))[0].lastReviewed).toBe("2026-02-02");
  });
});

describe("BH-21 structured data carries the same source text as the page", () => {
  it("drops list numbers and Markdown emphasis", () => {
    const schema = articleSchema({
      ...base,
      updatedAt: null,
      citations: ["1. **Yazar A.** *Dergi* 2023. <https://doi.org/10.1/x_y_>", "2023. WHO"],
    });
    expect(nodes(schema)[1].citation).toEqual([
      "Yazar A. Dergi 2023. https://doi.org/10.1/x_y_",
      "2023. WHO",
    ]);
  });
});
