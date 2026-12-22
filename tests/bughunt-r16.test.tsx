// Regression tests for bug hunt round 16 (see .bughunt/ledger.md).
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import AdminActionForm from "@/components/admin/AdminActionForm";
import LoginForm from "@/app/login/LoginForm";
import { loadNextConfig } from "./load-next-config";

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({}),
}));
vi.mock("@/firebase/config", () => ({ auth: null }));

it("BH-67, BH-78 fields of an edit form cannot be changed before React resets them", () => {
  const html = renderToStaticMarkup(
    <AdminActionForm action={vi.fn()} submitLabel="Güncelle">
      <textarea name="content" defaultValue="eski" />
    </AdminActionForm>,
  );
  expect(html).toMatch(/<fieldset[^>]* inert=""[^>]*><textarea/);
});

it("BH-68 the login form waits for the page and keeps early typed values", () => {
  const html = renderToStaticMarkup(<LoginForm />);
  expect(html).toMatch(/<button type="submit"[^>]*disabled/);
  // A value attribute means React state, which does not know text typed early.
  expect(html).not.toMatch(/<input[^>]* value=/);
  // Without a name the browser can never put the password into an address.
  expect(html).not.toMatch(/<input[^>]* name=/);
});

it("BH-69 only the used YouTube thumbnails are optimized, without extra queries", async () => {
  const { images } = await loadNextConfig();
  const youtube = images!.remotePatterns!.filter(({ hostname }) => /youtube|ytimg/.test(hostname));
  expect(youtube).toEqual([
    {
      protocol: "https",
      hostname: "img.youtube.com",
      pathname: "/vi/*/hqdefault.jpg",
      search: "",
    },
  ]);
  expect(images!.maximumDiskCacheSize).toBeLessThanOrEqual(1_000_000_000);
});
