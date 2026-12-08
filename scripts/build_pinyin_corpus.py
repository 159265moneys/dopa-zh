"""Build the Mandarin syllable course from explicitly attributed source data.

Run with Python 3.12 + numpy, soundfile and pypinyin; ffprobe must be on PATH.
The original vocabulary/speech assets are read-only. Downloads are kept in the
ignored 音声解析/pinyin-corpus directory. Shipped MP3/WAV bytes remain unchanged.
"""
from pathlib import Path
import argparse,concurrent.futures,csv,hashlib,json,re,shutil,struct,subprocess,urllib.request,urllib.parse,zipfile,gzip
from collections import Counter
import numpy as np
import soundfile as sf
from pypinyin.contrib.tone_convert import to_tone,to_tone3

ROOT=Path(__file__).resolve().parents[1]
CACHE=ROOT/'音声解析/pinyin-corpus'
OUT=ROOT/'assets/pinyin-speech'
AUDIO_COMMIT='f759a0f18f27690742957619e1248ed91e9b3f2c'
RAW='https://raw.githubusercontent.com/hugolpz/audio-cmn/'+AUDIO_COMMIT+'/'
SUBTLEX_URL='https://www.ugent.be/pp/experimentele-psychologie/en/research/documents/subtlexch/subtlexch131210.zip'
INVENTORY_COMMIT='30bf961f71bc9abb53c1dbf2fa5453dfa873ce37'
INVENTORY_URL='https://raw.githubusercontent.com/sitaoo/hanzi-pinyin/'+INVENTORY_COMMIT+'/20870-words.csv'
CEDICT_URL='https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz'
KNOWN_BAD={'san1','bang2','bang4','zhu2','zhu4'}
UPSTREAM_REPAIRED={'lo1','peng3','zang3'}
REPLACEMENT_SOURCES={
 'san1':{'originalURL':'https://upload.wikimedia.org/wikipedia/commons/9/96/Zh-s%C4%81n.ogg'},
 'bang4':{'originalURL':'https://upload.wikimedia.org/wikipedia/commons/2/26/Zh-b%C3%A0ng.ogg'},
 'zhu4':{'originalURL':'https://upload.wikimedia.org/wikipedia/commons/8/83/Zh-zh%C3%B9.ogg'},
 'zhu2':{'originalURL':'https://upload.wikimedia.org/wikipedia/commons/d/d6/LL-Q727694_%28cmn%29-Shangkuanlc-%E7%AB%B9.wav'},
}
# Selected lexical examples are checked against CC-CEDICT. These short Japanese
# meanings are hand-authored, not mechanically translated or inferred from kanji.
EXAMPLE_OVERRIDES='''ma2|麻|麻
ma3|马|馬
zhi1|知|知る
li3|里|中・内側
wei4|为|〜のために
shi4|是|〜である
you3|有|ある
zai4|在|いる
hao3|好|よい
ge4|个|個（物を数える）
dao4|到|着く
xiang3|想|思う
wo3|我|私
ma1|妈|母
ba1|八|八
na4|那|それ
de2|德|徳
ni3|你|あなた
yi1|一|一
le4|乐|楽しい
bu4|不|〜ない
ta1|他|彼
men2|门|扉
zhe4|这|これ
ren2|人|人
shen1|身|体
mei3|每|毎〜
zi3|子|子ども
qi1|七|七
shang4|上|上
si4|四|四
dian3|点|点
dan4|但|しかし
chu1|出|出る
jing3|警|警察
xin1|新|新しい
hou4|后|後ろ
er4|二|二
wu3|五|五
qian2|钱|お金
fu4|付|支払う
fa1|发|発送する
a1|啊|ああ
huo3|火|火
bao1|包|包む
ru2|如|〜のようだ
ming2|名|名前
zheng4|正|正しい
xu1|需|必要とする
yin1|音|音
zen3|怎|どのように
rang4|让|譲る
gong1|工|仕事
jue2|觉|感じる
ying2|赢|勝つ
suo3|所|場所
ci4|次|回数を数える
dong4|动|動く
cheng2|成|成る
gai1|该|〜すべきだ
bie2|别|別の
tong2|同|同じ
ran2|然|そのようだ
ti2|提|提げる
dang1|当|〜を務める
su4|素|飾り気がない
fei1|飞|飛ぶ
ban4|半|半分
bang1|帮|助ける
an4|按|押す
mian4|面|表面
nv3|女|女性
sha1|沙|砂
fan4|饭|ご飯
quan2|全|すべて
cuo4|错|間違っている
hu2|湖|湖
cha2|茶|お茶
gu3|古|古い
mu4|木|木
jiang1|江|大きな川
bing4|病|病気
nei4|内|内側
tan2|谈|話す
yue4|月|月
lu4|路|道
que4|却|しかし
chong2|虫|虫
ya1|鸭|アヒル
qiu2|球|球
mi3|米|米
ling2|零|ゼロ
qin2|琴|琴
te4|特|特別な
liu2|留|留まる
biao3|表|表
peng2|朋|友
feng1|风|風
luo4|落|落ちる
zong3|总|全体の
diao4|掉|落とす
qiang2|强|強い
hun1|婚|結婚
zu3|组|組
kong1|空|空っぽの
hang2|行|行列
 tu3|土|土
geng4|更|さらに
o2|哦|ああ
sui4|岁|歳
bo1|波|波
pai1|拍|たたく
pian4|片|薄い一枚
zhuang4|撞|ぶつかる
xuan3|选|選ぶ
lv4|绿|緑
wai4|外|外
pa4|怕|怖がる
san1|三|三
xiong2|熊|クマ
can1|餐|食事
zhun3|准|正確な
ze2|则|規則
yun2|云|雲
lun2|轮|車輪
pi2|皮|皮
sai4|赛|競争する
qiao2|桥|橋
shan1|山|山
xiu1|修|修理する
se4|色|色
kao4|靠|寄りかかる
chao1|超|超える
ka3|卡|カード
kuang2|狂|激しい
ken3|肯|進んで〜する
ri4|日|日
long2|龙|龍
xun2|寻|探す
lin2|林|林
po4|破|破れる
han3|喊|叫ぶ
guai4|怪|奇妙な
pin1|拼|組み合わせる
huang2|黄|黄色
wa1|挖|掘る
meng4|梦|夢
chuang2|床|ベッド
zhuan3|转|向きを変える
nao3|脑|脳
rong2|容|収容する
jun1|军|軍隊
mou3|某|ある〜
nin2|您|あなた（敬称）
pei4|配|組み合わせる
ha1|哈|はは（笑い声）
lang2|狼|オオカミ
lou2|楼|階
sa3|撒|まく
ceng2|曾|かつて
chan3|产|生産する
pu3|普|広く行き渡る
cun2|存|存在する
zhua1|抓|つかむ
ou3|偶|偶然の
chen2|沉|沈む
ce4|测|測る
ao2|熬|煮込む
za2|砸|たたき割る
en1|嗯|うーん（うなり声）
hei1|黑|黒
fou3|否|否定する
lie4|列|列
min2|民|人々
miao3|秒|秒
chun1|春|春
zan2|咱|私たち
nai3|奶|乳
zha2|炸|油で揚げる
cang2|藏|隠す
nu4|怒|怒り
tuan2|团|団体
juan3|卷|巻く
zhui1|追|追う
niang2|娘|母
gua1|瓜|ウリ
kang4|抗|抵抗する
luan4|乱|乱れる
lia3|俩|二人・二つ
rou4|肉|肉
zhuo1|桌|机
gun3|滚|転がる
rui4|瑞|めでたい
zang1|脏|汚い
nuo2|挪|移す
rao4|绕|回り道をする
shuai1|摔|転ぶ
shun4|顺|順調な
sen1|森|木が密生した
hong2|红|赤
qun2|群|群れ
kun3|捆|束ねる
tie1|贴|貼る
zun1|尊|尊敬する
cui1|催|せかす
sou1|搜|捜す
zhuai4|拽|引っ張る
heng2|横|横
kuan3|款|金額
die2|蝶|チョウ
kui1|亏|損をする
sang1|桑|クワの木
nong4|弄|いじる
sao3|扫|掃く
bin1|宾|客
sun3|损|損なう
ruo4|弱|弱い
zeng1|增|増える
kuo4|阔|広い
chui1|吹|吹く
ning2|宁|穏やかな
mie4|灭|消す
shua3|耍|遊ぶ
ga1|嘎|ガー（鳴き声）
fo2|佛|仏
ca1|擦|拭く
zhai1|摘|摘む
kua3|垮|崩れる
beng4|蹦|跳ぶ
pen2|盆|たらい
zuan1|钻|穴をあける
qiong2|穷|貧しい
ruan3|软|柔らかい
tun1|吞|飲み込む
qia4|恰|ちょうど
lve4|略|省略する
ang2|昂|高く上げる
chai1|拆|取り壊す
nuan3|暖|暖かい
yo1|哟|おや
nie1|捏|つまむ
zei2|贼|泥棒
miu4|谬|誤り
chuo1|戳|突く
shai4|晒|日に干す
weng1|翁|老人
nve4|虐|虐げる
nang2|囊|袋
run4|润|潤う
cou4|凑|集める
keng1|坑|穴
shuan1|拴|つなぐ
pou1|剖|切り開く
pie1|撇|投げ捨てる
cuan4|窜|逃げ走る
nen4|嫩|若く柔らかい
chuai4|踹|足で蹴る
ei1|欸|おい（呼びかけ）
jiong3|窘|困り果てる
seng1|僧|僧侶
ne4|讷|口下手な
cen1|参|でこぼこな
 dia3|嗲|甘えた様子の
nou4|耨|草取りをする
chua1|欻|ガタン（衝突音）
den4|扽|ぐいと引く
eng1|鞥|馬の手綱
kei1|剋|叱る
nun2|黁|よい香りがする
zhei4|这|これ
'''
CREDITS=[
 {'id':'wei-gao','label':'三・住の音声','author':'Wei Gao and Vion Nicolas (2006), Shtooka','url':'https://commons.wikimedia.org/wiki/Category:Audio_files_from_Shtooka_Project_(Chinese)','license':'CC BY 2.0 France','licenseUrl':'https://creativecommons.org/licenses/by/2.0/fr/','changes':'OggをPCM24 WAVへ変換。速度・音高・音量・頭尾は変更なし。'},
 {'id':'chen-wang','label':'音節音声','author':'Chen Wang 王琛; Wang Chen, Hugo Lopez, Nicolas Vion (2013)','url':'https://github.com/hugolpz/audio-cmn','license':'CC BY-SA 3.0','licenseUrl':'https://creativecommons.org/licenses/by-sa/3.0/','changes':'原音ファイルのまま収録。元リポジトリの修正版は由来を記録。'},
 {'id':'yue-tan','label':'単語音声','author':'Yue Tan (2009), Shtooka / Université de Caen; Hugo Lopez','url':'https://github.com/hugolpz/audio-cmn','license':'CC BY-SA 3.0 US','licenseUrl':'https://creativecommons.org/licenses/by-sa/3.0/us/','changes':'単語例は上流96kbps MP3のまま。棒の原OggのみPCM24 WAVへ変換。速度・音高・頭尾は変更なし。'},
 {'id':'shangkuanlc','label':'竹の音声','author':'Shangkuanlc / Lingua Libre','url':'https://commons.wikimedia.org/wiki/File:LL-Q727694_(cmn)-Shangkuanlc-%E7%AB%B9.wav','license':'CC BY-SA 4.0','licenseUrl':'https://creativecommons.org/licenses/by-sa/4.0/','changes':'元WAVのRIFFサイズ欄のみ補正。音声PCMのbyteは変更なし。'},
 {'id':'cedict','label':'語例の読み照合','author':'CC-CEDICT contributors / MDBG','url':'https://www.mdbg.net/chinese/dictionary?page=cc-cedict','license':'CC BY-SA 4.0','licenseUrl':'https://creativecommons.org/licenses/by-sa/4.0/','changes':'代表字・読みの抽出、短い日本語訳の作成。'},
 {'id':'subtlex','label':'頻度順位','author':'Qing Cai and Marc Brysbaert (2010)','url':'https://www.ugent.be/pp/experimentele-psychologie/en/research/documents/subtlexch','license':'Publicly supplied frequency data; cite Cai & Brysbaert (2010)','licenseUrl':'https://doi.org/10.1371/journal.pone.0010729','changes':'語頻度を掲載先頭の読みへ一度ずつ割り当てて音節ごとに集約。'},
 {'id':'inventory','label':'音節索引','author':'SiMON / sitaoo (2026)','url':'https://github.com/sitaoo/hanzi-pinyin','license':'MIT','licenseUrl':'https://github.com/sitaoo/hanzi-pinyin/blob/main/LICENSE','changes':'410行の字音索引を照合し、通常音節の対象範囲を補正。'}]


