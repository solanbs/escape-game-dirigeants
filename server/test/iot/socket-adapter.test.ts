import assert from 'node:assert/strict'
import {createServer, type Server as HttpServer} from 'node:http'
import type {AddressInfo} from 'node:net'
import {Server} from 'socket.io'
import {io as connect, type Socket} from 'socket.io-client'
import {afterEach, beforeEach, describe, it, vi} from 'vitest'
import {IOT_EVENTS, IOT_NAMESPACE} from '@escape/shared/iot'
import type {IotCommand, IotDeviceState, IotHello, IotWelcome} from '@escape/shared/iot'
import {logger} from '../../src/logger.js'
import {createIot, type IotAdapter} from '../../src/modules/iot/index.js'

const GATEWAY_TOKEN = 'test-gateway-token'

vi.mock('../../src/logger.js', () => ({
    logger: {
        error: vi.fn(),
        info: vi.fn(),
        debug: vi.fn(),
        warn: vi.fn(),
    },
}))

let httpServer: HttpServer
let io: Server
let adapter: IotAdapter
let url: string
let originalToken: string | undefined
const clients: Socket[] = []

const state: IotDeviceState = {
    lights: null,
    audio: null,
    door: 'closed',
}

beforeEach(async () => {
    vi.clearAllMocks()
    originalToken = process.env.IOT_GATEWAY_TOKEN
    process.env.IOT_GATEWAY_TOKEN = GATEWAY_TOKEN

    httpServer = createServer()
    io = new Server(httpServer)
    adapter = createIot(io, {
        getDesiredState: () => ({lights: null, audio: null}),
        getSessionId: () => 'session-test',
        commandTimeoutMs: 500,
        codeHandlerTimeoutMs: 30,
    })
    await adapter.port.start()
    await new Promise<void>((resolve) => httpServer.listen(0, resolve))
    url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`
})

afterEach(async () => {
    await adapter.port.stop()
    for (const client of clients.splice(0)) client.disconnect()
    await new Promise<void>((resolve) => io.close(() => resolve()))

    if (originalToken === undefined) delete process.env.IOT_GATEWAY_TOKEN
    else process.env.IOT_GATEWAY_TOKEN = originalToken
})

function gatewayClient(token: unknown = GATEWAY_TOKEN): Socket {
    const socket = connect(`${url}${IOT_NAMESPACE}`, {
        auth: {token},
        reconnection: false,
        forceNew: true,
        transports: ['websocket'],
    })
    clients.push(socket)
    return socket
}

function waitForConnection(socket: Socket): Promise<void> {
    return new Promise((resolve, reject) => {
        socket.once('connect', resolve)
        socket.once('connect_error', reject)
    })
}

function waitForDisconnect(socket: Socket): Promise<string> {
    return new Promise((resolve) => socket.once('disconnect', resolve))
}

async function hello(socket: Socket, gatewayId: string): Promise<IotWelcome> {
    if (!socket.connected) await waitForConnection(socket)
    const welcome = new Promise<IotWelcome>((resolve) => {
        socket.once(IOT_EVENTS.WELCOME, resolve)
    })
    const message: IotHello = {
        gatewayId,
        version: 'test',
        devices: [],
        state,
        at: Date.now(),
    }
    socket.emit(IOT_EVENTS.HELLO, message)
    return welcome
}

function nextCommand(socket: Socket): Promise<IotCommand> {
    return new Promise((resolve) => socket.once(IOT_EVENTS.COMMAND, resolve))
}

describe('adaptateur IoT Socket.IO', () => {
    it('refuse les tokens invalides ou non textuels sans les journaliser', async () => {
        for (const token of ['wrong-token', 42, null, {value: GATEWAY_TOKEN}]) {
            const socket = gatewayClient(token)
            await assert.rejects(waitForConnection(socket), /unauthorized/)
        }
        assert.equal(JSON.stringify(vi.mocked(logger.warn).mock.calls).includes(GATEWAY_TOKEN), false)
    })

    it('authentifie la gateway, échange HELLO/WELCOME et expose son état', async () => {
        const socket = gatewayClient()
        const welcome = await hello(socket, 'gw-1')

        assert.equal(welcome.sessionId, 'session-test')
        assert.deepEqual(welcome.desiredState, {lights: null, audio: null})
        const snapshot = adapter.port.getSnapshot()
        assert.equal(snapshot.gateways.length, 1)
        assert.equal(snapshot.gateways[0].id, 'gw-1')
        assert.equal(snapshot.gateways[0].online, true)
        assert.deepEqual(snapshot.gateways[0].state, state)
    })

    it('corrèle une commande avec son ACK et met à jour l’état des sorties', async () => {
        const socket = gatewayClient()
        await hello(socket, 'gw-1')

        const commandReceived = nextCommand(socket)
        const resultPromise = adapter.admin.setLight('alarm')
        const command = await commandReceived
        assert.equal(command.type, 'light')
        assert.equal(command.action, 'scene')
        assert.equal(command.scene, 'alarm')

        socket.emit(IOT_EVENTS.COMMAND_ACK, {
            commandId: command.commandId,
            ok: true,
            outputs: {lights: 'alarm', audio: null},
        })

        assert.deepEqual(await resultPromise, {ok: true})
        assert.equal(adapter.port.getSnapshot().gateways[0].state.lights, 'alarm')
    })

    it('rejette les payloads IoT mal formés sans modifier l’état ni consommer les commandes', async () => {
        const socket = gatewayClient()
        await waitForConnection(socket)

        socket.emit(IOT_EVENTS.HELLO, {
            gatewayId: 'gw-invalid',
            version: 'test',
            devices: [],
            state: {},
            at: Date.now(),
        })
        await vi.waitFor(() => assert.equal(vi.mocked(logger.warn).mock.calls.length, 1))
        assert.deepEqual(adapter.port.getSnapshot(), {gateways: []})

        await hello(socket, 'gw-1')
        const commandReceived = nextCommand(socket)
        const resultPromise = adapter.admin.setLight('alarm')
        const command = await commandReceived

        socket.emit(IOT_EVENTS.COMMAND_ACK, {
            commandId: 123,
            ok: true,
            outputs: {},
        })
        await vi.waitFor(() => assert.equal(vi.mocked(logger.warn).mock.calls.length, 2))
        socket.emit(IOT_EVENTS.COMMAND_ACK, {
            commandId: command.commandId,
            ok: true,
            outputs: {lights: 'alarm', audio: null},
        })
        assert.deepEqual(await resultPromise, {ok: true})

        let doorReceived = false
        adapter.port.onDoor(() => { doorReceived = true })
        socket.emit(IOT_EVENTS.EVENT, {
            eventId: 'bad-door',
            type: 'door',
            deviceId: 'door-main',
            state: 'ajar',
            at: Date.now(),
        })
        await vi.waitFor(() => assert.equal(vi.mocked(logger.warn).mock.calls.length, 3))
        assert.equal(doorReceived, false)

        socket.emit(IOT_EVENTS.EVENT, {
            eventId: 'future-event',
            type: 'movement',
            deviceId: 'sensor-main',
            at: Date.now(),
        })
        await vi.waitFor(() => assert.equal(vi.mocked(logger.warn).mock.calls.length, 4))
        assert.ok(vi.mocked(logger.warn).mock.calls.some(([context, message]) => (
            message === 'Unknown IoT event type' &&
            JSON.stringify(context).includes('movement')
        )))

        socket.emit(IOT_EVENTS.STATE, {lights: 'invalid', audio: null, door: 'ajar'})
        await vi.waitFor(() => assert.equal(vi.mocked(logger.warn).mock.calls.length, 5))
        assert.deepEqual(adapter.port.getSnapshot().gateways[0].state, {
            lights: 'alarm',
            audio: null,
            door: 'closed',
        })
    })

    it('applique un cue en best effort et rapporte les commandes échouées sans rollback', async () => {
        const socket = gatewayClient()
        await hello(socket, 'gw-1')

        const commandsReceived = new Promise<IotCommand[]>((resolve) => {
            const commands: IotCommand[] = []
            const onCommand = (command: IotCommand) => {
                commands.push(command)
                if (commands.length === 2) {
                    socket.off(IOT_EVENTS.COMMAND, onCommand)
                    resolve(commands)
                }
            }
            socket.on(IOT_EVENTS.COMMAND, onCommand)
        })
        const cuePromise = adapter.port.cue('alarm')
        const commands = await commandsReceived

        const lightCommand = commands.find((command) => command.type === 'light')!
        const audioCommand = commands.find((command) => command.type === 'audio')!
        socket.emit(IOT_EVENTS.COMMAND_ACK, {
            commandId: lightCommand.commandId,
            ok: true,
            outputs: {lights: 'alarm', audio: null},
        })
        socket.emit(IOT_EVENTS.COMMAND_ACK, {
            commandId: audioCommand.commandId,
            ok: false,
            error: 'audio device unavailable',
        })

        assert.deepEqual(await cuePromise, {
            ok: false,
            error: 'Cue alarm: 1/2 commandes appliquées en best effort, sans rollback',
            succeededCommands: 1,
            failures: [{
                command: {type: 'audio', action: 'play', audio: {track: 'alarm.mp3', volume: 80, loop: true}},
                error: 'audio device unavailable',
            }],
        })
        const cueLog = vi.mocked(logger.warn).mock.calls.find(([, message]) => (
            message === 'IoT cue completed with failures'
        ))
        assert.ok(cueLog)
        assert.match(JSON.stringify(cueLog[0]), /succeededCommands/)
        assert.match(JSON.stringify(cueLog[0]), /audio/)
    })

    it('journalise une erreur de commande avec contexte sans divulguer le token', async () => {
        const socket = gatewayClient()
        await hello(socket, 'gw-1')

        const commandReceived = nextCommand(socket)
        const resultPromise = adapter.admin.setLight('alarm')
        const command = await commandReceived
        socket.emit(IOT_EVENTS.COMMAND_ACK, {
            commandId: command.commandId,
            ok: false,
            error: `device failure: ${GATEWAY_TOKEN}`,
        })

        const result = await resultPromise
        assert.deepEqual(result, {ok: false, error: 'device failure: [REDACTED]'})

        const errorLog = vi.mocked(logger.error).mock.calls.find(([, message]) => (
            message === 'IoT command failed'
        ))
        assert.ok(errorLog)
        assert.match(JSON.stringify(errorLog[0]), /gw-1/)
        assert.match(JSON.stringify(errorLog[0]), /commandId/)
        assert.equal(JSON.stringify(errorLog).includes(GATEWAY_TOKEN), false)
    })

    it('répond par un EVENT_ACK d’échec si le traitement du code dépasse le délai', async () => {
        const socket = gatewayClient()
        await hello(socket, 'gw-1')
        adapter.port.onCode(() => new Promise(() => {}))

        const ackPromise = new Promise((resolve) => socket.once(IOT_EVENTS.EVENT_ACK, resolve))
        socket.emit(IOT_EVENTS.EVENT, {
            eventId: 'slow-code',
            type: 'code',
            deviceId: 'keypad-main',
            code: '1234',
            at: Date.now(),
        })

        assert.deepEqual(await ackPromise, {
            eventId: 'slow-code',
            ok: false,
            error: 'Code handler timed out after 30ms',
        })
    })

    it('rejette une deuxième gateway avec un autre identifiant', async () => {
        const firstSocket = gatewayClient()
        await hello(firstSocket, 'gw-1')

        const secondSocket = gatewayClient()
        await waitForConnection(secondSocket)
        const disconnected = waitForDisconnect(secondSocket)
        secondSocket.emit(IOT_EVENTS.HELLO, {
            gatewayId: 'gw-2',
            version: 'test',
            devices: [],
            state,
            at: Date.now(),
        })
        await disconnected

        const snapshot = adapter.port.getSnapshot()
        assert.equal(snapshot.gateways.length, 1)
        assert.equal(snapshot.gateways[0].id, 'gw-1')
        assert.equal(snapshot.gateways[0].online, true)
    })

    it('rejette immédiatement les commandes en attente quand une gateway reprend un nouveau socket', async () => {
        const oldSocket = gatewayClient()
        await hello(oldSocket, 'gw-1')

        const commandReceived = nextCommand(oldSocket)
        const resultPromise = adapter.admin.setLight('alarm')
        await commandReceived

        const oldDisconnected = waitForDisconnect(oldSocket)
        const newSocket = gatewayClient()
        await hello(newSocket, 'gw-1')
        await oldDisconnected

        const result = await resultPromise
        assert.equal(result.ok, false)
        assert.match(result.error ?? '', /reconnected with a new socket/)
        assert.equal(adapter.port.getSnapshot().gateways[0].online, true)
    })

    it('arrête proprement, vide l’état et peut redémarrer en conservant les abonnements', async () => {
        const statuses: Array<{gatewayId: string; online: boolean}> = []
        adapter.port.onGatewayStatus((status) => statuses.push(status))

        let resolveDoorEvent!: (event: {deviceId: string; state: 'open' | 'closed'; at: number}) => void
        const doorEventPromise = new Promise<{deviceId: string; state: 'open' | 'closed'; at: number}>((resolve) => {
            resolveDoorEvent = resolve
        })
        adapter.port.onDoor(resolveDoorEvent)
        adapter.port.onCode(async () => ({accepted: true, display: 'OK'}))

        const firstSocket = gatewayClient()
        await hello(firstSocket, 'gw-1')
        const pendingCommandReceived = nextCommand(firstSocket)
        const pendingCommand = adapter.admin.setLight('alarm')
        await pendingCommandReceived

        const disconnected = waitForDisconnect(firstSocket)
        await adapter.port.stop()
        await disconnected

        assert.deepEqual(await pendingCommand, {ok: false, error: 'iot adapter stopped'})
        assert.deepEqual(adapter.port.getSnapshot(), {gateways: []})
        assert.deepEqual(statuses.map(({gatewayId, online}) => ({gatewayId, online})), [
            {gatewayId: 'gw-1', online: true},
            {gatewayId: 'gw-1', online: false},
        ])

        await adapter.port.start()
        const secondSocket = gatewayClient()
        await hello(secondSocket, 'gw-1')

        const doorEventAt = Date.now()
        secondSocket.emit(IOT_EVENTS.EVENT, {
            eventId: 'door-event',
            type: 'door',
            deviceId: 'door-main',
            state: 'open',
            at: doorEventAt,
        })
        assert.deepEqual(await doorEventPromise, {
            deviceId: 'door-main',
            state: 'open',
            at: doorEventAt,
        })

        const ackPromise = new Promise((resolve) => secondSocket.once(IOT_EVENTS.EVENT_ACK, resolve))
        secondSocket.emit(IOT_EVENTS.EVENT, {
            eventId: 'code-event',
            type: 'code',
            deviceId: 'keypad-main',
            code: '1234',
            at: Date.now(),
        })
        assert.deepEqual(await ackPromise, {
            eventId: 'code-event',
            ok: true,
            result: {type: 'code', accepted: true, display: 'OK'},
        })
        assert.deepEqual(statuses.map(({gatewayId, online}) => ({gatewayId, online})), [
            {gatewayId: 'gw-1', online: true},
            {gatewayId: 'gw-1', online: false},
            {gatewayId: 'gw-1', online: true},
        ])
    })

    it('expire une commande sans ACK', async () => {
        const socket = gatewayClient()
        await hello(socket, 'gw-1')

        const commandReceived = nextCommand(socket)
        const resultPromise = adapter.admin.setLight('alarm')
        await commandReceived

        const result = await resultPromise
        assert.equal(result.ok, false)
        assert.match(result.error ?? '', /timed out/)
    })
})
