import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { formatDate } from "@/lib/format";
import {
  allowedImageSrc,
  citationParts,
  cleanCitation,
  contentUrlTransform,
  EXTERNAL_LINK,
  sitePath,
} from "@/lib/markdown-media";
import { sisterLinks } from "@/lib/sister-links";
import { jsonLd } from "@/lib/schema";
import ContactActions from "./ContactActions";
import ExternalLink from "./ExternalLink";
import styles from "./ContentDetail.module.css";

interface ContentDetailProps {
  backHref: string;
  backLabel: string;
  // Başlığın üstündeki kısa etiket (ör. "Belirti", "Makale").
  eyebrow?: string;
  title: string;
  imageUrl?: string | null;
  imageAlt?: string;
  date?: string | null;
  markdown: string;
  citations?: string[];
  // Sayfaya özel JSON-LD (bkz. lib/schema.ts articleSchema).
  schema?: object;
  // Makale altında gösterilen bağlamsal iç bağlantılar (ilgili makaleler).
  related?: { href: string; title: string }[];
  // Makalenin konusuna ait hizmet sayfası (data/service-links.ts).
  service?: { href: string; title: string } | null;
  // Service page: links to other service pages.
  moreServices?: { href: string; title: string }[];
  // Hizmet sayfası: başlık altında hızlı arama/WhatsApp satırı gösterilir ve
  // WhatsApp mesajına hizmet adı eklenir.
  isService?: boolean;
  // Makale gövdesinde kardeş sitelerin konusu geçtiği yerde o siteye bağlanır.
  linkSisters?: boolean;
}

