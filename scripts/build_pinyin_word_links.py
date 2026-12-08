"""Link the committed word bank to the committed pronunciation curriculum.

Requires Python's standard library and Node only. No local ASR/model files,
network access, audio generation, or audio editing are used. The original
curated spelling is retained; dictionary tones and the existing recording's
phoneme-plan tones are represented separately.
"""
import argparse
import functools
import hashlib
import json
import re
import subprocess
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / 'src/data/pinyin-word-links.js'
TONE_MARKS = {'\u0304': 1, '\u0301': 2, '\u030c': 3, '\u0300': 4}
MARKS = ['', '\u0304', '\u0301', '\u030c', '\u0300']


def payload():
    code = """
import {VOCABULARY} from './src/data/vocabulary.js';
import {PINYIN_SYLLABLES,PINYIN_RULES} from './src/data/pinyin-curriculum.js';
import {SPEECH_MANIFEST} from './src/data/speech-manifest.js';
console.log(JSON.stringify({words:VOCABULARY,
 syllables:PINYIN_SYLLABLES.map(s=>({id:s.id,base:s.base,stageId:s.stageId})),
 rules:PINYIN_RULES.map(r=>({id:r.id,stageId:r.stageId})),
 speech:Object.fromEntries(Object.entries(SPEECH_MANIFEST).map(([key,r])=>[key,{hanzi:r.hanzi,pinyin:r.pinyin,phonemes:r.phonemes}]))}));
"""
    return json.loads(subprocess.check_output(['node', '--input-type=module', '-e', code], cwd=ROOT, text=True))


def identity(text):
    return re.sub(r"[\s'’ʼ]", '', unicodedata.normalize('NFKC', text)).lower()


def spelling(text):
    decomposed = unicodedata.normalize('NFD', text.lower())
    tones = [TONE_MARKS[c] for c in decomposed if c in TONE_MARKS]
    if len(tones) > 1:
        return None
    base = unicodedata.normalize('NFC', ''.join(c for c in decomposed if c not in TONE_MARKS))
    if not re.fullmatch('[a-zü]+', base):
        return None
    return base, tones[0] if tones else 5


def marked(base, tone):
    if tone == 5:
        return base
    at = base.find('a')
    if at < 0:
        at = base.find('e')
    if at < 0 and 'ou' in base:
        at = base.find('o')
    if at < 0:
        at = next((i for i in range(len(base)-1, -1, -1) if base[i] in 'iouü'), -1)
    if at < 0:
        raise ValueError(f'No tone-bearing vowel: {base}')
    return unicodedata.normalize('NFC', base[:at+1] + MARKS[tone] + base[at+1:])


def split_reading(hanzi, pinyin, count, by_base):
    chunks = tuple((chunk, group) for group, phrase in enumerate(re.split(r'…+|\.{3,}', unicodedata.normalize('NFC', pinyin)))
                   for chunk in re.split(r"[\s'’ʼ]+", phrase) if chunk)

    @functools.lru_cache(None)
    def chunk_options(text):
        if not text:
            return ((),)
        results = []
        for end in range(1, min(8, len(text))+1):
            reading = spelling(text[:end])
            if reading is None:
                continue
            base, tone = reading
            erhua = base not in by_base and base.endswith('r') and base[:-1] in by_base
            if base not in by_base and not erhua:
                continue
            if marked(base, tone) != text[:end].lower():
                continue
            for tail in chunk_options(text[end:]):
                results.append(((base, tone, erhua),) + tail)
        return tuple(results)

    variants = [()]
    for chunk, group in chunks:
        variants = [before + tuple((*segment, group) for segment in after) for before in variants for after in chunk_options(chunk) if len(before)+len(after) <= count]
    chars = ''.join(re.findall('[\u3400-\u9fff]', hanzi))
    candidates = []
    for variant in variants:
        if len(variant) != count:
            continue
        cursor = 0
        aligned = []
        last_group = None
        for base, tone, erhua, group in variant:
            size = 2 if erhua else 1
            label = chars[cursor:cursor+size]
            if len(label) != size or erhua and not label.endswith('儿'):
                break
            course_base = base[:-1] if erhua else base
            course = by_base[course_base]
            aligned.append({'base': base, 'courseBase': course_base, 'tone': tone,
                            'pinyin': marked(base, tone), 'hanzi': label,
                            'syllableId': course['id'], 'stageId': course['stageId'], 'erhua': erhua,
                            'boundaryBefore': last_group is not None and group != last_group})
            cursor += size
            last_group = group
        if len(aligned) == count and cursor == len(chars):
            candidates.append(aligned)
    unique = {json.dumps(candidate, ensure_ascii=False, sort_keys=True): candidate for candidate in candidates}
    if len(unique) != 1:
        raise ValueError(f'Ambiguous or incomplete segmentation: {hanzi} / {pinyin} / {count}: {len(unique)} candidates')
    return next(iter(unique.values()))


