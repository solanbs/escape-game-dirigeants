import { z } from 'zod'

/**
 * Une durée écrite dans scenario.yaml, convertie en millisecondes :
 * un nombre de secondes (90), ou un texte : « 90s », « 15min », « 15m »,
 * « 1h », « 1h30 », « 1h30min », « 2min30s », « 2m30s ».
 */
const UNITS: Record<string, number> = { h: 3_600_000, min: 60_000, m: 60_000, s: 1000 }

export function parseDuree(value: string): number | null {
  const text = value.trim().toLowerCase()
  if (!text) return null
  // Un nombre seul : des secondes.
  if (/^\d+$/.test(text)) return Number(text) * 1000

  // Sinon, des morceaux « nombre + unité », des heures vers les secondes, chacun une fois.
  // Seule exception : un nombre sans unité juste après des heures, ce sont des minutes (« 1h30 »).
  const parts = [...text.matchAll(/(\d+)\s*(h|min|m|s)?\s*/g)]
  if (parts.map((p) => p[0]).join('') !== text) return null
  let ms = 0
  let previous = Infinity
  for (const [i, part] of parts.entries()) {
    const unit = part[2] ?? (i > 0 && parts[i - 1]![2] === 'h' && i === parts.length - 1 ? 'min' : undefined)
    if (!unit) return null
    const size = UNITS[unit]!
    if (size >= previous) return null
    previous = size
    ms += Number(part[1]) * size
  }
  return ms
}

export const Duree = z
  .union([z.number().positive('durée nulle ou négative'), z.string()])
  .transform((value, ctx) => {
    const ms = typeof value === 'number' ? value * 1000 : parseDuree(value)
    if (ms === null || ms <= 0) {
      ctx.addIssue({ code: 'custom', message: `durée invalide « ${value} » (ex. 90, 90s, 15min, 1h30)` })
      return z.NEVER
    }
    return ms
  })
