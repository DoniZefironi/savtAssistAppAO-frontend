'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Toaster } from '@/components/ui/sonner'
import { ModalBackdrop } from '@/components/ui/app-modal'
import { ConfirmHost } from '@/components/ui/confirm-dialog'
import { useAuthStore } from '@/lib/store/auth'

export function SessionQueryProvider({ userId, children }: { userId: number; children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, staleTime: 30_000 },
        },
      })
  )

  useEffect(() => useAuthStore.subscribe(({ user }) => {
    if (user?.id !== userId || user.must_change_password) queryClient.clear()
  }), [queryClient, userId])

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <ModalBackdrop />
      <ConfirmHost />
      <Toaster richColors position="top-right" />
    </>
  )
}
