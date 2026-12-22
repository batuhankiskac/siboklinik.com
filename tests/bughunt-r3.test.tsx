// Regression tests for bug hunt round 3 (see .bughunt/ledger.md).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ArticlePreview from "@/components/admin/ArticlePreview";
import ContentDetail from "@/components/ContentDetail";
import { CONSENT_DEFAULT_SCRIPT } from "@/lib/consent";
import {
  ALLOWED_IMAGE_HOSTS,
  citationParts,
  cleanCitation,
  sitePath,
} from "@/lib/markdown-media";
import { excerpt } from "@/lib/text";
import { optionalLines, requiredText } from "@/lib/validation";
import type { Article } from "@/types/content";
import { loadNextConfig } from "./load-next-config";

vi.mock("next/navigation", () => ({ usePathname: () => "/yok" }));
vi.mock("@/components/AnalyticsConsent", () => ({
  default: () => <div data-testid="consent" />,
}));

describe("BH-10 the CSP allows every image host the Markdown renderer accepts", () => {
  it("lists all hosts in img-src", async () => {
    const rules = await (await loadNextConfig()).headers!();
    const csp = rules[0].headers.find((x) => x.key === "Content-Security-Policy")!.value;
    const imgSrc = csp.split("; ").find((x) => x.startsWith("img-src "))!;
    for (const host of ALLOWED_IMAGE_HOSTS) {
      expect(imgSrc.split(" ")).toContain(`https://${host}`);
    }
  });
});

describe("BH-11 a link to the own site always stays on the own site", () => {
  it.each([
    ["https://siboklinik.com//example.com/x", "/example.com/x"],
    ["https://siboklinik.com/\\example.com", "/example.com"],
    ["https://siboklinik.com/makaleler?a=1#b", "/makaleler?a=1#b"],
    ["https://siboklinik.com", "/"],
  ])("%s", (href, path) => {
    expect(sitePath(href)).toBe(path);
  });
});

describe("BH-12 the root 404 page has working cookie preferences", () => {
  it("renders the consent defaults and the consent component", async () => {
    const { default: NotFound } = await import("@/app/not-found");
    const html = renderToStaticMarkup(<NotFound />);
    expect(html).toContain("Çerez tercihleri");
    expect(html).toContain('data-testid="consent"');
    expect(html).toContain(CONSENT_DEFAULT_SCRIPT);
  });
});

describe("BH-14 line breaks count as one character, like in the browser", () => {
  const form = (value: string) => {
    const data = new FormData();
    data.set("summary", value);
    return data;
  };

  it("accepts a text the maxLength attribute allowed", () => {
    // The browser submits every line break as CRLF.
    expect(requiredText(form("a\r\nb\r\nc"), "summary", 5)).toBe("a\nb\nc");
    expect(() => requiredText(form("a\r\nb\r\ncd"), "summary", 5)).toThrow();
    expect(optionalLines(form("a\r\n\r\nb"), "summary", 3)).toEqual(["a", "b"]);
  });
});

describe("BH-15 citations with <https://...> autolinks", () => {
  it("links the bare address", () => {
    expect(citationParts(cleanCitation("WHO. <https://example.com/a>"))).toEqual([
      "WHO. ",
      "https://example.com/a",
    ]);
    expect(citationParts("bkz. <https://example.com/a>.")).toEqual([
      "bkz. <",
      "https://example.com/a",
      ">.",
    ]);
  });
});

describe("BH-16 a leading year is not a list number", () => {
  it("keeps the year and still removes list numbers", () => {
    expect(excerpt("2023. yılda yayımlanan kılavuz")).toBe("2023. yılda yayımlanan kılavuz");
    expect(excerpt("1. Hazırlık\n12) Ölçüm")).toBe("Hazırlık Ölçüm");
  });
});

describe("BH-17 the approval preview shows the links visitors will get", () => {
  it("keeps tel: and whatsapp: links", () => {
    const markdown = "[Ara](tel:+905550000000) [Yaz](whatsapp://send?phone=1) [x](javascript:alert(1))";
    const article = { id: "a", title: "T", summary: "", imageUrl: null, content: markdown, citations: [], createdAt: null, updatedAt: null } as Article;
    const page = renderToStaticMarkup(
      <ContentDetail backHref="/" backLabel="Geri" title="T" markdown={markdown} />,
    );
    const preview = renderToStaticMarkup(<ArticlePreview article={article} />);
    for (const html of [page, preview]) {
      expect(html).toContain('href="tel:+905550000000"');
      expect(html).toContain('href="whatsapp://send?phone=1"');
      expect(html).not.toContain("javascript:");
    }
  });
});
