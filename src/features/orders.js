const { ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } = require('discord.js');
const ctx = require('../ctx');
const { db, save } = require('../db');
const {
  cfg, EPHEMERAL, brandEmbed, isStaff, requireStaff, money, trunc, validUrl, safeDm, parseTicketTopic,
  giveCustomerRole,
} = require('../util');
const content = require('../content');
const { TICKET_TYPES } = require('./tickets');
const { reviewRow } = require('./reviews');
const shop = require('./shop');

const STATUSES = {
  pending:          { label: 'Awaiting quote' },
  quoted:           { label: 'Quote sent' },
  awaiting_payment: { label: 'Awaiting payment' },
  in_progress:      { label: 'In progress' },
  in_review:        { label: 'In review (testing)' },
  delivered:        { label: 'Delivered' },
  cancelled:        { label: 'Cancelled' },
};
const FLOW = ['quoted', 'awaiting_payment', 'in_progress', 'in_review', 'delivered'];
const isActive = o => !['delivered', 'cancelled'].includes(o.status);

function progressBar(status) {
  if (status === 'cancelled') return '▱▱▱▱▱  Cancelled';
  if (status === 'pending') return '▱▱▱▱▱  Awaiting quote';
  const i = FLOW.indexOf(status);
  return `${'▰'.repeat(i + 1)}${'▱'.repeat(FLOW.length - i - 1)}  ${i + 1}/${FLOW.length}`;
}

function orderEmbed(o) {
  const e = brandEmbed()
    .setTitle(`Order #${o.id}${o.ref ? ` (${o.ref})` : ''}: ${o.title}`)
    .setDescription(trunc(o.description, 1500))
    .addFields(
      { name: 'Price', value: o.price ? money(o.price) : 'To be quoted', inline: true },
      { name: 'Status', value: STATUSES[o.status].label, inline: true },
      { name: 'Deadline', value: o.deadline || 'To be agreed', inline: true },
      { name: 'Progress', value: progressBar(o.status) },
    )
    .setTimestamp(o.updatedAt);
  const last = o.notes[o.notes.length - 1];
  if (last) e.addFields({ name: 'Latest update', value: trunc(last.text, 1000) });
  return e;
}

const quoteRow = id => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`quote_accept:${id}`).setLabel('Accept quote').setStyle(ButtonStyle.Success),
  new ButtonBuilder().setCustomId(`quote_decline:${id}`).setLabel('Decline').setStyle(ButtonStyle.Secondary)
);

// ------------------------------------------------------------ status changes (shared)
async function setOrderStatus(o, status, { note, by, quiet = false, skipSync = false } = {}) {
  o.status = status;
  o.updatedAt = Date.now();
  if (note) o.notes.push({ text: note, at: Date.now(), by });
  if (status === 'delivered') o.deliveredAt = Date.now();
  save();

  const channel = await ctx.client.channels.fetch(o.channelId).catch(() => null);
  if (channel) {
    const tracker = o.trackerMessageId && await channel.messages.fetch(o.trackerMessageId).catch(() => null);
    if (tracker) await tracker.edit({ embeds: [orderEmbed(o)], components: [] }).catch(console.error);
    await channel.send({
      content: `<@${o.userId}> Order #${o.id} is now **${STATUSES[status].label}**${note ? `\n${note}` : ''}`,
      allowedMentions: { users: [o.userId] },
    }).catch(console.error);
    if (status === 'delivered' && !quiet) {
      await channel.send({
        embeds: [brandEmbed().setTitle('How did we do?').setDescription('A short review helps other server owners trust us.')],
        components: [reviewRow(`o${o.id}`)],
      }).catch(console.error);
    }
  }

  if (!quiet && o.userId) {
    const user = await ctx.client.users.fetch(o.userId).catch(() => null);
    if (user) {
      await safeDm(user, {
        embeds: [orderEmbed(o)],
        components: status === 'delivered' ? [reviewRow(`o${o.id}`)] : [],
      });
    }
  }
  if (status === 'delivered' && o.userId) await giveCustomerRole(channel?.guild, o.userId);
  if (!skipSync) ctx.hooks.orderChanged?.(o, { note, by });
  if (status === 'delivered') ctx.hooks.siteChanged?.();
}

