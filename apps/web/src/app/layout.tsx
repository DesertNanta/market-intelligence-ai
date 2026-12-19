import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Market Intelligence AI",
  description: "Market intelligence and trading decision support.",
  manifest: "/manifest.webmanifest",
  applicationName: "Market Intelligence AI",
  appleWebApp: {capable:true,title:"MarketIntel",statusBarStyle:"black-translucent"},
  icons: {icon:"/mobile-icon.svg",apple:"/mobile-icon.svg"},
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