def sha(data):return hashlib.sha256(data).hexdigest()
def fetch(url,path):
 if path.exists():return path
 path.parent.mkdir(parents=True,exist_ok=True)
 req=urllib.request.Request(url,headers={'User-Agent':'DopaChineseCorpus/1.0 (educational corpus preparation)'})
 with urllib.request.urlopen(req,timeout=45)as r:data=r.read()
 temp=path.with_suffix(path.suffix+'.partial');temp.write_bytes(data);temp.replace(path);return path

def prepare_sources():
 CACHE.mkdir(exist_ok=True,parents=True)
 fetch(SUBTLEX_URL,CACHE/'subtlexch.zip')
 if not(CACHE/'subtlexch.txt').exists():
  with zipfile.ZipFile(CACHE/'subtlexch.zip')as z:(CACHE/'subtlexch.txt').write_bytes(z.read(z.namelist()[0]))
 fetch(INVENTORY_URL,CACHE/'inventory-20870-words.csv')
 fetch('https://raw.githubusercontent.com/sitaoo/hanzi-pinyin/'+INVENTORY_COMMIT+'/LICENSE',CACHE/'inventory-LICENSE')
 fetch(CEDICT_URL,CACHE/'cedict.txt.gz')
 if not(CACHE/'cedict.txt').exists():(CACHE/'cedict.txt').write_bytes(gzip.decompress((CACHE/'cedict.txt.gz').read_bytes()))
 fetch(RAW+'README.md',CACHE/'audio-cmn-README.md')
 if(OUT/'audio-provenance.json').exists():
  records=json.loads((OUT/'audio-provenance.json').read_text())
  def retrieve_record(rec):
   path=fetch(rec['originalUrl'],CACHE/rec['sourceCachePath'])
   assert sha(path.read_bytes())==rec['originalSha256'],path
  with concurrent.futures.ThreadPoolExecutor(max_workers=6)as pool:list(pool.map(retrieve_record,records.values()))
 else:
  tree=json.loads(urllib.request.urlopen('https://api.github.com/repos/hugolpz/audio-cmn/git/trees/'+AUDIO_COMMIT+'?recursive=1').read())
  paths=[x['path']for x in tree['tree']if x['path'].startswith('64k/syllabs/')and x['path'].endswith('.mp3')]
  with concurrent.futures.ThreadPoolExecutor(max_workers=6)as pool:list(pool.map(lambda rel:fetch(RAW+rel,CACHE/'native'/rel.rsplit('/',1)[-1]),paths))
  for numbered,source in REPLACEMENT_SOURCES.items():
   filename=numbered+('-commons.wav'if numbered=='zhu2'else'-commons-source.ogg')
   fetch(source['originalURL'],CACHE/'replacements'/filename)


