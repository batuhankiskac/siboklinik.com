// Regression tests for bug hunt round 6 (see .bughunt/ledger.md).
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { citationParts, cleanCitation } from "@/lib/markdown-media";
import { loadNextConfig } from "./load-next-config";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const h = vi.hoisted(() => ({ getAdminDb: vi.fn(), getAdminStorage: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebase-admin", () => h);
vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { increment: (n: number) => n },
}));
vi.mock("next/cache", () => ({
  updateTag: vi.fn(),
  unstable_cache: (fn: () => Promise<unknown>) => fn,
}));
vi.mock("@/app/admin/actions", () => ({
  approveArticleAction: vi.fn(),
  rejectArticleAction: vi.fn(),
  unscheduleArticleAction: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/content-admin-read", () => ({
  listPendingArticles: async () => [],
  listScheduledArticles: async () => [],
  countPending: async () => 0,
}));

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllEnvs());

const links = (citation: string) =>
  citationParts(cleanCitation(citation)).filter((part) => part.startsWith("http"));

describe("BH-22 addresses that contain angle brackets stay whole", () => {
  it("links an old Wiley DOI completely", () => {
    const doi =
      "https://doi.org/10.1002/(SICI)1097-0142(19990101)85:1<1::AID-CNCR1>3.0.CO;2-X";
    expect(links(`Yazar A. ${doi}.`)).toEqual([doi]);
  });
});

describe("BH-23 emphasis and curly quotes around an address", () => {
  it.each([
    "**https://doi.org/10.1/abc**",
    "*Kaynak: https://doi.org/10.1/abc*",
    "“https://doi.org/10.1/abc”",
    "https://doi.org/10.1/abc…",
    "<https://doi.org/10.1/abc>",
  ])("%s links to the bare address", (citation) => {
    expect(links(citation)).toEqual(["https://doi.org/10.1/abc"]);
  });

  it("leaves stars and underscores inside an address alone", () => {
    expect(links("https://example.com/?q=*a*&r=_b_")).toEqual([
      "https://example.com/?q=*a*&r=_b_",
    ]);
  });
});

describe("BH-24 blank environment values fall back", () => {
  it("limits image addresses to the public bucket name", async () => {
    vi.stubEnv("FIREBASE_STORAGE_BUCKET", "");
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET", "demo.appspot.com");
    const pattern = (await loadNextConfig()).images!.remotePatterns![0] as { pathname: string };
    expect(pattern.pathname).toBe("/v0/b/demo.appspot.com/o/**");
  });
});

describe("contact counter", () => {
  const set = vi.fn();
  let day: Record<string, unknown> | undefined;
  beforeEach(() => {
    day = undefined;
    set.mockResolvedValue(undefined);
    const articles = [{ id: "a1", data: () => ({ title: "SIBO Nedir" }) }];
    h.getAdminDb.mockReturnValue({
      collection: (name: string) => ({
        select: () => ({ get: async () => ({ docs: articles }) }),
        get: async () => ({ docs: [] }),
        doc: () => ({ set, get: async () => ({ data: () => day }) }),
        name,
      }),
    });
  });
  const send = async (payload: object | ReadableStream) => {
    const { POST } = await import("@/app/api/olcum/route");
    const stream = payload instanceof ReadableStream;
    const response = await POST(
      new NextRequest("https://siboklinik.com/api/olcum", {
        method: "POST",
        headers: { origin: "https://siboklinik.com" },
        body: stream ? payload : JSON.stringify(payload),
        ...(stream ? { duplex: "half" } : {}),
      } as Any),
    );
    expect(response.status).toBe(204);
    return set.mock.calls.at(-1)?.[0];
  };
  const phone = (path: string) => ({ event: "phone", source: "direct", path });

  it.each([
    "/",
    "/iletisim",
    "/belirtiler/siskinlik",
    "/hizmetler/sibo-nefes-testi",
    "/makaleler/sibo-nedir",
  ])("BH-25 counts the real page %s", async (path) => {
    expect(await send(phone(path))).toMatchObject({
      pages: { [encodeURIComponent(path)]: { phone: 1 } },
    });
  });

  it.each(["/yok", "/makaleler/uydurma", "/belirtiler/uydurma", "/iletisim/x"])(
    "BH-25 counts %s only in the totals",
    async (path) => {
      const data = await send(phone(path));
      expect(data).toMatchObject({ totals: { "direct.phone": 1 } });
      expect(data).not.toHaveProperty("pages");
    },
  );

  it("BH-25 bounds the number of campaign ids per day", async () => {
    const landing = (campaign: string) => ({ event: "landing", source: "ads", campaign, path: "/" });
    expect(await send(landing("1"))).toHaveProperty("campaigns");
    day = {
      campaigns: Object.fromEntries(Array.from({ length: 200 }, (_, i) => [String(i + 1), {}])),
    };
    expect(await send(landing("999"))).not.toHaveProperty("campaigns");
    expect(await send(landing("1"))).toHaveProperty("campaigns");
  });

  it("BH-26 stops reading an oversized body", async () => {
    let pulled = 0;
    await send(
      new ReadableStream<Uint8Array>({
        pull(controller) {
          pulled += 1;
          if (pulled > 1000) controller.close();
          else controller.enqueue(new Uint8Array(1024).fill(32));
        },
      }),
    );
    expect(pulled).toBeLessThan(20);
    expect(set).not.toHaveBeenCalled();
  });
});

describe("BH-28 an image above the pixel limit", () => {
  it("is refused as too large, not as unreadable", async () => {
    h.getAdminStorage.mockReturnValue({ bucket: vi.fn() });
    const { uploadImage } = await import("@/lib/uploads");
    const data = await sharp({
      create: { width: 8000, height: 5100, channels: 3, background: "#246" },
    })
      .png()
      .toBuffer();
    const file = new File([new Uint8Array(data)], "a.png", { type: "image/png" });
    await expect(uploadImage(file, "articles")).rejects.toThrow("çözünürlüğü çok yüksek");
  });
});

// BH-27, BH-29 and BH-30 need a browser: see tests/e2e/site.spec.ts for BH-27.
// The handled article leaves its list together with its own message, so the
// message needs a place that is still there when the list is empty.
describe("BH-30 the result of an approval stays visible", () => {
  it.each(["onay", "takvim"])("keeps a status area on the empty %s page", async (page) => {
    const { default: Page } = (await import(`@/app/admin/makaleler/${page}/page.tsx`)) as Any;
    expect(renderToStaticMarkup(await Page())).toContain('role="status"');
  });
});
