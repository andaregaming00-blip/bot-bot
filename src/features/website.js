const { Events } = require('discord.js');
const ctx = require('../ctx');
const { db, save } = require('../db');
const { cfg, EPHEMERAL, brandEmbed, requireAdmin, requireStaff, trunc, validUrl } = require('../util');
const tickets = require('./tickets');
const orders = require('./orders');
const shop = require('./shop');

// Bot order status <-> website order status
const TO_WEB = {
  pending: 'pending', quoted: 'quote_sent', awaiting_payment: 'quote_sent',
  in_progress: 'in_progress', in_review: 'testing', delivered: 'completed', cancelled: 'cancelled',
};
const FROM_WEB = {
  pending: 'pending', quote_sent: 'quoted', in_progress: 'in_progress', sneak_peeks: 'in_progress',
  testing: 'in_review', ready_for_delivery: 'in_review', completed: 'delivered', cancelled: 'cancelled',
};
const PROGRESS = { pending: 10, quoted: 25, awaiting_payment: 35, in_progress: 50, in_review: 85, delivered: 100, cancelled: 0 };

const enabled = () => Boolean(cfg.websiteUrl && cfg.botSecret);
const byRef = ref => Object.values(db.orders).find(o => o.ref === ref);

// ------------------------------------------------------------ talking to the website
async function api(path, body) {
  if (!enabled()) return { ok: false, skipped: true };
  try {
    const res = await fetch(cfg.websiteUrl.replace(/\/$/, '') + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.botSecret}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) console.error(`Website ${path} answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return { ok: res.ok, status: res.status };
  } catch (err) {
    console.error(`Website unreachable (${path}): ${err.message}`);
    return { ok: false };
  }
}

function mediaTypeOf(url) {
  if (!url) return 'none';
  if (/\.(png|jpe?g|gif|webp)(\?|$)/i.test(url)) return 'image';
  if (/\.(mp4|webm|mov)(\?|$)/i.test(url)) return 'video';
  return 'link';
}

function pushOrderUpdate(o, { kind = 'status', title, message, mediaUrl = '', status, progress } = {}) {
  if (!o.ref) return Promise.resolve({ ok: false, skipped: true });
  const label = orders.STATUSES[o.status]?.label ?? o.status;
  return api('/api/discord/update', {
    orderRef: o.ref,
    status: status ?? TO_WEB[o.status] ?? 'in_progress',
    progressPercent: progress ?? PROGRESS[o.status] ?? 50,
    kind,
    title: title ?? `Status: ${label}`,
    message: message || `Your order is now: ${label}.`,
    mediaUrl,
    mediaType: mediaTypeOf(mediaUrl),
    authorName: 'Pulse Studio (Discord)',
  });
}

// ------------------------------------------------------------ shop and reviews -> website
const mask = name => `${String(name || 'C').slice(0, 1).toUpperCase()}***`;

function toCatalog(p) {
  return {
    id: p.id,
    name: p.name,
    category: p.category || 'General',
    version: p.version || '1.0.0',
    summary: trunc(p.description, 400),
    mcSupport: p.mcSupport || '',
    tickImpact: '',
    software: p.software || 'Paper',
    features: p.features ?? [],
    changelog: [...(p.changelog ?? [])].reverse().slice(0, 5).map(c => ({
      version: c.version, date: new Date(c.at).toISOString().slice(0, 10), notes: trunc(c.text, 300),
    })),
    price: shop.plainPrice(p),
    buyUrl: p.buyUrl,
  };
}

const pushCatalog = () => api('/api/discord/catalog', { plugins: db.shop.slice(0, 25).map(toCatalog) });

function pushReviews() {
  const list = db.reviews;
  const average = list.length ? list.reduce((s, r) => s + r.rating, 0) / list.length : 0;
  return api('/api/discord/reviews', {
    count: list.length,
    average: Math.round(average * 10) / 10,
    reviews: [...list].sort((a, b) => b.at - a.at).slice(0, 12).map(r => ({
      rating: r.rating, subject: r.subject, comment: trunc(r.comment, 400), author: mask(r.userTag), at: r.at,
    })),
  });
}

function pushSite() {
  const gid = cfg.guildId;
  const reviews = db.reviews;
  const average = reviews.length ? reviews.reduce((t, r) => t + r.rating, 0) / reviews.length : 0;
  return api('/api/discord/site', {
    portfolio: [...db.portfolio].reverse().slice(0, 12).map(e => ({
      title: e.title, description: trunc(e.description, 300), imageUrl: e.imageUrl || '', link: e.link || '',
    })),
    news: (db.announcements ?? []).slice(0, 5).map(a => ({ title: a.title, message: trunc(a.message, 500), at: a.at })),
    giveaways: Object.entries(db.giveaways).filter(([, g]) => !g.ended && g.endsAt > Date.now()).slice(0, 6).map(([id, g]) => ({
      prize: g.prize, endsAt: g.endsAt, winners: g.winners, entries: g.entries.length,
      link: gid ? `https://discord.com/channels/${gid}/${g.channelId}/${id}` : '',
    })),
    stats: {
      delivered: Object.values(db.orders).filter(o => o.status === 'delivered').length,
      plugins: db.shop.length, sales: db.sales.length,
      reviews: reviews.length, average: Math.round(average * 10) / 10,
    },
  });
}

