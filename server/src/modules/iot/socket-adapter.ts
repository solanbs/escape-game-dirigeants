import type {
    CodeRequest,
    CodeResult,
    DoorEvent,
    IotCommandResult,
    IotPort,
    IotSnapshot,
    IotStatus,
    Unsubscribe
} from "./port.js";
import {
    IOT_EVENTS,
    IOT_NAMESPACE,
} from "@escape/shared/iot";
import type {
    CommandId,
    CueName,
    GatewayId,
    IotCommand,
    IotCommandAck,
    IotCommandPayload,
    IotDesiredState,
    IotDeviceState,
    IotEvent,
    IotHello,
    IotWelcome
} from "@escape/shared/iot";
import type {Namespace, Server, Socket} from "socket.io";
import {createRegistry} from "./registry.js";
import {CUES} from "./cues.js";
import {logger} from "../../logger.js";
import {randomUUID, timingSafeEqual} from "node:crypto";
import type {IotAdminPort} from "./admin-port.js";
import {z} from "zod";
import {commandAckSchema, deviceStateSchema, eventSchema, helloSchema} from "./protocol-schemas.js";

const DEFAULT_COMMAND_TIMEOUT_MS = 5000
const DEFAULT_CODE_HANDLER_TIMEOUT_MS = 5000

type PendingCommand = {
    commandId: CommandId
    gatewayId: GatewayId
    command: IotCommand
    resolve: (ack: IotCommandAck) => void
    reject: (error: Error) => void
    timer: NodeJS.Timeout
    sentAt: number
}

export type IotDeps = {
    getDesiredState: () => IotDesiredState
    getSessionId: () => string
    /** Délai maximal d'attente d'une commande gateway (5 s par défaut). */
    commandTimeoutMs?: number
    /** Délai maximal d'attente du traitement d'un code (5 s par défaut). */
    codeHandlerTimeoutMs?: number
}

function logInvalidIncoming(socket: Socket, eventName: string, issues: z.ZodIssue[]) {
    logger.warn({
        socketId: socket.id,
        event: eventName,
        issues: issues.map(({code, path, message}) => ({code, path, message})),
    }, "Invalid IoT payload")
}

function redactGatewayToken(message: string): string {
    const token = process.env.IOT_GATEWAY_TOKEN
    return token ? message.split(token).join('[REDACTED]') : message
}

function errorMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error)
    return redactGatewayToken(message)
}

function getUnknownEventType(payload: unknown): string | undefined {
    if (typeof payload !== 'object' || payload === null || !('type' in payload)) return undefined
    const type = payload.type
    if (typeof type !== 'string' || type === 'door' || type === 'code') return undefined
    return redactGatewayToken(type)
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
    let timer: NodeJS.Timeout | undefined
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs)
    })

    return Promise.race([promise, timeout]).finally(() => {
        if (timer) clearTimeout(timer)
    })
}

export type IotAdapter = {
    port: IotPort
    admin: IotAdminPort
}

