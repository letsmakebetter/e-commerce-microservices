const jwt = require('jsonwebtoken')
const request = require('supertest')
const { ensureAdmin } = require('../src/admin')
const { createApp } = require('../src/app')
const { createUserRepository } = require('../src/repositories/users')
const { ada, openTestDatabase } = require('./helpers')

let database
let app

beforeAll(async () => {
    database = await openTestDatabase()
    app = createApp(database.config, database.db)
})

afterAll(() => database.close())

beforeEach(async () => {
    await database.db.collection('users').deleteMany({})
})

const register = (body = ada) => request(app).post('/auth/register').send(body)
const login = (email, password) => request(app).post('/auth/login').send({ email, password })
const signIn = async () => {
    await register()
    const { body } = await login(ada.email, ada.password)
    return `Bearer ${body.access_token}`
}

describe('registration', () => {
    test('creates an account without returning the password', async () => {
        const res = await register()
        expect(res.status).toBe(201)
        expect(res.body).toEqual({
            id: expect.stringMatching(/^[0-9a-f]{24}$/),
            name: 'Ada Lovelace',
            email: 'ada@example.com',
            mobile: '+905551112233',
            preferences: ada.preferences,
            role: 'customer',
        })
        const stored = await database.db.collection('users').findOne({})
        expect(stored.passwordHash).toMatch(/^\$2[aby]\$/)
        expect(JSON.stringify(stored)).not.toContain(ada.password)
    })

    test('an e-mail address can be used once, whatever its letter case', async () => {
        const answers = await Promise.all([register(), register({ ...ada, email: 'ADA@EXAMPLE.COM' })])
        expect(answers.map((res) => res.status).sort()).toEqual([201, 409])
        expect(answers.find((res) => res.status === 409).body.error.code).toBe('CONFLICT')
    })

    test('nobody can register as an administrator', async () => {
        const res = await register({ ...ada, role: 'admin' })
        expect(res.body.role).toBe('customer')
    })

    test('invalid input is reported per field', async () => {
        const res = await register({ ...ada, email: 'not-an-email', password: 'short' })
        expect(res.status).toBe(400)
        expect(res.body.error.code).toBe('VALIDATION_ERROR')
        expect(res.body.error.details.map(({ field }) => field).sort()).toEqual(['email', 'password'])
        expect(res.body.requestId).toBe(res.headers['x-request-id'])
    })

    test('a password longer than bcrypt can read is refused', async () => {
        expect((await register({ ...ada, password: 'ş'.repeat(40) })).status).toBe(400)
    })
})

describe('login', () => {
    test('gives a token the gateway can check', async () => {
        const { body: user } = await register()
        const res = await login('ADA@example.com', ada.password)
        expect(res.status).toBe(200)
        expect(res.body.token_type).toBe('bearer')
        const payload = jwt.verify(res.body.access_token, 'test-secret', { algorithms: ['HS256'] })
        expect(payload).toMatchObject({ sub: user.id, type: 'access', role: 'customer' })
        expect(payload.exp - payload.iat).toBe(3600)
    })

    test('a wrong password and an unknown e-mail get the same answer', async () => {
        await register()
        const wrong = await login(ada.email, 'wrong-password')
        const unknown = await login('nobody@example.com', 'wrong-password')
        expect(wrong.status).toBe(401)
        expect(unknown.status).toBe(401)
        expect(unknown.body.error).toEqual(wrong.body.error)
    })

    test('a query object instead of a string is refused', async () => {
        await register()
        expect((await login({ $gt: '' }, ada.password)).status).toBe(400)
    })
})

