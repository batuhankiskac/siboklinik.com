import "server-only";

import { assertDocumentId, FormError, isValidDocumentId } from "./validation";
import { getAdminDb } from "./firebase-admin";
import {
  newestFirst,
  toArticle,
  toArticleSummary,
  toService,
  toVideo,
} from "./normalize";
import type { Article, ArticleSummary, Service, Video } from "@/types/content";

// Uncached, unfiltered reads for the admin panel: pending/rejected/scheduled
// articles must be visible here regardless of public visibility rules, and an
// edit form filled from a stale cache entry would overwrite newer content.
const TIMEOUT_MS = 8000;

const SUMMARY_FIELDS = [
  "title",
  "summary",
  "imageUrl",
  "image",
  "createdAt",
  "updatedAt",
  "status",
  "publishAt",
  "reviewNote",
];

function collection(name: "articles" | "services" | "videos") {
  const db = getAdminDb();
  if (!db) throw new FormError("Firebase Admin veritabanı yapılandırması eksik.");
  return db.collection(name);
}

const articles = () => collection("articles");

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Firestore isteği zaman aşımına uğradı: ${label}`)),
      TIMEOUT_MS,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export async function listAllArticles(): Promise<ArticleSummary[]> {
  const snap = await withTimeout(
    articles()
      .select(...SUMMARY_FIELDS)
      .get(),
    "articles",
  );
  return newestFirst(snap.docs.map((d) => toArticleSummary(d.id, d.data())));
}

export async function getArticleForAdmin(id: string): Promise<Article | null> {
  let docId: string;
  try {
    docId = assertDocumentId(id);
  } catch {
    // Malformed URL id: let the page render notFound() like before.
    return null;
  }
  const doc = await withTimeout(articles().doc(docId).get(), `articles/${docId}`);
  const data = doc.data();
  return data ? toArticle(doc.id, data) : null;
}

export async function listPendingArticles(): Promise<Article[]> {
  const snap = await withTimeout(
    articles().where("status", "==", "pending").get(),
    "articles pending",
  );
  return newestFirst(snap.docs.map((d) => toArticle(d.id, d.data())));
}

// Sorted in memory to avoid needing a composite index.
export async function listScheduledArticles(): Promise<ArticleSummary[]> {
  const snap = await withTimeout(
    articles().where("status", "==", "scheduled").get(),
    "articles scheduled",
  );
  return snap.docs
    .map((d) => toArticleSummary(d.id, d.data()))
    .sort((a, b) => {
      const at = a.publishAt ? Date.parse(a.publishAt) : Infinity;
      const bt = b.publishAt ? Date.parse(b.publishAt) : Infinity;
      return at - bt;
    });
}

export async function countPending(): Promise<number> {
  const snap = await withTimeout(
    articles().where("status", "==", "pending").count().get(),
    "articles pending count",
  );
  return snap.data().count;
}

// Only stored documents: the static fallback list cannot be edited.
export async function listStoredServices(): Promise<Service[]> {
  const snap = await withTimeout(collection("services").get(), "services");
  return newestFirst(snap.docs.map((d) => toService(d.id, d.data())));
}

export async function getServiceForAdmin(id: string): Promise<Service | null> {
  if (!isValidDocumentId(id)) return null;
  const doc = await withTimeout(
    collection("services").doc(id).get(),
    `services/${id}`,
  );
  const data = doc.data();
  return data ? toService(doc.id, data) : null;
}

export async function listStoredVideos(): Promise<Video[]> {
  const snap = await withTimeout(collection("videos").get(), "videos");
  return newestFirst(
    snap.docs
      .map((d) => toVideo(d.id, d.data()))
      .filter((video): video is Video => video !== null),
  );
}
