import type { Metadata } from "next";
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
  title: "JJ Nexus | Luxury Hotel Technology Platform",
  description: "JJ Nexus is an enterprise-grade luxury hotel technology platform designed to streamline guest engagement, bookings, operations, and hospitality management.",
  keywords: "luxury hotel technology, hospitality platform, hotel management, WhatsApp hotel concierge, hotel booking system, PMS software, JJ Nexus",
  openGraph: {
    title: "JJ Nexus | Luxury Hotel Technology Platform",
    description: "Enterprise luxury hotel technology platform for modern hospitality. Streamline bookings, guest communication, and hotel operations from one dashboard.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
