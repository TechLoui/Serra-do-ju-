// Limites mantêm a resposta dentro do lease e impedem pausas excessivas no atendimento.
export const timingDefaults={responseDelayMs:600,typingEnabled:true,typingMinMs:900,typingMaxMs:3500,typingMsPerChar:18};
export function typingDuration(text,settings) {
  if(!settings.typingEnabled)return 0;
  return Math.min(settings.typingMaxMs,Math.max(settings.typingMinMs,Array.from(text).length*settings.typingMsPerChar));
}
export function validTiming(value) {
  const bounds={responseDelayMs:15000,typingMinMs:10000,typingMaxMs:15000,typingMsPerChar:100};
  return typeof value.typingEnabled==='boolean'&&Object.entries(bounds).every(([k,max])=>Number.isSafeInteger(value[k])&&value[k]>=0&&value[k]<=max)&&value.typingMinMs<=value.typingMaxMs;
}
