import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import "./globals.css";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
});

export const metadata: Metadata = {
  title: "Trip+ — AI Group Trip Workspace & Offline Gate Pass",
  description:
    "Zero-input travel organizer with @trip+ group chat scheduling, Vision bill splitting, and offline Gate Passes.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={poppins.variable}>
      <body
        className={`${poppins.className} min-h-screen bg-[#FAFAFF] text-slate-900 antialiased selection:bg-violet-200 selection:text-violet-900`}
      >
        {children}
      </body>
    </html>
  );
}
