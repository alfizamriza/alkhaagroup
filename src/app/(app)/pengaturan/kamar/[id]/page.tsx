import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth/session";
import { loadRooms } from "../data";
import { RoomDetail } from "./room-detail";

export const metadata: Metadata = { title: "Detail Kamar · Alkhaa Group" };

export default async function RoomDetailPage({ params }: PageProps<"/pengaturan/kamar/[id]">) {
  await requireRole("super_admin");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { rooms, types, facilities } = await loadRooms(id);
  const room = rooms[0];
  if (!room) notFound();
  return <RoomDetail room={room} types={types} facilities={facilities} />;
}
