import { PortalClient } from '@/components/PortalClient';

export default async function PartnerCodePortalPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <PortalClient targetCode={code} />;
}
