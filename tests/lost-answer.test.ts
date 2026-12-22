// Bug hunt round 17: Firestore can apply a write and lose the answer. Its client
// then runs the transaction callback again, on the already written document.
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown, deleteImage: vi.fn(), uploadImage: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ updateTag: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("SAVED");
  },
}));
vi.mock("@/lib/firebase-admin", () => ({ getAdminDb: () => h.db }));
vi.mock("@/lib/uploads", () => ({ deleteImage: h.deleteImage, uploadImage: h.uploadImage }));

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { approveArticle, rejectArticle, unscheduleArticle } from "@/lib/article-approval";
import { deleteContent, saveContent } from "@/lib/content-admin";
import { articleCollection } from "@/lib/content-collections";

type Doc = Record<string, unknown>;
type Ref = { path: string; id: string };

const NOW = new Date("2026-03-10T08:00:00Z");
let store: Map<string, Doc>;
let setFails: "applied" | "refused" | null;

function createDb() {
  let created = 0;
  const clean = (data: Doc) =>
    Object.fromEntries(
      Object.entries(data)
        .filter(([, value]) => !(value instanceof FieldValue && value.isEqual(FieldValue.delete())))
        .map(([key, value]) => [key, value instanceof FieldValue ? Timestamp.fromDate(NOW) : value]),
    );
  const read = (path: string) => ({
    id: path.split("/")[1],
    exists: store.has(path),
    data: () => store.get(path),
  });
  const update = (path: string, data: Doc) => {
    const next = { ...store.get(path), ...clean(data) };
    for (const [key, value] of Object.entries(data)) {
      if (value instanceof FieldValue && value.isEqual(FieldValue.delete())) delete next[key];
    }
    store.set(path, next);
  };
  const doc = (path: string) => ({
    path,
    id: path.split("/")[1],
    get: async () => read(path),
    set: async (data: Doc) => {
      if (setFails !== "refused") store.set(path, clean(data));
      if (setFails) throw new Error("13 INTERNAL");
    },
  });
  const query = (name: string, field?: string, wanted?: unknown) => ({
    query: () =>
      [...store.keys()]
        .filter((path) => path.startsWith(`${name}/`))
        .filter((path) => !field || store.get(path)![field] === wanted)
        .map(read),
    limit: () => query(name, field, wanted),
    async get() {
      return { docs: this.query() };
    },
  });
  return {
    doc,
    collection: (name: string) => ({
      doc: (id?: string) => doc(`${name}/${id ?? `new${(created += 1)}`}`),
      where: (field: string, _op: string, wanted: unknown) => query(name, field, wanted),
      select: () => query(name),
    }),
    runTransaction: async (work: (tx: unknown) => Promise<unknown>) => {
      const attempt = async () => {
        const writes: (() => void)[] = [];
        const result = await work({
          get: async (target: Ref & { query?: () => unknown[] }) =>
            target.query ? { docs: target.query() } : read(target.path),
          update: (ref: Ref, data: Doc) => writes.push(() => update(ref.path, data)),
          set: (ref: Ref, data: Doc) => writes.push(() => update(ref.path, data)),
          delete: (ref: Ref) => writes.push(() => store.delete(ref.path)),
        });
        writes.forEach((write) => write());
        return result;
      };
      await attempt();
      return attempt();
    },
  };
}

function form() {
  const data = new FormData();
  for (const [key, value] of Object.entries({
    title: "Başlık",
    summary: "Özet",
    content: "Metin",
    citations: "",
  }))
    data.set(key, value);
  data.set("image", new File([new Uint8Array([1])], "a.png", { type: "image/png" }));
  return data;
}

const NEW = { imageUrl: "https://img/new", imagePath: "articles/new.webp" };
const OLD = { imageUrl: "https://img/old", imagePath: "articles/old.webp" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  store = new Map();
  setFails = null;
  h.db = createDb();
  h.uploadImage.mockResolvedValue(NEW);
});

describe("a write whose answer is lost", () => {
  it("BH-73 replacing an image deletes the old file, not the new one", async () => {
    store.set("articles/a", { title: "Başlık", ...OLD });
    await expect(saveContent(articleCollection, "a", form())).rejects.toThrow("SAVED");
    expect(store.get("articles/a")).toMatchObject(NEW);
    expect(h.deleteImage.mock.calls).toEqual([[OLD.imageUrl, OLD.imagePath]]);
  });

  it("BH-74 a stored new article counts as saved and keeps its image", async () => {
    setFails = "applied";
    await expect(saveContent(articleCollection, null, form())).rejects.toThrow("SAVED");
    expect(h.deleteImage).not.toHaveBeenCalled();
  });

  it("BH-74 a refused new article reports the error and cleans up", async () => {
    setFails = "refused";
    expect((await saveContent(articleCollection, null, form())).error).toBeTruthy();
    expect(h.deleteImage.mock.calls).toEqual([[NEW.imageUrl, NEW.imagePath]]);
  });

  it("BH-75 approve, reject and unschedule report their own success", async () => {
    store.set("articles/a", { title: "A", status: "pending" });
    const { publishAt } = await approveArticle("a", NOW);
    expect((store.get("articles/a")!.publishAt as Timestamp).toDate().toISOString()).toBe(publishAt);
    await unscheduleArticle("a", NOW);
    expect(store.get("articles/a")!.status).toBe("pending");
    await rejectArticle("a", "not");
    expect(store.get("articles/a")).toMatchObject({ status: "rejected", reviewNote: "not" });
  });

  it("BH-75 deleting a record also deletes its image", async () => {
    store.set("articles/a", { title: "A", ...OLD });
    expect(await deleteContent(articleCollection, "a")).toEqual({});
    expect(h.deleteImage.mock.calls).toEqual([[OLD.imageUrl, OLD.imagePath]]);
  });
});

it("BH-76 refuses to approve a text that changed after it was shown", async () => {
  const shown = Timestamp.fromDate(new Date("2026-03-01T10:00:00.123Z"));
  store.set("articles/a", { title: "A", status: "pending", updatedAt: NOW_TS() });
  await expect(approveArticle("a", NOW, shown.toDate().toISOString())).rejects.toThrow("değiştirildi");
  expect(store.get("articles/a")!.status).toBe("pending");
  await approveArticle("a", NOW, NOW.toISOString());
  expect(store.get("articles/a")!.status).toBe("scheduled");
});

function NOW_TS() {
  return Timestamp.fromDate(NOW);
}
