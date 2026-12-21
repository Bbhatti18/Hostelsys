import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/login"],
        disallow: [
          "/api/",
          "/auth/",
          "/dashboard",
          "/resident-portal",
          "/admissions",
          "/beds",
          "/billing",
          "/contracts",
          "/contract-template",
          "/inspection",
          "/maintenance",
          "/meter-reading",
          "/notices",
          "/payment-verification",
          "/payments",
          "/profile",
          "/reports",
          "/residents",
          "/revenue",
          "/rooms",
          "/settings",
          "/users",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
