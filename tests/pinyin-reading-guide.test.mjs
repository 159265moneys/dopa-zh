import test from 'node:test';
import assert from 'node:assert/strict';
import {PINYIN_SYLLABLES,PINYIN_ITEMS} from '../src/data/pinyin-curriculum.js';
import {PINYIN_LINKED_WORDS} from '../src/pinyin-words.js';
import {
  PINYIN_READING_GUIDES as guides,PINYIN_COMPONENT_GUIDES as components,
  PINYIN_READING_GUIDE_META as meta,getPinyinReadingGuide as guide,
  getPinyinWordReadingGuide as wordGuide,
} from '../src/pinyin-reading-guide.js';
import {pinyinReadingHint} from '../src/pinyin-reading-view.js';

const sorted=values=>[...values].sort();
const ids=value=>new Set(value.badges.map(badge=>badge.id));
const visibleSignature=value=>[value.kana,...value.badges.map(badge=>badge.label)].join('|');
const has=(value,id)=>assert.ok(ids(value).has(id),`${value.base}: missing ${id}`);
const without=(value,id)=>assert.ok(!ids(value).has(id),`${value.base}: unexpected ${id}`);

test('every one of the 410 course syllables has a sourced kana cue and components do not inflate the inventory',()=>{
  const expected=PINYIN_SYLLABLES.map(row=>row.base);
  assert.equal(expected.length,410);assert.deepEqual(sorted(Object.keys(guides)),sorted(expected));
  assert.equal(meta.courseSyllableCount,410);
  const sourceIds=new Set(meta.sources.map(source=>source.id));
  for(const base of expected){
    const row=guide(base);assert.ok(row,base);assert.equal(row.base,base);assert.equal(row.component,false,base);
    assert.ok(row.kana&&row.ipa&&row.display,base);assert.ok(row.badges.length>0,base);
    assert.ok(row.sourceIds.length>0&&row.sourceIds.every(id=>sourceIds.has(id)),base);
    assert.equal(new Set(row.badges.map(b=>b.id)).size,row.badges.length,base);
    for(const badge of row.badges){assert.ok(badge.label&&badge.kind&&badge.description,base);assert.ok(row.display.includes(badge.label),base);}
    assert.equal(row.review.humanListening,false,base);assert.equal(row.review.nativeSpeakerReviewed,false,base);
    assert.equal(row.review.exactNativeTranscription,false,base);
  }
  for(const base of ['i','u','ü','ian','üan','iou','uei','uen']){
    assert.ok(components[base],base);assert.ok(guide(base));
  }
  assert.equal(Object.hasOwn(guides,'u'),false);assert.equal(Object.hasOwn(guides,'ü'),false);
});

test('all 1636 tone items keep their original pinyin while adding display-only cues',()=>{
  const before=JSON.stringify(PINYIN_ITEMS);
  for(const item of PINYIN_ITEMS){
    const row=guide(item);assert.ok(row,item.id);assert.equal(row.base,item.base,item.id);
    assert.equal(row.tone,item.tone,item.id);assert.equal(row.pinyin,item.pinyin,item.id);
    assert.ok(row.kana&&row.display,item.id);without(row,'neutral');
  }
  assert.equal(JSON.stringify(PINYIN_ITEMS),before);
});

test('unaspirated and aspirated stops/affricates remain visibly distinct without inventing Japanese voiced stops',()=>{
  for(const [low,high,phoneme] of [
    ['ba','pa','p'],['bo','po','p'],['bi','pi','p'],['bu','pu','p'],
    ['da','ta','t'],['di','ti','t'],['du','tu','t'],['ga','ka','k'],['ge','ke','k'],['gu','ku','k'],
    ['ji','qi','tɕ'],['jia','qia','tɕ'],['ju','qu','tɕ'],
    ['zha','cha','ʈʂ'],['zhe','che','ʈʂ'],['zhu','chu','ʈʂ'],['za','ca','ts'],['zi','ci','ts'],['zu','cu','ts'],
  ]){
    const a=guide(low),b=guide(high);has(a,'air-low');has(b,'air-high');without(a,'air-high');without(b,'air-low');
    assert.ok(a.ipa.startsWith(phoneme),low);assert.ok(b.ipa.startsWith(phoneme+'ʰ'),high);
    assert.notEqual(visibleSignature(a),visibleSignature(b),`${low}/${high}`);
  }
  for(const base of ['ba','bo','bi','bu','da','di','du','ga','ge','gu'])assert.doesNotMatch(guide(base).kana,/^[バビブベボダヂヅデドガギグゲゴ]/u,base);
});

