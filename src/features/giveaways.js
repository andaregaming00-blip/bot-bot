const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const ctx = require('../ctx');
const { db, save } = require('../db');
const { EPHEMERAL, asset, brandEmbed, requireAdmin, parseDuration, safeDm } = require('../util');

const persist = () => { save(); ctx.hooks.siteChanged?.(); };

function giveawayEmbed(g, winners = []) {
  const e = brandEmbed().setTitle(g.prize).setImage('attachment://banner_giveaway.png')
    .setFooter({ text: `${g.entries.length} entered` });
  if (!g.ended) {
    e.setDescription(
      'Press the button to enter. Press it again to leave.\n\n' +
      `Ends: <t:${Math.floor(g.endsAt / 1000)}:R>\nWinners: **${g.winners}**\nHosted by: <@${g.hostId}>` +
      (g.requiredRoleId ? `\nRequired role: <@&${g.requiredRoleId}>` : '')
    );
  } else {
    e.setDescription(
      `Giveaway ended.\n\nWinner${winners.length === 1 ? '' : 's'}: ` +
      (winners.length ? winners.map(id => `<@${id}>`).join(', ') : 'nobody entered') +
      `\nHosted by: <@${g.hostId}>`
    );
  }
  return e;
}

const enterRow = (disabled = false) => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('gw_enter').setLabel('Enter giveaway').setStyle(ButtonStyle.Primary).setDisabled(disabled)
);

function pickWinners(entries, count) {
  const pool = [...entries];
  const winners = [];
  while (pool.length && winners.length < count) {
    winners.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  return winners;
}

async function startGiveaway(interaction) {
  if (!(await requireAdmin(interaction))) return;
  const ms = parseDuration(interaction.options.getString('duration'));
  if (!ms) return interaction.reply({ content: 'Duration must look like 30m, 12h or 3d.', flags: EPHEMERAL });

  const g = {
    channelId: interaction.channelId,
    prize: interaction.options.getString('prize'),
    winners: interaction.options.getInteger('winners') ?? 1,
    requiredRoleId: interaction.options.getRole('required_role')?.id ?? null,
    endsAt: Date.now() + ms,
    hostId: interaction.user.id,
    entries: [],
    ended: false,
    winnerIds: [],
  };
  const msg = await interaction.channel.send({
    embeds: [giveawayEmbed(g)],
    files: [asset('banner_giveaway.png')],
    components: [enterRow()],
  });
  db.giveaways[msg.id] = g;
  persist();
  await interaction.reply({ content: `Giveaway started. Message ID: ${msg.id}`, flags: EPHEMERAL });
}

async function enterGiveaway(interaction) {
  const g = db.giveaways[interaction.message.id];
  if (!g || g.ended) return interaction.reply({ content: 'This giveaway has ended.', flags: EPHEMERAL });
  if (g.requiredRoleId && !interaction.member.roles.cache.has(g.requiredRoleId)) {
    return interaction.reply({ content: `You need the <@&${g.requiredRoleId}> role to enter.`, flags: EPHEMERAL });
  }

  const i = g.entries.indexOf(interaction.user.id);
  if (i >= 0) g.entries.splice(i, 1); else g.entries.push(interaction.user.id);
  persist();

  await interaction.update({ embeds: [giveawayEmbed(g)] }).catch(() => {});
  await interaction.followUp({
    content: i >= 0 ? 'You left the giveaway.' : 'You are in. Good luck!',
    flags: EPHEMERAL,
  }).catch(() => {});
}

async function endGiveaway(messageId) {
  const g = db.giveaways[messageId];
  if (!g || g.ended) return false;

  g.ended = true;
  g.winnerIds = pickWinners(g.entries, g.winners);
  persist();

  const channel = await ctx.client.channels.fetch(g.channelId).catch(() => null);
  if (!channel) return true;

  const msg = await channel.messages.fetch(messageId).catch(() => null);
  if (msg) await msg.edit({ embeds: [giveawayEmbed(g, g.winnerIds)], components: [enterRow(true)] }).catch(console.error);

  await channel.send({
    content: g.winnerIds.length
      ? `Congratulations ${g.winnerIds.map(id => `<@${id}>`).join(', ')}! You won **${g.prize}**. Open a ticket to claim it.`
      : `No one entered the giveaway for **${g.prize}**.`,
    allowedMentions: { users: g.winnerIds },
  }).catch(console.error);

  for (const id of g.winnerIds) {
    const user = await ctx.client.users.fetch(id).catch(() => null);
    if (user) await safeDm(user, { content: `You won **${g.prize}** in a Pulse Studio giveaway! Open a ticket in the server to claim it.` });
  }
  return true;
}

async function endCommand(interaction) {
  if (!(await requireAdmin(interaction))) return;
  const ok = await endGiveaway(interaction.options.getString('message_id').trim());
  await interaction.reply({ content: ok ? 'Giveaway ended.' : 'No running giveaway with that ID.', flags: EPHEMERAL });
}

async function rerollGiveaway(interaction) {
  if (!(await requireAdmin(interaction))) return;
  const g = db.giveaways[interaction.options.getString('message_id').trim()];
  if (!g) return interaction.reply({ content: 'No giveaway with that message ID.', flags: EPHEMERAL });
  if (!g.ended) return interaction.reply({ content: 'That giveaway is still running.', flags: EPHEMERAL });
  const [winner] = pickWinners(g.entries.filter(e => !g.winnerIds.includes(e)), 1);
  if (!winner) return interaction.reply({ content: 'No other entrants to pick from.', flags: EPHEMERAL });
  g.winnerIds.push(winner);
  persist();
  await interaction.reply({
    content: `New winner for **${g.prize}**: <@${winner}>. Congratulations!`,
    allowedMentions: { users: [winner] },
  });
}

function init() {
  setInterval(() => {
    const now = Date.now();
    for (const [id, g] of Object.entries(db.giveaways)) {
      if (!g.ended && g.endsAt <= now) endGiveaway(id).catch(console.error);
    }
  }, 15_000);
}

module.exports = {
  init,
  chat: { 'giveaway-start': startGiveaway, 'giveaway-end': endCommand, 'giveaway-reroll': rerollGiveaway },
  button: { gw_enter: enterGiveaway },
};
