const { randomUUID } = require('crypto')

/** Keeps the X-Request-Id of the gateway (or creates one) and returns it. */
const requestId = (req, res, next) => {
    const incoming = req.header('x-request-id')
    const id = incoming && incoming.length <= 128 ? incoming : randomUUID()
    res.locals.requestId = id
    res.setHeader('X-Request-Id', id)
    next()
}

module.exports = { requestId }