export function createSocketAdapter(
    io: Server,
    deps: IotDeps,
): IotAdapter {
    const iot: Namespace = io.of(IOT_NAMESPACE)
    const registry = createRegistry()
    const sockets = new Map<GatewayId, Socket>()
    const pending = new Map<CommandId, PendingCommand>()
    const commandTimeoutMs = deps.commandTimeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS
    const codeHandlerTimeoutMs = deps.codeHandlerTimeoutMs ?? DEFAULT_CODE_HANDLER_TIMEOUT_MS
    if (!Number.isFinite(commandTimeoutMs) || commandTimeoutMs <= 0) {
        throw new RangeError('commandTimeoutMs must be a positive finite number')
    }
    if (!Number.isFinite(codeHandlerTimeoutMs) || codeHandlerTimeoutMs <= 0) {
        throw new RangeError('codeHandlerTimeoutMs must be a positive finite number')
    }

    const doorHandlers = new Set<(event: DoorEvent) => void>()
    let codeHandler: ((request: CodeRequest) => Promise<CodeResult>) | undefined

    let started: boolean = false

    function sendCommand(gatewayId: GatewayId, command: IotCommand, timeoutMs = commandTimeoutMs): Promise<IotCommandAck> {
        const socket = sockets.get(gatewayId)
        if (!socket) {
            return Promise.reject(new Error(`Gateway ${gatewayId} is offline`))
        }

        return new Promise<IotCommandAck>((resolve, reject) => {
            const timer = setTimeout(() => {
                pending.delete(command.commandId)
                reject(new Error(`Command ${command.commandId} timed out`))
            }, timeoutMs)

            pending.set(command.commandId, {
                commandId: command.commandId,
                gatewayId,
                command,
                resolve,
                reject,
                timer,
                sentAt: Date.now()
            })

            try {
                socket.emit(IOT_EVENTS.COMMAND, command)
            } catch (err) {
                clearTimeout(timer)
                pending.delete(command.commandId)
                reject(err)
            }
        })
    }

    function getMainGatewayId(): GatewayId | undefined {
        for (const [gatewayId, socket] of sockets) {
            if (socket) {
                return gatewayId
            }
        }
        return undefined
    }

    async function execute(command: IotCommandPayload): Promise<IotCommandResult> {
        const commandType = command.type
        const commandAction = command.action
        const gatewayId = getMainGatewayId()
        if (!gatewayId) {
            const error = 'No gateway connected'
            logger.warn({commandType, commandAction, error}, 'IoT command not sent')
            return {ok: false, error}
        }

        const fullCommand = {
            ...command,
            commandId: randomUUID(),
        } as IotCommand

        try {
            await sendCommand(gatewayId, fullCommand)
            return {ok: true}
        } catch (error) {
            const message = errorMessage(error)
            logger.error({
                gatewayId,
                commandId: fullCommand.commandId,
                commandType,
                commandAction,
                error: message,
            }, 'IoT command failed')
            return {ok: false, error: message}
        }
    }

    async function cue(name: CueName): Promise<IotCommandResult> {
        const commands = CUES[name]
        if (!commands) {
            return {ok: false, error: `Unknown cue: ${name}`}
        }

        // Best effort : toutes les commandes partent en parallèle, sans rollback matériel.
        const results = await Promise.all(commands.map(async (command) => ({
            command,
            result: await execute(command),
        })))
        const failures = results.flatMap(({command, result}) => result.ok ? [] : [{
            command,
            error: result.error ?? "unknown error",
        }])

        if (failures.length > 0) {
            const succeededCommands = commands.length - failures.length
            logger.warn({
                cue: name,
                gatewayId: getMainGatewayId(),
                succeededCommands,
                totalCommands: commands.length,
                failures: failures.map(({command, error}) => ({
                    commandType: command.type,
                    commandAction: command.action,
                    error: redactGatewayToken(error),
                })),
            }, 'IoT cue completed with failures')
            return {
                ok: false,
                error: `Cue ${name}: ${succeededCommands}/${commands.length} commandes appliquées en best effort, sans rollback`,
                succeededCommands,
                failures,
            }
        }

        return {ok: true}
    }

    function getSnapshot(): IotSnapshot {
        return registry.snapshot()
    }

    function onCode(handler: (request: CodeRequest) => Promise<CodeResult>): Unsubscribe {
        if (codeHandler) {
            throw new Error("onCode handler already registered")
        }
        codeHandler = handler
        return () => {
            if (codeHandler === handler) {
                codeHandler = undefined
            }
        }
    }

    function onDoor(handler: (event: DoorEvent) => void): Unsubscribe {
        doorHandlers.add(handler)
        return () => {
            doorHandlers.delete(handler)
        }
    }

    function onGatewayStatus(handler: (status: IotStatus) => void): Unsubscribe {
        return registry.onStatus(handler)
    }

    function handleHello(socket: Socket, hello: IotHello) {
        const activeGatewayId = getMainGatewayId()
        if (activeGatewayId && activeGatewayId !== hello.gatewayId) {
            logger.warn({
                socketId: socket.id,
                gatewayId: hello.gatewayId,
                activeGatewayId,
            }, "Additional IoT gateway rejected; only one gateway is supported")
            socket.disconnect(true)
            return
        }

        logger.info({socketId: socket.id, gatewayId: hello.gatewayId}, "Gateway connected")

        const previousSocket = sockets.get(hello.gatewayId)
        if (previousSocket && previousSocket.id !== socket.id) {
            rejectPendingForGateway(
                hello.gatewayId,
                new Error(`Gateway ${hello.gatewayId} reconnected with a new socket`),
            )
        }

        sockets.set(hello.gatewayId, socket)
        registry.markOnline(hello.gatewayId, socket.id, Date.now(), hello.state)

        if (previousSocket && previousSocket.id !== socket.id) {
            previousSocket.disconnect(true)
        }

        const iotWelcome: IotWelcome = {
            sessionId: deps.getSessionId(),
            desiredState: deps.getDesiredState(),
            at: Date.now()
        }
        socket.emit(IOT_EVENTS.WELCOME, iotWelcome)
    }

    function handleCommandAck(socket: Socket, ack: IotCommandAck) {
        logger.debug({socketId: socket.id, commandId: ack.commandId, ok: ack.ok}, "Command ACK received")

        const gatewayId = registry.getGatewayId(socket.id)
        if (!gatewayId) return
        registry.touch(gatewayId, Date.now())

        const pendingCommand = pending.get(ack.commandId)
        if (!pendingCommand) {
            logger.warn({commandId: ack.commandId, gatewayId}, "Unknown or duplicate command ACK received")
            return
        }

        if (pendingCommand.gatewayId !== gatewayId) {
            logger.warn({
                commandId: ack.commandId,
                gatewayId,
                expectedGatewayId: pendingCommand.gatewayId
            }, "Command ACK received from wrong gateway")
            return
        }
        pending.delete(ack.commandId)
        clearTimeout(pendingCommand.timer)
        if (ack.outputs) {
            registry.setOutputState(gatewayId, ack.outputs)
        }
        if (ack.ok) {
            pendingCommand.resolve(ack)
        } else {
            pendingCommand.reject(new Error(ack.error ?? "Unknown error"))
        }
    }

    async function handleEvent(socket: Socket, event: IotEvent) {
        logger.debug({
            socketId: socket.id,
            eventId: event.eventId,
            eventType: event.type,
            deviceId: event.deviceId,
        }, "Event received")
        const gatewayId = registry.getGatewayId(socket.id)
        if (!gatewayId) return
        registry.touch(gatewayId, Date.now())

        switch (event.type) {
            case 'door':
                registry.setInputState(gatewayId, {door: event.state})
                const doorEvent: DoorEvent = {
                    deviceId: event.deviceId,
                    state: event.state,
                    at: event.at
                }
                for (const handler of doorHandlers) {
                    try {
                        handler(doorEvent)
                    } catch (err) {
                        logger.error({err}, "Error in door handler")
                    }
                }
                break
            case 'code':
                if (codeHandler) {
                    try {
                        const result: CodeResult = await withTimeout(
                            codeHandler({
                                deviceId: event.deviceId,
                                code: event.code,
                                at: event.at
                            }),
                            codeHandlerTimeoutMs,
                            `Code handler timed out after ${codeHandlerTimeoutMs}ms`,
                        )
                        socket.emit(IOT_EVENTS.EVENT_ACK, {
                            eventId: event.eventId,
                            ok: true,
                            result: {
                                type: 'code',
                                accepted: result.accepted,
                                display: result.display
                            }
                        })
                    } catch (err) {
                        const error = errorMessage(err)
                        logger.error({
                            socketId: socket.id,
                            eventId: event.eventId,
                            deviceId: event.deviceId,
                            error,
                        }, "Error in code handler")
                        socket.emit(IOT_EVENTS.EVENT_ACK, {
                            eventId: event.eventId,
                            ok: false,
                            error,
                        })
                    }
                } else {
                    logger.warn("No code handler registered")
                    socket.emit(IOT_EVENTS.EVENT_ACK, {
                        eventId: event.eventId,
                        ok: false,
                        error: "No code handler registered"
                    })
                }
                break
        }
    }

    function handleState(socket: Socket, state: IotDeviceState) {
        logger.debug({socketId: socket.id, state}, "State received")
        const gatewayId = registry.getGatewayId(socket.id)
        if (!gatewayId) {
            return
        }
        registry.touch(gatewayId, Date.now())
        registry.setState(gatewayId, state)
    }

    function rejectPendingForGateway(gatewayId: GatewayId, error: Error) {
        for (const [commandId, pendingCommand] of pending) {
            if (pendingCommand.gatewayId === gatewayId) {
                pending.delete(commandId)
                clearTimeout(pendingCommand.timer)
                pendingCommand.reject(error)
            }
        }
    }

    function handleDisconnect(socket: Socket, reason: string) {
        const gatewayId = registry.getGatewayId(socket.id)
        if (!gatewayId) return

        logger.info({socketId: socket.id, gatewayId, reason}, "Gateway disconnected")
        if (sockets.get(gatewayId) === socket) {
            sockets.delete(gatewayId)
        }
        registry.markOffline(gatewayId, socket.id, Date.now())
        rejectPendingForGateway(gatewayId, new Error(`Gateway ${gatewayId} disconnected: ${reason}`))
    }

    function authenticate(socket: Socket, next: (err?: Error) => void) {
        const expected = process.env.IOT_GATEWAY_TOKEN

        if (!expected) {
            next(new Error('IOT_GATEWAY_TOKEN is not configured'))
            return
        }

        const token = socket.handshake.auth?.token
        if (typeof token !== 'string') {
            next(new Error('unauthorized'))
            return
        }

        const actual = Buffer.from(token)
        const configured = Buffer.from(expected)
        if (actual.length !== configured.length || !timingSafeEqual(actual, configured)) {
            next(new Error('unauthorized'))
            return
        }

        next()
    }

    function onConnection(socket: Socket) {
        logger.debug({socketId: socket.id}, "Gateway connected on /iot")

        socket.on(IOT_EVENTS.HELLO, (payload: unknown) => {
            const parsed = helloSchema.safeParse(payload)
            if (!parsed.success) {
                logInvalidIncoming(socket, IOT_EVENTS.HELLO, parsed.error.issues)
                return
            }
            handleHello(socket, parsed.data)
        })
        socket.on(IOT_EVENTS.COMMAND_ACK, (payload: unknown) => {
            const parsed = commandAckSchema.safeParse(payload)
            if (!parsed.success) {
                logInvalidIncoming(socket, IOT_EVENTS.COMMAND_ACK, parsed.error.issues)
                return
            }
            handleCommandAck(socket, parsed.data)
        })
        socket.on(IOT_EVENTS.EVENT, (payload: unknown) => {
            const parsed = eventSchema.safeParse(payload)
            if (!parsed.success) {
                const eventType = getUnknownEventType(payload)
                if (eventType !== undefined) {
                    logger.warn({socketId: socket.id, eventType}, 'Unknown IoT event type')
                } else {
                    logInvalidIncoming(socket, IOT_EVENTS.EVENT, parsed.error.issues)
                }
                return
            }
            handleEvent(socket, parsed.data).catch(err => {
                logger.error({socketId: socket.id, err}, "Error handling event")
            })
        })
        socket.on(IOT_EVENTS.STATE, (payload: unknown) => {
            const parsed = deviceStateSchema.safeParse(payload)
            if (!parsed.success) {
                logInvalidIncoming(socket, IOT_EVENTS.STATE, parsed.error.issues)
                return
            }
            handleState(socket, parsed.data)
        })

        socket.on('disconnect', (reason) => handleDisconnect(socket, reason))
    }

    function start(): Promise<void> {
        if (started) return Promise.resolve(undefined);
        started = true
        iot.on('connection', onConnection)

        logger.info(`socket.io server started on namespace ${IOT_NAMESPACE}`)

        return Promise.resolve(undefined);
    }

    function rejectAllPendingCommands(error: Error) {
        for (const [commandId, pendingCommand] of pending) {
            pending.delete(commandId)
            clearTimeout(pendingCommand.timer)
            pendingCommand.reject(error)
        }
    }

    async function stop(): Promise<void> {
        if (!started) return Promise.resolve(undefined);
        started = false
        iot.off('connection', onConnection)
        rejectAllPendingCommands(new Error('iot adapter stopped'))
        sockets.clear()
        registry.clear()
        iot.disconnectSockets(true)

        logger.info(`socket.io server stopped on namespace ${IOT_NAMESPACE}`)
        return Promise.resolve(undefined);
    }

    iot.use(authenticate)

    async function setLight(scene: string): Promise<IotCommandResult> {
        if (!scene.trim()) {
            return {ok: false, error: "scene is required"}
        }

        return execute({type: 'light', action: 'scene', scene})
    }

    async function playAudio(
        track: string,
        opts?: { volume?: number; loop?: boolean },
    ): Promise<IotCommandResult> {
        if (!track.trim()) {
            return {ok: false, error: "track is required"}
        }

        if (
            opts?.volume !== undefined &&
            (!Number.isFinite(opts.volume) || opts.volume < 0 || opts.volume > 100)
        ) {
            return {ok: false, error: "volume must be between 0 and 100"}
        }

        return execute({
            type: 'audio',
            action: 'play',
            audio: {track, volume: opts?.volume, loop: opts?.loop}
        })
    }

    async function stopAudio(): Promise<IotCommandResult> {
        return execute({type: 'audio', action: 'stop'})
    }

    return {
        port: {
            start,
            stop,
            cue,
            onDoor,
            onCode,
            getSnapshot,
            onGatewayStatus,
        },
        admin: {
            setLight,
            playAudio,
            stopAudio,
        }
    }
}
