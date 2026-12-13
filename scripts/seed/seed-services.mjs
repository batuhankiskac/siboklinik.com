// scripts/seed/services.json içeriğini Firestore `services` koleksiyonuna
// Firestore REST API ile yazar (upsert). Hiçbir belgeyi silmez.
//
//   ACCESS_TOKEN="$(gcloud auth print-access-token)" \
//   FIREBASE_PROJECT_ID=<proje-id> \
//   node scripts/seed/seed-services.mjs [--dry-run]
//
// Belge kimliği = services.json'daki `id`; `slug` alanı da aynı değerdir, böylece
// eski /hizmetler/<id> adresleri değişmez.
//
// Yazılan alanlar admin panelinin (src/lib/content-admin.ts saveContent) ve
// okuma tarafının (src/lib/normalize.ts toService) kullandığı alanlardır:
//   title, description, slug: string
//   imageUrl, imagePath: null (yalnız yeni belgede)
//   createdAt, updatedAt: timestamp
// Var olan belgede yalnız title, description, slug ve updatedAt güncellenir;
// createdAt ve panelden yüklenmiş görseller (imageUrl/imagePath) korunur.
// Aynı dosyayla tekrar çalıştırmak aynı sonucu verir (idempotent).
//
// Proje kimliği FIREBASE_PROJECT_ID, yoksa NEXT_PUBLIC_FIREBASE_PROJECT_ID
// ortam değişkeninden, o da yoksa .env.local dosyasından okunur.
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const SEED_PATH = resolve(HERE, "services.json");
const COLLECTION = "services";
const DOCUMENT_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function parseArgs(argv) {
  const unknown = argv.filter((arg) => arg !== "--dry-run");
  if (unknown.length) throw new Error(`Bilinmeyen seçenek: ${unknown.join(", ")}`);
  return { dryRun: argv.includes("--dry-run") };
}

function envFileValue(name) {
  const path = resolve(ROOT, ".env.local");
  if (!existsSync(path)) return undefined;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && match[1] === name) {
      return match[2].replace(/^(["'])(.*)\1$/, "$2").trim() || undefined;
    }
  }
  return undefined;
}

function projectId() {
  const id =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ||
    envFileValue("FIREBASE_PROJECT_ID") ||
    envFileValue("NEXT_PUBLIC_FIREBASE_PROJECT_ID");
  if (!id) {
    throw new Error("FIREBASE_PROJECT_ID (veya NEXT_PUBLIC_FIREBASE_PROJECT_ID) tanımlı değil.");
  }
  return id;
}

function requireText(value, label) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${label} boş veya metin değil.`);
  }
  return value;
}

function requireTimestamp(value, label) {
  const date = new Date(requireText(value, label));
  if (Number.isNaN(date.getTime())) throw new Error(`${label} geçerli bir tarih değil.`);
  return date.toISOString();
}

export function loadServices(path = SEED_PATH) {
  const items = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("services.json boş olmayan bir dizi olmalı.");
  }
  const seen = new Set();
  return items.map((item, index) => {
    const id = requireText(item?.id, `services[${index}].id`);
    if (!DOCUMENT_ID_PATTERN.test(id)) throw new Error(`Geçersiz id: ${id}`);
    if (seen.has(id)) throw new Error(`Yinelenen id: ${id}`);
    seen.add(id);
    const slug = item.slug ?? id;
    if (slug !== id) throw new Error(`${id}: slug, id ile aynı olmalı.`);
    return {
      id,
      title: requireText(item.title, `${id}.title`),
      description: requireText(item.description, `${id}.description`),
      slug,
      createdAt: requireTimestamp(item.createdAt, `${id}.createdAt`),
      updatedAt: requireTimestamp(item.updatedAt ?? item.createdAt, `${id}.updatedAt`),
    };
  });
}

// Firestore REST "Value" biçimi.
export function createFields(service) {
  return {
    title: { stringValue: service.title },
    description: { stringValue: service.description },
    slug: { stringValue: service.slug },
    imageUrl: { nullValue: null },
    imagePath: { nullValue: null },
    createdAt: { timestampValue: service.createdAt },
    updatedAt: { timestampValue: service.updatedAt },
  };
}

export const UPDATE_FIELDS = ["title", "description", "slug", "updatedAt"];

export function updateFields(service) {
  const all = createFields(service);
  return Object.fromEntries(UPDATE_FIELDS.map((name) => [name, all[name]]));
}

function sameText(existing, service) {
  const fields = existing.fields ?? {};
  return (
    fields.title?.stringValue === service.title &&
    fields.description?.stringValue === service.description &&
    fields.slug?.stringValue === service.slug
  );
}

async function request(url, token, init = {}) {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (response.status === 404 && (init.method ?? "GET") === "GET") return null;
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`${init.method ?? "GET"} ${url} -> ${response.status}: ${body.slice(0, 500)}`);
  }
  return body ? JSON.parse(body) : {};
}

async function main() {
  const { dryRun } = parseArgs(process.argv.slice(2));
  const services = loadServices();
  const project = projectId();
  const token = process.env.ACCESS_TOKEN?.trim();
  if (!token) throw new Error("ACCESS_TOKEN ortam değişkeni tanımlı değil.");

  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(project)}/databases/(default)/documents/${COLLECTION}`;
  const counts = { created: 0, updated: 0, unchanged: 0 };

  for (const service of services) {
    const url = `${base}/${service.id}`;
    const existing = await request(url, token);

    if (!existing) {
      console.log(`${dryRun ? "[dry-run] " : ""}oluştur  ${service.id}`);
      if (!dryRun) {
        await request(`${url}?currentDocument.exists=false`, token, {
          method: "PATCH",
          body: JSON.stringify({ fields: createFields(service) }),
        });
      }
      counts.created++;
      continue;
    }

    if (sameText(existing, service)) {
      console.log(`aynı     ${service.id}`);
      counts.unchanged++;
      continue;
    }

    console.log(`${dryRun ? "[dry-run] " : ""}güncelle ${service.id}`);
    if (!dryRun) {
      const mask = UPDATE_FIELDS.map((name) => `updateMask.fieldPaths=${name}`).join("&");
      await request(`${url}?${mask}&currentDocument.exists=true`, token, {
        method: "PATCH",
        body: JSON.stringify({ fields: updateFields(service) }),
      });
    }
    counts.updated++;
  }

  console.log(
    `${dryRun ? "[dry-run] " : ""}Bitti: ${counts.created} yeni, ${counts.updated} güncellenen, ${counts.unchanged} aynı (proje: ${project}).`,
  );
  console.log("Not: Sitedeki önbellek en geç 5 dakika içinde yenilenir.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