export default function ContentDetail({
  backHref,
  backLabel,
  eyebrow,
  title,
  imageUrl,
  imageAlt = "",
  date,
  markdown,
  citations = [],
  schema,
  related = [],
  service = null,
  moreServices = [],
  isService = false,
  linkSisters = false,
}: ContentDetailProps) {
  return (
    <main id="main-content" className={styles.page}>
      {schema && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd(schema) }}
        />
      )}
      <article>
        <header className={styles.header}>
          <Link prefetch={false} href={backHref} className={styles.backLink}>
            ← {backLabel}
          </Link>
          {eyebrow && (
            <p className={styles.eyebrow} data-enter>
              {eyebrow}
            </p>
          )}
          <h1
            className={styles.title}
            data-enter
            style={{ "--i": 1 } as CSSProperties}
          >
            {title}
          </h1>
          {date && (
            <time
              dateTime={date}
              className={styles.date}
              data-enter
              style={{ "--i": 2 } as CSSProperties}
            >
              {formatDate(date)}
            </time>
          )}
          {isService && (
            <div
              className={styles.contactRow}
              data-enter
              style={{ "--i": 3 } as CSSProperties}
            >
              <ContactActions topic={title} />
            </div>
          )}
        </header>

        {imageUrl && (
          <div className={styles.hero} data-reveal="mask">
            <Image
              src={imageUrl}
              alt={imageAlt}
              fill
              preload
              sizes="(max-width: 1240px) 100vw, 1240px"
              className={styles.image}
            />
          </div>
        )}

        <div className={styles.narrow}>
          <div className={styles.content}>
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              rehypePlugins={linkSisters ? [sisterLinks()] : []}
              urlTransform={contentUrlTransform}
              components={{
                // Sayfa başlığı zaten h1 olduğundan içerikteki h1'ler h2'ye indirilir.
                h1: ({ node, ...props }) => {
                  void node;
                  return <h2 {...props} />;
                },
                // react-markdown'ın verdiği `node` DOM'a aktarılmaz.
                a: ({ node, href, children, ...props }) => {
                  void node;
                  // Kardeş site bağlantısı: aynı sahip, normal rel, aynı sekme.
                  if ("data-sister-link" in props) {
                    return (
                      <a href={href} {...props}>
                        {children}
                      </a>
                    );
                  }
                  // Sitenin kendi alan adına verilen tam adresler iç bağlantıdır.
                  const internal = href ? sitePath(href) : null;
                  if (internal) {
                    return (
                      <Link prefetch={false} href={internal} {...props}>
                        {children}
                      </Link>
                    );
                  }
                  if (href && EXTERNAL_LINK.test(href)) {
                    return (
                      <ExternalLink href={href} {...props}>
                        {children}
                      </ExternalLink>
                    );
                  }
                  return (
                    <a href={href} {...props}>
                      {children}
                    </a>
                  );
                },
                // Tablolar yatay kaydırılabilir bir sarmalayıcıda gösterilir.
                table: ({ node, ...props }) => {
                  void node;
                  return (
                    <div className={styles.tableWrap}>
                      <table {...props} />
                    </div>
                  );
                },
                // Görseller tembel yüklenir ve yalnız izinli Storage adreslerinden
                // gösterilir; diğer kaynaklar hiç render edilmez.
                img: ({ node, src, alt }) => {
                  void node;
                  const safeSrc =
                    typeof src === "string" ? allowedImageSrc(src) : null;
                  if (!safeSrc) return null;
                  return (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={safeSrc}
                      alt={alt ?? ""}
                      loading="lazy"
                      decoding="async"
                    />
                  );
                },
              }}
            >
              {markdown}
            </ReactMarkdown>
          </div>

          {citations.length > 0 && (
            <section
              className={styles.citationsSection}
              aria-labelledby="sources"
              data-reveal
            >
              <h2 id="sources" className={styles.citationsTitle}>
                Kaynakça
              </h2>
              <ol className={styles.citationsList}>
                {citations.map((citation, index) => (
                  <li
                    key={`${citation}-${index}`}
                    className={styles.citationItem}
                  >
                    {citationParts(cleanCitation(citation)).map((part, partIndex) =>
                      EXTERNAL_LINK.test(part) ? (
                        <ExternalLink key={`${part}-${partIndex}`} href={part}>
                          {part}
                        </ExternalLink>
                      ) : (
                        <span key={`${part}-${partIndex}`}>{part}</span>
                      ),
                    )}
                  </li>
                ))}
              </ol>
            </section>
          )}

          {service && (
            <aside className={styles.serviceBox} aria-labelledby="related-service">
              <h2 id="related-service" className={styles.citationsTitle}>
                İlgili hizmet
              </h2>
              <p>
                Bu konudaki değerlendirme ve uygulama süreci hakkında bilgi için:{" "}
                <Link prefetch={false} href={service.href}>{service.title}</Link>
              </p>
            </aside>
          )}
          {related.length > 0 && (
            <nav className={styles.related} aria-labelledby="related-articles">
              <h2 id="related-articles" className={styles.citationsTitle}>
                İlgili Makaleler
              </h2>
              <ul className={styles.relatedList}>
                {related.map((item) => (
                  <li key={item.href}>
                    <Link prefetch={false} href={item.href}>{item.title}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          {moreServices.length > 0 && (
            <nav className={styles.related} aria-labelledby="more-services">
              <h2 id="more-services" className={styles.citationsTitle}>
                Diğer hizmetler
              </h2>
              <ul className={styles.relatedList}>
                {moreServices.map((item) => (
                  <li key={item.href}>
                    <Link prefetch={false} href={item.href}>{item.title}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          <section className={styles.contactBlock} aria-labelledby="contact-block">
            <h2 id="contact-block" className={styles.citationsTitle}>
              Randevu ve bilgi için
            </h2>
            <p>Randevu ile hasta kabul edilir.</p>
            <ContactActions topic={isService ? title : undefined} />
          </section>

          <div className={styles.end}>
            <Link prefetch={false} href={backHref} className={styles.endLink}>
              ← {backLabel}
            </Link>
          </div>
        </div>
      </article>
    </main>
  );
}
