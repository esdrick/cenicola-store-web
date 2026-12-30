import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { WishlistProvider } from "@/components/store/WishlistContext";
import { CartProvider } from "@/components/store/CartContext";
import { StorePauseProvider } from "@/components/store/StorePauseContext";
import { PromoProvider } from "@/components/promo/PromoContext";
import { getPublicPromoState } from "@/lib/promo/server";
import { getPublicStorePauseState } from "@/lib/store-pause/server";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://www.quefranelas.com";

export const viewport: Viewport = {
  themeColor: "#000000",
};

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  title: {
    default: "Q´FRANELAS — Tienda de Ropa Moderna en Venezuela",
    template: "%s | Q´FRANELAS",
  },
  description: "Tienda de ropa moderna en Venezuela. Ofrecemos moda, elegancia y la mejor experiencia de compra online con entrega rápida a todo el país.",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico" }
    ],
    shortcut: "/favicon.svg",
    apple: "/favicon.svg",
  },
  openGraph: {
    type: "website",
    locale: "es_VE",
    url: baseUrl,
    title: "Q´FRANELAS — Tienda de Ropa Moderna en Venezuela",
    description: "Tienda de ropa moderna en Venezuela. Ofrecemos moda, elegancia y la mejor experiencia de compra online con entrega rápida a todo el país.",
    siteName: "Q´FRANELAS",
    images: [
      {
        url: "/qfranelas-preview-v2.jpg",
        width: 1200,
        height: 630,
        type: "image/jpeg",
        alt: "Q´FRANELAS — Tienda de Ropa Moderna en Venezuela",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Q´FRANELAS — Tienda de Ropa Moderna en Venezuela",
    description: "Tienda de ropa moderna en Venezuela. Moda, elegancia y entrega rápida a todo el país.",
    images: ["/qfranelas-preview-v2.jpg"],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Q´FRANELAS",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
  formatDetection: {
    telephone: false,
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [promoState, pauseState] = await Promise.all([
    getPublicPromoState(),
    getPublicStorePauseState(),
  ]);

  return (
    <html lang="es" suppressHydrationWarning>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`} suppressHydrationWarning>
        <StorePauseProvider initialPauseState={pauseState}>
          <PromoProvider initialPromoState={promoState}>
            <WishlistProvider>
              <CartProvider>
                {children}
              </CartProvider>
            </WishlistProvider>
          </PromoProvider>
        </StorePauseProvider>
      </body>
    </html>
  );
}
