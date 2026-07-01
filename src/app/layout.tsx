import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "AI Listing Generator",
    template: "%s · AI Listing Generator",
  },
  description:
    "Upload a product photo and get marketplace-ready titles, descriptions, tags, and attributes with Gemini vision.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <header className="border-b border-border/60 bg-background/80 backdrop-blur-sm">
          <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
            <span className="text-sm font-semibold tracking-tight text-foreground">
              AI Listing Generator
            </span>
            <Link
              href={process.env.NEXT_PUBLIC_PORTFOLIO_URL ?? "#"}
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              ← Back to portfolio
            </Link>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
