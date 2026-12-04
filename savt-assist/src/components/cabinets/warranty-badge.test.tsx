import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { WarrantyBadge } from './warranty-badge'

describe('WarrantyBadge', () => {
  it('не показывает бейдж у шкафа без гарантии', () => {
    const html = renderToStaticMarkup(<WarrantyBadge warrantyEndsAt={null} warrantyStatus="none" />)

    expect(html).toBe('')
  })

  it('использует дату при неизвестном статусе', () => {
    const html = renderToStaticMarkup(
      <WarrantyBadge warrantyEndsAt="2000-01-01T00:00:00Z" warrantyStatus="unknown" />,
    )

    expect(html).toContain('Истекла')
  })

  it('показывает известный статус даже без даты', () => {
    const html = renderToStaticMarkup(<WarrantyBadge warrantyEndsAt={null} warrantyStatus="active" />)

    expect(html).toContain('Активна')
  })
})
