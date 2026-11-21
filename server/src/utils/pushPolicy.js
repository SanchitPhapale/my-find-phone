'use strict';
/** Which push notifications exist, what they say, and who wants them (pure logic, no network/database). */
const KINDS = { commands: 'commands', offline: 'offline' };

const LABEL = { ring: 'Ring', vibrate: 'Vibrate', stop_ring: 'Stop ringing' };

/** Notification about the OUTCOME of a command. Only outcomes the phone (or the clock) really produced. */
function buildCommandPush({ deviceName, type, status, failureReason }) {
  if (type === 'stop_ring' && status !== 'failed') return null; // routine, not worth a notification
  const what = LABEL[type] || 'Command';
  const url = 'find.html';
  switch (status) {
    case 'executed': return { title: `${deviceName}: ${what} done`, body: `The phone reported that it carried out "${what}".`, tag: 'cmd', url };
    case 'failed': return { title: `${deviceName}: ${what} failed`, body: `The phone could not do it${failureReason ? `: ${failureReason}` : '.'}`, tag: 'cmd', url };
    case 'expired': return { title: `${deviceName}: ${what} not received`, body: 'The phone did not pick up the command in time, so nothing happened. It may be offline.', tag: 'cmd', url };
    default: return null;
  }
}

const buildOfflinePush = (deviceName) => ({
  title: `${deviceName} went offline`,
  body: 'The phone has not contacted the server for a few minutes. Open My Find Phone to see its last known location.',
  tag: 'offline',
  url: 'location.html',
});

/** Sent to a registered BROWSER phone when the owner asks it to ring/vibrate. It cannot ring the phone by itself:
 *  it only makes the phone vibrate/notify so the person (or the open app) can act. The command stays "queued" until the app confirms. */
const buildDeviceAlert = (type) => ({
  title: type === 'ring' ? 'Your owner is looking for this phone' : 'Alert from My Find Phone',
  body: 'Tap to open My Find Phone on this phone so it can ring and share its location.',
  tag: 'device-alert',
  url: 'thisphone.html',
  vibrate: [600, 200, 600, 200, 600],
  requireInteraction: true,
});

const buildTestPush = () => ({ title: 'My Find Phone notifications work', body: 'This test message was sent by the server to this device.', tag: 'test', url: 'settings.html' });

/** pushSettings = user.settings.push  { commands: bool, offline: bool } */
function wants(pushSettings, kind) {
  const s = pushSettings || {};
  if (kind === KINDS.commands) return s.commands !== false; // on by default
  if (kind === KINDS.offline) return s.offline === true; // off by default (can be noisy)
  return false;
}

const isStaleSubscriptionError = (err) => Boolean(err) && (err.statusCode === 404 || err.statusCode === 410);

module.exports = { KINDS, buildCommandPush, buildOfflinePush, buildDeviceAlert, buildTestPush, wants, isStaleSubscriptionError };
