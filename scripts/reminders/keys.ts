/** Makes the keys of the study reminders, once: node scripts/reminders/keys.ts. Where each one goes: docs/REMINDERS.md. */
import { randomBytes } from 'node:crypto'
import { generateVapidKeys } from '../../supabase/functions/study-reminders/push.ts'

const { publicKey, privateKey } = await generateVapidKeys()
console.log(`VAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${privateKey}\nREMINDER_SECRET=${randomBytes(32).toString('base64url')}`)
