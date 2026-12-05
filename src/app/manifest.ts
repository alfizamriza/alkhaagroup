import type { MetadataRoute } from "next";

// Installable web app (PWA). start_url "/" sends each role to its own home page (proxy).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Alkhaa Group",
    short_name: "Alkhaa",
    description: "Pembukuan Kost dan TRJ Barbershop",
    lang: "id",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any", // kasir tablets are often used in landscape
    background_color: "#ececec",
    theme_color: "#111111",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
