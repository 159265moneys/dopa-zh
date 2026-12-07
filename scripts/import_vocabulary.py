"""Build playable corpus only from reviewed lists; retain source evidence separately."""
import json
import re
from pathlib import Path
from pypinyin import lazy_pinyin, Style
from pykakasi import kakasi
from opencc import OpenCC

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/'data';RUNTIME=ROOT/'src/data';RUNTIME.mkdir(parents=True,exist_ok=True)
cc=OpenCC('t2s');reading=kakasi()
inventory={r['file']:r for r in json.loads((ROOT/'音声解析/inventory.json').read_text())}
transcripts={}
for f in (ROOT/'音声解析/full').glob('*.json'):
    if re.fullmatch(r'\d{3}-(auto|zh)\.json',f.name):transcripts[f.stem]=json.loads(f.read_text())

def atomic(path,value):
    temp=path.with_suffix(path.suffix+'.tmp');temp.write_text(value);temp.replace(path)

def han_only(text):return ''.join(re.findall(r'[\u3400-\u9fff]',cc.convert(text)))
def kana(text):
    if text in MEANING_KANA:return MEANING_KANA[text]
    result=''.join(t['hira'] for t in reading.convert(text))
    return re.sub(r'[^\u3041-\u3096ー]','',result)

MEANING_KANA={
 '開ける':'あける','触る':'さわる','入ってくる':'はいってくる','入って行く':'はいっていく',
 'ご飯を作る':'ごはんをつくる','手に入る':'てにはいる','ご飯を食べる':'ごはんをたべる',
 '小さい':'ちいさい','細い':'ほそい','その通り':'そのとおり','お腹がすく':'おなかがすく',
 '年を取っている':'としをとっている','辛い':'からい','相次いで':'あいついで','して間もない':'してまもない',
 '人や物を数える':'ひとやものをかぞえる','瓶に入った物を数える':'びんにはいったものをかぞえる',
 '人を丁寧に数える':'ひとをていねいにかぞえる','皿に盛った物を数える':'さらにもったものをかぞえる',
 '茶碗に盛った物を数える':'ちゃわんにもったものをかぞえる','塊を数える':'かたまりをかぞえる',
 '箱に入った物を数える':'はこにはいったものをかぞえる',
}

PINYIN={
 '觉得':'jué de','明白':'míng bai','睡觉':'shuì jiào','收拾':'shōu shi','认识':'rèn shi','商量':'shāng liang',
 '休息':'xiū xi','衣服':'yī fu','便宜':'pián yi','干净':'gān jìng','漂亮':'piào liang','暖和':'nuǎn huo',
 '买东西':'mǎi dōng xi','喜欢':'xǐ huan','打扮':'dǎ ban','热闹':'rè nao','老实':'lǎo shi','谦虚':'qiān xu','勤快':'qín kuai',
 '得':'děi','谁':'shéi','什么':'shén me','哪儿':'nǎr','哪个':'nǎ ge','怎么':'zěn me','怎么样':'zěn me yàng',
 '多少':'duō shao','什么时候':'shén me shí hou','多长时间':'duō cháng shí jiān','一会儿…一会儿…':'yí huìr … yí huìr …',
 '好玩':'hǎo wán','好好':'hǎo hāo','亲自':'qīn zì','为了':'wèi le',
 '因为…所以…':'yīn wèi … suǒ yǐ …','虽然…但是…':'suī rán … dàn shì …','不但…而且…':'bú dàn … ér qiě …',
 '就是…也…':'jiù shì … yě …','只要…就…':'zhǐ yào … jiù …','只有…才…':'zhǐ yǒu … cái …',
 '如果…就…':'rú guǒ … jiù …','既然…就…':'jì rán … jiù …','即使…也…':'jí shǐ … yě …',
 '连…都…':'lián … dōu …','从…到…':'cóng … dào …',
 '咳嗽':'ké sou','还给':'huán gěi','教':'jiāo','穿':'chuān','削':'xiāo','切':'qiē','借给':'jiè gěi',
}
POLYPHONIC={'看','还','干','长','重','教','得','着','行','薄','好','少','倒','空','种','便','为','会','数','地','了','乐','处','觉','更','没','省','只','给','都','几','中','血','角','单','朝','系','曾','参','和'}
KANA_OVERRIDES={'姓':['みょうじ'],'叫':['なまえ'],'多大':['なんさい'],'一会儿…一会儿…':['したりしたりする'],
 '因为…所以…':['だから'],'虽然…但是…':['しかし','けれども'],'不但…而且…':['だけでなく'],
 '就是…也…':['たとえでも','かりにでも'],'只要…就…':['さえすれば'],'只有…才…':['であってこそ'],
 '如果…就…':['もしなら'],'既然…就…':['であるいじょう'],'即使…也…':['たとえでも'],
 '被':['にされる','からされる'],'从…到…':['からまで'],'连…都…':['でさえ']}
