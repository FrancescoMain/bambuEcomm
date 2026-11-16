import type { Metadata } from "next";
import { TiktokPage } from "@/components/admin/tiktok/TiktokPage";

export const metadata: Metadata = { title: "TikTok Shop" };

export default function Page() {
  return <TiktokPage />;
}
