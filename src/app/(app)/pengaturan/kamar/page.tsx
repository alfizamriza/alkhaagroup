import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/session";
import { loadRooms } from "./data";
import { RoomsView } from "./rooms-view";

export const metadata: Metadata = { title: "Kamar · Alkhaa Group" };

export default async function RoomsPage() {
  await requireRole("super_admin");
  const { rooms, types, facilities } = await loadRooms();
  return <RoomsView rooms={rooms} types={types} facilities={facilities} />;
}
