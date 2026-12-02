"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export function SearchBox() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [value, setValue] = useState(params.get("q") ?? "");

  // Debounce typing, then update ?q= in the URL (the page searches server-side).
  useEffect(() => {
    const id = setTimeout(() => {
      const next = new URLSearchParams(params);
      if (value.trim()) next.set("q", value.trim());
      else next.delete("q");
      next.delete("limit");
      const qs = next.toString();
      if (qs !== params.toString()) router.replace(qs ? `${pathname}?${qs}` : pathname);
    }, 300);
    return () => clearTimeout(id);
  }, [value, params, pathname, router]);

  return (
    <input
      type="search"
      className="search"
      placeholder="Search payee, memo, category or amount"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      aria-label="Search transactions"
    />
  );
}
