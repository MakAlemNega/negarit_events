import { Calendar, Clock, MapPin, Users, Star, Ticket } from "lucide-react";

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
  const badge = getBadge(event);
  const tier = event.ticketTiers[0];
  const date = new Date(event.eventDate);
  const dateStr = date.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const timeStr = date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="relative aspect-[16/9] overflow-hidden sm:aspect-[2/1]">
        <img src={event.coverImageUrl} alt={event.title} className="h-full w-full object-cover" />
        {badge && (
          <span className={`absolute left-4 top-4 rounded-md px-2 py-1 text-xs font-semibold ${badge.className}`}>
            {badge.label}
          </span>
        )}
        <button className="absolute right-4 top-4 rounded-full bg-black/40 p-2 text-white backdrop-blur transition hover:bg-black/60">
          <Star className="h-4 w-4" />
        </button>
      </div>

      <div className="p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-accent">{event.category}</p>
        <h1 className="mt-1 font-display text-2xl font-semibold leading-snug text-text sm:text-3xl">
          {event.title}
        </h1>
        {event.organizer && (
          <p className="mt-1 text-sm text-text-muted">Hosted by {event.organizer}</p>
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
            <Users className="h-4 w-4" /> {tier.remainingCapacity.toLocaleString()} of{" "}
            {tier.totalCapacity.toLocaleString()} spots left
          </div>
        </div>

        {event.description && (
          <p className="mt-5 text-sm leading-relaxed text-text-muted">{event.description}</p>
        )}

        <div className="mt-6 flex items-center justify-between border-t border-border pt-5">
          <div className="flex items-center gap-2 text-text">
            <Ticket className="h-4 w-4 text-text-muted" />
            <span className="text-lg font-semibold">
              {tier.price === 0 ? "Free" : `$${tier.price}`}
            </span>
          </div>
          <button className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition hover:bg-accent-hover">
            Book Ticket
          </button>
        </div>
      </div>
    </div>
  );
}