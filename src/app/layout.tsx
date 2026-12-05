import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { OfflineBanner } from "@/components/pwa/offline-banner";
import { ServiceWorkerRegister } from "@/components/pwa/service-worker-register";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Alkhaa Group",
  description: "Pembukuan Kost dan Barbershop",
  applicationName: "Alkhaa Group",
  // iOS "Add to Home Screen": full-screen app with a dark status bar (icon: app/apple-icon.png).
  appleWebApp: { capable: true, title: "Alkhaa", statusBarStyle: "black" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#111111",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: browser extensions inject attributes on <html> (e.g. crxlauncher).
    // Applies to this element's attributes only, not to children.
    <html
      lang="id"
      className={`${jakarta.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full font-sans">
        {children}
        <OfflineBanner />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
