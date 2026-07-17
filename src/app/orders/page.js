"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Calendar, MapPin, Ticket } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { getMyOrders } from "@/lib/api";

export default function OrdersPage() {
  const { user, token, isLoading: authLoading } = useAuth();
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (authLoading || !token) return;
    getMyOrders(token)
      .then(setOrders)
      .catch((err) => setError(err.message));
  }, [authLoading, token]);

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-md px-6 py-20 text-center">
        <p className="text-text-muted">Log in to see your tickets.</p>
        <Link href="/login" className="mt-4 inline-block text-accent hover:text-accent-hover">
          Log in
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="font-display text-2xl font-semibold text-text">My Tickets</h1>

      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}

      {orders === null && !error ? (
        <p className="mt-6 text-sm text-text-muted">Loading your tickets...</p>
      ) : orders?.length === 0 ? (
        <p className="mt-6 text-sm text-text-muted">
          No bookings yet.{" "}
          <Link href="/" className="text-accent hover:text-accent-hover">
            Browse events
          </Link>
        </p>
      ) : (
        <div className="mt-6 space-y-3">
          {orders?.map((order) => (
            <Link
              key={order._id}
              href={`/events/${order.eventId?._id}`}
              className="flex items-center gap-4 rounded-xl border border-border bg-surface p-4 transition hover:border-accent/50"
            >
              <img
                src={order.eventId?.coverImageUrl}
                alt={order.eventId?.title}
                className="h-16 w-16 shrink-0 rounded-lg object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-base font-semibold text-text">
                  {order.eventId?.title}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-text-muted">
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    {order.eventId?.eventDate &&
                      new Date(order.eventId.eventDate).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                  </span>
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" /> {order.eventId?.venue?.name}
                  </span>
                  <span className="flex items-center gap-1">
                    <Ticket className="h-3.5 w-3.5" /> {order.quantity}x {order.tierName}
                  </span>
                </div>
              </div>
              <span className="shrink-0 text-sm font-semibold text-text">
                {order.totalPrice === 0 ? "Free" : `$${order.totalPrice}`}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
