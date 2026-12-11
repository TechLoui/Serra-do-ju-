const behaviorKeys=['greeting','tone','knowledgeNotes','useEmojis','responseLength','responseDelayMs','typingEnabled','typingMinMs','typingMaxMs','typingMsPerChar','whatsappDailyLimit'];
export async function readPiriaContext({readSection,store,config}={}){
  const [settings,faq,rooms,billing,c]=await Promise.all([readSection('settings'),readSection('faq'),readSection('rooms'),readSection('billing'),config||store.config()]);
  const clean=value=>Object.fromEntries(Object.entries(value).filter(([k])=>!['revision','updatedAt','updatedBy'].includes(k)));
  return{knowledge:{pousada:clean(settings),duvidas:faq.items.filter(f=>f.visible).slice(0,30).map(({question,answer})=>({question,answer})),categoriasApresentadas:rooms.items.filter(r=>r.active).map(({name,description})=>({nome:name,descricao:description})),parcelamento:clean(billing)},behavior:Object.fromEntries(behaviorKeys.map(k=>[k,k==='whatsappDailyLimit'?c[k]||20:c[k]])),revisions:{settings:settings.revision||0,faq:faq.revision||0,rooms:rooms.revision||0,billing:billing.revision||0,behavior:c.revision||0}};
}
