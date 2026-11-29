import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Battery, BatteryCharging, Clock, Cpu, HardDrive, MemoryStick, Monitor, User } from 'lucide-react'
import type { SystemInfo } from '@shared/types'
import { formatBytes } from '@shared/text'
import { api, errorMessage } from '../../lib/api'
import { formatUptime } from '../../lib/utils'
import { Panel } from '../../components/ui/Panel'
import { ErrorState, Skeleton } from '../../components/ui/Feedback'

function Ring({ value, label, sub }: { value: number; label: string; sub: string }) {
  const r = 46
  const c = 2 * Math.PI * r
  const color = value > 85 ? 'var(--danger)' : value > 65 ? 'var(--warning)' : 'var(--accent)'
  return (
    <div className="flex flex-col items-center gap-2">
      <svg width="120" height="120" viewBox="0 0 120 120" className="-rotate-90">
        <circle cx="60" cy="60" r={r} stroke="rgb(var(--border-rgb)/0.1)" strokeWidth="9" fill="none" />
        <motion.circle
          cx="60"
          cy="60"
          r={r}
          stroke={color}
          strokeWidth="9"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          animate={{ strokeDashoffset: c * (1 - value / 100) }}
          transition={{ duration: 0.9 }}
          style={{ filter: `drop-shadow(0 0 6px ${color})` }}
        />
      </svg>
      <div className="-mt-[88px] mb-[46px] text-center">
        <div className="font-display text-2xl font-semibold tabular-nums">{Math.round(value)}%</div>
      </div>
      <div className="text-center">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-muted">{sub}</div>
      </div>
    </div>
  )
}

/** Información del equipo en tiempo real. */
export function MachinePanel() {
  const [info, setInfo] = useState<SystemInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    const load = () =>
      api.system
        .info()
        .then((i) => alive && (setInfo(i), setError(null)))
        .catch((err) => alive && setError(errorMessage(err)))
    void load()
    const id = window.setInterval(load, 4000)
    return () => {
      alive = false
      window.clearInterval(id)
    }
  }, [])

  if (error) return <ErrorState message={error} />
  if (!info) return <Skeleton className="h-64" />
  const used = info.totalMemory - info.freeMemory
  const rows = [
    { icon: <Monitor size={15} />, label: 'Equipo', value: `${info.hostname} · Windows ${info.release} (${info.arch})` },
    { icon: <User size={15} />, label: 'Usuario', value: info.username },
    { icon: <Cpu size={15} />, label: 'Procesador', value: `${info.cpuModel} · ${info.cpuCores} hilos` },
    { icon: <Clock size={15} />, label: 'Encendido', value: formatUptime(info.uptimeSeconds) },
    { icon: <Clock size={15} />, label: 'Zona horaria', value: `${info.timezone} · ${new Date(info.now).toLocaleString('es-ES')}` }
  ]
  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto pr-1">
      <Panel className="flex flex-wrap items-center justify-around gap-6 p-6">
        <Ring value={info.cpuLoadPercent} label="CPU" sub={`${info.cpuCores} hilos`} />
        <Ring value={(used / info.totalMemory) * 100} label="Memoria" sub={`${formatBytes(used)} de ${formatBytes(info.totalMemory)}`} />
        {info.disks[0] && (
          <Ring
            value={((info.disks[0].total - info.disks[0].free) / info.disks[0].total) * 100}
            label={`Disco ${info.disks[0].mount.slice(0, 2)}`}
            sub={`${formatBytes(info.disks[0].free)} libres`}
          />
        )}
        {info.battery && (
          <div className="flex flex-col items-center gap-2">
            {info.battery.charging ? <BatteryCharging size={44} className="text-accent" /> : <Battery size={44} className="text-accent" />}
            <div className="font-display text-2xl font-semibold">{info.battery.percent}%</div>
            <div className="text-xs text-muted">{info.battery.charging ? 'Cargando' : 'Batería'}</div>
          </div>
        )}
      </Panel>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel className="p-5">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
              <span className="text-accent">{r.icon}</span>
              <span className="w-28 shrink-0 text-xs text-muted">{r.label}</span>
              <span className="selectable min-w-0 truncate text-sm">{r.value}</span>
            </div>
          ))}
        </Panel>
        <Panel className="p-5">
          {info.disks.map((d) => (
            <div key={d.mount} className="mb-3 last:mb-0">
              <div className="mb-1.5 flex items-center gap-2 text-xs">
                <HardDrive size={14} className="text-accent" />
                <span className="font-medium">{d.mount}</span>
                <span className="ml-auto text-muted">
                  {formatBytes(d.free)} libres de {formatBytes(d.total)}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/7">
                <div className="h-full rounded-full bg-accent" style={{ width: `${((d.total - d.free) / d.total) * 100}%` }} />
              </div>
            </div>
          ))}
          <div className="mt-4 flex items-center gap-2 text-xs text-muted">
            <MemoryStick size={14} className="text-accent" /> Libre: {formatBytes(info.freeMemory)}
          </div>
        </Panel>
      </div>
    </div>
  )
}
