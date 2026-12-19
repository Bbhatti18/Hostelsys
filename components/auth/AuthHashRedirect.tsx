"use client";

import { useEffect } from "react";

export default function AuthHashRedirect() {
  useEffect(() => {
    const { hash, search } = window.location;
    if (
      hash.includes("type=recovery") ||
      (hash.includes("access_token=") && hash.includes("refresh_token=")) ||
      search.includes("type=recovery") ||
      search.includes("token_hash=")
    ) {
      window.location.replace(`/auth/callback${search}${hash}`);
    }
  }, []);

  return null;
}
