import { redirect } from 'next/navigation';

export default async function DataDeletionStatusRedirect({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; code?: string }>;
}) {
  const params = await searchParams;
  const code = params.code || params.id;
  if (code) {
    redirect(`/data-deletion?code=${encodeURIComponent(code)}`);
  }
  redirect('/data-deletion');
}
