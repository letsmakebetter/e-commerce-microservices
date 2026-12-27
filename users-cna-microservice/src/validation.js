const { z } = require('zod')
const { ApiError } = require('./errors')

const email = z.string().trim().toLowerCase().email().max(255)
// bcrypt only reads the first 72 bytes of a password.
const password = z
    .string()
    .min(8)
    .refine((value) => Buffer.byteLength(value) <= 72, 'must be at most 72 bytes long')

const profile = {
    name: z.string().trim().min(2).max(100),
    email,
    mobile: z.string().trim().min(7).max(30),
    preferences: z.record(z.unknown()),
}

const registration = z.object({ ...profile, preferences: profile.preferences.default({}), password })

const credentials = z.object({ email, password: z.string().min(1).max(200) })

const profileUpdate = z
    .object(profile)
    .partial()
    .refine((changes) => Object.keys(changes).length > 0, 'Provide at least one field to update.')

/** The checked body. Fields the schema does not know, such as "role", are left out. */
const parse = (schema, body) => {
    const result = schema.safeParse(body)
    if (!result.success) {
        const details = result.error.issues.map((issue) => ({ field: issue.path.join('.') || 'body', message: issue.message }))
        throw new ApiError(400, 'VALIDATION_ERROR', 'Request validation failed', details)
    }
    return result.data
}

module.exports = { registration, credentials, profileUpdate, parse }
