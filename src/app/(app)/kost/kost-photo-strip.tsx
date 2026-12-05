import Image from "next/image";
import { KOST_PHOTOS } from "@/lib/kost-photos";

/** Horizontal, swipeable row of kost photos (static files in public/photos). */
export function KostPhotoStrip() {
  return (
    <section aria-label="Foto kost" className="-mx-3 min-w-0 sm:mx-0">
      <ul className="flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-1 sm:px-0">
        {KOST_PHOTOS.map((p, i) => (
          <li key={p.alt} className="relative h-44 w-64 shrink-0 snap-start overflow-hidden rounded-card bg-surface sm:h-52 sm:w-80">
            <Image
              src={p.src}
              alt={p.alt}
              fill
              placeholder="blur"
              sizes="(min-width: 640px) 320px, 256px"
              className="object-cover"
              loading={i < 2 ? "eager" : "lazy"}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
