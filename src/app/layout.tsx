import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Parkinsans } from "next/font/google";
import { Toaster } from "sonner";
import { ConvexAuthNextjsServerProvider } from "@/lib/convexAuth";
import "./globals.css";

const parkinsans = Parkinsans({
  variable: "--font-parkinsans",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
  // Next.js has no metric overrides for Parkinsans and warns on every request.
  adjustFontFallback: false,
});

// Auth cookies make every route request-time.
export const instant = false;

export const metadata: Metadata = {  title: {
    default: "Hospito · Mumbai Emergency Response Network",
    template: "%s · Hospito",
  },
  description:
    "An emergency-response network that matches ambulances to hospitals that can actually treat the patient right now, and pre-alerts the receiving team before arrival.",
  applicationName: "Hospito",
};

export const viewport: Viewport = {
  themeColor: "#d7c2fa",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${parkinsans.variable} h-full`}>
      <body className="min-h-full antialiased">
        <Suspense>
          <ConvexAuthNextjsServerProvider>
            {children}
          </ConvexAuthNextjsServerProvider>
        </Suspense>
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              borderRadius: "16px",
              border: "1px solid rgba(53,1,43,0.09)",
              color: "#35012b",
              fontFamily: "var(--font-parkinsans)",
            },
          }}
        />
      </body>
    </html>
  );
}
