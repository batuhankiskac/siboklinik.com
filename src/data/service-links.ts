// Article -> the site's own service/topic page (first matching rule wins,
// otherwise the fallback). Patterns use ASCII-folded text (see fold()).
type Topic = { title: string; keywords?: string[] };
export type ServiceLink = { href: string; title: string };

const RULES: (ServiceLink & { pattern: RegExp })[] = [
  { pattern: /\bsifo\b|kandida|candida|mantar/, href: "/hizmetler/bagirsakta-kandida-ve-mantar-asiri-cogalmasi-sifo-degerlendirmesi", title: "Bağırsakta Kandida ve Mantar Aşırı Çoğalması (SIFO) Değerlendirmesi" },
  { pattern: /histamin/, href: "/hizmetler/histamin-intoleransi-degerlendirmesi", title: "Histamin İntoleransı Değerlendirmesi" },
  { pattern: /metan baskin|\bimo\b|metanojen/, href: "/hizmetler/metan-baskin-asiri-cogalma-imo-degerlendirmesi", title: "Metan Baskın Aşırı Çoğalma (IMO) Değerlendirmesi" },
  { pattern: /nefes testi|hidrojen|metan|laktuloz|glukoz testi|\btest/, href: "/hizmetler/sibo-nefes-testi", title: "SIBO Nefes Testi" },
  { pattern: /probiyotik|prebiyotik|mikrobiyota|flora/, href: "/hizmetler/probiyotik-destegi", title: "Probiyotik Desteği" },
  { pattern: /diyet|fodmap|beslenme|besin|yemek|gida/, href: "/hizmetler/eliminasyon-diyeti", title: "Eliminasyon Diyeti" },
  { pattern: /gecirgen|bariyer|leaky|mukoza/, href: "/hizmetler/bagirsak-bariyeri-destegi", title: "Bağırsak Bariyeri Desteği" },
  { pattern: /antibiyotik|rifaksimin|bitkisel|tedavi/, href: "/hizmetler/bitkisel-veya-medikal-tedavi", title: "Bitkisel veya Medikal Tedavi" },
  { pattern: /tahlil|kan testi|b12|demir|ferritin|vitamin/, href: "/hizmetler/kan-tahlilleri", title: "Kan Tahlilleri" },
  { pattern: /irritabl|\bibs\b/, href: "/hizmetler/irritabl-bagirsak-sendromu-ibs-tani-ve-tedavisi", title: "İrritabl Bağırsak Sendromu (IBS) Tanı ve Tedavisi" },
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

// `available` holds the live service paths: services are managed in the admin
// panel, so a page named in RULES can be deleted. null means no page to link to.
export function serviceLinkFor(
  topic: Topic,
  available: ReadonlySet<string>,
): ServiceLink | null {
  const text = fold(topic);
  const rule = RULES.find(
    ({ pattern, href }) => available.has(href) && pattern.test(text),
  );
  if (rule) return { href: rule.href, title: rule.title };
  return available.has(FALLBACK.href) ? FALLBACK : null;
}
