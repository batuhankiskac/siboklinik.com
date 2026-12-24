import bioData from "@/data/bio.json";
import contactData from "@/data/contact.json";
import { cleanCitation } from "@/lib/markdown-media";
import { istanbulDayKey } from "@/lib/publish-schedule";
import { SITE_URL } from "@/lib/site";

// Site genelindeki MedicalClinic düğümünün sabit kimliği (layout.tsx); makale
// sayfaları kliniği tekrar tanımlamadan bu kimliğe başvurur.
export const CLINIC_ID = `${SITE_URL}/#clinic`;

// Muayenehane saatleri: sitede görünen "Pazartesi - Cuma: 09:30 - 19:00, Cumartesi: 10:00 - 16:00"
// metniyle (contact.json workingHours) aynıdır.
export const OPENING_HOURS = [
  {
    "@type": "OpeningHoursSpecification",
    dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    opens: "09:30",
    closes: "19:00",
  },
  {
    "@type": "OpeningHoursSpecification",
    dayOfWeek: ["Saturday"],
    opens: "10:00",
    closes: "16:00",
  },
];

export const MAP_URL = contactData.mapsLink;

// Makale yazarı ve medikal gözden geçiren hekim.
const PHYSICIAN = {
  "@type": "Person",
  name: bioData.name,
  honorificPrefix: bioData.title,
  jobTitle: "İç Hastalıkları Uzmanı",
  sameAs: ["https://profdrmuharremkiskac.com/hakkinda"],
};

type Crumb = { name: string; path: string };

function breadcrumb(crumbs: Crumb[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: `${SITE_URL}${crumb.path}`,
    })),
  };
}

type ArticleSchemaOptions = {
  path: string;
  title: string;
  description: string;
  imageUrl: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  publishedAt?: string | null;
  citations?: string[];
};

// Makale detay sayfası için tıbbi web sayfası, Article ve gezinme yolu düğümleri.
export function articleSchema({
  path,
  title,
  description,
  imageUrl,
  createdAt,
  updatedAt,
  publishedAt,
  citations = [],
}: ArticleSchemaOptions) {
  const url = `${SITE_URL}${path}`;
  const modified = updatedAt ?? createdAt;
  const published = publishedAt ?? createdAt;
  // Search engines reject a modification date before the publication date.
  const dateModified =
    modified && published && published > modified ? published : modified;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "MedicalWebPage",
        "@id": `${url}#webpage`,
        url,
        name: title,
        description,
        inLanguage: "tr-TR",
        reviewedBy: PHYSICIAN,
        ...(modified ? { lastReviewed: istanbulDayKey(new Date(modified)) } : {}),
        ...(imageUrl ? { primaryImageOfPage: imageUrl } : {}),
        breadcrumb: breadcrumb([
          { name: "Ana Sayfa", path: "" },
          { name: "Makaleler", path: "/makaleler" },
          { name: title, path },
        ]),
      },
      {
        "@type": "Article",
        headline: title,
        description,
        mainEntityOfPage: { "@id": `${url}#webpage` },
        author: PHYSICIAN,
        publisher: { "@id": CLINIC_ID },
        inLanguage: "tr-TR",
        ...(imageUrl ? { image: imageUrl } : {}),
        ...(published ? { datePublished: published } : {}),
        ...(dateModified ? { dateModified } : {}),
        ...(citations.length > 0 ? { citation: citations.map(cleanCitation) } : {}),
      },
    ],
  };
}

export { articleSchema as detailSchema };

type ServiceSchemaOptions = {
  path: string;
  title: string;
  description: string;
  imageUrl: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

// Hizmet detay sayfası: tıbbi web sayfası ve gezinme yolu. Hizmetler test,
// değerlendirme ve tedavi yaklaşımlarını birlikte içerdiği için tek bir
// MedicalTherapy/MedicalTest türüne zorlanmaz; sayfa kliniğe bağlanır.
export function serviceSchema({
  path,
  title,
  description,
  imageUrl,
  createdAt,
  updatedAt,
}: ServiceSchemaOptions) {
  const url = `${SITE_URL}${path}`;
  const modified = updatedAt ?? createdAt;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "MedicalWebPage",
        "@id": `${url}#webpage`,
        url,
        name: title,
        description,
        inLanguage: "tr-TR",
        publisher: { "@id": CLINIC_ID },
        reviewedBy: PHYSICIAN,
        ...(modified ? { lastReviewed: istanbulDayKey(new Date(modified)) } : {}),
        ...(imageUrl ? { primaryImageOfPage: imageUrl } : {}),
        breadcrumb: breadcrumb([
          { name: "Ana Sayfa", path: "" },
          { name: "Hizmetler", path: "/hizmetler" },
          { name: title, path },
        ]),
      },
    ],
  };
}

// Hizmetler liste sayfası: CollectionPage, gezinme yolu ve hizmet listesi
// (ItemList).
export function servicesIndexSchema({
  path,
  title,
  description,
  items,
}: {
  path: string;
  title: string;
  description: string;
  items: { name: string; path: string }[];
}) {
  const url = `${SITE_URL}${path}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${url}#webpage`,
        url,
        name: title,
        description,
        inLanguage: "tr-TR",
        publisher: { "@id": CLINIC_ID },
        breadcrumb: breadcrumb([
          { name: "Ana Sayfa", path: "" },
          { name: "Hizmetler", path },
        ]),
        mainEntity: {
          "@type": "ItemList",
          itemListElement: items.map((item, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: item.name,
            url: `${SITE_URL}${item.path}`,
          })),
        },
      },
    ],
  };
}

// JSON-LD betiğine gömülecek metin; içerikten gelen "<" betiği kapatamasın.
export function jsonLd(data: object): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
