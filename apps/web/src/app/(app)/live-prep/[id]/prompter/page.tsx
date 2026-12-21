import { LivePrompter } from "@/components/live-prep";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <LivePrompter id={(await params).id} />;
}
