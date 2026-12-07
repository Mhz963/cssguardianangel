import { handleNotifications } from '../server/notificationsHandler.js'

// Notifications: YouTube check + pop-ups (cron), weekly email digest (cron) and email unsubscribe links.
export default async function handler(req, res) {
  await handleNotifications(req, res)
}
