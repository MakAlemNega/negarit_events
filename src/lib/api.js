import { mockEvents } from "./mockEvents";

export async function getEvents({ category, search } = {}) {
  if (USE_MOCK) {
    let results = mockEvents;
    if (category && category !== "All") {
      results = results.filter((e) => e.category === category);
    }
    if (search) {
      const q = search.toLowerCase();
      results = results.filter(
        (e) => e.title.toLowerCase().includes(q) || e.venue.name.toLowerCase().includes(q)
      );
    }
    return results;
  }

  const params = new URLSearchParams();
  if (category && category !== "All") params.set("category", category);
  if (search) params.set("search", search);
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/events?${params}`);
  if (!res.ok) throw new Error("Failed to fetch events");
  return res.json();
}

export async function getEventById(id) {
  if (USE_MOCK) {
    return mockEvents.find((e) => e._id === id) || null;
  }

  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/events/${id}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Failed to fetch event");
  return res.json();
}

const USE_MOCK = true; // same flag as getEvents — flip once backend is ready
const MOCK_USERS_KEY = "negarit_mock_users";

function delay(ms) { return new Promise((r) => setTimeout(r, ms)); }
function getMockUsers() {
  if (typeof window === "undefined") return [];
  return JSON.parse(localStorage.getItem(MOCK_USERS_KEY) || "[]");
}
function saveMockUsers(users) {
  localStorage.setItem(MOCK_USERS_KEY, JSON.stringify(users));
}

export async function registerUser({ name, email, password }) {
  if (USE_MOCK) {
    await delay(400);
    const users = getMockUsers();
    if (users.find((u) => u.email === email)) {
      throw new Error("An account with this email already exists");
    }
    const newUser = { id: crypto.randomUUID(), name, email, password, role: "customer" };
    saveMockUsers([...users, newUser]);
    return { token: `mock-token-${newUser.id}`, user: { id: newUser.id, name, email, role: "customer" } };
  }

  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Registration failed");
  return data;
}

export async function loginUser({ email, password }) {
  if (USE_MOCK) {
    await delay(400);
    const found = getMockUsers().find((u) => u.email === email && u.password === password);
    if (!found) throw new Error("Invalid email or password");
    return { token: `mock-token-${found.id}`, user: { id: found.id, name: found.name, email: found.email, role: found.role } };
  }

  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Login failed");
  return data;
}