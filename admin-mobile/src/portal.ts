export function getPortalOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function navigationTarget(value: string, origin: string): 'portal' | 'external' | 'blocked' {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return 'blocked';
    return url.origin === origin ? 'portal' : 'external';
  } catch {
    return 'blocked';
  }
}