// ------------------------------------------------------------ website -> bot: new orders
function ticketTypeFor(service) {
  const s = String(service).toLowerCase();
  if (/boss|dungeon|arena/.test(s)) return 'boss';
  if (/lobby|hub/.test(s)) return 'lobby';
  if (/pack|texture/.test(s)) return 'pack';
  if (/server|setup/.test(s)) return 'server';
  if (/plugin/.test(s)) return 'plugin';
  return 'support';
}

async function linkCustomer(guild, o, notify) {
  const found = await guild.members.search({ query: o.userTag, limit: 5 }).catch(() => null);
  const member = found?.find(m => m.user.username.toLowerCase() === o.userTag || m.displayName.toLowerCase() === o.userTag);
  if (!member) {
    await notify?.send(`Order **${o.ref}** from ${o.clientName} (${o.userTag}): that Discord user is not in the server yet. A ticket opens automatically when they join.`);
    await pushOrderUpdate(o, {
      title: 'Brief received',
      message: `We received your brief. Join our Discord server${cfg.discordInvite ? ` (${cfg.discordInvite})` : ''} with the username "${o.userTag}" so we can send your quote.`,
    });
    return false;
  }

  const channel = await tickets.createTicket(guild, member.user, ticketTypeFor(o.title), {
    details: o.description, platform: o.platform || '', budget: o.deadline ? `Deadline: ${o.deadline}` : '', ref: o.ref,
  });
  o.userId = member.id;
  o.channelId = channel.id;
  const tracker = await channel.send({ embeds: [orders.orderEmbed(o)] });
  o.trackerMessageId = tracker.id;
  save();

  await notify?.send(`Opened ${channel} for **${o.clientName}** (order ${o.ref}). Send the price with /quote.`);
  await pushOrderUpdate(o, {
    title: 'Brief received',
    message: 'We received your brief and opened your private ticket in Discord. Your quote is coming soon.',
  });
  return true;
}

async function importOrder(message, embed, ref) {
  if (byRef(ref)) return;
  const field = name => embed.fields.find(f => f.name === name)?.value ?? '';
  const o = {
    id: db.nextOrderId++, ref, source: 'website',
    userId: null, channelId: null, trackerMessageId: null,
    userTag: field('Discord').replace(/^@/, '').split('#')[0].trim().toLowerCase(),
    clientName: field('Client') || 'Website customer',
    title: field('Service') || 'Website order',
    platform: field('Platform & Version'),
    description: field('Specification') || '(no description)',
    deadline: field('Deadline') || null,
    price: 0, status: 'pending', createdAt: Date.now(), updatedAt: Date.now(), notes: [], reviewed: false,
  };
  db.orders[o.id] = o;
  save();
  await linkCustomer(message.guild, o, message.channel);
}

// ------------------------------------------------------------ website -> bot: status changes made in the studio panel
async function importStatus(embed, ref) {
  const o = byRef(ref);
  if (!o) return;
  const raw = (embed.fields.find(f => f.name === 'Status')?.value ?? '').trim().replace(/\s+/g, '_').toLowerCase();
  const status = FROM_WEB[raw];
  if (!status) return;
  await orders.setOrderStatus(o, status, { note: embed.description || undefined, by: 'website', skipSync: true });
}

// ------------------------------------------------------------ /sneakpeek and /website-sync
async function sneakpeek(interaction) {
  if (!(await requireStaff(interaction))) return;
  const id = interaction.options.getInteger('order_id');
  const o = id != null
    ? db.orders[id]
    : Object.values(db.orders).find(x => x.channelId === interaction.channelId && orders.isActive(x));
  if (!o) return interaction.reply({ content: 'Use this inside the customer ticket, or pick an order_id.', flags: EPHEMERAL });

  const title = interaction.options.getString('title');
  const text = interaction.options.getString('message');
  const image = interaction.options.getAttachment('image');
  let mediaUrl = interaction.options.getString('media_url')?.trim() || '';
  if (mediaUrl && !validUrl(mediaUrl)) return interaction.reply({ content: 'The media link must start with https://', flags: EPHEMERAL });

  await interaction.deferReply({ flags: EPHEMERAL });
  const embed = brandEmbed().setTitle(`Sneak peek: ${title}`).setDescription(text);
  const shown = mediaUrl || image?.url;
  if (shown && mediaTypeOf(shown) === 'image') embed.setImage(shown);
  else if (shown) embed.addFields({ name: 'Preview', value: shown });

  const channel = o.channelId && await ctx.client.channels.fetch(o.channelId).catch(() => null);
  if (channel) {
    await channel.send({ content: o.userId ? `<@${o.userId}>` : undefined, embeds: [embed], allowedMentions: { users: o.userId ? [o.userId] : [] } });
  }
  if (o.userId && !channel) { /* ticket was closed; the website still gets the update */ }

  let note = '';
  if (o.ref) {
    const sendUrl = mediaUrl || image?.url || '';
    const res = await pushOrderUpdate(o, { kind: 'sneak_peek', title, message: text, mediaUrl: sendUrl, status: 'sneak_peeks', progress: 70 });
    note = res.ok ? ' Also shown on the website.' : res.skipped ? '' : ' The website could not be reached, see the console.';
    if (!mediaUrl && image && res.ok) note += ' Uploaded images can stop loading on the website after about a day. Use media_url with a permanent link for lasting previews.';
  }
  await interaction.editReply(`Sneak peek sent.${note}`);
}

