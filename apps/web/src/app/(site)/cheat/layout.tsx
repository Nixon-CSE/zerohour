import type { Metadata } from "next";

export const metadata: Metadata = { title: "Try to cheat" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
