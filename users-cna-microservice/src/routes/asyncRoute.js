/** Express 4 does not catch a rejected promise by itself. */
const asyncRoute = (handler) => (req, res, next) => handler(req, res, next).catch(next)

module.exports = { asyncRoute }