// ------------------------------------------------------------ /quote
async function quote(interaction) {
  if (!(await requireStaff(interaction))) return;
  const t = parseTicketTopic(interaction.channel?.topic);
  if (!t) return interaction.reply({ content: 'Use /quote inside a customer ticket.', flags: EPHEMERAL });

  await interaction.deferReply({ flags: EPHEMERAL });
  const owner = await interaction.guild.members.fetch(t.ownerId).catch(() => null);
  const fields = {
    title: interaction.options.getString('title') ?? TICKET_TYPES[t.type]?.label ?? 'Custom order',
    description: interaction.options.getString('description'),
    price: interaction.options.getNumber('price'),
    deadline: interaction.options.getString('deadline'),
  };
  // A website order already waiting for its quote in this ticket is reused, so it keeps its PS- reference.
  let o = Object.values(db.orders).find(x => x.channelId === interaction.channelId && x.status === 'pending');
  if (o) {
    Object.assign(o, fields, { status: 'quoted', updatedAt: Date.now(), quotedBy: interaction.user.id });
  } else {
    o = {
      id: db.nextOrderId++, userId: t.ownerId, userTag: owner?.user.username ?? 'unknown',
      channelId: interaction.channelId, ...fields, status: 'quoted', createdAt: Date.now(), updatedAt: Date.now(),
      notes: [], quotedBy: interaction.user.id, trackerMessageId: null, reviewed: false,
    };
    db.orders[o.id] = o;
  }

  const msg = await interaction.channel.send({
    content: `<@${t.ownerId}> your quote is ready.`,
    embeds: [orderEmbed(o)],
    components: [quoteRow(o.id)],
    allowedMentions: { users: [t.ownerId] },
  });
  o.trackerMessageId = msg.id;
  save();
  ctx.hooks.orderChanged?.(o, { note: `Quote sent: ${money(o.price)}. ${o.description}` });
  await interaction.editReply(`Quote sent as order #${o.id}.`);
}

async function quoteAnswer(interaction, accept) {
  const o = db.orders[interaction.customId.split(':')[1]];
  if (!o) return interaction.reply({ content: 'This quote no longer exists.', flags: EPHEMERAL });
  if (interaction.user.id !== o.userId) {
    return interaction.reply({ content: 'Only the customer can answer this quote.', flags: EPHEMERAL });
  }
  if (o.status !== 'quoted') {
    return interaction.reply({ content: 'This quote was already answered.', flags: EPHEMERAL });
  }

  o.status = accept ? 'awaiting_payment' : 'cancelled';
  o.updatedAt = Date.now();
  o.notes.push({ text: accept ? 'Quote accepted by the customer.' : 'Quote declined. Tell us what to change and we will send a new one.', at: Date.now() });
  save();
  await interaction.update({ embeds: [orderEmbed(o)], components: [] });

  if (accept) {
    await interaction.channel.send({
      content: cfg.staffRole ? `<@&${cfg.staffRole}> quote #${o.id} accepted.` : undefined,
      embeds: [brandEmbed().setTitle('Payment').setDescription(content.paymentInstructions)],
      allowedMentions: { roles: cfg.staffRole ? [cfg.staffRole] : [] },
    });
  }
}

// ------------------------------------------------------------ /order-status
async function orderStatus(interaction) {
  if (!(await requireStaff(interaction))) return;
  const o = db.orders[interaction.options.getInteger('order_id')];
  if (!o) return interaction.reply({ content: 'No order with that number.', flags: EPHEMERAL });

  await interaction.deferReply({ flags: EPHEMERAL });
  const status = interaction.options.getString('status');
  await setOrderStatus(o, status, { note: interaction.options.getString('note'), by: interaction.user.id });
  await interaction.editReply(`Order #${o.id} set to ${STATUSES[status].label}.`);
}

