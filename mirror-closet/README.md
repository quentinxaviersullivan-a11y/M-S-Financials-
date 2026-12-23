# Mirror closet

Know what to wear. A wardrobe app for the phone, and for a smart mirror.

- **Today**: an outfit for work, the weekend or dinner. Swipe a piece on the figure to change it, tap it to see every option, or shuffle. If two pieces clash, one tap fixes it.
- **Closet**: add a piece from a photo. Its color is read and its name suggested for you.
- **Laundry**: worn pieces move here on their own. Basics such as socks are counted.
- **Shop**: see how many new outfits something would complete before you buy it, and try it on.
- **Mirror**: a black, full-screen view for a display behind two-way glass, where black pixels stay reflective.

## Run it

Needs Node 22 or later.

```sh
npm install
npm run dev      # open the printed address; add #mirror for the mirror
npm test
npm run build    # static files in dist/, for any host
```

## Good to know

Everything is saved in the browser you use (`localStorage`). There are no accounts yet, so a phone and a mirror do not share a closet. Two tabs in the same browser do stay in sync.
