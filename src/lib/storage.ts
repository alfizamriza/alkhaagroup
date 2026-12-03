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

/** Folder for a photo target: per record, or the business gallery ("barber/gallery") when refId is null. */
export function photoFolder(business: "kost" | "barber", refTable: string, refId: string | null) {
  return refId ? galleryFolder(business, refTable, refId) : `${business}/gallery`;
}

export const MEDIA_BUCKET = "media";

/** Private folder for one user's payment proofs: "barber/proofs/<userId>". */
export function proofFolder(userId: string) {
  return `barber/proofs/${userId}`;
}

/** Private folder for one user's expense receipts: "barber/receipts/<userId>". */
export function receiptFolder(business: "kost" | "barber", userId: string) {
  return `${business}/receipts/${userId}`;
}

/** Private folder for one tenant's documents (KTP, contract, photos): "kost/docs/<tenantId>". */
export function tenantDocsFolder(tenantId: string) {
  return `kost/docs/${tenantId}`;
}

/** Private folder for one user's rent payment proofs: "kost/proofs/<userId>". */
export function kostProofFolder(userId: string) {
  return `kost/proofs/${userId}`;
}
