// Embedded verbatim into the first n8n Code node. Keep this function self-contained.
export function protect(value) {
  const blocked = { body:'***', blocked:true, localOnly:true, imminent:false };
  if (typeof value !== 'string' || !value.trim() || value.length > 4000) return blocked;
  const text = value.normalize('NFKC').replace(/\p{Cf}/gu,'').toLowerCase();
  if (/\b(?:otp|pin|password|passcode|cvv|aadhaar|aadhar|passport|bearer|secret|token|api[-_ ]?key|verification code|one[- ]time|bank account|private key)\b|(?:\d[ .-]*){6}/u.test(text)) return blocked;
  // Only known vocabulary can leave the machine. Unknown spans stay local.
  const words = new Set(('hello hi thanks ok the a an and for in at on by is are was has been will be to of from with your our my you please this no not never without any upcoming new urgent now today tomorrow tonight later next within hour hours minute minutes min mins one two three five ten fifteen twenty thirty forty fifty sixty deadline deadlines interview interviews meeting meetings call event class exam application assignment submit submission due starts starting scheduled schedule rescheduled cancelled canceled cancellation postponed join attend reminder action required immediately soon').split(' '));
  const tokens = text.match(/[\p{L}\p{M}\p{N}_]+|[^\s.,!?]/gu) || [];
  const body = tokens.map(t=>words.has(t)?t:'***').join(' ').replace(/(?:\*\*\* ){1,}\*\*\*/g,'***') || '***';
  const imminent = /\b(?:event|meeting|deadline|interview|call|exam|class)\b/.test(text) &&
    !/\b(?:no|not|never|tomorrow|yesterday|ago)\b/.test(text) &&
    /\b(?:now|immediately|(?:within|in|next)\s+(?:(?:one|1|an)\s+hour|(?:[1-9]|[1-5]\d|60|one|two|three|five|ten|fifteen|twenty|thirty|forty|fifty|sixty)\s*(?:minutes?|mins?)))\b/.test(text);
  return {body, blocked:false, localOnly:body.includes('***') || /[@:/]/.test(text), imminent};
}
