import "server-only";

import { articlePath, getArticles, getServices, servicePath } from "./content";
import { symptoms } from "./static-content";

const STATIC_PATHS = new Set([
  "/",
  "/belirtiler",
  ...symptoms.map((symptom) => `/belirtiler/${symptom.id}`),
  "/hizmetler",
  "/makaleler",
  "/videolar",
  "/iletisim",
  "/gizlilik",
]);

// Is this the path of an existing public page? Both lists come from the cache;
// a page in a list that cannot be read counts as unknown.
export async function isPublicPath(path: string): Promise<boolean> {
  if (STATIC_PATHS.has(path)) return true;
  if (path.startsWith("/hizmetler/")) {
    return (await getServices()).some((service) => servicePath(service) === path);
  }
  if (path.startsWith("/makaleler/")) {
    const articles = await getArticles().catch(() => []);
    return articles.some((article) => articlePath(article) === path);
  }
  return false;
}
