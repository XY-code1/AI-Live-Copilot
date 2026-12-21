import { LivePreparation } from "@/components/live-prep";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <LivePreparation id={(await params).id} />;
}
