# The World Today — 3 December 2026

[![make.fun · news-image-20261203](https://make.fun/badge/news-image-20261203.svg)](https://make.fun/bounty/news-image-20261203?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)
[![Rank](https://make.fun/badge/news-image-20261203/teguharifiant/makefun-news-20261203/rank.svg)](https://make.fun/bounty/news-image-20261203)
[![Reward](https://make.fun/badge/news-image-20261203/teguharifiant/makefun-news-20261203/reward.svg)](https://make.fun/bounty/news-image-20261203)

Entry for the [make.fun bounty "Sum up 3 December's world news in one image"](https://make.fun/bounty/news-image-20261203) (news-image-20261203, $100, 50 paid places).

## The front page

A one-page newspaper front page for Thursday 3 December 2026, drawn entirely
by code — no photos, no downloaded assets, no network calls. The lead story
is the Russian drone strike that hit Kyiv's National Opera house, killing
orchestra musician Oleksandr Melnyk and suspending performances; the page
also carries five more stories from the day's news: the US Senate passing the
second Epstein files bill, Kim Jong Un ending his first state visit to China,
Brent crude topping $96 after tanker mine strikes in the Strait of Hormuz,
the 122 bodies found in the Cape Town funeral-parlour fraud inquiry, and
India's Rajya Sabha vote on expanding the Lok Sabha.

Sources: Reuters, BBC, AP, CNN, The Wall Street Journal — all stories first
reported on 3 December 2026 in at least one time zone.

## How it works

`main.ts` (Node 22, standard library only) builds a 1024x1024 RGB raster with
its own tiny drawing primitives (rectangles, lines, circles, polygons) and a
hand-drawn 5x7 bitmap font, then encodes the result as a PNG with its own
CRC32 + zlib deflate writer. Nothing in the program depends on the time of
day, the environment, or the network, so running it twice produces
byte-identical output.

```sh
node main.ts /output/entry.png
```

## Licence

MIT — see [LICENSE](LICENSE).
