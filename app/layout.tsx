import type { Metadata } from "next";
import { Archivo_Narrow, Geist, Geist_Mono } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { Toaster } from "@/components/ui/sonner";
import { getLocale } from "next-intl/server";
import { isClerkEnabled } from "@/lib/flags";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Brand wordmark — tall, narrow grotesque; used only by the Selryn lockup.
const brandNarrow = Archivo_Narrow({
  variable: "--font-brand",
  subsets: ["latin"],
  weight: ["600"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: {
    default: "Selryn — Know exactly who to contact first",
    template: "%s · Selryn",
  },
  description:
    "AI sales prioritization for small growth agencies that sell proposals to B2B tech and SaaS companies. Selryn ranks the clients and prospects you already have, shows why each is worth contacting now, and drafts the first line. Every score shows its evidence, and nothing sends without you.",
  openGraph: {
    title: "Selryn — Know exactly who to contact first",
    description:
      "Who to contact. Why now. What to do next. Selryn ranks buyers by dated, sourced signals and separates facts from estimates.",
    siteName: "Selryn",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // The public site is served in English and French, so the document cannot
  // declare one of them permanently. Everything behind sign-in resolves to
  // the default, which is English, because only marketing is translated.
  const locale = await getLocale();

  const page = (
    <html lang={locale}>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${brandNarrow.variable} font-sans`}
      >
        {children}
        <Toaster />
      </body>
    </html>
  );

  return isClerkEnabled ? <ClerkProvider>{page}</ClerkProvider> : page;
}
