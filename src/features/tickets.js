const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, ChannelType, PermissionFlagsBits,
  AttachmentBuilder, EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
} = require('discord.js');
const ctx = require('../ctx');
const { db, save } = require('../db');
const {
  cfg, BRAND, EPHEMERAL, asset, brandEmbed, isStaff, requireStaff, requireAdmin, trunc, parseTicketTopic, safeDm,
} = require('../util');
const { reviewRow } = require('./reviews');

const TICKET_TYPES = {
  plugin:  { label: 'Custom plugin',         description: 'A plugin built to your exact spec' },
  server:  { label: 'Full server setup',     description: 'Complete server, configured and ready to launch' },
  lobby:   { label: 'Lobby setup',           description: 'Hub / lobby with navigation and extras' },
  boss:    { label: 'Boss arena or dungeon', description: 'Custom bosses, arenas and dungeons' },
  pack:    { label: 'Resource pack',         description: 'Custom textures, models and sounds' },
  support: { label: 'Support or question',   description: 'Help with an existing order or a quick question' },
};

const BASE_PERMS = [
  PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles,
];

// ------------------------------------------------------------ panel
function panelRow() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('ticket_select')
      .setPlaceholder('What do you need?')
      .addOptions(Object.entries(TICKET_TYPES).map(([value, t]) => ({ label: t.label, description: t.description, value })))
  );
}

async function postTicketPanel(interaction) {
  if (!(await requireAdmin(interaction))) return;
  const embed = brandEmbed()
    .setTitle('Start an order')
    .setDescription(
      'Pick what you need from the menu below and fill in a short brief. ' +
      'A private channel opens for you and our team, and we reply with a quote.'
    )
    .setImage('attachment://banner_tickets.png');
  await interaction.channel.send({ embeds: [embed], files: [asset('banner_tickets.png')], components: [panelRow()] });
  await interaction.reply({ content: 'Ticket panel posted.', flags: EPHEMERAL });
}

const findOpenTicket = (guild, userId) =>
  guild.channels.cache.find(c => parseTicketTopic(c.topic)?.ownerId === userId);

// A select menu keeps showing the chosen option, so re-send it fresh.
const resetPanel = message => message.edit({ components: [panelRow()] }).catch(() => {});

// ------------------------------------------------------------ open a ticket
async function ticketSelect(interaction) {
  const type = interaction.values[0];
  const info = TICKET_TYPES[type];
  if (!info) return interaction.reply({ content: 'Unknown ticket type.', flags: EPHEMERAL });

  const existing = findOpenTicket(interaction.guild, interaction.user.id);
  if (existing) {
    await interaction.reply({ content: `You already have an open ticket: ${existing}`, flags: EPHEMERAL });
    return resetPanel(interaction.message);
  }

  const input = (id, label, style, opts = {}) => new ActionRowBuilder().addComponents(
    new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style)
      .setRequired(opts.required ?? false).setMaxLength(opts.max ?? 100)
      .setPlaceholder(opts.placeholder ?? '')
  );

  const modal = new ModalBuilder()
    .setCustomId(`ticket_modal:${type}`)
    .setTitle(trunc(info.label, 45))
    .addComponents(
      input('details', 'What do you need?', TextInputStyle.Paragraph,
        { required: true, max: 1000, placeholder: 'Features, commands, how it should behave...' }),
      input('platform', 'Minecraft version and server software', TextInputStyle.Short, { placeholder: 'Example: 1.21 Paper' }),
      input('budget', 'Budget and deadline', TextInputStyle.Short, { placeholder: 'Example: around 50 USD, within 2 weeks' })
    );

  await interaction.showModal(modal);
  resetPanel(interaction.message);
}

function ticketButtons(claimed) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket_claim').setLabel(claimed ? 'Unclaim' : 'Claim').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ticket_close').setLabel('Close ticket').setStyle(ButtonStyle.Danger)
  );
}