SOURCE_OVERRIDES={(11,'打雷'):(37.9,39.5),(7,'生活'):(3.4,5.1),(16,'渴'):(59.12,60.02),(27,'盒'):(153.74,154.34),(30,'从…到…'):(77.92,80.0),(7,'预订'):(331.7,333.4)}
PENDING={}
SEMANTIC_SETS=[
 ('breakfast','早饭 早餐'),('lunch','午饭 午餐'),('dinner','晚饭 晚餐'),
 ('computer','电脑 计算机'),('mobile-phone','手机 移动电话'),('internet','因特网 互联网'),
 ('hotel','饭店 旅馆 宾馆 酒店'),('department-store','百货商店 百货公司 商场'),
 ('bicycle','自行车 单车'),('bus','公共汽车 公交车 巴士'),('taxi','出租车 的士'),
 ('father','爸爸 父亲'),('mother','妈妈 母亲'),('child','孩子 小孩'),
 ('boy','男孩 男孩子'),('girl','女孩 女孩子'),('young-person','年轻人 青年'),
 ('paternal-grandfather','爷爷 祖父'),('paternal-grandmother','奶奶 祖母'),
 ('wife','妻子 太太'),('husband','丈夫 先生'),
 ('easy','容易 简单'),('beautiful','好看 漂亮 美丽'),('happy','高兴 开心'),
 ('pleasant','快乐 愉快'),('again','又 再'),('immediately','马上 立刻'),('travel','旅游 旅行'),
 ('here','这儿 这里'),('there','那儿 那里'),('where','哪儿 哪里'),('inside','里 里面'),('outside','外 外面'),
 ('future','将来 未来'),('previously','以前 从前'),('recently','最近 近来'),
]
SEMANTIC_GROUPS={h:group for group,words in SEMANTIC_SETS for h in words.split()}

def evidence(track,hanzi):
    name=f'{track:03}.mp3';needle=han_only(hanzi)
    if (track,hanzi) in SOURCE_OVERRIDES:
        start,end=SOURCE_OVERRIDES[(track,hanzi)];return {'track':name,'start':start,'end':end,'evidence':'reviewed-audio-alignment'}
    results=[]
    for mode in ['zh','auto']:
        doc=transcripts.get(f'{track:03}-{mode}',{})
        for s in doc.get('segments',[]):
            clean=han_only(s['text'])
            if clean==needle:results.append((0,s['start'],s['end'],mode))
            for i,w in enumerate(s.get('words',[])):
                token=''
                for end in range(i,min(i+len(needle)+3,len(s['words']))):
                    token+=han_only(s['words'][end]['word'])
                    if token==needle:
                        duration=s['words'][end]['end']-w['start']
                        if duration>.12:results.append((1,w['start'],s['words'][end]['end'],mode))
                        break
                    if len(token)>len(needle):break
            if needle and needle in clean:results.append((2,s['start'],s['end'],mode))
    if results:
        quality,start,end,mode=min(results,key=lambda x:(x[0],x[1]));return {'track':name,'start':round(start,2),'end':round(end,2),'evidence':'asr-headword' if quality<2 else 'asr-context','pass':mode}
    return None

items=json.loads((DATA/'curated-pilot.json').read_text());queue=[]
for path in sorted(DATA.glob('curation-*.txt')):
    index=0
    for line in path.read_text().splitlines():
        line=line.strip()
        if not line:continue
        if line.startswith('# '):
            _,track,pos,category=line.split(' ',3);track=int(track);index=0;continue
        if line.startswith('#'):continue
        fields=line.split('|');hanzi=fields[0];meanings=fields[1].split('/');index+=1
        item={'id':f'book-{track:03}-{index:03}','hanzi':hanzi,'pinyin':PINYIN.get(hanzi,' '.join(lazy_pinyin(hanzi,style=Style.TONE))),
              'meanings':meanings,'kanaAnswers':KANA_OVERRIDES.get(hanzi,list(dict.fromkeys(kana(m) for m in meanings))),
              'pos':pos,'category':category,'source':evidence(track,hanzi),'reviewStatus':'reviewed'}
        if hanzi=='还':item['pinyin']='huán' if pos=='verb' else 'hái'
        if hanzi=='干':item['pinyin']='gàn' if pos=='verb' else 'gān'
        if hanzi=='长':item['pinyin']='cháng'
        if hanzi=='重':item['pinyin']='zhòng'
        if hanzi in POLYPHONIC:item.update({'speechRisk':'polyphonic-character','expectedPinyin':item['pinyin']})
        if '…' in hanzi:item['assemblyText']=han_only(hanzi)
        if len(fields)>2 and fields[2]:item['pinyin']=fields[2]
        if len(fields)>3 and fields[3]:item['kanaAnswers']=fields[3].split('/')
        if (track,hanzi)==(7,'预订'):
            item['source'].update({'originalSpellingVerified':False,'normalizationNote':'音声yùdìng＋予約するから、通常の中国語の標準形预订を採用。原書の预定/预订の字面は未照合。'})
        reason=PENDING.get((track,hanzi))
        if not item['source']:reason=reason or '二言語ASRで漢字見出しまたは例文への出現を確認できない。短区間再認識が必要。'
        if reason:
            item['reviewStatus']='needs-review';item['reviewReason']=reason;queue.append(item)
        else:items.append(item)