test('all n/ng endings keep a nasal place cue without a trailing gu or added vowel',()=>{
  const bases=new Set(PINYIN_SYLLABLES.map(row=>row.base));let pairs=0;
  for(const base of bases){
    const row=guide(base);
    if(base.endsWith('ng')){assert.equal(row.coda,'ng',base);has(row,'nasal-ng');without(row,'nasal-n');assert.match(row.kana,/ン〔奥〕$/u,base);}
    else if(base.endsWith('n')){assert.equal(row.coda,'n',base);has(row,'nasal-n');without(row,'nasal-ng');assert.match(row.kana,/ン〔前〕$/u,base);}
    else continue;
    assert.doesNotMatch(row.kana,/ン[グクヌニ](?:ー)?(?:〔.*〕)?$/u,base);
    if(bases.has(base+'g')){pairs++;assert.notEqual(visibleSignature(row),visibleSignature(guide(base+'g')),base);}
  }
  assert.ok(pairs>20);
  assert.doesNotMatch(guide('ang').kana,/ー/u);assert.equal(guide('an').coda,'n');assert.equal(guide('ang').coda,'ng');
});

test('u and ü including j/q/x/y spelling conventions preserve the rounded front-vowel cue',()=>{
  for(const [base,final] of [
    ['ju','ü'],['qu','ü'],['xu','ü'],['yu','ü'],['jue','üe'],['que','üe'],['xue','üe'],['yue','üe'],
    ['juan','üan'],['quan','üan'],['xuan','üan'],['yuan','üan'],['jun','ün'],['qun','ün'],['xun','ün'],['yun','ün'],
    ['lü','ü'],['nü','ü'],['lüe','üe'],['nüe','üe'],
  ]){const row=guide(base);assert.equal(row.phoneticFinal,final,base);has(row,'i-tongue');has(row,'lip-round');}
  for(const base of ['lu','nu','wu','zhu','chu','shu']){has(guide(base),'lip-round');without(guide(base),'i-tongue');}
  for(const [a,b] of [['lu','lü'],['nu','nü'],['wu','yu'],['ju','zhu'],['qu','chu'],['xu','shu'],['ye','yue'],['yan','yuan'],['yin','yun']])assert.notEqual(visibleSignature(guide(a)),visibleSignature(guide(b)),`${a}/${b}`);
});

test('three i families, retroflex r and lip/throat fricatives remain distinct in visible articulation cues',()=>{
  for(const base of ['zi','ci','si']){const row=guide(base);assert.equal(row.phoneticFinal,'apical-front');has(row,'apical-front');has(row,'lip-wide');without(row,'tip-up');}
  for(const base of ['zhi','chi','shi','ri']){const row=guide(base);assert.equal(row.phoneticFinal,'apical-back');has(row,'apical-back');has(row,'tip-up');}
  for(const base of ['ji','qi','xi']){const row=guide(base);assert.equal(row.phoneticFinal,'i');has(row,'tip-down');without(row,'apical-back');}
  for(const [a,b] of [['zhi','ji'],['chi','qi'],['shi','xi'],['zi','zu'],['ci','cu'],['si','su'],['zha','jia'],['za','zha'],['fu','hu'],['li','ri']])assert.notEqual(visibleSignature(guide(a)),visibleSignature(guide(b)),`${a}/${b}`);
  for(const base of ['ran','ren','ri','rou','ru']){const row=guide(base);has(row,'tip-up');has(row,'no-tap');assert.match(row.ipa,/^[ɻʐ]/u);assert.doesNotMatch(row.kana,/^[ラリルレロ]/u);}
  assert.equal(guide('ri').ipa,'ɻ̩');
  has(guide('fu'),'lower-lip');has(guide('hu'),'throat');
});

test('e, ian and contracted finals are phonetic guides rather than letter-for-letter Japanese readings',()=>{
  for(const base of ['e','de','ge','he','zhe']){const row=guide(base);assert.equal(row.phoneticFinal,'e');has(row,'mouth-open');has(row,'lip-flat');assert.doesNotMatch(row.ipa,/o$/u);}
  assert.equal(guide('ian').kana,'イェン〔前〕');assert.equal(guide('yan').phoneticFinal,'ian');
  assert.equal(guide('iang').kana,'イァン〔奥〕');
  for(const [base,final] of [['liu','iou'],['gui','uei'],['dun','uen']])assert.equal(guide(base).phoneticFinal,final);
  assert.notEqual(visibleSignature(guide('eng')),visibleSignature(guide('ong')));
  assert.equal(guide('er4').kana,'ア↷');assert.equal(guide('er2').kana,'ウ↷');
});

test('Unicode, keyboard ü aliases and input objects return the same cue without mutable-state leakage',()=>{
  const forms=['nǚ','nu\u0308\u030c','nv3','nu:3',{base:'nü',tone:3},{pinyin:'nǚ'},{spelling:'nv',tone:3}];
  const first=guide(forms[0]);for(const input of forms){const row=guide(input);assert.equal(row.base,'nü');assert.equal(row.tone,3);assert.equal(row.signature,first.signature);}
  const original=guide('ma1');const changed=guide('ma1');changed.badges[0].label='changed';changed.sourceIds.push('changed');changed.review.humanListening=true;
  assert.deepEqual(guide('ma1'),original);
  has(guide('ma5'),'neutral');has(guide('ma0'),'neutral');without(guide('ma1'),'neutral');
  for(const input of ['constructor','__proto__','unknown','nǚ4','ma6','r','shir',null,{},['ma1']])assert.equal(guide(input),null,String(input));
});

