import type { NextConfig } from "next";

// Su Google Cloud Run il disco è memoria: niente ISR su disco e niente cache
// della CDN fuori dalle risorse statiche.
const hostingGoogle = process.env.HOSTING === "google";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  ...(hostingGoogle ? { output: "standalone" as const } : {}),
  images: {
    // Le immagini prodotto sono su Cloudinary: il loader chiede direttamente a
    // Cloudinary la versione ridimensionata in WebP/AVIF (nessun costo Vercel).
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com", pathname: "/**" },
      { protocol: "https", hostname: "www.gigliospa.com", pathname: "/img/**" },
    ],
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "date-fns", "recharts"],
    ...(hostingGoogle ? { isrFlushToDisk: false } : {}),
  },
  // Se combaciano entrambe le regole vince l'ultima, per questo quella delle
  // immagini va dopo quella generale.
  ...(hostingGoogle
    ? {
        async headers() {
          return [
            {
              source: "/((?!_next/static/).*)",
              headers: [{ key: "Cache-Control", value: "private, no-cache" }],
            },
            {
              source: "/((?!_next/static/).*\\.(?:png|jpg|webp|svg|ico))",
              headers: [
                { key: "Cache-Control", value: "public, max-age=3600, s-maxage=86400" },
              ],
            },
          ];
        },
      }
    : {}),
  async redirects() {
    return [
      { source: "/cart", destination: "/carrello", permanent: true },
      { source: "/orders", destination: "/account/ordini", permanent: true },
      { source: "/products", destination: "/prodotti", permanent: true },
      { source: "/dashboard/products/import", destination: "/dashboard/import-prodotti", permanent: true },
      { source: "/checkout/cancel", destination: "/checkout?annullato=1", permanent: false },
    ];
  },
};

export default nextConfig;
