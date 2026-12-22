import "server-only";

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "./firebase-admin";
import { isoDate } from "./normalize";
import { nextFreeSlot } from "./publish-schedule";
import { FormError } from "./validation";

export const REVIEW_NOTE_MAX = 1000;
export const SCHEDULE_LOCK_PATH = "_locks/articleSchedule";

function database() {
  const db = getAdminDb();
  if (!db) throw new FormError("Firebase Admin veritabanı yapılandırması eksik.");
  return db;
}

// shownVersion: updatedAt of the text the reviewer saw ("" when it had none).
function assertShownVersion(updatedAt: unknown, shownVersion?: string) {
  if (shownVersion !== undefined && (isoDate(updatedAt) ?? "") !== shownVersion) {
    throw new FormError(
      "Makale siz incelerken değiştirildi. Sayfayı yenileyip yeni metni inceleyin.",
    );
  }
}

// Approvals are serialized through a fixed lock doc that every approve
// transaction reads and writes: two concurrent approvals conflict, the loser
// retries and then sees the other's scheduled doc, so no two articles can land
// on the same Istanbul day. All reads happen before any write.
//
// Firestore runs a transaction again when the answer to its commit is lost, even
// if the commit was applied. The three functions below then meet their own result
// and must report it as success.
export async function approveArticle(
  id: string,
  now: Date = new Date(),
  shownVersion?: string,
): Promise<{ publishAt: string }> {
  const db = database();
  const articleRef = db.collection("articles").doc(id);
  const lockRef = db.doc(SCHEDULE_LOCK_PATH);

  let previousAttempt: Date | null = null;
  const slot = await db.runTransaction(async (tx) => {
    await tx.get(lockRef);
    const article = await tx.get(articleRef);
    if (!article.exists) throw new FormError("Makale bulunamadı");
    const data = article.data()!;
    if (
      previousAttempt &&
      data.status === "scheduled" &&
      isoDate(data.publishAt) === previousAttempt.toISOString()
    ) {
      return previousAttempt;
    }
    if (data.status !== "pending") {
      throw new FormError("Bu makale artık onay bekleyen durumda değil");
    }
    assertShownVersion(data.updatedAt, shownVersion);
    const scheduledSnap = await tx.get(
      db.collection("articles").where("status", "==", "scheduled"),
    );
    const scheduled: Date[] = [];
    for (const doc of scheduledSnap.docs) {
      const iso = isoDate(doc.data().publishAt);
      if (iso) scheduled.push(new Date(iso));
    }
    const chosen = nextFreeSlot({ scheduled, now });
    tx.update(articleRef, {
      status: "scheduled",
      publishAt: Timestamp.fromDate(chosen),
      approvedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.set(lockRef, { updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    previousAttempt = chosen;
    return chosen;
  });

  return { publishAt: slot.toISOString() };
}

// Rejecting never deletes the document.
export async function rejectArticle(
  id: string,
  note: string,
  shownVersion?: string,
): Promise<void> {
  const db = database();
  const ref = db.collection("articles").doc(id);
  // Browsers submit line breaks as CRLF but count them as one character.
  const trimmed = (note ?? "").replace(/\r\n?/g, "\n").trim().slice(0, REVIEW_NOTE_MAX);
  let attempted = false;
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new FormError("Makale bulunamadı");
    const data = snap.data()!;
    // Another admin's reject without this note is not the same result: only
    // articles with a note are revised.
    if (attempted && data.status === "rejected" && (data.reviewNote ?? "") === trimmed) return;
    if (data.status !== "pending") {
      throw new FormError("Bu makale artık onay bekleyen durumda değil");
    }
    assertShownVersion(data.updatedAt, shownVersion);
    tx.update(ref, {
      status: "rejected",
      reviewNote: trimmed ? trimmed : FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    attempted = true;
  });
}

// Only articles that are not yet published can be moved back to the queue.
export async function unscheduleArticle(
  id: string,
  now: Date = new Date(),
): Promise<void> {
  const db = database();
  const ref = db.collection("articles").doc(id);
  let attempted = false;
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new FormError("Makale bulunamadı");
    const data = snap.data()!;
    if (attempted && data.status === "pending") return;
    const iso = isoDate(data.publishAt);
    if (data.status !== "scheduled") {
      throw new FormError("Bu makale planlanmış durumda değil");
    }
    // A scheduled doc without a valid publishAt is never public (fail closed),
    // so it must stay recoverable; only an already-public one is refused.
    if (iso && new Date(iso).getTime() <= now.getTime()) {
      throw new FormError("Yayınlanmış makale sıraya geri alınamaz");
    }
    tx.update(ref, {
      status: "pending",
      publishAt: FieldValue.delete(),
      approvedAt: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    attempted = true;
  });
}
