/**
 * 导入结果归一与失败行导出（C-07 逐行明细）。
 *
 * 后端 `/import` 返回：
 * `{ code, message, data:{ total, success, invalid, failed, errors:[{ row, message, sheet }] } }`
 * `row` 从 1 开始（不含表头），`0` 表示批次保存失败；同时兼容旧版仅消息/数字。
 */

/** 单条失败明细 */
export interface ImportRowError {
  /** 行号（1 开始；0 表示批次保存失败或未知） */
  line: number
  /** 失败原因 */
  message: string
  /** 来源（文件或数据集名称） */
  sheet?: string
}

/** 导入报告 */
export interface ImportReport {
  total: number
  success: number
  invalid: number
  failed: number
  errors: ImportRowError[]
  message: string
  failedAll: boolean
}

function num(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

/** 从后端消息解析行数（`Imported [x], 12 rows.`） */
export function parseImportedRows(message: string): number {
  return num(/(\d+)\s*rows?/i.exec(message ?? '')?.[1])
}

/** 失败明细归一：兼容 row/line 与字符串数组 */
export function normalizeImportErrors(value: unknown): ImportRowError[] {
  if (!value) return []
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') {
          const line = /(?:第|line\s*)\s*(\d+)/i.exec(item)?.[1]
          return { line: num(line), message: item }
        }
        const row = item as { row?: unknown; line?: unknown; message?: unknown; sheet?: unknown }
        return {
          line: num(row?.row ?? row?.line),
          message: String(row?.message ?? ''),
          sheet: row?.sheet == null ? undefined : String(row.sheet),
        }
      })
      .filter((item) => !!item.message)
  }
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).map(([line, message]) => ({ line: num(line), message: String(message ?? '') }))
  }
  return [{ line: 0, message: String(value) }]
}

/**
 * 归一化导入响应
 *
 * @param response importFile 返回值（信封或报告）
 */
export function normalizeImportReport(response: unknown): ImportReport {
  const res = (response ?? {}) as { code?: unknown; message?: unknown; data?: unknown }
  const message = typeof res.message === 'string' ? res.message : ''
  const failedAll = Number(res.code ?? 0) !== 0
  const payload = res && typeof res === 'object' && 'data' in res ? res.data : res

  let total = 0
  let success = 0
  let invalid = 0
  let failed = 0
  let errors: ImportRowError[] = []

  if (payload && typeof payload === 'object') {
    const body = payload as { total?: unknown; success?: unknown; invalid?: unknown; failed?: unknown; errors?: unknown; rows?: unknown }
    total = num(body.total)
    success = num(body.success)
    invalid = num(body.invalid)
    failed = num(body.failed)
    errors = normalizeImportErrors(body.errors ?? body.rows)
  } else if (typeof payload === 'number') {
    success = num(payload)
  }

  if (!success) success = parseImportedRows(message)
  if (!failed && errors.length) failed = errors.length
  if (!total) total = success + invalid + failed

  return { total, success, invalid, failed, errors, message, failedAll }
}

/** CSV 单元格转义 */
function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/**
 * 生成失败行 CSV（列：行号,来源,原因）
 *
 * @param errors 失败明细
 */
export function toImportErrorCsv(errors: ImportRowError[]): string {
  const rows = [['行号', '来源', '原因'], ...errors.map((item) => [item.line > 0 ? String(item.line) : '', item.sheet ?? '', item.message ?? ''])]
  return rows.map((cells) => cells.map(csvCell).join(',')).join('\r\n')
}
