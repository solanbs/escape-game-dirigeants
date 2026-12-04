import { createRegistry } from '../engine.js'
import { AllOf } from './AllOf.js'
import { IotCue } from './IotCue.js'
import { MailThread } from './MailThread.js'
import { PasswordLock } from './PasswordLock.js'
import { App } from './App.js'
import { Delay } from './Delay.js'
import { Timer } from './Timer.js'

export { AllOf, App, Delay, IotCue, MailThread, PasswordLock, Timer }
export { parseDuree } from './duree.js'

/** Tous les types de nœuds disponibles pour écrire un scénario. */
export const registry = createRegistry([PasswordLock, App, AllOf, IotCue, MailThread, Timer, Delay])
