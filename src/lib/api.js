const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5100";

async function apiFetch(path, { method = "GET", body, token } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || "Request failed");
  return data;
}

export async function getEvents({ category, search } = {}) {
  const params = new URLSearchParams();
  if (category && category !== "All") params.set("category", category);
  if (search) params.set("search", search);
  const qs = params.toString();
  return apiFetch(`/api/events${qs ? `?${qs}` : ""}`);
}

export async function getEventById(id) {
  try {
    return await apiFetch(`/api/events/${id}`);
  } catch {
    return null;
  }
}

export async function registerUser({ name, email, password }) {
  return apiFetch("/api/auth/register", { method: "POST", body: { name, email, password } });
}

export async function loginUser({ email, password }) {
  return apiFetch("/api/auth/login", { method: "POST", body: { email, password } });
}

export async function getMe(token) {
  return apiFetch("/api/auth/me", { token });
}

export async function toggleFavorite(eventId, token) {
  return apiFetch(`/api/events/${eventId}/favorite`, { method: "POST", token });
}

export async function bookTicket(eventId, { quantity = 1, tierName } = {}, token) {
  return apiFetch(`/api/events/${eventId}/book`, {
    method: "POST",
    body: { quantity, tierName },
    token,
  });
}

export async function getMyOrders(token) {
  return apiFetch("/api/orders/mine", { token });
}
