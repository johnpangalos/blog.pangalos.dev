// Maps a /blog/<slug> pathname to its slug. One trailing slash is allowed and
// the segment is percent-decoded. Empty or malformed paths return undefined.
export function slugFromBlogPath(pathname: string): string | undefined {
  const match = pathname.match(/^\/blog\/([^/]+?)\/?$/);
  if (!match) return undefined;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return undefined;
  }
}
