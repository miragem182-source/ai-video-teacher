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

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  "https://tutaura.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),

  title: {
    default: "Tutaura — AI Teacher for Personalized Learning",
    template: "%s | Tutaura",
  },

  description:
    "Tutaura is an AI teacher that helps students learn through personalized, interactive lessons with voice, video, and real-time guidance.",

  applicationName: "Tutaura",

  keywords: [
    "Tutaura",
    "AI teacher",
    "AI tutor",
    "AI learning",
    "personalized learning",
    "online AI tutor",
    "virtual teacher",
    "AI education",
    "interactive learning",
    "AI classroom",
  ],

  authors: [
    {
      name: "Tutaura",
    },
  ],

  creator: "Tutaura",
  publisher: "Tutaura",

  alternates: {
    canonical: "/",
  },

  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },

  openGraph: {
    type: "website",
    locale: "en_US",
    url: "/",
    siteName: "Tutaura",
    title: "Tutaura — AI Teacher for Personalized Learning",
    description:
      "Learn with a personalized AI teacher through interactive voice and video lessons.",
  },

  twitter: {
    card: "summary_large_image",
    title: "Tutaura — AI Teacher for Personalized Learning",
    description:
      "A personalized AI teacher for interactive learning, lessons, and real-time guidance.",
  },

  category: "education",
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
      <body className="min-h-full flex flex-col">
        {children}
      </body>
    </html>
  );
}