def inspect(path):
 fingerprint=sha(path.read_bytes());inspection_cache=CACHE/'media-inspection'/(fingerprint+'.json')
 if inspection_cache.exists():
  cached=json.loads(inspection_cache.read_text());cached['file']=path.name;return cached
 probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration:format_tags:stream=sample_rate,channels,bit_rate','-of','json',str(path)]))
 y,sr=sf.read(path);decoded=bool(np.isfinite(y).all());channels=1 if y.ndim==1 else y.shape[1]
 if y.ndim>1:y=y.mean(axis=1)
 peak=float(np.max(abs(y)));energy=float(np.sqrt(np.mean(y*y)));frame=max(1,int(sr*.01))
 rms=np.array([np.sqrt(np.mean(y[i:i+frame]**2))for i in range(0,len(y),frame)])
 active=rms>max(rms.max()*.03,.0005);ind=np.flatnonzero(active);clip=float(np.mean(abs(y)>.995));warnings=[]
 if not decoded:warnings.append('nonfinite-samples')
 if len(y)/sr<.25 or len(y)/sr>4:warnings.append('unusual-duration')
 if peak<.015 or energy<.003:warnings.append('low-amplitude')
 if clip>.002:warnings.append('clipped-samples')
 if len(ind)*.01<.12:warnings.append('very-short-active-sound')
 if len(ind)and ind[-1]==len(rms)-1 and rms[-1]>rms.max()*.1:warnings.append('active-at-file-end')
 if len(ind)and ind[0]==0 and rms[0]>rms.max()*.1:warnings.append('active-at-file-start')
 gap=longest=0
 for value in active[ind[0]:ind[-1]+1]if len(ind)else[]:gap=0 if value else gap+1;longest=max(gap,longest)
 if longest>=12:warnings.append('internal-silence-over-120ms')
 spectrum=abs(np.fft.rfft(y));fr=np.fft.rfftfreq(len(y),1/sr)
 result={'file':path.name,'sha256':sha(path.read_bytes()),'bytes':path.stat().st_size,'duration':len(y)/sr,'sampleRate':sr,'channels':channels,'decoded':decoded,
  'tags':probe.get('format',{}).get('tags',{}),'peak':peak,'rms':energy,'clippedFraction':clip,'activeSeconds':len(ind)*.01,
  'leadingSeconds':float(ind[0])*.01 if len(ind)else None,'trailingSeconds':(len(rms)-float(ind[-1])-1)*.01 if len(ind)else None,
  'longestInternalQuietSeconds':longest*.01,'highFrequencyEnergyFraction':float(np.sum(spectrum[fr>8000]**2)/max(1e-20,np.sum(spectrum**2))),'warnings':warnings}
 inspection_cache.parent.mkdir(exist_ok=True);inspection_cache.write_text(json.dumps(result,ensure_ascii=False));return result