// ------------------------------------------------------------ /orders
async function ordersList(interaction) {
  const target = interaction.options.getUser('user');
  const staff = isStaff(interaction.member);
  if (target && target.id !== interaction.user.id && !staff) {
    return interaction.reply({ content: 'You can only view your own orders.', flags: EPHEMERAL });
  }

  let list;
  let heading;
  if (target) {
    list = Object.values(db.orders).filter(o => o.userId === target.id);
    heading = `Orders for ${target.username}`;
  } else if (staff) {
    list = Object.values(db.orders).filter(isActive);
    heading = 'Active orders';
  } else {
    list = Object.values(db.orders).filter(o => o.userId === interaction.user.id);
    heading = 'Your orders';
  }
  if (!list.length) return interaction.reply({ content: 'No orders found.', flags: EPHEMERAL });

  list.sort((a, b) => b.id - a.id);
  const lines = list.slice(0, 15).map(o =>
    `**#${o.id}** ${trunc(o.title, 40)} - ${STATUSES[o.status].label} - ${o.price ? money(o.price) : 'to be quoted'} - ${o.channelId ? `<#${o.channelId}>` : 'no ticket yet'}`);
  await interaction.reply({
    embeds: [brandEmbed().setTitle(heading).setDescription(lines.join('\n'))],
    flags: EPHEMERAL,
  });
}

// ------------------------------------------------------------ /deliver
async function deliver(interaction) {
  if (!(await requireStaff(interaction))) return;
  const o = interaction.options;
  const user = o.getUser('user');
  const file = o.getAttachment('file');
  const order = o.getInteger('order_id') != null ? db.orders[o.getInteger('order_id')] : null;
  const product = o.getString('product') ? shop.findProduct(o.getString('product')) : null;
  let link = o.getString('link')?.trim() || null;
  if (link && !validUrl(link)) return interaction.reply({ content: 'The link must start with https://', flags: EPHEMERAL });
  if (o.getInteger('order_id') != null && !order) return interaction.reply({ content: 'No order with that number.', flags: EPHEMERAL });
  if (o.getString('product') && !product) return interaction.reply({ content: 'No plugin with that name.', flags: EPHEMERAL });
  if (order && order.userId !== user.id) {
    return interaction.reply({ content: `Order #${order.id} belongs to a different customer.`, flags: EPHEMERAL });
  }
  link ??= product?.deliveryUrl ?? null;
  if (!file && !link) {
    return interaction.reply({ content: 'Attach a file, give a link, or pick a plugin that has a delivery link saved.', flags: EPHEMERAL });
  }

  await interaction.deferReply({ flags: EPHEMERAL });

  const lines = [];
  if (o.getString('message')) lines.push(o.getString('message').replace(/\\n/g, '\n'));
  if (link) lines.push(`[Download](${link})`);
  lines.push('Need help installing it? Open a ticket and we will sort it out.');

  const embed = brandEmbed()
    .setTitle(product ? `Your ${product.name}` : order ? `Order #${order.id} delivered` : 'Your delivery')
    .setDescription(lines.join('\n\n'));
  const reviewKey = order ? `o${order.id}` : product ? `p${product.id}` : null;
  const payload = {
    embeds: [embed],
    files: file ? [new AttachmentBuilder(file.url, { name: file.name })] : [],
    components: reviewKey ? [reviewRow(reviewKey)] : [],
  };

  let delivered = await safeDm(user, payload);
  let where = 'by direct message';
  if (!delivered) {
    const t = parseTicketTopic(interaction.channel?.topic);
    if (t?.ownerId === user.id) {
      try {
        await interaction.channel.send({ ...payload, content: `<@${user.id}>`, allowedMentions: { users: [user.id] } });
        delivered = true;
        where = 'in this ticket (their DMs are closed)';
      } catch (err) {
        console.error('Delivery error:', err);
      }
    }
  }
  if (!delivered) {
    return interaction.editReply('Could not deliver. Their DMs are closed. Run /deliver again inside their ticket, or the file may be too large.');
  }

  if (product) {
    db.sales.push({
      id: Date.now().toString(36), userId: user.id, userTag: user.username, productId: product.id,
      productName: product.name, amount: shop.currentPrice(product) ?? 0, at: Date.now(), by: interaction.user.id,
    });
  }
  if (order) await setOrderStatus(order, 'delivered', { note: 'Delivered.', by: interaction.user.id, quiet: true });
  else await giveCustomerRole(interaction.guild, user.id);
  save();

  await interaction.editReply(`Delivered ${where}.${product ? ' Sale recorded.' : ''}${order ? ` Order #${order.id} marked delivered.` : ''}`);
}

// ------------------------------------------------------------ autocomplete
async function orderAutocomplete(interaction) {
  const focused = interaction.options.getFocused(true);
  if (focused.name === 'product') return interaction.respond(shop.productChoices(focused.value));
  const q = String(focused.value).toLowerCase();
  const choices = Object.values(db.orders)
    .sort((a, b) => b.id - a.id)
    .map(o => ({ name: trunc(`#${o.id} ${o.title} - ${o.userTag} (${STATUSES[o.status].label})`, 100), value: o.id }))
    .filter(c => c.name.toLowerCase().includes(q))
    .slice(0, 25);
  return interaction.respond(choices);
}

module.exports = {
  STATUSES, isActive, setOrderStatus, orderEmbed,
  chat: { quote, 'order-status': orderStatus, orders: ordersList, deliver },
  button: {
    quote_accept: i => quoteAnswer(i, true),
    quote_decline: i => quoteAnswer(i, false),
  },
  autocomplete: { 'order-status': orderAutocomplete, deliver: orderAutocomplete },
};
