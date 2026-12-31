import { enforceGrowthToolsAccess } from '@/lib/auth/growth-tools-guard';

export default async function AgentsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await enforceGrowthToolsAccess('/agents');
  return <>{children}</>;
}
