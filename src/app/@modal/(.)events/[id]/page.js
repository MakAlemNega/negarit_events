import { notFound } from "next/navigation";
import Modal from "@/components/Modal";
import EventDetail from "@/components/EventDetail";
import { getEventById } from "@/lib/api";

export default async function EventModalPage({ params }) {
  const { id } = await params;
  const event = await getEventById(id);

  if (!event) notFound();

  return (
    <Modal>
      <EventDetail event={event} />
    </Modal>
  );
}