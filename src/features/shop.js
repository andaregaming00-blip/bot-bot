const { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require('discord.js');
const ctx = require('../ctx');
const { db, save } = require('../db');
const {
  cfg, EPHEMERAL, asset, brandEmbed, requireAdmin, parsePrice, parseDuration, money, stars, trunc,
  slugify, validUrl, channelLink,
} = require('../util');
const { ratingFor } = require('./reviews');

// ------------------------------------------------------------ pricing helpers
const findProduct = q => {
  const s = String(q ?? '').trim().toLowerCase();
  return db.shop.find(p => p.id === s || p.name.toLowerCase() === s);
};
const basePrice = p => (typeof p.price === 'number' ? p.price : parsePrice(p.price));
const saleActive = p => p.salePercent > 0 && (!p.saleEndsAt || p.saleEndsAt > Date.now());

function currentPrice(p) {
  const base = basePrice(p);
  if (base == null) return null;
  return saleActive(p) ? Math.round(base * (100 - p.salePercent)) / 100 : base;
}

function plainPrice(p) {
  const now = currentPrice(p);
  if (now == null) return String(p.price);
  return saleActive(p) ? `${money(now)} (${p.salePercent}% off)` : money(now);
}

function priceText(p) {
  const base = basePrice(p);
  if (base == null) return String(p.price);
  if (saleActive(p)) {
    const ends = p.saleEndsAt ? ` - ends <t:${Math.floor(p.saleEndsAt / 1000)}:R>` : '';
    return `~~${money(base)}~~ **${money(currentPrice(p))}** (${p.salePercent}% off${ends})`;
  }
  return money(base);
}

function productChoices(typed) {
  const q = String(typed).toLowerCase();
  return db.shop
    .filter(p => p.name.toLowerCase().includes(q))
    .slice(0, 25)
    .map(p => ({ name: trunc(p.name, 100), value: p.id }));
}

// ------------------------------------------------------------ storefront
function storefront(category) {
  let items = db.shop;
  if (category) items = items.filter(p => (p.category || '').toLowerCase() === category.toLowerCase());
  const shown = items.slice(0, 25);

  const lines = shown.map(p => {
    const rating = ratingFor(`p${p.id}`);
    return `**${p.name}**${p.version ? ` v${p.version}` : ''} - ${priceText(p)}` +
      `${p.category ? ` - ${p.category}` : ''}${rating ? ` - ${stars(Math.round(rating.avg))}` : ''}`;
  });

  const embed = brandEmbed()
    .setTitle('Pulse Studio plugin shop')
    .setDescription(
      (lines.length ? lines.join('\n') : 'Nothing here yet. Check back soon.') +
      '\n\nPick a plugin below for details, a Buy link and its changelog.\n' +
      'Need something different? Open a ticket for a custom build.'
    )
    .setImage('attachment://banner_shop.png');

  const components = shown.length ? [new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('shop_select').setPlaceholder('Choose a plugin')
      .addOptions(shown.map(p => ({
        label: trunc(p.name, 100),
        description: trunc(`${plainPrice(p)}${p.category ? ` - ${p.category}` : ''}`, 100),
        value: p.id,
      })))
  )] : [];

  return { embeds: [embed], components };
}

async function refreshPanel() {
  ctx.hooks.shopChanged?.();
  if (!db.shopPanel) return;
  const channel = await ctx.client.channels.fetch(db.shopPanel.channelId).catch(() => null);
  const msg = await channel?.messages.fetch(db.shopPanel.messageId).catch(() => null);
  if (msg) await msg.edit(storefront()).catch(console.error);
}

async function showShop(interaction) {
  if (!db.shop.length) {
    return interaction.reply({ content: 'The shop is empty right now. Check back soon.', flags: EPHEMERAL });
  }
  const category = interaction.options.getString('category');
  await interaction.reply({ ...storefront(category), files: [asset('banner_shop.png')] });
}

async function postPanel(interaction) {
  if (!(await requireAdmin(interaction))) return;
  const msg = await interaction.channel.send({ ...storefront(), files: [asset('banner_shop.png')] });
  db.shopPanel = { channelId: msg.channelId, messageId: msg.id };
  save();
  await interaction.reply({ content: 'Shop panel posted. It updates itself when you add, remove or change plugins.', flags: EPHEMERAL });
}

