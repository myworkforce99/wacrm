import { enforceGrowthToolsAccess } from '@/lib/auth/growth-tools-guard';

export default async function AutomationsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await enforceGrowthToolsAccess('/automations');
  return <>{children}</>;
}
