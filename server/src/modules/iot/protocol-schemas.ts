import {z} from 'zod'

const timestampSchema = z.number().finite().nonnegative()
const deviceIdSchema = z.string().min(1)

const audioStateSchema = z.object({
    track: z.string().min(1),
    volume: z.number().finite().min(0).max(100),
    loop: z.boolean(),
    status: z.enum(['stopped', 'playing', 'failed']),
})

const outputStateSchema = z.object({
    lights: z.string().min(1).nullable(),
    audio: audioStateSchema.nullable(),
})

export const deviceStateSchema = outputStateSchema.extend({
    door: z.enum(['open', 'closed']),
})

export const helloSchema = z.object({
    gatewayId: z.string().min(1),
    version: z.string().min(1),
    devices: z.array(deviceIdSchema),
    state: deviceStateSchema,
    at: timestampSchema,
})

export const commandAckSchema = z.discriminatedUnion('ok', [
    z.object({
        commandId: z.string().min(1),
        ok: z.literal(true),
        outputs: outputStateSchema,
    }),
    z.object({
        commandId: z.string().min(1),
        ok: z.literal(false),
        error: z.string().min(1),
        outputs: outputStateSchema.optional(),
    }),
])

export const eventSchema = z.discriminatedUnion('type', [
    z.object({
        eventId: z.string().min(1),
        type: z.literal('door'),
        deviceId: deviceIdSchema,
        state: z.enum(['open', 'closed']),
        at: timestampSchema,
    }),
    z.object({
        eventId: z.string().min(1),
        type: z.literal('code'),
        deviceId: deviceIdSchema,
        code: z.string().min(1),
        at: timestampSchema,
    }),
])
