const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');

const commands = [
  new SlashCommandBuilder().setName('setup').setDescription('Configure Crystal Hub')
    .addChannelOption(o => o.setName('store_channel').setDescription('Channel for the storefront').setRequired(true))
    .addRoleOption(o => o.setName('verified_role').setDescription('Role assigned by Dock after Roblox verification').setRequired(true))
    .addChannelOption(o => o.setName('log_channel').setDescription('Optional transaction log channel').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder().setName('product-create').setDescription('Create a digital product')
    .addStringOption(o => o.setName('name').setDescription('Product name').setRequired(true))
    .addStringOption(o => o.setName('type').setDescription('Delivery type').setRequired(true).addChoices(
      { name: 'ZIP file', value: 'zip' }, { name: 'Picture', value: 'image' }, { name: 'Text', value: 'text' }))
    .addStringOption(o => o.setName('description').setDescription('Product description').setRequired(true))
    .addStringOption(o => o.setName('gamepass_id').setDescription('Roblox Gamepass ID').setRequired(true))
    .addIntegerOption(o => o.setName('price').setDescription('Price in Robux; must match the Gamepass').setRequired(true).setMinValue(1))
    .addAttachmentOption(o => o.setName('file').setDescription('ZIP or image file for delivery').setRequired(false))
    .addStringOption(o => o.setName('text').setDescription('Text to deliver (for text products)').setRequired(false))
    .addStringOption(o => o.setName('link_url').setDescription('Optional HTTPS link for an extra button').setRequired(false))
    .addStringOption(o => o.setName('link_label').setDescription('Text on the extra link button').setRequired(false))
    .addChannelOption(o => o.setName('forum_channel').setDescription('Optional forum to publish this product in').addChannelTypes(ChannelType.GuildForum).setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName('products').setDescription('Browse available products'),
  new SlashCommandBuilder().setName('purchase').setDescription('Start a product purchase')
    .addStringOption(o => o.setName('product_id').setDescription('Product ID').setRequired(true)),
  new SlashCommandBuilder().setName('claim').setDescription('Verify Gamepass ownership and receive your product')
    .addStringOption(o => o.setName('product_id').setDescription('Product ID').setRequired(true))
    .addStringOption(o => o.setName('roblox_username').setDescription('Your Roblox username').setRequired(true)),
  new SlashCommandBuilder().setName('my-purchases').setDescription('View your completed purchases')
];

module.exports = commands.map(c => c.toJSON());