"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Calendar, Clock, MapPin, Users, Star } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { bookTicket } from "@/lib/api";

const BADGE_STYLES = {
  trending: { label: "Trending", className: "bg-orange-600 text-white" },
  selling_fast: { label: "Selling Fast", className: "bg-red-900 text-white" },
  popular: { label: "Popular", className: "bg-amber-500 text-black" },
  tonight: { label: "Tonight", className: "bg-fuchsia-600 text-white" },
};

function getBadge(event) {
  const price = event.ticketTiers[0]?.price ?? 0;
  if (price === 0) return { label: "Free Entry", className: "bg-emerald-600 text-white" };
  if (event.computedBadge && BADGE_STYLES[event.computedBadge]) return BADGE_STYLES[event.computedBadge];
  if (event.inviteOnly) return { label: "Invite Only", className: "bg-sky-400 text-black" };
  return null;
}

export default function EventCard({ event }) {
  const router = useRouter();
  const { user, token, toggleFavorite } = useAuth();
  const [remainingCapacity, setRemainingCapacity] = useState(event.ticketTiers[0]?.remainingCapacity ?? 0);
  const [bookState, setBookState] = useState("idle"); // idle | loading | done | error
  const [favLoading, setFavLoading] = useState(false);

  const badge = getBadge(event);
  const tier = event.ticketTiers[0];
  const isFavorited = user?.favorites?.includes(event._id) ?? false;
  const date = new Date(event.eventDate);
  const dateStr = date.toLocaleDateString("en-US", { year: "numeric", month: "2-digit", day: "2-digit" });
  const timeStr = date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });

  async function handleFavorite(e) {
    e.preventDefault();
    if (!user) return router.push("/login");
    setFavLoading(true);
    try {
      await toggleFavorite(event._id);
    } finally {
      setFavLoading(false);
    }
  }

  async function handleBook(e) {
    e.preventDefault();
    if (!user) return router.push("/login");
    if (bookState === "loading" || remainingCapacity <= 0) return;
    setBookState("loading");
    try {
      await bookTicket(event._id, { quantity: 1 }, token);
      setRemainingCapacity((c) => c - 1);
      setBookState("done");
    } catch {
      setBookState("error");
    }
  }

  return (
    <Link
      href={`/events/${event._id}`}
      className="group overflow-hidden rounded-xl border border-border bg-surface transition hover:border-accent/50"
    >
      <div className="relative aspect-[4/3] overflow-hidden">
        <img
          src={event.coverImageUrl}
          alt={event.title}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
        />
        {badge && (
          <span className={`absolute left-3 top-3 rounded-md px-2 py-1 text-xs font-semibold ${badge.className}`}>
            {badge.label}
          </span>
        )}
        <button
          onClick={handleFavorite}
          disabled={favLoading}
          className="absolute right-3 top-3 rounded-full bg-black/40 p-1.5 text-white backdrop-blur transition hover:bg-black/60 disabled:opacity-60"
        >
          <Star className={`h-4 w-4 ${isFavorited ? "fill-accent text-accent" : ""}`} />
        </button>
      </div>

      <div className="p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-accent">{event.category}</p>
        <h3 className="mt-1 font-display text-lg font-semibold leading-snug text-text">{event.title}</h3>

        <div className="mt-2 space-y-1 text-sm text-text-muted">
          <div className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5" /> {dateStr}
            <Clock className="ml-2 h-3.5 w-3.5" /> {timeStr}
          </div>
          <div className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5" /> {event.venue.name}
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
          <div className="flex items-center gap-1.5 text-sm text-text-muted">
            <Users className="h-3.5 w-3.5" /> {remainingCapacity.toLocaleString()}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-text">
              {tier.price === 0 ? "Free" : `$${tier.price}`}
            </span>
            <button
              onClick={handleBook}
              disabled={bookState === "loading" || remainingCapacity <= 0}
              className="rounded-full bg-accent px-3 py-1.5 text-sm font-medium text-white transition hover:bg-accent-hover disabled:opacity-60"
            >
              {remainingCapacity <= 0
                ? "Sold out"
                : bookState === "loading"
                ? "Booking..."
                : bookState === "done"
                ? "Booked ✓"
                : bookState === "error"
                ? "Try again"
                : "Book"}
            </button>
          </div>
        </div>
      </div>
    </Link>
  );
}
