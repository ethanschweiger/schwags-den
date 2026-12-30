import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Schwags Den | Private Poker",
  description: "Play Hold’em and pot-limit Omaha with friends at your own private table. Play chips only.",
  icons: { icon: "/favicon.svg" }
};
export default function RootLayout({children}: {children: React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>
}
