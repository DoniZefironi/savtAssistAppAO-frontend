import { describe, expect, it } from 'vitest'
import { canOpenPanelPage, panelHome } from './panel-access'

describe('panel routes', () => {
  it('allows only the superadmin to open the audit log', () => {
    expect(canOpenPanelPage('/admin/audit-logs', 'superadmin')).toBe(true)
    expect(canOpenPanelPage('/admin/audit-logs', 'super_admin')).toBe(true)
    expect(canOpenPanelPage('/admin/audit-logs', 'admin')).toBe(false)
    expect(canOpenPanelPage('/admin/audit-logs', 'operator')).toBe(false)
  })

  it('allows only the superadmin to open monitoring', () => {
    expect(canOpenPanelPage('/admin/system', 'superadmin')).toBe(true)
    expect(canOpenPanelPage('/admin/system', 'admin')).toBe(false)
    expect(canOpenPanelPage('/admin/system/details', 'admin')).toBe(false)
  })

  it('restricts each staff role to its own panel', () => {
    expect(canOpenPanelPage('/operator/projects/32', 'operator')).toBe(true)
    expect(canOpenPanelPage('/admin/settings', 'admin')).toBe(true)
    expect(canOpenPanelPage('/admin/settings', 'operator')).toBe(false)
    expect(canOpenPanelPage('/operator/chats', 'superadmin')).toBe(false)
    expect(canOpenPanelPage('/admin/dashboard', 'user')).toBe(false)
    expect(canOpenPanelPage('/admin/dashboard')).toBe(false)
    expect(panelHome('operator')).toBe('/operator/dashboard')
  })
})
