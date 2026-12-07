import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

export const isNative = Capacitor.isNativePlatform();
export const hapticsAvailable = isNative || typeof navigator.vibrate === 'function';
export function haptic(pattern) {
  if(isNative) {
    if(pattern===0)return;
    Haptics.impact({style:Array.isArray(pattern)&&pattern[0]>35?ImpactStyle.Heavy:ImpactStyle.Light}).catch(()=>{});
  } else if(navigator.vibrate)navigator.vibrate(pattern);
}
export function getStorage() {try{return window.localStorage;}catch{return null;}}

// App code talks to this boundary; browser/native implementations can evolve independently.
export const platform = {isNative,hapticsAvailable,haptic,getStorage};