// ------------------------------------------------------------ product details
function detailPayload(p, guildId) {
  const embed = brandEmbed().setTitle(p.name).setDescription(p.description)
    .addFields({ name: 'Price', value: priceText(p), inline: true });
  if (p.version) embed.addFields({ name: 'Version', value: p.version, inline: true });
  if (p.category) embed.addFields({ name: 'Category', value: p.category, inline: true });
  const rating = ratingFor(`p${p.id}`);
  if (rating) embed.addFields({ name: 'Rating', value: `${stars(Math.round(rating.avg))} ${rating.avg.toFixed(1)} (${rating.count})`, inline: true });
  if (p.imageUrl) embed.setImage(p.imageUrl);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setLabel(trunc(`Buy - ${plainPrice(p)}`, 80)).setStyle(ButtonStyle.Link).setURL(p.buyUrl)
  );
  if (cfg.ticketsChannel && guildId) {
    row.addComponents(new ButtonBuilder().setLabel('Ask a question').setStyle(ButtonStyle.Link)
      .setURL(channelLink(guildId, cfg.ticketsChannel)));
  }
  if (p.changelog?.length) {
    row.addComponents(new ButtonBuilder().setCustomId(`shop_changelog:${p.id}`).setLabel('Changelog').setStyle(ButtonStyle.Secondary));
  }
  return { embeds: [embed], components: [row] };
}

async function shopSelect(interaction) {
  const p = findProduct(interaction.values[0]);
  // Re-send the menu so it resets, then show the details only to this person.
  await interaction.update({ components: interaction.message.components });
  if (!p) return interaction.followUp({ content: 'That plugin is no longer available.', flags: EPHEMERAL });
  await interaction.followUp({ ...detailPayload(p, interaction.guildId), flags: EPHEMERAL });
}

async function shopChangelog(interaction) {
  const p = findProduct(interaction.customId.split(':')[1]);
  if (!p?.changelog?.length) return interaction.reply({ content: 'No changelog yet.', flags: EPHEMERAL });
  const lines = [...p.changelog].reverse().slice(0, 5)
    .map(c => `**v${c.version}** (<t:${Math.floor(c.at / 1000)}:d>)\n${trunc(c.text, 400)}`);
  await interaction.reply({
    embeds: [brandEmbed().setTitle(`${p.name} changelog`).setDescription(lines.join('\n\n'))],
    flags: EPHEMERAL,
  });
}

// ------------------------------------------------------------ management
async function shopAdd(interaction) {
  if (!(await requireAdmin(interaction))) return;
  const o = interaction.options;
  const name = o.getString('name').trim();
  const price = parsePrice(o.getString('price'));
  const buyUrl = o.getString('buy_url').trim();
  const imageUrl = o.getString('image_url')?.trim();
  const deliveryUrl = o.getString('delivery_url')?.trim();

  if (price == null) return interaction.reply({ content: 'Price must be a number like 15 or 15.50.', flags: EPHEMERAL });
  if (!validUrl(buyUrl)) return interaction.reply({ content: 'The buy link must start with https://', flags: EPHEMERAL });
  if (imageUrl && !validUrl(imageUrl)) return interaction.reply({ content: 'The image link must start with https://', flags: EPHEMERAL });
  if (deliveryUrl && !validUrl(deliveryUrl)) return interaction.reply({ content: 'The delivery link must start with https://', flags: EPHEMERAL });

  const existing = findProduct(name);
  const item = {
    ...(existing ?? { changelog: [] }),
    id: existing?.id ?? uniqueId(name),
    name,
    price,
    description: o.getString('description').trim(),
    buyUrl,
    category: o.getString('category')?.trim() || existing?.category || null,
    version: o.getString('version')?.trim() || existing?.version || null,
    imageUrl: imageUrl || existing?.imageUrl || null,
    deliveryUrl: deliveryUrl || existing?.deliveryUrl || null,
    software: o.getString('software')?.trim() || existing?.software || null,
    mcSupport: o.getString('mc_support')?.trim() || existing?.mcSupport || null,
    features: o.getString('features') ? o.getString('features').split(',').map(x => x.trim()).filter(Boolean).slice(0, 8) : (existing?.features ?? []),
  };
  if (existing) db.shop[db.shop.indexOf(existing)] = item; else db.shop.push(item);
  save();
  await refreshPanel();
  await interaction.reply({ content: `${existing ? 'Updated' : 'Added'} **${name}**. Run /shop to see it.`, flags: EPHEMERAL });
}

