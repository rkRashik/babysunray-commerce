import type { Metadata } from "next";
import { currentStoreIdentity } from "@/app/_design/identity";
import "./globals.css";

// Use the configured business identity and the supplied, committed brand mark.
// The website stays non-indexable while the public storefront is closed.
export async function generateMetadata(): Promise<Metadata> {
  const identity = await currentStoreIdentity();
  return {
    title: identity.storeName,
    icons: { icon: "/brand/mark.png", apple: "/brand/mark.png" },
    robots: { index: false, follow: false },
  };
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
