import Link from "next/link";
import { BrandLogo } from "@/app/_design/brand";
import { flFontVariables } from "@/app/_design/fonts";
import { SunMark } from "@/app/_design/sun-mark";
import { currentShopAccess } from "@/app/_shop/access";
import { currentStoreIdentity } from "@/app/_design/identity";

// The root is a genuine storefront entry for a founder acceptance session and a
// bilingual, honest closed-shop page for other visitors. It never exposes shop
// actions to visitors without access.
export default async function Page() {
  const { storeName, logo } = await currentStoreIdentity();
  const open = (await currentShopAccess()) !== "closed";
  return (
    <main className={`sf ${flFontVariables} flex min-h-dvh flex-col items-center justify-center gap-6 px-6 py-16 text-center`}>
      <BrandLogo name={storeName} logo={logo} height={56} textClassName="text-[2.5rem]" />
      <SunMark className="h-6 w-10 text-sf-sun" />
      {open ? (
        <>
          <h1 className="text-[1.5rem]">{storeName}</h1>
          <p className="max-w-md text-sf-ink-2">Choose a language to explore the shop.</p>
          <div className="flex flex-wrap justify-center gap-3" data-testid="shop-entry">
            <Link href="/en" className="sf-btn">Open the shop in English</Link>
            <Link href="/bn" lang="bn" className="sf-btn sf-btn-ghost">বাংলায় দোকান দেখুন</Link>
          </div>
        </>
      ) : (
        <>
          <h1 className="text-[1.5rem]">The online shop is not open yet</h1>
          <p lang="bn" className="max-w-md text-sf-ink-2">অনলাইন শপটি এখনো খোলা হয়নি।</p>
        </>
      )}
    </main>
  );
}
