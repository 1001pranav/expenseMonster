/// <reference types="node" />
import { existsSync, readdirSync } from 'fs';
import { join } from 'path';

/**
 * Does `src/app` have a screen for this path? A folder written in parentheses (a route group) doesn't add
 * to the path, and a file or folder in square brackets stands for any value ("/goals/abc" finds goals/[id]).
 * Shared by tests that check links point at screens that exist.
 */
export function routeExists(path: string): boolean {
  const walk = (dir: string, segs: string[]): boolean => {
    const entries = readdirSync(dir, { withFileTypes: true });
    const groups = entries.filter((e) => e.isDirectory() && /^\(.+\)$/.test(e.name)).map((e) => join(dir, e.name));
    if (!segs.length) return existsSync(join(dir, 'index.tsx')) || groups.some((g) => walk(g, segs));
    const [head, ...rest] = segs;
    const dynamicFile = entries.some((e) => e.isFile() && /^\[.+\]\.tsx$/.test(e.name));
    const dynamicDir = entries.filter((e) => e.isDirectory() && /^\[.+\]$/.test(e.name)).map((e) => join(dir, e.name));
    if (!rest.length && (existsSync(join(dir, `${head}.tsx`)) || dynamicFile)) return true;
    if (existsSync(join(dir, head)) && walk(join(dir, head), rest)) return true;
    if (dynamicDir.some((d) => walk(d, rest))) return true;
    return groups.some((g) => walk(g, segs));
  };
  return walk(join(__dirname, '../../app'), path.split('?')[0].split('/').filter(Boolean));
}
