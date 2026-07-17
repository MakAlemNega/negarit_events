"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";

export default function Header() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, logout, isLoading } = useAuth();
  const [query, setQuery] = useState(searchParams.get("search") || "");

  function handleSearch(e) {
    e.preventDefault();
    const params = new URLSearchParams();
    const category = searchParams.get("category");
    if (category) params.set("category", category);
    if (query) params.set("search", query);
    const qs = params.toString();
    router.push(qs ? `/?${qs}` : "/");
  }

  return (
    <header className="sticky top-0 z-10 border-b border-border bg-canvas/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-6 px-6 py-4">
        <Link
          href="/"
          className="font-display text-2xl font-semibold tracking-tight text-text"
        >
          Negarit Events<span className="text-accent">.</span>
        </Link>

        <form onSubmit={handleSearch} className="relative hidden flex-1 max-w-md sm:block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search events or venues..."
            className="w-full rounded-full border border-border bg-surface py-2 pl-10 pr-4 text-sm text-text placeholder:text-text-muted focus:border-accent focus:outline-none"
          />
        </form>

        <nav className="ml-auto flex items-center gap-3">
          {isLoading ? null : user ? (
            <>
              <Link
                href="/orders"
                className="text-sm text-text-muted transition hover:text-text"
              >
                My Tickets
              </Link>
              <span className="text-sm text-text-muted">
                Hi, {user.name.split(" ")[0]}
              </span>
              <button
                onClick={logout}
                className="text-sm text-text-muted transition hover:text-text"
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="text-sm text-text-muted transition hover:text-text"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent-hover"
              >
                Sign up
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
