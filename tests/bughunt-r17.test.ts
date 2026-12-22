// Regression tests for bug hunt round 17 (see .bughunt/ledger.md).
import { expect, it, vi } from "vitest";

const update = vi.hoisted(() => vi.fn());

vi.mock("firebase-admin/app", () => ({ cert: vi.fn(), initializeApp: vi.fn() }));
vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { serverTimestamp: () => "now" },
  getFirestore: () => ({
    collection: () => ({
      get: async () => ({ docs: [{ ref: "ref", data: () => ({ image: "https://x/a.jpg" }) }] }),
    }),
    batch: () => ({ update, commit: async () => {} }),
  }),
}));

it("BH-71 moving the image field does not claim a new review date", async () => {
  vi.stubEnv("FIREBASE_PROJECT_ID", "p");
  vi.stubEnv("FIREBASE_CLIENT_EMAIL", "e");
  vi.stubEnv("FIREBASE_PRIVATE_KEY", "k");
  vi.spyOn(console, "log").mockImplementation(() => {});
  await import("../scripts/migrate-image-fields.mjs");
  expect(update).toHaveBeenCalledWith("ref", { imageUrl: "https://x/a.jpg" });
});

it("BH-72 the home page declares the size of its share image", async () => {
  const { metadata } = await import("@/app/(site)/page");
  expect(metadata.openGraph!.images).toEqual([
    { url: "/og.jpg", width: 1200, height: 630 },
  ]);
});
