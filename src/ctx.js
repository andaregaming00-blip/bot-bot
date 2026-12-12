// Shared holder so feature files can reach the Discord client without circular imports.
// "hooks" lets features announce changes (orders, shop, reviews) without importing each other.
module.exports = { client: null, hooks: {} };