test('erhua cues stay in one syllable and do not retain deleted nasal/glide endings',()=>{
  for(const [base,course,kana] of [['nar','na','ナ↷'],['huir','hui','フゥ↷'],['wanr','wan','ワ↷']]){
    const row=guide({base,tone:3,erhua:true,courseBase:course});assert.ok(row);assert.equal(row.erhua,true);assert.equal(row.coda,null);assert.equal(row.courseBase,course);assert.equal(row.kana,kana);
    has(row,'tail-curl');without(row,'nasal-n');without(row,'nasal-ng');assert.doesNotMatch(row.kana,/ル$/u);
  }
  assert.equal(guide('na3r').signature,guide('nar3').signature);
  const daughter=wordGuide([{base:'nü',tone:3},{base:'er',tone:2}]);assert.equal(daughter.valid,true);assert.equal(daughter.syllables.length,2);assert.equal(daughter.syllables[1].erhua,false);
});

test('all 1002 linked word cards retain every syllable and light tone in basic and connected reading guides',()=>{
  assert.equal(PINYIN_LINKED_WORDS.length,1002);let neutralCount=0,erhuaCount=0;
  for(const word of PINYIN_LINKED_WORDS)for(const key of ['dictionarySegments','surfaceSegments']){
    const input=word[key],snapshot=JSON.stringify(input),result=wordGuide(input);assert.equal(result.valid,true,word.id);assert.equal(result.syllables.length,input.length,word.id);
    for(const [index,segment] of input.entries()){
      const row=result.syllables[index];assert.equal(row.base,segment.base,word.id);assert.equal(row.tone,segment.tone,word.id);assert.ok(row.kana,word.id);
      if(segment.tone===5){has(row,'neutral');neutralCount++;}else without(row,'neutral');
      if(segment.erhua){assert.equal(row.erhua,true);erhuaCount++;}
    }
    assert.equal(JSON.stringify(input),snapshot);assert.equal(result.review.humanListening,false);assert.equal(result.review.exactNativeTranscription,false);
  }
  assert.ok(neutralCount>=204);assert.ok(erhuaCount>=6);
});

test('trusted textbook strings preserve explicit boundaries and unmarked neutral syllables',()=>{
  for(const text of ['māma','mā ma','ma1 ma5']){const row=wordGuide(text);assert.equal(row.valid,true,text);assert.deepEqual(row.syllables.map(s=>s.tone),[1,5],text);has(row.syllables[1],'neutral');}
  for(const [text,expected] of [['zěn me',[3,5]],['érzi',[2,5]]]){const row=wordGuide(text);assert.equal(row.valid,true,text);assert.deepEqual(row.syllables.map(s=>s.tone),expected,text);has(row.syllables[1],'neutral');}
  for(const text of ['nǐhǎo','ni3hao3','nǐ hǎo']){const row=wordGuide(text);assert.equal(row.valid,true,text);assert.deepEqual(row.syllables.map(s=>s.base),['ni','hao'],text);}
  assert.deepEqual(wordGuide('nǚ\'ér').syllables.map(s=>s.base),['nü','er']);
  assert.deepEqual(wordGuide('xī\'ān').syllables.map(s=>s.base),['xi','an']);
  assert.deepEqual(wordGuide('xīngān').syllables.map(s=>s.base),['xin','gan']);
  assert.deepEqual(wordGuide('xīng\'ān').syllables.map(s=>s.base),['xing','an']);
  const paired=wordGuide('yī huìr … yī huìr');assert.equal(paired.valid,true);assert.equal(paired.syllables.length,4);
  for(const text of ['not-a-pinyin-reading','constructor',null,[]])assert.equal(wordGuide(text).valid,false,String(text));
});

test('visible hint rendering keeps every articulation cue even in compact cards',()=>{
  for(const input of ['chuang4','jun1','nǚ3','ren2','ang1'])for(const compact of [false,true]){
    const row=guide(input),html=pinyinReadingHint(input,{compact});
    assert.ok(html.includes(row.kana),input);
    for(const badge of row.badges)assert.ok(html.includes(`>${badge.label}</span>`),`${input}: ${badge.id}`);
    assert.equal((html.match(/class="py-sound-badge"/g)||[]).length,row.badges.length,input);
  }
  const longest=PINYIN_LINKED_WORDS.find(word=>word.hanzi==='自动提款机');
  const value=wordGuide(longest.surfaceSegments),html=pinyinReadingHint(longest.surfaceSegments,{word:true,compact:true});
  assert.equal((html.match(/class="py-reading-unit"/g)||[]).length,5);
  assert.equal((html.match(/class="py-sound-badge"/g)||[]).length,value.syllables.reduce((sum,s)=>sum+s.badges.length,0));
  assert.equal(pinyinReadingHint('constructor'),'');assert.equal(pinyinReadingHint('<script>'),'');
});
