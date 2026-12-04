/**
 * Module persistence : sauvegarde des sessions et de leur journal.
 * Seule porte d'entrée du module : les autres modules n'importent que ce fichier.
 */
export { MemorySessionRepo } from './MemorySessionRepo.js'
export { SqliteSessionRepo } from './SqliteSessionRepo.js'
