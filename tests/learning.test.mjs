import test from 'node:test';
import assert from 'node:assert/strict';
import {MODES,buildQuestion,buildTiles,normalizeKana,isCorrectAnswer,meaningsOverlap,isPlayableEntry} from '../src/learning.js';
import {VOCABULARY} from '../src/data/vocabulary.js';
const rows=[
 ['看',['読む','見る'],['よむ','みる'],'v','動作'],
 ['看见',['目に入る','見える'],['めにはいる','みえる'],'v','動作'],
 ['看到',['見かける','見える'],['みかける','みえる'],'v','動作'],
 ['见',['会う','出会う'],['あう','であう'],'v','動作'],
 ['见面',['会う','出会う'],['あう','であう'],'v','動作'],
 ['听',['聞く'],['きく'],'v','動作'],
 ['问',['聞く','質問する'],['きく','しつもんする'],'v','動作'],
 ['说',['話す'],['はなす'],'v','動作'],
 ['吃',['食べる'],['たべる'],'v','食事'],
 ['喝',['飲む'],['のむ'],'v','食事'],
 ['去',['行く'],['いく'],'v','移動'],
 ['来',['来る'],['くる'],'v','移動'],
 ['学',['学ぶ'],['まなぶ'],'v','学校'],
 ['写',['書く'],['かく'],'v','学校'],
 ['买',['買う'],['かう'],'v','買い物'],
 ['卖',['売る'],['うる'],'v','買い物'],
 ['购买',['購入する'],['こうにゅうする'],'v','買い物'],
 ['谢谢',['ありがとう'],['ありがとう'],'i','会話'],
 ['猫',['猫'],['ねこ'],'n','動物'],
 ['狗',['犬'],['いぬ'],'n','動物'],
 ['车',['車'],['くるま'],'n','移動'],
 ['书',['本'],['ほん'],'n','学校'],
 ['朋友',['友達'],['ともだち'],'n','人'],
];
const bank=rows.map(([hanzi,meanings,kanaAnswers,pos,category],i)=>({id:String(i),hanzi,meanings,kanaAnswers,pos,category,pinyin:'test',reviewStatus:'reviewed',semanticGroup:['买','购买'].includes(hanzi)?'buy':undefined}));
const seeded=()=>{let seed=789;return()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);};
test('all modes provide compatible prompts and canonical answer values',()=>{
 for(const mode of Object.keys(MODES)){
  const q=buildQuestion(bank[0],mode,bank,{random:seeded()});
  assert.equal(q.hanzi,'看');assert.equal(q.meaning,q.answer);assert.ok(isCorrectAnswer(q,q.answer));
  assert.equal(q.word,['ja-zh','assemble'].includes(mode)?'読む／見る':'看');
  assert.equal(q.choices.length,MODES[mode].kind==='choice'?4:0);
 }
});
test('synonymous and partly overlapping definitions never become incorrect alternatives',()=>{
 const rng=seeded();
 for(const target of bank)for(const mode of ['zh-ja','ja-zh'])for(let i=0;i<12;i++){
  const q=buildQuestion(target,mode,bank,{random:rng});assert.equal(new Set(q.choices).size,4);
  assert.equal(q.choiceWords.filter(choice=>choice.correct).length,1);
  for(const choice of q.choiceWords.filter(choice=>!choice.correct))assert.equal(meaningsOverlap(target,bank.find(word=>word.id===choice.id)),false);
 }
 assert.equal(meaningsOverlap(bank[1],bank[2]),true);
 assert.equal(meaningsOverlap(bank[14],bank[16]),true);
});
test('repeated questions change distractor sets and randomize correct positions',()=>{
 const rng=seeded(),sets=new Set(),positions=new Set();let previous=[];
 for(let i=0;i<60;i++){
  const q=buildQuestion(bank[0],'zh-ja',bank,{random:rng,previousChoices:previous});
  const signature=[...q.choices].sort().join('|');assert.notEqual(signature,[...previous].sort().join('|'));
  sets.add(signature);positions.add(q.choices.indexOf(q.answer));previous=q.choices;
 }
 assert.ok(sets.size>20);assert.equal(positions.size,4);
});
test('same-part-of-speech alternatives are used whenever three are available',()=>{
 for(const target of bank.filter(word=>word.pos!=='i')){
  const q=buildQuestion(target,'ja-zh',bank,{random:seeded()});
  for(const item of q.choiceWords)assert.equal(bank.find(word=>word.id===item.id).pos,target.pos);
 }
});
test('assembly includes all needed characters and allows reusing the same tile',()=>{
 const entry=bank.find(word=>word.hanzi==='谢谢'),q=buildQuestion(entry,'assemble',bank,{random:seeded()});
 assert.equal(q.tiles.length,20);assert.equal(new Set(q.tiles).size,20);assert.equal(q.tiles.filter(char=>char==='谢').length,1);
 assert.equal(isCorrectAnswer(q,'谢谢'),true);assert.equal(isCorrectAnswer(q,'谢'),false);assert.equal(isCorrectAnswer(q,'謝謝'),false);
 assert.equal(isCorrectAnswer(q,'谢 谢'),true);
 for(const word of bank)for(const char of word.hanzi)assert.ok(buildTiles(word,bank).includes(char));
});
test('kana accepts any explicitly registered meaning, not arbitrary paraphrases',()=>{
 const q=buildQuestion(bank[0],'kana',bank);
 for(const answer of ['よむ','みる',' ヨム ','ﾐﾙ','よ む'])assert.equal(isCorrectAnswer(q,answer),true);
 for(const answer of ['',null,'読む','よみます','みえる','よむ。','かんしょうする'])assert.equal(isCorrectAnswer(q,answer),false);
 assert.equal(normalizeKana('ﾍﾞﾝｷｮｳ ｽﾙ'),'べんきょうする');
});
test('paired phrases assemble meaningful Han characters rather than placeholder punctuation',()=>{
 const entry={id:'pair',hanzi:'因为…所以…',pinyin:'yīnwèi suǒyǐ',meanings:['だから'],kanaAnswers:['だから'],pos:'conjunction',reviewStatus:'reviewed'};
 const q=buildQuestion(entry,'assemble',bank);
 assert.equal(q.answer,'因为所以');assert.ok(q.tiles.every(tile=>/^\p{Script=Han}$/u.test(tile)));
 assert.equal(isCorrectAnswer(q,'因为所以'),true);assert.equal(isCorrectAnswer(q,'因为'),false);
});
test('draft items never appear as questions or distractors',()=>{
 const draft={...bank[0],id:'draft',hanzi:'未知',reviewStatus:'draft'};
 assert.equal(isPlayableEntry(draft),false);assert.throws(()=>buildQuestion(draft,'zh-ja',bank),RangeError);
 const q=buildQuestion(bank[0],'ja-zh',[...bank,draft]);assert.ok(!q.choices.includes('未知'));
 assert.throws(()=>buildQuestion(bank[0],'zh-ja',bank.slice(0,2)),/Not enough/);
});
test('Chinese loanwords retain required Latin letters in assembly tiles and grading',()=>{
 for(const hanzi of ['T恤','卡拉OK','IP电话']){
  const entry={...bank[0],id:hanzi,hanzi};const q=buildQuestion(entry,'assemble',bank);
  assert.equal(q.answer,hanzi);for(const char of hanzi)assert.ok(q.tiles.includes(char));assert.ok(isCorrectAnswer(q,hanzi));
  assert.equal(isCorrectAnswer(q,hanzi.replace(/[A-Z]/g,'')),false);
 }
});
const senseRandom=(index,count)=>{let first=true;return()=>{if(first){first=false;return(index+.25)/count;}return .73;};};
test('polyphonic prompts, answer labels, pronunciation and source stay in the same sense',()=>{
 for(const hanzi of ['干','还']) {
  const entry=VOCABULARY.find(word=>word.hanzi===hanzi);assert.equal(entry.senses.length,2);
  for(const [index,sense] of entry.senses.entries())for(const mode of Object.keys(MODES)) {
   const q=buildQuestion(entry,mode,VOCABULARY,{random:senseRandom(index,entry.senses.length)});
   assert.equal(q.id,entry.id);assert.equal(q.senseId,sense.id);assert.equal(q.sourceEntryId,sense.sourceIds?.[0]??sense.id);assert.equal(q.pinyin,sense.pinyin);
   assert.equal(q.expectedPinyin,sense.expectedPinyin||sense.pinyin);assert.equal(q.pos,sense.pos);
   assert.deepEqual(q.meanings,sense.meanings);assert.deepEqual(q.source,sense.source);
   if(mode==='ja-zh'||mode==='assemble')assert.equal(q.word,sense.meanings.join('／'));
   if(mode==='zh-ja')assert.equal(q.answer,sense.meanings[0]);
   if(q.choiceWords.length){const correct=q.choiceWords.find(choice=>choice.correct);assert.equal(correct.pinyin,q.pinyin);assert.equal(correct.expectedPinyin,q.expectedPinyin);}
  }
 }
});
test('distractor filtering excludes meanings from every sense including inactive readings',()=>{
 const entry=VOCABULARY.find(word=>word.hanzi==='干');
 const inactiveAlias={id:'dry-alias',hanzi:'干燥',pinyin:'gānzào',meanings:['乾いている'],kanaAnswers:['かわいている'],pos:'verb',category:'日常生活',reviewStatus:'reviewed'};
 for(const mode of ['zh-ja','ja-zh']) {
  const q=buildQuestion(entry,mode,[...bank,entry,inactiveAlias],{random:senseRandom(0,2)});
  assert.equal(q.pinyin,'gàn');assert.ok(!q.choiceWords.some(choice=>choice.id==='dry-alias'));
 }
});
test('kana separates huán and hái while exposing the whole-word answer union for review',()=>{
 const entry=VOCABULARY.find(word=>word.hanzi==='还');
 const q=buildQuestion(entry,'kana',VOCABULARY,{random:senseRandom(0,2)});
 assert.equal(q.pinyin,'huán');assert.equal(q.answer,'かえす');
 assert.equal(isCorrectAnswer(q,'かえす'),true);
 for(const answer of ['まだ','やはり'])assert.equal(isCorrectAnswer(q,answer),false);
 assert.deepEqual(new Set(q.allKanaAnswers),new Set(['かえす','まだ','やはり']));
 assert.equal(isCorrectAnswer(q,'へんきゃくする'),false);
 const other=buildQuestion(entry,'kana',VOCABULARY,{random:senseRandom(1,2)});
 assert.equal(other.pinyin,'hái');assert.equal(isCorrectAnswer(other,'かえす'),false);
 for(const answer of ['まだ','やはり'])assert.equal(isCorrectAnswer(other,answer),true);
});
test('kana never grades the dry meaning as correct for gàn or the do meaning for gān',()=>{
 const source=VOCABULARY.find(word=>word.hanzi==='干');
 const fixture={...source,senses:[
  {...source.senses[0],pinyin:'gàn',meanings:['する'],kanaAnswers:['する']},
  {...source.senses[1],pinyin:'gān',meanings:['乾く'],kanaAnswers:['かわく']},
 ]};
 const doQuestion=buildQuestion(fixture,'kana',bank,{random:senseRandom(0,2)});
 assert.equal(isCorrectAnswer(doQuestion,'する'),true);assert.equal(isCorrectAnswer(doQuestion,'かわく'),false);
 const dryQuestion=buildQuestion(fixture,'kana',bank,{random:senseRandom(1,2)});
 assert.equal(isCorrectAnswer(dryQuestion,'かわく'),true);assert.equal(isCorrectAnswer(dryQuestion,'する'),false);
 for(const [index,sense] of source.senses.entries()){
  const q=buildQuestion(source,'kana',VOCABULARY,{random:senseRandom(index,2)});
  for(const answer of sense.kanaAnswers)assert.equal(isCorrectAnswer(q,answer),true);
  for(const answer of source.senses[1-index].kanaAnswers)assert.equal(isCorrectAnswer(q,answer),false);
 }
});
test('same-reading senses share every registered kana answer including zài meanings',()=>{
 const source=VOCABULARY.find(word=>word.hanzi==='在');
 const fixture={...source,senses:[
  {...source,pinyin:'zài',meanings:['いる'],kanaAnswers:['いる']},
  {...source,pinyin:' zài ',meanings:['ある'],kanaAnswers:['ある']},
 ]};
 for(let index=0;index<2;index++){
  const q=buildQuestion(fixture,'kana',bank,{random:senseRandom(index,2)});
  assert.equal(isCorrectAnswer(q,'いる'),true);assert.equal(isCorrectAnswer(q,'ある'),true);
  assert.equal(isCorrectAnswer(q,'そんざいする'),false);
 }
 const q=buildQuestion(source,'kana',VOCABULARY);
 assert.equal(isCorrectAnswer(q,'いる'),true);assert.equal(isCorrectAnswer(q,'ある'),true);
});
test('unreviewed senses cannot leak answer meanings through a top-level union',()=>{
 const entry={...bank[0],meanings:['読む','未確認'],kanaAnswers:['よむ','みかくにん'],senses:[
  {...bank[0],meanings:['読む'],kanaAnswers:['よむ']},
  {...bank[0],id:'draft-sense',meanings:['未確認'],kanaAnswers:['みかくにん'],reviewStatus:'draft'},
 ]};
 const q=buildQuestion(entry,'kana',bank);
 assert.deepEqual(q.allMeanings,['読む']);assert.deepEqual(q.kanaAnswers,['よむ']);
 assert.equal(isCorrectAnswer(q,'みかくにん'),false);
});
