"""python text_ids.py <part>: Japanese text -> character numbers (data3/<part>.npy, int16; 0 = a break or a character the reader does not know). Parts: 01 05 09 13 = Wikipedia, tatoeba."""
import sys, json, bz2, unicodedata, numpy as np
J_ = json.load(open('data2/chars.json')); CH = [*J_['chars'], *J_['small']]; ID = {c: i + 1 for i, c in enumerate(CH)}
T = np.zeros(0x110000, np.int16)
for u in range(0x110000):
    if 0xd800 <= u < 0xe000: continue
    c = chr(u); k = c if c in ID else unicodedata.normalize('NFKC', c)
    if len(k) == 1 and k in ID and not 0x2e80 <= u < 0x2fe0: T[u] = ID[k]
def ids(s): return T[np.frombuffer(s.encode('utf-32-le', 'replace'), np.uint32)]
if __name__ == '__main__':
    p = sys.argv[1]
    if p == 'tatoeba': a = ids('\n'.join(l.split('\t')[2] for l in bz2.open('raw/tatoeba/jpn.tsv.bz2', 'rt').read().split('\n') if l.count('\t') >= 2))
    else:
        import pyarrow.parquet as q; f = q.ParquetFile(f'raw/wiki/{p}.parquet'); o = []; tt = []
        for b in f.iter_batches(batch_size=2000, columns=['title', 'text']): o.append(ids('\n'.join(b['text'].to_pylist()) + '\n')); tt += b['title'].to_pylist()
        a = np.concatenate(o); json.dump(tt, open(f'data3/titles{p}.json', 'w'), ensure_ascii=False)
    keep = np.ones(len(a), bool); keep[1:] = (a[1:] != 0) | (a[:-1] != 0); a = a[keep]; np.save(f'data3/{p}.npy', a); print(p, len(a) / 1e6, 'million characters, breaks %.1f%%' % (100 * (a == 0).mean()), 'missing characters:', ''.join(c for c in CH if (a == ID[c]).sum() == 0)[:60] if p == 'tatoeba' else '')
