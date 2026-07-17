import { notFound } from "next/navigation";
import EventDetail from "@/components/EventDetail";
import { getEventById } from "@/lib/api";

export default async function EventPage({ params }) {
  const { id } = await params;
  const event = await getEventById(id);

  if (!event) notFound();

  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <EventDetail event={event} />
    </div>
  );
}