import { expect, it, vi } from 'vitest'
import { apiClient } from './client'
import { requestsApi } from './requests'

vi.mock('./client', () => ({ apiClient: { post: vi.fn() } }))

it('одобрение сброса возвращает временный пароль и отправляет комментарий только при наличии', async () => {
  const post = vi.mocked(apiClient.post)
  post.mockResolvedValue({ data: { temporary_password: 'test-only-password' } })

  await expect(requestsApi.approvePasswordResetRequest(17, null)).resolves.toEqual({ temporary_password: 'test-only-password' })
  expect(post).toHaveBeenNthCalledWith(1, '/admin/password-reset-requests/17/approve', {})

  await requestsApi.approvePasswordResetRequest(18, 'Проверено звонком')
  expect(post).toHaveBeenNthCalledWith(2, '/admin/password-reset-requests/18/approve', { admin_response: 'Проверено звонком' })
})
