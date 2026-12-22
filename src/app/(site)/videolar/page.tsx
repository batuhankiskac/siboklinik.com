import type { CSSProperties } from "react";
import ExternalLink from "@/components/ExternalLink";
import PublicContentList from "@/components/PublicContentList";
import VideoCard from "@/components/VideoCard";
import { getVideos } from "@/lib/content";
import { pageMetadata } from "@/lib/metadata";
import contactData from "@/data/contact.json";
import styles from "./page.module.css";

export const metadata = pageMetadata({
  title: "Videolar",
  description: "SIBO, sindirim sorunları ve bağırsak sağlığı üzerine Prof. Dr. Muharrem Kıskaç'ın videoları.",
  path: "/videolar",
});

export default function VideosPage() {
  return (
    <main id="main-content" className={styles.page}>
      <header className={styles.header}>
        <p className={styles.eyebrow} data-enter style={{ "--i": 0 } as CSSProperties}>
          Rehber
        </p>
        <h1 className={styles.title} data-enter style={{ "--i": 1 } as CSSProperties}>
          Videolar
        </h1>
      </header>
      <div className={styles.body}>
        <PublicContentList
          load={getVideos}
          emptyText={
            <>
              Videolarımız çok yakında burada olacak. O zamana kadar{" "}
              <ExternalLink href={contactData.social.youtube}>
                YouTube kanalımıza
              </ExternalLink>{" "}
              göz atabilirsiniz.
            </>
          }
          renderItem={(video) => <VideoCard video={video} />}
        />
      </div>
    </main>
  );
}
