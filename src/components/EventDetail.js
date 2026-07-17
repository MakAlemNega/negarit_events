"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar, Clock, MapPin, Users, Star, Ticket, Minus, Plus } from "lucide-react";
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

export default function EventDetail({ event }) {
  const router = useRouter();
  const { user, token, toggleFavorite } = useAuth();
  const [remainingCapacity, setRemainingCapacity] = useState(event.ticketTiers[0]?.remainingCapacity ?? 0);
  const [quantity, setQuantity] = useState(1);
  const [bookState, setBookState] = useState("idle"); // idle | loading | done | error
  const [bookError, setBookError] = useState("");
  const [favLoading, setFavLoading] = useState(false);

  const badge = getBadge(event);
  const tier = event.ticketTiers[0];
  const organizerName = event.organizerId?.name || event.organizer;
  const isFavorited = user?.favorites?.includes(event._id) ?? false;
  const date = new Date(event.eventDate);
  const dateStr = date.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const timeStr = date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });

  async function handleFavorite() {
    if (!user) return router.push("/login");
    setFavLoading(true);
    try {
      await toggleFavorite(event._id);
    } finally {
      setFavLoading(false);
    }
  }

  async function handleBook() {
    if (!user) return router.push("/login");
    if (bookState === "loading" || remainingCapacity <= 0) return;
    setBookState("loading");
    setBookError("");
    try {
      await bookTicket(event._id, { quantity }, token);
      setRemainingCapacity((c) => c - quantity);
      setBookState("done");
    } catch (err) {
      setBookState("error");
      setBookError(err.message);
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="relative aspect-[16/9] overflow-hidden sm:aspect-[2/1]">
        <img src={event.coverImageUrl} alt={event.title} className="h-full w-full object-cover" />
        {badge && (
          <span className={`absolute left-4 top-4 rounded-md px-2 py-1 text-xs font-semibold ${badge.className}`}>
            {badge.label}
          </span>
        )}
        <button
          onClick={handleFavorite}
          disabled={favLoading}
          className="absolute right-4 top-4 rounded-full bg-black/40 p-2 text-white backdrop-blur transition hover:bg-black/60 disabled:opacity-60"
        >
          <Star className={`h-4 w-4 ${isFavorited ? "fill-accent text-accent" : ""}`} />
        </button>
      </div>

      <div className="p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-accent">{event.category}</p>
        <h1 className="mt-1 font-display text-2xl font-semibold leading-snug text-text sm:text-3xl">
          {event.title}
        </h1>
        {organizerName && (
          <p className="mt-1 text-sm text-text-muted">Hosted by {organizerName}</p>
        )}

        <div className="mt-4 space-y-2 text-sm text-text-muted">
          <div className="flex items-center gap-1.5">
            <Calendar className="h-4 w-4" /> {dateStr}
            <Clock className="ml-2 h-4 w-4" /> {timeStr}
          </div>
          <div className="flex items-center gap-1.5">
            <MapPin className="h-4 w-4" />
            {event.venue.name}
            {event.venue.address ? ` — ${event.venue.address}` : ""}
          </div>
          <div className="flex items-center gap-1.5">
            <Users className="h-4 w-4" /> {remainingCapacity.toLocaleString()} of{" "}
            {tier.totalCapacity.toLocaleString()} spots left
          </div>
        </div>

        {event.description && (
          <p className="mt-5 text-sm leading-relaxed text-text-muted">{event.description}</p>
        )}

        <div className="mt-6 space-y-3 border-t border-border pt-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-text">
              <Ticket className="h-4 w-4 text-text-muted" />
              <span className="text-lg font-semibold">
                {tier.price === 0 ? "Free" : `$${tier.price}`}
              </span>
              <span className="text-sm text-text-muted">/ ticket</span>
            </div>

            {bookState !== "done" && remainingCapacity > 0 && (
              <div className="flex items-center gap-2 rounded-full border border-border">
                <button
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="p-2 text-text-muted transition hover:text-text"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-4 text-center text-sm text-text">{quantity}</span>
                <button
                  onClick={() => setQuantity((q) => Math.min(remainingCapacity, q + 1))}
                  className="p-2 text-text-muted transition hover:text-text"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {bookState === "done" ? (
            <p className="rounded-lg bg-emerald-600/10 px-4 py-2.5 text-sm font-medium text-emerald-400">
              You&apos;re booked! {quantity} ticket{quantity > 1 ? "s" : ""} for {tier.price === 0 ? "free" : `$${tier.price * quantity}`} total.
            </p>
          ) : (
            <button
              onClick={handleBook}
              disabled={bookState === "loading" || remainingCapacity <= 0}
              className="w-full rounded-full bg-accent py-2.5 text-sm font-medium text-white transition hover:bg-accent-hover disabled:opacity-60"
            >
              {remainingCapacity <= 0
                ? "Sold out"
                : bookState === "loading"
                ? "Booking..."
                : `Book ${quantity > 1 ? `${quantity} Tickets` : "Ticket"}`}
            </button>
          )}
          {bookState === "error" && <p className="text-sm text-red-400">{bookError}</p>}
        </div>
      </div>
    </div>
  );
}
