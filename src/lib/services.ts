// Pure helpers for the services (hizmetler) section; no server-only import so
// public reads, the sitemap and tests share them.
//
// Invariants:
// - Public URLs are /hizmetler/<slug>. Seeded docs store slug = document id, so
//   every pre-Firestore URL (/hizmetler/<old-id>) keeps resolving unchanged.
// - A Firestore id that differs from the slug still resolves and 308s to the
//   slug URL (same contract as articles).
// - If Firestore yields no services (empty collection, missing config or a
//   read error) the static src/data/hizmetler.json list is served instead, so
//   the section never renders empty.
import { assignSlugs } from "./slug";
import type { Service } from "@/types/content";

// id -> collision-free public slug, written back into `slug`.
export function withSlugs(services: readonly Service[]): Service[] {
  const slugs = assignSlugs(services);
  return services.map((service) => ({
    ...service,
    slug: slugs.get(service.id) ?? service.id,
  }));
}

export function pickServices(
  stored: readonly Service[] | null,
  fallback: readonly Service[],
): Service[] {
  return withSlugs(stored && stored.length > 0 ? stored : fallback);
}

export function servicePath(service: { id: string; slug?: string | null }): string {
  return `/hizmetler/${service.slug || service.id}`;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function resolveService(
  services: readonly Service[],
  param: string,
): { service: Service; redirectTo: string | null } | null {
  const segment = safeDecode(param);
  const bySlug = services.find((service) => service.slug === segment);
  if (bySlug) return { service: bySlug, redirectTo: null };
  const byId = services.find((service) => service.id === segment);
  if (byId) return { service: byId, redirectTo: servicePath(byId) };
  return null;
}
