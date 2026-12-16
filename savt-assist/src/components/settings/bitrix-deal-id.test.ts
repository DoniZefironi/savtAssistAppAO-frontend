import { expect, it } from 'vitest'
import { bitrixDealId } from './bitrix-deal-id'

it.each([
  [' https://portal.example/crm/deal/details/123/?from=search ', '123'],
  ['1234567890123456789', '1234567890123456789'],
  ['https://portal.example/crm/contact/details/123/', null],
  ['https://portal.example/crm/deal/list/?id=123', null],
  ['26_138', null],
  ['https://%', null],
])('распознаёт точную ссылку или ID сделки %s', (value, expected) => {
  expect(bitrixDealId(value)).toBe(expected)
})
