import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { apiClient, ensureFreshToken, PASSWORD_CHANGE_REQUIRED_EVENT, refreshTokens, setAccessToken } from './client'

// JWT без подписи: клиент читает только payload.exp.
function jwt(expSecondsFromNow: number | null, sub?: string): string {
  const payload = { sub, ...(expSecondsFromNow === null ? {} : { exp: Math.floor(Date.now() / 1000) + expSecondsFromNow }) }
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  return `${enc({ alg: 'none' })}.${enc(payload)}.sig`
}

function rejection(status: number, detail: string, config = {} as InternalAxiosRequestConfig) {
  return new AxiosError(detail, undefined, config, undefined, { status, data: { detail }, statusText: '', headers: {}, config })
}

describe('ensureFreshToken', () => {
  const post = vi.spyOn(axios, 'post')

  beforeEach(() => {
    post.mockReset()
    post.mockResolvedValue({ data: { access_token: jwt(3600) } })
    vi.stubGlobal('window', { dispatchEvent: vi.fn(), location: { origin: 'https://panel.example', replace: vi.fn(), reload: vi.fn() } })
  })

  afterEach(() => {
    setAccessToken(null)
    vi.unstubAllGlobals()
  })

  it('токен живёт дольше порога — refresh не вызывается', async () => {
    setAccessToken(jwt(3600))
    await ensureFreshToken()
    expect(post).not.toHaveBeenCalled()
  })

  it('токен истекает меньше чем через 5 минут — обновляется', async () => {
    setAccessToken(jwt(60))
    await ensureFreshToken()
    expect(post).toHaveBeenCalledWith('/api/auth/refresh')
  })

  it('токен уже истёк — обновляется', async () => {
    setAccessToken(jwt(-10))
    await ensureFreshToken()
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('токена нет вообще — обновляется', async () => {
    setAccessToken(null)
    await ensureFreshToken()
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('токен без exp или не JWT считается живым, чтобы не уйти в цикл refresh', async () => {
    setAccessToken(jwt(null))
    await ensureFreshToken()
    setAccessToken('не-jwt')
    await ensureFreshToken()
    expect(post).not.toHaveBeenCalled()
  })

  it('свой порог minMs учитывается', async () => {
    setAccessToken(jwt(600))
    await ensureFreshToken(30 * 60_000)
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('если API отклонил refresh — отправляет на /login и пробрасывает ошибку', async () => {
    post.mockRejectedValue(rejection(401, '401'))
    setAccessToken(null)
    await expect(ensureFreshToken()).rejects.toThrow('401')
    expect(window.location.replace).toHaveBeenCalledWith(new URL('https://panel.example/login'))
  })

  it('сетевой сбой не завершает сессию и допускает повторный refresh', async () => {
    post.mockRejectedValueOnce(new Error('offline'))
    await expect(refreshTokens()).rejects.toThrow('offline')
    expect(window.location.replace).not.toHaveBeenCalled()
    await expect(refreshTokens()).resolves.toEqual(expect.any(String))
  })

  it('вкладка объединяет параллельные обновления одной сессии', async () => {
    const [first, second] = await Promise.all([refreshTokens(), refreshTokens()])
    expect(post).toHaveBeenCalledTimes(1)
    expect(first).toBe(second)
  })

  it('при смене владельца cookie перезагружает панель без повтора старого запроса', async () => {
    setAccessToken(jwt(3600, 'first'))
    post.mockResolvedValue({ data: { access_token: jwt(3600, 'second') } })
    await expect(refreshTokens()).rejects.toMatchObject({ code: 'ERR_CANCELED' })
    expect(window.location.reload).toHaveBeenCalledOnce()
  })

  it('401 с неверным текущим паролем возвращается форме без refresh', async () => {
    await expect(apiClient.post('/auth/password-change', {}, {
      adapter: async (config) => { throw rejection(401, 'Неверный текущий пароль', config) },
    })).rejects.toMatchObject({ response: { status: 401 } })
    expect(post).not.toHaveBeenCalled()
  })

  it('сигнал обязательной смены получает только соответствующий ответ 403', async () => {
    for (const detail of ['Недостаточно прав', 'Требуется смена пароля: задайте новый пароль в профиле']) {
      await expect(apiClient.get('/admin/projects', {
        adapter: async (config) => { throw rejection(403, detail, config) },
      })).rejects.toMatchObject({ response: { status: 403 } })
    }
    expect(window.dispatchEvent).toHaveBeenCalledOnce()
    expect(window.dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: PASSWORD_CHANGE_REQUIRED_EVENT }))
  })
})
