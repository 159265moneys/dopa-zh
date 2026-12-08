"""Create Chinese-only, pronunciation-controlled audio from an open licensed TTS model.

Never reads the purchased recordings. Python 3.10–3.12 is required by Kokoro 0.9.4.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import time
import unicodedata
from pathlib import Path

os.environ.setdefault('HF_HUB_DISABLE_TELEMETRY','1')
import numpy as np
import soundfile as sf
import torch
from kokoro import KPipeline
from misaki.zh_frontend import ZH_MAP
from misaki.tone_sandhi import ToneSandhi
from pypinyin import lazy_pinyin, Style
from pypinyin.style import convert
from pypinyin.contrib.tone_convert import to_normal

ROOT=Path(__file__).resolve().parents[1]
MODEL='hexgrad/Kokoro-82M-v1.1-zh'
VOICE='zf_001'
REVISION='pinyin-control-v2'
SAMPLE_RATE=24000
POS={'verb':'v','noun':'n','adjective':'a','adverb':'d','pronoun':'r','measure':'q','auxiliary':'v','preposition':'p','conjunction':'c'}

def atomic(path,text):
    temporary=path.with_suffix(path.suffix+'.tmp');temporary.write_text(text);temporary.replace(path)

def key_for(hanzi,pinyin):
    return unicodedata.normalize('NFKC',hanzi)+'|'+re.sub(r'\s+',' ',unicodedata.normalize('NFC',pinyin).strip().lower())

def bare(text):return re.sub(r'[^a-zv]','',to_normal(text).replace('ü','v'))
def tone_marks(text):return sum(c in '\u0300\u0301\u0304\u030c' for c in unicodedata.normalize('NFD',text))
def is_erhua(text):return tone_marks(text)<=1 and text.endswith('r') and bare(text)!='er' and bool(convert(text[:-1],Style.FINALS_TONE3,strict=True))
def valid_syllable(text):return tone_marks(text)<=1 and bool(convert(text[:-1] if is_erhua(text) else text,Style.FINALS_TONE3,strict=True))

def syllables(hanzi,pinyin):
    pinyin=unicodedata.normalize('NFC',pinyin).lower().strip()
    tokens=re.findall(r'[a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńňǹê]+|…',pinyin)
    # Explicit separators / erhua: each written syllable is already isolated.
    if len(tokens)>1 and all(t=='…' or valid_syllable(t) for t in tokens):
        return tokens
    if len(tokens)==1 and (len(hanzi)==1 or is_erhua(tokens[0])):
        return tokens
    letters=''.join(t for t in tokens if t!='…')
    defaults=[t for t in lazy_pinyin(hanzi,style=Style.NORMAL) if re.fullmatch('[a-züv]+',t)]
    if ''.join(map(bare,defaults))!=bare(letters):
        raise ValueError(f'Cannot align explicit reading: {hanzi} / {pinyin} / {defaults}')
    result=[];offset=0
    for default in defaults:
        size=len(default);result.append(letters[offset:offset+size]);offset+=size
    return result

def controlled_phonemes(hanzi,pinyin,pos,tone_sandhi):
    parts=syllables(hanzi,pinyin);initials=[];finals=[];rhotic=[];punct=[]
    for part in parts:
        if part=='…':punct.append(len(initials));continue
        if not valid_syllable(part):raise ValueError(f'Invalid single syllable: {part} / {hanzi}')
        erhua=is_erhua(part);base=part[:-1] if erhua else part
        initial=convert(base,Style.INITIALS,strict=True)
        final=convert(base,Style.FINALS_TONE3,strict=True)
        if not final:raise ValueError(f'Invalid syllable {part}: {hanzi}')
        if not final[-1].isdigit():final+='5'
        if initial in ['z','c','s'] and re.fullmatch('i[1-5]',final):final='ii'+final[-1]
        if initial in ['zh','ch','sh','r'] and re.fullmatch('i[1-5]',final):final='iii'+final[-1]
        initials.append(initial);finals.append(final);rhotic.append(erhua)
    chinese=''.join(re.findall('[\u3400-\u9fff]',hanzi))
    # Preserve the curated lexical tone. The full frontend's neutralization would
    # incorrectly turn standalone 得(děi) / 个(gè) into grammatical neutral tones.
    if not punct and not any(rhotic) and len(chinese)==len(finals):
        finals=list(finals)
        for i,char in enumerate(chinese):
            if char=='不' and i+1<len(finals) and finals[i+1].endswith('4'):
                finals[i]=finals[i][:-1]+'2'
            if char=='一' and i+1<len(finals) and (i==0 or chinese[i-1]!='第'):
                next_tone=finals[i+1][-1]
                if next_tone in '1234':finals[i]=finals[i][:-1]+('2' if next_tone=='4' else '4')
        finals=tone_sandhi._three_sandhi(chinese,finals)
    symbols=[]
    for i,(initial,final,erhua) in enumerate(zip(initials,finals,rhotic)):
        if i in punct:symbols.append(',')
        nucleus,tone=final[:-1],final[-1]
        for part in [initial,nucleus,('R' if erhua else ''),tone]:
            if part:
                if part not in ZH_MAP:raise ValueError(f'Unknown phoneme {part}: {hanzi} / {pinyin}')
                symbols.append(ZH_MAP[part])
    return ''.join(symbols)+'.',parts,finals

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--limit',type=int,default=0);parser.add_argument('--device',choices=['cpu','mps'],default='cpu');parser.add_argument('--speed',type=float,default=1.0);parser.add_argument('--validate-only',action='store_true');parser.add_argument('--force-raw',action='store_true',help='Explicitly replace cleaned audio with raw synthesis; requires a new tail audit before publishing');args=parser.parse_args()
    torch.set_num_threads(4)
    out=ROOT/'assets/speech';out.mkdir(parents=True,exist_ok=True)
    audit=ROOT/'音声解析/synthesis';audit.mkdir(parents=True,exist_ok=True)
    private_data=ROOT/'data/vocabulary.json'
    if private_data.exists():data=json.loads(private_data.read_text())
    else:
        # Public checkouts contain only the reviewed runtime data, not private ASR artifacts.
        source=(ROOT/'src/data/vocabulary.js').read_text()
        match=re.search(r'export const VOCABULARY\s*=\s*(\[.*\]);\s*$',source,re.S)
        if not match:raise ValueError('Cannot read reviewed runtime vocabulary')
        data=json.loads(match.group(1))
    units={};sandhi=ToneSandhi()
    for word in data:
        for sense in word['senses']:
            key=key_for(word['hanzi'],sense['pinyin'])
            if key in units:continue
            phones,parts,finals=controlled_phonemes(word['hanzi'],sense['pinyin'],sense['pos'],sandhi)
            units[key]={'hanzi':word['hanzi'],'pinyin':sense['pinyin'],'phonemes':phones,'syllables':parts,'surfaceFinals':finals,'pos':sense['pos']}
    atomic(audit/'phoneme-plan.json',json.dumps(units,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'expected':len(units),'validatedPhonemePlans':len(units)}),flush=True)
    if args.validate_only:return
    runtime_source=ROOT/'src/data/speech-manifest.js'
    if runtime_source.exists() and '"tailCleanup"' in runtime_source.read_text() and not args.force_raw:
        raise SystemExit('The current catalogue has reviewed tail cleanup. Use a separate experiment output, or --force-raw followed by a new per-file tail audit before publishing.')
    start=time.monotonic()
    pipeline=KPipeline(lang_code='z',repo_id=MODEL,device=args.device)
    unknown=sorted(set(''.join(u['phonemes'] for u in units.values()))-pipeline.model.vocab.keys())
    if unknown:raise ValueError(f'Model vocabulary does not accept symbols: {unknown}')
    manifest_path=audit/'manifest.json';manifest=json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
    def save():
        current={k:manifest[k] for k in units if k in manifest and manifest[k].get('synthesisRevision')==REVISION and (ROOT/manifest[k]['src'].removeprefix('./')).exists()}
        atomic(manifest_path,json.dumps(current,ensure_ascii=False,indent=2)+'\n')
        atomic(ROOT/'src/data/speech-manifest.js','// Chinese-only Kokoro synthesis; no purchased recordings are bundled.\nexport const SPEECH_MANIFEST = '+json.dumps(current,ensure_ascii=False,indent=2)+';\n')
        atomic(audit/'status.json',json.dumps({'expected':len(units),'generated':len(current),'complete':len(current)==len(units),'model':MODEL,'voice':VOICE,'device':args.device,'seconds':round(time.monotonic()-start,1)},ensure_ascii=False,indent=2)+'\n')
    generated=0
    for key,unit in units.items():
        digest=hashlib.sha256((key+MODEL+VOICE+REVISION+unit['phonemes']+str(args.speed)).encode()).hexdigest()[:20]
        relative=f'./assets/speech/{digest}.mp3';destination=ROOT/relative.removeprefix('./')
        if key in manifest and manifest[key]['src']==relative and destination.exists():
            manifest[key]['synthesisRevision']=REVISION
            continue
        before=time.monotonic()
        result=next(pipeline.generate_from_tokens(unit['phonemes'],voice=VOICE,speed=args.speed))
        audio=result.audio.detach().cpu().numpy().astype(np.float32)
        if not np.isfinite(audio).all() or len(audio)<SAMPLE_RATE*.15 or float(np.max(np.abs(audio)))<.005:raise ValueError(f'Invalid synthesized audio for {key}')
        # Keep the full model waveform, including quiet initial fricatives and
        # final tone contours; aggressive silence trimming can change intelligibility.
        peak=float(np.max(np.abs(audio)))
        if peak>.96:audio*=.96/peak
        wave=audit/'current.wav';sf.write(wave,audio,SAMPLE_RATE,subtype='PCM_16')
        temporary=out/f'{digest}.tmp.mp3'
        subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-i',str(wave),'-codec:a','libmp3lame','-b:a','64k','-ar','24000','-ac','1',str(temporary)],check=True)
        temporary.replace(destination)
        manifest[key]={'src':relative,'duration':round(len(audio)/SAMPLE_RATE,3),'hanzi':unit['hanzi'],'pinyin':unit['pinyin'],'voice':VOICE,'model':MODEL,'phonemes':unit['phonemes'],'readingControlled':True,'synthesisRevision':REVISION}
        generated+=1
        if generated<=10 or generated%50==0:print(json.dumps({'generatedThisRun':generated,'key':key,'duration':manifest[key]['duration'],'seconds':round(time.monotonic()-before,3)},ensure_ascii=False),flush=True)
        if generated%25==0:save()
        if args.limit and generated>=args.limit:break
    save();print((audit/'status.json').read_text(),flush=True)

if __name__=='__main__':main()
