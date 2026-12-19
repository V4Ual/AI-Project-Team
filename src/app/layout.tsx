import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Project AI Team — 3D Studio & Task Chat",
  description:
    "Simple 3D Project-Building AI Agents Team powered by live Antigravity CLI, Gemini, OpenAI, or Ollama.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#060913] text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
