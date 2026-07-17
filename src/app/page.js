import CategoryTabs from "@/components/CategoryTabs";
import EventCard from "@/components/EventCard";
import { getEvents } from "@/lib/api";

export default async function Home({ searchParams }) {
  const { category } = await searchParams;
  const events = await getEvents({ category });

  return (
    <div className="mx-auto max-w-7xl">
      <CategoryTabs active={category || "All"} />

      <div className="grid grid-cols-1 gap-5 p-6 sm:grid-cols-2 lg:grid-cols-4">
        {events.length === 0 ? (
          <p className="col-span-full py-16 text-center text-text-muted">
            No events match this category yet.
          </p>
        ) : (
          events.map((event) => <EventCard key={event._id} event={event} />)
        )}
      </div>
    </div>
  );
}