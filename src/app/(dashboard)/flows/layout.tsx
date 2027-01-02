import { enforceGrowthToolsAccess } from '@/lib/auth/growth-tools-guard';

export default async function FlowsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await enforceGrowthToolsAccess('/flows');
  return <>{children}</>;
}
