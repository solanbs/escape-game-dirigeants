import { io, type Socket } from 'socket.io-client'

/**
 * La connexion temps réel, unique pour toute l'application.
 *
 * Règle (CLAUDE.md, front) : seuls les fichiers de `network/` importent ce
 * socket. Les composants passent par les fonctions de `network/` et lisent
 * l'état dans `state/`.
 *
 * Aucune URL n'est écrite en dur : socket.io utilise l'origine de la page.
 * - en dev, Vite redirige /socket.io vers le serveur (port 3000) ;
 * - en prod, le front est servi par le même serveur.
 *
 * `autoConnect: false` : on ne se connecte qu'avec un mot de passe ou un jeton
 * (voir network/connexion.ts), sinon le serveur refuse.
 */
export const socket: Socket = io({ autoConnect: false })
