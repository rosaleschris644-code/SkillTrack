// Next.js resolves the bare "server-only" import via its own bundler alias
// (next/dist/compiled/server-only); it is not an installable npm package, so
// Vitest cannot resolve it on its own. This stub lets modules that import
// "server-only" load under Vitest without pulling Next's build pipeline in.
export {};
