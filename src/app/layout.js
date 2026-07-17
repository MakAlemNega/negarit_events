import { Geist } from "next/font/google";
import { Fraunces } from "next/font/google";
import "./globals.css";
import Header from "@/components/Header";
import { AuthProvider } from "@/context/AuthContext";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  weight: ["500", "600"],
});

export const metadata = {
  title: "Negarit Events — Discover events worth showing up for",
  description: "A marketplace for event discovery and ticketing.",
};

export default function RootLayout({ children, modal }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${fraunces.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-canvas text-text font-sans">
        <AuthProvider>
          <Header />
          <main className="flex-1">{children}</main>
          {modal}
        </AuthProvider>
      </body>
    </html>
  );
}
