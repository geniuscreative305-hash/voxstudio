import React from 'react';
import { redirect } from 'next/navigation';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { VoxStudioProvider } from '@/components/providers/VoxStudioProvider';
import { AppShell } from '@/components/layout/AppShell';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, forbidden } = await getAuthenticatedContext();

  if (forbidden) {
    redirect('/unauthorized');
  }

  if (!user) {
    redirect('/login');
  }

  return (
    <VoxStudioProvider userId={user.id} userEmail={user.email ?? ''}>
      <AppShell>{children}</AppShell>
    </VoxStudioProvider>
  );
}