async function createTicket(guild, user, type, brief) {
  const info = TICKET_TYPES[type] ?? TICKET_TYPES.support;
  const overwrites = [
    { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: user.id, allow: BASE_PERMS },
    { id: ctx.client.user.id, allow: [...BASE_PERMS, PermissionFlagsBits.ManageChannels] },
  ];
  if (cfg.staffRole) overwrites.push({ id: cfg.staffRole, allow: BASE_PERMS });

  const safeName = user.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'user';
  const channel = await guild.channels.create({
    name: `${type}-${safeName}`,
    type: ChannelType.GuildText,
    parent: cfg.ticketCategory || null,
    topic: `ticket:${user.id}:${type}`,
    permissionOverwrites: overwrites,
  });

  const embed = brandEmbed()
    .setTitle(info.label)
    .setDescription(`Hi <@${user.id}>, thanks for reaching out to ${BRAND}. Here is your brief. Our team will reply with a quote soon.` +
      (brief.ref ? ` It came from our website (order ${brief.ref}).` : ''))
    .addFields({ name: 'What they need', value: trunc(brief.details, 1024) });
  if (brief.platform) embed.addFields({ name: 'Version and software', value: trunc(brief.platform, 1024), inline: true });
  if (brief.budget) embed.addFields({ name: 'Budget and deadline', value: trunc(brief.budget, 1024), inline: true });

  const staffPing = cfg.staffRole ? `<@&${cfg.staffRole}>` : '';
  await channel.send({
    content: `<@${user.id}> ${staffPing}`.trim(),
    embeds: [embed],
    components: [ticketButtons(false)],
    allowedMentions: { users: [user.id], roles: cfg.staffRole ? [cfg.staffRole] : [] },
  });
  return channel;
}

async function ticketModal(interaction) {
  const type = interaction.customId.split(':')[1];
  const info = TICKET_TYPES[type];
  const { guild, user } = interaction;
  if (!info) return interaction.reply({ content: 'Unknown ticket type.', flags: EPHEMERAL });

  await interaction.deferReply({ flags: EPHEMERAL });

  const existing = findOpenTicket(guild, user.id);
  if (existing) return interaction.editReply(`You already have an open ticket: ${existing}`);

  const brief = {
    details: interaction.fields.getTextInputValue('details').trim(),
    platform: interaction.fields.getTextInputValue('platform').trim(),
    budget: interaction.fields.getTextInputValue('budget').trim(),
  };

  const channel = await createTicket(guild, user, type, brief);

  await interaction.editReply(`Your ticket is ready: ${channel}`);
}

// ------------------------------------------------------------ claim / add / remove
async function ticketClaim(interaction) {
  if (!(await requireStaff(interaction))) return;
  if (!parseTicketTopic(interaction.channel?.topic)) return;

  const rec = (db.tickets[interaction.channelId] ??= {});
  const isAdmin = interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild);
  if (rec.claimedBy && rec.claimedBy !== interaction.user.id && !isAdmin) {
    return interaction.reply({ content: `Already claimed by <@${rec.claimedBy}>.`, flags: EPHEMERAL });
  }
  if (rec.claimedBy) delete rec.claimedBy; else rec.claimedBy = interaction.user.id;
  save();

  const embed = EmbedBuilder.from(interaction.message.embeds[0])
    .setFooter({ text: rec.claimedBy ? `Claimed by ${interaction.member.displayName}` : BRAND });
  await interaction.update({ embeds: [embed], components: [ticketButtons(Boolean(rec.claimedBy))] });
}

async function ticketAdd(interaction) {
  if (!(await requireStaff(interaction))) return;
  if (!parseTicketTopic(interaction.channel?.topic)) {
    return interaction.reply({ content: 'Use this inside a ticket.', flags: EPHEMERAL });
  }
  const user = interaction.options.getUser('user');
  await interaction.channel.permissionOverwrites.edit(user.id, {
    ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true,
  });
  await interaction.reply({ content: `${user} was added to this ticket.`, allowedMentions: { users: [user.id] } });
}

async function ticketRemove(interaction) {
  if (!(await requireStaff(interaction))) return;
  const t = parseTicketTopic(interaction.channel?.topic);
  if (!t) return interaction.reply({ content: 'Use this inside a ticket.', flags: EPHEMERAL });
  const user = interaction.options.getUser('user');
  if (user.id === t.ownerId) {
    return interaction.reply({ content: 'You cannot remove the ticket owner. Close the ticket instead.', flags: EPHEMERAL });
  }
  await interaction.channel.permissionOverwrites.delete(user.id);
  await interaction.reply({ content: `${user} was removed from this ticket.`, allowedMentions: { parse: [] } });
}