def roman(value):return value.lower().replace('u:','v').replace('ü','v')
def base_id(value):return 'py-'+roman(value)
def split_written(base):
 for initial in ['zh','ch','sh','b','p','m','f','d','t','n','l','g','k','h','j','q','x','r','z','c','s','y','w']:
  if base.startswith(initial):return initial,base[len(initial):]
 return '',base

def source_data():
 original=[r[1]for r in csv.reader((CACHE/'inventory-20870-words.csv').read_text().splitlines())]
 # Scope is a practical full ordinary-syllable chart, not a claim that every
 # dialectal/interjection/erhua realization is one of these 410 entries.
 inventory=sorted((set(original)-{'n','fiao'})|{'eng','lo'})
 words=list(csv.DictReader((CACHE/'subtlexch.txt').read_text(encoding='utf-8-sig').splitlines(),delimiter='\t'))
 weights=Counter();char_counts={};used=ambiguous=0
 for row in words:
  count=int(row['WCount']);char_counts[row['Word']]=count
  if '/'in row['Pinyin']:ambiguous+=1
  for token in row['Pinyin'].split():
   first=roman(token.split('/')[0])
   if re.fullmatch('[a-zv]+[1-5]',first)and first[:-1]in inventory:weights[first[:-1]]+=count;used+=count
 lexicon=set()
 for line in (CACHE/'cedict.txt').read_text().splitlines():
  m=re.match(r'(\S+) (\S+) \[([^]]+)\] /(.*)/$',line)
  if m and len(m[2])==1:lexicon.add((m[2],roman(m[3])))
 raw=(ROOT/'src/data/vocabulary.js').read_text();vocabulary=json.loads(re.search(r'= (\[.*\]);',raw,re.S)[1]);examples={}
 for word in vocabulary:
  if len(word['hanzi'])!=1:continue
  for sense in word['senses']:
   numbered=roman(to_tone3(sense['pinyin'],neutral_tone_with_five=True))
   if re.fullmatch('[a-zv]+[1-4]',numbered)and (word['hanzi'],numbered)in lexicon:
    candidate={'hanzi':word['hanzi'],'meaning':sense['meanings'][0],'source':'existing-reviewed-vocabulary','dictionaryChecked':True}
    prior=examples.get(numbered)
    if not prior or char_counts.get(word['hanzi'],0)>char_counts.get(prior['hanzi'],0):examples[numbered]=candidate
 for line in EXAMPLE_OVERRIDES.strip().splitlines():
  n,h,j=line.strip().split('|');assert(h,n)in lexicon,(h,n)
  examples[n]={'hanzi':h,'meaning':j,'source':'curated-example','dictionaryChecked':True}
 for example in examples.values():example['wordFrequency']=char_counts.get(example['hanzi'],0)
 return inventory,original,weights,examples,{'rows':len(words),'ambiguousRows':ambiguous,'allocatedSyllableTokenCount':used,'sourceWordTokenCount':sum(int(r['WCount'])for r in words)}


