#!/usr/bin/env bash
# Check all product + category + blog image URLs for HTTP failures
set -u
cd /home/z/my-project
curl -s "http://localhost:3000/api/products?perPage=100" | python3 -c "
import json, sys
d = json.load(sys.stdin)
prods = d.get('products', [])
urls = set()
for p in prods:
    for img in (p.get('images') or []):
        urls.add(img)
    if not (p.get('images') or []):
        print('NO-IMAGE PRODUCT:', p['id'], p['title'][:40])
print('total unique image urls:', len(urls))
with open('/tmp/img-urls.txt', 'w') as f:
    f.write('\n'.join(sorted(urls)))
"
echo "--- checking URL statuses (parallel, 10s timeout each) ---"
cat /tmp/img-urls.txt | xargs -P 10 -I{} sh -c 'code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "{}" 2>/dev/null); echo "$code {}"' > /tmp/img-status.txt 2>/dev/null
echo "FAILED (non-200):"
grep -v "^200 " /tmp/img-status.txt | head -20
echo "OK count: $(grep -c '^200 ' /tmp/img-status.txt)"
