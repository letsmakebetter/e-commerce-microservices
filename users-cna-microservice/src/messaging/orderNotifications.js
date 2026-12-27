const amqp = require('amqplib')
const { log } = require('../log')

const QUEUE = 'user-service.order-notifications'

const MESSAGES = {
    'order.paid': (order) => `Your order is paid. Total: ${order.total} ${order.currency}.`,
    'order.payment_failed': (order) => `The payment of ${order.total} ${order.currency} failed. Nothing was charged.`,
    'order.cancelled': () => 'Your order was cancelled.',
}

/**
 * Turns one order event (docs/api-contracts/events.md) into a notification for the
 * customer. Orders of somebody without an account and unknown event types are ignored.
 */
const handleOrderEvent = async (event, notifications) => {
    const userId = /^user-([0-9a-f]{24})$/.exec(event.data?.customerId ?? '')?.[1]
    const message = MESSAGES[event.type]
    if (!userId || !message) {
        return false
    }
    return notifications.add({
        eventId: event.eventId,
        userId,
        type: event.type,
        orderId: event.orderId,
        message: message(event.data),
        createdAt: new Date(event.occurredAt),
    })
}

/** Handles a message and confirms it only after the notification is stored. */
const onMessage = (channel, notifications) => async (message) => {
    if (!message) {
        return
    }
    let event
    try {
        event = JSON.parse(message.content.toString())
        const added = await handleOrderEvent(event, notifications)
        channel.ack(message)
        log('info', added ? 'notification stored' : 'event ignored', {
            requestId: event.requestId,
            type: event.type,
            orderId: event.orderId,
        })
    } catch (err) {
        // One more try, then the message goes to the ".dead" queue.
        const retry = !message.fields.redelivered
        log('error', retry ? 'event failed, trying once more' : 'event failed twice, moved to the dead queue', {
            requestId: event?.requestId,
            error: String(err),
        })
        channel.nack(message, false, retry)
    }
}

const consume = async (connection, config, notifications) => {
    const { eventsExchange } = config
    const dead = `${eventsExchange}.dead`
    const channel = await connection.createChannel()
    await channel.assertExchange(eventsExchange, 'topic', { durable: true })
    await channel.assertExchange(dead, 'direct', { durable: true })
    await channel.assertQueue(`${QUEUE}.dead`, { durable: true })
    await channel.bindQueue(`${QUEUE}.dead`, dead, QUEUE)
    await channel.assertQueue(QUEUE, { durable: true, deadLetterExchange: dead, deadLetterRoutingKey: QUEUE })
    await channel.bindQueue(QUEUE, eventsExchange, 'order.*')
    await channel.prefetch(10)
    await channel.consume(QUEUE, onMessage(channel, notifications))
}

/**
 * Reads order events from RabbitMQ and connects again whenever the connection is lost.
 * Returns the function that stops it.
 */
const startOrderNotifications = (config, notifications) => {
    if (!config.rabbitUrl) {
        return async () => undefined
    }
    let connection
    let timer
    let stopped = false

    const connect = async (delaySeconds) => {
        const again = () => {
            if (!stopped) {
                timer = setTimeout(() => void connect(Math.min(delaySeconds * 2, 30)), delaySeconds * 1000)
            }
        }
        try {
            connection = await amqp.connect(config.rabbitUrl, { timeout: 5000 })
        } catch (err) {
            log('warn', `no RabbitMQ connection, trying again in ${delaySeconds} s`, { error: String(err) })
            return again()
        }
        connection.on('error', (err) => log('warn', 'RabbitMQ connection error', { error: String(err) }))
        connection.on('close', () => {
            delaySeconds = 1
            again()
        })
        try {
            await consume(connection, config, notifications)
            log('info', `listening to order events on ${QUEUE}`)
        } catch (err) {
            log('error', 'could not listen to order events', { error: String(err) })
            await connection.close().catch(() => undefined)
        }
    }
    void connect(1)

    return async () => {
        stopped = true
        clearTimeout(timer)
        await connection?.close().catch(() => undefined)
    }
}

module.exports = { handleOrderEvent, onMessage, startOrderNotifications }
