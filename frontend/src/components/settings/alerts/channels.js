export const CHANNELS = [
  {
    key: 'telegram',
    name: 'Telegram',
    fields: [
      {
        field: 'telegram_bot_token',
        label: 'Bot token',
        secret: 'Telegram bot token',
        placeholder: '123456:ABC-DEF...',
        help: 'Create a bot with @BotFather, then paste its token.',
      },
      {
        field: 'telegram_chat_id',
        label: 'Chat ID',
        placeholder: 'e.g. 123456789',
        help: 'Personal or group chat. @userinfobot can tell you the ID.',
      },
    ],
  },
  {
    key: 'discord',
    name: 'Discord',
    fields: [
      {
        field: 'discord_webhook_url',
        label: 'Webhook URL',
        secret: 'Discord webhook',
        placeholder: 'https://discord.com/api/webhooks/...',
        help: 'In Discord: Server Settings → Integrations → Webhooks.',
      },
    ],
  },
  {
    key: 'ntfy',
    name: 'ntfy',
    fields: [
      { field: 'ntfy_url', label: 'Topic URL', placeholder: 'https://ntfy.sh/your-topic' },
      { field: 'ntfy_token', label: 'Access token (optional)', secret: 'ntfy token' },
    ],
  },
  {
    key: 'gotify',
    name: 'Gotify',
    fields: [
      { field: 'gotify_url', label: 'Server URL', placeholder: 'https://gotify.example.com' },
      { field: 'gotify_token', label: 'App token', secret: 'Gotify token' },
    ],
  },
  {
    key: 'webhook',
    name: 'Webhook',
    fields: [
      {
        field: 'webhook_url',
        label: 'Webhook URL',
        secret: 'webhook URL',
        placeholder: 'https://hooks.example.com/...',
        help: 'Receives each alert as a JSON POST.',
      },
    ],
  },
]

export function testRequest(channel, settings) {
  const value = (field) => settings[field] || undefined
  if (channel === 'telegram') {
    return [
      '/api/settings/collector/test-telegram/',
      { force: true, telegram_bot_token: value('telegram_bot_token'), telegram_chat_id: value('telegram_chat_id') },
    ]
  }
  if (channel === 'discord') {
    return ['/api/settings/collector/test-discord/', { force: true, discord_webhook_url: value('discord_webhook_url') }]
  }
  return [
    '/api/settings/collector/test-push/',
    {
      force: true,
      channel,
      ntfy_url: value('ntfy_url'),
      ntfy_token: value('ntfy_token'),
      gotify_url: value('gotify_url'),
      gotify_token: value('gotify_token'),
      webhook_url: value('webhook_url'),
    },
  ]
}
