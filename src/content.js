// EDIT THIS FILE to match your business. Nothing here is a promise until you change it.

module.exports = {
  // Shown to a customer right after they accept a quote.
  paymentInstructions:
    'Thanks for accepting the quote.\n\n' +
    'Our team will send payment details here shortly. ' +
    'Work starts once payment is confirmed.',

  // Shown by /pricing. Set "from" to a number to show a starting price, or leave it null for "custom quote".
  pricingIntro: 'Every project is quoted by scope. Open a ticket and describe what you need for a quote.',
  pricing: [
    { name: 'Custom plugin',         from: null, note: 'Commands, GUIs, economy, minigames, anything you can describe' },
    { name: 'Boss arena or dungeon', from: null, note: 'Custom bosses, mechanics, loot and arenas' },
    { name: 'Lobby setup',           from: null, note: 'Hub with navigation, cosmetics and extras' },
    { name: 'Full server setup',     from: null, note: 'Complete configured server, ready to launch' },
    { name: 'Resource pack',         from: null, note: 'Custom textures, models and sounds' },
  ],

  // Shown by /faq (max 25 entries). Rewrite the answers to match your real policies.
  faq: [
    { q: 'How do I order?',
      a: 'Open a ticket in the tickets channel and pick what you need. Describe it as clearly as you can. We reply with a quote you can accept or decline.' },
    { q: 'What do you need to give me a quote?',
      a: 'What you want built, your Minecraft version, your server software (Paper, Spigot, Purpur, Fabric), your deadline and your budget.' },
    { q: 'How do I pay?',
      a: 'After you accept a quote, we post payment details in your ticket. Work starts once payment is confirmed.' },
    { q: 'How will I get my order?',
      a: 'We deliver by direct message or inside your ticket, and your order status updates as we go. Use /orders to check it any time.' },
    { q: 'Can I ask for changes?',
      a: 'Talk to us in your ticket. Changes are agreed on there so everyone knows the scope.' },
    { q: 'Do you sell ready-made plugins?',
      a: 'Yes. Run /shop to browse. Each plugin has a Buy button and a changelog.' },
  ],
};
