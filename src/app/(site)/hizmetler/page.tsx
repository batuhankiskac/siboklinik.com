import type { CSSProperties } from "react";
import PublicContentList from "@/components/PublicContentList";
import ServiceCard from "@/components/ServiceCard";
import { getServices, servicePath } from "@/lib/content";
import { pageMetadata } from "@/lib/metadata";
import { jsonLd, servicesIndexSchema } from "@/lib/schema";
import styles from "./page.module.css";

const TITLE = "SIBO Tanı ve Tedavi Hizmetleri";
const DESCRIPTION =
  "SIBO nefes testi, metan baskın aşırı çoğalma, IBS ve histamin intoleransı değerlendirmesi ve tedavi yaklaşımları hakkında bilgiler.";

export const metadata = pageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/hizmetler",
});

// Hizmetler admin panelinden yönetilir (Firestore `services`); koleksiyon boş
// veya okunamazsa src/data/hizmetler.json gösterilir.
async function ServicesSchema() {
  const services = await getServices();
  const schema = servicesIndexSchema({
    path: "/hizmetler",
    title: TITLE,
    description: DESCRIPTION,
    items: services.map((service) => ({
      name: service.title,
      path: servicePath(service),
    })),
  });
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: jsonLd(schema) }}
    />
  );
}

// Suspense veya loading.tsx kullanılmaz: sayfa önceden üretildiği için bekleme
// olmaz, ama liste gizli bir öğeye yazılır ve JavaScript olmadan görünmezdi.
// loading.tsx ayrıca detay sayfalarında 404 durum kodunu engeller.
export default function ServicesPage() {
  return (
    <main id="main-content" className={styles.page}>
      <ServicesSchema />
      <header className={styles.header}>
        <p className={styles.eyebrow} data-enter style={{ "--i": 0 } as CSSProperties}>
          Hizmetler
        </p>
        <h1 className={styles.title} data-enter style={{ "--i": 1 } as CSSProperties}>
          {TITLE}
        </h1>
        <p className={styles.lead} data-enter style={{ "--i": 2 } as CSSProperties}>
          Tanı yöntemleri, ilişkili durumların değerlendirilmesi ve tedavi
          yaklaşımları; uygulanacak yaklaşım hekim değerlendirmesiyle kişinin
          durumuna göre belirlenir.
        </p>
      </header>

      <section aria-label="Hizmet listesi" className={styles.body}>
        <PublicContentList
          load={getServices}
          emptyText="Hizmet bilgileri yakında eklenecektir."
          renderItem={(service) => <ServiceCard service={service} />}
        />
      </section>
    </main>
  );
}
