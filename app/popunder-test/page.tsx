import type { Metadata } from "next";
import { PopunderTestClient } from "@/components/PopunderTestClient";

export const metadata: Metadata = {
  title: "Popunder Click Simulator — Traffic Guard Test Page",
  description: "Test mobile and desktop background popunder redirects safely.",
  referrer: "strict-origin-when-cross-origin",
  robots: "noindex, nofollow",
};

export default function PopunderTestPage() {
  return <PopunderTestClient />;
}
