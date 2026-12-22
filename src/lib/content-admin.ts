import {
  FieldValue,
  type CollectionReference,
  type DocumentData,
  type Transaction,
} from "firebase-admin/firestore";
import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import type { ContentCollectionConfig } from "./content-collections";
import { getAdminDb } from "./firebase-admin";
import { isPublic } from "./article-status";
import { isoDate, toArticleSummary } from "./normalize";
import { assignSlugs, baseSlug, isValidSlug, slugify } from "./slug";
import { deleteImage, uploadImage, type UploadedImage } from "./uploads";
import {
  assertDocumentId,
  FormError,
  validateImageFile,
} from "./validation";

export type FormState = { error?: string };

function selectedFile(formData: FormData): File | null {
  const value = formData.get("image");
  if (!(value instanceof File)) return null;
  // Without a choice an empty file without an image type arrives. A chosen empty
  // image is kept, so that validateImageFile reports it.
  return value.size > 0 || value.type.startsWith("image/") ? value : null;
}

function database() {
  const db = getAdminDb();
  if (!db) throw new FormError("Firebase Admin veritabanı yapılandırması eksik.");
  return db;
}

function currentImage(data: DocumentData) {
  return {
    imageUrl:
      typeof data.imageUrl === "string"
        ? data.imageUrl
        : typeof data.image === "string"
          ? data.image
          : null,
    imagePath: typeof data.imagePath === "string" ? data.imagePath : null,
  };
}

// Removes an image a document no longer uses. A revised article can carry over
// the image of the article it revises, so a file another document still shows
// is kept; the document itself may still hold the address in its old `image`
// field and does not count. If that cannot be checked, an orphaned file is the safer outcome.
async function deleteUnusedImage(
  collectionRef: CollectionReference,
  docId: string | null,
  image: ReturnType<typeof currentImage>,
): Promise<void> {
  if (image.imageUrl) {
    try {
      // Old documents keep the address in `image` (see normalize.ts).
      for (const field of ["imageUrl", "image"]) {
        const sharing = await collectionRef
          .where(field, "==", image.imageUrl)
          .limit(2)
          .get();
        if (sharing.docs.some((other) => other.id !== docId)) return;
      }
    } catch (error) {
      console.error("Görselin kullanımı denetlenemedi, silinmedi:", error);
      return;
    }
  }
  await deleteImage(image.imageUrl, image.imagePath);
}

// Documents sharing a base slug are numbered at read time (slug, slug-2, ...),
// so deleting one would renumber the others and break their indexed URLs.
// Returns the current public slug of every document that would move.
async function slugsMovedByDelete(
  transaction: Transaction,
  collectionRef: CollectionReference,
  deletedId: string,
): Promise<{ id: string; slug: string }[]> {
  const snapshot = await transaction.get(
    collectionRef.select("title", "slug", "status", "publishAt", "createdAt"),
  );
  const now = new Date();
  const visible = snapshot.docs
    .map((document) => toArticleSummary(document.id, document.data()))
    .filter((item) => isPublic(item, now));
  const before = assignSlugs(visible);
  let remaining = visible.filter((item) => item.id !== deletedId);
  const moved: { id: string; slug: string }[] = [];
  // Storing one slug can free the base slug it hid behind and move yet another
  // document, so this repeats until every URL stays where it was.
  for (;;) {
    const after = assignSlugs(remaining);
    const next = remaining.filter((item) => after.get(item.id) !== before.get(item.id));
    if (next.length === 0) return moved;
    const frozen = new Map(next.map(({ id }) => [id, before.get(id)!]));
    if ([...frozen.keys()].every((id) => moved.some((item) => item.id === id))) return moved;
    moved.push(...[...frozen].map(([id, slug]) => ({ id, slug })));
    remaining = remaining.map((item) =>
      frozen.has(item.id) ? { ...item, slug: frozen.get(item.id)! } : item,
    );
  }
}

// Two people can have the same edit form open. Saving the older one would put
// back every text the other has changed, so it is refused. A repeated save that
// finds its own text is not a conflict.
function assertNotChangedMeanwhile(data: DocumentData, fields: DocumentData, formData: FormData) {
  const version = formData.get("version");
  if (typeof version !== "string" || version === (isoDate(data.updatedAt) ?? "")) return;
  const sameText = Object.entries(fields).every(
    ([key, value]) => JSON.stringify(data[key]) === JSON.stringify(value),
  );
  if (sameText) return;
  throw new FormError(
    "Bu kayıt siz düzenlerken değiştirildi. Yazdıklarınızı kopyalayın, sayfayı yenileyin ve değişikliğinizi yeni metin üzerinde yapın.",
  );
}

