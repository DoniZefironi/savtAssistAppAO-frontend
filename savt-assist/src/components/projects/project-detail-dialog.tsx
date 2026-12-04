'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AppModal } from '@/components/ui/app-modal'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { projectsApi, type ProjectCabinetFilters } from '@/lib/api/projects'
import { formatDate } from '@/lib/warranty'
import { CabinetDetailDialog } from '@/components/cabinets/cabinet-detail-dialog'
import { ProjectQrDialog } from './project-qr-dialog'
import { ProjectDealInfo } from './project-deal-info'
import { ProjectLoadError } from './project-load-error'
import type { Project } from '@/types'

interface Props {
  projectId: number | null
  isAdmin: boolean
  filters?: ProjectCabinetFilters
  onClose: () => void
}

export function ProjectDetailDialog({ projectId, isAdmin, filters, onClose }: Props) {
  return (
    <AppModal open={projectId !== null} onClose={onClose} label={`Проект #${projectId}`}>
      {projectId !== null && <DetailContent projectId={projectId} isAdmin={isAdmin} filters={filters} />}
    </AppModal>
  )
}

function DetailContent({ projectId, isAdmin, filters }: { projectId: number; isAdmin: boolean; filters?: ProjectCabinetFilters }) {
  const [showQr, setShowQr] = useState(false)
  const [subCabinetId, setSubCabinetId] = useState<number | null>(null)

  // Фильтры из списка "Проекты ШУ" пробрасываются сюда — если задан has_documents/
  // has_photos/... и т.п., карточка проекта показывает только подходящие шкафы
  // (бэкенд ожидаемо фильтрует cabinets в ответе, см. lib/api/projects.ts)
  const { data: project, isLoading, error, refetch } = useQuery({
    queryKey: ['project', projectId, filters],
    queryFn: () => projectsApi.getOne(projectId, filters),
  })

  const { data: parentProject } = useQuery({
    queryKey: ['project-parent-name', project?.parent_project_id],
    queryFn: () => projectsApi.getOne(project!.parent_project_id!),
    enabled: project?.parent_project_id != null,
  })

  if (isLoading) return <DetailSkeleton />
  if (!project) return <ProjectLoadError error={error} onRetry={() => { void refetch() }} />

  const qrProject: Project = {
    id: project.id,
    name: project.name,
    unique_code: project.unique_code,
    cabinet_count: project.cabinets.length,
    created_at: project.created_at,
    production_number: project.production_number,
    company_name: project.company_name,
    shipment_planned_at: project.shipment_planned_at,
    shipment_actual_at: project.shipment_actual_at,
    warranty_ends_at: project.warranty_ends_at,
    warranty_status: project.warranty_status,
  }

  return (
    <div className="flex flex-col max-h-[85vh] min-w-0">
      <div className="bg-linear-to-r from-[#4A8FE7] to-[#1B3A72] px-4 sm:px-6 py-4 sm:py-5 shrink-0">
        <div className="flex items-start gap-3 sm:gap-4 pr-8">
          <div className="w-10 h-10 sm:w-12 sm:h-12 bg-white/15 rounded-xl flex items-center justify-center shrink-0 mt-0.5">
            <FolderIcon className="w-6 h-6 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            {/* Название — только из Bitrix, здесь не редактируется (см. README-backend.md) */}
            <p className="font-bold text-lg text-white leading-tight truncate">{project.name}</p>
            <p className="text-sm text-white/60 mt-0.5">{project.cabinets.length} шкафов · создан {formatDate(project.created_at)}</p>
            {project.parent_project_id != null && (
              <p className="text-xs text-white/50 mt-0.5">Внутри проекта: {parentProject?.name ?? '…'}</p>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="px-4 sm:px-6 pt-3">
          <ProjectDealInfo project={project} />
        </div>
        <div className="px-4 sm:px-6 py-3 flex items-center justify-between gap-2 text-xs text-slate-400">
          <span>
            Папка на NAS: {project.folder_synced_at ? `синхронизирована ${formatDate(project.folder_synced_at)}` : 'ещё не синхронизирована'}
          </span>
          <Button variant="outline" onClick={() => setShowQr(true)} className="gap-2 cursor-pointer">
            <QrIcon className="w-4 h-4" />
            Показать QR
          </Button>
        </div>
        <div className="divide-y divide-slate-50 dark:divide-slate-700/50">
          {project.cabinets.length === 0 && (
            <p className="px-4 sm:px-6 py-6 text-sm text-slate-300 italic text-center">В проекте пока нет шкафов</p>
          )}
          {project.cabinets.map((c) => (
            <button
              key={c.id}
              onClick={() => setSubCabinetId(c.id)}
              className="w-full flex items-center justify-between gap-3 px-4 sm:px-6 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors text-left cursor-pointer group"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate group-hover:text-[#1B3A72] dark:group-hover:text-blue-400">
                  {c.admin_internal_name ?? c.object_number}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">{c.object_number}{c.type ? ` · ${c.type}` : ''}</p>
              </div>
              <svg className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 shrink-0 group-hover:text-[#1B3A72] dark:group-hover:text-blue-400 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
              </svg>
            </button>
          ))}
        </div>
      </div>

      {showQr && <ProjectQrDialog project={qrProject} onClose={() => setShowQr(false)} />}
      {subCabinetId !== null && <CabinetDetailDialog cabinetId={subCabinetId} isAdmin={isAdmin} onClose={() => setSubCabinetId(null)} />}
    </div>
  )
}

function DetailSkeleton() {
  return (
    <div>
      <div className="bg-linear-to-r from-[#4A8FE7] to-[#1B3A72] px-6 py-5">
        <div className="flex items-center gap-4">
          <Skeleton className="w-12 h-12 rounded-xl bg-white/20" />
          <div className="space-y-2 flex-1">
            <Skeleton className="h-5 w-40 bg-white/20" />
            <Skeleton className="h-3 w-24 bg-white/20" />
          </div>
        </div>
      </div>
      <div className="px-6 py-4 space-y-3">
        {[1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
      </div>
    </div>
  )
}

function FolderIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 9.776c.112-.017.227-.026.344-.026h15.812c.117 0 .232.009.344.026m-16.5 0a2.25 2.25 0 00-1.883 2.542l.857 6a2.25 2.25 0 002.227 1.932H19.05a2.25 2.25 0 002.227-1.932l.857-6a2.25 2.25 0 00-1.883-2.542m-16.5 0V6A2.25 2.25 0 015.25 3.75h5.379a1.5 1.5 0 011.06.44l2.122 2.12a1.5 1.5 0 001.06.44H18.75A2.25 2.25 0 0121 9v.776" />
    </svg>
  )
}
function QrIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 013.75 9.375v-4.5zM3.75 14.625c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5a1.125 1.125 0 01-1.125-1.125v-4.5zM13.5 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0113.5 9.375v-4.5z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 6.75h.75v.75h-.75v-.75zM6.75 16.5h.75v.75h-.75v-.75zM16.5 6.75h.75v.75h-.75v-.75zM13.5 13.5h.75v.75h-.75v-.75zM13.5 19.5h.75v.75h-.75v-.75zM19.5 13.5h.75v.75h-.75v-.75zM19.5 19.5h.75v.75h-.75v-.75zM16.5 16.5h.75v.75h-.75v-.75z" />
    </svg>
  )
}
