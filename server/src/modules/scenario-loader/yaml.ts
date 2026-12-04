import { readFileSync } from 'node:fs'
import { load } from 'js-yaml'
import { z } from 'zod'
import { ScenarioError } from './errors.js'

// Les messages d'erreur sont lus par l'équipe scénario et le MJ : en français.
z.config(z.locales.fr())

/** Lit un fichier YAML ; erreur claire si le fichier manque ou est mal formé. */
export function readYaml(file: string): unknown {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    throw new ScenarioError(file, ['fichier introuvable'])
  }
  try {
    return load(text)
  } catch (err) {
    throw new ScenarioError(file, [`YAML invalide : ${(err as Error).message.split('\n')[0]}`])
  }
}

/** Transforme les erreurs zod en lignes lisibles : « chemin.du.champ : message ». */
export function describeIssues(error: z.ZodError, prefix = ''): string[] {
  return error.issues.map((issue) => {
    const path = [prefix, ...issue.path.map(String)].filter(Boolean).join('.')
    return `${path || '(racine)'} : ${issue.message}`
  })
}
