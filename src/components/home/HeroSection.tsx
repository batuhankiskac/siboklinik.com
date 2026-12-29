import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import ArrowIcon from "@/components/ArrowIcon";
import contactData from "@/data/contact.json";
import { telHref, whatsappHref } from "@/lib/contact-links";
import buttonStyles from "@/styles/button.module.css";
import type { HomeSection } from "./types";
import styles from "./HeroSection.module.css";

type HeroSectionProps = {
  section: HomeSection;
  // Eski hero görsel alt metni; portre artık doctorName ile etiketlenir.
  imageAlt?: string;
  // site.json brand.shortDescription ve brand.doctorName.
  eyebrow: string;
  doctorName: string;
};

// Başlığın son iki kelimesi limon vurgusu alır ("Hayat Kalitenizdir").
function splitTitle(title: string): { head: string; mark: string } {
  const words = title.trim().split(/\s+/);
  if (words.length <= 2) return { head: "", mark: title.trim() };
  return {
    head: `${words.slice(0, -2).join(" ")} `,
    mark: words.slice(-2).join(" "),
  };
}

function PhoneIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
    </svg>
  );
}

const { addressLocality, addressRegion } = contactData.addressParts;

const enter = (i: number) => ({ "--i": i }) as CSSProperties;

export default function HeroSection({
  section,
  eyebrow,
  doctorName,
}: HeroSectionProps) {
  // Mevcut hero bağlantıları (randevu sayfası, SIBO bilgisi) düşük vurgulu kalır.
  const textCtas = section.ctas ?? [];
  const title = splitTitle(section.title);

  return (
    <section id={section.id} className={styles.hero}>
      <div className={styles.grid}>
        <div className={styles.copy}>
          <p className={styles.eyebrow} data-enter style={enter(0)}>
            {eyebrow}
          </p>
          <h1 className={styles.title} data-enter style={enter(1)}>
            {title.head}
            <span className={styles.mark}>{title.mark}</span>
          </h1>
          {section.subtitle && (
            <p className={styles.subtitle} data-enter style={enter(2)}>
              {section.subtitle}
            </p>
          )}
          <div className={styles.actions} data-enter style={enter(3)}>
            <a href={telHref} className={styles.primary}>
              <PhoneIcon />
              Hemen Ara · {contactData.phone}
            </a>
            <a
              href={whatsappHref()}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.secondary}
            >
              WhatsApp&apos;tan Yazın
              <span className="sr-only"> (yeni sekmede açılır)</span>
            </a>
            {textCtas.map((cta) => (
              <Link prefetch={false} key={cta.href} href={cta.href} className={styles.textCta}>
                {cta.label}
                <ArrowIcon className={buttonStyles.icon} />
              </Link>
            ))}
          </div>
          <p className={styles.note} data-enter style={enter(3)}>
            {addressLocality}, {addressRegion} · Randevu ile hasta kabul edilir.
          </p>
        </div>

        <div className={styles.media}>
          {/* Hero LCP görseli: preload ile <head> içinde erken istenir (Next 16: priority kullanımdan kalktı). */}
          <div className={styles.frame} data-enter="mask" style={enter(2)}>
            <Image
              src="/images/doctor.jpg"
              alt={doctorName}
              fill
              preload
              sizes="(max-width: 520px) 90vw, 448px"
              className={styles.image}
            />
          </div>
          <div className={styles.chip} data-enter="fade" style={enter(4)}>
            <span className={styles.pulse} aria-hidden="true" />
            <span>
              <span className={styles.chipName}>{doctorName}</span>
              <span className={styles.chipRole}>İç Hastalıkları Uzmanı</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
