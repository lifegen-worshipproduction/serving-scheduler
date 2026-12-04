# Serving Team Scheduler
Roster and reminder app for the worship and production teams. Static page (GitHub Pages) + Firebase.

## Telegram team groups
Members tap **Connect Telegram** on their home page once. Every hour the bot (`.github/workflows/telegram-groups.yml`) makes each group hold the team for the next service of its type: it removes last week's team, DMs this week's team a one-time join link, and posts + pins the team list.
Secrets: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (admin chat), `TELEGRAM_GROUP_SUNDAY`, `TELEGRAM_GROUP_PRAYER`, `TELEGRAM_GROUP_CTM`, `TELEGRAM_GROUP_BIG`. Variable `GROUPS_LIVE=yes` turns on real removals/invites; without it the bot only reports what it would do. Set `telegramBot` in `firebase-config.js` to the bot's username.
