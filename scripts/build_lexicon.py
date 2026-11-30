"""Build the embedded dictionary. Input sources and licenses are listed in public/dictionary-sources.html.
Usage: python3 scripts/build_lexicon.py RUWIK.jsonl zh-ru.sqlite3 ru-zh.sqlite3 cedict.gz wn-data-cmn.tab wn-wikt-rus.tab
"""
import collections
import gzip
import json
import re
import sqlite3
import sys
import unicodedata
from pathlib import Path

root = Path(__file__).resolve().parents[1]
ruwik, forward, reverse, cedict, wordnet, ru_wordnet = sys.argv[1:]
han = re.compile(r'[\u3400-\u9fff\U00020000-\U0002fffd]+')
russian = re.compile('[А-Яа-яЁё]')
glosses = collections.defaultdict(list)
synonyms = collections.defaultdict(list)
pinyin = {}
alternates = collections.defaultdict(list)


def add(table, key, value):
    if value and value not in table[key]:
        table[key].append(value)


marks = {'1': '\u0304', '2': '\u0301', '3': '\u030c', '4': '\u0300', '5': ''}
def tone(syllable):
    syllable = syllable.lower().replace('u:', 'ü')
    if not syllable or syllable[-1] not in marks:
        return syllable
    base, mark = syllable[:-1], marks[syllable[-1]]
    vowels = [i for i, char in enumerate(base) if char in 'aeiouü']
    index = next((base.index(c) for c in ('a', 'e', 'ou') if c in base), vowels[-1] if vowels else 0)
    return unicodedata.normalize('NFC', base[:index+1]+mark+base[index+1:])


# Prefer ordinary readings over proper names with the same spelling.
readings = []
with gzip.open(cedict, 'rt', encoding='utf8') as stream:
    for line in stream:
        match = re.match(r'^(\S+) (\S+) \[([^\]]+)\] /(.+)', line)
        if not match:
            continue
        trad, simp, syllables, description = match.groups()
        priority = (syllables[0].isupper(), 'variant of' in description or 'used in ' in description)
        readings.append((priority, trad, simp, ' '.join(tone(s) for s in syllables.split())))
for _, trad, simp, roman in sorted(readings, key=lambda item: item[0]):
    for key, other in [(simp, trad), (trad, simp)]:
        pinyin.setdefault(key, roman)
        if key != other:
            add(alternates, key, other)

for line in Path(ruwik).open():
    entry = json.loads(line)
    key = entry['word']
    if not han.fullmatch(key):
        continue
    for sense in entry.get('senses', []):
        for value in sense.get('glosses', []):
            if russian.search(value) and not re.search(r'(вариант написания|упр[.].*от|традиц[.].*от|см[.] )', value):
                add(glosses, key, value)
    for syn in entry.get('synonyms', []):
        value = syn.get('word', '')
        if han.fullmatch(value) and value != key:
            add(synonyms, key, value)

# A Russian headword with an explicit Chinese translation makes a concise learner's gloss.
with sqlite3.connect(reverse) as db:
    for word, forms in db.execute('SELECT written_rep,trans_list FROM simple_translation WHERE max_score >= 100 ORDER BY max_score DESC,rel_importance DESC'):
        if not russian.search(word) or len(word) > 70 or re.search(r'[<>&#|{}]', word):
            continue
        for key in forms.replace('[[', '').replace(']]', '').split(' | '):
            key = re.sub(r'\s*\[[^\]]+\]\s*$', '', key.replace('\u200e', '')).strip()
            if han.fullmatch(key):
                add(glosses, key, word)

with sqlite3.connect(forward) as db:
    for key, forms in db.execute('SELECT written_rep,trans_list FROM simple_translation WHERE max_score >= 100 ORDER BY max_score DESC'):
        if not han.fullmatch(key) or glosses.get(key):
            continue
        values = [s.strip().replace('[[', '').replace(']]', '') for s in forms.split(' | ')]
        # Low-scoring inverted glosses can contain punctuation or detached fragments.
        # This source sometimes alphabetizes the words of a single Russian phrase.
        # Keep intact single glosses. Reassembling fragments can change their meaning.
        if len(values) == 1 and russian.search(values[0]) and not re.search(r'[:#<>/{}]|\.$', values[0]):
            add(glosses, key, values[0])

groups = collections.defaultdict(list)
memberships = collections.defaultdict(list)
for line in Path(wordnet).open():
    if line.startswith('#'):
        continue
    group, kind, word = line.rstrip('\n').split('\t')[:3]
    if kind == 'cmn:lemma' and han.fullmatch(word):
        add(groups, group, word)
        add(memberships, word, group)
russian_lemmas = collections.defaultdict(list)
for line in Path(ru_wordnet).open():
    if line.startswith('#'):
        continue
    group, kind, word = line.rstrip('\n').split('\t')[:3]
    if kind.endswith(':lemma') and russian.search(word):
        add(russian_lemmas, group, word.replace('_', ' '))
for key, senses in memberships.items():
    if not glosses.get(key):
        for group in senses:
            for word in russian_lemmas[group]:
                add(glosses, key, word)
    if len(senses) == 1 and not synonyms.get(key):
        for form in groups[senses[0]]:
            if form != key:
                add(synonyms, key, form)

for line in (root/'scripts/reader-glossary.tsv').read_text().splitlines():
    word, translation, related = line.split('\t')
    glosses[word] = [translation.replace('；', ', ')]
    synonyms[word] = related.split()

# Reviewed story entries take precedence for their learner-friendly primary readings.
for line in (root/'scripts/story-glossary.tsv').read_text().splitlines():
    word, roman, translation, related = line.split('\t')
    pinyin[word] = roman
    glosses[word] = [translation]
    synonyms[word] = related.split()

keys = set(glosses) | set(pinyin) | set(synonyms)
rows = []
for key in sorted(keys):
    if not han.fullmatch(key):
        continue
    variants = [key, *alternates[key]]
    translations = next((glosses[k] for k in variants if glosses.get(k)), [])
    related = next((synonyms[k] for k in variants if synonyms.get(k)), [])
    gloss = ' • '.join(translations[:3])[:480]
    row = [key, pinyin.get(key, ''), gloss, ' '.join(related[:4])]
    rows.append('\t'.join(' '.join(item.split()) for item in row))
(root/'server/lexicon.tsv.gz').write_bytes(gzip.compress(('\n'.join(rows)+'\n').encode(), mtime=0))
print(f'{len(rows)} headwords, {sum(bool(row.split(chr(9))[2]) for row in rows)} with Russian glosses')
