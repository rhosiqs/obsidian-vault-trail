/**
 * Last-known text of recently opened notes, kept in memory only so that a save can be compared
 * with the version before it. Nothing here is ever written to disk; it is gone when Obsidian
 * closes. The least recently used note is dropped once the limit is reached.
 */
export class TextCache {
  private map = new Map<string, string>();

  constructor(private readonly limit = 200) {}

  get size(): number {
    return this.map.size;
  }

  has(path: string): boolean {
    return this.map.has(path);
  }

  get(path: string): string | undefined {
    const t = this.map.get(path);
    if (t !== undefined) {
      this.map.delete(path);
      this.map.set(path, t);
    }
    return t;
  }

  set(path: string, text: string): void {
    this.map.delete(path);
    this.map.set(path, text);
    while (this.map.size > this.limit) {
      const oldest = this.map.keys().next().value as string;
      this.map.delete(oldest);
    }
  }

  rename(from: string, to: string): void {
    const t = this.map.get(from);
    if (t === undefined) return;
    this.map.delete(from);
    this.set(to, t);
  }

  delete(path: string): void {
    this.map.delete(path);
  }

  clear(): void {
    this.map.clear();
  }
}