// ------------------------------------------------------------ close
async function buildTranscript(channel) {
  const all = [];
  let before;
  while (all.length < 1000) {
    const batch = await channel.messages.fetch(before ? { limit: 100, before } : { limit: 100 });
    if (!batch.size) break;
    all.push(...batch.values());
    before = batch.last().id;
  }
  all.reverse();
  return all.map(m => {
    const files = m.attachments.size ? ' ' + [...m.attachments.values()].map(a => a.url).join(' ') : '';
    return `[${m.createdAt.toISOString()}] ${m.author.tag}: ${m.content}${files}`;
  }).join('\n');
}

async function ticketClose(interaction) {
  const t = parseTicketTopic(interaction.channel?.topic);
  if (!t) return interaction.reply({ content: 'This is not a ticket channel.', flags: EPHEMERAL });
  if (interaction.user.id !== t.ownerId && !isStaff(interaction.member)) {
    return interaction.reply({ content: 'Only the ticket owner or staff can close this ticket.', flags: EPHEMERAL });
  }
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket_close_confirm').setLabel('Yes, close it').setStyle(ButtonStyle.Danger)
  );
  await interaction.reply({ content: 'Close this ticket? A transcript is saved first.', components: [row], flags: EPHEMERAL });
}

async function ticketCloseConfirm(interaction) {
  const channel = interaction.channel;
  const t = parseTicketTopic(channel?.topic);
  if (!t) return interaction.update({ content: 'This is not a ticket channel.', components: [] });
  if (interaction.user.id !== t.ownerId && !isStaff(interaction.member)) {
    return interaction.update({ content: 'Only the ticket owner or staff can close this ticket.', components: [] });
  }

  await interaction.update({ content: 'Closing...', components: [] });
  await channel.send(`Ticket closed by ${interaction.user.username}. This channel will be deleted in 5 seconds.`);

  let transcriptFile = null;
  try {
    const text = await buildTranscript(channel);
    transcriptFile = () => new AttachmentBuilder(Buffer.from(text || '(empty)', 'utf8'), { name: `${channel.name}.txt` });
    const log = cfg.transcriptChannel && interaction.guild.channels.cache.get(cfg.transcriptChannel);
    if (log) {
      await log.send({
        content: `Ticket **${channel.name}** (opened by <@${t.ownerId}>) closed by ${interaction.user.username}.`,
        files: [transcriptFile()],
        allowedMentions: { parse: [] },
      });
    }
  } catch (err) {
    console.error('Transcript error:', err);
  }

  // Send the customer a copy, plus a review button if they have a delivered, unreviewed order.
  try {
    const owner = await ctx.client.users.fetch(t.ownerId);
    const pending = Object.values(db.orders)
      .filter(o => o.userId === t.ownerId && o.status === 'delivered' && !o.reviewed)
      .sort((a, b) => (b.deliveredAt ?? 0) - (a.deliveredAt ?? 0))[0];
    const payload = {
      embeds: [brandEmbed().setTitle('Your ticket was closed')
        .setDescription(`Thanks for choosing ${BRAND}. A copy of the conversation is attached.` +
          (pending ? '\n\nHow was your order? A quick review helps us a lot.' : ''))],
      components: pending ? [reviewRow(`o${pending.id}`)] : [],
    };
    if (transcriptFile) payload.files = [transcriptFile()];
    await safeDm(owner, payload);
  } catch (err) {
    console.error('Ticket DM error:', err);
  }

  delete db.tickets[channel.id];
  save();
  setTimeout(() => channel.delete('Ticket closed').catch(console.error), 5000);
}

module.exports = {
  TICKET_TYPES, createTicket,
  chat: { 'ticket-panel': postTicketPanel, 'ticket-add': ticketAdd, 'ticket-remove': ticketRemove },
  select: { ticket_select: ticketSelect },
  modal: { ticket_modal: ticketModal },
  button: { ticket_claim: ticketClaim, ticket_close: ticketClose, ticket_close_confirm: ticketCloseConfirm },
};
