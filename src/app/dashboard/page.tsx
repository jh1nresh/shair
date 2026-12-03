import { DashboardClient } from '@/components/DashboardClient';

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const params = await searchParams;
  return <DashboardClient initialTab={params.tab} />;
}
