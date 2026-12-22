// Regression tests for bug hunt round 12 (see .bughunt/ledger.md).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import VideoFields from "@/components/admin/VideoFields";
import Footer from "@/components/Footer";

afterEach(() => {
  vi.useRealTimers();
});

it("BH-46 the footer year follows the calendar while the server keeps running", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T20:59:59Z"));
  expect(renderToStaticMarkup(<Footer />)).toContain("© 2026");
  vi.setSystemTime(new Date("2026-12-31T21:00:00Z"));
  expect(renderToStaticMarkup(<Footer />)).toContain("© 2027");
});

it("BH-47 the browser does not refuse a YouTube address without https://", () => {
  expect(renderToStaticMarkup(<VideoFields />)).not.toContain('type="url"');
});

describe("long words", () => {
  // The declarations of the first rule whose selector list is `selector`.
  const rule = (file: string, selector: string) =>
    readFileSync(join(__dirname, "../src/components", file), "utf8")
      .split("}")
      .map((block) => block.split("{"))
      .find(([names]) => names.replace(/\/\*[\s\S]*?\*\//g, "").trim() === selector)?.[1];

  it("BH-43 table cells of the preview do not break words to fit", () => {
    expect(rule("admin/ArticlePreview.module.css", ".prose th,\n.prose td")).toContain(
      "overflow-wrap: break-word",
    );
  });

  it("BH-48 related article titles wrap", () => {
    expect(rule("ContentDetail.module.css", ".relatedList")).toContain(
      "overflow-wrap: anywhere",
    );
  });
});
