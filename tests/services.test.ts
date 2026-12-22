import { describe, expect, it } from "vitest";
import seedServices from "../scripts/seed/services.json";
import {
  createFields,
  loadServices,
  UPDATE_FIELDS,
  updateFields,
} from "../scripts/seed/seed-services.mjs";
import { toService } from "@/lib/normalize";
import {
  pickServices,
  resolveService,
  servicePath,
  withSlugs,
} from "@/lib/services";
import { services as staticServices } from "@/lib/static-content";
import { serviceLinkFor as linkFor } from "@/data/service-links";
import type { Service } from "@/types/content";

// Treats every rule target as live, so the rules themselves are checked.
const anyPath = { has: () => true } as unknown as ReadonlySet<string>;
const serviceLinkFor = (topic: { title: string }) => linkFor(topic, anyPath)!;

// Public URLs that existed before services moved to Firestore.
const LEGACY_IDS = [
  "bagirsak-bariyeri-destegi",
  "bitkisel-veya-medikal-tedavi",
  "eliminasyon-diyeti",
  "kan-tahlilleri",
  "klinik-degerlendirme",
  "probiyotik-destegi",
  "sibo-nefes-testi",
];

const service = (overrides: Partial<Service>): Service => ({
  id: "x",
  title: "Başlık",
  description: "Açıklama",
  slug: null,
  imageUrl: null,
  createdAt: "2026-10-26T18:19:20.025Z",
  updatedAt: null,
  ...overrides,
});

describe("hizmet okuma ve yedek liste", () => {
  it("Firestore boşsa veya okunamazsa sabit listeye düşer", () => {
    expect(pickServices([], staticServices)).toHaveLength(staticServices.length);
    expect(pickServices(null, staticServices)).toHaveLength(staticServices.length);
  });

  it("Firestore'da hizmet varsa yalnız onları kullanır", () => {
    const stored = [service({ id: "abc", title: "Yeni Hizmet" })];
    const result = pickServices(stored, staticServices);
    expect(result.map((item) => item.slug)).toEqual(["yeni-hizmet"]);
  });

  it("saklanan slug başlıktan önce gelir", () => {
    const [item] = withSlugs([service({ id: "doc1", title: "Değişen Başlık", slug: "eski-adres" })]);
    expect(servicePath(item)).toBe("/hizmetler/eski-adres");
  });

  it("slug ile çözer, farklı Firestore kimliğini slug adresine yönlendirir", () => {
    const list = withSlugs([service({ id: "AbC123", title: "Histamin İntoleransı" })]);
    expect(resolveService(list, "histamin-intoleransi")).toMatchObject({ redirectTo: null });
    expect(resolveService(list, "AbC123")?.redirectTo).toBe("/hizmetler/histamin-intoleransi");
    expect(resolveService(list, "yok")).toBeNull();
  });

  it("eski /hizmetler/<id> adresleri yönlendirmesiz çalışır (yedek ve seed)", () => {
    for (const list of [pickServices(null, staticServices), withSlugs(loadServices().map((entry) => service(entry)))]) {
      for (const id of LEGACY_IDS) {
        const resolved = resolveService(list, id);
        expect(resolved?.service.id, id).toBe(id);
        expect(resolved?.redirectTo, id).toBeNull();
      }
    }
  });

  it("toService Firestore belgesini çevirir", () => {
    const result = toService("sibo-tedavisi", {
      title: "SIBO Tedavisi",
      description: "Metin",
      slug: "sibo-tedavisi",
      imageUrl: null,
      createdAt: { toDate: () => new Date("2026-12-13T10:59:00.000Z") },
    });
    expect(result).toEqual({
      id: "sibo-tedavisi",
      title: "SIBO Tedavisi",
      description: "Metin",
      slug: "sibo-tedavisi",
      imageUrl: null,
      createdAt: "2026-12-13T10:59:00.000Z",
      updatedAt: null,
    });
  });
});

describe("hizmet seed dosyası", () => {
  const seed = loadServices();

  it("sabit yedek liste ile aynı içeriktedir", () => {
    expect(staticServices.map(({ id, title, description, slug }) => ({ id, title, description, slug })))
      .toEqual(seedServices.map(({ id, title, description, slug }) => ({ id, title, description, slug })));
  });

  it("eski 7 hizmeti aynı kimlik ve oluşturma tarihiyle içerir", () => {
    for (const id of LEGACY_IDS) {
      const item = seed.find((entry) => entry.id === id);
      expect(item, id).toBeDefined();
      // Nefes testi listenin başında görünsün diye daha yeni bir tarih taşır.
      expect(item?.createdAt).toBe(
        id === "sibo-nefes-testi" ? "2026-12-13T11:00:00.000Z" : "2026-10-26T18:19:20.025Z",
      );
    }
  });

  it("her kimlik başlığın slug'ıdır ve benzersizdir", () => {
    expect(new Set(seed.map((item) => item.id)).size).toBe(seed.length);
    for (const item of withSlugs(seed.map((entry) => service(entry)))) {
      expect(item.slug).toBe(item.id);
    }
  });

  it("yeni hizmetler kaynakça ve hekim değerlendirmesi notu içerir", () => {
    for (const item of seed.filter((entry) => !LEGACY_IDS.includes(entry.id))) {
      expect(item.description, item.id).toContain("## Kaynaklar");
      expect(item.description, item.id).toMatch(/https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d+\//);
      expect(item.description, item.id).toContain("hekim değerlendirmesinden sonra");
    }
  });

  it("Firestore alan biçimleri admin ve okuma koduyla uyumludur", () => {
    const fields = createFields(seed[0]);
    expect(Object.keys(fields).sort()).toEqual(
      ["createdAt", "description", "imagePath", "imageUrl", "slug", "title", "updatedAt"],
    );
    expect(fields.createdAt).toEqual({ timestampValue: seed[0].createdAt });
    expect(fields.imageUrl).toEqual({ nullValue: null });
    // Updates never touch createdAt or uploaded images.
    expect(Object.keys(updateFields(seed[0]))).toEqual(UPDATE_FIELDS);
    expect(UPDATE_FIELDS).not.toContain("createdAt");
    expect(UPDATE_FIELDS).not.toContain("imageUrl");
  });
});

describe("makale → yeni hizmet bağlantıları", () => {
  it("hedef hizmetlerin hepsi yedek listede bulunur", () => {
    const list = pickServices(null, staticServices);
    for (const title of ["SIFO Nedir?", "Histamin İntoleransı", "SIBO Nefes Testi", "Düşük FODMAP Diyeti"]) {
      const href = serviceLinkFor({ title }).href;
      expect(resolveService(list, href.replace("/hizmetler/", "")), href).not.toBeNull();
    }
  });

  it("SIFO ve histamin makaleleri ilgili hizmete bağlanır", () => {
    expect(serviceLinkFor({ title: "SIFO Nedir? İnce Bağırsakta Mantar Aşırı Çoğalması" }).href).toBe(
      "/hizmetler/bagirsakta-kandida-ve-mantar-asiri-cogalmasi-sifo-degerlendirmesi",
    );
    expect(
      serviceLinkFor({ title: "Geçmeyen Şişkinlik, Beyin Sisi ve Cilt Sorunları: SIBO ve Histamin İntoleransı" }).href,
    ).toBe("/hizmetler/histamin-intoleransi-degerlendirmesi");
  });
});
