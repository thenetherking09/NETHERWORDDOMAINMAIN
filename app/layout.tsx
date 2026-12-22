import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./ogcode-castle.css";

export const metadata: Metadata = {
  title: { default: "Netherworld Castle", template: "%s | Netherworld Castle" },
  description: "An immersive Gothic castle domain for its residents, collections, reflections and connections.",
  applicationName: "Netherworld Castle",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#080809",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
