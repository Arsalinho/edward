import fs from 'node:fs'
import os from 'node:os'
import type { SystemInfo } from '../../shared/types'
import { runPowerShellJson } from './powershell'
import { macBattery, macVolumes } from '../platform/macos'

function cpuTimes() {
  return os.cpus().reduce(
    (acc, c) => {
      const t = c.times
      acc.idle += t.idle
      acc.total += t.user + t.nice + t.sys + t.idle + t.irq
      return acc
    },
    { idle: 0, total: 0 }
  )
}

async function cpuLoad(sampleMs = 250): Promise<number> {
  const a = cpuTimes()
  await new Promise((r) => setTimeout(r, sampleMs))
  const b = cpuTimes()
  const total = b.total - a.total
  if (total <= 0) return 0
  return Math.round((1 - (b.idle - a.idle) / total) * 100)
}

async function disks(): Promise<SystemInfo['disks']> {
  const out: SystemInfo['disks'] = []
  const mounts =
    process.platform === 'darwin'
      ? await macVolumes()
      : Array.from({ length: 24 }, (_, i) => `${String.fromCharCode(67 + i)}:\\`)
  for (const mount of mounts) {
    try {
      if (!fs.existsSync(mount)) continue
      const s = fs.statfsSync(mount)
      const total = s.blocks * s.bsize
      if (total > 0) out.push({ mount, total, free: s.bavail * s.bsize })
    } catch {
      /* unidad no lista (lector vacío, red caída…) */
    }
  }
  return out
}

let batteryCache: { at: number; value?: SystemInfo['battery'] } = { at: 0 }

async function battery(): Promise<SystemInfo['battery']> {
  if (Date.now() - batteryCache.at < 60_000) return batteryCache.value
  if (process.platform === 'darwin') {
    batteryCache = { at: Date.now(), value: await macBattery() }
    return batteryCache.value
  }
  try {
    const rows = await runPowerShellJson<{ EstimatedChargeRemaining: number; BatteryStatus: number }>(
      'Get-CimInstance -ClassName Win32_Battery | Select-Object EstimatedChargeRemaining, BatteryStatus | ConvertTo-Json -Compress',
      { timeoutMs: 8000 }
    )
    const b = rows[0]
    batteryCache = {
      at: Date.now(),
      value: b ? { percent: b.EstimatedChargeRemaining, charging: [2, 6, 7, 8, 9].includes(b.BatteryStatus) } : undefined
    }
  } catch {
    batteryCache = { at: Date.now(), value: undefined }
  }
  return batteryCache.value
}

export async function getSystemInfo(): Promise<SystemInfo> {
  const [load, bat, diskList] = await Promise.all([cpuLoad(), battery(), disks()])
  const cpus = os.cpus()
  const intl = Intl.DateTimeFormat().resolvedOptions()
  return {
    hostname: os.hostname(),
    username: os.userInfo().username,
    platform: os.platform(),
    release: os.release(),
    arch: os.arch(),
    cpuModel: cpus[0]?.model.trim() ?? 'Desconocido',
    cpuCores: cpus.length,
    cpuLoadPercent: load,
    totalMemory: os.totalmem(),
    freeMemory: os.freemem(),
    uptimeSeconds: Math.round(os.uptime()),
    disks: diskList,
    battery: bat,
    now: Date.now(),
    timezone: intl.timeZone,
    locale: intl.locale
  }
}
