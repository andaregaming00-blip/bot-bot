require('dotenv').config();
const { REST, Routes } = require('discord.js');
const commands = require('./commands');

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !CLIENT_ID || !GUILD_ID) {
  console.error('Fill DISCORD_TOKEN, CLIENT_ID and GUILD_ID in .env first.');
  process.exit(1);
}

new REST({ version: '10' }).setToken(DISCORD_TOKEN)
  .put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands })
  .then(() => console.log(`Registered ${commands.length} commands.`))
  .catch(err => { console.error(err); process.exit(1); });
