import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bubblegum — AI Chat",
  description: "Your AI-powered chat workspace"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
