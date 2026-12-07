export function formatDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`
}

// Отгрузка проекта одной строкой. Порядок важен: факт вытесняет план, а когда
// нет ни того ни другого — это не «пусто», а осмысленное «ещё не запланирована»,
// иначе непонятно, то ли даты нет, то ли её не подтянули из сделки.
export function shipmentLabel(
  plannedAt: string | null | undefined,
  actualAt: string | null | undefined,
): { text: string; state: 'shipped' | 'planned' | 'unplanned' } {
  if (actualAt) return { text: `Отгружен ${formatDate(actualAt)}`, state: 'shipped' }
  if (plannedAt) return { text: `Отгрузка ${formatDate(plannedAt)}`, state: 'planned' }
  return { text: 'Отгрузка не запланирована', state: 'unplanned' }
}
