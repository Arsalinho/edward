import { describe, expect, it } from 'vitest'
import { parseMacWindows, parsePmset } from '../../src/main/platform/macos'
import { isExecutablePath } from '../../src/main/editor/pathGuard'
import { resolveApp } from '../../src/main/windows/appMatching'
import type { AppEntry } from '../../src/shared/types'

describe('macOS', () => {
  it('interpreta la batería de pmset', () => {
    expect(parsePmset("Now drawing from 'Battery Power'\n -InternalBattery-0 (id=123)\t76%; discharging; 4:12 remaining present: true")).toEqual({
      percent: 76,
      charging: false
    })
    expect(parsePmset(" -InternalBattery-0 (id=1)\t100%; charged; 0:00 remaining")).toEqual({ percent: 100, charging: true })
    expect(parsePmset(" -InternalBattery-0 (id=1)\t40%; charging; 1:10 remaining")).toEqual({ percent: 40, charging: true })
    expect(parsePmset("Now drawing from 'AC Power'")).toBeUndefined() // Mac de sobremesa sin batería
  })

  it('interpreta la lista de ventanas de System Events y descarta basura', () => {
    expect(parseMacWindows('[{"pid":501,"processName":"Safari","title":"Apple"},{"pid":"x","processName":"Roto"}]')).toEqual([
      { pid: 501, processName: 'Safari', title: 'Apple' }
    ])
    expect(parseMacWindows('no es json')).toEqual([])
  })

  it('trata paquetes y scripts de Mac como ejecutables', () => {
    for (const p of ['/Applications/Foo.app', '/tmp/instalar.pkg', '/tmp/x.command', '/tmp/s.sh', '/tmp/img.dmg']) {
      expect(isExecutablePath(p)).toBe(true)
    }
    expect(isExecutablePath('/Users/ana/Documents/nota.md')).toBe(false)
  })

  it('resuelve nombres en español a apps de Mac', () => {
    const app = (name: string): AppEntry => ({ id: name, name, launchTarget: `/Applications/${name}.app`, source: 'start_menu', status: 'authorized', aliases: [], launchCount: 0 })
    const apps = [app('Finder'), app('Safari'), app('System Settings'), app('Calculator'), app('TextEdit')]
    expect(resolveApp('el explorador', apps).best?.name).toBe('Finder')
    expect(resolveApp('el navegador', apps).best?.name).toBe('Safari')
    expect(resolveApp('ajustes', apps).best?.name).toBe('System Settings')
    expect(resolveApp('calculadora', apps).best?.name).toBe('Calculator')
  })
})
