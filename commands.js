const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');

const ADMIN = PermissionFlagsBits.ManageGuild;
const cmd = (name, desc) => new SlashCommandBuilder().setName(name).setDescription(desc);
// Admin commands are hidden from regular members. Staff commands are checked in code
// (staff role OR Manage Server), so you can limit them in Server Settings > Integrations.
const admin = (name, desc) => cmd(name, desc).setDefaultMemberPermissions(ADMIN);

const STATUS_CHOICES = [
  { name: 'Awaiting payment', value: 'awaiting_payment' },
  { name: 'In progress', value: 'in_progress' },
  { name: 'In review (testing)', value: 'in_review' },
  { name: 'Delivered', value: 'delivered' },
  { name: 'Cancelled', value: 'cancelled' },
];

module.exports = [
  // ---------------------------------------------------------------- everyone
  cmd('shop', 'Browse ready-made Pulse Studio plugins')
    .addStringOption(o => o.setName('category').setDescription('Only show one category')),
  cmd('orders', 'See your orders and their status')
    .addUserOption(o => o.setName('user').setDescription('Staff only: view another customer')),
  cmd('portfolio', 'See our past work'),
  cmd('reviews', 'See what customers say about us'),
  cmd('pricing', 'See what our services cost'),
  cmd('faq', 'Answers to common questions'),
  cmd('help', 'List the bot commands'),

  // ---------------------------------------------------------------- staff
  cmd('quote', 'Send a price quote in this ticket')
    .addNumberOption(o => o.setName('price').setDescription('Price for the customer').setRequired(true).setMinValue(1))
    .addStringOption(o => o.setName('description').setDescription('What is included').setRequired(true).setMaxLength(1000))
    .addStringOption(o => o.setName('title').setDescription('Order title (default: the ticket type)').setMaxLength(80))
    .addStringOption(o => o.setName('deadline').setDescription('Example: 7 days').setMaxLength(60)),

  cmd('order-status', 'Update an order and notify the customer')
    .addIntegerOption(o => o.setName('order_id').setDescription('Which order').setRequired(true).setAutocomplete(true))
    .addStringOption(o => o.setName('status').setDescription('New status').setRequired(true).addChoices(...STATUS_CHOICES))
    .addStringOption(o => o.setName('note').setDescription('Message for the customer').setMaxLength(500)),

  cmd('deliver', 'Send a plugin or order to a customer')
    .addUserOption(o => o.setName('user').setDescription('Customer').setRequired(true))
    .addAttachmentOption(o => o.setName('file').setDescription('The plugin or file to send'))
    .addStringOption(o => o.setName('link').setDescription('Download link instead of a file'))
    .addIntegerOption(o => o.setName('order_id').setDescription('Mark this order delivered').setAutocomplete(true))
    .addStringOption(o => o.setName('product').setDescription('Shop plugin sold (records the sale)').setAutocomplete(true))
    .addStringOption(o => o.setName('message').setDescription('Note for the customer (type \\n for a new line)').setMaxLength(1000)),

  cmd('ticket-add', 'Add someone to this ticket')
    .addUserOption(o => o.setName('user').setDescription('Who to add').setRequired(true)),
  cmd('ticket-remove', 'Remove someone from this ticket')
    .addUserOption(o => o.setName('user').setDescription('Who to remove').setRequired(true)),
  cmd('stats', 'Business overview: revenue, orders, ratings'),

  // ---------------------------------------------------------------- admin
  admin('ticket-panel', 'Post the order and support ticket panel here'),
  admin('shop-post', 'Post a shop panel here that keeps itself up to date'),

  admin('shop-add', 'Add or update a ready-made plugin in the shop')
    .addStringOption(o => o.setName('name').setDescription('Plugin name').setRequired(true).setMaxLength(80))
    .addStringOption(o => o.setName('price').setDescription('Example: 15 or 15.50').setRequired(true))
    .addStringOption(o => o.setName('description').setDescription('What it does').setRequired(true).setMaxLength(1500))
    .addStringOption(o => o.setName('buy_url').setDescription('Checkout / payment link').setRequired(true))
    .addStringOption(o => o.setName('category').setDescription('Example: Economy, Bosses, Utility').setMaxLength(40))
    .addStringOption(o => o.setName('version').setDescription('Example: 1.0.0').setMaxLength(20))
    .addStringOption(o => o.setName('image_url').setDescription('Permanent https image link (for example Imgur)'))
    .addStringOption(o => o.setName('delivery_url').setDescription('Private download link used by /deliver'))
    .addStringOption(o => o.setName('software').setDescription('Example: Paper, Spigot'))
    .addStringOption(o => o.setName('mc_support').setDescription('Example: 1.20 - 1.21'))
    .addStringOption(o => o.setName('features').setDescription('Comma-separated feature list for the website')),

  admin('shop-remove', 'Remove a plugin from the shop')
    .addStringOption(o => o.setName('name').setDescription('Plugin name').setRequired(true).setAutocomplete(true)),

  admin('shop-sale', 'Put a plugin on sale (0 percent ends the sale)')
    .addStringOption(o => o.setName('name').setDescription('Plugin name').setRequired(true).setAutocomplete(true))
    .addIntegerOption(o => o.setName('percent').setDescription('Discount percent, 0 to end').setRequired(true).setMinValue(0).setMaxValue(90))
    .addStringOption(o => o.setName('duration').setDescription('Example: 12h or 3d (leave empty for no end)')),

  admin('shop-update', 'Release a new plugin version and announce it')
    .addStringOption(o => o.setName('name').setDescription('Plugin name').setRequired(true).setAutocomplete(true))
    .addStringOption(o => o.setName('version').setDescription('New version, example 1.1.0').setRequired(true).setMaxLength(20))
    .addStringOption(o => o.setName('changelog').setDescription("What's new (type \\n for a new line)").setRequired(true).setMaxLength(1500))
    .addBooleanOption(o => o.setName('announce').setDescription('Post the update announcement (default yes)')),

  admin('portfolio-add', 'Add a project to the portfolio')
    .addStringOption(o => o.setName('title').setDescription('Project name').setRequired(true).setMaxLength(100))
    .addStringOption(o => o.setName('description').setDescription('What you built (type \\n for a new line)').setRequired(true).setMaxLength(1500))
    .addStringOption(o => o.setName('image_url').setDescription('Permanent https image link (for example Imgur)'))
    .addStringOption(o => o.setName('link').setDescription('Video or page link')),
  admin('portfolio-remove', 'Remove a project from the portfolio')
    .addStringOption(o => o.setName('title').setDescription('Project').setRequired(true).setAutocomplete(true)),

  admin('announce', 'Post an announcement')
    .addStringOption(o => o.setName('title').setDescription('Announcement title').setRequired(true).setMaxLength(200))
    .addStringOption(o => o.setName('message').setDescription('Text (type \\n for a new line)').setRequired(true).setMaxLength(3000))
    .addChannelOption(o => o.setName('channel').setDescription('Where to post (default: this channel)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addRoleOption(o => o.setName('ping').setDescription('Role to ping'))
    .addAttachmentOption(o => o.setName('image').setDescription('Custom image (replaces the default banner)')),

  admin('giveaway-start', 'Start a giveaway in this channel')
    .addStringOption(o => o.setName('prize').setDescription('What is being given away').setRequired(true).setMaxLength(200))
    .addStringOption(o => o.setName('duration').setDescription('Example: 30m, 12h, 3d').setRequired(true))
    .addIntegerOption(o => o.setName('winners').setDescription('Number of winners (default 1)').setMinValue(1).setMaxValue(10))
    .addRoleOption(o => o.setName('required_role').setDescription('Only members with this role can enter')),
  admin('giveaway-end', 'End a giveaway now')
    .addStringOption(o => o.setName('message_id').setDescription('ID of the giveaway message').setRequired(true)),
  admin('giveaway-reroll', 'Pick a new winner for an ended giveaway')
    .addStringOption(o => o.setName('message_id').setDescription('ID of the giveaway message').setRequired(true)),

  admin('autorole', 'Give new members a role automatically')
    .addSubcommand(c => c.setName('set').setDescription('Choose the role every new member gets')
      .addRoleOption(o => o.setName('role').setDescription('The role to give').setRequired(true)))
    .addSubcommand(c => c.setName('off').setDescription('Turn the auto role off'))
    .addSubcommand(c => c.setName('status').setDescription('Show the current auto role and check it works'))
    .addSubcommand(c => c.setName('apply').setDescription('Give the auto role to everyone who is missing it')),

  cmd('sneakpeek', 'Share a progress preview with the customer (also shown on the website)')
    .addStringOption(o => o.setName('title').setDescription('Short headline').setRequired(true).setMaxLength(100))
    .addStringOption(o => o.setName('message').setDescription('What the customer is looking at').setRequired(true).setMaxLength(900))
    .addStringOption(o => o.setName('media_url').setDescription('Permanent https link to an image or video (best for the website)'))
    .addAttachmentOption(o => o.setName('image').setDescription('Upload an image instead (its link can expire on the website)'))
    .addIntegerOption(o => o.setName('order_id').setDescription('Order (default: the order in this ticket)').setAutocomplete(true)),

  admin('website-sync', 'Check the website connection and resend the shop and reviews'),

  admin('backup', 'Download a full backup of the bot data'),
  admin('restore', 'Restore bot data from a backup file')
    .addAttachmentOption(o => o.setName('file').setDescription('A backup .json file from /backup').setRequired(true)),
].map(c => c.toJSON());
