import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "14 — Lebanese card game",
  description: "Play the Lebanese rummy card game 14 against the computer or with family and friends.",
};

export default function FourteenLayout({ children }: { children: React.ReactNode }) {
  return children;
}