def generate(data):
    by_base = {row['base']: row for row in data['syllables']}
    rules = {rule['id']: rule['stageId'] for rule in data['rules']}
    speech = {identity(key): (key, value) for key, value in data['speech'].items()}
    links = []
    for word_index, word in enumerate(data['words']):
        for sense in word['senses']:
            source_pinyin = sense.get('expectedPinyin') or sense['pinyin']
            speech_key, voice = speech[identity(word['hanzi'] + '|' + source_pinyin)]
            surface_tones = [int(tone) for tone in re.findall('[1-5]', voice['phonemes'])]
            segments = split_reading(word['hanzi'], source_pinyin, len(surface_tones), by_base)
            dictionary, surface, required_rules = [], [], set()
            for segment, surface_tone in zip(segments, surface_tones):
                lexical_tone = 1 if segment['hanzi'] == '一' else 4 if segment['hanzi'] == '不' else segment['tone']
                d = {**segment, 'tone': lexical_tone, 'pinyin': marked(segment['base'], lexical_tone)}
                s = {**segment, 'tone': surface_tone, 'pinyin': marked(segment['base'], surface_tone)}
                dictionary.append(d)
                surface.append(s)
                if d['erhua']:
                    required_rules.add('erhua')
                if lexical_tone == 5 or surface_tone == 5:
                    required_rules.add('neutral')
                if segment['hanzi'] == '一' and surface_tone != lexical_tone:
                    required_rules.add('yi-tone')
                elif segment['hanzi'] == '不' and surface_tone != lexical_tone:
                    required_rules.add('bu-tone')
                elif lexical_tone == 3 and surface_tone == 2:
                    required_rules.add('third-tone')
                elif lexical_tone != surface_tone:
                    raise ValueError(f'Unclassified tone change: {word["hanzi"]} {d} -> {s}')
            recorded = [{**segment} for segment in surface]
            # The legacy synthesis frontend skipped sandhi for paired phrases.
            # Retain its plan separately and teach the ordinary third-tone
            # alternation within a continuous phrase, never across an ellipsis.
            for index, (a, b) in enumerate(zip(dictionary, dictionary[1:])):
                if a['tone'] == 3 and b['tone'] == 3 and not b['boundaryBefore']:
                    required_rules.add('third-tone')
                    surface[index] = {**surface[index], 'tone': 2, 'pinyin': marked(a['base'], 2)}
            if re.search("['’ʼ]", source_pinyin):
                required_rules.add('boundary')
            stage_id = max([segment['stageId'] for segment in dictionary] + [rules[rule] for rule in required_rules])
            links.append({'id': f'pw-{sense["id"]}', 'wordId': word['id'], 'senseId': sense['id'],
                          'stageId': stage_id, 'sourceOrder': word_index,
                          'syllableIds': list(dict.fromkeys(segment['syllableId'] for segment in dictionary)),
                          'ruleIds': sorted(required_rules, key=lambda rule: (rules[rule], rule)),
                          'speechKey': speech_key, 'sourcePinyin': source_pinyin,
                          'sourceTones': [segment['tone'] for segment in segments],
                          'dictionaryPinyin': ' '.join(segment['pinyin'] for segment in dictionary),
                          'surfacePinyin': ' '.join(segment['pinyin'] for segment in surface),
                          'recordedPinyin': ' '.join(segment['pinyin'] for segment in recorded),
                          'dictionarySegments': dictionary, 'surfaceSegments': surface,
                          'recordedSegments': recorded})
    if len({link['id'] for link in links}) != len(links):
        raise ValueError('Duplicate sense link IDs')
    counts = []
    for stage_id in range(1, 21):
        current = [link for link in links if link['stageId'] == stage_id]
        cumulative = [link for link in links if link['stageId'] <= stage_id]
        counts.append({'stageId': stage_id, 'senseCount': len(current),
                       'wordCount': len({link['wordId'] for link in current}),
                       'cumulativeSenseCount': len(cumulative),
                       'cumulativeWordCount': len({link['wordId'] for link in cumulative})})
    canonical = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()
    meta = {'version': 1, 'wordCount': len(data['words']), 'senseCount': len(links), 'stageCount': 20,
            'sourceFingerprint': hashlib.sha256(canonical).hexdigest(),
            'source': 'Existing reviewed vocabulary and current speech phoneme plans; no audio was generated or modified.',
            'surfaceReadingSource': 'Existing speech phoneme plan with regular connected third-tone alternation within continuous phrases; never across an ellipsis. recordedSegments retain the original plan. Not a new acoustic or human pronunciation assessment.',
            'ordering': 'Syllable count then source-book order; not a measured word-frequency ranking.',
            'stageCounts': counts}
    return meta, links


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true', help='Verify the committed derived data without writing it')
    args = parser.parse_args()
    meta, links = generate(payload())
    text = '// Derived links only. Existing word recordings remain in their original catalogue.\n'
    text += 'export const PINYIN_WORD_LINK_META = ' + json.dumps(meta, ensure_ascii=False, indent=2) + ';\n'
    text += 'export const PINYIN_WORD_LINKS = ' + json.dumps(links, ensure_ascii=False, indent=2) + ';\n'
    if args.check:
        if not DESTINATION.exists() or DESTINATION.read_text() != text:
            raise SystemExit('Pinyin word links are stale; run scripts/build_pinyin_word_links.py')
    else:
        temporary = DESTINATION.with_suffix('.js.tmp')
        temporary.write_text(text)
        temporary.replace(DESTINATION)
    print(json.dumps({'words': meta['wordCount'], 'senses': meta['senseCount'], 'stageCounts': meta['stageCounts']}, ensure_ascii=False))


if __name__ == '__main__':
    main()
