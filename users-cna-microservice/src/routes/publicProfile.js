/** What a client may see of a user. The password hash never leaves the service. */
const publicProfile = ({ id, name, email, mobile, preferences, role }) => ({ id, name, email, mobile, preferences, role })

module.exports = { publicProfile }