async function websiteSync(interaction) {
  if (!(await requireAdmin(interaction))) return;
  if (!enabled()) {
    return interaction.reply({ content: 'Set WEBSITE_URL and DISCORD_BOT_SECRET in the bot settings first.', flags: EPHEMERAL });
  }
  await interaction.deferReply({ flags: EPHEMERAL });
  const [c, r, w] = await Promise.all([pushCatalog(), pushReviews(), pushSite()]);
  const line = (name, x) => `${name}: ${x.ok ? 'ok' : `failed${x.status ? ` (HTTP ${x.status})` : ''}`}`;
  await interaction.editReply(
    `${line('Shop catalog', c)}\n${line('Reviews', r)}\n${line('Portfolio, news, giveaways, stats', w)}\n` +
    (c.ok ? '' : 'If these fail, check WEBSITE_URL and that DISCORD_BOT_SECRET matches the website secret.') +
    (cfg.webOrdersChannel ? '' : '\nWEB_ORDERS_CHANNEL_ID is not set, so website orders will not be imported.')
  );
}

// ------------------------------------------------------------ wiring
function init(client) {
  ctx.hooks.orderChanged = (o, { note } = {}) => {
    if (o.ref) pushOrderUpdate(o, { message: note }).catch(console.error);
  };
  let catalogTimer; let reviewTimer; let siteTimer;
  ctx.hooks.shopChanged = () => { clearTimeout(catalogTimer); catalogTimer = setTimeout(() => pushCatalog().catch(console.error), 3000); };
  ctx.hooks.siteChanged = () => { clearTimeout(siteTimer); siteTimer = setTimeout(() => pushSite().catch(console.error), 3000); };
  ctx.hooks.reviewsChanged = () => { clearTimeout(reviewTimer); reviewTimer = setTimeout(() => pushReviews().catch(console.error), 3000); };

  client.on(Events.MessageCreate, async message => {
    try {
      // Only trust webhook posts in the private channel you chose.
      if (!message.webhookId || !message.embeds.length) return;
      if (!cfg.webOrdersChannel || message.channelId !== cfg.webOrdersChannel) return;
      const embed = message.embeds[0];
      const title = embed.title || '';
      let m = /^New Commission Brief (PS-[A-Z0-9]{4,8})$/.exec(title);
      if (m) return await importOrder(message, embed, m[1]);
      m = /^(PS-[A-Z0-9]{4,8}) — /.exec(title);
      if (m) await importStatus(embed, m[1]);
    } catch (err) {
      console.error('Website message error:', err);
    }
  });

  // A customer who ordered on the website before joining the server gets their ticket on arrival.
  client.on(Events.GuildMemberAdd, async member => {
    const name = member.user.username.toLowerCase();
    const waiting = Object.values(db.orders).filter(o => o.source === 'website' && !o.channelId && o.userTag === name);
    for (const o of waiting) {
      const log = cfg.webOrdersChannel && member.guild.channels.cache.get(cfg.webOrdersChannel);
      await linkCustomer(member.guild, o, log).catch(console.error);
    }
  });

  client.once(Events.ClientReady, () => {
    if (!enabled()) return console.log('Website sync is off (set WEBSITE_URL and DISCORD_BOT_SECRET to turn it on).');
    if (!cfg.webOrdersChannel) console.warn('WEB_ORDERS_CHANNEL_ID is not set: orders placed on the website will not be imported.');
    const all = () => Promise.all([pushCatalog(), pushReviews(), pushSite()]).catch(console.error);
    setTimeout(all, 20_000);
    setInterval(all, 6 * 3600_000);
  });
}

module.exports = {
  init,
  chat: { sneakpeek, 'website-sync': websiteSync },
  autocomplete: { sneakpeek: i => orders.autocomplete['order-status'](i) },
};
