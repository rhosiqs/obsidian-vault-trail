import type { VaultSize } from "./views/context";

/** File kinds the vault size is split into, with the extensions each takes. */
export const FILE_KINDS: { key: string; label: string; ext: string[] }[] = [
  { key: "notes", label: "Notes", ext: ["md"] },
  { key: "images", label: "Images", ext: ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif", "heic", "heif", "tif", "tiff", "ico"] },
  { key: "pdf", label: "PDF", ext: ["pdf"] },
  { key: "audio", label: "Audio", ext: ["mp3", "wav", "m4a", "ogg", "flac", "aac", "opus", "3gp"] },
  { key: "video", label: "Video", ext: ["mp4", "mov", "mkv", "webm", "ogv", "avi", "m4v"] },
  { key: "canvas", label: "Canvas and bases", ext: ["canvas", "base"] },
];

const KIND_OF = new Map<string, string>();
for (const k of FILE_KINDS) for (const e of k.ext) KIND_OF.set(e, k.key);

/** Adds up file sizes by kind; anything not listed counts as Other. */
export function vaultSize(files: { ext: string; size: number }[]): VaultSize {
  const bytes = new Map<string, number>();
  const count = new Map<string, number>();
  let total = 0;
  for (const f of files) {
    const k = KIND_OF.get(f.ext.toLowerCase()) ?? "other";
    const n = Math.max(0, f.size || 0);
    total += n;
    bytes.set(k, (bytes.get(k) ?? 0) + n);
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  const parts = [...FILE_KINDS, { key: "other", label: "Other", ext: [] }]
    .filter((k) => count.has(k.key))
    .map((k) => ({ key: k.key, label: k.label, bytes: bytes.get(k.key) ?? 0, files: count.get(k.key) ?? 0 }))
    .sort((a, b) => b.bytes - a.bytes);
  return { total, parts };
}

/** Sizes for the panel: GB from 0.1 GB up, MB or KB below, so small vaults read sensibly. */
export function formatSize(bytes: number): string {
  if (bytes >= 1e8) return `${(bytes / 1e9).toFixed(bytes < 1e10 ? 2 : bytes < 1e11 ? 1 : 0)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`;
  if (bytes >= 1e3) return `${Math.round(bytes / 1e3)} KB`;
  return `${bytes} B`;
}
