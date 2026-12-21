import type { NextConfig } from "next";

// Hostinger replaces next.config during its build, and `next build` type-checks
// the tests: a static import of the config fails there with "no default export".
// The path is typed as string so that TypeScript does not resolve the module.
const CONFIG_PATH: string = "../next.config";

export async function loadNextConfig(): Promise<NextConfig> {
  return (await import(/* @vite-ignore */ CONFIG_PATH)).default;
}
