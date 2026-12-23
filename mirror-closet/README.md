# Mirror closet

Know what to wear. A wardrobe app for the phone, and for a smart mirror.

- **Today**: an outfit for work, the weekend or dinner. Drag the figure to turn it, tap a piece to move in close and change it, or shuffle. If two pieces clash, one tap fixes it.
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

## Credits

- Clothes and mannequin: adapted from [MakeHuman](https://github.com/makehumancommunity/makehuman) assets, CC0.
- Sneakers: adapted from "Materials Variants Shoe" by Shopify, from the [Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Recolored, simplified and posed.
- [three.js](https://threejs.org), MIT. Inter typeface, SIL Open Font License.

## Good to know

Everything is saved in the browser you use (`localStorage`). There are no accounts yet, so a phone and a mirror do not share a closet. Two tabs in the same browser do stay in sync.
