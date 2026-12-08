/** Japanese-script cues for Mandarin, never a replacement for the recorded model.
 * Kana + articulation badges form one cue. Tone stays in the existing tone UI.
 * The transcription is broad/educational, not a measured transcription of a clip.
 */
import {PINYIN_SYLLABLES} from './data/pinyin-curriculum.js';
import {normalizePinyin,formatPinyin} from './pinyin-core.js';

const SOURCES=Object.freeze([
 {id:'tufs-air',title:'東京外国語大学：有気音と無気音',url:'https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-04-01.php'},
 {id:'tufs-retroflex',title:'東京外国語大学：そり舌音',url:'https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-06-01.php'},
 {id:'tufs-nasal',title:'東京外国語大学：nとng',url:'https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-07-01.php'},
 {id:'tufs-e',title:'東京外国語大学：eとeng',url:'https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-08-01.php'},
 {id:'tufs-u',title:'東京外国語大学：uとw',url:'https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-09-01.php'},
 {id:'tufs-umlaut',title:'東京外国語大学：üとiong',url:'https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-10-01.php'},
 {id:'tufs-i',title:'東京外国語大学：3種類のi',url:'https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-11-01.php'},
 {id:'tufs-ian',title:'東京外国語大学：ianとüan',url:'https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-12-01.php'},
 {id:'tufs-erhua',title:'東京外国語大学：儿化',url:'https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-13-01.php'},
 {id:'tufs-compound',title:'東京外国語大学：eを含む複合母音',url:'https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/02-04-01.php'},
 {id:'tufs-short',title:'東京外国語大学：iu・ui・un・ong',url:'https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/02-07-01.php'},
 {id:'tufs-er',title:'東京外国語大学：独立したer',url:'https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/02-08-01.php'},
 {id:'tufs-rhotic',title:'東京外国語大学：あいまい母音を伴う儿化',url:'https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/02-09-01.php'},
 {id:'tufs-neutral',title:'東京外国語大学：軽声',url:'https://www.coelang.tufs.ac.jp/mt/zh/pmod/practical/01-03-01.php'},
 {id:'uw-finals',title:'University of Washington：普通話の韻母',url:'https://courses.washington.edu/chin342/ipa/finals.html'},
 {id:'uw-chart',title:'University of Washington：普通話の音節表',url:'https://courses.washington.edu/chin342/ipa/syllables.html'},
]);
const B={
 'air-low':{id:'air-low',label:'息少',kind:'breath',description:'最初に強い息を足さない。濁音のバ・ダ・ガに置き換えない。'},
 'air-high':{id:'air-high',label:'息強',kind:'breath',description:'子音の直後に息を出す。声の大きさで区別しない。'},
 'tip-up':{id:'tip-up',label:'舌先↑',kind:'tongue',description:'舌先を上げて構える。zh・ch・sh・rの位置。'},
 'tip-down':{id:'tip-down',label:'舌先↓',kind:'tongue',description:'舌先は下の歯側。舌の前面を上あごへ近づける。'},
 'tip-contact':{id:'tip-contact',label:'舌先つける',kind:'tongue',description:'舌先を上の歯の裏につけ、横から声を通す。'},
 'no-tap':{id:'no-tap',label:'はじかない',kind:'tongue',description:'日本語のラのように舌を一瞬はじかず、その構えで声を出す。'},
 'throat':{id:'throat',label:'舌奥で息',kind:'tongue',description:'舌の奥と口の奥の隙間へ息を通す。日本語のハとは違う。'},
 'lower-lip':{id:'lower-lip',label:'下唇＋歯',kind:'lip',description:'下唇に上の歯を軽く近づけ、その隙間へ息を通す。'},
 'lip-round':{id:'lip-round',label:'唇丸',kind:'lip',description:'日本語のウより唇を丸め、前へすぼめる。'},
 'lip-flat':{id:'lip-flat',label:'唇平',kind:'lip',description:'唇を丸めない。eの音を普通のオへ置き換えない。'},
 'lip-wide':{id:'lip-wide',label:'唇横',kind:'lip',description:'口の両端を横へ引く。'},
 'i-tongue':{id:'i-tongue',label:'イの舌',kind:'tongue',description:'イを言う舌の位置を保って唇を丸める。イュは1つの母音。'},
 'mouth-open':{id:'mouth-open',label:'口開',kind:'mouth',description:'口の縦の開きを保つ。eでは口を開けたままウを出す構え。'},
 'mouth-small':{id:'mouth-small',label:'口せま',kind:'mouth',description:'口を小さく開け、力を抜く。'},
 'back-a':{id:'back-a',label:'ア奥',kind:'mouth',description:'アの響きを少し奥へ。長くするだけではangにならない。'},
 'nasal-n':{id:'nasal-n',label:'鼻前',kind:'nose',description:'舌先を前へ寄せて止める。後ろにイやウを足さない。'},
 'nasal-ng':{id:'nasal-ng',label:'鼻奥',kind:'nose',description:'舌の奥で鼻へ抜いて止める。グを付け足さない。'},
 'apical-front':{id:'apical-front',label:'舌の音',kind:'tongue',description:'zi・ci・siでは普通のイを足さず、その舌の構えで声を出す。'},
 'apical-back':{id:'apical-back',label:'舌先のまま',kind:'tongue',description:'zhi・chi・shi・riでは舌先を上げた構えのまま声を出す。'},
 'glide':{id:'glide',label:'つなぐ',kind:'flow',description:'カナを一字ずつ区切らず、ひとつの音節としてなめらかにつなぐ。'},
 'tail-curl':{id:'tail-curl',label:'語末そり',kind:'tongue',description:'最後に舌先を上げる。ルという別の音節は足さない。'},
 'neutral':{id:'neutral',label:'軽く',kind:'tone',description:'短く軽く言う。高さは前の声調によって変わる。'},
};
const badge=id=>({...B[id]});
const unique=values=>[...new Set(values)];
const REVIEW=Object.freeze({sourceRulesChecked:true,coverageChecked:true,humanListening:false,nativeSpeakerReviewed:false,exactNativeTranscription:false});
const ROWS={b:['パ','ピ','プ','ペ','ポ'],p:['パ','ピ','プ','ペ','ポ'],m:['マ','ミ','ム','メ','モ'],f:['ファ','フィ','フ','フェ','フォ'],d:['タ','ティ','トゥ','テ','ト'],t:['タ','ティ','トゥ','テ','ト'],n:['ナ','ニ','ヌ','ネ','ノ'],l:['ラ','リ','ル','レ','ロ'],g:['カ','キ','ク','ケ','コ'],k:['カ','キ','ク','ケ','コ'],h:['ハ','ヒ','フ','ヘ','ホ'],z:['ツァ','ツィ','ツゥ','ツェ','ツォ'],c:['ツァ','ツィ','ツゥ','ツェ','ツォ'],s:['サ','スィ','スゥ','セ','ソ'],zh:['チャ','チィ','チュ','チェ','チョ'],ch:['チャ','チィ','チュ','チェ','チョ'],sh:['シャ','シィ','シュ','シェ','ショ']};
const IPA_INITIAL={b:'p',p:'pʰ',m:'m',f:'f',d:'t',t:'tʰ',n:'n',l:'l',g:'k',k:'kʰ',h:'x',j:'tɕ',q:'tɕʰ',x:'ɕ',zh:'ʈʂ',ch:'ʈʂʰ',sh:'ʂ',r:'ɻ',z:'ts',c:'tsʰ',s:'s','':''};
const F={
 a:{kana:'ア',ipa:'a',badges:['mouth-open']},o:{kana:'オ',ipa:'o',badges:['lip-round']},e:{kana:'ウ',ipa:'ɤ',badges:['mouth-open','lip-flat'],sources:['tufs-e']},
 ai:{kana:'アイ',ipa:'ai̯',badges:['glide']},ei:{kana:'エイ',ipa:'ei̯',badges:['lip-wide','glide']},ao:{kana:'アオ',ipa:'ɑu̯',badges:['back-a','glide']},ou:{kana:'オウ',ipa:'ou̯',badges:['lip-round','glide']},
 an:{kana:'アン〔前〕',ipa:'an',badges:['nasal-n'],coda:'n'},en:{kana:'エン〔前〕',ipa:'ən',badges:['mouth-small','nasal-n'],coda:'n',sources:['tufs-compound']},
 ang:{kana:'アン〔奥〕',ipa:'ɑŋ',badges:['back-a','nasal-ng'],coda:'ng'},eng:{kana:'ウン〔奥〕',ipa:'əŋ',badges:['mouth-open','lip-flat','nasal-ng'],coda:'ng',sources:['tufs-e']},ong:{kana:'オン〔奥〕',ipa:'ʊŋ',badges:['lip-round','nasal-ng'],coda:'ng',sources:['tufs-short']},
 i:{kana:'イ',ipa:'i',badges:['lip-wide']},ia:{kana:'イァ',ipa:'ja',badges:['lip-wide','glide']},ie:{kana:'イエ',ipa:'jɛ',badges:['lip-wide','glide'],sources:['tufs-compound']},
 iao:{kana:'イァオ',ipa:'jɑu̯',badges:['glide']},iou:{kana:'イォウ',ipa:'jou̯',badges:['glide'],sources:['tufs-short']},
 ian:{kana:'イェン〔前〕',ipa:'jɛn',badges:['nasal-n','mouth-open'],coda:'n',sources:['tufs-ian']},in:{kana:'イン〔前〕',ipa:'in',badges:['lip-wide','nasal-n'],coda:'n'},
 iang:{kana:'イァン〔奥〕',ipa:'jɑŋ',badges:['back-a','nasal-ng'],coda:'ng'},ing:{kana:'イン〔奥〕',ipa:'iŋ',badges:['lip-wide','nasal-ng'],coda:'ng'},
 iong:{kana:'イュォン〔奥〕',ipa:'jʊŋ',badges:['i-tongue','lip-round','nasal-ng'],coda:'ng',sources:['tufs-umlaut']},
 u:{kana:'ウ',ipa:'u',badges:['lip-round'],sources:['tufs-u']},ua:{kana:'ウァ',ipa:'wa',badges:['lip-round','glide']},uo:{kana:'ウォ',ipa:'wɔ',badges:['lip-round','glide']},
 uai:{kana:'ウァイ',ipa:'wai̯',badges:['lip-round','glide']},uei:{kana:'ウェイ',ipa:'wei̯',badges:['lip-round','glide'],sources:['tufs-short']},
 uan:{kana:'ウァン〔前〕',ipa:'wan',badges:['lip-round','nasal-n'],coda:'n'},uen:{kana:'ウェン〔前〕',ipa:'wən',badges:['lip-round','nasal-n'],coda:'n',sources:['tufs-short']},
 uang:{kana:'ウァン〔奥〕',ipa:'wɑŋ',badges:['lip-round','back-a','nasal-ng'],coda:'ng'},ueng:{kana:'ウェン〔奥〕',ipa:'wəŋ',badges:['lip-round','nasal-ng'],coda:'ng'},
 'ü':{kana:'イュ',ipa:'y',badges:['i-tongue','lip-round'],sources:['tufs-umlaut']},'üe':{kana:'イュエ',ipa:'ɥɛ',badges:['i-tongue','lip-round','glide'],sources:['tufs-umlaut','tufs-compound']},
 'üan':{kana:'イュェン〔前〕',ipa:'ɥɛn',badges:['i-tongue','lip-round','nasal-n'],coda:'n',sources:['tufs-umlaut','tufs-ian']},'ün':{kana:'イュン〔前〕',ipa:'yn',badges:['i-tongue','lip-round','nasal-n'],coda:'n',sources:['tufs-umlaut']},
 er:{kana:'ウ↷',ipa:'ɚ',badges:['mouth-small','tail-curl'],sources:['tufs-er'],rhotic:true},
 'apical-front':{kana:'',ipa:'ɹ̩',badges:['lip-wide','apical-front'],sources:['tufs-i']},
 'apical-back':{kana:'',ipa:'ɻ̩',badges:['apical-back'],sources:['tufs-i']},
 io:{kana:'イォ',ipa:'jɔ',badges:['glide','lip-round']},
};
const own=(object,key)=>Object.hasOwn(object,key)?object[key]:undefined;
const ZERO={yi:'i',ya:'ia',ye:'ie',yao:'iao',you:'iou',yan:'ian',yin:'in',yang:'iang',ying:'ing',yong:'iong',yu:'ü',yue:'üe',yuan:'üan',yun:'ün',yo:'io',wu:'u',wa:'ua',wo:'uo',wai:'uai',wei:'uei',wan:'uan',wen:'uen',wang:'uang',weng:'ueng'};
const INITIALS=['zh','ch','sh','b','p','m','f','d','t','n','l','g','k','h','j','q','x','r','z','c','s'];
function splitBase(base){
 if(own(ZERO,base))return {initial:'',final:ZERO[base],spellingRule:'zero-initial'};
 let initial=INITIALS.find(value=>base.startsWith(value))||'',final=base.slice(initial.length),spellingRule=null;
 if(final==='i'&&['z','c','s'].includes(initial))final='apical-front';
 else if(final==='i'&&['zh','ch','sh','r'].includes(initial))final='apical-back';
 else if(['j','q','x'].includes(initial)&&final.startsWith('u')){final='ü'+final.slice(1);spellingRule='umlaut-dots-omitted';}
 else if(final==='iu'){final='iou';spellingRule='contracted-final';}
 else if(final==='ui'){final='uei';spellingRule='contracted-final';}
 else if(final==='un'){final='uen';spellingRule='contracted-final';}
 return {initial,final,spellingRule};
}
function initialBadges(initial){
 const ids=[];
 if(['b','d','g','j','zh','z'].includes(initial))ids.push('air-low');
 if(['p','t','k','q','ch','c'].includes(initial))ids.push('air-high');
 if(['zh','ch','sh','r'].includes(initial))ids.push('tip-up');
 if(['j','q','x'].includes(initial))ids.push('tip-down');
 if(initial==='r')ids.push('no-tap');
 if(initial==='l')ids.push('tip-contact');
 if(initial==='h')ids.push('throat');
 if(initial==='f')ids.push('lower-lip');
 return ids;
}
function kanaFor(initial,final){
 const rest=F[final].kana;
 if(!initial)return rest;
 if(final==='apical-front')return {z:'ツ',c:'ツ',s:'ス'}[initial];
 if(final==='apical-back')return {zh:'チ',ch:'チ',sh:'シ',r:'ㇽ'}[initial];
 if(initial==='r')return 'ㇽ'+rest;
 if(['j','q','x'].includes(initial)){
  const consonant=initial==='x'?'シ':'チ';
  if(final.startsWith('ü')||final==='iong')return consonant+'ュ'+rest.slice(2);
  return consonant+'ィ'+rest.slice(1);
 }
 const at='アイウエオ'.indexOf(rest[0]);
 if(at<0||!ROWS[initial])throw new Error(`Unmapped cue: ${initial}+${final}`);
 return ROWS[initial][at]+rest.slice(1);
}
function guideFor(base,{component=false}={}){
 const parts=component?{initial:'',final:base,spellingRule:'component'}:splitBase(base),final=F[parts.final];
 if(!final)throw new Error(`Unmapped Mandarin final ${base}: ${parts.final}`);
 const ids=unique([...initialBadges(parts.initial),...final.badges]);
 const sourceIds=unique(['uw-chart','uw-finals',...final.sources||[],...(['b','p','d','t','g','k','j','q','zh','ch','z','c'].includes(parts.initial)?['tufs-air']:[]),...(['zh','ch','sh','r'].includes(parts.initial)?['tufs-retroflex']:[]),...(final.coda?['tufs-nasal']:[])]);
 const kana=kanaFor(parts.initial,parts.final),badges=ids.map(badge);
 return Object.freeze({base,kana,display:`${kana} ${badges.map(b=>'〔'+b.label+'〕').join('')}`,ipa:base==='ri'?'ɻ̩':IPA_INITIAL[parts.initial]+final.ipa,initial:parts.initial,phoneticFinal:parts.final,coda:final.coda||null,rhotic:Boolean(final.rhotic),erhua:false,component,
  spellingRule:parts.spellingRule,badges,sourceIds,review:{...REVIEW}});
}
export const PINYIN_READING_GUIDES=Object.freeze(Object.fromEntries(PINYIN_SYLLABLES.map(s=>[s.base,guideFor(s.base)])));
export const PINYIN_COMPONENT_GUIDES=Object.freeze(Object.fromEntries(Object.keys(F).filter(f=>!f.startsWith('apical-')&&f!=='io').map(f=>[f,guideFor(f,{component:true})])));
const ERHUA=Object.freeze({
 nar:{kana:'ナ↷',ipa:'naɻ',courseBase:'na',badges:['tail-curl']},
 huir:{kana:'フゥ↷',ipa:'xwəɻ',courseBase:'hui',badges:['throat','lip-round','tail-curl']},
 wanr:{kana:'ワ↷',ipa:'waɻ',courseBase:'wan',badges:['lip-round','tail-curl']},
});
export const PINYIN_READING_GUIDE_META=Object.freeze({version:1,title:'音のヒント',label:'カナ補助',courseSyllableCount:PINYIN_SYLLABLES.length,
 summary:'カナと口・舌のマークを一緒に。音は再生して確認。',sources:SOURCES,
 legend:[
  {id:'kana-cue',label:'カナ＋マーク',kind:'guide',description:'カナは音の入口。口や舌のマークを合わせ、録音の音に近づける。'},
  {id:'one-syllable',label:'ひと息',kind:'flow',description:'カナを一拍ずつ読まず、各ピンインをひとつの音節につなぐ。'},
  {id:'ue-cue',label:'イュ',kind:'lip',description:'イの舌のまま唇を丸める1つの母音。イとユを続けた2音ではない。'},
  {id:'r-cue',label:'ㇽ',kind:'tongue',description:'舌先を上げたまま声を出す印。日本語のルではなく、舌をはじかない。'},
  {id:'erhua-cue',label:'↷',kind:'tongue',description:'語末で舌先を上げる印。ルを足さず、1音節のまま。'},
  ...Object.values(B)],review:{...REVIEW},tonePolicy:'声調は既存の声調表示で示す。カナの長音や大小で声調を作らない。',
 wordStringPolicy:'辞書・教材由来の標準拼音表記として解釈し、無標記音節は軽声5。回答の採点には使用しない。配列ではtoneを明示する。',
 transcriptionPolicy:'広い普通話の調音を参照した独自の日本語補助表記。音声の精密IPA転写やネイティブ発音の完全再現ではない。'});

