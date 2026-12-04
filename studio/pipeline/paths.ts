import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const STUDIO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// STUDIO_PROJECTS lets tests (or a second library) point at another folder.
export const PROJECTS = process.env.STUDIO_PROJECTS ?? join(STUDIO, "projects");
export const SHARED = join(PROJECTS, "_shared");
export const CACHE = join(STUDIO, ".cache");
export const RENDERS = join(STUDIO, "renders");
export const projectDir = (slug: string) => join(PROJECTS, slug);
