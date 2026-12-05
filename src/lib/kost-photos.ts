import type { StaticImageData } from "next/image";
import halaman from "../../public/photos/kost-halaman.jpg";
import gedung from "../../public/photos/kost-gedung.jpg";
import kamarAc from "../../public/photos/kamar-ac.jpg";
import kamarJendela from "../../public/photos/kamar-jendela.jpg";
import kamarLemari from "../../public/photos/kamar-lemari.jpg";
import kamarMandi from "../../public/photos/kamar-mandi.jpg";
import kamarPintu from "../../public/photos/kamar-pintu.jpg";
import kamarTempatTidur from "../../public/photos/kamar-tempat-tidur.jpg";

// Static photos of the kost (public/photos), used as decoration on the login and Kost pages.
// Static imports give width, height and a blur placeholder; next/image serves resized copies.
export type KostPhoto = { src: StaticImageData; alt: string };

export const KOST_BUILDING: KostPhoto = { src: gedung, alt: "Gedung kost dua lantai dengan tangga dan halaman paving" };

export const KOST_PHOTOS: KostPhoto[] = [
  KOST_BUILDING,
  { src: kamarLemari, alt: "Kamar dengan tempat tidur, lemari, dan kamar mandi dalam" },
  { src: kamarAc, alt: "Kamar ber-AC dengan jendela teralis dan kamar mandi dalam" },
  { src: halaman, alt: "Halaman kost beratap dan pagar depan" },
  { src: kamarJendela, alt: "Kamar ber-AC dengan pintu dan jendela" },
  { src: kamarMandi, alt: "Kamar mandi dalam" },
  { src: kamarTempatTidur, alt: "Kamar dengan tempat tidur dan lemari" },
  { src: kamarPintu, alt: "Kamar dilihat dari pintu masuk" },
];
