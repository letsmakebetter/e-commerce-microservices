const { randomUUID } = require('crypto')
const { loadConfig } = require('../src/config')
const { connectDatabase } = require('../src/db')

/** The tests use a real MongoDB (MONGODB_URL, default localhost) and a database of their own. */
const openTestDatabase = async (overrides = {}) => {
    const config = {
        ...loadConfig({ MONGODB_URL: process.env.MONGODB_URL }),
        mongoDatabase: `users-test-${randomUUID()}`,
        jwtSecret: 'test-secret',
        ...overrides,
    }
    const { client, db } = await connectDatabase(config)
    const close = async () => {
        await db.dropDatabase()
        await client.close()
    }
    return { config, client, db, close }
}

const ada = {
    name: 'Ada Lovelace',
    email: 'Ada@example.com',
    mobile: '+905551112233',
    password: 'secure-password',
    preferences: { currency: 'TRY', notifications: { email: true } },
}

module.exports = { ada, openTestDatabase }
