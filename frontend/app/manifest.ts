import type { MetadataRoute } from "next";

/**
 * The installable app: what Android reads when someone adds عالماشي to their
 * home screen.
 *
 * Everything here is what makes Chrome offer the install: a name and a short
 * name, a start URL inside the scope, standalone display, and icons at 192 and
 * 512 - plus a maskable one, because Android crops the icon to whatever shape
 * the launcher uses and a cropped mark looks like a mistake.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "عالماشي — مشاويرك وحاجاتك",
    short_name: "عالماشي",
    description:
      "عالماشي منصة مصرية تربط اللي محتاج حاجة باللي رايح في نفس الطريق: توصيل، شراء، أو مشوار.",
    lang: "ar",
    dir: "rtl",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#000000",
    theme_color: "#000000",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
