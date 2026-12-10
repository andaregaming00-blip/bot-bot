require('dotenv').config();
const { Client, GatewayIntentBits, Events, ActivityType } = require('discord.js');
const ctx = require('./src/ctx');
const { db } = require('./src/db');
const { EPHEMERAL, BRAND } = require('./src/util');

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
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

client.once(Events.ClientReady, c => {
  console.log(`${BRAND} bot online as ${c.user.tag}`);
  startPresence();
});

process.on('unhandledRejection', err => console.error('Unhandled rejection:', err));
client.login(process.env.DISCORD_TOKEN);
