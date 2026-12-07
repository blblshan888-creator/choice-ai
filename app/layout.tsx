import type { Metadata, Viewport } from "next";
import { AppProvider } from "@/src/components/app-provider";
import { AppShell } from "@/src/components/app-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Choice AI v1.0｜三人封闭试运行",
  description: "乔伊基于真实地点和明确条件，帮你结束生活里的小纠结。",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <AppProvider><AppShell>{children}</AppShell></AppProvider>
      </body>
    </html>
  );
}
