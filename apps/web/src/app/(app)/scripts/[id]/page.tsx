import { ScriptEditor } from "@/components/scripts/script-editor";

export default async function ScriptDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ liveSession?: string | string[] }>;
}) {
  const [{ id }, { liveSession }] = await Promise.all([params, searchParams]);
  const prepId = typeof liveSession === "string" && /^[a-f0-9-]{36}$/i.test(liveSession)
    ? liveSession
    : undefined;
  return <ScriptEditor key={id} scriptId={id} prepId={prepId} />;
}
