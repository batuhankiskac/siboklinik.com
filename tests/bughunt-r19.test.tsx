// Regression tests for bug hunt round 19 (see .bughunt/ledger.md).
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import EditArticlePage from "@/app/admin/makaleler/duzenle/[id]/page";
import AddArticlePage from "@/app/admin/makaleler/ekle/page";
import EditServicePage from "@/app/admin/hizmetler/duzenle/[id]/page";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/app/admin/actions", () => ({
  createArticle: vi.fn(),
  updateArticle: vi.fn(),
  updateService: vi.fn(),
}));
vi.mock("@/lib/content-admin-read", () => {
  const item = { id: "a", title: "A", citations: [], updatedAt: "2026-03-01T10:00:00.000Z" };
  return { getArticleForAdmin: async () => item, getServiceForAdmin: async () => item };
});

const props = { params: Promise.resolve({ id: "a" }) };
const FORM_WITHOUT_RESTORE = /<form[^>]* autoComplete="off"/i;

// After Back the browser would put old typed text next to a new version number,
// and the check for changes made meanwhile would pass.
it("BH-85 edit forms are not refilled by the browser, new records are", async () => {
  expect(renderToStaticMarkup(await EditArticlePage(props))).toMatch(FORM_WITHOUT_RESTORE);
  expect(renderToStaticMarkup(await EditServicePage(props))).toMatch(FORM_WITHOUT_RESTORE);
  expect(renderToStaticMarkup(await AddArticlePage())).not.toMatch(FORM_WITHOUT_RESTORE);
});
