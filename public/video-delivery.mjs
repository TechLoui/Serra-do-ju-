import {deliveredVideos} from './video-delivery-data.mjs';
export function deliveredVideo(key,{compact=false}={}){
  return deliveredVideos[key]?.profiles[compact?'compact':'desktop']?.src||key;
}
export function compactVideoPreferred(){
  return typeof navigator!=='undefined'&&(navigator.connection?.saveData||/^(slow-2g|2g|3g)$/.test(navigator.connection?.effectiveType||'')||(typeof matchMedia==='function'&&matchMedia('(max-width:700px)').matches));
}
