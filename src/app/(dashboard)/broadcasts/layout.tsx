import { enforceGrowthToolsAccess } from '@/lib/auth/growth-tools-guard';

export default async function BroadcastsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await enforceGrowthToolsAccess('/broadcasts');
  return <>{children}</>;
}