def audio_record(audio_id,source_path,remote,provenance,manifest,audit,numbered=None,changed_from=None):
 converted=source_path.suffix=='.ogg'
 target=OUT/('rules'if audio_id.startswith('rule-')else'native')/(audio_id+('.wav' if converted else source_path.suffix))
 target.parent.mkdir(exist_ok=True,parents=True)
 pcm_error=0;header_repair=False
 if converted:
  pcm,rate=sf.read(source_path);sf.write(target,pcm,rate,subtype='PCM_24')
  back,back_rate=sf.read(target);assert back_rate==rate and back.shape==pcm.shape
  pcm_error=float(np.max(abs(back-pcm)));assert pcm_error<=2**-23+1e-12
 else:
  shutil.copyfile(source_path,target)
  raw=target.read_bytes()
  if source_path.suffix=='.wav' and raw[:4]==b'RIFF' and int.from_bytes(raw[4:8],'little')+8!=len(raw):
   before,rate=sf.read(source_path);target.write_bytes(raw[:4]+struct.pack('<I',len(raw)-8)+raw[8:]);after,after_rate=sf.read(target)
   assert rate==after_rate and np.array_equal(before,after);header_repair=True
 item=inspect(target);assert item['decoded']
 tags=item['tags'];label=tags.get('SWAC_TEXT','')
 tagged=bool(numbered and roman(label)==numbered)
 license_tag=tags.get('SWAC_COLL_LICENSE')
 if provenance=='chen-wang'and license_tag:
  assert license_tag=='CC-BY-SA-3.0',(target,license_tag)
  assert tagged or(numbered=='ju4'and label=='jv4'),(target,label,numbered)
 speech={'decoded':True,'sourceLabelChecked':tagged or (numbered=='ju4' and label=='jv4') or provenance!='chen-wang' or numbered in UPSTREAM_REPAIRED,
  'nativeRecorderDeclared':True,'humanListeningReviewed':False,'allPhonemesVerified':False,'acousticScreening':'completed','warnings':item['warnings']}
 credit=next(c for c in CREDITS if c['id']==provenance)
 rec={'src':'./'+str(target.relative_to(ROOT)),'duration':item['duration'],'provenanceId':provenance,'kind':'native-recording','originalUrl':remote,'sourceCommit':AUDIO_COMMIT if remote.startswith(RAW)else None,'sourceCachePath':str(source_path.relative_to(CACHE)),
  'license':credit['license'],'licenseUrl':credit['licenseUrl'],'author':credit['author'],'sha256':item['sha256'],'originalSha256':sha(source_path.read_bytes()),'bytes':item['bytes'],'unchangedBytes':not(converted or header_repair),'conversion':'Ogg Vorbis decoded to PCM24 WAV; no resampling/trimming/gain/pitch change'if converted else 'RIFF length field corrected; audio PCM bytes unchanged'if header_repair else None,'wavHeaderSizeRepair':header_repair,'pcmMaxAbsoluteError':pcm_error,
  'sourceLabel':label or numbered or audio_id,'licenseEvidence':'embedded SWAC_COLL_LICENSE=CC-BY-SA-3.0'if license_tag else 'upstream author/source license; see corpus provenance',
  'speechVerification':speech}
 if changed_from:rec['replacementFor']=changed_from
 manifest[audio_id]=rec;audit.append({'id':audio_id,**item});return rec


