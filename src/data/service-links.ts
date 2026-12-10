// Article -> the site's own service/topic page (first matching rule wins,
// otherwise the fallback). Patterns use ASCII-folded text (see fold()).
type Topic = { title: string; keywords?: string[] };
export type ServiceLink = { href: string; title: string };

const RULES: (ServiceLink & { pattern: RegExp })[] = [
  { pattern: /nefes testi|hidrojen|metan|laktuloz|glukoz testi|\btest/, href: "/hizmetler/sibo-nefes-testi", title: "SIBO Nefes Testi" },
  { pattern: /probiyotik|prebiyotik|mikrobiyota|flora/, href: "/hizmetler/probiyotik-destegi", title: "Probiyotik Desteği" },
  { pattern: /diyet|fodmap|beslenme|besin|yemek|gida/, href: "/hizmetler/eliminasyon-diyeti", title: "Eliminasyon Diyeti" },
  { pattern: /gecirgen|bariyer|leaky|mukoza/, href: "/hizmetler/bagirsak-bariyeri-destegi", title: "Bağırsak Bariyeri Desteği" },
  { pattern: /antibiyotik|rifaksimin|bitkisel|tedavi/, href: "/hizmetler/bitkisel-veya-medikal-tedavi", title: "Bitkisel veya Medikal Tedavi" },
  { pattern: /tahlil|kan testi|b12|demir|ferritin|vitamin/, href: "/hizmetler/kan-tahlilleri", title: "Kan Tahlilleri" },
];
const FALLBACK: ServiceLink = { href: "/hizmetler/klinik-degerlendirme", title: "Klinik Değerlendirme" };

// ASCII-folded lowercase text so "SIBO", "SİBO" and slugs all match.
function fold(topic: Topic): string {
  return [topic.title, ...(topic.keywords ?? [])]
    .join(" ")
    .replace(/[İIı]/g, "i")
    .toLocaleLowerCase("tr-TR")
    .replace(/[çğöşüâîû]/g, (ch) => "cgosuaiu"["çğöşüâîû".indexOf(ch)])
    .replace(/[^a-z0-9]+/g, " ");
}

export function serviceLinkFor(topic: Topic): ServiceLink {
  const text = fold(topic);
  const rule = RULES.find((candidate) => candidate.pattern.test(text));
  return rule ? { href: rule.href, title: rule.title } : FALLBACK;
}
