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
  title: "Radha AI — AI-Powered Hotel Management Platform",
  description: "Turn WhatsApp into your 24/7 hotel concierge. Radha AI answers guest inquiries, manages bookings, and hands off to your staff — automatically.",
  keywords: "hotel management, AI concierge, WhatsApp chatbot, hotel booking system, PMS software",
  openGraph: {
    title: "Radha AI — AI-Powered Hotel Management Platform",
    description: "Turn WhatsApp into your 24/7 hotel concierge. Manage bookings, guests, and staff from one dashboard.",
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