def make_rules(manifest,audit):
 entries=[('mama','妈妈','māma'),('women','我们','wǒmen'),('shenme','什么','shénme'),('biede','别的','biéde'),('weile','为了','wèile'),('bushi','不是','bú shì'),('shuiguo','水果','shuǐ guǒ'),('yigong','一共','yí gòng'),('yiding','一定','yí dìng'),('nver','女儿','nǚ ér'),('juzhu','居住','jū zhù'),('yu','雨','yǔ'),('liu','六','liù'),('shui','水','shuǐ'),('gui','贵','guì'),('dui','对','duì'),('lunchuan','轮船','lún chuán'),('xian','先','xiān'),('wanr','玩儿','wánr')]
 ex={}
 for key,hanzi,pinyin in entries:
  rel='96k/hsk/cmn-'+urllib.parse.quote(hanzi)+'.mp3';path=fetch(RAW+rel,CACHE/'rules'/('96k-'+hanzi+'.mp3'));aid='rule-'+key
  rec=audio_record(aid,path,RAW+rel,'yue-tan',manifest,audit)
  ex[key]={'hanzi':hanzi,'pinyin':pinyin,'audioId':aid,'audioAvailable':True,'speechVerification':rec['speechVerification']}
 return [
  {'id':'tones','title':'四声','stageId':1,'before':'mā　má　mǎ　mà','after':'1　2　3　4','examples':[{'hanzi':h,'pinyin':p,'audioId':'py-ma-'+str(t),'audioAvailable':True,'speechVerification':manifest['py-ma-'+str(t)]['speechVerification']}for t,h,p in [(1,'妈','mā'),(2,'麻','má'),(3,'马','mǎ'),(4,'骂','mà')]],'kind':'tone-contours'},
  {'id':'neutral','title':'軽声','stageId':1,'before':'mā + ma','after':'māma','examples':[ex['mama']],'kind':'neutral-tone'},
  {'id':'neutral-words','title':'軽声の語','stageId':1,'before':'de　le　men　me','after':'的　了　们　么','examples':[ex['biede'],ex['weile'],ex['women'],ex['shenme']],'kind':'neutral-tone'},
  {'id':'third-tone','title':'三声の連続','stageId':2,'before':'shuǐ + guǒ','after':'shuí guǒ','examples':[ex['shuiguo']],'kind':'tone-sandhi','lexicalTones':[3,3],'surfaceTones':[2,3]},
  {'id':'bu-tone','title':'不の声調','stageId':2,'before':'bù + shì','after':'bú shì','examples':[ex['bushi']],'kind':'tone-sandhi','lexicalTones':[4,4],'surfaceTones':[2,4]},
  {'id':'yi-tone','title':'一の声調','stageId':3,'before':'yī + gòng','after':'yí gòng','examples':[ex['yigong'],ex['yiding']],'kind':'tone-sandhi','lexicalTones':[1,4],'surfaceTones':[2,4]},
  {'id':'i-sounds','title':'iの音','stageId':3,'before':'jī　zī　zhī','after':'ji　zi　zhi','examples':[{'hanzi':h,'pinyin':p,'audioId':aid,'audioAvailable':True,'speechVerification':manifest[aid]['speechVerification']}for h,p,aid in [('鸡','jī','py-ji-1'),('资','zī','py-zi-1'),('知','zhī','py-zhi-1')]],'kind':'sound-contrast'},
  {'id':'umlaut','title':'u・ü','stageId':3,'before':'n + ü → nü','after':'j + ü → ju','examples':[ex['nver'],ex['juzhu']],'kind':'spelling'},
  {'id':'yw','title':'y・w','stageId':4,'before':'i → yi　u → wu','after':'ü → yu','examples':[ex['yu']],'kind':'spelling'},
  {'id':'short-finals','title':'iu・ui・un','stageId':4,'before':'iou　uei　uen','after':'iu　ui　un','examples':[ex['liu'],ex['shui'],ex['lunchuan']],'kind':'spelling'},
  {'id':'tone-mark','title':'声調の位置','stageId':4,'before':'liu + 4　gui + 4','after':'liù　guì','examples':[ex['liu'],ex['gui']],'kind':'spelling'},
  {'id':'erhua','title':'儿化','stageId':6,'before':'wán + r','after':'wánr','examples':[ex['wanr']],'kind':'erhua'},
  {'id':'boundary','title':'音節の区切り','stageId':5,'before':"xi'an ≠ xian",'after':"xī'ān ≠ xiān",'examples':[ex['xian']],'kind':'syllable-boundary'}]


