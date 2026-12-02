import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pound Planner",
    short_name: "Budget",
    description: "Personal zero-based budget",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f7fb",
    theme_color: "#3b3f99",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
