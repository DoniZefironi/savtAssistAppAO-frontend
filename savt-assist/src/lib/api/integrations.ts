import { apiClient } from './client'

export interface BitrixIntegration {
  webhook_configured: boolean
  project_key_configured: boolean
  last_run: {
    status: 'succeeded' | 'partial' | 'failed'
    finished_at: string
    last_success_at: string | null
    checked: number
    created: number
    failed: number
  } | null
}

export interface BitrixDealCheck {
  status: 'ready' | 'linked' | 'archived' | 'unavailable' | 'unrecognized_number' | 'imported'
  deal_id: string
  title: string | null
  production_number: string | null
  project_id: number | null
}

export interface BitrixDealSearchResult {
  deal_id: string
  title: string | null
  production_number: string | null
  company_name: string | null
}

interface MqttDiagnostic {
  status: 'not_configured' | 'no_data' | 'stale' | 'recent'
  last_register_at: string | null
  stale_after_seconds: number
  missing_fields: ('host' | 'port' | 'topic')[]
}

export const integrationsApi = {
  async bitrix(): Promise<BitrixIntegration> {
    return (await apiClient.get('/admin/integrations/bitrix')).data
  },

  async searchDeals(query: string, signal?: AbortSignal): Promise<BitrixDealSearchResult[]> {
    const { data } = await apiClient.get<BitrixDealSearchResult[]>('/admin/integrations/bitrix/deals', {
      params: { q: query },
      signal,
    })
    return data
  },

  async checkDeal(id: string): Promise<BitrixDealCheck> {
    return (await apiClient.get(`/admin/integrations/bitrix/deals/${id}`)).data
  },

  async importDeal(id: string): Promise<BitrixDealCheck> {
    return (await apiClient.post(`/admin/integrations/bitrix/deals/${id}/import`)).data
  },

  async mqtt(cabinetId: number): Promise<MqttDiagnostic> {
    return (await apiClient.get(`/admin/integrations/mqtt/${cabinetId}`)).data
  },
}
