import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ArticleFields from "@/components/admin/ArticleFields";
import { articleCollection } from "@/lib/content-collections";
import { toArticle } from "@/lib/normalize";

vi.mock("server-only", () => ({}));

// Generated articles carry their own search title and description. The
// form must show them, or a corrected claim stays in search results.
describe("search title and description of generated articles", () => {
  const fields = (extra: Record<string, string>) => {
    const form = new FormData();
    for (const [key, value] of Object.entries({ title: "t", summary: "s", content: "c", ...extra })) {
      form.set(key, value);
    }
    return articleCollection.readFields(form);
  };

  it("can be corrected in the edit form", () => {
    const html = renderToStaticMarkup(
      <ArticleFields
        article={toArticle("a", { title: "t", seoTitle: "Eski iddia", metaDescription: "Eski açıklama" })}
      />,
    );
    expect(html).toContain('value="Eski iddia"');
    expect(html).toMatch(/name="metaDescription"[^>]*>Eski açıklama</);
    expect(fields({ seoTitle: " Yeni ", metaDescription: "" })).toMatchObject({
      seoTitle: "Yeni",
      metaDescription: "",
    });
  });

  it("are neither offered nor written for other articles", () => {
    const html = renderToStaticMarkup(<ArticleFields article={toArticle("a", { title: "t" })} />);
    expect(html).not.toMatch(/seoTitle|metaDescription/);
    expect(fields({})).not.toHaveProperty("seoTitle");
    expect(fields({})).not.toHaveProperty("metaDescription");
  });
});
