export const mockEvents = [
  {
    _id: "evt1",
    title: "Neon Pulse Music Festival",
    category: "Music",
    venue: { name: "Griffith Park, LA", address: "4730 Crystal Springs Dr, Los Angeles, CA" },
    eventDate: "2026-07-18T18:00:00.000Z",
    coverImageUrl:
      "https://images.unsplash.com/photo-1533174072545-7a4b6ad7a6c3?w=600",
    ticketTiers: [{ price: 45, remainingCapacity: 1240, totalCapacity: 1500 }],
    computedBadge: "trending",
    inviteOnly: false,
    organizer: "Pulse Collective",
    description:
      "Three stages, twelve acts, and one night under the LA sky. Neon Pulse brings together the city's best electronic and indie acts for an open-air festival with immersive light installations and local food vendors on-site.",
  },
  {
    _id: "evt2",
    title: "BuildFuture Tech Summit 2026",
    category: "Tech",
    venue: { name: "Moscone Center, SF", address: "747 Howard St, San Francisco, CA" },
    eventDate: "2026-07-22T09:00:00.000Z",
    coverImageUrl:
      "https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=600",
    ticketTiers: [{ price: 120, remainingCapacity: 3800, totalCapacity: 4000 }],
    computedBadge: "selling_fast",
    inviteOnly: false,
    organizer: "BuildFuture Media",
    description:
      "A full day of keynotes and workshops from founders and engineers shaping the next generation of software. Tracks cover AI infrastructure, developer tooling, and scaling engineering teams, with a startup showcase running throughout the venue.",
  },
  {
    _id: "evt3",
    title: "Night Market & Street Food Crawl",
    category: "Food & Drink",
    venue: { name: "Brooklyn Navy Yard, NY", address: "63 Flushing Ave, Brooklyn, NY" },
    eventDate: "2026-07-25T17:00:00.000Z",
    coverImageUrl:
      "https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=600",
    ticketTiers: [{ price: 0, remainingCapacity: 620, totalCapacity: 800 }],
    computedBadge: null,
    inviteOnly: false,
    organizer: "NYC Night Markets",
    description:
      "Forty vendors, live music, and a beer garden take over the Navy Yard for an evening of street food from across the city. Free entry, cash and card accepted at every stall.",
  },
  {
    _id: "evt4",
    title: "Abstract Futures — Group Show",
    category: "Art",
    venue: { name: "The Shed, New York", address: "545 W 30th St, New York, NY" },
    eventDate: "2026-08-01T11:00:00.000Z",
    coverImageUrl:
      "https://images.unsplash.com/photo-1541961017774-22349e4a1262?w=600",
    ticketTiers: [{ price: 18, remainingCapacity: 390, totalCapacity: 450 }],
    computedBadge: "popular",
    inviteOnly: false,
    organizer: "The Shed",
    description:
      "A group exhibition featuring emerging abstract painters and sculptors exploring themes of memory and technology. Gallery talks run hourly, with the artists in attendance for the opening.",
  },
  {
    _id: "evt5",
    title: "City Night Relay 5K",
    category: "Sports",
    venue: { name: "Millennium Park, Chicago", address: "201 E Randolph St, Chicago, IL" },
    eventDate: "2026-08-03T20:00:00.000Z",
    coverImageUrl:
      "https://images.unsplash.com/photo-1461896836934-ffe607ba8211?w=600",
    ticketTiers: [{ price: 30, remainingCapacity: 210, totalCapacity: 500 }],
    computedBadge: "popular",
    inviteOnly: false,
    organizer: "Chicago Runners Club",
    description:
      "A lit-up 5K relay through downtown Chicago, run in teams of four under the skyline at night. Entry includes a race tee, finisher medal, and after-party at the park pavilion.",
  },
  {
    _id: "evt6",
    title: "Founders' Circle Dinner",
    category: "Networking",
    venue: { name: "The Battery, San Francisco", address: "717 Battery St, San Francisco, CA" },
    eventDate: "2026-08-05T19:00:00.000Z",
    coverImageUrl:
      "https://images.unsplash.com/photo-1519671482749-fd09be7ccebf?w=600",
    ticketTiers: [{ price: 200, remainingCapacity: 24, totalCapacity: 40 }],
    computedBadge: null,
    inviteOnly: true,
    organizer: "The Battery",
    description:
      "An invite-only seated dinner for early-stage founders and select investors, with a moderated conversation over a five-course menu. Attendance is capped at forty guests to keep the room intimate.",
  },
  {
    _id: "evt7",
    title: "Late Night Stand-Up Showcase",
    category: "Comedy",
    venue: { name: "The Fillmore, San Francisco", address: "1805 Geary Blvd, San Francisco, CA" },
    eventDate: "2026-07-16T22:00:00.000Z",
    coverImageUrl:
      "https://images.unsplash.com/photo-1585699324551-f6c309eedeca?w=600",
    ticketTiers: [{ price: 25, remainingCapacity: 88, totalCapacity: 200 }],
    computedBadge: "tonight",
    inviteOnly: false,
    organizer: "Fillmore Comedy Nights",
    description:
      "A late-night lineup of six touring comedians closing out with a headliner set. Doors open at 9:30, seating is general admission, and the bar stays open through the show.",
  },
  {
    _id: "evt8",
    title: "Midnight Warehouse Set",
    category: "Music",
    venue: { name: "Bushwick, Brooklyn", address: "17 Meadow St, Brooklyn, NY" },
    eventDate: "2026-07-19T23:00:00.000Z",
    coverImageUrl:
      "https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?w=600",
    ticketTiers: [{ price: 35, remainingCapacity: 150, totalCapacity: 600 }],
    computedBadge: "popular",
    inviteOnly: false,
    organizer: "Warehouse Collective",
    description:
      "An underground techno set running until sunrise in a converted Bushwick warehouse, with a rotating lineup of local and touring DJs across two rooms.",
  },
];
