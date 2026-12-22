const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const admin = PermissionFlagsBits.ManageGuild;
const commands = [
  new SlashCommandBuilder().setName('setup').setDescription('Configure Crystal Hub')
    .addChannelOption(o => o.setName('store_channel').setDescription('Storefront channel').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
    .addRoleOption(o => o.setName('verified_role').setDescription('Role assigned by Dock after Roblox verification').setRequired(true))
    .addChannelOption(o => o.setName('log_channel').setDescription('Transaction log channel').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder().setName('product-create').setDescription('Create a Roblox Gamepass product')
    .addStringOption(o => o.setName('name').setDescription('Product name').setMaxLength(100).setRequired(true))
    .addStringOption(o => o.setName('type').setDescription('Delivery type').setRequired(true).addChoices({name:'ZIP file',value:'zip'},{name:'Picture',value:'image'},{name:'Text',value:'text'}))
    .addStringOption(o => o.setName('description').setDescription('Product description').setMaxLength(1000).setRequired(true))
    .addStringOption(o => o.setName('gamepass_id').setDescription('Roblox Gamepass ID').setRequired(true))
    .addIntegerOption(o => o.setName('price').setDescription('Exact Gamepass price in Robux').setMinValue(1).setRequired(true))
    .addAttachmentOption(o => o.setName('file').setDescription('ZIP or image file').setRequired(false))
    .addStringOption(o => o.setName('text').setDescription('Text delivery content').setMaxLength(4000).setRequired(false))
    .addStringOption(o => o.setName('category').setDescription('Product category').setMaxLength(60).setRequired(false))
    .addIntegerOption(o => o.setName('stock').setDescription('Stock quantity; omit for unlimited').setMinValue(0).setRequired(false))
    .addStringOption(o => o.setName('link_url').setDescription('Optional HTTPS information link').setRequired(false))
    .addStringOption(o => o.setName('link_label').setDescription('Extra link button label').setMaxLength(80).setRequired(false))
    .addChannelOption(o => o.setName('forum_channel').setDescription('Optional forum to publish to').addChannelTypes(ChannelType.GuildForum).setRequired(false))
    .setDefaultMemberPermissions(admin),
  new SlashCommandBuilder().setName('product-toggle').setDescription('Enable or disable a product')
    .addStringOption(o => o.setName('product_id').setDescription('Product ID').setRequired(true))
    .addBooleanOption(o => o.setName('active').setDescription('Whether the product is available').setRequired(true))
    .setDefaultMemberPermissions(admin),
  new SlashCommandBuilder().setName('product-delete').setDescription('Delete a product listing')
    .addStringOption(o => o.setName('product_id').setDescription('Product ID').setRequired(true))
    .setDefaultMemberPermissions(admin),
  new SlashCommandBuilder().setName('products').setDescription('Browse available products')
    .addStringOption(o => o.setName('category').setDescription('Filter by category').setRequired(false)),
  new SlashCommandBuilder().setName('storefront-publish').setDescription('Publish the product catalogue to the configured store channel')
    .setDefaultMemberPermissions(admin),
  new SlashCommandBuilder().setName('purchase').setDescription('Start a product purchase')
    .addStringOption(o => o.setName('product_id').setDescription('Product ID').setRequired(true))
    .addStringOption(o => o.setName('discount').setDescription('Optional discount code').setRequired(false)),
  new SlashCommandBuilder().setName('claim').setDescription('Verify Gamepass ownership and receive your order')
    .addStringOption(o => o.setName('product_id').setDescription('Product ID from /purchase').setRequired(true))
    .addStringOption(o => o.setName('roblox_username').setDescription('Roblox username that owns the Gamepass').setRequired(true)),
  new SlashCommandBuilder().setName('my-purchases').setDescription('View your completed purchases'),
  new SlashCommandBuilder().setName('stats').setDescription('View marketplace sales analytics')
    .setDefaultMemberPermissions(admin),
  new SlashCommandBuilder().setName('order-search').setDescription('Find a customer's orders')
    .addUserOption(o => o.setName('customer').setDescription('Customer to look up').setRequired(true))
    .setDefaultMemberPermissions(admin),
  new SlashCommandBuilder().setName('redeliver').setDescription('Re-send a completed order to its customer')
    .addStringOption(o => o.setName('order_id').setDescription('Purchase/order ID').setRequired(true))
    .setDefaultMemberPermissions(admin),
  new SlashCommandBuilder().setName('discount-create').setDescription('Create a percentage discount code')
    .addStringOption(o => o.setName('code').setDescription('Discount code').setMaxLength(24).setRequired(true))
    .addIntegerOption(o => o.setName('percent').setDescription('Discount percentage (1–90)').setMinValue(1).setMaxValue(90).setRequired(true))
    .addIntegerOption(o => o.setName('max_uses').setDescription('Maximum uses; 0 means unlimited').setMinValue(0).setRequired(false))
    .setDefaultMemberPermissions(admin)
];
module.exports = commands.map(c => c.toJSON());
