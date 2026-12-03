import { JoinClient } from '@/components/JoinClient';

export default async function JoinProgramPage({
  params,
}: {
  params: Promise<{ program: string }>;
}) {
  const { program } = await params;
  return <JoinClient programSlug={program} />;
}
