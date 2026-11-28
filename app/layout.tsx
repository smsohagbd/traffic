import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ApexTech Brief — AI Workflows, Cloud & Modern Software Guides",
  description:
    "Independent software comparisons, AI productivity guides, and cloud infrastructure checklists.",
  referrer: "strict-origin-when-cross-origin",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white text-slate-900 antialiased">{children}</body>
    </html>
  );
}
