import { HttpError } from './http'

export function requireString(value: unknown, field: string, maxLength = 1000): string {
  if (typeof value !== 'string') {
    throw new HttpError(400, `${field} must be a string`)
  }
  const trimmed = value.trim()
  if (trimmed.length === 0) {
    throw new HttpError(400, `${field} is required`)
  }
  if (trimmed.length > maxLength) {
    throw new HttpError(400, `${field} must be at most ${maxLength} characters`)
  }
  return trimmed
}

export function optionalString(value: unknown, field: string, maxLength = 1000): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') {
    throw new HttpError(400, `${field} must be a string`)
  }
  const trimmed = value.trim()
  if (trimmed.length > maxLength) {
    throw new HttpError(400, `${field} must be at most ${maxLength} characters`)
  }
  return trimmed
}

export function requireId(value: unknown, field = 'id'): string {
  if (typeof value !== 'string') {
    throw new HttpError(400, `${field} must be a string`)
  }
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.length > 128) {
    throw new HttpError(400, `${field} must be between 1 and 128 characters`)
  }
  if (/[$\0]/.test(trimmed)) {
    throw new HttpError(400, `${field} contains unsupported characters`)
  }
  return trimmed
}

export function requireNumber(
  value: unknown,
  field: string,
  options: { min?: number; max?: number; integer?: boolean } = {}
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new HttpError(400, `${field} must be a finite number`)
  }
  if (options.integer && !Number.isInteger(value)) {
    throw new HttpError(400, `${field} must be an integer`)
  }
  if (options.min !== undefined && value < options.min) {
    throw new HttpError(400, `${field} must be at least ${options.min}`)
  }
  if (options.max !== undefined && value > options.max) {
    throw new HttpError(400, `${field} must be at most ${options.max}`)
  }
  return value
}

export function optionalNumber(
  value: unknown,
  field: string,
  options: { min?: number; max?: number } = {}
): number | undefined {
  if (value === undefined || value === null) return undefined
  return requireNumber(value, field, options)
}

export function requireStringArray(value: unknown, field: string, maxItems = 1000): string[] {
  if (!Array.isArray(value)) {
    throw new HttpError(400, `${field} must be an array`)
  }
  if (value.length > maxItems) {
    throw new HttpError(400, `${field} must have at most ${maxItems} items`)
  }
  return value.map((item, index) => requireString(item, `${field}[${index}]`, 255))
}

export function requireArray(value: unknown, field: string, maxItems: number): unknown[] {
  if (!Array.isArray(value)) {
    throw new HttpError(400, `${field} must be an array`)
  }
  if (value.length > maxItems) {
    throw new HttpError(400, `${field} must have at most ${maxItems} items`)
  }
  return value
}

export function requireObject(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HttpError(400, `${field} must be an object`)
  }
  return value as Record<string, unknown>
}