describe('profile', () => {
    test('can be read and changed', async () => {
        const token = await signIn()
        const read = await request(app).get('/users/me').set('Authorization', token)
        expect(read.body.email).toBe('ada@example.com')

        const renamed = await request(app).put('/users/me').set('Authorization', token).send({ name: 'Ada Byron' })
        expect(renamed.status).toBe(200)
        expect(renamed.body).toMatchObject({ name: 'Ada Byron', mobile: ada.mobile })

        const preferences = { currency: 'USD' }
        await request(app).put('/users/me').set('Authorization', token).send({ preferences })
        const after = await request(app).get('/users/me').set('Authorization', token)
        expect(after.body).toMatchObject({ name: 'Ada Byron', preferences })
    })

    test('a change that is not allowed changes nothing', async () => {
        const token = await signIn()
        await register({ ...ada, email: 'grace@example.com' })
        const put = (body) => request(app).put('/users/me').set('Authorization', token).send(body)
        expect((await put({ email: 'Grace@example.com' })).status).toBe(409)
        expect((await put({ name: null })).status).toBe(400)
        expect((await put({})).status).toBe(400)
        expect((await put({ role: 'admin' })).status).toBe(400)
        const after = await request(app).get('/users/me').set('Authorization', token)
        expect(after.body).toMatchObject({ name: ada.name, email: 'ada@example.com', role: 'customer' })
    })

    test('needs a valid token', async () => {
        const sign = (payload, secret = 'test-secret') => `Bearer ${jwt.sign(payload, secret)}`
        const { body: user } = await register()
        const tokens = [
            '',
            'Bearer invalid',
            sign({ sub: user.id, type: 'access' }, 'other-secret'),
            sign({ sub: user.id, type: 'refresh' }),
            sign({ sub: '1', type: 'access' }),
            sign({ sub: user.id, type: 'access', exp: 1 }),
        ]
        for (const token of tokens) {
            const res = await request(app).get('/users/me').set('Authorization', token)
            expect(res.status).toBe(401)
            expect(res.body.error.code).toBe('UNAUTHENTICATED')
        }
    })
})

describe('administrator', () => {
    const users = () => createUserRepository(database.db)
    const config = () => ({ ...database.config, adminEmail: 'Admin@example.com', adminPassword: 'admin-password' })

    test('is created once and can sign in', async () => {
        await ensureAdmin(config(), users())
        await ensureAdmin(config(), users())
        expect(await database.db.collection('users').countDocuments()).toBe(1)
        const { body } = await login('admin@example.com', 'admin-password')
        expect(jwt.decode(body.access_token).role).toBe('admin')
    })

    test('a customer with that e-mail does not become an administrator', async () => {
        await register({ ...ada, email: 'admin@example.com' })
        await ensureAdmin(config(), users())
        expect((await users().findByEmail('admin@example.com')).role).toBe('customer')
    })
})

describe('platform', () => {
    test('health, metrics and the API description answer', async () => {
        const health = await request(app).get('/health')
        expect(health.body).toMatchObject({ status: 'ok', service: 'user-service', dependencies: { mongodb: 'up' } })

        await request(app).get('/users/me')
        await request(app).get('/nothing/here')
        const { text } = await request(app).get('/metrics')
        expect(text).toMatch(/http_requests_total\{method="GET",route="\/users\/me",status="401"\} \d+/)
        expect(text).toContain('http_requests_total{method="GET",route="unmatched",status="404"} 1')

        const spec = await request(app).get('/openapi.json')
        expect(Object.keys(spec.body.paths)).toContain('/auth/register')
        expect((await request(app).get('/docs/')).status).toBe(200)
    })

    test('the request id is kept and errors have the shared format', async () => {
        const missing = await request(app).get('/nothing').set('X-Request-Id', 'trace-1')
        expect(missing.status).toBe(404)
        expect(missing.body).toEqual({ error: { code: 'NOT_FOUND', message: 'No route for GET /nothing' }, requestId: 'trace-1' })

        const broken = await request(app).post('/auth/login').set('Content-Type', 'application/json').send('{"a":')
        expect(broken.status).toBe(400)
        expect(broken.body.error.code).toBe('VALIDATION_ERROR')
    })

    test('a database that is down gives 503 on /ready', async () => {
        const db = { collection: () => undefined, command: () => Promise.reject(new Error('down')) }
        const res = await request(createApp(database.config, db)).get('/ready')
        expect(res.status).toBe(503)
        expect(res.body).toMatchObject({ status: 'degraded', dependencies: { mongodb: 'down' } })
    })
})
