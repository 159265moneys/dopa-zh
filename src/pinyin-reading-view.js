import {getPinyinReadingGuide,getPinyinWordReadingGuide,PINYIN_READING_GUIDE_META} from './pinyin-reading-guide.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function unit(guide,interactive){
  if(!guide)return '';
  const badges=(guide.badges||[]).map(b=>interactive?`<button type="button" class="py-sound-badge" data-kind="${esc(b.kind)}" data-sound-hint="${esc(b.id)}" data-sound-description="${esc(b.description)}" aria-label="${esc(b.label)}の説明"><span>${esc(b.label)}</span></button>`:`<span class="py-sound-badge" data-kind="${esc(b.kind)}" title="${esc(b.description)}">${esc(b.label)}</span>`).join('');
  return `<span class="py-reading-unit"><span class="py-reading-kana">${esc(guide.kana)}${guide.tone?`<sup>${guide.tone===5?'軽':guide.tone}</sup>`:''}</span><span class="py-sound-badges">${badges}</span></span>`;
}
export function pinyinReadingHint(input,{word=false,compact=false}={}){
  const guide=word?getPinyinWordReadingGuide(input):getPinyinReadingGuide(input);
  const units=word?guide?.syllables:guide?[guide]:[];
  if(!units?.length||units.some(item=>!item))return '';
  return `<span class="py-reading-hint${compact?' compact':''}" aria-label="カナと口・舌・息のヒント">${units.map(guide=>unit(guide,!compact)).join('')}</span>`;
}
export function pinyinReadingLegend(){
  const meta=PINYIN_READING_GUIDE_META;
  return `<article class="py-rule-card py-reading-legend"><h3>${esc(meta.title||'音のヒント')}</h3><div class="py-guide-heading">カナ ＋ 口・舌・息</div><div class="py-reading-legend-items">${(meta.legend||[]).filter(item=>item.id!=='kana-cue').map(item=>`<div><b class="py-sound-badge" data-kind="${esc(item.kind)}">${esc(item.label)}</b><span>${esc(item.description)}</span></div>`).join('')}</div><div class="py-guide-reference">カナは目安 · お手本は音声</div></article>`;
}