// Id chosen once by an open "new record" form (AdminActionForm.tsx): saving again
// after a lost answer then writes the same record instead of a second one.
function newReference(collectionRef: CollectionReference, formData: FormData) {
  const recordId = formData.get("recordId");
  return typeof recordId === "string" && /^[0-9a-f]{20}$/.test(recordId)
    ? collectionRef.doc(recordId)
    : collectionRef.doc();
}

function errorState(error: unknown): FormState {
  if (error instanceof FormError) return { error: error.message };
  console.error("Admin işlemi başarısız:", error);
  return { error: "İşlem tamamlanamadı. Lütfen tekrar deneyin." };
}

export async function saveContent(
  config: ContentCollectionConfig,
  id: string | null,
  formData: FormData,
): Promise<FormState> {
  try {
    // Tüm alanlar, görsel yüklenmeden önce doğrulanır.
    const fields = config.readFields(formData);
    const image = selectedFile(formData);
    const invalidImage = image && validateImageFile(image);
    if (invalidImage) throw new FormError(invalidImage);

    const docId = id === null ? null : assertDocumentId(id);
    const db = database();
    const collectionRef = db.collection(config.collection);

    const uploaded: UploadedImage | null = image
      ? await uploadImage(image, config.folder)
      : null;
    let replaced: ReturnType<typeof currentImage> | null = null;
    try {
      if (docId) {
        const reference = collectionRef.doc(docId);
        // Okuma ve güncelleme tek işlemde yapılır; eşzamanlı düzenlemelerde
        // gerçekten değiştirilen önceki görsel silinir.
        await db.runTransaction(async (transaction) => {
          const snapshot = await transaction.get(reference);
          if (!snapshot.exists) throw new FormError(config.notFound);
          const data = snapshot.data()!;
          assertNotChangedMeanwhile(data, fields, formData);
          const previous = currentImage(data);
          // Freeze the URL the article had before this edit (derived from the
          // previous title) the first time a slug-less doc is saved.
          const slugField =
            config.stableSlug && !isValidSlug(data.slug)
              ? {
                  slug: baseSlug({
                    id: docId,
                    title: typeof data.title === "string" ? data.title : "",
                  }),
                }
              : {};
          transaction.update(reference, {
            ...fields,
            ...slugField,
            imageUrl: uploaded?.imageUrl ?? previous.imageUrl,
            imagePath: uploaded?.imagePath ?? previous.imagePath,
            updatedAt: FieldValue.serverTimestamp(),
          });
          // Firestore runs this again when the answer to an applied commit is
          // lost; the document then already holds the new image.
          if (!uploaded || previous.imageUrl !== uploaded.imageUrl) replaced = previous;
        });
      } else {
        const slug = config.stableSlug ? slugify(String(fields.title ?? "")) : "";
        const reference = newReference(collectionRef, formData);
        try {
          await reference.set({
            ...fields,
            ...(slug ? { slug } : {}),
            imageUrl: uploaded?.imageUrl ?? null,
            imagePath: uploaded?.imagePath ?? null,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        } catch (error) {
          // The write may have been stored although its answer was lost; saving
          // again would then create a second record.
          const stored = await reference.get().catch(() => null);
          if (!stored?.exists) throw error;
        }
      }
    } catch (error) {
      // Kept when a document uses it after all (applied, but reported as failed).
      if (uploaded) await deleteUnusedImage(collectionRef, null, uploaded);
      throw error;
    }
    if (uploaded && docId && replaced) {
      await deleteUnusedImage(collectionRef, docId, replaced);
    }
  } catch (error) {
    return errorState(error);
  }

  updateTag(config.cacheTag);
  redirect(config.listPath);
}

// Silme hataları da kaydetme işlemleriyle aynı biçimde (Türkçe mesajlı FormState)
// döner; admin arayüzü bunu gösterebilir.
export async function deleteContent(
  config: ContentCollectionConfig,
  id: string,
): Promise<FormState> {
  try {
    const docId = assertDocumentId(id);
    const db = database();
    const collectionRef = db.collection(config.collection);
    const reference = collectionRef.doc(docId);
    let previous: ReturnType<typeof currentImage> | null = null;
    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(reference);
      // Also reached when this runs again after an applied delete.
      if (!snapshot.exists) return;
      const moved = config.stableSlug
        ? await slugsMovedByDelete(transaction, collectionRef, docId)
        : [];
      for (const { id: otherId, slug } of moved) {
        transaction.update(collectionRef.doc(otherId), { slug });
      }
      transaction.delete(reference);
      previous = currentImage(snapshot.data()!);
    });
    // Belge silindikten sonra etiket hemen güncellenir; görsel silme hatası
    // belgenin silinmiş olduğu gerçeğini değiştirmez.
    updateTag(config.cacheTag);
    if (previous) await deleteUnusedImage(collectionRef, docId, previous);
    return {};
  } catch (error) {
    return errorState(error);
  }
}
