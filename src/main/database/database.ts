import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import initSqlJs, { type Database, type SqlValue } from 'sql.js'
import { MIGRATIONS } from './migrations'
import { createLogger } from '../infra/logger'

const log = createLogger('db')

export type Params = SqlValue[] | Record<string, SqlValue>

/**
 * Base de datos SQLite (sql.js / WebAssembly) persistida en disco.
 * Se eligió sql.js para no depender de módulos nativos compilados contra la ABI
 * de Electron. Las escrituras se agrupan y se guardan de forma atómica.
 */
export class AppDatabase {
  private dirty = false
  private saveTimer: NodeJS.Timeout | null = null
  private closed = false

  private constructor(
    private readonly db: Database,
    private readonly filePath: string | null
  ) {}

  /** Abre (o crea) la base de datos. `filePath = null` crea una base en memoria (tests). */
  static async open(filePath: string | null): Promise<AppDatabase> {
    const require = createRequire(import.meta.url)
    const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm')
    const wasmBinary = fs.readFileSync(wasmPath)
    const SQL = await initSqlJs({
      wasmBinary: wasmBinary.buffer.slice(
        wasmBinary.byteOffset,
        wasmBinary.byteOffset + wasmBinary.byteLength
      ) as ArrayBuffer
    })
    let db: Database
    if (filePath && fs.existsSync(filePath)) {
      try {
        db = new SQL.Database(fs.readFileSync(filePath))
        db.exec('PRAGMA integrity_check')
      } catch (err) {
        // Archivo corrupto: se conserva una copia y se empieza de cero.
        const backup = `${filePath}.corrupt-${Date.now()}`
        log.error('Base de datos corrupta, se crea una nueva. Copia en', backup, err)
        fs.renameSync(filePath, backup)
        db = new SQL.Database()
      }
    } else {
      db = new SQL.Database()
    }
    db.exec('PRAGMA foreign_keys = ON')
    const instance = new AppDatabase(db, filePath)
    instance.migrate()
    return instance
  }

  private migrate(): void {
    const current = (this.get<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0) as number
    for (let v = current; v < MIGRATIONS.length; v++) {
      log.info(`Aplicando migración ${v + 1}`)
      this.transaction(() => {
        this.db.exec(MIGRATIONS[v])
        this.db.exec(`PRAGMA user_version = ${v + 1}`)
      })
    }
    if (current < MIGRATIONS.length) this.saveNow()
  }

  run(sql: string, params: Params = []): void {
    this.db.run(sql, params)
    this.markDirty()
  }

  all<T>(sql: string, params: Params = []): T[] {
    const stmt = this.db.prepare(sql)
    try {
      stmt.bind(params)
      const rows: T[] = []
      while (stmt.step()) rows.push(stmt.getAsObject() as T)
      return rows
    } finally {
      stmt.free()
    }
  }

  get<T>(sql: string, params: Params = []): T | undefined {
    return this.all<T>(sql, params)[0]
  }

  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN')
    try {
      const result = fn()
      this.db.exec('COMMIT')
      this.markDirty()
      return result
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
  }

  private markDirty(): void {
    if (!this.filePath || this.closed) return
    this.dirty = true
    if (this.saveTimer) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.saveNow()
    }, 400)
  }

  /** Guarda inmediatamente (escritura atómica: temporal + rename). */
  saveNow(): void {
    if (!this.filePath) return
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true })
      const tmp = `${this.filePath}.tmp`
      fs.writeFileSync(tmp, Buffer.from(this.db.export()))
      fs.renameSync(tmp, this.filePath)
      this.dirty = false
    } catch (err) {
      log.error('No se pudo guardar la base de datos', err)
    }
  }

  close(): void {
    if (this.closed) return
    if (this.dirty) this.saveNow()
    this.closed = true
    this.db.close()
  }
}
