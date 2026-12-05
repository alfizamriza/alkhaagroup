"use server";

import { loadActionItems, type ActionItemsResult } from "@/lib/action-items";
import { requireRole } from "@/lib/auth/session";

/** Fresh "perlu ditindak" counts when the bell is opened (layouts do not re-render on navigation). */
export async function refreshActionItems(): Promise<ActionItemsResult> {
  const profile = await requireRole();
  return loadActionItems(profile.role, profile.id);
}
