export interface Creator {
  readonly name: string;
  readonly url: string;
}

export function parseCreator(value: unknown): Creator | undefined {
  if (!value || typeof value !== 'object' || !('name' in value) || !('url' in value)) return;
  if (typeof value.name !== 'string' || typeof value.url !== 'string') return;
  const name = value.name.trim();
  if (!name || name.length > 80) return;
  try {
    const url = new URL(value.url);
    if (url.protocol === 'https:' && !url.username && !url.password) return { name, url: url.href };
  } catch {
    // An invalid optional credit should not prevent importing a character.
  }
}
