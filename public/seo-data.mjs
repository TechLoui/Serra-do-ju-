export const SITE_ORIGIN='https://www.serradojua.com.br';
export const PUBLIC_PAGES={
 '/':{name:'Início',image:'view',title:'Pousada Serra do Juá em Pirenópolis | Site oficial e reservas',description:'Hospede-se na Serra do Juá, em Pirenópolis: café da manhã servido à mesa, piscina com vista para a serra, acomodações e Forno & Serra Bistrô. Consulte datas e reserve no site oficial.'},
 '/a-pousada':{name:'A pousada',image:'view',title:'Conheça a Pousada Serra do Juá | Pirenópolis, Goiás',description:'Conheça a Serra do Juá, pousada em Pirenópolis com natureza, vista para a serra, café da manhã servido à mesa e acolhimento de um projeto de família.'},
 '/acomodacoes':{name:'Acomodações',image:'room-view',title:'Quartos e acomodações em Pirenópolis | Serra do Juá',description:'Conheça as acomodações da Serra do Juá em Pirenópolis: quartos com varanda, vista para a serra ou sacada para a mata. Consulte fotos, disponibilidade e tarifas.'},
 '/experiencias':{name:'Experiências',image:'pool',title:'Piscina, natureza e experiências em Pirenópolis | Serra do Juá',description:'Viva dias de descanso na Serra do Juá: café da manhã, piscina, redes, natureza e massagens mediante agendamento. Planeje sua estadia em Pirenópolis.'},
 '/bistro':{name:'Forno & Serra Bistrô',image:'bistro',title:'Forno & Serra Bistrô em Pirenópolis | Serra do Juá',description:'Conheça o Forno & Serra, bistrô da Pousada Serra do Juá em Pirenópolis. Sabores, encontros à mesa e gastronomia para acompanhar sua estadia.'},
 '/galeria':{name:'Galeria',image:'view',title:'Fotos e vídeos da Pousada Serra do Juá | Pirenópolis',description:'Explore fotos e vídeos da Serra do Juá: quartos, varandas, piscina, café da manhã e paisagens em Pirenópolis. Escolha suas datas e reserve no site oficial.'},
 '/politicas':{name:'Sua estadia',image:'balcony',title:'Informações e políticas da hospedagem | Serra do Juá',description:'Confira as informações da hospedagem na Serra do Juá, em Pirenópolis: café da manhã, chegada, acessibilidade, pets e condições para planejar sua estadia.'},
};
export const PUBLIC_PAGE_IMAGES={
 '/':['view','pool','room-view','breakfast','sunset','bistro'],
 '/a-pousada':['view','balcony'],
 '/acomodacoes':['room-view','room-garden','room-bath'],
 '/experiencias':['pool','breakfast','nature','sunset'],
 '/bistro':['bistro'],
 '/galeria':['view','pool','balcony','room-view','breakfast','sunset','bistro','nature'],
 '/politicas':['balcony'],
};
export function seoStructuredData(pathname){
 const normalized=pathname==='/index.html'?'/':pathname,page=PUBLIC_PAGES[normalized];if(!page)return null;
 const origin=SITE_ORIGIN,url=origin+normalized;
 const hotel={'@type':'LodgingBusiness','@id':origin+'/#pousada',name:'Serra do Juá',alternateName:'Serra do Juá Pousada de Campo',url:origin+'/',description:PUBLIC_PAGES['/'].description,telephone:'+55-62-99171-6468',email:'reservas@serradojua.com.br',image:[origin+'/assets/view.webp',origin+'/assets/pool.webp'],logo:origin+'/assets/logo.png',address:{'@type':'PostalAddress',streetAddress:'Rua Nossa Senhora Santana, Quadra 6, Lote 8, Mata do Sobrado',addressLocality:'Pirenópolis',addressRegion:'GO',postalCode:'72986-225',addressCountry:'BR'},sameAs:['https://www.instagram.com/serradojua/']};
 const website={'@type':'WebSite','@id':origin+'/#site',url:origin+'/',name:'Serra do Juá',inLanguage:'pt-BR',publisher:{'@id':hotel['@id']}};
 const webpage={'@type':normalized==='/galeria'?'CollectionPage':'WebPage','@id':url+'#pagina',url,name:page.title,description:page.description,inLanguage:'pt-BR',isPartOf:{'@id':website['@id']},about:{'@id':hotel['@id']},primaryImageOfPage:{'@type':'ImageObject',url:origin+'/assets/'+page.image+'.webp'}};
 const graph=[hotel,website,webpage];
 if(normalized!=='/'){
  webpage.breadcrumb={'@id':url+'#caminho'};
  graph.push({'@type':'BreadcrumbList','@id':url+'#caminho',itemListElement:[{'@type':'ListItem',position:1,name:'Início',item:origin+'/'},{'@type':'ListItem',position:2,name:page.name,item:url}]});
 }
 return {'@context':'https://schema.org','@graph':graph};
}
