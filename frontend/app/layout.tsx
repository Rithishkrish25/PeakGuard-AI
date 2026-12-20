import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Shell } from "@/components/shell";

export const metadata: Metadata = {
  title: { default: "PeakGuard AI — Peak-Demand Command Centre", template: "%s · PeakGuard AI" },
  description: "Electricity peak-demand forecasting and load-shift advisory for Indian factories and textile mills.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0d1420" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
