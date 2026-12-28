/* Portfolio contact form -> your Telegram and your Gmail.
   Paste this into a new project on script.google.com. Keep the project private: the bot token below is a password. */
const BOT_TOKEN = 'PASTE_YOUR_BOT_TOKEN_HERE';

// Run this once, after you have sent any message to your bot. It remembers your chat and sends a test message.
function setup() {
  MailApp.getRemainingDailyQuota(); // asks for the Gmail permission now, not on the first real message
  if (!/^\d+:[\w-]+$/.test(BOT_TOKEN.trim())) { console.log('Gmail is ready. Paste the bot token between the quotes on top and run setup again for Telegram.'); return; }
  PropertiesService.getScriptProperties().setProperty('BOT_TOKEN', BOT_TOKEN.trim()); // the live form reads it from here
  const updates = telegram_('getUpdates', {}).result || [];
  const chats = updates.filter(function (u) { return u.message && u.message.chat.type === 'private'; });
  if (!chats.length) throw new Error('First open your bot in Telegram, press Start, then run setup again.');
  const chat = chats[chats.length - 1].message.chat;
  PropertiesService.getScriptProperties().setProperty('CHAT_ID', String(chat.id));
  telegram_('sendMessage', { chat_id: chat.id, text: 'Connected. Messages from your portfolio form will arrive here.' });
  console.log('Connected to: ' + (chat.username || chat.first_name));
}

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d._honey) return answer_(true); // a robot filled in the hidden field
    const name = clean_(d.name, 100), email = clean_(d.email, 160), message = String(d.message || '').trim().slice(0, 3000);
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 10) return answer_(false);
    if (busy_()) return answer_(false);
    const text = clean_(d.subject, 150) + '\n\nName: ' + name + '\nEmail: ' + email + '\nServices: ' + clean_(d.services, 300) + '\nBudget: ' + clean_(d.budget, 40) + '\n\n' + message;
    // each one is tried on its own, so a problem with one does not stop the other
    const sent = [
      attempt_(function () { telegram_('sendMessage', { chat_id: PropertiesService.getScriptProperties().getProperty('CHAT_ID'), text: text, link_preview_options: { is_disabled: true } }); }),
      attempt_(function () { MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(), replyTo: email, subject: 'New project inquiry from ' + name, body: text }); })
    ];
    return answer_(sent[0] || sent[1]);
  } catch (err) {
    console.error(err);
    return answer_(false);
  }
}

function telegram_(method, body) {
  const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + PropertiesService.getScriptProperties().getProperty('BOT_TOKEN') + '/' + method, { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true });
  const j = JSON.parse(r.getContentText());
  if (!j.ok) throw new Error('Telegram: ' + j.description);
  return j;
}
function attempt_(f) { try { f(); return true; } catch (err) { console.error(err); return false; } }
function clean_(v, max) { return String(v || '').replace(/\s+/g, ' ').trim().slice(0, max); }
// At most 40 messages an hour, so nobody can flood you.
function busy_() {
  const c = CacheService.getScriptCache(), n = Number(c.get('n') || 0);
  c.put('n', String(n + 1), 3600);
  return n >= 40;
}
function answer_(ok) { return ContentService.createTextOutput(JSON.stringify({ success: String(ok) })).setMimeType(ContentService.MimeType.JSON); }
