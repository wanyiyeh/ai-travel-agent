import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import AccountBar from "@/components/AccountBar";
import HideOnDevPages from "@/components/HideOnDevPages";
import SiteFooter from "@/components/SiteFooter";
import { ThemeProvider } from "@/components/ThemeProvider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AI Travel Agent",
  description: "AI-powered travel itinerary generator",
  // Low-key launch (PLAN-001 #214): kept out of search results while the
  // site is checked in production; #215 removes this when it goes public.
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // next-themes sets the theme class on <html> before React hydrates.
    <html lang="zh-TW" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <HideOnDevPages>
            <AccountBar />
          </HideOnDevPages>
          {children}
          <HideOnDevPages>
            <SiteFooter />
          </HideOnDevPages>
        </ThemeProvider>
      </body>
    </html>
  );
}
