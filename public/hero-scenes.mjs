import {deliveredVideo} from './video-delivery.mjs';
// Pessoa na piscina, depois a paisagem do pôr do sol; os originais ficam na galeria.
const scenes=[
  {
    "key": "hero-pool",
    "id": 6,
    "title": "Uma pausa na piscina"
  },
  {
    "key": "hero-sunset",
    "id": 6,
    "title": "O pôr do sol na Serra"
  },
  {
    "id": 9,
    "title": "Caminhos na natureza",
    "mirrorDesktop": true
  },
  {
    "id": 1,
    "title": "Café da manhã",
    "mirrorDesktop": true
  },
  {
    "id": 7,
    "title": "Leitura na acomodação",
    "mirrorDesktop": true
  },
  {
    "id": 5,
    "title": "Um banho de piscina",
    "mirrorDesktop": true
  },
  {
    "id": 8,
    "title": "A varanda e a paisagem"
  },
  {
    "id": 2,
    "title": "Fogueira",
    "mirrorDesktop": true
  },
  {
    "id": 3,
    "title": "Jantar no bistrô"
  },
  {
    "id": 4,
    "title": "Noite na piscina",
    "mirrorDesktop": true
  }
];
export const heroScenes=scenes.map(({key,id,...scene})=>{const originalSrc='/assets/gallery/filme-'+id+'-original.mp4',deliveryKey=key||originalSrc;return{...scene,originalVideo:'video-'+id,originalSrc,src:deliveredVideo(deliveryKey),compatibleSrc:deliveredVideo(deliveryKey,{compatible:true}),compactSrc:deliveredVideo(deliveryKey)};});
