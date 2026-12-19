// Embedded verbatim into the first n8n Code node. Keep this function self-contained.
export function protect(value, masked) {
  const blocked = { body:'***', blocked:true, localOnly:true, imminent:false };
  if (typeof value !== 'string' || !value.trim() || value.length > 4000) return blocked;
  const text = value.normalize('NFKC').replace(/\p{Cf}/gu,'').toLowerCase();
  // Permit recognisable phone formats. Bare short codes and financial IDs still block.
  const withoutPhones = text.replace(/(?<!\d)(?:\+?\d[ ().-]*){10,12}(?![ ().-]*\d)/g,' ');
  if (/\b(?:otp|pin|password|passcode|cvv|aadhaar|aadhar|passport|bearer|secret|token|api[-_ ]?key|verification code|one[- ]time|bank account|private key|security code|credit card|debit card|routing number|account number|auth code|pan card|dob)\b|(?:\d[ .-]*){6}/u.test(withoutPhones)) return blocked;
  // Conservative portal preview independent of the detector.
  const words = new Set(('hello hi thanks ok the a an and for in at on by is are was has been will be to of from with your our my you please this no not never without any upcoming new urgent now today tomorrow tonight later next within hour hours minute minutes min mins one two three five ten fifteen twenty thirty forty fifty sixty deadline deadlines interview interviews meeting meetings call event class exam application assignment submit submission due starts starting scheduled schedule rescheduled cancelled canceled cancellation postponed join attend reminder action required immediately soon').split(' '));
  const tokens = text.match(/[\p{L}\p{M}\p{N}_]+|[^\s.,!?]/gu) || [];
  const body = tokens.map(t=>words.has(t)?t:'***').join(' ').replace(/(?:\*\*\* ){1,}\*\*\*/g,'***') || '***';
  const imminent = /\b(?:event|meeting|deadline|interview|call|exam|class)\b/.test(text) &&
    !/\b(?:no|not|never|tomorrow|yesterday|ago)\b/.test(text) &&
    /\b(?:now|immediately|(?:within|in|next)\s+(?:(?:one|1|an)\s+hour|(?:[1-9]|[1-5]\d|60|one|two|three|five|ten|fifteen|twenty|thirty|forty|fifty|sixty)\s*(?:minutes?|mins?)))\b/.test(text);
  // Only the offline recognizer's separate output can reach the provider.
  // Keep unsupported scripts, residual identifiers and malformed results local.
  const modelText = typeof masked==='string' && masked.length<=900 &&
    /^[a-zA-Z0-9 .,!?*'":;()\r\n\-]+$/.test(masked) &&
    !/(?:\d[ ().-]*){4}|[a-z]+\.[a-z]{2,}|\w{32,}/i.test(masked) &&
    /[a-z]/i.test(masked) ? masked : null;
  return {body, blocked:false, localOnly:!modelText, modelText, imminent};
}
