// Storage helpers. Client-safe. The database stores PATHS, never URLs (CLAUDE.md rule 9).

export const GALLERY_BUCKET = "gallery";

/** Public URL for a path in the public "gallery" bucket. */
export function galleryUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return `${base}/storage/v1/object/public/${GALLERY_BUCKET}/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

/** Folder for photos of one record, e.g. "kost/rooms/<id>". */
export function galleryFolder(business: "kost" | "barber", refTable: string, refId: string) {
  return `${business}/${refTable}/${refId}`;
}

export const MEDIA_BUCKET = "media";

/** Private folder for one user's payment proofs: "barber/proofs/<userId>". */
export function proofFolder(userId: string) {
  return `barber/proofs/${userId}`;
}
