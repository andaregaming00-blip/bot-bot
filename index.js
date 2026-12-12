require('dotenv').config();
const { Client, GatewayIntentBits, Events, ActivityType } = require('discord.js');
const ctx = require('./src/ctx');
const { db } = require('./src/db');
const commands = require('./commands');
const { EPHEMERAL, BRAND } = require('./src/util');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, // MessageContent lets the bot read website order posts
  ],
});
ctx.client = client;

const features = [
  require('./src/features/welcome'),
  require('./src/features/tickets'),
  require('./src/features/orders'),
  require('./src/features/reviews'),
  require('./src/features/shop'),
  require('./src/features/giveaways'),
  require('./src/features/announce'),
  require('./src/features/portfolio'),
  require('./src/features/info'),
  require('./src/features/stats'),
  require('./src/features/backup'),
  require('./src/features/website'),
];

// Collect every feature's handlers into one lookup per interaction type.
const route = key => Object.assign({}, ...features.map(f => f[key] ?? {}));
const handlers = {
  chat: route('chat'),
  button: route('button'),
  select: route('select'),
  modal: route('modal'),
  autocomplete: route('autocomplete'),
};
for (const f of features) f.init?.(client);

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      await handlers.chat[interaction.commandName]?.(interaction);
    } else if (interaction.isAutocomplete()) {
      await handlers.autocomplete[interaction.commandName]?.(interaction);
    } else if (interaction.isStringSelectMenu()) {
      await handlers.select[interaction.customId.split(':')[0]]?.(interaction);
    } else if (interaction.isButton()) {
      await handlers.button[interaction.customId.split(':')[0]]?.(interaction);
    } else if (interaction.isModalSubmit()) {
      await handlers.modal[interaction.customId.split(':')[0]]?.(interaction);
    }
  } catch (err) {
    console.error('Interaction error:', err);
    if (interaction.isAutocomplete()) return;
    const msg = { content: 'Something went wrong. Please try again or tell staff.', flags: EPHEMERAL };
    if (interaction.deferred || interaction.replied) interaction.followUp(msg).catch(() => {});
    else interaction.reply(msg).catch(() => {});
  }
});

// Rotating status line.
function startPresence() {
  const lines = () => {
    const active = Object.values(db.orders).filter(o => !['delivered', 'cancelled'].includes(o.status)).length;
    return [
      active ? `${active} custom order${active === 1 ? '' : 's'} in the works` : 'for new orders',
      `${db.shop.length} plugins in the shop`,
      '/shop  /faq  /pricing',
    ];
  };
  let i = 0;
  const tick = () => {
    const list = lines();
    client.user.setPresence({ activities: [{ name: list[i++ % list.length], type: ActivityType.Watching }], status: 'online' });
  };
  tick();
  setInterval(tick, 30_000);
}

// Register the slash commands every start, so no separate deploy step is needed.
async function registerCommands(c) {
  const guildId = process.env.GUILD_ID;
  const servers = c.guilds.cache.map(g => `${g.name} (${g.id})`);
  console.log(`The bot is in ${servers.length} server(s): ${servers.join(', ') || 'none'}`);

  if (!guildId) return console.error('GUILD_ID is missing. Add your server ID to the environment variables.');
  if (!c.guilds.cache.has(guildId)) {
    return console.error(
      `The bot is NOT in the server with ID ${guildId}. Either GUILD_ID is wrong (use the ID of your server, ` +
      'from the list above) or the bot was never invited. Invite it with the link in the README.'
    );
  }
  try {
    const set = await c.application.commands.set(commands, guildId);
    console.log(`Registered ${set.size} slash commands in your server. Type / in Discord to see them.`);
  } catch (err) {
    console.error(
      `Could not register commands: ${err.message}\n` +
      'If it says Missing Access, re-invite the bot using the README link (it must include applications.commands).'
    );
  }
}

client.once(Events.ClientReady, async c => {
  console.log(`${BRAND} bot online as ${c.user.tag}`);
  await registerCommands(c);
  startPresence();
});

process.on('unhandledRejection', err => console.error('Unhandled rejection:', err));
client.login(process.env.DISCORD_TOKEN);
