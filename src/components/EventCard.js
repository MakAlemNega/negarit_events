"use client";
import Link from "next/link";
import { Calendar, Clock, MapPin, Users, Star } from "lucide-react";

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
  const badge = getBadge(event);
  const tier = event.ticketTiers[0];
  const date = new Date(event.eventDate);
  const dateStr = date.toLocaleDateString("en-US", { year: "numeric", month: "2-digit", day: "2-digit" });
  const timeStr = date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });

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
          onClick={(e) => e.preventDefault()}
          className="absolute right-3 top-3 rounded-full bg-black/40 p-1.5 text-white backdrop-blur transition hover:bg-black/60"
        >
          <Star className="h-4 w-4" />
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
            <Users className="h-3.5 w-3.5" /> {tier.remainingCapacity.toLocaleString()}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-text">
              {tier.price === 0 ? "Free" : `$${tier.price}`}
            </span>
            <button
              onClick={(e) => e.preventDefault()}
              className="rounded-full bg-accent px-3 py-1.5 text-sm font-medium text-white transition hover:bg-accent-hover"
            >
              Book
            </button>
          </div>
        </div>
      </div>
    </Link>
  );
}