def main():
 parser=argparse.ArgumentParser();parser.add_argument('--prepare',action='store_true');args=parser.parse_args()
 if args.prepare:prepare_sources()
 OUT.mkdir(exist_ok=True,parents=True)
 inventory,original,weights,examples,freqinfo=source_data();ranked=sorted(inventory,key=lambda b:(-weights[b],b));manifest={};audit=[];items=[];syllables=[];missing=[]
 replacement_dir=CACHE/'replacements'
 replacements={'san1':('san1-commons-source.ogg','三','wei-gao'),'bang4':('bang4-commons-source.ogg','棒','yue-tan'),'zhu4':('zhu4-commons-source.ogg','住','wei-gao'),'zhu2':('zhu2-commons.wav','竹','shangkuanlc')}
 replacement_meta=REPLACEMENT_SOURCES
 for index,base in enumerate(ranked):
  sid=base_id(base);stage_id=min(20,index*20//len(ranked)+1);display=base.replace('v','ü');initial,final=split_written(display);variants=[]
  for tone in range(1,5):
   numbered=base+str(tone);aid=sid+'-'+str(tone);source_numbered='jv4'if numbered=='ju4'else numbered
   path=CACHE/'native'/('cmn-'+source_numbered+'.mp3');rec=None;reason=None
   if numbered in replacements:
    filename,char,provenance=replacements[numbered];path=replacement_dir/filename
    if path.exists():
     remote=replacement_meta[numbered]['originalURL']
     rec=audio_record(aid,path,remote,provenance,manifest,audit,numbered,changed_from=RAW+'64k/syllabs/cmn-'+numbered+'.mp3')
    else:reason='replacement-not-yet-available'
   elif numbered in KNOWN_BAD:reason='upstream-audio-issue-7'
   elif path.exists():rec=audio_record(aid,path,RAW+'64k/syllabs/'+path.name,'chen-wang',manifest,audit,numbered)
   elif numbered=='yo1':
    path=fetch(RAW+'96k/hsk/cmn-'+urllib.parse.quote('哟')+'.mp3',CACHE/'rules'/'96k-哟.mp3');rec=audio_record(aid,path,RAW+'96k/hsk/cmn-'+urllib.parse.quote('哟')+'.mp3','yue-tan',manifest,audit,numbered)
   else:reason='no-original-recording'
   # Unattested unavailable tones (yo2..4) are not fabricated as learning items.
   if not rec and (reason=='no-original-recording' or numbered=='bang2'):continue
   example=examples.get(numbered,{})
   item={'id':aid,'syllableId':sid,'base':display,'rank':index+1,'stageId':stage_id,'tone':tone,'pinyin':to_tone(numbered),'marked':to_tone(numbered),'numbered':numbered,
    'hanzi':example.get('hanzi',''),'meaning':example.get('meaning',''),'readingEligible':bool(example),'requiredDirections':['reading','listening']if example else['listening'],
    'audioId':aid if rec else None,'audioAvailable':bool(rec),'enabled':bool(rec),'audio':{'src':rec['src'],'duration':rec['duration'],'provenanceId':rec['provenanceId']}if rec else None,
    'speechVerification':rec['speechVerification']if rec else{'decoded':False,'sourceLabelChecked':False,'nativeRecorderDeclared':False,'humanListeningReviewed':False,'allPhonemesVerified':False,'acousticScreening':'held'},
    'sourceReading':numbered if example else None,'exampleSource':{'dictionary':'CC-CEDICT','entryKey':example.get('hanzi','')+'|'+numbered,'numbered':numbered,'release':'2026-12-07','url':'https://www.mdbg.net/chinese/dictionary?page=cc-cedict'} if example else None,
    'lexicalExampleVerification':{'dictionaryChecked':bool(example),'source':example.get('source'),'humanLinguistReviewed':False}}
   if reason:item['holdReason']=reason;missing.append({'id':aid,'base':display,'tone':tone,'reason':reason})
   variants.append(item);items.append(item)
  preferred=max(variants,key=lambda v:examples.get(v['numbered'],{}).get('wordFrequency',-1))
  primary={'wo':'wo3','ni':'ni3','ta':'ta1','yi':'yi1','bu':'bu4','shi':'shi4','you':'you3','zai':'zai4','ren':'ren2','hao':'hao3','ma':'ma1','ge':'ge4','men':'men2','zhe':'zhe4','dao':'dao4','xiang':'xiang3','ba':'ba1','zhi':'zhi1','li':'li3','wei':'wei4'}.get(base)
  if primary:preferred=next(v for v in variants if v['numbered']==primary)
  syllables.append({'id':sid,'base':display,'primaryItemId':preferred['id'],'rank':index+1,'stageId':stage_id,'initial':initial,'final':final,'writtenInitial':initial,'writtenFinal':final,
   'frequency':{'weight':weights[base],'source':'subtlex','unit':'estimated-syllable-tokens'},'variants':variants})
 stages=[{'id':i,'label':f'STAGE {i:02}','syllableIds':[s['id']for s in syllables if s['stageId']==i]}for i in range(1,21)]
 rules=make_rules(manifest,audit)
 meta={'version':1,'schemaVersion':1,'stageCount':20,'created':'2026-12-08','syllableCount':len(syllables),'itemCount':len(items),'availableItemCount':sum(i['audioAvailable']for i in items),'readingItemCount':sum(i['readingEligible']for i in items),'audioCount':len(manifest),'nativeAudioCount':len(manifest),'syntheticAudioCount':0,
  'inventorySource':{'id':'inventory','url':INVENTORY_URL,'commit':INVENTORY_COMMIT,'sha256':sha((CACHE/'inventory-20870-words.csv').read_bytes()),'originalCount':len(original),'originalInventory':original,'inventory':inventory,'added':['eng','lo'],'excluded':[{'base':'n','reason':'syllabic nasal, outside ordinary onset/final chart'},{'base':'fiao','reason':'dialectal contraction, outside ordinary Mandarin chart'}],
   'scope':'Ordinary Mandarin syllables; standalone syllabic nasals m/n/ng/hm/hng, ê interjections, dialectal forms and productive erhua are supplementary rather than missing regular onset/final combinations. No four-tone lexical completeness is asserted.'},
  'frequencySource':{'id':'subtlex','url':SUBTLEX_URL,'version':'SUBTLEX_CH_131210_CE','sha256':sha((CACHE/'subtlexch.txt').read_bytes()),'corpus':'SUBTLEX-CH film/TV subtitles','method':'Sum WCount once per syllable token using first listed pronunciation in the supplied word-level pinyin. Alternative readings do not each receive full word frequency. This is a reproducible syllable-frequency estimate, not observed spoken pronunciation counts.','tieBreak':'ascending ASCII base spelling','missingFrequencyWeight':0,**freqinfo},
  'dictionarySource':{'url':CEDICT_URL,'date':'2026-12-07','sha256':sha((CACHE/'cedict.txt').read_bytes()),'license':'CC BY-SA 4.0'},
  'credits':CREDITS,'audioSources':[c for c in CREDITS if c['id']in['chen-wang','yue-tan','shangkuanlc','wei-gao']],
  'verification':{'allFilesDecode':all(r['decoded']for r in audit),'unchangedSourceBytes':all(r['unchangedBytes']for r in manifest.values()),'pcmOnlyConversions':sum(bool(r['conversion']and r['conversion'].startswith('Ogg'))for r in manifest.values()),'wavHeaderRepairs':sum(r['wavHeaderSizeRepair']for r in manifest.values()),'noAudioTrimmingOrPitchChanges':True,'humanListeningAllFiles':False,'nativeSpeakerReview':False,'fullPhoneticAccuracyCertified':False,'knownUpstreamIssue':'https://github.com/hugolpz/audio-cmn/issues/7','heldItems':missing,'acousticWarnings':sum(bool(r['warnings'])for r in audit),'status':'machine-screened-with-declared-limits'},
  'excludedToneVariants':[{ 'base':'yo','tone':tone,'reason':'No original recording in the selected native corpus, and no single-character lexical example for this full-tone shape was adopted.'}for tone in [2,3,4]]+[{'base':'bang','tone':2,'reason':'Known truncated upstream recording; no natural lexical example; alternative source lacked speaker provenance and had stationary noise. Optional listening-only shape omitted, base bang retained.','issue':'https://github.com/hugolpz/audio-cmn/issues/7'}],
  'neutralTonePolicy':'No syllabs tone5 file is used. Neutral tone is taught only with full naturally recorded words.','suppliedTonePolicy':'Recorded nonlexical tone shapes are listening-only; no fictional Hanzi/meaning is assigned.'}
 pitch_path=CACHE/'pitch-audit/summary.json'
 if pitch_path.exists():
  pitch=json.loads(pitch_path.read_text());meta['verification']['pitchScreening']={'files':pitch['files'],'flagCounts':pitch['flagCounts'],'candidateCount':pitch['flaggedFiles'],'candidateIds':[r['id']for r in pitch['selected']],'humanListeningReviewed':False,'automaticPronunciationPass':False,'method':pitch['method']}
 # Do not expose the large original transcripts/corpora. Ship only factual evidence
 # and the attribution needed to audit the selected teaching data.
 evidence={'inventory':meta['inventorySource'],'frequency':meta['frequencySource'],'dictionary':meta['dictionarySource'],'examples':[{'numbered':i['numbered'],'hanzi':i['hanzi'],'meaning':i['meaning'],'verification':i['lexicalExampleVerification']}for i in items if i['readingEligible']]}
 (OUT/'corpus-evidence.json').write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+'\n')
 (OUT/'audio-provenance.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
 (CACHE/'selected-audio-audit.json').write_text(json.dumps(audit,ensure_ascii=False,indent=2)+'\n')
 (OUT/'NOTICE.txt').write_text('\n\n'.join(c['label']+'\n'+c['author']+'\n'+c['url']+'\n'+c['license']+'\n'+c['licenseUrl']+'\n'+c['changes']for c in CREDITS)+'\n\nMP3 bytes remain identical. The original zhu2 WAV RIFF length field is corrected with unchanged audio PCM. Three credited Ogg files are decoded to PCM24 WAV without resampling, trimming, pitch or gain changes. Original purchased教材 recordings and existing assets/speech are not used or changed.\n')
 shutil.copyfile(CACHE/'inventory-LICENSE',OUT/'LICENSE-INVENTORY-MIT.txt')
 sections=[('// Mandarin pronunciation course. Dataset/lexical derivations: CC BY-SA 4.0; audio has its individually stated licenses.\n',None),('PINYIN_CORPUS_META',meta),('PINYIN_SYLLABLES',syllables),('PINYIN_STAGES',stages),('PINYIN_AUDIO_MANIFEST',manifest),('PINYIN_RULES',rules)]
 js=sections[0][0]+'\n'.join('export const '+name+' = '+json.dumps(data,ensure_ascii=False,indent=2)+';\n'for name,data in sections[1:])
 js+='export const PINYIN_ITEMS = PINYIN_SYLLABLES.flatMap(syllable => syllable.variants);\n'
 (ROOT/'src/data/pinyin-curriculum.js').write_text(js)
 used={ROOT/r['src'].removeprefix('./')for r in manifest.values()}
 for path in (OUT/'native').glob('py-*'):
  if path not in used:path.unlink()
 print(json.dumps({'syllables':len(syllables),'items':len(items),'available':meta['availableItemCount'],'readingExamples':meta['readingItemCount'],'audio':len(manifest),'held':missing,'warnings':meta['verification']['acousticWarnings']},ensure_ascii=False))

if __name__=='__main__':main()
