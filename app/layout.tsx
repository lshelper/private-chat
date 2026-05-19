import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Capitalist SecureChat",
  description: "Next.js client for the legacy chat.capitalist.net protocol",
  icons: [{ url: "/icon.svg", type: "image/svg+xml" }],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