function unpack(input,options={}){
 if(typeof input==='string')return {text:input,tone:options.tone,erhua:options.erhua,courseBase:options.courseBase};
 if(input&&typeof input==='object')return {text:input.base??input.pinyin??input.marked??input.numbered??input.spelling??input.text??'',tone:options.tone??input.tone,erhua:options.erhua??input.erhua,courseBase:options.courseBase??input.courseBase};
 return {text:'',tone:null};
}
export function getPinyinReadingGuide(input,options={}){
 const value=unpack(input,options);if(typeof value.text!=='string'||!value.text.trim())return null;
 const normalizedText=value.text.replace(/([0-5])r$/iu,'r$1');
 const parsed=normalizePinyin(normalizedText,value.tone??null);if(!parsed.valid)return null;
 let base=parsed.base,erhua=value.erhua===true||base!=='er'&&base.endsWith('r');
 if(value.erhua===true&&!base.endsWith('r'))base+='r';
 let guide;
 if(erhua){
  const entry=own(ERHUA,base);if(!entry)return null;
  const badges=entry.badges.map(badge);guide={base,kana:entry.kana,display:entry.kana,ipa:entry.ipa,badges,sourceIds:['tufs-erhua','tufs-rhotic'],review:{...REVIEW},courseBase:entry.courseBase,component:false,erhua:true,rhotic:true,coda:null,phoneticFinal:'rhotic'};
 }else{
  const source=own(PINYIN_READING_GUIDES,base)??own(PINYIN_COMPONENT_GUIDES,base);if(!source)return null;
  guide={...source,badges:source.badges.map(b=>({...b})),sourceIds:[...source.sourceIds],review:{...source.review},courseBase:value.courseBase??(source.component?({i:'yi',u:'wu','ü':'yu',iou:'you',uei:'wei',uen:'wen',ian:'yan','üan':'yuan','ün':'yun','üe':'yue'}[base]??null):base)};
  if(base==='er'&&parsed.tone===4){guide.kana='ア↷';guide.ipa='ɑɻ';guide.badges=[badge('mouth-open'),badge('tail-curl')];}
 }
 if(parsed.tone===5)guide.badges.push(badge('neutral'));
 guide.tone=parsed.tone;guide.pinyin=parsed.tone===null?base:formatPinyin(base,parsed.tone);
 guide.display=`${guide.kana} ${guide.badges.map(b=>'〔'+b.label+'〕').join('')}`;
 guide.signature=[guide.kana,...guide.badges.map(b=>b.id)].join('|');return guide;
}
function tokenOptions(text){
 const direct=getPinyinReadingGuide(text);if(direct)return [[direct]];
 // Marked or numbered joined words may be split only when the syllable parse
 // is unique. Ambiguous unmarked strings require explicit separators/arrays.
 if(!/[0-5\u0300\u0301\u0304\u030c]/u.test(text.normalize('NFD')))return [];
 const paths=[];
 function visit(rest,parts,explicitBoundary=false){
  if(paths.length>1)return;
  if(!rest){paths.push(parts);return;}
  if(parts.length&&!explicitBoundary&&/^[aeo]/u.test(rest.normalize('NFD')))return;
  const complete=getPinyinReadingGuide(rest);if(complete&&!complete.component){paths.push([...parts,complete]);return;}
  for(let size=1;size<=Math.min(9,rest.length);size++){
   const piece=rest.slice(0,size),g=getPinyinReadingGuide(piece);if(!g||g.component)continue;
   // Do not detach a following tone mark/number from its preceding syllable.
   if(/^[0-5\u0300\u0301\u0304\u030c\u0308]/u.test(rest.slice(size)))continue;
   visit(rest.slice(size),[...parts,g],/[0-5]$/.test(piece));
  }
 }
 visit(text.normalize('NFC'),[]);return paths;
}
export function getPinyinWordReadingGuide(input){
 let syllables=[];
 if(Array.isArray(input))syllables=input.map(value=>getPinyinReadingGuide(value));
 else if(typeof input==='string'){
  const tokens=input.trim().split(/[\s'’ʼ·…\-]+/u).filter(Boolean);
  for(const token of tokens){const possibilities=tokenOptions(token);if(possibilities.length!==1)return {valid:false,syllables:[],kana:'',display:'',ipa:'',badges:[],error:'explicit-syllable-boundaries-required'};syllables.push(...possibilities[0].map(g=>g.tone===null?getPinyinReadingGuide({base:g.base,tone:5,erhua:g.erhua}):g));}
 }else return {valid:false,syllables:[],kana:'',display:'',ipa:'',badges:[],error:'invalid-input'};
 if(!syllables.length||syllables.some(s=>!s))return {valid:false,syllables:[],kana:'',display:'',ipa:'',badges:[],error:'unsupported-syllable'};
 const ids=unique(syllables.flatMap(s=>s.badges.map(b=>b.id))),badges=ids.map(badge);
 return {valid:true,syllables,kana:syllables.map(s=>s.kana).join(' · '),display:syllables.map(s=>s.display).join(' / '),ipa:syllables.map(s=>s.ipa).join(' '),badges,sourceIds:unique(syllables.flatMap(s=>s.sourceIds)),review:{...REVIEW},error:null};
}
