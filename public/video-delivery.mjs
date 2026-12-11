import {deliveredVideos} from './video-delivery-data.mjs';
export function deliveredVideo(key,{compatible=false}={}){
  const item=deliveredVideos[key];
  return compatible?item?.profiles.desktop?.src||key:item?.native?.src||item?.original||key;
}
export function compactVideoPreferred(){
  return false;
}
