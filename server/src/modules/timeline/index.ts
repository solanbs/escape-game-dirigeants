/**
 * Module timeline : le moteur du scénario (nœuds + liens).
 * Seule porte d'entrée du module : les autres modules n'importent que ce fichier.
 */
export { createEngine, createRegistry, describeActor, formatTrace } from './engine.js'
export type { Registry } from './engine.js'
export { defineNode, EngineError, node } from './types.js'
export type {
  Actor,
  AnyNodeType,
  Ctx,
  Effect,
  Engine,
  EngineInput,
  EngineState,
  Handlers,
  InputHandler,
  InputResult,
  Link,
  NodeDef,
  NodeJournal,
  NodeVisible,
  NodeRuntime,
  NodeType,
  RunResult,
  Scenario,
  TraceEntry,
  ViewClock,
  Wakeup,
} from './types.js'
export { AllOf, App, Delay, IotCue, MailThread, parseDuree, PasswordLock, registry, Timer } from './nodes/index.js'
