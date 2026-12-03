import { redirect } from "next/navigation";

// Tahap 1 will redirect per role; for now everyone lands on the dashboard.
export default function Home() {
  redirect("/dashboard");
}
