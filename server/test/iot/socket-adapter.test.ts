import assert from 'node:assert/strict'
import {createServer, type Server as HttpServer} from 'node:http'
import type {AddressInfo} from 'node:net'
import {Server} from 'socket.io'
import {io as connect, type Socket} from 'socket.io-client'
import {afterEach, beforeEach, describe, it, vi} from 'vitest'
import {IOT_EVENTS, IOT_NAMESPACE} from '@escape/shared/iot'
import type {IotCommand, IotDeviceState, IotHello, IotWelcome} from '@escape/shared/iot'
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
    originalToken = process.env.IOT_GATEWAY_TOKEN
    process.env.IOT_GATEWAY_TOKEN = GATEWAY_TOKEN

    httpServer = createServer()
    io = new Server(httpServer)
    adapter = createIot(io, {
        getDesiredState: () => ({lights: null, audio: null}),
        getSessionId: () => 'session-test',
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

function gatewayClient(token = GATEWAY_TOKEN): Socket {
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
    await waitForConnection(socket)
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
    it('refuse une gateway avec un token invalide', async () => {
        const socket = gatewayClient('wrong-token')
        await assert.rejects(waitForConnection(socket), /unauthorized/)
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
    }, 7000)
})
