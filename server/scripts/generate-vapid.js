'use strict';
// npm run vapid  -> prints a fresh VAPID key pair for Web Push notifications.
const { generateVapidKeys } = require('../src/utils/vapid');

const k = generateVapidKeys();
console.log('\nAdd these to server/.env (local) or the Render Environment tab (production):\n');
console.log('VAPID_PUBLIC_KEY=' + k.publicKey);
console.log('VAPID_PRIVATE_KEY=' + k.privateKey);
console.log('VAPID_SUBJECT=mailto:you@example.com   <- replace with your real email address\n');
console.log('The PRIVATE key is a secret: never commit it or put it in website files.\n');