function uniqueId(name) {
  let id = slugify(name);
  while (db.shop.some(p => p.id === id)) id += '-2';
  return id;
}

async function shopRemove(interaction) {
  if (!(await requireAdmin(interaction))) return;
  const p = findProduct(interaction.options.getString('name'));
  if (!p) return interaction.reply({ content: 'No plugin with that name.', flags: EPHEMERAL });
  db.shop.splice(db.shop.indexOf(p), 1);
  save();
  await refreshPanel();
  await interaction.reply({ content: `Removed **${p.name}**.`, flags: EPHEMERAL });
}

async function shopSale(interaction) {
  if (!(await requireAdmin(interaction))) return;
  const p = findProduct(interaction.options.getString('name'));
  if (!p) return interaction.reply({ content: 'No plugin with that name.', flags: EPHEMERAL });
  const percent = interaction.options.getInteger('percent');
  const durationText = interaction.options.getString('duration');

  if (percent === 0) {
    delete p.salePercent; delete p.saleEndsAt;
  } else {
    p.salePercent = percent;
    if (durationText) {
      const ms = parseDuration(durationText);
      if (!ms) return interaction.reply({ content: 'Duration must look like 12h or 3d.', flags: EPHEMERAL });
      p.saleEndsAt = Date.now() + ms;
    } else {
      delete p.saleEndsAt;
    }
  }
  save();
  await refreshPanel();
  await interaction.reply({
    content: percent === 0 ? `Sale on **${p.name}** removed.` : `**${p.name}** is now ${percent}% off.`,
    flags: EPHEMERAL,
  });
}

async function shopUpdate(interaction) {
  if (!(await requireAdmin(interaction))) return;
  const p = findProduct(interaction.options.getString('name'));
  if (!p) return interaction.reply({ content: 'No plugin with that name.', flags: EPHEMERAL });
  const version = interaction.options.getString('version').trim();
  const text = interaction.options.getString('changelog').replace(/\\n/g, '\n');
  const announce = interaction.options.getBoolean('announce') ?? true;

  p.version = version;
  (p.changelog ??= []).push({ version, text, at: Date.now() });
  save();
  await refreshPanel();

  if (announce) {
    const target = (cfg.updatesChannel && await ctx.client.channels.fetch(cfg.updatesChannel).catch(() => null)) || interaction.channel;
    const embed = brandEmbed().setTitle(`${p.name} updated to v${version}`).setDescription(text);
    if (p.imageUrl) embed.setThumbnail(p.imageUrl);
    await target.send({
      content: cfg.customerRole ? `<@&${cfg.customerRole}>` : undefined,
      embeds: [embed],
      allowedMentions: { roles: cfg.customerRole ? [cfg.customerRole] : [] },
    });
  }
  await interaction.reply({ content: `**${p.name}** is now v${version}.${announce ? ' Update posted.' : ''}`, flags: EPHEMERAL });
}

const nameAutocomplete = interaction => interaction.respond(productChoices(interaction.options.getFocused()));

module.exports = {
  findProduct, currentPrice, plainPrice, productChoices,
  chat: {
    shop: showShop, 'shop-post': postPanel, 'shop-add': shopAdd, 'shop-remove': shopRemove,
    'shop-sale': shopSale, 'shop-update': shopUpdate,
  },
  select: { shop_select: shopSelect },
  button: { shop_changelog: shopChangelog },
  autocomplete: { 'shop-remove': nameAutocomplete, 'shop-sale': nameAutocomplete, 'shop-update': nameAutocomplete },
};
