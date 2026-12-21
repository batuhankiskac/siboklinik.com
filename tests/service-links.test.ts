import { describe, expect, it } from "vitest";
import { serviceLinkFor as linkFor } from "@/data/service-links";
import { servicePath } from "@/lib/services";
import { services } from "@/lib/static-content";

const live = new Set(services.map(servicePath));
const serviceLinkFor = (topic: { title: string }) => linkFor(topic, live)!;

describe("makale → hizmet bağlantısı", () => {
  it("her makale sitenin bir sayfasına bağlanır", () => {
    const link = serviceLinkFor({ title: "TAMAMEN İLGİSİZ BAŞLIK" });
    expect(link.href.startsWith("/")).toBe(true);
    expect(link.title.length).toBeGreaterThan(3);
  });

  it("konuya göre doğru hizmet seçilir", () => {
    expect(serviceLinkFor({ title: "SIBO Nefes Testi Nasıl Yapılır?" }).href).toBe("/hizmetler/sibo-nefes-testi");
    expect(serviceLinkFor({ title: "Düşük FODMAP Diyeti" }).href).toBe("/hizmetler/eliminasyon-diyeti");
    expect(serviceLinkFor({ title: "SIBO Nedir?" }).href).toBe("/hizmetler/klinik-degerlendirme");
  });
});