# Independently checked noun sections are reviewed by separate agents.
for path in sorted(DATA.glob('review-nouns-*.json')):
    review=json.loads(path.read_text())
    for item in review.get('reviewed',[]):
        item['reviewStatus']='reviewed';items.append(item)
    queue.extend(review.get('needsReview',[]))

for item in items:
    if item['hanzi'] in SEMANTIC_GROUPS:
        group=SEMANTIC_GROUPS[item['hanzi']];item.setdefault('semanticGroup',group)
        item['groups']=list(dict.fromkeys([*item.get('groups',[]),item['semanticGroup'],group]))
    if item['hanzi'] in POLYPHONIC:
        item.update({'speechRisk':'polyphonic-character','expectedPinyin':item['pinyin']})
    if '…' in item['hanzi']:item['assemblyText']=han_only(item['hanzi'])

assert len({x['id'] for x in items})==len(items),'Duplicate IDs'
assert all(x['pinyin'] and x['meanings'] and x['kanaAnswers'] and all(x['kanaAnswers']) for x in items),'Incomplete entry'
items.sort(key=lambda x:x['id'])
atomic(DATA/'reviewed-vocabulary.json',json.dumps(items,ensure_ascii=False,indent=2)+'\n')
atomic(DATA/'review-queue.json',json.dumps(queue,ensure_ascii=False,indent=2)+'\n')

# A printed headword is one vocabulary item. Keep every attested pronunciation/sense.
def unique(values):return list(dict.fromkeys(values))
groups={}
for item in items:groups.setdefault(item['hanzi'],[]).append(item)
words=[]
for hanzi,entries in groups.items():
    word=dict(entries[0]);sense_groups={}
    for entry in entries:
        key=(re.sub(r'\s','',entry['pinyin']),entry['pos'])
        sense_groups.setdefault(key,[]).append(entry)
    senses=[]
    for values in sense_groups.values():
        sense=dict(values[0]);sense['meanings']=unique(m for v in values for m in v['meanings']);sense['kanaAnswers']=unique(a for v in values for a in v['kanaAnswers'])
        sense['categories']=unique(v['category'] for v in values);sense['sources']=[v['source'] for v in values];sense['sourceIds']=[v['id'] for v in values];senses.append(sense)
    word['senses']=senses;word['meanings']=unique(m for e in entries for m in e['meanings']);word['kanaAnswers']=unique(a for e in entries for a in e['kanaAnswers'])
    word['pinyinVariants']=unique(s['pinyin'] for s in senses);word['posTags']=unique(e['pos'] for e in entries);word['categories']=unique(e['category'] for e in entries)
    word['sources']=[e['source'] for e in entries];word['sourceIds']=[e['id'] for e in entries]
    word['groups']=unique(g for e in entries for g in e.get('groups',[]))
    words.append(word)
atomic(DATA/'vocabulary.json',json.dumps(words,ensure_ascii=False,indent=2)+'\n')
atomic(DATA/'pronunciation-qa.json',json.dumps([
    {'id':w['id'],'hanzi':w['hanzi'],'expectedPinyin':w['pinyin'],'meanings':w['meanings'],'risk':w['speechRisk'],'webVoiceReviewed':False,'nativeVoiceReviewed':False}
    for w in items if w.get('speechRisk')
],ensure_ascii=False,indent=2)+'\n')
atomic(RUNTIME/'vocabulary.js','// Reviewed learning data. Original textbook recordings are not bundled.\nexport const VOCABULARY = '+json.dumps(words,ensure_ascii=False,indent=2)+';\n')
report={'reviewedEntries':len(items),'playableWords':len(words),'uniqueHanzi':len(words),'pronunciationUnits':len({(x['hanzi'],re.sub(r'\s','',x['pinyin'])) for x in items}),'senseCount':sum(len(w['senses']) for w in words),'basicChoiceQuestions':len(words)*2,'pendingEntries':len(queue),'targetWords':1000,'targetReached':len(words)>=1000,'allCandidatesResolved':not queue,'complete':len(words)>=1000 and not queue}
atomic(DATA/'corpus-report.json',json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps(report,ensure_ascii=False))
