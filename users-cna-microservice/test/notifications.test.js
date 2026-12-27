const request = require('supertest')
const { createApp } = require('../src/app')
const { handleOrderEvent, onMessage } = require('../src/messaging/orderNotifications')
const { createNotificationRepository } = require('../src/repositories/notifications')
const { ada, openTestDatabase } = require('./helpers')

let database
let app
let notifications

beforeAll(async () => {
    database = await openTestDatabase()
    app = createApp(database.config, database.db)
    notifications = createNotificationRepository(database.db)
})

afterAll(() => database.close())

const signUp = async (email) => {
    const { body } = await request(app).post('/auth/register').send({ ...ada, email })
    const login = await request(app).post('/auth/login').send({ email, password: ada.password })
    return { id: body.id, token: `Bearer ${login.body.access_token}` }
}

const orderEvent = (userId, type = 'order.paid', eventId = `event-${Math.random()}`, occurredAt = '2026-12-27T10:00:00.000Z') => ({
    eventId,
    type,
    occurredAt,
    source: 'order-service',
    requestId: 'trace-1',
    orderId: 'order-1',
    data: { customerId: `user-${userId}`, status: 'PAID', total: '59.00', currency: 'USD', items: [] },
})

const fakeChannel = () => ({ ack: jest.fn(), nack: jest.fn() })
const message = (content, redelivered = false) => ({ content: Buffer.from(content), fields: { redelivered } })

test('order events become notifications of that customer only', async () => {
    const buyer = await signUp('buyer@example.com')
    const other = await signUp('other@example.com')
    await handleOrderEvent(orderEvent(buyer.id), notifications)
    await handleOrderEvent(orderEvent(buyer.id, 'order.cancelled', 'event-2', '2026-12-27T11:00:00.000Z'), notifications)

    const list = async ({ token }) => (await request(app).get('/users/me/notifications').set('Authorization', token)).body.data
    expect(await list(buyer)).toMatchObject([
        { type: 'order.cancelled', message: 'Your order was cancelled.', read: false },
        { type: 'order.paid', orderId: 'order-1', message: 'Your order is paid. Total: 59.00 USD.', read: false },
    ])
    expect(await list(other)).toEqual([])
    expect((await request(app).get('/users/me/notifications')).status).toBe(401)

    const read = await request(app).post('/users/me/notifications/read').set('Authorization', buyer.token)
    expect(read.status).toBe(204)
    expect((await list(buyer)).every((notification) => notification.read)).toBe(true)
})

test('the same event twice gives one notification', async () => {
    const { id } = await signUp('twice@example.com')
    expect(await handleOrderEvent(orderEvent(id, 'order.paid', 'event-same'), notifications)).toBe(true)
    expect(await handleOrderEvent(orderEvent(id, 'order.paid', 'event-same'), notifications)).toBe(false)
    expect(await notifications.list(id)).toHaveLength(1)
})

test('orders without an account and other events are confirmed and ignored', async () => {
    const add = jest.fn()
    const channel = fakeChannel()
    const guest = { ...orderEvent('x'), data: { customerId: 'ada@example.com' } }
    await onMessage(channel, { add })(message(JSON.stringify(guest)))
    await onMessage(channel, { add })(message(JSON.stringify(orderEvent('a'.repeat(24), 'order.shipped'))))
    expect(add).not.toHaveBeenCalled()
    expect(channel.ack).toHaveBeenCalledTimes(2)
})

test('a message that fails is tried once more and then given up', async () => {
    const channel = fakeChannel()
    const broken = { add: () => Promise.reject(new Error('MongoDB is down')) }
    const event = JSON.stringify(orderEvent('a'.repeat(24)))
    await onMessage(channel, broken)(message(event))
    expect(channel.nack).toHaveBeenLastCalledWith(expect.anything(), false, true)
    await onMessage(channel, broken)(message(event, true))
    expect(channel.nack).toHaveBeenLastCalledWith(expect.anything(), false, false)
    await onMessage(channel, broken)(message('not json', true))
    expect(channel.nack).toHaveBeenCalledTimes(3)
    expect(channel.ack).not.toHaveBeenCalled()
})
