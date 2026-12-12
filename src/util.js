const path = require('path');
const { AttachmentBuilder, EmbedBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const ctx = require('./ctx');

const env = process.env;
const COLOR = 0x00d4ff;
const BRAND = 'Pulse Studio';
const CURRENCY = env.CURRENCY || '$';
const EPHEMERAL = MessageFlags.Ephemeral;

const cfg = {
  guildId: env.GUILD_ID,
  staffRole: env.STAFF_ROLE_ID,
  customerRole: env.CUSTOMER_ROLE_ID,
  autoRole: env.AUTO_ROLE_ID,
  ticketCategory: env.TICKET_CATEGORY_ID,
  transcriptChannel: env.TRANSCRIPT_CHANNEL_ID,
  welcomeChannel: env.WELCOME_CHANNEL_ID,
  ticketsChannel: env.TICKETS_CHANNEL_ID,
  shopChannel: env.SHOP_CHANNEL_ID,
  reviewsChannel: env.REVIEWS_CHANNEL_ID,
  updatesChannel: env.UPDATES_CHANNEL_ID,
  backupChannel: env.BACKUP_CHANNEL_ID,
  // website sync
  websiteUrl: env.WEBSITE_URL,
  botSecret: env.DISCORD_BOT_SECRET,
  webOrdersChannel: env.WEB_ORDERS_CHANNEL_ID,
  discordInvite: env.DISCORD_INVITE_URL,
};

const asset = name => new AttachmentBuilder(path.join(__dirname, '..', 'assets', name), { name });
const brandEmbed = () => new EmbedBuilder().setColor(COLOR).setFooter({ text: BRAND });

function isStaff(member) {
  if (!member?.permissions) return false;
  if (member.permissions.has(PermissionFlagsBits.ManageGuild)) return true;
  return Boolean(cfg.staffRole && member.roles?.cache?.has(cfg.staffRole));
}

async function requireStaff(interaction) {
  if (isStaff(interaction.member)) return true;
  await interaction.reply({ content: 'This is for staff only.', flags: EPHEMERAL });
  return false;
}

async function requireAdmin(interaction) {
  if (interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return true;
  await interaction.reply({ content: 'You need the Manage Server permission for this.', flags: EPHEMERAL });
  return false;
}

function parseDuration(text) {
  const m = /^(\d+)\s*([mhd])$/i.exec(String(text).trim());
  if (!m) return null;
  return Number(m[1]) * { m: 60e3, h: 3600e3, d: 86400e3 }[m[2].toLowerCase()];
}

function parsePrice(text) {
  const n = Number(String(text).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

const money = n => `${CURRENCY}${Number(n).toFixed(2)}`;
const stars = n => '★'.repeat(n) + '☆'.repeat(5 - n);
const trunc = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item';

function validUrl(text) {
  try { const u = new URL(text); return u.protocol === 'https:' || u.protocol === 'http:'; }
  catch { return false; }
}

const chunk = (list, size) => {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
};

const channelLink = (guildId, channelId) => `https://discord.com/channels/${guildId}/${channelId}`;

// Ticket channels store "ticket:<ownerId>:<type>" in their topic.
function parseTicketTopic(topic) {
  const m = /^ticket:(\d+):?(\w*)$/.exec(topic || '');
  return m ? { ownerId: m[1], type: m[2] || 'support' } : null;
}

async function safeDm(user, payload) {
  try { await user.send(payload); return true; } catch { return false; }
}

async function giveCustomerRole(guild, userId) {
  if (!cfg.customerRole) return;
  const g = guild ?? ctx.client?.guilds.cache.get(cfg.guildId);
  const member = await g?.members.fetch(userId).catch(() => null);
  if (member) await member.roles.add(cfg.customerRole).catch(console.error);
}

module.exports = {
  COLOR, BRAND, CURRENCY, EPHEMERAL, cfg, asset, brandEmbed,
  isStaff, requireStaff, requireAdmin,
  parseDuration, parsePrice, money, stars, trunc, slugify, validUrl, chunk,
  channelLink, parseTicketTopic, safeDm, giveCustomerRole,
};
