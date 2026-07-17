import Link from "next/link";

const CATEGORIES = [
  "All", "Music", "Tech", "Food & Drink", "Art", "Sports",
  "Networking", "Comedy", "Film", "Wellness", "Dance", "Business",
];

export default function CategoryTabs({ active = "All" }) {
  return (
    <div className="flex gap-2 overflow-x-auto border-b border-border px-6 py-3 scrollbar-hide">
      {CATEGORIES.map((cat) => {
        const isActive = cat === active;
        const href = cat === "All" ? "/" : `/?category=${encodeURIComponent(cat)}`;
        return (
          <Link
            key={cat}
            href={href}
            className={`whitespace-nowrap rounded-full px-4 py-1.5 text-sm transition ${
              isActive
                ? "bg-accent text-white"
                : "text-text-muted hover:bg-surface hover:text-text"
            }`}
          >
            {cat}
          </Link>
        );
      })}
    </div>
  );
}