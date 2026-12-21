import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Netherworld Domain", template: "%s | Netherworld Domain" },
  description: "Your private space for galleries, contacts, Oracle stories, and Telegram services.",
  applicationName: "Netherworld Domain",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#080809",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
