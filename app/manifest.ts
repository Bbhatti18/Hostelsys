import type { MetadataRoute } from "next";
import { PORTAL_NAME, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${PORTAL_NAME} — ${SITE_NAME}`,
    short_name: PORTAL_NAME,
    description: SITE_DESCRIPTION,
    start_url: "/login",
    display: "standalone",
    background_color: "#FAF9F5",
    theme_color: "#0E432C",
    icons: [
      {
        src: "/icon.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/apple-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
