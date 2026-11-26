import { isSuperadminRole } from '@/lib/utils'

function panelForRole(role?: string) {
  if (role === 'operator') return '/operator'
  if (role === 'admin' || isSuperadminRole(role)) return '/admin'
  return null
}

export function panelHome(role?: string) {
  const panel = panelForRole(role)
  return panel && `${panel}/dashboard`
}

export function canOpenPanelPage(pathname: string, role?: string) {
  const panel = panelForRole(role)
  if (!panel || (pathname !== panel && !pathname.startsWith(`${panel}/`))) return false
  if (pathname === '/admin/audit-logs' || pathname.startsWith('/admin/audit-logs/')) {
    return isSuperadminRole(role)
  }
  return true
}
