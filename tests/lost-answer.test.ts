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
let rerun: boolean;
let beforeRerun: () => void;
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
      if (!rerun) return attempt();
      await attempt();
      beforeRerun();
      return attempt();
    },
  };
}

function form(extra: Record<string, string> = {}, withImage = true) {
  const data = new FormData();
  for (const [key, value] of Object.entries({
    title: "Başlık",
    summary: "Özet",
    content: "Metin",
    citations: "",
    ...extra,
  }))
    data.set(key, value);
  if (withImage) data.set("image", new File([new Uint8Array([1])], "a.png", { type: "image/png" }));
  return data;
}

const NEW = { imageUrl: "https://img/new", imagePath: "articles/new.webp" };
const OLD = { imageUrl: "https://img/old", imagePath: "articles/old.webp" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  store = new Map();
  setFails = null;
  rerun = true;
  beforeRerun = () => {};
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

describe("actions on something else than what was shown", () => {
  const OTHER = "2026-03-01T10:00:00.000Z";

  it("BH-79 a reject does not pass off another reject as its own", async () => {
    store.set("articles/a", { title: "A", status: "pending" });
    beforeRerun = () => store.set("articles/a", { title: "A", status: "rejected" });
    await expect(rejectArticle("a", "Kaynak ekleyin")).rejects.toThrow("artık onay bekleyen");
  });

  // BH-80 is accepted: a retry after a lost answer may add a second record, which
  // is visible and can be deleted. Reusing the first one lost text (BH-83, BH-84).
  const recordId = "0123456789abcdef0123";

  it("BH-83 a refused retry of a new record is reported, although the first try was stored", async () => {
    await expect(
      saveContent(articleCollection, null, form({ recordId }, false)),
    ).rejects.toThrow("SAVED");
    setFails = "refused";
    const result = await saveContent(
      articleCollection,
      null,
      form({ recordId, content: "Düzeltilmiş" }, false),
    );
    expect(result.error).toBeTruthy();
  });

  it("BH-84 saving a new record again never overwrites a later edit of the first", async () => {
    await expect(
      saveContent(articleCollection, null, form({ recordId })),
    ).rejects.toThrow("SAVED");
    const [first] = store.keys();
    store.set(first, { ...store.get(first), content: "Sonradan düzeltildi", status: "scheduled" });
    await expect(
      saveContent(articleCollection, null, form({ recordId })),
    ).rejects.toThrow("SAVED");
    expect(store.get(first)).toMatchObject({ content: "Sonradan düzeltildi", status: "scheduled" });
  });

  it.each([
    ["without a citations field", { content: "Metin" }],
    ["with other line breaks and spaces", { content: "Metin\r\nikinci ", citations: [] }],
  ])("BH-86 a stored text %s still counts as the same text", async (_name, stored) => {
    store.set("articles/a", { title: "Başlık", summary: "Özet", ...stored, updatedAt: NOW_TS() });
    const content = stored.content.trim().replace("\r\n", "\n");
    await expect(
      saveContent(articleCollection, "a", form({ version: OTHER, content })),
    ).rejects.toThrow("SAVED");
    expect(store.get("articles/a")).toMatchObject(NEW);
  });

  it("BH-87 the conflict message does not blame somebody else", async () => {
    store.set("articles/a", { title: "Başlık", summary: "Özet", content: "Metin", updatedAt: NOW_TS() });
    const result = await saveContent(
      articleCollection,
      "a",
      form({ version: OTHER, content: "Metin ve ek" }, false),
    );
    expect(result.error).toContain("yanıtı ulaşmayan kendi kaydınız");
  });

  it("BH-81 refuses an edit of a text that was changed meanwhile", async () => {
    rerun = false;
    store.set("articles/a", { title: "Başlık", summary: "Özet", content: "Başkasının metni", updatedAt: NOW_TS() });
    const result = await saveContent(articleCollection, "a", form({ version: OTHER }));
    expect(result.error).toContain("siz düzenlerken değiştirildi");
    expect(store.get("articles/a")!.content).toBe("Başkasının metni");
    expect(h.deleteImage.mock.calls).toEqual([[NEW.imageUrl, NEW.imagePath]]);
  });

  it.each([
    ["the shown version", { version: NOW.toISOString() }, "Eski"],
    ["its own text stored by an earlier attempt", { version: OTHER }, "Metin"],
  ])("BH-81 accepts an edit of %s", async (_name, extra, content) => {
    store.set("articles/a", { title: "Başlık", summary: "Özet", content, citations: [], updatedAt: NOW_TS() });
    await expect(saveContent(articleCollection, "a", form(extra, false))).rejects.toThrow("SAVED");
    expect(store.get("articles/a")!.content).toBe("Metin");
  });

  it("BH-82 refuses to reject a text that changed after it was shown", async () => {
    store.set("articles/a", { title: "A", status: "pending", updatedAt: NOW_TS() });
    await expect(rejectArticle("a", "", OTHER)).rejects.toThrow("değiştirildi");
    await rejectArticle("a", "", NOW.toISOString());
    expect(store.get("articles/a")!.status).toBe("rejected");
  });
});

function NOW_TS() {
  return Timestamp.fromDate(NOW);
}
